import "server-only";
import { DEMO_DATASETS, DEMO_POLICIES } from "./demo-data";
import { createDataset } from "./services/datasets";
import { approveVersion, createPolicy, publishPolicy, updatePolicy } from "./services/policies";
import { runSimulation } from "./services/simulations";

/** Uses the same services as the app, so seeded results come from the real engine. */
export async function seed() {
  for (const d of DEMO_DATASETS) await createDataset({ ...d, isDemo: true }, "seed");
  const ids: Record<string, string> = {};
  for (const p of DEMO_POLICIES) ids[p.key] = (await createPolicy({ ...p, isDemo: true }, "seed")).policy.id;
  const october = DEMO_DATASETS[1].name;

  await runSimulation({ policyId: ids.company }, "seed");
  await approveVersion(ids.company, 1, "Anita Deshmukh (demo)", "seed");
  await publishPolicy(ids.company, 1, "seed");

  await runSimulation({ policyId: ids.marketing }, "seed");
  await runSimulation({ policyId: ids.marketing, dataset: october }, "seed");
  await approveVersion(ids.marketing, 1, "Anita Deshmukh (demo)", "seed");
  await publishPolicy(ids.marketing, 1, "seed");

  await runSimulation({ policyId: ids.cloud }, "seed");
  await approveVersion(ids.cloud, 1, "Anita Deshmukh (demo)", "seed");

  await runSimulation({ policyId: ids.travel }, "seed");

  // A tighter draft of the published company policy, ready to compare.
  await updatePolicy(ids.company, {
    rules: { approval_thresholds: [{ above: 15000, approver: "Department head" }, { above: 75000, approver: "CFO" }], hard_limit: 300000 },
    changeNote: "Lower approval thresholds and hard limit for Q4",
  }, "seed");
  await runSimulation({ policyId: ids.company }, "seed");
  await runSimulation({ policyId: ids.company, dataset: october }, "seed");
  return ids;
}
