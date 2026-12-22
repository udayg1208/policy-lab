import Link from "next/link";
import { formatCount, formatDateTime, SOURCE_LABEL } from "@/lib/format";
import type { Simulation } from "@/lib/services/simulations";
import { OutcomeBar } from "./ui";

export const countsOf = (s: Simulation) => ({ allowed: s.allowed_count, approval_required: s.approval_count, blocked: s.blocked_count });

export function SimulationTable({ items, showPolicy = true }: { items: Simulation[]; showPolicy?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead><tr><th>{showPolicy ? "Policy" : "Version"}</th><th>Dataset</th><th className="w-1/5">Outcome</th><th className="num">Allowed</th><th className="num">Approval</th><th className="num">Blocked</th><th>Run</th></tr></thead>
        <tbody>
          {items.map((s) => (
            <tr key={s.id}>
              <td className="min-w-44"><Link className="link font-medium" href={`/simulations/${s.id}`}>{showPolicy ? s.policy_name : `Version ${s.version}`}</Link>{showPolicy && <span className="block text-muted">Version {s.version}</span>}</td>
              <td className="min-w-40">{s.dataset_name}</td>
              <td className="!pt-4"><OutcomeBar counts={countsOf(s)} /></td>
              <td className="num">{formatCount(s.allowed_count)}</td><td className="num">{formatCount(s.approval_count)}</td><td className="num">{formatCount(s.blocked_count)}</td>
              <td className="whitespace-nowrap text-muted">{formatDateTime(s.created_at)}<span className="block">{SOURCE_LABEL[s.source]}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
