import type { ReactNode } from "react";
import { formatMajor } from "@/lib/engine/money";
import type { PolicyRules } from "@/lib/engine/schema";
import type { Decision } from "@/lib/engine/evaluate";
import { DecisionIcon } from "./ui";

/** A policy in plain words, in the order the engine checks it. */
export function RuleList({ rules }: { rules: PolicyRules }) {
  const items: { decision: Decision; key: string; text: ReactNode }[] = [];
  if (rules.restricted_vendors.length) items.push({ decision: "blocked", key: "v", text: <>Block these vendors: <b>{rules.restricted_vendors.join(", ")}</b></> });
  for (const c of rules.category_rules.filter((c) => c.action === "block")) items.push({ decision: "blocked", key: `b${c.category}`, text: <>Block <b>{c.category}</b>{c.above === null ? " at any amount" : <> above <b>{formatMajor(c.above)}</b></>}</> });
  if (rules.hard_limit !== null) items.push({ decision: "blocked", key: "h", text: <>Block anything above <b>{formatMajor(rules.hard_limit)}</b></> });
  for (const c of rules.category_rules.filter((c) => c.action === "require_approval")) items.push({ decision: "approval_required", key: `a${c.category}`, text: <><b>{c.approver}</b> approves {c.above === null ? "all " : ""}<b>{c.category}</b>{c.above !== null && <> above <b>{formatMajor(c.above)}</b></>}</> });
  for (const t of [...rules.approval_thresholds].sort((a, b) => b.above - a.above)) items.push({ decision: "approval_required", key: `t${t.above}`, text: <><b>{t.approver}</b> approves anything above <b>{formatMajor(t.above)}</b></> });
  items.push({ decision: "allowed", key: "ok", text: "Allow everything else" });
  return (
    <ol className="divide-y divide-line [&_b]:font-semibold">
      {items.map((i) => <li key={i.key} className="flex gap-3 py-2.5"><span className="pt-1"><DecisionIcon decision={i.decision} /></span><span className="min-w-0 break-words">{i.text}</span></li>)}
    </ol>
  );
}
