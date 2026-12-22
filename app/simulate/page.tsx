import type { Metadata } from "next";
import { SimulateForm } from "@/components/forms";
import { DecisionLabel, EmptyState, PageHeader } from "@/components/ui";
import { RULE_PRECEDENCE } from "@/lib/engine/evaluate";
import { param } from "@/lib/format";
import { listDatasets } from "@/lib/services/datasets";
import { listPolicies } from "@/lib/services/policies";

export const metadata: Metadata = { title: "Simulator" };
export default async function Simulate({ searchParams }: PageProps<"/simulate">) {
  const q = await searchParams;
  const [policies, datasets] = await Promise.all([listPolicies(), listDatasets()]);
  return (
    <>
      <PageHeader title="Simulator">Run a policy’s latest version against a set of transactions.</PageHeader>
      <div className="grid items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
        <section className="panel p-6">
          {!policies.length ? <EmptyState title="No policies yet" href="/policies/new" action="Create a policy">You need a policy before you can test it.</EmptyState>
            : !datasets.length ? <EmptyState title="No transactions yet" href="/datasets" action="Import a CSV">Import past transactions to test against.</EmptyState>
              : <SimulateForm policies={policies.map((p) => ({ id: p.id, label: `${p.name} (version ${p.current_version})` }))} policyId={param(q.policy)} datasetId={param(q.dataset)} datasets={datasets.map((d) => ({ id: d.id, name: d.name, count: d.transaction_count }))} />}
        </section>
        <section className="panel overflow-x-auto pt-5">
          <h2 className="px-5">How each transaction is decided</h2>
          <p className="max-w-[70ch] px-5 pb-2 text-sm text-muted">Rules are checked in this order and the first match decides. An amount equal to a limit is within it. Only a greater amount goes over.</p>
          <table className="table"><thead><tr><th className="num">Order</th><th>Rule</th><th>Decision</th><th>When it applies</th></tr></thead>
            <tbody>{RULE_PRECEDENCE.map((r, i) => <tr key={r.type}><td className="num">{i + 1}</td><td className="whitespace-nowrap font-medium">{r.title}</td><td><DecisionLabel decision={r.decision} /></td><td className="min-w-56 text-muted">{r.summary}</td></tr>)}</tbody></table>
        </section>
      </div>
    </>
  );
}
