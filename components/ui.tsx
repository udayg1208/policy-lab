import Link from "next/link";
import type { ReactNode } from "react";
import type { Decision } from "@/lib/engine/evaluate";
import type { VersionStatus } from "@/lib/services/policies";
import { formatCount } from "@/lib/format";

export const DECISION_META: Record<Decision, { label: string; color: string }> = {
  allowed: { label: "Allowed", color: "var(--color-allow)" },
  approval_required: { label: "Needs approval", color: "var(--color-review)" },
  blocked: { label: "Blocked", color: "var(--color-block)" },
};
export const DECISION_ORDER: Decision[] = ["allowed", "approval_required", "blocked"];

/** Shape as well as colour, so the outcome never depends on colour alone. */
export function DecisionIcon({ decision, size = 16 }: { decision: Decision; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden className="shrink-0" fill={DECISION_META[decision].color}>
      {decision === "allowed" && <><circle cx="8" cy="8" r="7" /><path d="m5 8.2 2.1 2.1L11 6.2" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></>}
      {decision === "approval_required" && <><path d="M8 .8 15.2 8 8 15.2.8 8z" /><path d="M8 4.8v3.8M8 11v.2" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" /></>}
      {decision === "blocked" && <><path d="M5 1h6l4 4v6l-4 4H5l-4-4V5z" /><path d="M5 8h6" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" /></>}
    </svg>
  );
}

export function DecisionLabel({ decision }: { decision: Decision }) {
  return <span className="inline-flex items-center gap-2 whitespace-nowrap font-medium"><DecisionIcon decision={decision} />{DECISION_META[decision].label}</span>;
}

const STATUS: Record<VersionStatus, [string, string]> = {
  draft: ["Draft", "border-line text-muted"],
  approved: ["Approved", "border-accent text-accent-soft"],
  published: ["Published", "border-accent bg-accent text-white"],
  superseded: ["Superseded", "border-line text-muted"],
};
export function StatusTag({ status }: { status: VersionStatus }) {
  return <span className={`inline-block rounded border px-2 py-0.5 text-[.8rem] font-medium leading-5 ${STATUS[status][1]}`}>{STATUS[status][0]}</span>;
}

export function DemoTag() {
  return <span title="Fictional sample data" className="inline-block whitespace-nowrap rounded bg-raised px-1.5 py-0.5 text-[.78rem] leading-4 text-muted">Demo data</span>;
}

export type Counts = Record<Decision, number>;
export function OutcomeBar({ counts, tall = false }: { counts: Counts; tall?: boolean }) {
  const total = counts.allowed + counts.approval_required + counts.blocked;
  const pct = (d: Decision) => (total ? (counts[d] / total) * 100 : 0);
  const label = DECISION_ORDER.map((d) => `${DECISION_META[d].label} ${counts[d]} (${Math.round(pct(d))}%)`).join(", ");
  if (!total) return <div className={`${tall ? "h-7" : "h-2"} rounded bg-raised`} role="img" aria-label="No transactions" />;
  return (
    <div role="img" aria-label={label} title={label} className={`flex w-full gap-0.5 ${tall ? "h-7" : "h-2 min-w-24 overflow-hidden rounded-full"}`}>
      {DECISION_ORDER.filter((d) => counts[d] > 0).map((d) => (
        <div key={d} style={{ flexGrow: counts[d], flexBasis: 0, background: DECISION_META[d].color }} className={`${tall ? "flex min-w-1 items-center overflow-hidden rounded px-2 text-sm font-semibold text-white" : "min-w-0.5"}`}>
          {tall && pct(d) >= 9 ? <span className="drop-shadow-[0_0_2px_rgb(0_0_0/.55)]">{Math.round(pct(d))}%</span> : null}
        </div>
      ))}
    </div>
  );
}

export function OutcomeCounts({ counts, details }: { counts: Counts; details?: Record<Decision, string> }) {
  return (
    <dl className="grid grid-cols-3 gap-4">
      {DECISION_ORDER.map((d) => (
        <div key={d}>
          <dt className="flex items-center gap-2 text-sm text-muted"><DecisionIcon decision={d} size={14} />{DECISION_META[d].label}</dt>
          <dd className="mt-0.5 text-2xl font-semibold">{formatCount(counts[d])}</dd>
          {details && <dd className="text-sm text-muted">{details[d]}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function PageHeader({ title, children, actions, tags }: { title: string; children?: ReactNode; actions?: ReactNode; tags?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 max-w-[68ch]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h1 className="break-words">{title}</h1>{tags}</div>
        {children && <div className="mt-1.5 text-muted">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function EmptyState({ title, children, href, action }: { title: string; children: ReactNode; href?: string; action?: string }) {
  return (
    <div className="px-6 py-12 text-center">
      <p className="text-lg font-semibold">{title}</p>
      <p className="mx-auto mt-1 max-w-[46ch] text-muted">{children}</p>
      {href && action && <Link href={href} className="btn btn-primary mt-5">{action}</Link>}
    </div>
  );
}

export function Pager({ page, pageSize, total, href }: { page: number; pageSize: number; total: number; href: (page: number) => string }) {
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-4 border-t border-line px-4 py-3 text-sm text-muted">
      <span>Showing {formatCount((page - 1) * pageSize + 1)} to {formatCount(Math.min(page * pageSize, total))} of {formatCount(total)}</span>
      <span className="flex gap-2">
        {page > 1 && <Link className="btn" href={href(page - 1)} scroll={false}>Previous</Link>}
        {page < pages && <Link className="btn" href={href(page + 1)} scroll={false}>Next</Link>}
      </span>
    </nav>
  );
}
