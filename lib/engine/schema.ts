import { z } from "zod";
import { hasAtMostTwoDecimals, MAX_AMOUNT } from "./money";
import { normalizeName } from "./normalize";

export const CATEGORIES = [
  "Software",
  "Cloud Services",
  "Advertising",
  "Travel",
  "Meals & Entertainment",
  "Office Supplies",
  "Hardware",
  "Professional Services",
  "Training",
  "Gift Cards",
  "Utilities",
  "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const ALL_DEPARTMENTS = "All departments";
/** Suggestions for the web form. Any department name is accepted. */
export const DEPARTMENT_SUGGESTIONS = [
  ALL_DEPARTMENTS, "Engineering", "Marketing", "Sales", "Operations", "Finance", "People",
];

const name = (label: string, max: number) =>
  z
    .string({ error: `${label} is required.` })
    .trim()
    .min(1, `${label} is required.`)
    .max(max, `${label} must be ${max} characters or fewer.`)
    .refine((v) => normalizeName(v).length > 0, `${label} must contain a letter or number.`);

const limit = z
  .number({ error: "Enter an amount in rupees." })
  .min(0, "Amount cannot be negative.")
  .max(MAX_AMOUNT, "Amount is too large (maximum ₹100 crore).")
  .refine(hasAtMostTwoDecimals, "Use at most two decimal places.");

export const categorySchema = z.enum(CATEGORIES, {
  error: `Category must be one of: ${CATEGORIES.join(", ")}.`,
});

export const approvalTierSchema = z.strictObject({
  above: limit.describe("Transactions strictly greater than this rupee amount need this approver. An amount equal to it does not."),
  approver: name("Approver", 80).describe("Role that must approve, e.g. 'Department head' or 'CFO'."),
});

export const categoryRuleSchema = z.strictObject({
  category: categorySchema,
  action: z.enum(["block", "require_approval"]).describe("What happens to matching transactions."),
  above: limit
    .nullable()
    .default(null)
    .describe("Apply only to amounts strictly greater than this rupee amount. null applies to every amount."),
  approver: name("Approver", 80).nullable().default(null).describe("Required when action is require_approval."),
});

/** Shape only. Tools reuse `.shape` for partial updates; cross-field checks live in rulesSchema. */
export const rulesShape = z.strictObject({
  approval_thresholds: z
    .array(approvalTierSchema)
    .max(6, "Use at most 6 approval thresholds.")
    .default([])
    .describe("Approval thresholds. The highest threshold a transaction exceeds decides the approver."),
  hard_limit: limit
    .nullable()
    .default(null)
    .describe("Transactions strictly greater than this rupee amount are blocked. null means no hard limit."),
  restricted_vendors: z
    .array(name("Vendor", 120))
    .max(200, "Use at most 200 restricted vendors.")
    .default([])
    .describe("Vendors that are always blocked. Matching ignores case, spacing and punctuation, but the full name must match."),
  category_rules: z
    .array(categoryRuleSchema)
    .max(30, "Use at most 30 category restrictions.")
    .default([])
    .describe("Restrictions on spend categories."),
});

export const rulesSchema = rulesShape.superRefine((rules, ctx) => {
  const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });

  const tiers = new Set<number>();
  rules.approval_thresholds.forEach((tier, i) => {
    if (tiers.has(tier.above)) issue(["approval_thresholds", i, "above"], "Two approval thresholds use the same amount.");
    tiers.add(tier.above);
    if (rules.hard_limit !== null && tier.above >= rules.hard_limit) {
      issue(["approval_thresholds", i, "above"], "This threshold can never apply because it is not below the hard limit.");
    }
  });

  const vendors = new Set<string>();
  rules.restricted_vendors.forEach((vendor, i) => {
    const key = normalizeName(vendor);
    if (vendors.has(key)) issue(["restricted_vendors", i], `"${vendor}" is listed more than once.`);
    vendors.add(key);
  });

  const seen = new Map<string, number | null>();
  rules.category_rules.forEach((rule, i) => {
    const key = `${rule.category}|${rule.action}`;
    if (seen.has(key)) issue(["category_rules", i, "category"], `${rule.category} already has a rule with this action.`);
    seen.set(key, rule.above);
    if (rule.action === "require_approval" && !rule.approver) {
      issue(["category_rules", i, "approver"], "Name an approver for this category.");
    }
  });
  rules.category_rules.forEach((rule, i) => {
    if (rule.action !== "require_approval") return;
    const block = seen.get(`${rule.category}|block`);
    if (block !== undefined && (block ?? 0) <= (rule.above ?? 0)) {
      issue(["category_rules", i, "above"], `This can never apply because ${rule.category} is already blocked at that amount.`);
    }
  });

  if (
    !rules.approval_thresholds.length && rules.hard_limit === null &&
    !rules.restricted_vendors.length && !rules.category_rules.length
  ) {
    issue([], "Add at least one rule. A policy with no rules would allow everything.");
  }
});

export type PolicyRules = z.output<typeof rulesSchema>;
export type PolicyRulesInput = z.input<typeof rulesSchema>;

export const policyNameSchema = name("Policy name", 100);
export const departmentSchema = name("Department", 60);

export const transactionSchema = z.strictObject({
  reference: name("Reference", 60),
  date: z.iso.date("Date must be a real date in YYYY-MM-DD format."),
  vendor: name("Vendor", 120),
  category: categorySchema,
  department: name("Department", 60),
  employee: z.string().trim().max(80).default(""),
  amount: z
    .number({ error: "Amount must be a number in rupees." })
    .positive("Amount must be greater than zero.")
    .max(MAX_AMOUNT, "Amount is too large.")
    .refine(hasAtMostTwoDecimals, "Use at most two decimal places."),
});
export type TransactionInput = z.output<typeof transactionSchema>;

/** Flattens a Zod error into short readable lines. */
export function describeIssues(error: z.ZodError): string[] {
  return error.issues.map((i) => (i.path.length ? `${i.path.join(".")}: ${i.message}` : i.message));
}
