"use client";
import { useMemo, useState, type PointerEvent } from "react";
import type { Decision } from "@/lib/engine/evaluate";
import { formatCompact, formatMinor, toMinor } from "@/lib/engine/money";
import type { PolicyRules } from "@/lib/engine/schema";
import { DECISION_META, DECISION_ORDER, DecisionIcon } from "./ui";

export interface SpendPoint { id: string; vendor: string; amountMinor: number; decision: Decision; rule: string }
const MAX_POINTS = 800;

/** Stable vertical position from the reference, so dots never move between renders. */
function lane(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

/**
 * The policy drawn as an amount scale: which zone an amount falls in, with every transaction on top.
 * A dot whose colour differs from its zone was decided by a vendor or category rule.
 */
export function SpendLine({ rules, points = [] }: { rules: Pick<PolicyRules, "approval_thresholds" | "hard_limit">; points?: SpendPoint[] }) {
  const [active, setActive] = useState<number | null>(null);
  const shown = points.length > MAX_POINTS ? points.slice(0, MAX_POINTS) : points;

  const { x, zones, ticks } = useMemo(() => {
    const tiers = [...rules.approval_thresholds].sort((a, b) => a.above - b.above);
    const limits = [...tiers.map((t) => toMinor(t.above)), ...(rules.hard_limit === null ? [] : [toMinor(rules.hard_limit)])].filter((v) => v > 0);
    const all = [...limits, ...points.map((p) => p.amountMinor)];
    const lo = Math.log10(Math.max(100, Math.min(...(all.length ? all : [100_000])) * 0.6));
    const hi = Math.log10(Math.max(...(all.length ? all : [10_000_000])) * 1.9);
    const x = (minor: number) => Math.min(100, Math.max(0, ((Math.log10(Math.max(minor, 1)) - lo) / (hi - lo)) * 100));
    const edges = [
      { at: 0, decision: "allowed" as Decision, label: "Allowed" },
      ...tiers.map((t) => ({ at: x(toMinor(t.above)), decision: "approval_required" as Decision, label: t.approver || "Approver" })),
      ...(rules.hard_limit === null ? [] : [{ at: x(toMinor(rules.hard_limit)), decision: "blocked" as Decision, label: "Blocked" }]),
    ];
    const zones = edges.map((e, i) => ({ ...e, width: (edges[i + 1]?.at ?? 100) - e.at })).filter((z) => z.width > 0);
    const ticks = limits.map((v) => ({ at: x(v), label: formatCompact(v) }));
    return { x, zones, ticks };
  }, [rules, points]);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    let best: number | null = null;
    let distance = 20 ** 2;
    shown.forEach((p, i) => {
      const dx = (x(p.amountMinor) / 100) * box.width - (e.clientX - box.left);
      const dy = (0.1 + lane(p.id) * 0.8) * box.height - (e.clientY - box.top);
      if (dx * dx + dy * dy < distance) { distance = dx * dx + dy * dy; best = i; }
    });
    setActive(best);
  };
  const tip = active === null ? null : shown[active];

  return (
    <figure>
      <div className="flex text-[.8rem] text-muted" aria-hidden>
        {zones.map((z, i) => <div key={i} style={{ width: `${z.width}%` }} className="min-w-0 truncate pb-1.5 pr-2" title={z.label}>{z.width > 7 ? z.label : ""}</div>)}
      </div>
      <div
        className={`relative ${points.length ? "h-36" : "h-14"}`}
        onPointerMove={onMove} onPointerLeave={() => setActive(null)}
        role="img" aria-label={`Amount scale. ${zones.map((z) => `${DECISION_META[z.decision].label}${z.decision === "approval_required" ? ` by ${z.label}` : ""}`).join(", then ")}. Limits at ${ticks.map((t) => t.label).join(", ") || "none"}.`}
      >
        <div className="absolute inset-0 flex gap-0.5">
          {zones.map((z, i) => (
            <div key={i} style={{ width: `${z.width}%`, background: `color-mix(in srgb, ${DECISION_META[z.decision].color} ${z.decision === "approval_required" ? 13 + i * 6 : 17}%, var(--color-panel))` }} className="rounded" />
          ))}
        </div>
        {shown.map((p, i) => (
          <span key={p.id} className="absolute -ml-1 -mt-1 size-2 rounded-full"
            style={{ left: `${x(p.amountMinor)}%`, top: `${10 + lane(p.id) * 80}%`, background: DECISION_META[p.decision].color, boxShadow: i === active ? "0 0 0 2px #fff" : "0 0 0 1.5px var(--color-panel)", zIndex: i === active ? 2 : 1 }} />
        ))}
        {tip && (
          <div className="pointer-events-none absolute z-10 w-60 rounded-lg border border-line bg-raised p-3 text-sm shadow-xl"
            style={{ left: `clamp(0px, calc(${x(tip.amountMinor)}% - 120px), calc(100% - 240px))`, top: `calc(${10 + lane(tip.id) * 80}% + 14px)` }}>
            <p className="font-semibold">{formatMinor(tip.amountMinor)}</p>
            <p className="text-muted">{tip.vendor}, {tip.id}</p>
            <p className="mt-1 flex items-center gap-2"><DecisionIcon decision={tip.decision} size={14} />{tip.rule}</p>
          </div>
        )}
      </div>
      <div className="relative h-6 text-[.8rem] tabular-nums text-muted" aria-hidden>
        {ticks.map((t, i) => (ticks.slice(0, i).some((o) => Math.abs(o.at - t.at) < 6) ? null : <span key={i} className="absolute top-1 -translate-x-1/2" style={{ left: `${Math.min(97, Math.max(3, t.at))}%` }}>{t.label}</span>))}
      </div>
      {points.length > 0 && (
        <figcaption className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
          {DECISION_ORDER.map((d) => <span key={d} className="inline-flex items-center gap-2"><span className="size-2 rounded-full" style={{ background: DECISION_META[d].color }} />{DECISION_META[d].label}</span>)}
          <span>Each dot is a transaction, placed by amount on a log scale.{points.length > MAX_POINTS && ` First ${MAX_POINTS} shown.`}</span>
        </figcaption>
      )}
    </figure>
  );
}
