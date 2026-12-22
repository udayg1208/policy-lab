import { formatMajor, formatMinor, toMinor } from "./money";
import { normalizeName } from "./normalize";
import { ALL_DEPARTMENTS, type PolicyRules } from "./schema";

/** Bump when a change here could alter any outcome. Stored with every simulation. */
export const ENGINE_VERSION = "1.0.0";

export type Decision = "allowed" | "approval_required" | "blocked";
export type RuleType =
  | "restricted_vendor"
  | "category_block"
  | "hard_limit"
  | "category_approval"
  | "approval_threshold"
  | "within_policy";

/**
 * Rule precedence. The first rule in this list that matches decides the outcome.
 * Blocks always outrank approvals, and approvals always outrank the default allow.
 */
export const RULE_PRECEDENCE: { type: RuleType; decision: Decision; title: string; summary: string }[] = [
  { type: "restricted_vendor", decision: "blocked", title: "Restricted vendor", summary: "The vendor is on the restricted list." },
  { type: "category_block", decision: "blocked", title: "Blocked category", summary: "The category is blocked, at any amount or above a set amount." },
  { type: "hard_limit", decision: "blocked", title: "Hard limit", summary: "The amount is greater than the hard limit." },
  { type: "category_approval", decision: "approval_required", title: "Category approval", summary: "The category needs approval, at any amount or above a set amount." },
  { type: "approval_threshold", decision: "approval_required", title: "Approval threshold", summary: "The amount is greater than an approval threshold. The highest one exceeded applies." },
  { type: "within_policy", decision: "allowed", title: "Within policy", summary: "No restriction matched." },
];

export interface EngineTransaction {
  vendor: string;
  category: string;
  department: string;
  amountMinor: number;
}

export interface MatchedRule {
  /** Stable identifier, e.g. "approval_threshold:50000". */
  id: string;
  type: RuleType;
  label: string;
  decision: Decision;
  approver: string | null;
}

export interface Evaluation {
  decision: Decision;
  rule: MatchedRule;
  explanation: string;
  /** Every approver a matched rule asks for. Empty unless approval is required. */
  approvers: string[];
  /** Every rule that matched, in precedence order. The first one is the deciding rule. */
  matched: MatchedRule[];
}

export function isInScope(policyDepartment: string, transactionDepartment: string): boolean {
  const scope = normalizeName(policyDepartment);
  return scope === normalizeName(ALL_DEPARTMENTS) || scope === normalizeName(transactionDepartment);
}

/** Pure function: the same rules and transaction always give the same evaluation. */
export function evaluateTransaction(rules: PolicyRules, tx: EngineTransaction): Evaluation {
  if (!Number.isSafeInteger(tx.amountMinor) || tx.amountMinor <= 0) {
    throw new RangeError("Transaction amount must be a positive whole number of paise.");
  }

  const matched: MatchedRule[] = [];
  const reasons: string[] = [];
  const amount = formatMinor(tx.amountMinor);
  const exceeds = (above: number | null) => above === null || tx.amountMinor > toMinor(above);
  const add = (rule: MatchedRule, reason: string) => {
    matched.push(rule);
    reasons.push(reason);
  };

  // 1. Restricted vendor
  const vendorKey = normalizeName(tx.vendor);
  const vendor = rules.restricted_vendors.find((v) => normalizeName(v) === vendorKey);
  if (vendor !== undefined) {
    add(
      { id: `restricted_vendor:${vendorKey}`, type: "restricted_vendor", label: `Restricted vendor: ${vendor}`, decision: "blocked", approver: null },
      `${tx.vendor} is on the restricted vendor list.`,
    );
  }

  // 2. Category block
  const block = rules.category_rules.find((r) => r.action === "block" && r.category === tx.category && exceeds(r.above));
  if (block) {
    add(
      {
        id: `category_block:${block.category}`,
        type: "category_block",
        label: block.above === null ? `${block.category} blocked` : `${block.category} blocked above ${formatMajor(block.above)}`,
        decision: "blocked",
        approver: null,
      },
      block.above === null
        ? `${block.category} spend is blocked at any amount.`
        : `${amount} is over the ${formatMajor(block.above)} cap for ${block.category}.`,
    );
  }

  // 3. Hard limit
  if (rules.hard_limit !== null && exceeds(rules.hard_limit)) {
    add(
      { id: `hard_limit:${rules.hard_limit}`, type: "hard_limit", label: `Hard limit ${formatMajor(rules.hard_limit)}`, decision: "blocked", approver: null },
      `${amount} is over the hard limit of ${formatMajor(rules.hard_limit)}.`,
    );
  }

  // 4. Category approval
  const review = rules.category_rules.find((r) => r.action === "require_approval" && r.category === tx.category && exceeds(r.above));
  if (review) {
    add(
      {
        id: `category_approval:${review.category}`,
        type: "category_approval",
        label: review.above === null ? `${review.category} needs approval` : `${review.category} needs approval above ${formatMajor(review.above)}`,
        decision: "approval_required",
        approver: review.approver,
      },
      review.above === null
        ? `All ${review.category} spend needs approval from ${review.approver}.`
        : `${amount} of ${review.category} spend is over ${formatMajor(review.above)} and needs approval from ${review.approver}.`,
    );
  }

  // 5. Highest approval threshold exceeded, regardless of the order tiers were entered in
  const tier = rules.approval_thresholds
    .filter((t) => exceeds(t.above))
    .reduce<PolicyRules["approval_thresholds"][number] | null>((top, t) => (top === null || t.above > top.above ? t : top), null);
  if (tier) {
    add(
      {
        id: `approval_threshold:${tier.above}`,
        type: "approval_threshold",
        label: `Approval above ${formatMajor(tier.above)}`,
        decision: "approval_required",
        approver: tier.approver,
      },
      `${amount} is over the ${formatMajor(tier.above)} threshold and needs approval from ${tier.approver}.`,
    );
  }

  // 6. Default
  if (matched.length === 0) {
    add(
      { id: "within_policy", type: "within_policy", label: "Within policy", decision: "allowed", approver: null },
      `${amount} is within policy. No restriction applies.`,
    );
  }

  const [rule] = matched;
  const approvers =
    rule.decision === "approval_required"
      ? [...new Set(matched.map((m) => m.approver).filter((a): a is string => a !== null))]
      : [];
  const others = matched.slice(1).map((m) => m.label);
  const explanation = others.length ? `${reasons[0]} Also matched: ${others.join("; ")}.` : reasons[0];
  return { decision: rule.decision, rule, explanation, approvers, matched };
}

export interface Totals {
  total: number;
  allowed: number;
  approval_required: number;
  blocked: number;
  amount: { total: number; allowed: number; approval_required: number; blocked: number };
}

export function emptyTotals(): Totals {
  return { total: 0, allowed: 0, approval_required: 0, blocked: 0, amount: { total: 0, allowed: 0, approval_required: 0, blocked: 0 } };
}

/** Evaluates every in-scope transaction, preserving input order. Amounts in totals are paise. */
export function simulate<T extends EngineTransaction>(policy: { department: string; rules: PolicyRules }, transactions: T[]) {
  const totals = emptyTotals();
  const results: { transaction: T; evaluation: Evaluation }[] = [];
  let outOfScope = 0;
  for (const transaction of transactions) {
    if (!isInScope(policy.department, transaction.department)) {
      outOfScope++;
      continue;
    }
    const evaluation = evaluateTransaction(policy.rules, transaction);
    results.push({ transaction, evaluation });
    totals.total++;
    totals[evaluation.decision]++;
    totals.amount.total += transaction.amountMinor;
    totals.amount[evaluation.decision] += transaction.amountMinor;
  }
  return { results, totals, outOfScope };
}
