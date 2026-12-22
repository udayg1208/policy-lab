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
            <thead><tr><th>Name</th><th>Department</th><th>Latest version</th><th>Updated</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{policies.map((p) => (
              <tr key={p.id}>
                <td className="min-w-48"><Link href={`/policies/${p.id}`} className="link font-medium">{p.name}</Link> {p.is_demo && <DemoTag />}{p.description && <span className="block max-w-[52ch] text-muted">{p.description}</span>}</td>
                <td className="whitespace-nowrap">{p.current.department}</td>
                <td className="whitespace-nowrap">{p.current_version} <span className="ml-1.5"><StatusTag status={p.current.status} /></span>{p.published_version !== p.current_version && <span className="mt-1 block text-muted">{p.published_version ? `Version ${p.published_version} is published` : "Not published yet"}</span>}</td>
                <td className="whitespace-nowrap text-muted">{formatDateTime(p.updated_at)}<span className="block">{SOURCE_LABEL[p.current.created_by]}</span></td>
                <td className="num"><Link className="btn" href={`/policies/${p.id}/edit`} aria-label={`Edit ${p.name}`}>Edit</Link></td>
              </tr>))}</tbody>
          </table>
        ) : <EmptyState title="No policies yet" href="/policies/new" action="Create a policy">Create one here, or connect Claude and ask it to write one for you.</EmptyState>}
      </div>
    </>
  );
}
