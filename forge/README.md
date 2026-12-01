# Arbiter for Jira (Forge): Phase 0 spikes

Evidence-gated Done for Jira. Codegeist 2026 entry. Results are in [FINDINGS.md](FINDINGS.md).

## Run the spikes on your machine

Prerequisites: Node 22 or 24, and an Atlassian developer site (free: https://go.atlassian.com/cloud-dev).
Create an Atlassian API token yourself at https://id.atlassian.com/manage/api-tokens. Type it only into
`forge login`; never paste it into chat or commit it.

```bash
npm install -g @forge/cli@16.0.0
```

```bash
forge login
```

```bash
git clone https://github.com/antonyjasfer/arbiter.git && cd arbiter/forge && npm ci
```

```bash
npm test
```

Register the app. This replaces the placeholder `app.id` in manifest.yml; commit that change.

```bash
forge register
```

```bash
forge lint
```

```bash
forge deploy -e development
```

```bash
forge install --product jira --site YOUR-SITE.atlassian.net -e development
```

```bash
forge eligibility
```

Watch the long-running job and the validator:

```bash
forge logs -e development --since 15m
```

### Test data
Create a work item whose description contains a heading **Acceptance criteria** followed by a bullet list.
Open it, then click the Arbiter button to open the panel.

### Validator
Jira settings > Work items > Workflows > edit the project's workflow > the transition to Done >
Rules / Validators > add **Arbiter evidence gate**. Then use the panel's spike buttons (Set FAIL, Set PASS, Clear)
and try moving the item to Done each time.

### Rovo
Open Rovo chat on the site, pick the **Arbiter** agent and ask "Verify ARB-1".

Paste back the outputs (never tokens) and tick the "Live check" boxes in FINDINGS.md.
