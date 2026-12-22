import type { Metadata } from "next";
import Link from "next/link";
import { ApproveForm, PublishDialog, SimulateForm } from "@/components/forms";
import { RuleList } from "@/components/rule-list";
import { SimulationTable } from "@/components/simulation-table";
import { SpendLine } from "@/components/spend-line";
import { DemoTag, PageHeader, StatusTag } from "@/components/ui";
import { formatDateTime, intParam, SOURCE_LABEL } from "@/lib/format";
import { orNotFound } from "@/lib/page";
import { listDatasets } from "@/lib/services/datasets";
import { getPolicy, getVersion, listVersions } from "@/lib/services/policies";
import { getResults, listSimulations } from "@/lib/services/simulations";

export const metadata: Metadata = { title: "Policy" };
export default async function PolicyPage({ params, searchParams }: PageProps<"/policies/[id]">) {
  const policy = await orNotFound(getPolicy((await params).id));
  const version = await orNotFound(getVersion(policy, intParam((await searchParams).version)));
  const [versions, sims, datasets] = await Promise.all([listVersions(policy.id), listSimulations({ policyId: policy.id, limit: 10 }), listDatasets()]);
  const latestRun = sims.items.find((s) => s.version === version.version);
  const results = latestRun ? (await getResults(latestRun.id, { limit: 2000 })).items : [];
  const isLatest = version.version === policy.current_version;
  const compareFrom = policy.published_version && policy.published_version !== policy.current_version ? policy.published_version : policy.current_version - 1;

  return (
    <>
      <PageHeader title={policy.name} tags={<><StatusTag status={version.status} />{policy.is_demo && <DemoTag />}</>}
        actions={<>{versions.length > 1 && <Link className="btn" href={`/policies/${policy.id}/compare?from=${compareFrom}&to=${policy.current_version}`}>Compare versions</Link>}<Link className="btn btn-primary" href={`/policies/${policy.id}/edit`}>Edit policy</Link></>}>
        {policy.description && <p>{policy.description}</p>}
        <p>Version {version.version} for {version.department.toLowerCase() === "all departments" ? "all departments" : version.department}, saved from {SOURCE_LABEL[version.created_by].toLowerCase().replace("mcp", "MCP")}.</p>
      </PageHeader>
      {!isLatest && <p className="panel mb-5 px-5 py-3">You are viewing an older version. <Link className="link" href={`/policies/${policy.id}`}>See version {policy.current_version}</Link></p>}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="grid min-w-0 gap-5">
          <section className="panel p-5 sm:p-6">
            <h2 className="mb-4">{latestRun ? `Spend scale, with ${latestRun.dataset_name}` : "Spend scale"}</h2>
            <SpendLine rules={version.rules} points={results.map((r) => ({ id: r.reference, vendor: r.vendor, amountMinor: r.amount_minor, decision: r.decision, rule: r.rule_label }))} />
          </section>
          <section className="panel p-5 sm:p-6">
            <h2>Rules</h2>
            <p className="mb-2 text-sm text-muted">Checked from top to bottom. The first match decides.</p>
            <RuleList rules={version.rules} />
          </section>
        </div>
        <aside className="grid gap-5">
          <section className="panel p-5"><h2 className="mb-4">Test version {version.version}</h2><SimulateForm policyId={policy.id} version={version.version} datasets={datasets.map((d) => ({ id: d.id, name: d.name, count: d.transaction_count }))} /></section>
          <section className="panel p-5">
            {version.status === "draft" && isLatest && version.simulation_count > 0 && <><h2 className="mb-3">Approve this version</h2><ApproveForm policyId={policy.id} version={version.version} /></>}
            {version.status === "draft" && isLatest && version.simulation_count === 0 && <><h2>Next: run a simulation</h2><p className="mt-1 text-muted">A version can be approved after it has been tested at least once.</p></>}
            {version.status === "draft" && !isLatest && <><h2>Replaced draft</h2><p className="mt-1 text-muted">This draft was replaced by a newer version and cannot be approved.</p></>}
            {version.status === "approved" && <><h2>Approved</h2><p className="mb-4 mt-1 text-muted">By {version.approved_by}, {formatDateTime(version.approved_at!)}.</p><PublishDialog policyId={policy.id} policyName={policy.name} version={version.version} replaces={policy.published_version} /></>}
            {version.status === "published" && <><h2>Published</h2><p className="mt-1 text-muted">{formatDateTime(version.published_at!)}. Approved by {version.approved_by}.</p></>}
            {version.status === "superseded" && <><h2>Superseded</h2><p className="mt-1 text-muted">Version {policy.published_version} is now the published one.</p></>}
          </section>
        </aside>
      </div>
      <section className="panel mt-5">
        <h2 className="px-5 pt-5">Version history</h2>
        <div className="overflow-x-auto"><table className="table">
          <thead><tr><th>Version</th><th>Status</th><th>Change</th><th>Saved from</th><th className="num">Simulations</th><th>Saved</th></tr></thead>
          <tbody>{versions.map((v) => <tr key={v.id}><td><Link className="link font-medium" href={`/policies/${policy.id}?version=${v.version}`}>Version {v.version}</Link></td><td><StatusTag status={v.status} /></td><td className="min-w-48">{v.change_note || <span className="text-muted">No note</span>}</td><td className="whitespace-nowrap">{SOURCE_LABEL[v.created_by]}</td><td className="num">{v.simulation_count}</td><td className="whitespace-nowrap text-muted">{formatDateTime(v.created_at)}</td></tr>)}</tbody>
        </table></div>
      </section>
      {sims.items.length > 0 && <section className="panel mt-5"><h2 className="px-5 pt-5">Simulations of this policy</h2><SimulationTable items={sims.items} showPolicy={false} /></section>}
    </>
  );
}
