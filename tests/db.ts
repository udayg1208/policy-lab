import { readdirSync, readFileSync } from "node:fs";
import { pool } from "@/lib/db";

/** Rebuilds the schema in a dedicated test database. Refuses to touch anything not named as one. */
export async function resetTestDatabase() {
  const url = process.env.TEST_DATABASE_URL ?? "postgresql://policylab:local@localhost:5432/policylab_test";
  if (!new URL(url).pathname.toLowerCase().includes("test")) {
    throw new Error("TEST_DATABASE_URL must point to a database whose name contains 'test'. Tests delete everything in it.");
  }
  process.env.DATABASE_URL = url;
  await pool().query("drop table if exists policies, policy_versions, datasets, transactions, simulations, simulation_results, audit_log cascade; drop function if exists reject_audit_change");
  for (const f of readdirSync("supabase/migrations").sort()) await pool().query(readFileSync(`supabase/migrations/${f}`, "utf8"));
}
