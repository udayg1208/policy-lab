import "./env";
import { readdirSync, readFileSync } from "node:fs";
import { pool, rows, transaction } from "@/lib/db";

async function main() {
  const dir = "supabase/migrations";
  await transaction(async (db) => {
    await db.query("select pg_advisory_xact_lock(724501)");
    await db.query("create schema if not exists policy_lab_meta");
    await db.query("create table if not exists policy_lab_meta.migrations (name text primary key, applied_at timestamptz not null default now())");
    const done = new Set((await rows<{ name: string }>("select name from policy_lab_meta.migrations", [], db)).map((r) => r.name));
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
      if (done.has(file)) { console.log(`Already applied: ${file}`); continue; }
      await db.query(readFileSync(`${dir}/${file}`, "utf8"));
      await db.query("insert into policy_lab_meta.migrations (name) values ($1)", [file]);
      console.log(`Applied: ${file}`);
    }
  });
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => pool().end());
