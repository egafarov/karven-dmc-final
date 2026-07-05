/**
 * F5.1 — OWNER/ADMIN shell: "Office contributions" panel (READ-ONLY).
 * Presentational only: props in, JSX out. No server calls, no actions, no
 * Supabase, no env. Action buttons are DISABLED PLACEHOLDERS — real behavior
 * arrives in F5.2 (request/review/return/delete) and F5.5 (approve).
 * Props are a closed operational whitelist — money fields are untypeable here.
 */
import type { ContributionStage, ContributionStatus } from "../../lib/itinerary/contributionTypes";
import { ContributionStatusChip } from "./ContributionStatusChip";

export interface OwnerContributionItem {
  id: string;
  /** Office display label resolved by the caller (e.g. "Georgia — Tbilisi"). */
  officeLabel: string;
  stage: ContributionStage;
  status: ContributionStatus;
  note?: string | null;
  returnedReason?: string | null;
  /** Pre-formatted timestamps (caller formats; component stays pure). */
  requestedAt?: string | null;
  readyAt?: string | null;
  approvedAt?: string | null;
}

export interface OfficeContributionsPanelProps {
  contributions: OwnerContributionItem[];
  /** Optional error message (e.g. load failure) — rendered as a red banner. */
  error?: string | null;
  loading?: boolean;
}

const STAGE_LABELS: Record<ContributionStage, string> = { sales: "Sales", final: "Final" };

export function OfficeContributionsPanel({ contributions, error, loading }: OfficeContributionsPanelProps) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-slate-800">Office contributions</h3>
        <button type="button" disabled aria-disabled="true" title="Coming in F5.2"
          className="cursor-not-allowed rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-400">
          + Request part
        </button>
      </div>

      {error ? (
        <p className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>
      ) : loading ? (
        <p className="px-1 py-2 text-xs text-slate-400">Loading contributions…</p>
      ) : contributions.length === 0 ? (
        <p className="px-1 py-2 text-xs text-slate-400">
          No contributions yet — request a part from another office to collaborate on this itinerary.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {contributions.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="text-xs font-medium text-slate-800">{c.officeLabel}</span>
              <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-500">
                {STAGE_LABELS[c.stage]}
              </span>
              <ContributionStatusChip status={c.status} />
              {c.note ? <span className="text-[11px] text-slate-500">{c.note}</span> : null}
              <span className="ml-auto flex items-center gap-2 text-[11px] text-slate-400">
                {c.requestedAt ? <span>requested {c.requestedAt}</span> : null}
                {c.readyAt ? <span>ready {c.readyAt}</span> : null}
                {c.approvedAt ? <span>approved {c.approvedAt}</span> : null}
              </span>
              {c.returnedReason ? (
                <p className="w-full rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                  Returned: {c.returnedReason}
                </p>
              ) : null}
              <span className="flex w-full justify-end gap-1">
                {/* disabled placeholders — behavior lands in F5.2/F5.5 */}
                {c.status === "requested" ? (
                  <button type="button" disabled aria-disabled="true" title="Coming in F5.2"
                    className="cursor-not-allowed rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-300">Delete</button>
                ) : null}
                {c.status === "ready" ? (
                  <>
                    <button type="button" disabled aria-disabled="true" title="Coming in F5.5"
                      className="cursor-not-allowed rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-300">Approve</button>
                    <button type="button" disabled aria-disabled="true" title="Coming in F5.2"
                      className="cursor-not-allowed rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-300">Return</button>
                  </>
                ) : null}
                {c.status === "approved" ? (
                  <button type="button" disabled aria-disabled="true" title="Coming in F5.2"
                    className="cursor-not-allowed rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-300">Return</button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
