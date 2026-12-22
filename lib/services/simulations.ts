import "server-only";
import { createHash } from "node:crypto";
import { rows, transaction } from "@/lib/db";
import { ENGINE_VERSION, simulate, type Decision, type MatchedRule, type RuleType } from "@/lib/engine/evaluate";
import type { PolicyRules } from "@/lib/engine/schema";
import { audit, type Source } from "./audit";
import { getTransactions, resolveDataset, type TransactionRow } from "./datasets";
import { isUuid, ServiceError } from "./errors";
import { getPolicy, getVersion, type VersionStatus } from "./policies";

export interface Simulation {
  id: string; created_at: Date; source: Source; engine_version: string; fingerprint: string;
  total_count: number; allowed_count: number; approval_count: number; blocked_count: number; out_of_scope_count: number;
  total_minor: number; allowed_minor: number; approval_minor: number; blocked_minor: number;
  policy_id: string; policy_name: string; policy_is_demo: boolean; version: number; version_status: VersionStatus; department: string; rules: PolicyRules;
  dataset_id: string; dataset_name: string; dataset_is_demo: boolean;
}
export interface ResultRow {
  position: number; decision: Decision; rule_id: string; rule_type: RuleType; rule_label: string; explanation: string;
  approvers: string[]; matched_rules: MatchedRule[];
  reference: string; date: string; vendor: string; category: string; department: string; employee: string; amount_minor: number;
}

const SIMULATION_SELECT = `
  select s.*, p.id as policy_id, p.name as policy_name, p.is_demo as policy_is_demo, v.version, v.status as version_status,
    v.department, v.rules, d.name as dataset_name, d.is_demo as dataset_is_demo
  from simulations s
  join policy_versions v on v.id = s.policy_version_id
  join policies p on p.id = v.policy_id
  join datasets d on d.id = s.dataset_id`;

const toEngine = (t: TransactionRow) => ({ ...t, amountMinor: t.amount_minor });

export async function runSimulation(input: { policyId: string; version?: number; dataset?: string }, source: Source): Promise<Simulation> {
  const policy = await getPolicy(input.policyId);
  const version = await getVersion(policy, input.version);
  const dataset = await resolveDataset(input.dataset);
  const { results, totals, outOfScope } = simulate(version, (await getTransactions(dataset.id)).map(toEngine));
  if (totals.total === 0) {
    throw new ServiceError("invalid", `"${dataset.name}" has no transactions for ${version.department}. Its departments are: ${dataset.departments.join(", ")}.`);
  }
  const outcome = results.map(({ transaction: t, evaluation: e }) => ({
    transaction_id: t.id, position: t.position, decision: e.decision, rule_id: e.rule.id, rule_type: e.rule.type,
    rule_label: e.rule.label, explanation: e.explanation, approvers: e.approvers, matched_rules: e.matched,
  }));
  // Same rules + same transactions = same fingerprint, which makes determinism visible across reruns.
  const fingerprint = createHash("sha256")
    .update(results.map(({ transaction: t, evaluation: e }) => `${t.reference}|${t.amountMinor}|${e.decision}|${e.rule.id}`).join("\n"))
    .digest("hex").slice(0, 12);

  const id = await transaction(async (db) => {
    const [s] = await rows<{ id: string }>(
      `insert into simulations (policy_version_id, dataset_id, source, engine_version, fingerprint, total_count, allowed_count, approval_count,
         blocked_count, out_of_scope_count, total_minor, allowed_minor, approval_minor, blocked_minor)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
      [version.id, dataset.id, source, ENGINE_VERSION, fingerprint, totals.total, totals.allowed, totals.approval_required, totals.blocked, outOfScope,
        totals.amount.total, totals.amount.allowed, totals.amount.approval_required, totals.amount.blocked], db,
    );
    await db.query(
      `insert into simulation_results (simulation_id, transaction_id, position, decision, rule_id, rule_type, rule_label, explanation, approvers, matched_rules)
       select $1, x.* from jsonb_to_recordset($2::jsonb) as x(transaction_id uuid, position int, decision text, rule_id text, rule_type text,
         rule_label text, explanation text, approvers jsonb, matched_rules jsonb)`,
      [s.id, JSON.stringify(outcome)],
    );
    await audit(db, {
      source, action: "simulation.run", entity_type: "simulation", entity_id: s.id,
      summary: `Simulated version ${version.version} of "${policy.name}" on "${dataset.name}"`,
      details: { policy_id: policy.id, version: version.version, total: totals.total, allowed: totals.allowed, approval_required: totals.approval_required, blocked: totals.blocked, fingerprint },
    });
    return s.id;
  });
  return getSimulation(id);
}

export async function getSimulation(id: string): Promise<Simulation> {
  const [s] = isUuid(id) ? await rows<Simulation>(`${SIMULATION_SELECT} where s.id = $1`, [id]) : [];
  if (!s) throw new ServiceError("not_found", `No simulation has the id "${id}". Run simulate_transactions or open Simulations to find one.`);
  return s;
}

export async function listSimulations(opts: { policyId?: string; limit?: number; offset?: number } = {}) {
  const { policyId = null, limit = 25, offset = 0 } = opts;
  const [items, [count]] = await Promise.all([
    rows<Simulation>(`${SIMULATION_SELECT} where ($1::uuid is null or p.id = $1) order by s.created_at desc limit $2 offset $3`, [policyId, limit, offset]),
    rows<{ n: number }>("select count(*) n from simulations s join policy_versions v on v.id = s.policy_version_id where ($1::uuid is null or v.policy_id = $1)", [policyId]),
  ]);
  return { items, total: count.n };
}

export async function getResults(simulationId: string, opts: { decision?: Decision; limit?: number; offset?: number } = {}) {
  const { decision = null, limit = 50, offset = 0 } = opts;
  const [items, [count]] = await Promise.all([
    rows<ResultRow>(
      `select r.position, r.decision, r.rule_id, r.rule_type, r.rule_label, r.explanation, r.approvers, r.matched_rules,
         t.reference, t.date, t.vendor, t.category, t.department, t.employee, t.amount_minor
       from simulation_results r join transactions t on t.id = r.transaction_id
       where r.simulation_id = $1 and ($2::text is null or r.decision = $2) order by r.position limit $3 offset $4`,
      [simulationId, decision, limit, offset],
    ),
    rows<{ n: number }>("select count(*) n from simulation_results where simulation_id = $1 and ($2::text is null or decision = $2)", [simulationId, decision]),
  ]);
  return { items, total: count.n };
}

export interface RuleTally { rule_type: RuleType; rule_label: string; decision: Decision; count: number; amount_minor: number }
export function ruleBreakdown(simulationId: string): Promise<RuleTally[]> {
  return rows<RuleTally>(
    `select r.rule_type, r.rule_label, r.decision, count(*) as count, sum(t.amount_minor)::bigint as amount_minor
     from simulation_results r join transactions t on t.id = r.transaction_id
     where r.simulation_id = $1 group by 1,2,3 order by count desc, rule_label`,
    [simulationId],
  );
}

/** Compares two versions on one dataset. Read-only: it does not create simulations. */
export async function comparePolicyVersions(input: { policyId: string; from?: number; to?: number; dataset?: string }) {
  const policy = await getPolicy(input.policyId);
  const to = input.to ?? policy.current_version;
  // By default compare against what is live, or the previous version if the live one is the target.
  const live = policy.published_version;
  const from = input.from ?? (live !== null && live !== to ? live : to - 1);
  if (from < 1) throw new ServiceError("invalid", `"${policy.name}" has only one version. Update the policy to create a second version, then compare.`);
  if (from === to) throw new ServiceError("invalid", "Choose two different versions to compare.");
  const [a, b, dataset] = [await getVersion(policy, from), await getVersion(policy, to), await resolveDataset(input.dataset)];
  const txs = (await getTransactions(dataset.id)).map(toEngine);
  const before = simulate(a, txs);
  const after = simulate(b, txs);
  const beforeById = new Map(before.results.map((r) => [r.transaction.id, r.evaluation]));
  const afterById = new Map(after.results.map((r) => [r.transaction.id, r.evaluation]));
  const changes = txs.flatMap((t) => {
    const x = beforeById.get(t.id) ?? null;
    const y = afterById.get(t.id) ?? null;
    const was: Decision | "out_of_scope" = x?.decision ?? "out_of_scope";
    const now: Decision | "out_of_scope" = y?.decision ?? "out_of_scope";
    if (was === now) return [];
    return [{
      reference: t.reference, date: t.date, vendor: t.vendor, category: t.category, department: t.department, amount_minor: t.amount_minor,
      before: was, after: now, before_rule: x?.rule.label ?? null, after_rule: y?.rule.label ?? null,
      explanation: y?.explanation ?? `Version ${to} applies only to ${b.department}.`,
    }];
  });
  if (!before.totals.total && !after.totals.total) {
    throw new ServiceError("invalid", `"${dataset.name}" has no transactions for either version. Its departments are: ${dataset.departments.join(", ")}.`);
  }
  return { policy, from: a, to: b, dataset, before: before.totals, after: after.totals, changes };
}
export type Impact = Awaited<ReturnType<typeof comparePolicyVersions>>;

export async function getDashboard() {
  const [[totals], [policies], rules, recent] = await Promise.all([
    rows<{ simulations: number; tested: number; allowed: number; approval_required: number; blocked: number; blocked_minor: number; approval_minor: number }>(
      `select count(*) as simulations, coalesce(sum(total_count),0)::bigint tested, coalesce(sum(allowed_count),0)::bigint allowed,
         coalesce(sum(approval_count),0)::bigint approval_required, coalesce(sum(blocked_count),0)::bigint blocked,
         coalesce(sum(blocked_minor),0)::bigint blocked_minor, coalesce(sum(approval_minor),0)::bigint approval_minor from simulations`,
    ),
    rows<{ total: number; published: number; approved: number; draft: number }>(
      `select count(*) total, count(published_version) published,
         count(*) filter (where v.status = 'approved') approved, count(*) filter (where v.status = 'draft') draft
       from policies p join policy_versions v on v.policy_id = p.id and v.version = p.current_version`,
    ),
    rows<{ rule_label: string; rule_type: RuleType; decision: Decision; count: number }>(
      `select rule_label, rule_type, decision, count(*) as count from simulation_results where decision <> 'allowed'
       group by 1,2,3 order by count desc, rule_label limit 7`,
    ),
    listSimulations({ limit: 8 }),
  ]);
  return { totals, policies, rules, recent: recent.items };
}
