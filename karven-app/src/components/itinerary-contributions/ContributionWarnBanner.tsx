/**
 * F5.5 — presentational WARN banner for documents (Sales/Final itinerary).
 * NON-BLOCKING by design (F1 §7): a plain amber notice, no buttons, never
 * prevents anything. Pure props-in/JSX-out — no data fetching, no actions.
 * Document GENERATION/PRINT logic is NOT touched; wiring into the document
 * pages is a future F5.x decision under the deployment guard.
 */
import type { ContributionStage, ContributionStatus } from "../../lib/itinerary/contributionTypes";

export type ContributionWarnState = "none" | "all_ready" | "unapproved";

/** none — no contributions or all approved; all_ready — everything waits for
 *  approve; unapproved — at least one part is still requested/in progress. */
export function contributionWarnState(statuses: ContributionStatus[]): ContributionWarnState {
  if (statuses.length === 0) return "none";
  if (statuses.every((s) => s === "approved")) return "none";
  if (statuses.every((s) => s === "approved" || s === "ready")) return "all_ready";
  return "unapproved";
}

export interface ContributionWarnBannerProps {
  stage: ContributionStage;
  statuses: ContributionStatus[];
  /** Optional per-office summary shown after the message, e.g. "GE: In progress". */
  officeSummary?: string;
}

const STAGE_DOC: Record<ContributionStage, string> = {
  sales: "Sales itinerary",
  final: "Final itinerary",
};

export function ContributionWarnBanner({ stage, statuses, officeSummary }: ContributionWarnBannerProps) {
  const state = contributionWarnState(statuses);
  if (state === "none") return null;
  const text = state === "all_ready"
    ? "All office contributions are ready — waiting for approve."
    : `${STAGE_DOC[stage]} has office contributions that are not approved yet — the document may be incomplete.`;
  return (
    <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900">
      {text}{officeSummary ? ` (${officeSummary})` : ""}
    </p>
  );
}
