import type { Metadata } from "next";
import Link from "next/link";
import { ImportForm } from "@/components/forms";
import { DemoTag, EmptyState, PageHeader } from "@/components/ui";
import { CATEGORIES } from "@/lib/engine/schema";
import { MAX_ROWS } from "@/lib/engine/csv";
import { formatMinor } from "@/lib/engine/money";
import { formatCount, formatDay } from "@/lib/format";
import { listDatasets } from "@/lib/services/datasets";

export const metadata: Metadata = { title: "Datasets" };
export default async function Datasets() {
  const datasets = await listDatasets();
  return (
    <>
      <PageHeader title="Datasets">Transactions you can test policies against.</PageHeader>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="panel overflow-x-auto">{datasets.length ? <table className="table"><thead><tr><th>Name</th><th className="num">Transactions</th><th className="num">Total</th><th>Period</th></tr></thead>
          <tbody>{datasets.map((d) => <tr key={d.id}><td className="min-w-56"><Link className="link font-medium" href={`/datasets/${d.id}`}>{d.name}</Link> {d.is_demo && <DemoTag />}<span className="block max-w-[50ch] text-muted">{d.description}{d.is_default && " Used by default."}</span></td><td className="num">{formatCount(d.transaction_count)}</td><td className="num">{formatMinor(d.total_minor)}</td><td className="min-w-32">{d.first_date && <>{formatDay(d.first_date)} to {formatDay(d.last_date!)}</>}</td></tr>)}</tbody></table>
          : <EmptyState title="No datasets yet">Import a CSV of past transactions to get started.</EmptyState>}</div>
        <section className="panel p-5"><h2 className="mb-4">Import a CSV</h2><ImportForm />
          <div className="mt-5 border-t border-line pt-4 text-sm text-muted"><p><a className="link" href="/sample-transactions.csv" download>Download a sample file</a></p><p className="mt-2">Up to {formatCount(MAX_ROWS)} rows, amounts in rupees, dates as YYYY-MM-DD.</p><p className="mt-2">Categories: {CATEGORIES.join(", ")}.</p><p className="mt-2">This is a public demo. Do not upload real company data.</p></div></section>
      </div>
    </>
  );
}
