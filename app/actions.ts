"use server";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { parseTransactionsCsv } from "@/lib/engine/csv";
import { publicMessage } from "@/lib/services/errors";
import { seed } from "@/lib/demo-seed";
import { countRows, createDataset } from "@/lib/services/datasets";
import { approveVersion, createPolicy, publishPolicy, updatePolicy } from "@/lib/services/policies";
import { runSimulation } from "@/lib/services/simulations";

export interface ActionState { error?: string; errors?: string[]; done?: string }

export async function savePolicy(input: { id?: string; expectedVersion?: number; name: string; description: string; department: string; rules: unknown; changeNote: string }): Promise<ActionState> {
  let id: string;
  try {
    const { policy } = input.id
      ? await updatePolicy(input.id, { name: input.name, description: input.description, department: input.department, rules: input.rules as object, changeNote: input.changeNote, expectedVersion: input.expectedVersion }, "web")
      : await createPolicy(input, "web");
    id = policy.id;
  } catch (e) {
    return { error: publicMessage(e) };
  }
  redirect(`/policies/${id}`);
}

const text = (f: FormData, key: string) => { const v = f.get(key); return typeof v === "string" && v.trim() ? v.trim() : undefined; };

export async function simulateAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  let id: string;
  try {
    const policyId = text(form, "policy");
    if (!policyId) return { error: "Choose a policy." };
    const version = text(form, "version");
    id = (await runSimulation({ policyId, version: version ? Number(version) : undefined, dataset: text(form, "dataset") }, "web")).id;
  } catch (e) {
    return { error: publicMessage(e) };
  }
  redirect(`/simulations/${id}`);
}

export async function approveAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  try {
    await approveVersion(text(form, "policy") ?? "", Number(text(form, "version")), text(form, "approver") ?? "");
  } catch (e) {
    return { error: publicMessage(e) };
  }
  refresh();
  return { done: "Approved." };
}

export async function publishAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  try {
    await publishPolicy(text(form, "policy") ?? "", Number(text(form, "version")), "web");
  } catch (e) {
    return { error: publicMessage(e) };
  }
  refresh();
  return { done: "Published." };
}

export async function importAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  let id: string;
  try {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return { error: "Choose a CSV file." };
    if (file.size > 900_000) return { error: "The file is too large. The maximum is 900 KB." };
    const { transactions, errors } = parseTransactionsCsv(await file.text());
    if (errors.length) {
      return { error: `Nothing was imported. Fix ${errors.length === 1 ? "this problem" : `these ${errors.length} problems`} and try again.`, errors: errors.slice(0, 20) };
    }
    id = await createDataset({ name: text(form, "name") ?? file.name.replace(/\.csv$/i, ""), transactions }, "web");
  } catch (e) {
    return { error: publicMessage(e) };
  }
  redirect(`/datasets/${id}`);
}

/** Offered only on an empty dashboard, and refused once any data exists. */
export async function loadDemoAction(_prev: ActionState): Promise<ActionState> {
  try {
    if ((await countRows()) > 0) return { error: "Policy Lab already has data, so nothing was added. Reload the page." };
    await seed();
  } catch (e) {
    return { error: publicMessage(e) };
  }
  refresh();
  return { done: "Demo data loaded." };
}
