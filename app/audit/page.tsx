import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader, Pager } from "@/components/ui";
import { formatDateTime, intParam, param, SOURCE_LABEL } from "@/lib/format";
import { listAudit, type Source } from "@/lib/services/audit";

export const metadata: Metadata = { title: "Audit log" };
const PAGE = 50;
const PATH = { policy: "policies", simulation: "simulations", dataset: "datasets" } as const;
export default async function Audit({ searchParams }: PageProps<"/audit">) {
  const q = await searchParams;
  const source = (Object.keys(SOURCE_LABEL) as Source[]).find((s) => s === param(q.source));
  const page = intParam(q.page) ?? 1;
  const { entries, total } = await listAudit({ source, limit: PAGE, offset: (page - 1) * PAGE });
  const href = (s?: Source, p = 1) => `/audit?${new URLSearchParams({ ...(s && { source: s }), ...(p > 1 && { page: String(p) }) })}`;
  return (
    <>
      <PageHeader title="Audit log">Every change, whether a person or Claude made it. Entries cannot be edited.</PageHeader>
      <nav aria-label="Filter by source" className="mb-4 flex flex-wrap gap-2"><Link className={`btn ${!source ? "!border-accent" : ""}`} href={href()}>All</Link>{(Object.keys(SOURCE_LABEL) as Source[]).map((s) => <Link key={s} className={`btn ${source === s ? "!border-accent" : ""}`} href={href(s)}>{SOURCE_LABEL[s]}</Link>)}</nav>
      <div className="panel">{entries.length ? <div className="overflow-x-auto"><table className="table"><thead><tr><th>What happened</th><th>Made from</th><th>When</th></tr></thead>
        <tbody>{entries.map((e) => <tr key={e.id}><td className="min-w-72"><Link className="link font-medium" href={`/${PATH[e.entity_type]}/${e.entity_id}`}>{e.summary}</Link><details className="mt-1 text-sm text-muted"><summary>Details</summary><pre className="mt-2 max-w-[80ch] overflow-x-auto whitespace-pre-wrap break-words">{JSON.stringify(e.details, null, 2)}</pre></details></td><td className="whitespace-nowrap">{SOURCE_LABEL[e.source]}</td><td className="whitespace-nowrap text-muted">{formatDateTime(e.at)}</td></tr>)}</tbody></table></div> : <EmptyState title="Nothing recorded here">Changes appear here as soon as they happen.</EmptyState>}
        <Pager page={page} pageSize={PAGE} total={total} href={(p) => href(source, p)} /></div>
    </>
  );
}
