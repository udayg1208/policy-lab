import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { POST } from "@/app/api/mcp/route";
import { pool, rows } from "@/lib/db";
import { DEMO_DATASETS } from "@/lib/demo-data";
import { createDataset } from "@/lib/services/datasets";
import { approveVersion } from "@/lib/services/policies";
import { getDashboard } from "@/lib/services/simulations";
import { resetTestDatabase } from "./db";

/* A real MCP client speaking Streamable HTTP to the real route handler, backed by a real Postgres. */
let client: Client;
const connect = async (url = "http://policy.test/api/mcp") => {
  const c = new Client({ name: "test", version: "1.0.0" });
  await c.connect(new StreamableHTTPClientTransport(new URL(url), { fetch: (u, init) => POST(new Request(u, init)) }));
  return c;
};
type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
async function call(name: string, args: object): Promise<Json> {
  const r = await client.callTool({ name, arguments: args as Json });
  if (r.isError) throw new Error((r.content as { text: string }[])[0].text);
  return r.structuredContent as Json;
}

beforeAll(async () => {
  await resetTestDatabase();
  for (const d of DEMO_DATASETS) await createDataset({ ...d, isDemo: true }, "seed");
  client = await connect();
});
afterAll(async () => { await client?.close(); await pool().end(); });

const rules = {
  approval_thresholds: [{ above: 25000, approver: "Department head" }],
  hard_limit: 200000,
  restricted_vendors: ["Nimbus Traders"],
  category_rules: [{ category: "Gift Cards", action: "block" }],
};
let policyId: string;
let simulationId: string;

describe("protocol", () => {
  it("identifies itself and lists exactly the seven documented tools with schemas", async () => {
    expect(client.getServerVersion()?.name).toBe("policy-lab");
    expect(client.getInstructions()).toContain("deterministic");
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "create_policy", "get_policy_impact", "get_simulation_results", "list_policies", "publish_policy", "simulate_transactions", "update_policy",
    ]);
    for (const t of tools) {
      expect(t.description!.length).toBeGreaterThan(40);
      expect(t.inputSchema.type).toBe("object");
      expect(t.outputSchema).toBeDefined();
    }
  });
  it("answers a 2025-era initialize handshake sent as plain HTTP", async () => {
    const res = await POST(new Request("http://policy.test/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "old", version: "1" } } }),
    }));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('"protocolVersion":"2025-06-18"');
  });
  it("offers no change notifications and never holds a subscription stream open", async () => {
    expect(client.getServerCapabilities()?.tools?.listChanged).toBe(false);
    const res = await POST(new Request("http://policy.test/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2026-07-28", "mcp-method": "subscriptions/listen" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "subscriptions/listen", params: {
        notifications: { toolsListChanged: true },
        _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "t", version: "1" }, "io.modelcontextprotocol/clientCapabilities": {} },
      } }),
    }));
    expect(await res.text()).toContain("error"); // resolves at once instead of streaming
  });
  it("enforces the access token when one is configured", async () => {
    process.env.MCP_ACCESS_TOKEN = "s3cret";
    try {
      await expect(connect()).rejects.toThrow();
      await expect(connect("http://policy.test/api/mcp?key=wrong")).rejects.toThrow();
      const c = await connect("http://policy.test/api/mcp?key=s3cret");
      expect((await c.listTools()).tools).toHaveLength(7);
      await c.close();
    } finally {
      delete process.env.MCP_ACCESS_TOKEN;
    }
  });
});

describe("full workflow, in order", () => {
  it("create_policy saves a draft", async () => {
    const p = await call("create_policy", { name: "Card policy", rules });
    policyId = p.policy_id;
    expect(p).toMatchObject({ version: 1, status: "draft", department: "All departments", published_version: null });
    expect(p.rules.category_rules[0]).toEqual({ category: "Gift Cards", action: "block", above: null, approver: null });
    const [row] = await rows<{ created_by: string }>("select created_by from policy_versions where policy_id = $1", [policyId]);
    expect(row.created_by).toBe("mcp");
  });
  it("list_policies returns it along with the datasets", async () => {
    const l = await call("list_policies", {});
    expect(l.policies.map((p: Json) => p.policy_id)).toEqual([policyId]);
    expect(l.datasets.find((d: Json) => d.is_default).transactions).toBe(180);
    expect((await call("list_policies", { status: "published" })).policies).toEqual([]);
  });
  it("simulate_transactions saves results that reconcile", async () => {
    const s = await call("simulate_transactions", { policy_id: policyId });
    simulationId = s.simulation_id;
    const t = s.totals;
    expect(t.transactions).toBe(180);
    expect(t.allowed + t.approval_required + t.blocked).toBe(180);
    expect(s.rules_applied.reduce((n: number, r: Json) => n + r.transactions, 0)).toBe(180);
    const again = await call("simulate_transactions", { policy_id: policyId });
    expect(again.fingerprint).toBe(s.fingerprint);
    expect(again.totals).toEqual(t);
  });
  it("get_simulation_results filters, pages through everything, and gets the boundary rows right", async () => {
    const seen: Json[] = [];
    let offset: number | null = 0;
    while (offset !== null) {
      const page: Json = await call("get_simulation_results", { simulation_id: simulationId, limit: 70, offset });
      seen.push(...page.results);
      offset = page.next_offset;
    }
    expect(new Set(seen.map((r) => r.reference)).size).toBe(180);
    const edge = (amount: number) => seen.find((r) => r.amount === amount && r.vendor === "Codeforge")!;
    expect(edge(25000).decision).toBe("allowed");
    expect(edge(25000.01)).toMatchObject({ decision: "approval_required", rule_id: "approval_threshold:25000", approvers: ["Department head"] });
    expect(seen.find((r) => r.vendor === "NIMBUS TRADERS.")).toMatchObject({ decision: "blocked", rule: "Restricted vendor: Nimbus Traders" });
    const blocked = await call("get_simulation_results", { simulation_id: simulationId, decision: "blocked", limit: 200 });
    expect(blocked.matching_results).toBe(seen.filter((r) => r.decision === "blocked").length);
  });
  it("the dashboard reads the same rows", async () => {
    const d = await getDashboard();
    expect(d.totals.tested).toBe(360);
    expect(d.recent.map((s) => s.id)).toContain(simulationId);
  });
  it("update_policy keeps the sections that were left out", async () => {
    const p = await call("update_policy", { policy_id: policyId, expected_version: 1, rules: { hard_limit: 100000 }, change_note: "Tighter" });
    expect(p).toMatchObject({ version: 2, status: "draft" });
    expect(p.rules).toMatchObject({ hard_limit: 100000, restricted_vendors: ["Nimbus Traders"], approval_thresholds: rules.approval_thresholds });
  });
  it("renaming alone does not create a version", async () => {
    expect(await call("update_policy", { policy_id: policyId, name: "Company cards" })).toMatchObject({ version: 2, name: "Company cards" });
  });
  it("get_policy_impact agrees with separate simulations of each version", async () => {
    const i = await call("get_policy_impact", { policy_id: policyId, max_changes: 200 });
    expect([i.from_version, i.to_version]).toEqual([1, 2]);
    const v2 = await call("simulate_transactions", { policy_id: policyId, version: 2 });
    expect(i.after).toEqual(v2.totals);
    expect(i.changed_transactions).toBe(i.changes.length);
    expect(i.changes.length).toBeGreaterThan(0);
    for (const c of i.changes) {
      expect(c.after).toBe("blocked");
      expect(c.amount).toBeGreaterThan(100000);
      expect(c.amount).toBeLessThanOrEqual(200000);
    }
  });
  it("publish_policy refuses a draft, needs confirmation, then publishes an approved version once", async () => {
    await expect(call("publish_policy", { policy_id: policyId, version: 2, confirm: true })).rejects.toThrow(/person must approve/);
    await approveVersion(policyId, 2, "Test Reviewer");
    await expect(call("publish_policy", { policy_id: policyId, version: 2, confirm: false })).rejects.toThrow(/Nothing was published/);
    expect(await call("publish_policy", { policy_id: policyId, version: 2, confirm: true })).toMatchObject({ status: "published", published_version: 2, approved_by: "Test Reviewer" });
    await expect(call("publish_policy", { policy_id: policyId, version: 2, confirm: true })).rejects.toThrow(/already published/);
  });
  it("every change is in the audit log", async () => {
    const log = await rows<{ action: string; source: string }>("select action, source from audit_log where source <> 'seed' order by id");
    expect(log.map((l) => `${l.source}:${l.action}`)).toEqual([
      "mcp:policy.created", "mcp:simulation.run", "mcp:simulation.run", "mcp:policy.updated", "mcp:policy.updated",
      "mcp:simulation.run", "web:policy.approved", "mcp:policy.published",
    ]);
  });
});

describe("helpful failures", () => {
  it.each<[string, string, object, RegExp]>([
    ["unknown policy", "simulate_transactions", { policy_id: "nope" }, /list_policies/],
    ["unknown simulation", "get_simulation_results", { simulation_id: "nope" }, /simulate_transactions/],
    ["duplicate name", "create_policy", { name: "COMPANY CARDS", rules }, /already exists/],
    ["no rules", "create_policy", { name: "Empty", rules: {} }, /at least one rule/i],
    ["mistyped rule name", "create_policy", { name: "Typo", rules: { ...rules, hardlimit: 5 } }, /hardlimit/],
    ["negative amount", "create_policy", { name: "Neg", rules: { hard_limit: -1 } }, /negative/],
    ["unknown category", "create_policy", { name: "Cat", rules: { category_rules: [{ category: "Yachts", action: "block" }] } }, /Category must be one of/],
  ])("%s", async (_n, tool, args, message) => {
    await expect(call(tool, args)).rejects.toThrow(message);
  });
  it("unknown dataset lists the real ones, and an empty department explains itself", async () => {
    await expect(call("simulate_transactions", { policy_id: policyId, dataset: "nope" })).rejects.toThrow(/Q3 2026 company card spend/);
    const p = await call("create_policy", { name: "Legal", department: "Legal", rules });
    await expect(call("simulate_transactions", { policy_id: p.policy_id })).rejects.toThrow(/no transactions for Legal/);
  });
  it("stale edits and no-op edits are refused", async () => {
    await expect(call("update_policy", { policy_id: policyId, expected_version: 1, rules: { hard_limit: 5e5 } })).rejects.toThrow(/now at version 2/);
    await expect(call("update_policy", { policy_id: policyId, rules: { hard_limit: 100000 } })).rejects.toThrow(/Nothing to update/);
  });
  it("two simultaneous edits from the same version cannot both win", async () => {
    const edit = (hard_limit: number) => call("update_policy", { policy_id: policyId, expected_version: 2, rules: { hard_limit } });
    const r = await Promise.allSettled([edit(90000), edit(80000)]);
    expect(r.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
  });
  it("failed calls leave no partial records", async () => {
    const [{ n }] = await rows<{ n: number }>("select count(*) n from policies where name in ('Empty','Typo','Neg','Cat')");
    expect(n).toBe(0);
  });
});
