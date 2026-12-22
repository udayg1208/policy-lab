import "server-only";
import { pool, rows, type Db } from "@/lib/db";

export type Source = "web" | "mcp" | "seed";
export interface AuditEntry {
  id: number; at: Date; source: Source; action: string;
  entity_type: "policy" | "simulation" | "dataset"; entity_id: string; summary: string; details: Record<string, unknown>;
}

export async function audit(db: Db, e: Pick<AuditEntry, "source" | "action" | "entity_type" | "entity_id" | "summary"> & { details?: object }) {
  await db.query(
    "insert into audit_log (source, action, entity_type, entity_id, summary, details) values ($1,$2,$3,$4,$5,$6)",
    [e.source, e.action, e.entity_type, e.entity_id, e.summary, JSON.stringify(e.details ?? {})],
  );
}

export async function listAudit(opts: { source?: Source; limit?: number; offset?: number } = {}) {
  const { source = null, limit = 50, offset = 0 } = opts;
  const [entries, [count]] = await Promise.all([
    rows<AuditEntry>("select * from audit_log where ($1::text is null or source = $1) order by id desc limit $2 offset $3", [source, limit, offset]),
    rows<{ n: number }>("select count(*) n from audit_log where ($1::text is null or source = $1)", [source], pool()),
  ]);
  return { entries, total: count.n };
}
