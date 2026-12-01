// Phase 0 spike handlers for Arbiter for Jira. Every handler is referenced from manifest.yml.
// SPIKE CODE: the "set verdict" resolver and the Rovo stub exist only to exercise the platform.
// In Phase 1 only the verifier (consumer) writes verdicts, and the Rovo action returns real results.
import Resolver from "@forge/resolver";
import api, { fetch, route } from "@forge/api";
import { kvs } from "@forge/kvs";
import { Queue, type AsyncEvent } from "@forge/events";
import { extractCriteria, type AdfNode, type Criterion } from "./criteria";

// The one external host this app may reach (also declared in manifest permissions.external.fetch).
// Public repo, anonymous GET: no secret, no Jira data leaves Atlassian in the spike.
const RUNNER_REPO_API = "https://api.github.com/repos/antonyjasfer/arbiter-runner";
const LONG_RUN_SECONDS = 120; // fixed server-side: a caller cannot make the job run (and bill) longer
const POLL_EVERY_MS = 20_000;

const queue = new Queue({ key: "arbiter-long-run" });

type Verdict = { status: "PASS" | "FAIL"; at: string; source: "spike-manual" };
type RunState = { state: "queued" | "running" | "done" | "error"; startedAt: string; polls: number; elapsedMs?: number; lastGithubStatus?: number; error?: string };

const verdictKey = (issueId: string) => `verdict-${issueId}`;
const runKey = (issueId: string) => `run-${issueId}`;

async function readCriteria(issueKey: string): Promise<{ summary: string; criteria: Criterion[] }> {
  // asUser: the viewer can only read what their own Jira permissions allow.
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,description`);
  if (!res.ok) throw new Error(`Jira returned ${res.status} for ${issueKey}`);
  const body = (await res.json()) as { fields: { summary?: string; description?: AdfNode | null } };
  return { summary: body.fields.summary ?? "", criteria: extractCriteria(body.fields.description) };
}

type Ctx = { extension?: { issue?: { id?: string; key?: string } } };
function issueFromContext(context: Ctx): { id: string; key: string } {
  // Take the issue from the Forge context (set by the platform), never from the frontend payload.
  const id = context.extension?.issue?.id;
  const key = context.extension?.issue?.key;
  if (!id || !key) throw new Error("No issue in context");
  return { id: String(id), key: String(key) };
}

const resolver = new Resolver();

// Spike 1: criteria for the issue panel.
resolver.define("getCriteria", async ({ context }) => {
  const issue = issueFromContext(context as Ctx);
  const { summary, criteria } = await readCriteria(issue.key);
  const verdict = (await kvs.get(verdictKey(issue.id))) as Verdict | undefined;
  return { issueKey: issue.key, summary, criteria, verdict: verdict ?? null };
});

// Spike 2a: a single external HTTPS call from a resolver (25 s limit applies).
resolver.define("pingBackend", async () => {
  const t0 = Date.now();
  const res = await fetch(RUNNER_REPO_API, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "arbiter-forge-spike" },
  });
  const ms = Date.now() - t0;
  if (!res.ok) return { ok: false, status: res.status, ms };
  const repo = (await res.json()) as { full_name?: string; visibility?: string; default_branch?: string };
  return { ok: true, status: res.status, ms, repo: { fullName: repo.full_name, visibility: repo.visibility, defaultBranch: repo.default_branch } };
});

// Spike 2b: start a ~2 minute job on the async queue (consumer timeout up to 900 s).
resolver.define("startLongRun", async ({ context }) => {
  const issue = issueFromContext(context as Ctx);
  const state: RunState = { state: "queued", startedAt: new Date().toISOString(), polls: 0 };
  await kvs.set(runKey(issue.id), state);
  const job = await queue.push({ body: { issueId: issue.id, seconds: LONG_RUN_SECONDS } });
  return { jobId: job.jobId ?? null };
});

resolver.define("getRunStatus", async ({ context }) => {
  const issue = issueFromContext(context as Ctx);
  return ((await kvs.get(runKey(issue.id))) as RunState | undefined) ?? null;
});

// SPIKE ONLY: lets a tester set the stored verdict so the workflow validator can be exercised.
resolver.define("setSpikeVerdict", async ({ payload, context }) => {
  const issue = issueFromContext(context as Ctx);
  const status = (payload as { status?: unknown }).status;
  if (status === "CLEAR") {
    await kvs.delete(verdictKey(issue.id));
    return null;
  }
  if (status !== "PASS" && status !== "FAIL") throw new Error("status must be PASS, FAIL or CLEAR");
  const v: Verdict = { status, at: new Date().toISOString(), source: "spike-manual" };
  await kvs.set(verdictKey(issue.id), v);
  return v;
});

export const panelHandler = resolver.getDefinitions();

// Spike 2b consumer: polls GitHub every 20 s for LONG_RUN_SECONDS, recording progress in KVS.
// This is the shape of the real verifier: dispatch workflow -> poll Jobs API -> store verdict.
export async function longRun(event: AsyncEvent<{ issueId: string; seconds: number }>): Promise<void> {
  const { issueId } = event.body;
  const seconds = Math.min(event.body.seconds, LONG_RUN_SECONDS);
  const started = Date.now();
  const state: RunState = { state: "running", startedAt: new Date(started).toISOString(), polls: 0 };
  try {
    while (Date.now() - started < seconds * 1000) {
      const res = await fetch(RUNNER_REPO_API, { headers: { "User-Agent": "arbiter-forge-spike" } });
      state.polls += 1;
      state.lastGithubStatus = res.status;
      state.elapsedMs = Date.now() - started;
      await kvs.set(runKey(issueId), state);
      await new Promise((r) => setTimeout(r, POLL_EVERY_MS));
    }
    await kvs.set(runKey(issueId), { ...state, state: "done", elapsedMs: Date.now() - started });
  } catch (e) {
    await kvs.set(runKey(issueId), { ...state, state: "error", error: e instanceof Error ? e.message : String(e) });
  }
}

// Transition check: function-based workflow validator. Reads the verdict from app-private KVS,
// which Jira users cannot edit (unlike issue entity properties). Blocks unless the latest verdict is PASS.
type ValidatorArgs = { issue: { id: string; key: string }; transition?: { to?: { id?: string } } };
export async function validateDone(args: ValidatorArgs): Promise<{ result: boolean; errorMessage?: string }> {
  const v = (await kvs.get(verdictKey(String(args.issue.id)))) as Verdict | undefined;
  if (!v) return { result: false, errorMessage: `Arbiter has not verified ${args.issue.key} yet. Run "Verify" in the Arbiter panel first.` };
  if (v.status !== "PASS") return { result: false, errorMessage: `Arbiter's latest verification of ${args.issue.key} is ${v.status}. Fix the failing criteria and verify again.` };
  return { result: true };
}

// Spike 3: Rovo action "verify issue". STUB result, clearly labelled; no checks are run.
type ActionPayload = { issueKey?: string; context?: { jira?: { issueKey?: string } } };
export async function verifyIssue(payload: ActionPayload): Promise<string> {
  const issueKey = payload.issueKey ?? payload.context?.jira?.issueKey;
  if (!issueKey || !/^[A-Z][A-Z0-9_]+-\d+$/.test(issueKey)) return "Please give me a Jira work item key, like ARB-1.";
  const { summary, criteria } = await readCriteria(issueKey);
  if (criteria.length === 0) return `${issueKey} ("${summary}") has no "Acceptance criteria" section, so there is nothing to verify.`;
  const result = {
    issueKey,
    stub: true,
    note: "STUB: Phase 0 spike. No tests or browser checks were run; every criterion is NOT_RUN.",
    criteria: criteria.map((c) => ({ id: c.id, text: c.text, verdict: "NOT_RUN" })),
  };
  return JSON.stringify(result);
}
