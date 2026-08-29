// D1.2 — PURE presentation helpers for the reports page (owner decisions D1-Q1…Q9).
// They FILTER / SORT / GROUP rows whose money values were ALREADY COMPUTED by the
// reports page via the existing frozen helpers (reservationPL etc.). This module:
//   - performs NO database access;
//   - imports NOTHING from pricing / rates / FX / pl / balance / invoice modules;
//   - recalculates NO money — sums are plain additions of computed row values, and
//     the group "margin" uses the SAME display convention as the existing
//     by-office table cell: revenue > 0 ? round1(profit/revenue*100) : 0.
// Tested in grouping.test.ts (incl. "sum of groups ≡ total of input rows").

// REVTIER02 — the summaries below now carry the revenue STATE through, instead of adding three
// different kinds of number into one column. `totalsByState` is the only adder.
import { totalsByState, type RevenueState, type StateTotals } from "./revenueState";
// MONEYCURR-04 — a group summary that hides an untranslatable amount is the row-level defect one
// level up: the operator reads a clean office subtotal and never learns that money was left out.
import { mergeUsdTotals, type UntranslatedBucket, type UsdTotal } from "../money/usdTotals";

/** Turn a row's carried gap into the shared total shape so groups merge with ONE rule.
 *  `usd: 0` on purpose — only buckets and counts travel; the money itself is already in `cost`. */
const gapOf = (r: { untranslatedRows?: number; buckets?: UntranslatedBucket[] }): UsdTotal => ({
  usd: 0, translatedRows: 0,
  buckets: r.buckets ?? [], untranslatedRows: r.untranslatedRows ?? 0,
  complete: (r.untranslatedRows ?? 0) === 0,
});

/** The already-computed report row shape (subset used here).
 *  REVTIER02: `revenue` and `profit` are NULL — never 0 — when the row's revenue is unavailable. */
export interface ReportRow {
  partner_name?: string | null;
  start_date?: string | null; // YYYY-MM-DD
  status?: string | null;
  revenue: number | null;
  cost: number;
  /** MONEYCURR-04 — money this row's USD figures could NOT convert. Absent on a legacy row, which
   *  reads as "nothing was left out" — the state every row had before this slice. */
  untranslatedRows?: number;
  buckets?: UntranslatedBucket[];
  commission: number; // displayed as Op.income
  profit: number | null;
  ar: number;
  ap: number;
  /** confirmed | legacy_estimate | unavailable. The reports page sets it on every row. */
  revenueState?: RevenueState;
}

export interface ReportFilterInput {
  /** Reservation statuses to keep (empty/undefined = all). */
  statuses?: string[];
  /** Exact partner display name to keep ("" / undefined = all; "—" matches missing partner). */
  partner?: string;
  /** Keep only rows with AR > 0. */
  arOnly?: boolean;
  /** Keep only rows with AP > 0 — finance-gated: ignored unless canP. */
  apOnly?: boolean;
  canP: boolean;
}

export const NO_PARTNER = "—";
export const partnerLabel = (name: string | null | undefined): string => (name && name.trim() ? name : NO_PARTNER);

/** Filter ALREADY COMPUTED rows. Never mutates input. AP filter is canP-only by construction. */
export function applyReportFilters<T extends ReportRow>(rows: T[], f: ReportFilterInput): T[] {
  return rows.filter((r) => {
    if (f.statuses && f.statuses.length > 0 && !f.statuses.includes(String(r.status ?? ""))) return false;
    if (f.partner && partnerLabel(r.partner_name) !== f.partner) return false;
    if (f.arOnly && !(r.ar > 0)) return false;
    if (f.apOnly && f.canP && !(r.ap > 0)) return false; // non-canP: AP filter silently ignored (never leaks)
    return true;
  });
}

/** Sortable columns. Finance keys are canP-only; a hidden key falls back to default order. */
const SORT_KEYS_BASE = ["code", "office", "partner", "start", "end", "status", "revenue", "ar"] as const;
const SORT_KEYS_FINANCE = ["cost", "opincome", "profit", "ap"] as const;
export type SortKey = (typeof SORT_KEYS_BASE)[number] | (typeof SORT_KEYS_FINANCE)[number];

export function isSortAllowed(key: string, canP: boolean): key is SortKey {
  if ((SORT_KEYS_BASE as readonly string[]).includes(key)) return true;
  return canP && (SORT_KEYS_FINANCE as readonly string[]).includes(key);
}

type SortableRow = ReportRow & { code?: string | null; end_date?: string | null; officeCode?: string };

/** Returns a NEW sorted array (input untouched). Unknown/forbidden key ⇒ original order copy. */
export function sortReportRows<T extends SortableRow>(rows: T[], key: string | undefined, dir: "asc" | "desc", canP: boolean): T[] {
  const out = [...rows];
  if (!key || !isSortAllowed(key, canP)) return out;
  const val = (r: T): string | number => {
    switch (key) {
      case "code": return String(r.code ?? "");
      case "office": return String(r.officeCode ?? "");
      case "partner": return partnerLabel(r.partner_name);
      case "start": return String(r.start_date ?? "");
      case "end": return String(r.end_date ?? "");
      case "status": return String(r.status ?? "");
      // REVTIER02 — a row with no revenue sorts to the bottom of an ascending sort rather than
      // sitting among the genuine zeroes. It has no value, which is not the same as no money.
      case "revenue": return r.revenue ?? Number.NEGATIVE_INFINITY;
      case "cost": return r.cost;
      case "opincome": return r.commission;
      case "profit": return r.profit ?? Number.NEGATIVE_INFINITY;
      case "ap": return r.ap;
      case "ar": default: return r.ar;
    }
  };
  out.sort((a, b) => {
    const x = val(a); const y = val(b);
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
    return dir === "desc" ? -c : c;
  });
  return out;
}

/** Group summary row. Finance fields are present ONLY when built with canP=true.
 *  REVTIER02: `revenue` and `profit` remain the COMBINED figures, so every existing "sum of groups
 *  equals the report total" guarantee is unchanged — but they are never displayed or exported
 *  without `confirmedRevenue`, `estimateRevenue` and `unavailableCount` beside them, and the label
 *  that carries them says it includes estimates. */
export interface GroupSummary {
  key: string;
  count: number;
  revenue: number;
  ar: number;
  confirmedRevenue: number;
  estimateRevenue: number;
  unavailableCount: number;
  cost?: number;
  /** MONEYCURR-04 — finance-gated, like every other money field here: these buckets are built from
   *  cost lines, supplier payments, commissions and optionals, which a non-finance role never sees. */
  untranslatedRows?: number;
  buckets?: UntranslatedBucket[];
  opIncome?: number;
  profit?: number;
  confirmedProfit?: number;
  estimateProfit?: number;
  ap?: number;
}

function summarize(key: string, rs: ReportRow[], canP: boolean): GroupSummary {
  const t: StateTotals = totalsByState(rs);
  const ar = rs.reduce((a, r) => a + r.ar, 0);
  const split = { confirmedRevenue: t.confirmedRevenue, estimateRevenue: t.estimateRevenue, unavailableCount: t.unavailableCount };
  // finance fields never serialized for non-canP
  if (!canP) return { key, count: rs.length, revenue: t.revenue, ar, ...split };
  const cost = rs.reduce((a, r) => a + r.cost, 0);
  const opIncome = rs.reduce((a, r) => a + r.commission, 0);
  const ap = rs.reduce((a, r) => a + r.ap, 0);
  // MONEYCURR-04 — one merge rule for the whole group, so a bucket cannot be counted twice and a
  // group whose rows are all complete carries no bucket field at all.
  const gap = mergeUsdTotals(...rs.map(gapOf));
  const gapFields = canP ? { untranslatedRows: gap.untranslatedRows, buckets: gap.buckets } : {};
  return {
    key, count: rs.length, revenue: t.revenue, ar, ...split,
    cost, opIncome, profit: t.profit, confirmedProfit: t.confirmedProfit, estimateProfit: t.estimateProfit, ap,
    ...gapFields,
  };
}

const monthKey = (startDate: string | null | undefined): string =>
  startDate && startDate.length >= 7 ? startDate.slice(0, 7) : "—";

/** Group ALREADY COMPUTED rows by start month (YYYY-MM), sorted chronologically. */
export function groupByMonth(rows: ReportRow[], canP: boolean): GroupSummary[] {
  const m = new Map<string, ReportRow[]>();
  for (const r of rows) { const k = monthKey(r.start_date); if (!m.has(k)) m.set(k, []); m.get(k)!.push(r); }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, rs]) => summarize(k, rs, canP));
}

/** Group ALREADY COMPUTED rows by partner display name, sorted by revenue desc. */
export function groupByPartner(rows: ReportRow[], canP: boolean): GroupSummary[] {
  const m = new Map<string, ReportRow[]>();
  for (const r of rows) { const k = partnerLabel(r.partner_name); if (!m.has(k)) m.set(k, []); m.get(k)!.push(r); }
  return [...m.entries()].map(([k, rs]) => summarize(k, rs, canP)).sort((a, b) => b.revenue - a.revenue);
}
