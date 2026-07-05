/**
 * F5.5 — presentational READINESS widget: office chips like "GE: Ready".
 * Pure props-in/JSX-out — no data fetching, no actions, no Supabase, no env.
 * NOT imported into existing quote/reservation headers yet (future F5.x wiring
 * decision under the deployment guard).
 */
import type { ContributionStatus } from "../../lib/itinerary/contributionTypes";
import { STATUS_LABELS, ContributionStatusChip } from "./ContributionStatusChip";

export interface ReadinessItem { officeLabel: string; status: ContributionStatus }

export interface ContributionReadinessWidgetProps {
  items: ReadinessItem[];
  /** compact = inline chips for headers; detail = one row per office. */
  mode?: "compact" | "detail";
  /** Max chips in compact mode before the "+N" overflow chip. */
  maxChips?: number;
}

const CHIP_STYLES: Record<ContributionStatus, string> = {
  requested: "border-slate-300 bg-slate-50 text-slate-700",
  in_progress: "border-blue-300 bg-blue-50 text-blue-800",
  ready: "border-amber-300 bg-amber-50 text-amber-800",
  approved: "border-emerald-300 bg-emerald-50 text-emerald-700",
};

export function ContributionReadinessWidget({ items, mode = "compact", maxChips = 4 }: ContributionReadinessWidgetProps) {
  if (items.length === 0) {
    return <span className="text-[11px] text-slate-400">No contributions</span>;
  }

  if (mode === "detail") {
    return (
      <ul className="space-y-1">
        {items.map((it, i) => (
          <li key={i} className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-800">{it.officeLabel}</span>
            <ContributionStatusChip status={it.status} />
          </li>
        ))}
      </ul>
    );
  }

  const visible = items.slice(0, maxChips);
  const overflow = items.length - visible.length;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {visible.map((it, i) => (
        <span key={i}
          className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${CHIP_STYLES[it.status]}`}>
          {it.officeLabel}: {STATUS_LABELS[it.status]}
        </span>
      ))}
      {overflow > 0 ? (
        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-500">
          +{overflow}
        </span>
      ) : null}
    </span>
  );
}
