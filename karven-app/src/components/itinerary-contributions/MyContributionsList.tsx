/**
 * F5.1 — PARTICIPANT shell: "My contributions" list (READ-ONLY).
 * Presentational only: props in, JSX out. No server calls, no actions, no
 * Supabase, no env. The editor / Ready button / read-view panel arrive in
 * F5.3–F5.4. Props are a closed operational whitelist — no money fields.
 */
import type { ContributionStage, ContributionStatus } from "../../lib/itinerary/contributionTypes";
import { ContributionStatusChip } from "./ContributionStatusChip";

export interface MyContributionItem {
  id: string;
  /** Object display label resolved by the caller (e.g. "RES-00012 · Baku group"). */
  objectLabel: string;
  stage: ContributionStage;
  status: ContributionStatus;
  returnedReason?: string | null;
  /** Pre-formatted timestamp of the last update (caller formats). */
  updatedAt?: string | null;
}

export interface MyContributionsListProps {
  items: MyContributionItem[];
  error?: string | null;
  loading?: boolean;
}

const STAGE_LABELS: Record<ContributionStage, string> = { sales: "Sales", final: "Final" };

export function MyContributionsList({ items, error, loading }: MyContributionsListProps) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="mb-2 text-sm font-semibold text-slate-800">My contributions</h3>

      {error ? (
        <p className="rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</p>
      ) : loading ? (
        <p className="px-1 py-2 text-xs text-slate-400">Loading your parts…</p>
      ) : items.length === 0 ? (
        <p className="px-1 py-2 text-xs text-slate-400">
          Nothing assigned to your office yet — parts requested by other offices will appear here.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((c) => (
            <li key={c.id} className="py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-800">{c.objectLabel}</span>
                <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-500">
                  {STAGE_LABELS[c.stage]}
                </span>
                <ContributionStatusChip status={c.status} />
                {c.updatedAt ? (
                  <span className="ml-auto text-[11px] text-slate-400">updated {c.updatedAt}</span>
                ) : null}
              </div>
              {c.returnedReason ? (
                <p className="mt-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                  Returned by the owner: {c.returnedReason}
                </p>
              ) : null}
              {c.status === "ready" ? (
                <p className="mt-1 text-[11px] text-slate-400">Waiting for the owner&apos;s review.</p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
