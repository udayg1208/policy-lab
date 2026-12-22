import type { Metadata } from "next";
import { PolicyForm } from "@/components/policy-form";
import { PageHeader } from "@/components/ui";
import { orNotFound } from "@/lib/page";
import { previewDataset } from "@/lib/preview";
import { getPolicy, getVersion } from "@/lib/services/policies";

export const metadata: Metadata = { title: "Edit policy" };
export default async function EditPolicy({ params }: PageProps<"/policies/[id]/edit">) {
  const policy = await orNotFound(getPolicy((await params).id));
  const [version, dataset] = await Promise.all([getVersion(policy), previewDataset()]);
  return (
    <>
      <PageHeader title={`Edit ${policy.name}`}>You are editing version {version.version}.</PageHeader>
      <PolicyForm dataset={dataset} policy={{ id: policy.id, version: version.version, name: policy.name, description: policy.description, department: version.department, rules: version.rules }} />
    </>
  );
}
