import type { Metadata } from "next";
import Link from "next/link";
import { DemoTag, EmptyState, PageHeader, StatusTag } from "@/components/ui";
import { formatDateTime, SOURCE_LABEL } from "@/lib/format";
import { listPolicies } from "@/lib/services/policies";

export const metadata: Metadata = { title: "Policies" };
export default async function Policies() {
  const policies = await listPolicies();
  return (
    <>
      <PageHeader title="Policies" actions={<Link className="btn btn-primary" href="/policies/new">New policy</Link>}>Policies made here and policies made by Claude appear in the same list.</PageHeader>
      <div className="panel overflow-x-auto">
        {policies.length ? (
          <table className="table">
            <thead><tr><th>Name</th><th>Department</th><th>Latest version</th><th>Published</th><th>Saved from</th><th>Updated</th></tr></thead>
            <tbody>{policies.map((p) => (
              <tr key={p.id}>
                <td className="min-w-56"><Link href={`/policies/${p.id}`} className="link font-medium">{p.name}</Link> {p.is_demo && <DemoTag />}{p.description && <span className="block max-w-[52ch] text-muted">{p.description}</span>}</td>
                <td className="whitespace-nowrap">{p.current.department}</td>
                <td className="whitespace-nowrap">{p.current_version} <span className="ml-1.5"><StatusTag status={p.current.status} /></span></td>
                <td className="whitespace-nowrap">{p.published_version ? `Version ${p.published_version}` : <span className="text-muted">Not published</span>}</td>
                <td className="whitespace-nowrap">{SOURCE_LABEL[p.current.created_by]}</td>
                <td className="whitespace-nowrap text-muted">{formatDateTime(p.updated_at)}</td>
              </tr>))}</tbody>
          </table>
        ) : <EmptyState title="No policies yet" href="/policies/new" action="Create a policy">Create one here, or connect Claude and ask it to write one for you.</EmptyState>}
      </div>
    </>
  );
}
