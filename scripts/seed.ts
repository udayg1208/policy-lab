import "./env";
import { pool } from "@/lib/db";
import { DEMO_COMPANY } from "@/lib/demo-data";
import { seed } from "@/lib/demo-seed";
import { countRows } from "@/lib/services/datasets";

async function main() {
  const reset = process.argv.includes("--reset");
  if (reset) {
    await pool().query("truncate policies, policy_versions, datasets, transactions, simulations, simulation_results, audit_log restart identity cascade");
    console.log("Cleared all Policy Lab tables.");
  } else if ((await countRows()) > 0) {
    console.log("The database already has data, so nothing was added. Use `npm run db:reset` to clear everything and seed again.");
    return;
  }
  await seed();
  console.log(`Seeded fictional demo data for ${DEMO_COMPANY}.`);
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => pool().end());
