import type { Metadata } from "next";
import Link from "next/link";
import { DemoTag, PageHeader, Pager } from "@/components/ui";
import { formatMinor } from "@/lib/engine/money";
import { formatDay, intParam, plural } from "@/lib/format";
import { orNotFound } from "@/lib/page";
import { getTransactions, resolveDataset } from "@/lib/services/datasets";

export const metadata: Metadata = { title: "Dataset" };
const PAGE = 50;
export default async function DatasetPage({ params, searchParams }: PageProps<"/datasets/[id]">) {
  const d = await orNotFound(resolveDataset((await params).id));
  const page = intParam((await searchParams).page) ?? 1;
  const txs = (await getTransactions(d.id)).slice((page - 1) * PAGE, page * PAGE);
  return (
    <>
      <PageHeader title={d.name} tags={d.is_demo && <DemoTag />} actions={<Link className="btn btn-primary" href={`/simulate?dataset=${d.id}`}>Test a policy on this</Link>}>{d.description && <p>{d.description}</p>}<p>{plural(d.transaction_count, "transaction")}, {formatMinor(d.total_minor)} in total.</p></PageHeader>
      <div className="panel"><div className="overflow-x-auto"><table className="table"><thead><tr><th>Reference</th><th>Date</th><th>Vendor</th><th>Category</th><th>Department</th><th>Employee</th><th className="num">Amount</th></tr></thead>
        <tbody>{txs.map((t) => <tr key={t.id}><td className="whitespace-nowrap">{t.reference}</td><td className="whitespace-nowrap">{formatDay(t.date)}</td><td className="font-medium">{t.vendor}</td><td>{t.category}</td><td>{t.department}</td><td>{t.employee}</td><td className="num">{formatMinor(t.amount_minor)}</td></tr>)}</tbody></table></div>
        <Pager page={page} pageSize={PAGE} total={d.transaction_count} href={(p) => `/datasets/${d.id}?page=${p}`} /></div>
    </>
  );
}
