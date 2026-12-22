import "server-only";
import { z } from "zod";
import { rows, transaction, type Db } from "@/lib/db";
import { departmentSchema, policyNameSchema, rulesSchema, type PolicyRules } from "@/lib/engine/schema";
import { audit, type Source } from "./audit";
import { isUniqueViolation, isUuid, parse, ServiceError } from "./errors";

export type VersionStatus = "draft" | "approved" | "published" | "superseded";
export interface PolicyVersion {
  id: string; policy_id: string; version: number; department: string; rules: PolicyRules; change_note: string;
  status: VersionStatus; created_by: Source; approved_by: string | null; approved_at: Date | null;
  published_at: Date | null; created_at: Date; simulation_count: number;
}
export interface Policy {
  id: string; name: string; description: string; current_version: number; published_version: number | null;
  is_demo: boolean; created_at: Date; updated_at: Date;
}
export type PolicySummary = Policy & { current: PolicyVersion };

const descriptionSchema = z.string().trim().max(500, "Description must be 500 characters or fewer.");
const noteSchema = z.string().trim().max(300, "Change note must be 300 characters or fewer.");

const VERSION_COLUMNS = `v.*, (select count(*) from simulations s where s.policy_version_id = v.id) as simulation_count`;

export async function listPolicies(filter: { department?: string; status?: VersionStatus } = {}): Promise<PolicySummary[]> {
  const policies = await rows<Policy>("select * from policies order by updated_at desc, name");
  const versions = await rows<PolicyVersion>(
    `select ${VERSION_COLUMNS} from policy_versions v join policies p on p.id = v.policy_id and p.current_version = v.version`,
  );
  const byPolicy = new Map(versions.map((v) => [v.policy_id, v]));
  return policies
    .flatMap((p) => { const current = byPolicy.get(p.id); return current ? [{ ...p, current }] : []; })
    .filter((p) => !filter.department || p.current.department.toLowerCase() === filter.department.trim().toLowerCase())
    .filter((p) => !filter.status || p.current.status === filter.status);
}

export async function getPolicy(id: string, db?: Db): Promise<Policy> {
  const [policy] = isUuid(id) ? await rows<Policy>("select * from policies where id = $1", [id], db) : [];
  if (!policy) throw new ServiceError("not_found", `No policy has the id "${id}". Use list_policies or the Policies page to find it.`);
  return policy;
}

export async function listVersions(policyId: string): Promise<PolicyVersion[]> {
  return rows<PolicyVersion>(`select ${VERSION_COLUMNS} from policy_versions v where policy_id = $1 order by version desc`, [policyId]);
}

export async function getVersion(policy: Policy, version: number = policy.current_version, db?: Db): Promise<PolicyVersion> {
  const [row] = await rows<PolicyVersion>(
    `select ${VERSION_COLUMNS} from policy_versions v where policy_id = $1 and version = $2`, [policy.id, version], db,
  );
  if (!row) throw new ServiceError("not_found", `"${policy.name}" has no version ${version}. Its versions run from 1 to ${policy.current_version}.`);
  return row;
}

async function uniqueName<T>(name: string, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    if (isUniqueViolation(e, "policies_name_key")) throw new ServiceError("conflict", `A policy named "${name}" already exists. Choose another name or update that policy.`);
    throw e;
  }
}

export async function createPolicy(
  input: { name: string; department: string; description?: string; rules: unknown; isDemo?: boolean },
  source: Source,
) {
  const name = parse(policyNameSchema, input.name);
  const department = parse(departmentSchema, input.department);
  const description = parse(descriptionSchema, input.description ?? "");
  const rules = parse(rulesSchema, input.rules);
  const id = await uniqueName(name, () => transaction(async (db) => {
    const [p] = await rows<{ id: string }>(
      "insert into policies (name, description, is_demo) values ($1,$2,$3) returning id", [name, description, input.isDemo ?? false], db,
    );
    await db.query(
      "insert into policy_versions (policy_id, version, department, rules, change_note, created_by) values ($1,1,$2,$3,'First version',$4)",
      [p.id, department, JSON.stringify(rules), source],
    );
    await audit(db, { source, action: "policy.created", entity_type: "policy", entity_id: p.id, summary: `Created "${name}" as a draft`, details: { version: 1, department, rules } });
    return p.id;
  }));
  const policy = await getPolicy(id);
  return { policy, version: await getVersion(policy) };
}

/** Key-order independent JSON, because Postgres jsonb does not keep key order. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v,
  );
}

export interface PolicyChanges {
  name?: string; description?: string; department?: string; rules?: Partial<Record<keyof PolicyRules, unknown>>;
  changeNote?: string; expectedVersion?: number;
}

/**
 * Changing rules or department adds a new draft version. Renaming alone does not, since it cannot affect outcomes.
 * Rule sections that are not supplied are kept from the current version.
 */
export async function updatePolicy(id: string, changes: PolicyChanges, source: Source) {
  const name = changes.name === undefined ? undefined : parse(policyNameSchema, changes.name);
  const description = changes.description === undefined ? undefined : parse(descriptionSchema, changes.description);
  const note = parse(noteSchema, changes.changeNote ?? "");
  const newVersion = await uniqueName(name ?? "", () => transaction(async (db) => {
    await getPolicy(id, db);
    const [policy] = await rows<Policy>("select * from policies where id = $1 for update", [id], db);
    const current = await getVersion(policy, policy.current_version, db);
    if (changes.expectedVersion !== undefined && changes.expectedVersion !== policy.current_version) {
      throw new ServiceError("conflict", `"${policy.name}" is now at version ${policy.current_version}, but this edit started from version ${changes.expectedVersion}. Reload the policy and apply the change again.`);
    }
    const supplied = Object.fromEntries(Object.entries(changes.rules ?? {}).filter(([, v]) => v !== undefined));
    const rules = parse(rulesSchema, { ...current.rules, ...supplied });
    const department = changes.department === undefined ? current.department : parse(departmentSchema, changes.department);
    const evaluationChanged = department !== current.department || canonical(rules) !== canonical(current.rules);
    const detailsChanged = (name !== undefined && name !== policy.name) || (description !== undefined && description !== policy.description);
    if (!evaluationChanged && !detailsChanged) {
      throw new ServiceError("invalid", `Nothing to update. These values are the same as version ${policy.current_version}.`);
    }
    const version = evaluationChanged ? policy.current_version + 1 : policy.current_version;
    await db.query(
      "update policies set name = $2, description = $3, current_version = $4, updated_at = now() where id = $1",
      [id, name ?? policy.name, description ?? policy.description, version],
    );
    if (evaluationChanged) {
      await db.query(
        "insert into policy_versions (policy_id, version, department, rules, change_note, created_by) values ($1,$2,$3,$4,$5,$6)",
        [id, version, department, JSON.stringify(rules), note, source],
      );
    }
    await audit(db, {
      source, action: "policy.updated", entity_type: "policy", entity_id: id,
      summary: evaluationChanged ? `Saved version ${version} of "${name ?? policy.name}" as a draft` : `Edited the details of "${name ?? policy.name}"`,
      details: evaluationChanged ? { version, note, before: { department: current.department, rules: current.rules }, after: { department, rules } }
        : { before: { name: policy.name, description: policy.description }, after: { name: name ?? policy.name, description: description ?? policy.description } },
    });
    return evaluationChanged;
  }));
  const policy = await getPolicy(id);
  return { policy, version: await getVersion(policy), newVersion };
}

/** Only the web app calls this. There is deliberately no MCP tool for approval. */
export async function approveVersion(id: string, version: number, approver: string, source: "web" | "seed" = "web") {
  const by = parse(z.string().trim().min(2, "Enter the approver's name.").max(80, "Name must be 80 characters or fewer."), approver);
  await transaction(async (db) => {
    await getPolicy(id, db);
    const [policy] = await rows<Policy>("select * from policies where id = $1 for update", [id], db);
    const target = await getVersion(policy, version, db);
    if (version !== policy.current_version) throw new ServiceError("conflict", `Version ${version} is no longer the latest. Review version ${policy.current_version} instead.`);
    if (target.status !== "draft") throw new ServiceError("conflict", `Version ${version} is already ${target.status}.`);
    if (target.simulation_count === 0) throw new ServiceError("invalid", `Run a simulation on version ${version} before approving it.`);
    await db.query("update policy_versions set status = 'approved', approved_by = $2, approved_at = now() where id = $1", [target.id, by]);
    await db.query("update policies set updated_at = now() where id = $1", [id]);
    await audit(db, { source, action: "policy.approved", entity_type: "policy", entity_id: id, summary: `${by} approved version ${version} of "${policy.name}"`, details: { version, approver: by } });
  });
}

export async function publishPolicy(id: string, version: number | undefined, source: Source) {
  await transaction(async (db) => {
    await getPolicy(id, db);
    const [policy] = await rows<Policy>("select * from policies where id = $1 for update", [id], db);
    const target = await getVersion(policy, version, db);
    if (target.status === "published") throw new ServiceError("conflict", `Version ${target.version} of "${policy.name}" is already published.`);
    if (target.status === "superseded") throw new ServiceError("conflict", `Version ${target.version} was replaced by a later published version. Save its rules as a new version to use them again.`);
    if (target.status !== "approved") {
      throw new ServiceError("conflict", `Version ${target.version} of "${policy.name}" is a draft. A person must approve it on the policy page in Policy Lab before it can be published.${target.simulation_count === 0 ? " It also needs at least one simulation first." : ""}`);
    }
    if (policy.published_version !== null && target.version < policy.published_version) {
      throw new ServiceError("conflict", `Version ${policy.published_version} is already published and is newer than version ${target.version}.`);
    }
    await db.query("update policy_versions set status = 'superseded' where policy_id = $1 and status = 'published'", [id]);
    await db.query("update policy_versions set status = 'published', published_at = now() where id = $1", [target.id]);
    await db.query("update policies set published_version = $2, updated_at = now() where id = $1", [id, target.version]);
    await audit(db, {
      source, action: "policy.published", entity_type: "policy", entity_id: id,
      summary: `Published version ${target.version} of "${policy.name}"`,
      details: { version: target.version, approved_by: target.approved_by, replaced_version: policy.published_version },
    });
  });
  const policy = await getPolicy(id);
  return { policy, version: await getVersion(policy, policy.published_version!) };
}
