import "server-only";
import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { z } from "zod";
import { ALL_DEPARTMENTS, CATEGORIES, categoryRuleSchema, approvalTierSchema, rulesShape, type PolicyRules } from "@/lib/engine/schema";
import { RULE_PRECEDENCE, type Decision, type Totals } from "@/lib/engine/evaluate";
import { CURRENCY, toMajor } from "@/lib/engine/money";
import { listDatasets } from "@/lib/services/datasets";
import { publicMessage, ServiceError } from "@/lib/services/errors";
import { createPolicy, getPolicy, listPolicies, publishPolicy, updatePolicy, type Policy, type PolicyVersion } from "@/lib/services/policies";
import { comparePolicyVersions, getResults, getSimulation, ruleBreakdown, runSimulation, type Simulation } from "@/lib/services/simulations";

export const SERVER_INFO = { name: "policy-lab", title: "Policy Lab", version: "1.0.0" };

const INSTRUCTIONS = `Policy Lab tests company spending policies against transactions using fixed rules. It contains no AI: every outcome comes from deterministic code.

Amounts are in Indian rupees (${CURRENCY}), as plain numbers. Thresholds are exclusive: with a threshold of 25000, a transaction of exactly 25000 is allowed and 25000.01 needs approval.

When several rules match, the first in this order decides: ${RULE_PRECEDENCE.map((r) => r.title.toLowerCase()).join(", ")}.

Usual workflow: list_policies, then create_policy or update_policy (both save a draft), then simulate_transactions, then get_policy_impact to compare versions. A person must then approve the version in the Policy Lab web app. Only after that can publish_policy succeed. You cannot approve a policy, so give the user the policy link and ask them to review it.

Quote numbers from tool results as returned. Do not estimate or recalculate decisions.`;

const policyId = z.string().min(1).describe("Policy id (UUID) from list_policies or create_policy.");
const dataset = z.string().min(1).optional()
  .describe("Dataset name or id. Omit to use the default dataset. list_policies returns the available datasets.");
const versionNumber = z.number().int().positive();
const DECISIONS = ["allowed", "approval_required", "blocked"] as const satisfies readonly Decision[];

const money = z.number().describe(`Amount in ${CURRENCY}`);
const outcomeTotals = z.object({
  transactions: z.number(), allowed: z.number(), approval_required: z.number(), blocked: z.number(),
  total_amount: money, allowed_amount: money, approval_required_amount: money, blocked_amount: money,
});
const policyOut = z.object({
  policy_id: z.string(), name: z.string(), description: z.string(), department: z.string(),
  version: z.number(), status: z.string(), published_version: z.number().nullable(),
  approved_by: z.string().nullable(), simulations_of_this_version: z.number(),
  rules: rulesShape, change_note: z.string(), is_demo_data: z.boolean(), url: z.string(),
});
const simulationOut = z.object({
  simulation_id: z.string(), policy_id: z.string(), policy_name: z.string(), version: z.number(), department: z.string(),
  dataset: z.string(), is_demo_data: z.boolean(), run_at: z.string(), totals: outcomeTotals,
  out_of_scope_transactions: z.number().describe("Transactions skipped because they belong to other departments."),
  rules_applied: z.array(z.object({ rule: z.string(), decision: z.enum(DECISIONS), transactions: z.number(), amount: money })),
  fingerprint: z.string().describe("Identical for identical rules and transactions."), url: z.string(),
});
const resultOut = z.object({
  reference: z.string(), date: z.string(), vendor: z.string(), category: z.string(), department: z.string(), amount: money,
  decision: z.enum(DECISIONS), rule_id: z.string(), rule: z.string(), explanation: z.string(),
  approvers: z.array(z.string()), all_matched_rules: z.array(z.string()),
});

const describeTotals = (t: Totals): z.infer<typeof outcomeTotals> => ({
  transactions: t.total, allowed: t.allowed, approval_required: t.approval_required, blocked: t.blocked,
  total_amount: toMajor(t.amount.total), allowed_amount: toMajor(t.amount.allowed),
  approval_required_amount: toMajor(t.amount.approval_required), blocked_amount: toMajor(t.amount.blocked),
});

function ok<T extends object>(summary: string, data: T): CallToolResult & { structuredContent: T } {
  return { content: [{ type: "text", text: `${summary}\n\n${JSON.stringify(data, null, 2)}` }], structuredContent: data };
}

/** Service errors become readable tool errors that the client can act on. */
async function guard<R extends CallToolResult>(work: () => Promise<R>): Promise<R> {
  try {
    return await work();
  } catch (e) {
    return { isError: true, content: [{ type: "text", text: publicMessage(e) }] } as unknown as R;
  }
}

export function buildMcpServer(baseUrl: string): McpServer {
  const server = new McpServer(SERVER_INFO, {
    instructions: INSTRUCTIONS,
    // The tool list is fixed. Saying so stops clients holding a stream open to wait for changes.
    capabilities: { tools: { listChanged: false } },
  });

  const policyView = (p: Policy, v: PolicyVersion): z.infer<typeof policyOut> => ({
    policy_id: p.id, name: p.name, description: p.description, department: v.department, version: v.version, status: v.status,
    published_version: p.published_version, approved_by: v.approved_by, simulations_of_this_version: v.simulation_count,
    rules: v.rules as PolicyRules, change_note: v.change_note, is_demo_data: p.is_demo, url: `${baseUrl}/policies/${p.id}`,
  });
  const simulationView = async (s: Simulation): Promise<z.infer<typeof simulationOut>> => ({
    simulation_id: s.id, policy_id: s.policy_id, policy_name: s.policy_name, version: s.version, department: s.department,
    dataset: s.dataset_name, is_demo_data: s.dataset_is_demo, run_at: s.created_at.toISOString(),
    totals: {
      transactions: s.total_count, allowed: s.allowed_count, approval_required: s.approval_count, blocked: s.blocked_count,
      total_amount: toMajor(s.total_minor), allowed_amount: toMajor(s.allowed_minor),
      approval_required_amount: toMajor(s.approval_minor), blocked_amount: toMajor(s.blocked_minor),
    },
    out_of_scope_transactions: s.out_of_scope_count,
    rules_applied: (await ruleBreakdown(s.id)).map((r) => ({ rule: r.rule_label, decision: r.decision, transactions: r.count, amount: toMajor(r.amount_minor) })),
    fingerprint: s.fingerprint, url: `${baseUrl}/simulations/${s.id}`,
  });
  const headline = (s: Simulation) =>
    `"${s.policy_name}" version ${s.version} on "${s.dataset_name}": ${s.total_count} transactions, ${s.allowed_count} allowed, ${s.approval_count} need approval, ${s.blocked_count} blocked.`;

  server.registerTool("create_policy", {
    title: "Create policy",
    description: `Create a spending policy and save it as draft version 1. It is not live until it has been simulated, approved by a person in the web app, and published. Provide at least one rule. Categories: ${CATEGORIES.join(", ")}.`,
    inputSchema: z.strictObject({
      name: z.string().describe("Unique policy name, up to 100 characters."),
      department: z.string().default(ALL_DEPARTMENTS).describe(`Department the policy covers, or "${ALL_DEPARTMENTS}". Transactions from other departments are skipped in simulations.`),
      description: z.string().optional().describe("What the policy is for, up to 500 characters."),
      rules: rulesShape.describe("Spending rules. Amounts are in rupees."),
    }),
    outputSchema: policyOut,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, (input) => guard(async () => {
    const { policy, version } = await createPolicy(input, "mcp");
    return ok(`Created "${policy.name}" as a draft (version 1). Next, run simulate_transactions.`, policyView(policy, version));
  }));

  server.registerTool("list_policies", {
    title: "List policies",
    description: "List policies with the full rules and status of their latest version, plus the transaction datasets available for simulation. Start here to find a policy_id.",
    inputSchema: z.strictObject({
      department: z.string().optional().describe("Only policies for this department."),
      status: z.enum(["draft", "approved", "published", "superseded"]).optional().describe("Only policies whose latest version has this status."),
    }),
    outputSchema: z.object({
      policies: z.array(policyOut),
      datasets: z.array(z.object({
        dataset_id: z.string(), name: z.string(), description: z.string(), transactions: z.number(), total_amount: money,
        from: z.string().nullable(), to: z.string().nullable(), departments: z.array(z.string()), is_default: z.boolean(), is_demo_data: z.boolean(),
      })),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, (input) => guard(async () => {
    const [policies, datasets] = await Promise.all([listPolicies(input), listDatasets()]);
    return ok(`${policies.length} ${policies.length === 1 ? "policy" : "policies"} found.`, {
      policies: policies.map((p) => policyView(p, p.current)),
      datasets: datasets.map((d) => ({
        dataset_id: d.id, name: d.name, description: d.description, transactions: d.transaction_count, total_amount: toMajor(d.total_minor),
        from: d.first_date, to: d.last_date, departments: d.departments, is_default: d.is_default, is_demo_data: d.is_demo,
      })),
    });
  }));

  server.registerTool("update_policy", {
    title: "Update policy",
    description: "Change an existing policy. Changing rules or department saves a new draft version and leaves the published version live. Each rule section you send replaces that whole section, and sections you leave out stay as they are. So to add one vendor, send the full restricted_vendors list including the new one.",
    inputSchema: z.strictObject({
      policy_id: policyId,
      expected_version: versionNumber.optional().describe("The version you based this edit on. The update is refused if someone has saved a newer one."),
      name: z.string().optional(),
      department: z.string().optional(),
      description: z.string().optional(),
      // Declared without defaults: a default here would silently wipe sections the caller left out.
      rules: z.strictObject({
        approval_thresholds: z.array(approvalTierSchema).optional().describe("Replaces all approval thresholds."),
        hard_limit: rulesShape.shape.hard_limit.unwrap().optional().describe("Replaces the hard limit. null removes it."),
        restricted_vendors: z.array(z.string()).optional().describe("Replaces the whole restricted vendor list."),
        category_rules: z.array(categoryRuleSchema).optional().describe("Replaces all category restrictions."),
      }).optional(),
      change_note: z.string().optional().describe("Short reason for the change, shown in version history."),
    }),
    outputSchema: policyOut,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, (input) => guard(async () => {
    const { policy, version, newVersion } = await updatePolicy(input.policy_id, {
      name: input.name, department: input.department, description: input.description, rules: input.rules,
      changeNote: input.change_note, expectedVersion: input.expected_version,
    }, "mcp");
    return ok(newVersion
      ? `Saved version ${version.version} of "${policy.name}" as a draft. ${policy.published_version ? `Version ${policy.published_version} is still the published one. ` : ""}Next, run simulate_transactions or get_policy_impact.`
      : `Updated the details of "${policy.name}". The rules did not change, so it is still version ${version.version}.`, policyView(policy, version));
  }));

  server.registerTool("simulate_transactions", {
    title: "Simulate transactions",
    description: "Evaluate a policy version against every transaction in a dataset and save the outcome. Returns totals and which rules applied. The run appears in the web app immediately. Use get_simulation_results for individual transactions.",
    inputSchema: z.strictObject({
      policy_id: policyId,
      version: versionNumber.optional().describe("Version to test. Defaults to the latest."),
      dataset,
    }),
    outputSchema: simulationOut,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, (input) => guard(async () => {
    const s = await runSimulation({ policyId: input.policy_id, version: input.version, dataset: input.dataset }, "mcp");
    return ok(headline(s), await simulationView(s));
  }));

  server.registerTool("get_simulation_results", {
    title: "Get simulation results",
    description: "Get a saved simulation with each transaction's decision, the exact rule that decided it, an explanation and any approvers. Filter by decision and page with limit and offset.",
    inputSchema: z.strictObject({
      simulation_id: z.string().min(1).describe("Simulation id (UUID) from simulate_transactions."),
      decision: z.enum(DECISIONS).optional().describe("Only transactions with this decision."),
      limit: z.number().int().min(1).max(200).default(50),
      offset: z.number().int().min(0).default(0),
    }),
    outputSchema: z.object({
      simulation: simulationOut, results: z.array(resultOut),
      matching_results: z.number(), offset: z.number(), next_offset: z.number().nullable().describe("Pass as offset for the next page. null means this is the last page."),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, (input) => guard(async () => {
    const s = await getSimulation(input.simulation_id);
    const { items, total } = await getResults(s.id, input);
    const end = input.offset + items.length;
    return ok(`${headline(s)} Showing ${items.length} of ${total} matching results.`, {
      simulation: await simulationView(s),
      results: items.map((r) => ({
        reference: r.reference, date: r.date, vendor: r.vendor, category: r.category, department: r.department, amount: toMajor(r.amount_minor),
        decision: r.decision, rule_id: r.rule_id, rule: r.rule_label, explanation: r.explanation, approvers: r.approvers,
        all_matched_rules: r.matched_rules.map((m) => m.label),
      })),
      matching_results: total, offset: input.offset, next_offset: items.length > 0 && end < total ? end : null,
    });
  }));

  server.registerTool("get_policy_impact", {
    title: "Compare policy versions",
    description: "Compare two versions of a policy on the same dataset: outcome totals for each, and every transaction whose decision changes. Read-only. By default it compares the published version (or the previous version if none is published) with the latest.",
    inputSchema: z.strictObject({
      policy_id: policyId,
      from_version: versionNumber.optional().describe("Baseline version."),
      to_version: versionNumber.optional().describe("Version to compare with the baseline. Defaults to the latest."),
      dataset,
      max_changes: z.number().int().min(0).max(200).default(50).describe("Maximum changed transactions to list. The count always covers all of them."),
    }),
    outputSchema: z.object({
      policy_id: z.string(), policy_name: z.string(), dataset: z.string(), from_version: z.number(), to_version: z.number(),
      before: outcomeTotals, after: outcomeTotals,
      difference: z.object({ allowed: z.number(), approval_required: z.number(), blocked: z.number() }),
      changed_transactions: z.number(),
      changes: z.array(z.object({
        reference: z.string(), date: z.string(), vendor: z.string(), category: z.string(), department: z.string(), amount: money,
        before: z.string(), after: z.string(), before_rule: z.string().nullable(), after_rule: z.string().nullable(), explanation: z.string(),
      })),
      url: z.string(),
    }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, (input) => guard(async () => {
    const i = await comparePolicyVersions({ policyId: input.policy_id, from: input.from_version, to: input.to_version, dataset: input.dataset });
    const diff = (k: Decision) => i.after[k] - i.before[k];
    const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
    return ok(
      `Moving "${i.policy.name}" from version ${i.from.version} to ${i.to.version} changes ${i.changes.length} decisions: allowed ${signed(diff("allowed"))}, approval required ${signed(diff("approval_required"))}, blocked ${signed(diff("blocked"))}.`,
      {
        policy_id: i.policy.id, policy_name: i.policy.name, dataset: i.dataset.name, from_version: i.from.version, to_version: i.to.version,
        before: describeTotals(i.before), after: describeTotals(i.after),
        difference: { allowed: diff("allowed"), approval_required: diff("approval_required"), blocked: diff("blocked") },
        changed_transactions: i.changes.length,
        changes: i.changes.slice(0, input.max_changes).map(({ amount_minor, ...c }) => ({ ...c, amount: toMajor(amount_minor) })),
        url: `${baseUrl}/policies/${i.policy.id}/compare?from=${i.from.version}&to=${i.to.version}&dataset=${i.dataset.id}`,
      },
    );
  }));

  server.registerTool("publish_policy", {
    title: "Publish policy",
    description: "Publish a policy version that a person has already approved in the Policy Lab web app. It replaces the currently published version. Draft versions are refused. Ask the user to confirm the exact policy and version before calling this.",
    inputSchema: z.strictObject({
      policy_id: policyId,
      version: versionNumber.describe("The approved version to publish."),
      confirm: z.boolean().describe("Set to true only after the user has explicitly confirmed publishing this version."),
    }),
    outputSchema: policyOut,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  }, (input) => guard(async () => {
    if (!input.confirm) {
      const p = await getPolicy(input.policy_id);
      throw new ServiceError("invalid", `Nothing was published. Ask the user to confirm publishing version ${input.version} of "${p.name}", then call again with confirm set to true.`);
    }
    const { policy, version } = await publishPolicy(input.policy_id, input.version, "mcp");
    return ok(`Published version ${version.version} of "${policy.name}".`, policyView(policy, version));
  }));

  return server;
}
