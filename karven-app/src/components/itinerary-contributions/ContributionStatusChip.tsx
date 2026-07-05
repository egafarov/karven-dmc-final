/**
 * F5.1 — presentational status chip for itinerary contributions.
 * Pure props-in/JSX-out: no data fetching, no actions, no Supabase, no env.
 * Visual convention mirrors the existing app chips (rounded-full, 11px,
 * neutral/blue/amber/emerald semantics — see F5.0 §6).
 */
import type { ContributionStatus } from "../../lib/itinerary/contributionTypes";

export const STATUS_LABELS: Record<ContributionStatus, string> = {
  requested: "Requested",
  in_progress: "In progress",
  ready: "Ready",
  approved: "Approved",
};

const STATUS_STYLES: Record<ContributionStatus, string> = {
  requested: "border-slate-300 bg-slate-50 text-slate-700",
  in_progress: "border-blue-300 bg-blue-50 text-blue-800",
  ready: "border-amber-300 bg-amber-50 text-amber-800",
  approved: "border-emerald-300 bg-emerald-50 text-emerald-700",
};

export function ContributionStatusChip({ status }: { status: ContributionStatus }) {
  return (
    <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_STYLES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}
