import type { Metadata } from "next";
import Link from "next/link";
import { DECISION_META, DECISION_ORDER, DecisionIcon, DecisionLabel, EmptyState, OutcomeBar, PageHeader } from "@/components/ui";
import type { Decision } from "@/lib/engine/evaluate";
import { formatMinor } from "@/lib/engine/money";
import { formatCount, formatDay, intParam, param, plural } from "@/lib/format";
import { orNotFound } from "@/lib/page";
import { listDatasets } from "@/lib/services/datasets";
import { ServiceError } from "@/lib/services/errors";
import { getPolicy } from "@/lib/services/policies";
import { comparePolicyVersions, type Impact } from "@/lib/services/simulations";

export const metadata: Metadata = { title: "Compare versions" };
const Outcome = ({ value }: { value: Decision | "out_of_scope" }) => value === "out_of_scope" ? <span className="text-muted">Out of scope</span> : <DecisionLabel decision={value} />;

export default async function Compare({ params, searchParams }: PageProps<"/policies/[id]/compare">) {
  const policy = await orNotFound(getPolicy((await params).id));
  const q = await searchParams;
  const datasets = await listDatasets();
  let impact: Impact | null = null;
  let problem = "";
  try {
    impact = await comparePolicyVersions({ policyId: policy.id, from: intParam(q.from), to: intParam(q.to), dataset: param(q.dataset) });
  } catch (e) {
    if (!(e instanceof ServiceError)) throw e;
    problem = e.message;
  }
  const versions = Array.from({ length: policy.current_version }, (_, i) => i + 1);
  return (
    <>
      <PageHeader title="Compare versions"><Link className="link" href={`/policies/${policy.id}`}>{policy.name}</Link></PageHeader>
      <form className="panel mb-5 grid items-end gap-4 p-5 sm:grid-cols-[1fr_1fr_2fr_auto]">
        {(["from", "to"] as const).map((k) => <label key={k}><span className="label">{k === "from" ? "Baseline" : "Compare with"}</span><select className="field" name={k} defaultValue={impact ? impact[k].version : intParam(q[k])}>{versions.map((v) => <option key={v} value={v}>Version {v}</option>)}</select></label>)}
        <label><span className="label">Dataset</span><select className="field" name="dataset" defaultValue={impact?.dataset.id ?? param(q.dataset)}>{datasets.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <button className="btn btn-primary">Compare</button>
      </form>
      {!impact ? <div className="panel"><EmptyState title="Nothing to compare yet">{problem}</EmptyState></div> : <>
        <section className="panel p-6">
          <h2>{impact.changes.length === 0 ? "No decisions change" : `${plural(impact.changes.length, "decision")} would change`}</h2>
          <div className="mt-4 grid gap-3">{([["from", impact.before], ["to", impact.after]] as const).map(([k, totals]) => <div key={k} className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[6rem_1fr]"><span className="text-muted">Version {impact[k].version}</span><OutcomeBar counts={totals} tall /></div>)}</div>
          <div className="mt-5 overflow-x-auto"><table className="table"><thead><tr><th>Decision</th><th className="num">Version {impact.from.version}</th><th className="num">Version {impact.to.version}</th><th className="num">Change</th><th className="num">Change in value</th></tr></thead>
            <tbody>{DECISION_ORDER.map((d) => { const n = impact.after[d] - impact.before[d]; const v = impact.after.amount[d] - impact.before.amount[d]; const sign = (x: number) => x > 0 ? "+" : x < 0 ? "−" : ""; return <tr key={d}><td><span className="inline-flex items-center gap-2"><DecisionIcon decision={d} />{DECISION_META[d].label}</span></td><td className="num">{formatCount(impact.before[d])}</td><td className="num">{formatCount(impact.after[d])}</td><td className="num font-semibold">{sign(n)}{Math.abs(n)}</td><td className="num">{sign(v)}{formatMinor(Math.abs(v))}</td></tr>; })}</tbody></table></div>
        </section>
        {impact.changes.length > 0 && <section className="panel mt-5"><h2 className="px-5 pt-5">Transactions that change</h2><div className="overflow-x-auto"><table className="table">
          <thead><tr><th>Transaction</th><th className="num">Amount</th><th>Before</th><th>After</th><th>Why</th></tr></thead>
          <tbody>{impact.changes.slice(0, 200).map((c) => <tr key={c.reference}><td className="min-w-44"><span className="font-medium">{c.vendor}</span><span className="block text-muted">{c.reference}, {formatDay(c.date)}</span></td><td className="num">{formatMinor(c.amount_minor)}</td><td><Outcome value={c.before} /></td><td><Outcome value={c.after} /></td><td className="min-w-64 text-muted">{c.explanation}</td></tr>)}</tbody>
        </table></div>{impact.changes.length > 200 && <p className="px-5 py-3 text-sm text-muted">The first 200 are shown.</p>}</section>}
      </>}
    </>
  );
}
