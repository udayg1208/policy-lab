"use client";
import { useActionState, useRef, useState, type ReactNode } from "react";
import { approveAction, importAction, loadDemoAction, publishAction, simulateAction, type ActionState } from "@/app/actions";

const START: ActionState = {};
function Feedback({ state }: { state: ActionState }) {
  return (
    <div aria-live="polite">
      {state.error && <p className="error-text mt-3">{state.error}</p>}
      {state.errors && <ul className="error-text mt-2 list-disc space-y-1 pl-5">{state.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
    </div>
  );
}

export interface DatasetOption { id: string; name: string; count: number }
export function SimulateForm({ policies, policyId, version, datasets, datasetId, label = "Run simulation" }: {
  policies?: { id: string; label: string }[]; policyId?: string; version?: number; datasets: DatasetOption[]; datasetId?: string; label?: string;
}) {
  const [state, action, pending] = useActionState(simulateAction, START);
  return (
    <form action={action}>
      {policies ? (
        <label className="mb-4 block"><span className="label">Policy</span>
          <select name="policy" className="field" defaultValue={policyId} required>{policies.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
        </label>
      ) : <input type="hidden" name="policy" value={policyId} />}
      {version && <input type="hidden" name="version" value={version} />}
      <label className="block"><span className="label">Dataset</span>
        <select name="dataset" className="field" defaultValue={datasetId}>{datasets.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.count})</option>)}</select>
      </label>
      <button className="btn btn-primary mt-4 w-full" disabled={pending || !datasets.length}>{pending ? "Running…" : label}</button>
      <Feedback state={state} />
    </form>
  );
}

/** Reruns an edited policy on the same dataset in one click. */
export function RerunButton({ policyId, version, datasetId, children, primary }: { policyId: string; version?: number; datasetId: string; children: ReactNode; primary?: boolean }) {
  const [state, action, pending] = useActionState(simulateAction, START);
  return (
    <form action={action}>
      <input type="hidden" name="policy" value={policyId} /><input type="hidden" name="dataset" value={datasetId} />
      {version && <input type="hidden" name="version" value={version} />}
      <button className={`btn ${primary ? "btn-primary" : ""}`} disabled={pending}>{pending ? "Running…" : children}</button>
      <Feedback state={state} />
    </form>
  );
}

export function ApproveForm({ policyId, version }: { policyId: string; version: number }) {
  const [state, action, pending] = useActionState(approveAction, START);
  return (
    <form action={action}>
      <input type="hidden" name="policy" value={policyId} /><input type="hidden" name="version" value={version} />
      <label className="block"><span className="label">Your name</span><input name="approver" className="field" required minLength={2} maxLength={80} autoComplete="name" placeholder="Recorded in the audit log" /></label>
      <button className="btn btn-primary mt-3 w-full" disabled={pending}>{pending ? "Approving…" : `Approve version ${version}`}</button>
      <Feedback state={state} />
    </form>
  );
}

export function PublishDialog({ policyId, policyName, version, replaces }: { policyId: string; policyName: string; version: number; replaces: number | null }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, action, pending] = useActionState(publishAction, START);
  return (
    <>
      <button className="btn btn-primary w-full" onClick={() => dialog.current?.showModal()}>Publish version {version}</button>
      <dialog ref={dialog} aria-labelledby="publish-title" className="panel m-auto w-[min(30rem,calc(100vw-2rem))] p-6 text-text backdrop:bg-black/60">
        <h2 id="publish-title" className="!text-xl">Publish version {version}?</h2>
        <p className="mt-2 text-muted">“{policyName}” version {version} becomes the published policy.{replaces ? ` It replaces version ${replaces}, which stays in the history.` : ""}</p>
        <form action={action} className="mt-6 flex justify-end gap-2">
          <input type="hidden" name="policy" value={policyId} /><input type="hidden" name="version" value={version} />
          <button type="button" className="btn" onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="btn btn-primary" disabled={pending}>{pending ? "Publishing…" : "Publish"}</button>
        </form>
        <Feedback state={state} />
      </dialog>
    </>
  );
}

export function LoadDemoButton() {
  const [state, action, pending] = useActionState(loadDemoAction, START);
  return <form action={action}><button className="btn btn-primary" disabled={pending}>{pending ? "Loading demo data…" : "Load demo data"}</button><Feedback state={state} /></form>;
}

export function ImportForm() {
  const [state, action, pending] = useActionState(importAction, START);
  return (
    <form action={action}>
      <label className="block"><span className="label">CSV file</span><input type="file" name="file" accept=".csv,text/csv" required className="field file:mr-3 file:rounded file:border-0 file:bg-raised file:px-3 file:py-1 file:text-text" /></label>
      <label className="mt-4 block"><span className="label">Dataset name</span><input name="name" className="field" maxLength={100} placeholder="Uses the file name if left blank" /></label>
      <button className="btn btn-primary mt-4 w-full" disabled={pending}>{pending ? "Importing…" : "Import transactions"}</button>
      <Feedback state={state} />
    </form>
  );
}

export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState("Copy");
  return <button type="button" className="btn" aria-live="polite" onClick={async () => {
    try { await navigator.clipboard.writeText(text); setState("Copied"); } catch { setState("Select and copy"); }
    setTimeout(() => setState("Copy"), 2000);
  }}>{state}</button>;
}

/** Talks to the real endpoint from the browser. Nothing here is mocked. */
export function ConnectionCheck() {
  const [state, setState] = useState<{ busy?: boolean; error?: string; server?: string; tools?: { name: string; description: string }[] }>({});
  async function rpc(id: number, method: string, params: object) {
    const res = await fetch("/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(id > 1 && { "mcp-protocol-version": "2025-06-18" }) },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    const body = await res.text();
    if (res.status === 401) throw new Error("This server needs an access token, so the check cannot run from the browser. Use the URL with ?key= and your token in Claude.");
    const json = JSON.parse(body.trimStart().startsWith("{") ? body : (body.split("\n").find((l) => l.startsWith("data:") && l.includes("{")) ?? "").slice(5));
    if (json.error) throw new Error(json.error.message);
    return json.result;
  }
  async function check() {
    setState({ busy: true });
    try {
      const init = await rpc(1, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "policy-lab-web-check", version: "1.0.0" } });
      const { tools } = await rpc(2, "tools/list", {});
      setState({ server: `${init.serverInfo.name} ${init.serverInfo.version}`, tools });
    } catch (e) {
      setState({ error: `The check failed. ${(e as Error).message}` });
    }
  }
  return (
    <div>
      <button className="btn" onClick={check} disabled={state.busy}>{state.busy ? "Checking…" : "Check the connection"}</button>
      <div aria-live="polite">
        {state.error && <p className="error-text mt-3">{state.error}</p>}
        {state.tools && <>
          <p className="mt-4 font-medium">{state.server} answered with {state.tools.length} tools.</p>
          <dl className="mt-3 divide-y divide-line">{state.tools.map((t) => <div key={t.name} className="py-3"><dt className="font-medium">{t.name}</dt><dd className="max-w-[75ch] text-muted">{t.description}</dd></div>)}</dl>
        </>}
      </div>
    </div>
  );
}
