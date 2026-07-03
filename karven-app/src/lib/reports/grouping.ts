// D1.2 — PURE presentation helpers for the reports page (owner decisions D1-Q1…Q9).
// They FILTER / SORT / GROUP rows whose money values were ALREADY COMPUTED by the
// reports page via the existing frozen helpers (reservationPL etc.). This module:
//   - performs NO database access;
//   - imports NOTHING from pricing / rates / FX / pl / balance / invoice modules;
//   - recalculates NO money — sums are plain additions of computed row values, and
//     the group "margin" uses the SAME display convention as the existing
//     by-office table cell: revenue > 0 ? round1(profit/revenue*100) : 0.
// Tested in grouping.test.ts (incl. "sum of groups ≡ total of input rows").

/** The already-computed report row shape (subset used here). */
export interface ReportRow {
  partner_name?: string | null;
  start_date?: string | null; // YYYY-MM-DD
  status?: string | null;
  revenue: number;
  cost: number;
  commission: number; // displayed as Op.income
  profit: number;
  margin: number;
  ar: number;
  ap: number;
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
const SORT_KEYS_FINANCE = ["cost", "opincome", "profit", "margin", "ap"] as const;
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
      case "revenue": return r.revenue;
      case "cost": return r.cost;
      case "opincome": return r.commission;
      case "profit": return r.profit;
      case "margin": return r.margin;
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

/** Group summary row. Finance fields are present ONLY when built with canP=true. */
export interface GroupSummary {
  key: string;
  count: number;
  revenue: number;
  ar: number;
  cost?: number;
  opIncome?: number;
  profit?: number;
  margin?: number;
  ap?: number;
}

/** Same display convention as the existing by-office table cell — NOT a new formula. */
const displayMargin = (profit: number, revenue: number): number =>
  revenue > 0 ? Math.round((profit / revenue) * 1000) / 10 : 0;

function summarize(key: string, rs: ReportRow[], canP: boolean): GroupSummary {
  const revenue = rs.reduce((a, r) => a + r.revenue, 0);
  const ar = rs.reduce((a, r) => a + r.ar, 0);
  if (!canP) return { key, count: rs.length, revenue, ar }; // finance fields never serialized for non-canP
  const cost = rs.reduce((a, r) => a + r.cost, 0);
  const opIncome = rs.reduce((a, r) => a + r.commission, 0);
  const profit = rs.reduce((a, r) => a + r.profit, 0);
  const ap = rs.reduce((a, r) => a + r.ap, 0);
  return { key, count: rs.length, revenue, ar, cost, opIncome, profit, margin: displayMargin(profit, revenue), ap };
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
