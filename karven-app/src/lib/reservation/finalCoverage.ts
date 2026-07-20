// S4c / LEG-014 + LEG-025 — Final itinerary SERVICE COVERAGE summary. PURE: no DB / React / Next /
// Supabase. Tested in finalCoverage.test.ts. Aggregates OPERATIONAL supplier readiness for a reservation
// into a flat, reservation-level, client-/internal-SAFE summary: per category (hotel/transport/guide/
// restaurant) it reports ONLY a status label + confirmed/total counts — NEVER a supplier name, id, cost,
// currency, or any commercial data (AQA-030/031; LEG-025 transport stays supplier-/cost-free). Alpha
// assignments are per-reservation (migration 0064), so coverage is intentionally FLAT — no per-day
// coverage is derived or fabricated (owner default #1). No imports (keeps it resolvable under vitest).
//
// Inputs are the two operational tables from 0064, read with category+status ONLY by the caller:
//   reservation_supplier_category   — one readiness row per (reservation, category): na|complete|in_progress|not_started
//   reservation_supplier_assignment — many assignments per category: assigned|confirmed|cancelled
// Because the caller selects only { category, status }, no supplier/cost value can reach this module.

export const COVERAGE_CATEGORIES = ["hotel", "transport", "guide", "restaurant"] as const;
export type CoverageCategory = (typeof COVERAGE_CATEGORIES)[number];

export type CategoryStateLite = { category: string; status: string };  // na|complete|in_progress|not_started
export type AssignmentLite = { category: string; status: string };     // assigned|confirmed|cancelled

export type CoverageStatus = "na" | "confirmed" | "partial" | "pending" | "none";

export interface CoverageEntry {
  category: CoverageCategory;
  label: string;        // Hotels / Transport / Guides / Restaurants
  status: CoverageStatus;
  statusLabel: string;  // Not applicable / Confirmed / Partly confirmed / Pending / Not set
  confirmed: number;    // # confirmed active (non-cancelled) assignments
  total: number;        // # active (non-cancelled) assignments
}

const LABELS: Record<CoverageCategory, string> = {
  hotel: "Hotels", transport: "Transport", guide: "Guides", restaurant: "Restaurants",
};
const STATUS_LABELS: Record<CoverageStatus, string> = {
  na: "Not applicable", confirmed: "Confirmed", partial: "Partly confirmed", pending: "Pending", none: "Not set",
};

/**
 * Flat, reservation-level coverage — STATUS + COUNTS ONLY, never supplier/cost. Deterministic; exactly one
 * entry per COVERAGE_CATEGORIES in fixed order. Cancelled assignments are excluded from counts. Ground
 * truth for the status is the confirmed-assignment count (owner default #1); the category-state row only
 * contributes the explicit 'na' (Not applicable) so a genuinely-not-needed service is not shown as missing.
 */
export function coverageSummary(states: CategoryStateLite[], assignments: AssignmentLite[]): CoverageEntry[] {
  const stateByCat = new Map<string, string>();
  for (const s of states ?? []) {
    const c = String(s?.category ?? "");
    if (c && !stateByCat.has(c)) stateByCat.set(c, String(s?.status ?? ""));
  }
  return COVERAGE_CATEGORIES.map((cat) => {
    const active = (assignments ?? []).filter(
      (a) => String(a?.category ?? "") === cat && String(a?.status ?? "") !== "cancelled");
    const confirmed = active.filter((a) => String(a?.status ?? "") === "confirmed").length;
    const total = active.length;

    let status: CoverageStatus;
    if (stateByCat.get(cat) === "na") status = "na";
    else if (total === 0) status = "none";
    else if (confirmed === total) status = "confirmed";
    else if (confirmed > 0) status = "partial";
    else status = "pending";

    return { category: cat, label: LABELS[cat], status, statusLabel: STATUS_LABELS[status], confirmed, total };
  });
}
