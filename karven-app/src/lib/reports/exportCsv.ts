// Reports CSV export — PURE serializers, no DB, no I/O. Tested in exportCsv.test.ts.
//
// Security rule (P0-3): when canP is false the gated finance columns
// (Cost / Op.income / Profit / AP) are ABSENT — not blank — from the
// header, every data row and the Total rows. The caller (reports page) must
// already have stripped those values from the payload server-side; these
// serializers additionally never read gated fields when canP is false.
//
// REVTIER02 — CONTRACT CHANGE, deliberate and documented. Every export now distinguishes three
// revenue states instead of adding them together:
//   · a row carries a "Revenue basis" cell — Confirmed / Estimate / Unavailable;
//   · an UNAVAILABLE row's Revenue and Profit cells are EMPTY. They are never 0: a zero in a
//     money column is a claim that the booking was worth nothing, and it is the exact defect this
//     slice removes;
//   · summary exports carry Confirmed / Estimated / Incl. estimates columns plus a count of the
//     rows that could not be resolved, so no consumer can re-merge what the screen separated.
// COMPATIBILITY — REVTIER03 corrects this note, which previously claimed that every header-name
// consumer keeps working. That is true of ONE export and false of three, so it is now stated per
// export. The claim is pinned by a structural test (revenueSourceReportingRevTier02 §20).
//
//   ADDITIVE CONTRACT — the main management report, `serializeReportCsv`, in both the all-rows and
//   the filtered payload. Every header it had is still present, in the same order; "Revenue basis"
//   was inserted after "Revenue (USD)". A consumer that reads BY HEADER NAME keeps working. One
//   that reads BY COLUMN POSITION must be re-pointed from that column onwards. Separately, its
//   single "Total" ROW is now three labelled total rows plus a count line, so a consumer that
//   found the total by the literal label "Total" must be updated too.
//
//   REPLACEMENT CONTRACT — the three summary exports: by office (`serializeByOfficeCsv`), by month
//   and by partner (`serializeReportGroupCsv`). "Revenue (USD)" and "Profit (USD)" are GONE from
//   these files. They are replaced by "Confirmed revenue (USD)", "Estimated revenue (USD)",
//   "Revenue incl. estimates (USD)", "Unavailable rows", and — where finance columns are shown —
//   "Confirmed profit (USD)" and "Profit incl. estimates (USD)". A consumer of any of these three
//   must be updated WHETHER IT READS BY POSITION OR BY HEADER NAME: the names it looked for are no
//   longer in the file, and a lookup that silently returns nothing is worse than one that breaks.
//
// Format: RFC 4180 — comma delimiter, CRLF line endings, double-quote escaping.
// UTF-8 BOM prefix so Excel auto-detects the encoding (AZ/KA/TR characters).
// Formula-injection defence: text cells starting with = + - @ get a leading '.

// MONEYCURR-04 — ADDITIVE CONTRACT, and additive on purpose. Two columns are APPENDED to the end
// of every export that shows finance columns: "Untranslated rows" and "Untranslated amounts".
// Appending rather than inserting means a consumer reading BY POSITION keeps working for every
// column it already knew, and a consumer reading BY NAME is unaffected. No existing header is
// renamed, moved or removed by this slice.
//
// WHY THE AMOUNTS ARE ONE TEXT CELL AND NOT ONE COLUMN PER CURRENCY. The set of currencies is not
// known when the header is written, and a header that changes shape with the data is a header no
// consumer can parse. "ZZZ 30.00, TRY 120.00" is stable, and the count beside it is the machine-
// readable half. A cell is EMPTY when nothing was left out — never "0", never "—", because those
// read as figures rather than as the absence of one.
//
// FINANCE GATING IS PRESERVED, NOT WIDENED. These buckets are built from cost lines, supplier
// payments, commissions and optionals — figures a non-finance role never receives — so the two
// columns are ABSENT (not blank) whenever canP is false, exactly like Cost / Op.income / Profit.
import { REVENUE_BASIS_COMBINED, REVENUE_BASIS_CONFIRMED, REVENUE_BASIS_ESTIMATE, REVENUE_BASIS_UNAVAILABLE } from "./revenueState";

export type ExportRow = {
  code: string;
  office: string;
  partner: string;
  start: string; // ISO YYYY-MM-DD (as shown on screen)
  status: string; // human label (RESERVATION_LABEL)
  /** null ⇒ unavailable ⇒ an EMPTY cell, never a zero */
  revenue: number | null;
  /** Confirmed / Estimate / Unavailable — what the number beside it means */
  revenueBasis: string;
  ar: number;
  // present only when canP === true:
  cost?: number;
  opIncome?: number;
  profit?: number | null;
  ap?: number;
  /** MONEYCURR-04, finance-gated: how many amounts this row could not convert, and what they are
   *  at face value. `0` / "" mean nothing was left out. */
  untranslatedRows?: number;
  untranslatedAmounts?: string;
};

/** Totals are handed in ALREADY SPLIT — this module adds the two components for the combined row
 *  and does nothing else with money. There is no `revenue` field on purpose: a single total is
 *  what allowed an estimate to be exported as agreed revenue. */
export type ExportTotals = {
  untranslatedRows?: number;
  untranslatedAmounts?: string;
  confirmedRevenue: number;
  estimateRevenue: number;
  unavailableCount: number;
  ar: number;
  cost?: number;
  opIncome?: number;
  confirmedProfit?: number;
  estimateProfit?: number;
  ap?: number;
};

export type ByOfficeExportRow = {
  untranslatedRows?: number;
  untranslatedAmounts?: string;
  office: string;
  count: number;
  confirmedRevenue: number;
  estimateRevenue: number;
  unavailableCount: number;
  cost: number;
  confirmedProfit: number;
  estimateProfit: number;
};

export const CSV_BOM = "﻿";
const CRLF = "\r\n";

/** Escape one CSV field: formula-injection prefix, then RFC 4180 quoting. */
export function csvField(value: string | number): string {
  if (typeof value === "number") return String(value);
  let s = value;
  if (/^[=+\-@]/.test(s)) s = "'" + s; // formula-injection defence
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

/** Money cells: same rounding the screen uses (Math.round), plain integer, no separators. */
const money = (x: number): number => Math.round(x);

/** REVTIER03 — THE canonical way a combined figure is produced, and the only one allowed here.
 *
 *  THE DEFECT IT CLOSES. The main report's combined total was built as `money(a) + money(b)` —
 *  two cells that had ALREADY been rounded, added together. The screen and the summary exports
 *  round the SUM. For ordinary half-dollar values the two disagree: 100.50 confirmed plus 100.50
 *  estimated is 201 everywhere except that one cell, which said 202. An owner reconciling the main
 *  export against the by-month export would have found a dollar that exists in neither booking.
 *
 *  So: combine the unrounded components, then round ONCE. Never add formatted cells. */
const combine = (a: number, b: number): number => money(a + b);
/** A money cell that may have no money at all. EMPTY, never 0 — see the header note. */
const moneyOrBlank = (x: number | null | undefined): string | number =>
  typeof x === "number" ? Math.round(x) : "";

const line = (fields: (string | number)[]): string => fields.map(csvField).join(",");

const HEAD_BASE_LEFT = ["Code", "Office", "Partner", "Start", "Status", "Revenue (USD)", "Revenue basis"] as const;
const HEAD_FINANCE = ["Cost (USD)", "Op.income (USD)", "Profit (USD)"] as const;
/** MONEYCURR-04 — appended LAST on every finance-gated export. */
const HEAD_UNTRANSLATED = ["Untranslated rows", "Untranslated amounts"] as const;
/** An empty pair of cells: nothing was left out. Never a zero and never a dash. */
const gapCells = (g: { untranslatedRows?: number; untranslatedAmounts?: string }): (string | number)[] =>
  (g.untranslatedRows ?? 0) > 0 ? [g.untranslatedRows as number, g.untranslatedAmounts ?? ""] : ["", ""];
/** The summary exports' revenue block — the same four columns everywhere they appear. */
const HEAD_SPLIT = [
  "Confirmed revenue (USD)", "Estimated revenue (USD)", "Revenue incl. estimates (USD)", "Unavailable rows",
] as const;

/** How a summary row's revenue block is written: confirmed, estimate, their sum, and the count of
 *  rows that contributed to neither. */
const splitCells = (t: { confirmedRevenue: number; estimateRevenue: number; unavailableCount: number }): number[] =>
  [money(t.confirmedRevenue), money(t.estimateRevenue), combine(t.confirmedRevenue, t.estimateRevenue), t.unavailableCount];

/** The label the count row carries. The count is in the words because the main export has no
 *  count column; a consumer can equally count the rows whose basis is "Unavailable". */
const unavailableLabel = (n: number): string => `Unavailable (${n} ${n === 1 ? "reservation" : "reservations"})`;

/**
 * Main management-report CSV.
 * Column order mirrors the screen:
 *   canP: Code, Office, Partner, Start, Status, Revenue, Revenue basis, Cost, Op.income, Profit, AR, AP
 *  !canP: Code, Office, Partner, Start, Status, Revenue, Revenue basis, AR
 * Totals are the ALREADY-COMPUTED screen totals — nothing is recomputed here except the sum of the
 * two supplied revenue components, which is the combined row's whole purpose.
 */
export function serializeReportCsv(rows: ExportRow[], totals: ExportTotals, canP: boolean): string {
  const header = canP
    ? [...HEAD_BASE_LEFT, ...HEAD_FINANCE, "AR (USD)", "AP (USD)", ...HEAD_UNTRANSLATED]
    : [...HEAD_BASE_LEFT, "AR (USD)"];

  const body = rows.map((r) =>
    canP
      ? line([
          r.code, r.office, r.partner, r.start, r.status,
          moneyOrBlank(r.revenue), r.revenueBasis,
          money(r.cost ?? 0), money(r.opIncome ?? 0), moneyOrBlank(r.profit),
          money(r.ar), money(r.ap ?? 0), ...gapCells(r),
        ])
      : line([r.code, r.office, r.partner, r.start, r.status, moneyOrBlank(r.revenue), r.revenueBasis, money(r.ar)]),
  );

  const cr = money(totals.confirmedRevenue);
  const er = money(totals.estimateRevenue);
  const cp = money(totals.confirmedProfit ?? 0);
  const ep = money(totals.estimateProfit ?? 0);
  // REVTIER03 — the combined cells are NOT cr + er and NOT cp + ep. Adding two already-rounded
  // cells is what made this export disagree with the screen and with every summary export.
  const crEr = combine(totals.confirmedRevenue, totals.estimateRevenue);
  const cpEp = combine(totals.confirmedProfit ?? 0, totals.estimateProfit ?? 0);
  const totalRows = canP
    ? [
        line(["Total (confirmed)", "", "", "", "", cr, REVENUE_BASIS_CONFIRMED, "", "", cp, "", "", "", ""]),
        line(["Total (estimated)", "", "", "", "", er, REVENUE_BASIS_ESTIMATE, "", "", ep, "", "", "", ""]),
        line(["Total (incl. estimates)", "", "", "", "", crEr, REVENUE_BASIS_COMBINED,
          money(totals.cost ?? 0), money(totals.opIncome ?? 0), cpEp, money(totals.ar), money(totals.ap ?? 0), ...gapCells(totals)]),
        line([unavailableLabel(totals.unavailableCount), "", "", "", "", "", REVENUE_BASIS_UNAVAILABLE, "", "", "", "", "", "", ""]),
      ]
    : [
        line(["Total (confirmed)", "", "", "", "", cr, REVENUE_BASIS_CONFIRMED, ""]),
        line(["Total (estimated)", "", "", "", "", er, REVENUE_BASIS_ESTIMATE, ""]),
        line(["Total (incl. estimates)", "", "", "", "", crEr, REVENUE_BASIS_COMBINED, money(totals.ar)]),
        line([unavailableLabel(totals.unavailableCount), "", "", "", "", "", REVENUE_BASIS_UNAVAILABLE, ""]),
      ];

  return CSV_BOM + [line([...header]), ...body, ...totalRows].join(CRLF) + CRLF;
}

/**
 * "P&L by office / entity" CSV — finance-gated by construction: the reports page
 * must only build/pass this payload (and render its button) when canP is true.
 * Mirrors the on-screen table (which has no total row).
 */
export function serializeByOfficeCsv(rows: ByOfficeExportRow[]): string {
  const header = line(["Office", "Reservations", ...HEAD_SPLIT,
    "Cost (USD)", "Confirmed profit (USD)", "Profit incl. estimates (USD)", ...HEAD_UNTRANSLATED]);
  const body = rows.map((o) => line([
    o.office, o.count, ...splitCells(o),
    money(o.cost), money(o.confirmedProfit), combine(o.confirmedProfit, o.estimateProfit), ...gapCells(o),
  ]));
  return CSV_BOM + [header, ...body].join(CRLF) + CRLF;
}

/**
 * D1.3.3 — by-month / by-partner summary CSV (spec D1.3.1 §1/§3).
 * PURE serializer over the ALREADY COMPUTED D1.2 GroupSummary values (built by
 * the reports page from the displayed `visible` rows) — nothing is recalculated
 * here, no DB, no pricing/FX/pl/balance/lines imports. Mirrors the on-screen
 * summary tables (which have no total row).
 * Role gating (P0-3 contract): when canP is false the gated finance columns
 * (Cost / Op.income / Profit / AP) are ABSENT — not blank — and the
 * serializer never reads those fields; the non-canP GroupSummary objects don't
 * even carry them (pinned by grouping tests).
 * REVTIER02: the revenue block is the same four columns as every other summary export.
 */
export type GroupExportRow = {
  untranslatedRows?: number;
  untranslatedAmounts?: string;
  key: string;
  count: number;
  confirmedRevenue: number;
  estimateRevenue: number;
  unavailableCount: number;
  ar: number;
  // present only when built with canP === true:
  cost?: number;
  opIncome?: number;
  confirmedProfit?: number;
  estimateProfit?: number;
  ap?: number;
};

export function serializeReportGroupCsv(label: "Month" | "Partner", groups: GroupExportRow[], canP: boolean): string {
  const header = canP
    ? [label, "Reservations", ...HEAD_SPLIT, ...HEAD_FINANCE_GROUP, "AR (USD)", "AP (USD)", ...HEAD_UNTRANSLATED]
    : [label, "Reservations", ...HEAD_SPLIT, "AR (USD)"];
  const body = groups.map((g) =>
    canP
      ? line([g.key, g.count, ...splitCells(g), money(g.cost ?? 0), money(g.opIncome ?? 0),
          money(g.confirmedProfit ?? 0), combine(g.confirmedProfit ?? 0, g.estimateProfit ?? 0),
          money(g.ar), money(g.ap ?? 0), ...gapCells(g)])
      : line([g.key, g.count, ...splitCells(g), money(g.ar)]),
  );
  return CSV_BOM + [line([...header]), ...body].join(CRLF) + CRLF;
}
const HEAD_FINANCE_GROUP = ["Cost (USD)", "Op.income (USD)", "Confirmed profit (USD)", "Profit incl. estimates (USD)"] as const;

/**
 * karven-report_{from}_{to}[_OFFICE].csv — per HANDOFF §7 / approved plan §4.
 * D1.3.2 (spec D1.3.1 §2): optional `filtered` flag appends `_filtered` AFTER the
 * office code. D1.3.3: by-month / by-partner variants use the same pattern.
 * All pre-existing call shapes produce byte-identical names.
 */
export function reportCsvFilename(from: string, to: string, officeCode?: string, variant?: "by-office" | "by-month" | "by-partner", filtered?: boolean): string {
  const stem = variant ? `karven-report-${variant}` : "karven-report";
  return `${stem}_${from}_${to}${officeCode ? `_${officeCode}` : ""}${filtered ? "_filtered" : ""}.csv`;
}

/**
 * D1.3.2 — gate for the "Export filtered rows" button/payload (owner decision Q1=C).
 * Pure predicate, no money involved. Rules frozen in D1.3.1 spec §1:
 *   - status / partner / AR>0 filters activate it;
 *   - AP>0 activates it ONLY for canP (for non-canP the AP filter is ignored
 *     upstream and must never create a filtered export);
 *   - sorting alone is deliberately NOT an input — it never activates it.
 */
export function isFilteredExportActive(f: { statusCount: number; partner: string; arOnly: boolean; apOnly: boolean; canP: boolean }): boolean {
  return f.statusCount > 0 || !!f.partner || f.arOnly || (f.apOnly && f.canP);
}
