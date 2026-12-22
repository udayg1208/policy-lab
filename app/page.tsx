import Link from "next/link";
import { LoadDemoButton } from "@/components/forms";
import { SimulationTable } from "@/components/simulation-table";
import { DECISION_META, DecisionIcon, EmptyState, OutcomeBar, OutcomeCounts, PageHeader } from "@/components/ui";
import { formatMinor } from "@/lib/engine/money";
import { formatCount, plural } from "@/lib/format";
import { listDatasets } from "@/lib/services/datasets";
import { getDashboard } from "@/lib/services/simulations";

export default async function Dashboard() {
  const { totals: t, policies, rules, recent } = await getDashboard();
  if (policies.total === 0 && (await listDatasets()).length === 0) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <section className="panel p-8">
          <h2 className="!text-xl">Start with sample data</h2>
          <p className="mb-5 mt-1 max-w-[60ch] text-muted">Policy Lab is empty. Load four policies and 252 fictional transactions for a made-up company, Kestrel Robotics, or import your own CSV on the Datasets page.</p>
          <LoadDemoButton />
        </section>
      </>
    );
  }
  const max = Math.max(1, ...rules.map((r) => r.count));
  return (
    <>
      <PageHeader title="Dashboard" actions={<><Link className="btn" href="/simulate">Run simulation</Link><Link className="btn btn-primary" href="/policies/new">New policy</Link></>}>
        How your spending policies would have treated past transactions.
      </PageHeader>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="panel p-6">
          <div className="mb-5 flex flex-wrap items-baseline gap-x-3"><span className="text-5xl font-semibold tracking-tight">{formatCount(t.tested)}</span><span className="text-muted">transactions tested across {plural(t.simulations, "simulation")}</span></div>
          <OutcomeBar counts={t} tall />
          <div className="mt-5"><OutcomeCounts counts={t} details={{ allowed: "Went straight through", approval_required: `${formatMinor(t.approval_minor)} held for review`, blocked: `${formatMinor(t.blocked_minor)} stopped` }} /></div>
        </section>
        <section className="panel flex flex-col p-6">
          <div className="flex items-baseline gap-3"><span className="text-5xl font-semibold tracking-tight">{formatCount(policies.total)}</span><span className="text-muted">{policies.total === 1 ? "policy" : "policies"}</span></div>
          <dl className="mt-auto divide-y divide-line pt-5 text-sm [&>div]:flex [&>div]:justify-between [&>div]:py-2.5 [&_dt]:text-muted [&_dd]:font-semibold">
            <div><dt>Have a published version</dt><dd>{policies.published}</dd></div>
            <div><dt>Approved, ready to publish</dt><dd>{policies.approved}</dd></div>
            <div><dt>Latest version is a draft</dt><dd>{policies.draft}</dd></div>
          </dl>
        </section>
      </div>
      <section className="panel mt-5">
        <div className="flex items-center justify-between px-5 pb-1 pt-5"><h2>Recent simulations</h2>{recent.length > 0 && <Link className="link text-sm" href="/simulations">View all</Link>}</div>
        {recent.length ? <SimulationTable items={recent} /> : <EmptyState title="No simulations yet" href="/policies/new" action="Create a policy">Create a policy here or ask Claude to create one, then test it against transactions.</EmptyState>}
      </section>
      {rules.length > 0 && (
        <section className="panel mt-5 p-5">
          <h2>Rules that stopped or held spend most often</h2>
          <p className="text-sm text-muted">Transactions decided by each rule, across all simulations.</p>
          <ul className="mt-4 grid gap-3">
            {rules.map((r) => (
              <li key={r.rule_label + r.decision} className="grid items-center gap-x-4 gap-y-1 text-sm sm:grid-cols-[17rem_1fr]" title={`${r.rule_label}: ${r.count}, ${DECISION_META[r.decision].label}`}>
                <span className="flex min-w-0 items-center gap-2"><DecisionIcon decision={r.decision} size={14} /><span className="truncate">{r.rule_label}</span></span>
                <span className="flex items-center gap-2 pr-10"><span className="h-3.5 min-w-1 rounded-r" style={{ width: `${(r.count / max) * 100}%`, background: DECISION_META[r.decision].color }} /><span className="tabular-nums">{formatCount(r.count)}</span></span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
