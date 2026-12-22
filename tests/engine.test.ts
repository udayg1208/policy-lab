import { describe, expect, it } from "vitest";
import { evaluateTransaction, isInScope, RULE_PRECEDENCE, simulate, type EngineTransaction } from "@/lib/engine/evaluate";
import { rulesSchema, transactionSchema, type PolicyRulesInput } from "@/lib/engine/schema";
import { parseTransactionsCsv } from "@/lib/engine/csv";
import { toMinor } from "@/lib/engine/money";

const rules = (input: PolicyRulesInput) => rulesSchema.parse(input);
const tx = (amount: number, over: Partial<EngineTransaction> = {}): EngineTransaction => ({
  vendor: "Northwind Cloud", category: "Software", department: "Engineering", amountMinor: toMinor(amount), ...over,
});

const full = rules({
  approval_thresholds: [{ above: 10000, approver: "Manager" }, { above: 50000, approver: "CFO" }],
  hard_limit: 200000,
  restricted_vendors: ["QuickGifts Ltd."],
  category_rules: [
    { category: "Gift Cards", action: "block" },
    { category: "Travel", action: "require_approval", approver: "Travel desk" },
    { category: "Meals & Entertainment", action: "require_approval", above: 5000, approver: "Finance manager" },
    { category: "Meals & Entertainment", action: "block", above: 25000 },
  ],
});

describe("thresholds and boundaries", () => {
  it.each([
    [9999.99, "allowed", "within_policy"],
    [10000, "allowed", "within_policy"],
    [10000.01, "approval_required", "approval_threshold:10000"],
    [50000, "approval_required", "approval_threshold:10000"],
    [50000.01, "approval_required", "approval_threshold:50000"],
    [200000, "approval_required", "approval_threshold:50000"],
    [200000.01, "blocked", "hard_limit:200000"],
    [0.01, "allowed", "within_policy"],
  ])("₹%s gives %s by %s", (amount, decision, id) => {
    const r = evaluateTransaction(full, tx(amount));
    expect([r.decision, r.rule.id]).toEqual([decision, id]);
  });

  it("uses the highest exceeded tier whatever order tiers were entered in", () => {
    const reversed = rules({ approval_thresholds: [{ above: 50000, approver: "CFO" }, { above: 10000, approver: "Manager" }] });
    expect(evaluateTransaction(reversed, tx(60000)).approvers).toEqual(["CFO"]);
    expect(evaluateTransaction(reversed, tx(20000)).approvers).toEqual(["Manager"]);
  });

  it("is exact where floating point would not be", () => {
    const r = rules({ approval_thresholds: [{ above: 0.3, approver: "Manager" }] });
    expect(evaluateTransaction(r, tx(0.1 + 0.2)).decision).toBe("allowed");
  });

  it("a zero threshold means every transaction needs approval", () => {
    const r = rules({ approval_thresholds: [{ above: 0, approver: "Manager" }] });
    expect(evaluateTransaction(r, tx(0.01)).decision).toBe("approval_required");
  });

  it("applies category amounts only above the limit", () => {
    const meal = (a: number) => evaluateTransaction(full, tx(a, { category: "Meals & Entertainment" })).rule.type;
    expect([5000, 5000.01, 25000, 25000.01].map(meal)).toEqual(["within_policy", "category_approval", "category_approval", "category_block"]);
  });
});

describe("precedence when rules overlap", () => {
  it("restricted vendor beats every other rule and records the rest", () => {
    const r = evaluateTransaction(full, tx(500000, { vendor: "quickgifts ltd", category: "Gift Cards" }));
    expect(r.decision).toBe("blocked");
    expect(r.matched.map((m) => m.type)).toEqual(["restricted_vendor", "category_block", "hard_limit", "approval_threshold"]);
    expect(r.explanation).toContain("Also matched");
  });
  it("blocks a restricted vendor even for a tiny amount", () => {
    expect(evaluateTransaction(full, tx(1, { vendor: "QUICKGIFTS LTD" })).rule.type).toBe("restricted_vendor");
  });
  it("category block beats hard limit", () => {
    expect(evaluateTransaction(full, tx(300000, { category: "Gift Cards" })).rule.type).toBe("category_block");
  });
  it("hard limit beats category approval", () => {
    expect(evaluateTransaction(full, tx(300000, { category: "Travel" })).rule.type).toBe("hard_limit");
  });
  it("category approval decides over a threshold, and both approvers are required", () => {
    const r = evaluateTransaction(full, tx(60000, { category: "Travel" }));
    expect(r.rule.type).toBe("category_approval");
    expect(r.approvers).toEqual(["Travel desk", "CFO"]);
  });
  it("asks for no approver when blocked", () => {
    expect(evaluateTransaction(full, tx(300000, { category: "Travel" })).approvers).toEqual([]);
  });
  it("the documented precedence list matches the order the engine applies", () => {
    const all = rules({
      approval_thresholds: [{ above: 1, approver: "A" }], hard_limit: 10, restricted_vendors: ["V"],
      category_rules: [{ category: "Travel", action: "require_approval", approver: "B" }, { category: "Travel", action: "block", above: 5 }],
    });
    const r = evaluateTransaction(all, tx(100, { vendor: "V", category: "Travel" }));
    expect([...r.matched.map((m) => m.type), "within_policy"]).toEqual(RULE_PRECEDENCE.map((p) => p.type));
  });
});

describe("matching", () => {
  it("ignores case, spacing and punctuation but never matches part of a name", () => {
    const r = rules({ restricted_vendors: ["Orbit"] });
    expect(evaluateTransaction(r, tx(10, { vendor: " ORBIT. " })).decision).toBe("blocked");
    expect(evaluateTransaction(r, tx(10, { vendor: "Orbital Freight" })).decision).toBe("allowed");
  });
  it("scopes by department", () => {
    expect(isInScope("All departments", "Sales")).toBe(true);
    expect(isInScope("marketing", "Marketing")).toBe(true);
    expect(isInScope("Marketing", "Sales")).toBe(false);
  });
});

describe("simulate", () => {
  const txs = [tx(100), tx(20000), tx(999999), tx(50, { department: "Sales" })];
  it("totals reconcile and out-of-scope rows are counted, not evaluated", () => {
    const { totals, outOfScope, results } = simulate({ department: "Engineering", rules: full }, txs);
    expect(totals).toMatchObject({ total: 3, allowed: 1, approval_required: 1, blocked: 1 });
    expect(totals.amount.allowed + totals.amount.approval_required + totals.amount.blocked).toBe(totals.amount.total);
    expect(outOfScope).toBe(1);
    expect(results).toHaveLength(3);
  });
  it("gives identical output on every run and does not change its input", () => {
    const before = structuredClone(txs);
    const run = () => JSON.stringify(simulate({ department: "All departments", rules: full }, txs));
    const first = run();
    for (let i = 0; i < 20; i++) expect(run()).toBe(first);
    expect(txs).toEqual(before);
  });
  it("handles an empty list", () => {
    expect(simulate({ department: "Sales", rules: full }, []).totals.total).toBe(0);
  });
});

describe("invalid input", () => {
  it.each<[string, unknown]>([
    ["no rules", {}],
    ["negative threshold", { approval_thresholds: [{ above: -1, approver: "A" }] }],
    ["NaN", { hard_limit: NaN }],
    ["infinity", { hard_limit: Infinity }],
    ["text amount", { hard_limit: "5000" }],
    ["three decimals", { hard_limit: 10.001 }],
    ["missing approver", { approval_thresholds: [{ above: 10, approver: " " }] }],
    ["duplicate tier", { approval_thresholds: [{ above: 10, approver: "A" }, { above: 10, approver: "B" }] }],
    ["tier at the hard limit", { hard_limit: 10, approval_thresholds: [{ above: 10, approver: "A" }] }],
    ["vendor with no letters", { restricted_vendors: ["--"] }],
    ["duplicate vendor", { restricted_vendors: ["Acme Co", "acme-co"] }],
    ["unknown category", { category_rules: [{ category: "Yachts", action: "block" }] }],
    ["category approval with no approver", { category_rules: [{ category: "Travel", action: "require_approval" }] }],
    ["category approval hidden by a block", { category_rules: [{ category: "Travel", action: "block" }, { category: "Travel", action: "require_approval", approver: "A" }] }],
  ])("rejects %s", (_n, input) => {
    expect(rulesSchema.safeParse(input).success).toBe(false);
  });
  it.each([0, -5, 10.5, NaN, Infinity])("engine refuses an amount of %s paise", (amountMinor) => {
    expect(() => evaluateTransaction(full, { ...tx(1), amountMinor })).toThrow(RangeError);
  });
  it.each([{ amount: 0 }, { amount: -10 }, { date: "2026-02-30" }, { vendor: "" }, { category: "Nope" }])("rejects transaction %o", (bad) => {
    const ok = { reference: "T1", date: "2026-02-01", vendor: "V", category: "Travel", department: "Sales", amount: 5 };
    expect(transactionSchema.safeParse(ok).success).toBe(true);
    expect(transactionSchema.safeParse({ ...ok, ...bad }).success).toBe(false);
  });
});

describe("CSV import", () => {
  const head = "reference,date,vendor,category,department,employee,amount\n";
  it("reads quoted fields, Indian digit grouping and a BOM", () => {
    const r = parseTransactionsCsv(`\uFEFF${head}A1,2026-07-01,"Smith, ""Jo"" & Co",travel,Sales,Asha,"1,25,000.50"\r\n`);
    expect(r.errors).toEqual([]);
    expect(r.transactions[0]).toMatchObject({ vendor: 'Smith, "Jo" & Co', category: "Travel", amount: 125000.5 });
  });
  it.each([
    ["ambiguous number", "A1,2026-07-01,V,Travel,Sales,,\"12,5\""],
    ["refund", "A1,2026-07-01,V,Travel,Sales,,-50"],
    ["blank amount", "A1,2026-07-01,V,Travel,Sales,,"],
    ["duplicate reference", "A1,2026-07-01,V,Travel,Sales,,5\nA1,2026-07-01,V,Travel,Sales,,6"],
  ])("reports %s with its line number", (_n, body) => {
    const r = parseTransactionsCsv(head + body);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatch(/^Line [23]:/);
  });
  it("names missing columns and refuses other currencies", () => {
    expect(parseTransactionsCsv("date,vendor\nx,y").errors[0]).toContain("reference, category, department, amount");
    expect(parseTransactionsCsv(`currency,${head}USD,A1,2026-07-01,V,Travel,Sales,,5`).errors[0]).toContain("USD");
  });
});
