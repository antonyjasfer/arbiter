# Arbiter for Jira: Phase 0 findings

Date: 1 Dec 2026 (IST). Codegeist 2026 deadline: 22 Dec 2026 12:00 PT (01:30 IST, 23 Dec).

**Status: code written and checked offline; NOT yet deployed.** The cloud session that wrote this
cannot reach Atlassian hosts (`api.atlassian.com` and `developer.atlassian.com` were refused by its network proxy),
and `forge deploy` needs your Atlassian login. Each spike has a "Live check" list you tick after running
the steps in README.md on your machine.

Verified here:
- `@forge/manifest` full validation of `manifest.yml` (the library `forge lint` uses): **pass, 0 errors**.
- `tsc --noEmit` (strict): **pass**. `vitest`: **7/7 pass** (criteria parser).
- Versions pinned: @forge/cli 16.0.0, @forge/api 8.5.1, @forge/react 12.6.0, @forge/bridge 7.4.0,
  @forge/events 3.0.11, @forge/kvs 2.1.3, runtime nodejs24.x.

Doc facts below come from developer.atlassian.com (fetched through the Context7 docs index on 1 Dec 2026).

---

## Spike 1: issue panel (UI Kit) with acceptance criteria

Built: `jira:issuePanel` (`render: native`) -> resolver `getCriteria` -> `asUser().requestJira(GET /rest/api/3/issue/{key}?fields=summary,description)`
-> `extractCriteria()` (ADF parser, `src/criteria.ts`, 7 tests). Convention: a heading or paragraph starting
"Acceptance criteria", then bullet, numbered or task lists up to the next heading. Capped at 50 criteria x 500 chars.

Findings:
- The issue key and id come from the platform context (`context.extension.issue`), not from the frontend payload.
- The panel appears in the new issue view only, after the user clicks the app's button. Only users with edit permission see that button.
- Scope needed: `read:jira-work` (+ `storage:app` for the verdict store).

Live check (you): [ ] deploy [ ] install [ ] panel lists the criteria of a test work item.

## Spike 2: external HTTPS from Forge, auth pattern, runtime limits

Built: resolver `pingBackend` does `fetch('https://api.github.com/repos/antonyjasfer/arbiter-runner')`
(anonymous GET of a public repo, no Jira data sent). Egress declared in `permissions.external.fetch.backend`
using the current object form (`address`, `inScopeEUD: false`); the plain-string form is now deprecated.
Resolver `startLongRun` pushes to an async queue. Consumer `longRun` (`timeoutSeconds: 240`) polls GitHub
every 20 s for 120 s and writes progress to KVS, and the panel reads the progress back.

### Limits that matter for a 1-3 min verifier run
| What | Limit |
|---|---|
| Resolver / UI invocation runtime | **25 s** |
| Rovo `action`, web trigger | **55 s** |
| Async event consumer / scheduled trigger | default 55 s, **up to 900 s** via `timeoutSeconds` |
| Single outbound fetch inside a long-running consumer | 180 s |
| Front-end invoke payload | request 500 KB, response 5 MB |
| Async events | 50 events/push, 500 events/min, 200 KB per push (100 KB per event when timeout > 55 s), `retryData` 4 KB |
| Rovo action data | 5 MB |
| Events sent *to* a Forge Remote backend | 5 s |

Consequence: a verifier run can never live inside a resolver or a Rovo action. The pattern is
**resolver/action enqueues -> consumer dispatches the GitHub workflow -> poll -> verdict stored -> UI/agent reads the stored verdict.**
For polling, prefer re-queueing a "check" event with a delay over sleeping inside a consumer (sleeping burns
billed GB-seconds). The spike sleeps on purpose, to show that a run of about 2 minutes works.

### Auth pattern: recommendation
1. **Forge-native, no own backend (recommended).** Forge functions call the GitHub REST API directly
   (dispatch `arbiter-runner` via `workflow_dispatch`, poll the Runs and Jobs APIs). The dispatch token is a fine-grained PAT
   scoped to `arbiter-runner` with Actions: write. It is stored as an **encrypted Forge variable**
   (`forge variables set --encrypt GITHUB_RUNNER_TOKEN`), which you type on your machine. Nothing to host, so no
   Render cold start (about 1 min) colliding with the 25 s resolver limit, and no inbound auth to design.
2. **Forge Remote** (`remotes:` + `invokeRemote`), only if we later need our own server. Atlassian signs each call with a
   Forge Invocation Token (JWT). The backend must verify it against
   `https://forge.cdn.prod.atlassian-dev.net/.well-known/jwks.json` with issuer `forge/invocation-token`,
   audience = our app id, and check `app.id` against the id from the developer console. From a backend
   function the token's context carries only `cloudId`; the full context comes only from frontend calls.
3. Plain `fetch` + our own HMAC header: possible, but it is home-made crypto with secret rotation to handle. No reason to choose it over 2.

**Runs on Atlassian:** any non-analytics egress makes the app ineligible (Forge Remote included). Arbiter must
reach GitHub to run checks, so **we will not qualify for a "Runs on Atlassian" bonus prize**, whichever option we pick.
`forge eligibility` will confirm this. Check the 2026 Devpost rules (I could not open them from here).

### Cost (zero-budget check)
Forge is consumption-priced since Jan 2026, with a free allowance per app per month (e.g. 200,000 GB-s of compute,
0.1 GB of KVS reads). No payment method is needed while usage stays inside it. If usage goes over and no card is on file,
the apps are disabled after a 14-day grace period; there is no surprise charge. A 2-min sleeping consumer at 256 MB is
about 30 GB-s, so about 6,000 such runs a month would be free; queue-based polling costs far less. **Forge LLMs have no free
allowance**, which is one more reason to keep AI in Rovo as decided.

Live check (you): [ ] "Ping GitHub" shows HTTP 200 and a latency [ ] "Start 2-min job" reaches `done` with about 6 polls
[ ] `forge logs` shows no timeout [ ] `forge eligibility` output pasted here.

## Spike 3: Rovo agent + "verify issue" action (stub)

Built: `rovo:agent` "Arbiter" with a prompt that forbids inventing verdicts and treats description text as data.
`action` `verify-issue` (`actionVerb: GET`, input `issueKey`, which falls back to `payload.context.jira.issueKey`) reads the
work item and returns JSON with every criterion `NOT_RUN` and `"stub": true`.

Findings:
- The action module is now plain `action:` (it was `rovo:action`). It needs `key, name, function, actionVerb, description, inputs`.
- Agents started by **automation rules will not invoke actions with CREATE/UPDATE/DELETE/TRIGGER verbs**. Keep
  "read verdict" as `GET`. "Start a run" (TRIGGER) works only from chat, not from automation.
- Actions have 55 s and 5 MB, so the real action returns the stored verdict, or starts a run and says "started".
- To confirm live: whether Rovo is enabled on your developer site. Rovo must be on for the agent to appear.

Live check (you): [ ] agent "Arbiter" visible in Rovo chat [ ] "Verify ARB-1" returns the stub table, labelled stub.

## Extra check: can a Forge app block or warn on a transition to Done?

**Block: yes.** `jira:workflowValidator` (docs mark it Preview) runs on every transition it is attached to and fails the
transition with our message. Two styles:
- **Jira expression** (`expression:`). Fast, no function call, but cannot call out. It can read entity properties
  (`issue.properties[...]`); **however, issue entity properties can be written by anyone with edit permission through the REST API,**
  so a user could forge `status: PASS`. Not safe as the gate.
- **Function** (`function:`). This is what the spike uses. It reads the verdict from **Forge KVS (app-private; users cannot write it)**
  and returns `{ result, errorMessage }`. The function receives the issue id and key, the user, from/to status and `modifiedFields`.
- `projectTypes: ['company-managed', 'team-managed']` is supported.
- Manual step: a Jira admin must add the validator to the workflow's "-> Done" transition in the workflow editor.

**Hide: yes.** `jira:workflowCondition` hides the transition entirely. It is less clear to users than a validator's error message.

**Warn but allow: no native "warning".** Options: (a) the validator passes when an override reason is entered on the
transition screen (read from `modifiedFields`) and we record the override; (b) a banner in the issue panel. A
`jira:workflowPostFunction` can record who moved the item to Done, and whether they overrode, for the audit log.
Also, `avi:jira:failed:expression` events report broken expression validators.

Design rules this implies for Phase 1: store the verdict keyed by issue id together with the **commit SHA and a hash of the
criteria**. The validator fails if the criteria changed after the verdict (stale evidence).

Live check (you): [ ] validator added to "-> Done" [ ] with verdict FAIL or none, the move to Done is blocked with our message
[ ] with PASS, the move succeeds.
