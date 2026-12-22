/**
 * Checks a running MCP endpoint over real HTTP. Read-only unless --write is passed.
 *   npm run mcp:check -- https://your-app.vercel.app/api/mcp
 *   npm run mcp:check -- http://localhost:3000/api/mcp --write
 */
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function main() {
  const [url = "http://localhost:3000/api/mcp"] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const write = process.argv.includes("--write");
  const client = new Client({ name: "policy-lab-check", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(url)));
  console.log(`Connected to ${client.getServerVersion()?.name} ${client.getServerVersion()?.version}`);
  const { tools } = await client.listTools();
  console.log(`${tools.length} tools: ${tools.map((t) => t.name).join(", ")}`);

  const call = async (name: string, args: Json) => {
    const r = await client.callTool({ name, arguments: args });
    const text = (r.content as { text: string }[])[0].text.split("\n")[0];
    console.log(`${r.isError ? "error" : "ok   "} ${name}: ${text}`);
    return { error: Boolean(r.isError), data: r.structuredContent as Json };
  };
  const must = async (name: string, args: Json) => {
    const r = await call(name, args);
    if (r.error) throw new Error(`${name} failed`);
    return r.data;
  };

  const list = await must("list_policies", {});
  const multi = list.policies.find((p: Json) => p.version > 1);
  if (multi) await must("get_policy_impact", { policy_id: multi.policy_id });
  if (write) {
    const p = await must("create_policy", {
      name: `MCP check ${new Date().toISOString()}`,
      rules: { approval_thresholds: [{ above: 20000, approver: "Finance manager" }], hard_limit: 250000 },
    });
    await must("update_policy", { policy_id: p.policy_id, rules: { hard_limit: 150000 }, change_note: "MCP check" });
    const s = await must("simulate_transactions", { policy_id: p.policy_id });
    await must("get_simulation_results", { simulation_id: s.simulation_id, decision: "blocked", limit: 5 });
    await must("get_policy_impact", { policy_id: p.policy_id });
    console.log("Publishing an unapproved draft should be refused:");
    if (!(await call("publish_policy", { policy_id: p.policy_id, version: 2, confirm: true })).error) throw new Error("An unapproved draft was published.");
    console.log(`Policy: ${p.url}\nSimulation: ${s.url}`);
  }
  await client.close();
  console.log("All checks passed.");
}
main().catch((e) => { console.error(`Check failed: ${e.message}`); process.exitCode = 1; });
