import type { Metadata } from "next";
import Link from "next/link";
import { RerunButton } from "@/components/forms";
import { countsOf } from "@/components/simulation-table";
import { SpendLine } from "@/components/spend-line";
import { DECISION_META, DECISION_ORDER, DecisionIcon, DecisionLabel, DemoTag, EmptyState, OutcomeBar, OutcomeCounts, PageHeader, Pager } from "@/components/ui";
import type { Decision } from "@/lib/engine/evaluate";
import { formatMinor } from "@/lib/engine/money";
import { formatCount, formatDateTime, formatDay, intParam, param, plural, SOURCE_LABEL } from "@/lib/format";
import { orNotFound } from "@/lib/page";
import { getPolicy } from "@/lib/services/policies";
import { getResults, getSimulation, ruleBreakdown } from "@/lib/services/simulations";

export const metadata: Metadata = { title: "Simulation results" };
const PAGE = 50;
export default async function SimulationPage({ params, searchParams }: PageProps<"/simulations/[id]">) {
  const s = await orNotFound(getSimulation((await params).id));
  const q = await searchParams;
  const decision = DECISION_ORDER.find((d) => d === param(q.decision)) as Decision | undefined;
  const page = intParam(q.page) ?? 1;
  const [policy, all, table, rules] = await Promise.all([getPolicy(s.policy_id), getResults(s.id, { limit: 2000 }), getResults(s.id, { decision, limit: PAGE, offset: (page - 1) * PAGE }), ruleBreakdown(s.id)]);
  const counts = countsOf(s);
  const href = (d?: Decision, p = 1) => `/simulations/${s.id}?${new URLSearchParams({ ...(d && { decision: d }), ...(p > 1 && { page: String(p) }) })}`;
  const newer = policy.current_version > s.version;
  return (
    <>
      <PageHeader title="Simulation results" tags={s.dataset_is_demo && <DemoTag />}
        actions={<><Link className="btn" href={`/policies/${s.policy_id}/edit`}>Edit policy</Link><RerunButton policyId={s.policy_id} version={policy.current_version} datasetId={s.dataset_id} primary>{newer ? `Rerun with version ${policy.current_version}` : "Rerun"}</RerunButton></>}>
        <p><Link className="link" href={`/policies/${s.policy_id}?version=${s.version}`}>{s.policy_name}, version {s.version}</Link> on <Link className="link" href={`/datasets/${s.dataset_id}`}>{s.dataset_name}</Link></p>
        <p>Run from {SOURCE_LABEL[s.source].toLowerCase().replace("mcp", "MCP")}, {formatDateTime(s.created_at)}. Fingerprint <span title="Identical rules and transactions always give this same fingerprint.">{s.fingerprint}</span>.</p>
      </PageHeader>
      <section className="panel p-6">
        <OutcomeBar counts={counts} tall />
        <div className="mt-5"><OutcomeCounts counts={counts} details={{ allowed: formatMinor(s.allowed_minor), approval_required: formatMinor(s.approval_minor), blocked: formatMinor(s.blocked_minor) }} /></div>
        {s.out_of_scope_count > 0 && <p className="mt-4 text-sm text-muted">{plural(s.out_of_scope_count, "transaction")} from other departments {s.out_of_scope_count === 1 ? "was" : "were"} skipped, because this policy covers {s.department}.</p>}
      </section>
      <section className="panel mt-5 p-6"><h2 className="mb-4">Where the spend falls</h2><SpendLine rules={s.rules} points={all.items.map((r) => ({ id: r.reference, vendor: r.vendor, amountMinor: r.amount_minor, decision: r.decision, rule: r.rule_label }))} /></section>
      <section className="panel mt-5"><h2 className="px-5 pt-5">Rules applied</h2><div className="overflow-x-auto"><table className="table"><thead><tr><th>Rule</th><th>Decision</th><th className="num">Transactions</th><th className="num">Amount</th></tr></thead>
        <tbody>{rules.map((r) => <tr key={r.rule_label}><td className="font-medium">{r.rule_label}</td><td><DecisionLabel decision={r.decision} /></td><td className="num">{formatCount(r.count)}</td><td className="num">{formatMinor(r.amount_minor)}</td></tr>)}</tbody></table></div></section>
      <section className="panel mt-5" id="transactions">
        <div className="flex flex-wrap items-center justify-between gap-3 p-5 pb-3"><h2>Transactions</h2>
          <nav aria-label="Filter by decision" className="flex flex-wrap gap-2">
            <Link scroll={false} aria-current={!decision ? "true" : undefined} className={`btn ${!decision ? "!border-accent" : ""}`} href={href()}>All {formatCount(s.total_count)}</Link>
            {DECISION_ORDER.map((d) => <Link scroll={false} key={d} aria-current={decision === d ? "true" : undefined} className={`btn ${decision === d ? "!border-accent" : ""}`} href={href(d)}><DecisionIcon decision={d} size={14} />{DECISION_META[d].label} {formatCount(counts[d])}</Link>)}
          </nav></div>
        {table.items.length ? <div className="overflow-x-auto"><table className="table">
          <thead><tr><th>Transaction</th><th>Category</th><th className="num">Amount</th><th>Decision</th><th>Matched rule and reason</th></tr></thead>
          <tbody>{table.items.map((r) => <tr key={r.position}>
            <td className="min-w-48"><span className="font-medium">{r.vendor}</span><span className="block text-muted">{r.reference}, {formatDay(r.date)}</span></td>
            <td className="min-w-36">{r.category}<span className="block text-muted">{r.department}{r.employee && `, ${r.employee}`}</span></td>
            <td className="num">{formatMinor(r.amount_minor)}</td>
            <td><DecisionLabel decision={r.decision} />{r.approvers.length > 0 && <span className="block pl-6 text-muted">{r.approvers.join(" and ")}</span>}</td>
            <td className="min-w-72"><span className="font-medium">{r.rule_label}</span><span className="block text-muted">{r.explanation}</span></td>
          </tr>)}</tbody></table></div> : <EmptyState title="No transactions here">No transactions had this decision.</EmptyState>}
        <Pager page={page} pageSize={PAGE} total={table.total} href={(p) => href(decision, p)} />
      </section>
    </>
  );
}
