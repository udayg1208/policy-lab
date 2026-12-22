import type { Metadata } from "next";
import Link from "next/link";
import { SimulationTable } from "@/components/simulation-table";
import { EmptyState, PageHeader, Pager } from "@/components/ui";
import { intParam } from "@/lib/format";
import { listSimulations } from "@/lib/services/simulations";

export const metadata: Metadata = { title: "Simulations" };
export default async function Simulations({ searchParams }: PageProps<"/simulations">) {
  const page = intParam((await searchParams).page) ?? 1;
  const { items, total } = await listSimulations({ limit: 25, offset: (page - 1) * 25 });
  return (
    <>
      <PageHeader title="Simulations" actions={<Link className="btn btn-primary" href="/simulate">Run simulation</Link>}>Every run is kept, with the policy version it tested.</PageHeader>
      <div className="panel">{items.length ? <SimulationTable items={items} /> : <EmptyState title="No simulations here" href="/simulate" action="Run simulation">Test a policy against transactions to see the outcome.</EmptyState>}
        <Pager page={page} pageSize={25} total={total} href={(p) => `/simulations?page=${p}`} /></div>
    </>
  );
}
