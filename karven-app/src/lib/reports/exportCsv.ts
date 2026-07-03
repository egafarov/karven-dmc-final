// Reports CSV export — PURE serializers, no DB, no I/O. Tested in exportCsv.test.ts.
//
// Security rule (P0-3): when canP is false the gated finance columns
// (Cost / Op.income / Profit / Margin / AP) are ABSENT — not blank — from the
// header, every data row and the Total row. The caller (reports page) must
// already have stripped those values from the payload server-side; these
// serializers additionally never read gated fields when canP is false.
//
// Format: RFC 4180 — comma delimiter, CRLF line endings, double-quote escaping.
// UTF-8 BOM prefix so Excel auto-detects the encoding (AZ/KA/TR characters).
// Formula-injection defence: text cells starting with = + - @ get a leading '.

export type ExportRow = {
  code: string;
  office: string;
  partner: string;
  start: string; // ISO YYYY-MM-DD (as shown on screen)
  status: string; // human label (RESERVATION_LABEL)
  revenue: number;
  ar: number;
  // present only when canP === true:
  cost?: number;
  opIncome?: number;
  profit?: number;
  margin?: number; // percent number, e.g. 65.5
  ap?: number;
};

export type ExportTotals = {
  revenue: number;
  ar: number;
  cost?: number;
  opIncome?: number;
  profit?: number;
  margin?: number;
  ap?: number;
};

export type ByOfficeExportRow = {
  office: string;
  count: number;
  revenue: number;
  cost: number;
  profit: number;
  margin: number; // percent number, same formula as on screen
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

const line = (fields: (string | number)[]): string => fields.map(csvField).join(",");

const HEAD_BASE_LEFT = ["Code", "Office", "Partner", "Start", "Status", "Revenue (USD)"] as const;
const HEAD_FINANCE = ["Cost (USD)", "Op.income (USD)", "Profit (USD)", "Margin %"] as const;

/**
 * Main management-report CSV.
 * Column order mirrors the screen:
 *   canP: Code, Office, Partner, Start, Status, Revenue, Cost, Op.income, Profit, Margin, AR, AP
 *  !canP: Code, Office, Partner, Start, Status, Revenue, AR
 * Totals are the ALREADY-COMPUTED screen totals — nothing is recomputed here.
 */
export function serializeReportCsv(rows: ExportRow[], totals: ExportTotals, canP: boolean): string {
  const header = canP
    ? [...HEAD_BASE_LEFT, ...HEAD_FINANCE, "AR (USD)", "AP (USD)"]
    : [...HEAD_BASE_LEFT, "AR (USD)"];

  const body = rows.map((r) =>
    canP
      ? line([
          r.code, r.office, r.partner, r.start, r.status,
          money(r.revenue), money(r.cost ?? 0), money(r.opIncome ?? 0), money(r.profit ?? 0),
          r.margin ?? 0, money(r.ar), money(r.ap ?? 0),
        ])
      : line([r.code, r.office, r.partner, r.start, r.status, money(r.revenue), money(r.ar)]),
  );

  const totalRow = canP
    ? line([
        "Total", "", "", "", "",
        money(totals.revenue), money(totals.cost ?? 0), money(totals.opIncome ?? 0), money(totals.profit ?? 0),
        totals.margin ?? 0, money(totals.ar), money(totals.ap ?? 0),
      ])
    : line(["Total", "", "", "", "", money(totals.revenue), money(totals.ar)]);

  return CSV_BOM + [line([...header]), ...body, totalRow].join(CRLF) + CRLF;
}

/**
 * "P&L by office / entity" CSV — finance-gated by construction: the reports page
 * must only build/pass this payload (and render its button) when canP is true.
 * Mirrors the on-screen table (which has no total row).
 */
export function serializeByOfficeCsv(rows: ByOfficeExportRow[]): string {
  const header = line(["Office", "Reservations", "Revenue (USD)", "Cost (USD)", "Profit (USD)", "Margin %"]);
  const body = rows.map((o) => line([o.office, o.count, money(o.revenue), money(o.cost), money(o.profit), o.margin]));
  return CSV_BOM + [header, ...body].join(CRLF) + CRLF;
}

/**
 * D1.3.3 — by-month / by-partner summary CSV (spec D1.3.1 §1/§3).
 * PURE serializer over the ALREADY COMPUTED D1.2 GroupSummary values (built by
 * the reports page from the displayed `visible` rows) — nothing is recalculated
 * here, no DB, no pricing/FX/pl/balance/lines imports. Mirrors the on-screen
 * summary tables (which have no total row).
 * Role gating (P0-3 contract): when canP is false the gated finance columns
 * (Cost / Op.income / Profit / Margin / AP) are ABSENT — not blank — and the
 * serializer never reads those fields; the non-canP GroupSummary objects don't
 * even carry them (pinned by grouping tests).
 */
export type GroupExportRow = {
  key: string;
  count: number;
  revenue: number;
  ar: number;
  // present only when built with canP === true:
  cost?: number;
  opIncome?: number;
  profit?: number;
  margin?: number; // percent number, same display convention as by-office
  ap?: number;
};

export function serializeReportGroupCsv(label: "Month" | "Partner", groups: GroupExportRow[], canP: boolean): string {
  const header = canP
    ? [label, "Reservations", "Revenue (USD)", ...HEAD_FINANCE_GROUP, "AR (USD)", "AP (USD)"]
    : [label, "Reservations", "Revenue (USD)", "AR (USD)"];
  const body = groups.map((g) =>
    canP
      ? line([g.key, g.count, money(g.revenue), money(g.cost ?? 0), money(g.opIncome ?? 0), money(g.profit ?? 0), g.margin ?? 0, money(g.ar), money(g.ap ?? 0)])
      : line([g.key, g.count, money(g.revenue), money(g.ar)]),
  );
  return CSV_BOM + [line([...header]), ...body].join(CRLF) + CRLF;
}
const HEAD_FINANCE_GROUP = ["Cost (USD)", "Op.income (USD)", "Profit (USD)", "Margin %"] as const;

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
