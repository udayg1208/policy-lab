import type { Metadata } from "next";
import { PolicyForm } from "@/components/policy-form";
import { PageHeader } from "@/components/ui";
import { previewDataset } from "@/lib/preview";

export const metadata: Metadata = { title: "New policy" };
export default async function NewPolicy() {
  return <><PageHeader title="New policy">The preview updates as you type. Nothing is saved until you create the policy.</PageHeader><PolicyForm dataset={await previewDataset()} /></>;
}
