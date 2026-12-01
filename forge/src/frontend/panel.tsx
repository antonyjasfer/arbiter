import React, { useEffect, useState } from "react";
import ForgeReconciler, { Button, Heading, Inline, Lozenge, SectionMessage, Spinner, Stack, Text } from "@forge/react";
import { invoke } from "@forge/bridge";

type Criterion = { id: string; text: string };
type Verdict = { status: "PASS" | "FAIL"; at: string; source: string } | null;
type Data = { issueKey: string; summary: string; criteria: Criterion[]; verdict: Verdict };
type Ping = { ok: boolean; status: number; ms: number; repo?: { fullName?: string; visibility?: string } };
type Run = { state: string; polls: number; elapsedMs?: number; lastGithubStatus?: number; error?: string } | null;

// invoke() only wraps the body in { body, metadata } when metadata is requested; we never request it.
const call = <T,>(key: string, payload?: Record<string, unknown>) => invoke(key, payload) as Promise<T>;

function App() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ping, setPing] = useState<Ping | null>(null);
  const [run, setRun] = useState<Run>(null);

  const load = () => call<Data>("getCriteria").then(setData).catch((e: unknown) => setError(String(e)));
  useEffect(() => {
    void load();
  }, []);

  const refreshRun = () => call<Run>("getRunStatus").then(setRun);
  const setVerdict = (status: "PASS" | "FAIL" | "CLEAR") => invoke("setSpikeVerdict", { status }).then(load);

  if (error) return <SectionMessage appearance="error"><Text>{error}</Text></SectionMessage>;
  if (!data) return <Spinner label="Loading acceptance criteria" />;

  return (
    <Stack space="space.200">
      <Heading as="h4">Acceptance criteria ({data.criteria.length})</Heading>
      {data.criteria.length === 0 ? (
        <Text>No "Acceptance criteria" section found in the description.</Text>
      ) : (
        <Stack space="space.050">
          {data.criteria.map((c) => (
            <Inline key={c.id} space="space.100">
              <Lozenge>{c.id}</Lozenge>
              <Text>{c.text}</Text>
            </Inline>
          ))}
        </Stack>
      )}

      <Inline space="space.100" alignBlock="center">
        <Text>Stored verdict:</Text>
        <Lozenge appearance={data.verdict?.status === "PASS" ? "success" : data.verdict ? "removed" : "default"}>
          {data.verdict?.status ?? "none"}
        </Lozenge>
      </Inline>

      <SectionMessage appearance="warning" title="Phase 0 spike controls">
        <Inline space="space.100">
          <Button onClick={() => setVerdict("PASS")}>Set PASS</Button>
          <Button onClick={() => setVerdict("FAIL")}>Set FAIL</Button>
          <Button onClick={() => setVerdict("CLEAR")}>Clear</Button>
          <Button onClick={() => call<Ping>("pingBackend").then(setPing)}>Ping GitHub</Button>
          <Button onClick={() => invoke("startLongRun").then(refreshRun)}>Start 2-min job</Button>
          <Button onClick={refreshRun}>Refresh job</Button>
        </Inline>
        {ping && <Text>{`fetch: HTTP ${ping.status} in ${ping.ms} ms ${ping.repo?.fullName ?? ""} (${ping.repo?.visibility ?? "?"})`}</Text>}
        {run && <Text>{`job: ${run.state}, polls ${run.polls}, elapsed ${Math.round((run.elapsedMs ?? 0) / 1000)} s, GitHub ${run.lastGithubStatus ?? "-"} ${run.error ?? ""}`}</Text>}
      </SectionMessage>
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
