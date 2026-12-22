"use client";
import Link from "next/link";
import { useDeferredValue, useMemo, useState, useTransition } from "react";
import { savePolicy } from "@/app/actions";
import { simulate, type EngineTransaction } from "@/lib/engine/evaluate";
import { CATEGORIES, departmentSchema, DEPARTMENT_SUGGESTIONS, policyNameSchema, rulesSchema, type Category, type PolicyRules } from "@/lib/engine/schema";
import { formatCount } from "@/lib/format";
import { SpendLine } from "./spend-line";
import { DECISION_META, DECISION_ORDER, DecisionIcon, OutcomeBar } from "./ui";

export type PreviewTransaction = EngineTransaction & { id: string };
interface Props {
  policy?: { id: string; version: number; name: string; description: string; department: string; rules: PolicyRules };
  dataset: { name: string; transactions: PreviewTransaction[] } | null;
}
type TierRow = { key: number; above: string; approver: string };
type CategoryRow = { key: number; category: Category; action: "block" | "require_approval"; above: string; approver: string };

const num = (v: string) => (v.trim() === "" ? undefined : Number(v.replace(/[,₹\s]/g, "")));
const optional = (v: string) => num(v) ?? null;
let nextKey = 1;

function Remove({ onClick, label }: { onClick: () => void; label: string }) {
  return <button type="button" className="btn !px-2.5 text-muted" onClick={onClick} aria-label={label} title={label}><svg width="14" height="14" viewBox="0 0 14 14" aria-hidden stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M2 2l10 10M12 2 2 12" /></svg></button>;
}

export function PolicyForm({ policy, dataset }: Props) {
  const r = policy?.rules;
  const [name, setName] = useState(policy?.name ?? "");
  const [description, setDescription] = useState(policy?.description ?? "");
  const [department, setDepartment] = useState(policy?.department ?? "All departments");
  const [note, setNote] = useState("");
  const [tiers, setTiers] = useState<TierRow[]>(() => r ? r.approval_thresholds.map((t) => ({ key: nextKey++, above: String(t.above), approver: t.approver })) : [{ key: nextKey++, above: "25000", approver: "Department head" }]);
  const [hardLimit, setHardLimit] = useState(r ? (r.hard_limit === null ? "" : String(r.hard_limit)) : "200000");
  const [vendors, setVendors] = useState((r?.restricted_vendors ?? []).join("\n"));
  const [cats, setCats] = useState<CategoryRow[]>(() => (r?.category_rules ?? []).map((c) => ({ key: nextKey++, category: c.category, action: c.action, above: c.above === null ? "" : String(c.above), approver: c.approver ?? "" })));
  const [showErrors, setShowErrors] = useState(false);
  const [serverError, setServerError] = useState<string>();
  const [pending, start] = useTransition();

  const parsed = useMemo(() => rulesSchema.safeParse({
    approval_thresholds: tiers.map((t) => ({ above: num(t.above), approver: t.approver })),
    hard_limit: optional(hardLimit),
    restricted_vendors: vendors.split("\n").map((v) => v.trim()).filter(Boolean),
    category_rules: cats.map((c) => ({ category: c.category, action: c.action, above: optional(c.above), approver: c.action === "require_approval" ? c.approver || null : null })),
  }), [tiers, hardLimit, vendors, cats]);
  const nameCheck = policyNameSchema.safeParse(name);
  const departmentCheck = departmentSchema.safeParse(department);

  const errorAt = (path: string) => (showErrors && !parsed.success ? parsed.error.issues.find((i) => i.path.join(".") === path)?.message : undefined);
  const vendorError = showErrors && !parsed.success ? parsed.error.issues.find((i) => i.path[0] === "restricted_vendors")?.message : undefined;

  // The preview runs the same engine as the server, on the same transactions.
  const live = useDeferredValue(parsed.success ? parsed.data : null);
  const preview = useMemo(() => {
    if (!live || !dataset || !department.trim()) return null;
    const now = simulate({ department, rules: live }, dataset.transactions);
    const before = policy ? simulate({ department: policy.department, rules: policy.rules }, dataset.transactions).totals : null;
    return { totals: now.totals, before, points: now.results.map(({ transaction: t, evaluation: e }) => ({ id: t.id, vendor: t.vendor, amountMinor: t.amountMinor, decision: e.decision, rule: e.rule.label })) };
  }, [live, dataset, department, policy]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(undefined);
    if (!parsed.success || !nameCheck.success || !departmentCheck.success) { setShowErrors(true); return; }
    start(async () => {
      const result = await savePolicy({ id: policy?.id, expectedVersion: policy?.version, name, description, department, rules: parsed.data, changeNote: note });
      if (result?.error) setServerError(result.error);
    });
  };
  const err = (id: string, message?: string) => message ? <p id={id} className="error-text mt-1">{message}</p> : null;

  return (
    <form onSubmit={submit} noValidate className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="panel divide-y divide-line [&>section]:p-5 sm:[&>section]:p-6">
        <section className="grid gap-4 sm:grid-cols-2">
          <label><span className="label">Policy name</span>
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} aria-invalid={showErrors && !nameCheck.success} placeholder="Marketing campaign spend" />
            {showErrors && !nameCheck.success && err("name-error", nameCheck.error.issues[0].message)}</label>
          <label><span className="label">Department</span>
            <input className="field" list="departments" value={department} onChange={(e) => setDepartment(e.target.value)} maxLength={60} aria-invalid={showErrors && !departmentCheck.success} />
            <datalist id="departments">{DEPARTMENT_SUGGESTIONS.map((d) => <option key={d} value={d} />)}</datalist>
            {showErrors && !departmentCheck.success && err("dep-error", departmentCheck.error.issues[0].message)}</label>
          <label className="sm:col-span-2"><span className="label">Description <span className="font-normal text-muted">(optional)</span></span>
            <input className="field" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} /></label>
        </section>

        <section>
          <h2>Approval thresholds</h2>
          <p className="text-sm text-muted">Amounts greater than a threshold need that person’s approval. The highest one exceeded applies.</p>
          <div className="mt-4 grid gap-3">
            {tiers.map((t, i) => (
              <div key={t.key}>
                <div className="flex items-end gap-2">
                  <label className="w-32 shrink-0 sm:w-44"><span className="label">Above (₹)</span><input className="field" inputMode="decimal" value={t.above} aria-invalid={!!errorAt(`approval_thresholds.${i}.above`)} onChange={(e) => setTiers(tiers.map((x) => x === t ? { ...x, above: e.target.value } : x))} /></label>
                  <label className="min-w-0 flex-1"><span className="label">Approver</span><input className="field" value={t.approver} maxLength={80} aria-invalid={!!errorAt(`approval_thresholds.${i}.approver`)} onChange={(e) => setTiers(tiers.map((x) => x === t ? { ...x, approver: e.target.value } : x))} placeholder="CFO" /></label>
                  <Remove label={`Remove threshold ${i + 1}`} onClick={() => setTiers(tiers.filter((x) => x !== t))} />
                </div>
                {err(`t${i}`, errorAt(`approval_thresholds.${i}.above`) ?? errorAt(`approval_thresholds.${i}.approver`))}
              </div>
            ))}
          </div>
          {tiers.length < 6 && <button type="button" className="btn mt-3" onClick={() => setTiers([...tiers, { key: nextKey++, above: "", approver: "" }])}>Add threshold</button>}
        </section>

        <section>
          <label className="block max-w-64"><span className="label !text-[1.0625rem]">Hard limit (₹)</span>
            <input className="field" inputMode="decimal" value={hardLimit} onChange={(e) => setHardLimit(e.target.value)} aria-invalid={!!errorAt("hard_limit")} placeholder="No limit" /></label>
          <p className="mt-1 text-sm text-muted">Anything greater is blocked. Leave blank for no limit.</p>
          {err("hard", errorAt("hard_limit"))}
        </section>

        <section>
          <label className="block"><span className="label !text-[1.0625rem]">Restricted vendors</span>
            <textarea className="field min-h-24" value={vendors} onChange={(e) => setVendors(e.target.value)} aria-invalid={!!vendorError} placeholder={"One vendor per line"} /></label>
          <p className="text-sm text-muted">Always blocked. Capitals, spaces and punctuation are ignored, but the full name must match.</p>
          {err("vendors", vendorError)}
        </section>

        <section>
          <h2>Category restrictions</h2>
          <p className="text-sm text-muted">Leave the amount blank to cover every transaction in the category.</p>
          <div className="mt-4 grid gap-4">
            {cats.map((c, i) => {
              const set = (patch: Partial<CategoryRow>) => setCats(cats.map((x) => x === c ? { ...x, ...patch } : x));
              return (
                <div key={c.key}>
                  <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1.4fr_1.2fr_.8fr_1.2fr_auto]">
                    <label><span className="label">Category</span><select className="field" value={c.category} aria-invalid={!!errorAt(`category_rules.${i}.category`)} onChange={(e) => set({ category: e.target.value as Category })}>{CATEGORIES.map((x) => <option key={x}>{x}</option>)}</select></label>
                    <label><span className="label">Action</span><select className="field" value={c.action} onChange={(e) => set({ action: e.target.value as CategoryRow["action"] })}><option value="block">Block</option><option value="require_approval">Need approval</option></select></label>
                    <label><span className="label">Above (₹)</span><input className="field" inputMode="decimal" value={c.above} placeholder="Any" aria-invalid={!!errorAt(`category_rules.${i}.above`)} onChange={(e) => set({ above: e.target.value })} /></label>
                    {c.action === "require_approval" ? <label><span className="label">Approver</span><input className="field" value={c.approver} maxLength={80} aria-invalid={!!errorAt(`category_rules.${i}.approver`)} onChange={(e) => set({ approver: e.target.value })} /></label> : <span className="hidden sm:block" />}
                    <Remove label={`Remove ${c.category} rule`} onClick={() => setCats(cats.filter((x) => x !== c))} />
                  </div>
                  {err(`c${i}`, errorAt(`category_rules.${i}.category`) ?? errorAt(`category_rules.${i}.above`) ?? errorAt(`category_rules.${i}.approver`))}
                </div>
              );
            })}
          </div>
          <button type="button" className="btn mt-3" onClick={() => setCats([...cats, { key: nextKey++, category: CATEGORIES.find((x) => !cats.some((c) => c.category === x)) ?? "Other", action: "block", above: "", approver: "" }])}>Add category restriction</button>
        </section>

        {policy && <section><label className="block"><span className="label">What changed? <span className="font-normal text-muted">(optional, shown in version history)</span></span><input className="field" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></label></section>}
      </div>

      <aside className="grid gap-5 xl:sticky xl:top-8">
        <div className="panel p-5">
          <h2>Live preview</h2>
          {!dataset ? <p className="mt-1 text-muted">Import a dataset to preview outcomes here.</p> : <>
            <p className="mb-4 text-sm text-muted">{dataset.name}</p>
            {preview ? <>
              <SpendLine rules={live!} points={preview.points} />
              <div className="mt-5"><OutcomeBar counts={preview.totals} tall /></div>
              <table className="mt-3 w-full text-sm"><tbody>{DECISION_ORDER.map((d) => {
                const change = preview.before ? preview.totals[d] - preview.before[d] : 0;
                return <tr key={d}><th className="py-1 text-left font-normal"><span className="inline-flex items-center gap-2"><DecisionIcon decision={d} size={14} />{DECISION_META[d].label}</span></th><td className="num font-semibold">{formatCount(preview.totals[d])}</td>{preview.before && <td className="num w-36 text-muted">{change === 0 ? "no change" : `${change > 0 ? "+" : "−"}${Math.abs(change)} vs version ${policy!.version}`}</td>}</tr>;
              })}</tbody></table>
              {preview.totals.total === 0 && <p className="mt-2 text-sm text-muted">This dataset has no transactions for {department}.</p>}
            </> : <p className="text-muted">Fix the highlighted rules to see the preview.</p>}
          </>}
        </div>
        <div>
          <div className="flex gap-2">
            <button className="btn btn-primary flex-1" disabled={pending}>{pending ? "Saving…" : policy ? "Save changes" : "Create policy"}</button>
            <Link className="btn" href={policy ? `/policies/${policy.id}` : "/policies"}>Cancel</Link>
          </div>
          <div aria-live="assertive">
            {serverError && <p className="error-text mt-3">{serverError}</p>}
            {showErrors && !parsed.success && <p className="error-text mt-3">{parsed.error.issues.find((i) => i.path.length === 0)?.message ?? "Some rules need fixing before you can save."}</p>}
          </div>
          {policy && <p className="mt-3 text-sm text-muted">Rule changes save as a new draft version. The published version does not change.</p>}
        </div>
      </aside>
    </form>
  );
}
