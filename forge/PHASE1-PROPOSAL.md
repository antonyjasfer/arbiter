# Phase 1 proposal (awaiting approval)

Goal: one real end-to-end run on a demo repo, about 9 Dec IST, leaving 13 days for polish, demo video and submission.

Architecture (from FINDINGS.md): Forge-only, no own backend. Forge -> GitHub API -> `arbiter-runner` (unchanged
security model: fresh VM, no secrets in untrusted steps, inputs regex-validated, verdicts from the Jobs API).
Verdicts live in Forge KVS. Rovo is the only AI.

1. **Submission fields.** A panel form (repo URL, 40-hex SHA, optional https deploy URL), validated with Zod (the same regexes as `arbiter-runner`),
   stored in KVS per issue.
2. **Port the pure modules** from `arbiter/web/src/server/verification/`: `plan-dsl.ts`, `verdicts.ts`, `injection-scan.ts`,
   `evidence.ts`, with their tests. Strip the Next.js, DB and audit dependencies.
3. **Check plan without Gemini.** Criteria -> DSL checks. P0: the user picks a check type per criterion in the panel
   (npm test / HTTP status / page contains text / Playwright step). The Rovo agent *suggests* DSL checks for vague criteria
   via a GET action that only returns text; the app validates them with Zod and a human accepts them. No model output is ever applied unreviewed.
4. **Run pipeline.** "Verify" -> queue event -> consumer dispatches `workflow_dispatch` (token: encrypted Forge variable) ->
   re-queued "poll" events with a delay (no sleeping) -> map job/step conclusions to PASS/FAIL/NEEDS HUMAN REVIEW ->
   store `{verdicts, runUrl, sha, criteriaHash, at}` in KVS. The panel shows a per-criterion verdict, each with evidence links.
5. **Done gate.** The function validator from the spike, plus stale checks (SHA and criteria hash) and an override path
   (reason field via `modifiedFields`, recorded). Remove the spike "Set PASS/FAIL" buttons.
6. **Rovo.** `verify-issue` (GET) returns stored verdicts. `start-verification` (TRIGGER, chat only) enqueues a run.
   `suggest-checks` (GET) is described in step 3. Injection flags are shown as evidence and never change verdicts.
7. **Audit.** An append-only, hash-chained log in KVS per issue (reuse `canonical-json` and the chaining idea), shown in the panel.

Out of Phase 1: Confluence, dashboards, multi-repo, private repos, Marketplace listing.

Open questions for you:
- Is Rovo enabled on your dev site? (It decides whether spike 3 can be demoed.)
- Should the `arbiter` repo be public for judging?
- Codegeist 2026 categories: please paste the Devpost category list. "Runs on Atlassian" is out of reach by design.
