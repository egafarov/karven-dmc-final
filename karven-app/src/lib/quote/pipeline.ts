// Quotation Pipeline — pure helpers for KPIs, win-rate, overdue follow-ups and deal value.
// Status keys are the production quotation statuses. "Expired" is computed for display only
// from validity (we never silently mutate the stored status here).

import type { QuotationStatus } from "./status";

export const ACTIVE_STATUSES: QuotationStatus[] = ["sent", "follow_up", "revised"];

export type PipelineQuote = {
  status: QuotationStatus;
  validUntil: string | null;   // YYYY-MM-DD
  followUpDate: string | null; // YYYY-MM-DD
};

/** Display status: an active, non-Won/Lost offer past its validity reads as Expired. */
export function effectiveStatus(q: PipelineQuote, today: string): QuotationStatus {
  if (q.status === "won" || q.status === "lost" || q.status === "expired") return q.status;
  if (q.validUntil && q.validUntil < today) return "expired";
  return q.status;
}

/** An active offer whose follow-up date has passed is overdue. */
export function isOverdue(q: PipelineQuote, today: string): boolean {
  const eff = effectiveStatus(q, today);
  return ACTIVE_STATUSES.includes(eff) && !!q.followUpDate && q.followUpDate < today;
}

/** Count quotations by effective status. */
export function kpiCounts(quotes: PipelineQuote[], today: string): Record<QuotationStatus, number> {
  const out = { draft: 0, sent: 0, follow_up: 0, revised: 0, won: 0, lost: 0, expired: 0 } as Record<QuotationStatus, number>;
  for (const q of quotes) out[effectiveStatus(q, today)]++;
  return out;
}

/** Win rate = won / (won + lost), as an integer percent. Null when no decided offers. */
export function winRate(quotes: PipelineQuote[], today: string): number | null {
  let won = 0, lost = 0;
  for (const q of quotes) {
    const e = effectiveStatus(q, today);
    if (e === "won") won++;
    else if (e === "lost") lost++;
  }
  return won + lost === 0 ? null : Math.round((won / (won + lost)) * 100);
}

export function overdueCount(quotes: PipelineQuote[], today: string): number {
  return quotes.filter((q) => isOverdue(q, today)).length;
}

/** Representative deal value (USD) = the largest tier total (paying pax × selling price pp). */
export function dealValue(snapshot: unknown): number | null {
  const results = (snapshot as { results?: { pax?: number; sell?: number }[] } | null)?.results;
  if (!Array.isArray(results) || results.length === 0) return null;
  let best = 0;
  for (const r of results) {
    const pax = Number(r.pax) || 0;
    const sell = Number(r.sell) || 0;
    const total = pax * sell;
    if (total > best) best = total;
  }
  return best > 0 ? best : null;
}
