import { CATEGORIES, describeIssues, transactionSchema, type TransactionInput } from "./schema";
import { CURRENCY } from "./money";

export const MAX_ROWS = 2000;
export const CSV_COLUMNS = ["reference", "date", "vendor", "category", "department", "employee", "amount"] as const;

/** RFC 4180 parser: quoted fields, escaped quotes, commas and line breaks inside quotes. */
export function parseCsv(text: string): { line: number; cells: string[] }[] {
  const src = text.replace(/^\uFEFF/, "");
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  const endRow = () => {
    cells.push(cell);
    if (cells.some((c) => c.trim() !== "")) rows.push({ line: start, cells });
    cells = [];
    cell = "";
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === "\n") line++;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell.trim() === "") { quoted = true; cell = ""; }
    else if (ch === ",") { cells.push(cell); cell = ""; }
    else if (ch === "\n") { endRow(); start = line; }
    else if (ch !== "\r") cell += ch;
  }
  if (quoted) throw new Error(`A quoted value starting near line ${start} is never closed.`);
  endRow();
  return rows;
}

export function parseTransactionsCsv(text: string): { transactions: TransactionInput[]; errors: string[] } {
  let rows;
  try {
    rows = parseCsv(text);
  } catch (e) {
    return { transactions: [], errors: [(e as Error).message] };
  }
  if (!rows.length) return { transactions: [], errors: ["The file is empty."] };

  const header = rows[0].cells.map((c) => c.trim().toLowerCase());
  const missing = CSV_COLUMNS.filter((c) => c !== "employee" && !header.includes(c));
  if (missing.length) return { transactions: [], errors: [`Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.`] };
  const body = rows.slice(1);
  if (!body.length) return { transactions: [], errors: ["The file has a header but no transactions."] };
  if (body.length > MAX_ROWS) return { transactions: [], errors: [`The file has ${body.length} rows. The maximum is ${MAX_ROWS}.`] };

  const transactions: TransactionInput[] = [];
  const errors: string[] = [];
  const references = new Map<string, number>();
  for (const row of body) {
    const get = (col: string) => (row.cells[header.indexOf(col)] ?? "").trim();
    const currency = header.includes("currency") ? get("currency") : "";
    if (currency && currency.toUpperCase() !== CURRENCY) {
      errors.push(`Line ${row.line}: currency ${currency} is not supported. Convert amounts to ${CURRENCY} first.`);
      continue;
    }
    const rawAmount = get("amount").replace(/^₹\s*/, "");
    // Commas are accepted only as digit grouping (1,250.50 or 1,25,000); "12,5" is refused, not guessed at.
    const amount = /^-?(\d+|\d{1,3}(,\d{2,3})*,\d{3})(\.\d+)?$/.test(rawAmount) ? Number(rawAmount.replace(/,/g, "")) : NaN;
    const category = CATEGORIES.find((c) => c.toLowerCase() === get("category").toLowerCase()) ?? get("category");
    const parsed = transactionSchema.safeParse({
      reference: get("reference"), date: get("date"), vendor: get("vendor"), category,
      department: get("department"), employee: get("employee"), amount,
    });
    if (!parsed.success) {
      errors.push(`Line ${row.line}: ${describeIssues(parsed.error).join(" ")}`);
      continue;
    }
    const earlier = references.get(parsed.data.reference);
    if (earlier) {
      errors.push(`Line ${row.line}: reference ${parsed.data.reference} already appears on line ${earlier}.`);
      continue;
    }
    references.set(parsed.data.reference, row.line);
    transactions.push(parsed.data);
  }
  return { transactions, errors };
}
