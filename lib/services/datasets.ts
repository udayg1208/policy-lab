import "server-only";
import { z } from "zod";
import { pool, rows, transaction } from "@/lib/db";
import { MAX_ROWS } from "@/lib/engine/csv";
import { toMinor } from "@/lib/engine/money";
import { transactionSchema } from "@/lib/engine/schema";
import { audit, type Source } from "./audit";
import { isUniqueViolation, isUuid, parse, ServiceError } from "./errors";

export interface Dataset {
  id: string; name: string; description: string; is_default: boolean; is_demo: boolean; created_at: Date;
  transaction_count: number; total_minor: number; first_date: string | null; last_date: string | null; departments: string[];
}
export interface TransactionRow {
  id: string; position: number; reference: string; date: string; vendor: string; category: string;
  department: string; employee: string; amount_minor: number;
}

const DATASET_SELECT = `
  select d.*, count(t.id) as transaction_count, coalesce(sum(t.amount_minor), 0)::bigint as total_minor,
    min(t.date) as first_date, max(t.date) as last_date,
    coalesce(array_agg(distinct t.department) filter (where t.id is not null), '{}') as departments
  from datasets d left join transactions t on t.dataset_id = d.id`;

export function listDatasets(): Promise<Dataset[]> {
  return rows<Dataset>(`${DATASET_SELECT} group by d.id order by d.is_default desc, d.created_at desc`);
}

/** Accepts an id or an exact name. With nothing given, returns the default dataset. */
export async function resolveDataset(idOrName?: string): Promise<Dataset> {
  const key = idOrName?.trim();
  const where = !key ? "d.is_default" : isUuid(key) ? "d.id = $1" : "lower(d.name) = lower($1)";
  const [found] = await rows<Dataset>(`${DATASET_SELECT} where ${where} group by d.id`, key ? [key] : []);
  if (found) return found;
  const names = (await listDatasets()).map((d) => `"${d.name}"`).join(", ");
  throw new ServiceError("not_found", `${key ? `No dataset matches "${key}".` : "There is no default dataset."} ${names ? `Available datasets: ${names}.` : "Import a CSV on the Datasets page first."}`);
}

export function getTransactions(datasetId: string): Promise<TransactionRow[]> {
  return rows<TransactionRow>(
    "select id, position, reference, date, vendor, category, department, employee, amount_minor from transactions where dataset_id = $1 order by position",
    [datasetId],
  );
}

export async function createDataset(
  input: { name: string; description?: string; transactions: unknown; isDefault?: boolean; isDemo?: boolean },
  source: Source,
): Promise<string> {
  const name = parse(z.string().trim().min(1, "Dataset name is required.").max(100, "Dataset name must be 100 characters or fewer."), input.name);
  if (isUuid(name)) throw new ServiceError("invalid", "Give the dataset a readable name.");
  const txs = parse(
    z.array(transactionSchema).min(1, "Add at least one transaction.").max(MAX_ROWS, `Use at most ${MAX_ROWS} transactions.`)
      .refine((list) => new Set(list.map((t) => t.reference)).size === list.length, "Each transaction needs a unique reference."),
    input.transactions,
  );
  try {
    return await transaction(async (db) => {
      const [d] = await rows<{ id: string }>(
        "insert into datasets (name, description, is_default, is_demo) values ($1,$2,$3 or not exists (select from datasets where is_default),$4) returning id",
        [name, input.description?.trim().slice(0, 500) ?? "", input.isDefault ?? false, input.isDemo ?? false], db,
      );
      const data = txs.map((t, i) => ({ ...t, position: i + 1, amount_minor: toMinor(t.amount) }));
      await db.query(
        `insert into transactions (dataset_id, position, reference, date, vendor, category, department, employee, amount_minor)
         select $1, x.position, x.reference, x.date, x.vendor, x.category, x.department, x.employee, x.amount_minor
         from jsonb_to_recordset($2::jsonb) as x(position int, reference text, date date, vendor text, category text, department text, employee text, amount_minor bigint)`,
        [d.id, JSON.stringify(data)],
      );
      await audit(db, { source, action: "dataset.imported", entity_type: "dataset", entity_id: d.id, summary: `Imported "${name}" with ${txs.length} transaction${txs.length === 1 ? "" : "s"}`, details: { count: txs.length } });
      return d.id;
    });
  } catch (e) {
    if (isUniqueViolation(e, "datasets_name_key")) throw new ServiceError("conflict", `A dataset named "${name}" already exists. Choose another name.`);
    throw e;
  }
}

export async function countRows(): Promise<number> {
  const [r] = await rows<{ n: number }>("select (select count(*) from policies) + (select count(*) from datasets) as n", [], pool());
  return r.n;
}
