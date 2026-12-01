# SESSION.md: Arbiter for Jira

## 1 Dec 2026: Phase 0 (spikes)
Done:
- Folder `forge/` in the arbiter repo (moved from the separate arbiter-forge repo on 1 Dec) holding one Forge app with all spikes: issue panel (UI Kit) + criteria parser (7 tests),
  external fetch to api.github.com + 2-min async consumer, Rovo agent + stub action, function workflow validator reading KVS.
- Offline checks: manifest validation pass, tsc strict pass, vitest 7/7.
- FINDINGS.md (limits, auth pattern, cost, transition gating), PHASE1-PROPOSAL.md.

Decisions:
- Forge-only architecture (no Render backend); GitHub token as an encrypted Forge variable; verdicts in KVS, not entity properties.
- AI through Rovo only. Runs on Atlassian is not achievable (GitHub egress).

Blocked / next:
- Deploy and install not done: the cloud session cannot reach Atlassian, and it needs the user's login. The user runs README steps and ticks the Live checks.
- Wait for the user's approval before Phase 1.
