// REVTIER02 RESTATED, not rewritten from scratch. Every claim this file already owned is still
// here — RFC 4180 escaping, formula-injection defence, the P0-3 role gating, BOM/CRLF, the
// filename rules, the filtered-export gate and the scope pin. What changed is the CONTRACT the
// claims are made against: each export now distinguishes confirmed revenue from a legacy estimate
// from a revenue nobody can resolve, so the fixtures carry a basis and the exact-line assertions
// carry the new columns. The compatibility consequence is written out in exportCsv.ts's header and
// asserted at the bottom of this file.
import { describe, it, expect } from "vitest";
import {
  csvField, serializeReportCsv, serializeByOfficeCsv, serializeReportGroupCsv, reportCsvFilename, isFilteredExportActive, CSV_BOM,
  type ExportRow, type ExportTotals, type ByOfficeExportRow, type GroupExportRow,
} from "./exportCsv";
import * as exportCsvModule from "./exportCsv";

const rowFull: ExportRow = {
  code: "AUD-001", office: "AZ", partner: "WINGON", start: "2026-11-08", status: "Confirmed",
  revenue: 11600.4, revenueBasis: "Confirmed", ar: 3400.6, cost: 4002.34, opIncome: 120.5, profit: 7597.66, ap: 1500.2,
};
const rowOps: ExportRow = {
  code: "AUD-002", office: "GE", partner: "Plain Partner", start: "2026-11-12", status: "Option",
  revenue: 900, revenueBasis: "Estimate", ar: 0,
};
/** The row this whole slice exists for: a tier was agreed, it cannot be resolved, and the export
 *  must say so without inventing a number. */
const rowNone: ExportRow = {
  code: "AUD-003", office: "AZ", partner: "P3", start: "2026-11-20", status: "Confirmed",
  revenue: null, revenueBasis: "Unavailable", ar: 0, cost: 300, opIncome: 0, profit: null, ap: 0,
};
const totalsFull: ExportTotals = {
  confirmedRevenue: 11600.4, estimateRevenue: 900, unavailableCount: 1, ar: 3400.6,
  cost: 4302.34, opIncome: 120.5, confirmedProfit: 7597.66, estimateProfit: 500, ap: 1500.2,
};
const totalsOps: ExportTotals = { confirmedRevenue: 11600.4, estimateRevenue: 900, unavailableCount: 1, ar: 3400.6 };

const GATED_HEADERS = ["Cost (USD)", "Op.income (USD)", "Profit (USD)", "AP (USD)"];
// MONEYCURR-04 — ADDITIVE, and the pin proves it. Two columns are APPENDED after AP; every header
// this export already had is still present and still in the same position, so a consumer reading
// by name is unaffected and one reading by position keeps working for every column it knew.
const HEAD_CAN_P_BEFORE = "Code,Office,Partner,Start,Status,Revenue (USD),Revenue basis,Cost (USD),Op.income (USD),Profit (USD),AR (USD),AP (USD)";
const HEAD_UNTRANSLATED = "Untranslated rows,Untranslated amounts";
const HEAD_CAN_P = `${HEAD_CAN_P_BEFORE},${HEAD_UNTRANSLATED}`;
const HEAD_OPS = "Code,Office,Partner,Start,Status,Revenue (USD),Revenue basis,AR (USD)";

describe("csvField escaping", () => {
  it("escapes commas, quotes and newlines per RFC 4180", () => {
    expect(csvField('A "B", C')).toBe('"A ""B"", C"');
    expect(csvField("Line1\nLine2")).toBe('"Line1\nLine2"');
    expect(csvField("Line1\r\nLine2")).toBe('"Line1\r\nLine2"');
    expect(csvField("plain")).toBe("plain");
  });
  it("guards against formula injection (= + - @)", () => {
    expect(csvField("=SUM(A1:A9)")).toBe("'=SUM(A1:A9)");
    expect(csvField("+123")).toBe("'+123");
    expect(csvField("-cmd")).toBe("'-cmd");
    expect(csvField("@import")).toBe("'@import");
    // numbers are not text — never prefixed
    expect(csvField(-5)).toBe("-5");
  });
  it("quotes a field that needs both injection prefix and quoting", () => {
    expect(csvField('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
  });
});

describe("serializeReportCsv — canP=true", () => {
  const csv = serializeReportCsv([rowFull, rowOps, rowNone], totalsFull, true);
  const lines = csv.replace(CSV_BOM, "").split("\r\n");

  it("includes all finance columns in screen order, with the basis beside the figure", () => {
    expect(lines[0]).toBe(HEAD_CAN_P);
    // The additive claim, stated as its own assertion rather than left to be inferred.
    expect(lines[0].startsWith(HEAD_CAN_P_BEFORE + ",")).toBe(true);
    expect(lines[0].endsWith(HEAD_UNTRANSLATED)).toBe(true);
  });
  it("serializes rows with screen rounding (Math.round money)", () => {
    expect(lines[1]).toBe("AUD-001,AZ,WINGON,2026-11-08,Confirmed,11600,Confirmed,4002,121,7598,3401,1500,,");
  });
  it("fills missing finance fields as 0 — except profit, where blank is a state and 0 is a claim", () => {
    expect(lines[2]).toBe("AUD-002,GE,Plain Partner,2026-11-12,Option,900,Estimate,0,0,,0,0,,");
  });
  it("an unresolvable tier exports NO revenue and NO profit — never a zero", () => {
    expect(lines[3]).toBe("AUD-003,AZ,P3,2026-11-20,Confirmed,,Unavailable,300,0,,0,0,,");
  });
  it("three labelled totals plus a count — the combined one says it includes estimates", () => {
    expect(lines[4]).toBe("Total (confirmed),,,,,11600,Confirmed,,,7598,,,,");
    expect(lines[5]).toBe("Total (estimated),,,,,900,Estimate,,,500,,,,");
    expect(lines[6]).toBe("Total (incl. estimates),,,,,12500,Includes estimates,4302,121,8098,3401,1500,,");
    expect(lines[7]).toBe("Unavailable (1 reservation),,,,,,Unavailable,,,,,,,");
  });
  it("totals are the passed-in ones — only the two components are added, and only for the combined row", () => {
    // 11600.4 + 900 rounds to 12500, and 7597.66 + 500 to 8098: the serializer adds the supplied
    // components and computes nothing else.
    expect(lines[6]).toContain(",12500,");
    expect(lines[6]).toContain(",8098,");
  });
});

describe("serializeReportCsv — canP=false (security gating)", () => {
  const csv = serializeReportCsv([rowOps, rowNone], totalsOps, false);
  const lines = csv.replace(CSV_BOM, "").split("\r\n");

  it("header contains only operational columns — plus the basis, which is not finance", () => {
    expect(lines[0]).toBe(HEAD_OPS);
  });
  it("no gated column name appears anywhere in the file", () => {
    for (const h of GATED_HEADERS) expect(csv).not.toContain(h);
  });
  it("rows and totals have exactly 8 columns — gated columns absent, not blank", () => {
    for (const l of lines.filter(Boolean)) expect(l.split(",").length).toBe(8);
    expect(lines[1]).toBe("AUD-002,GE,Plain Partner,2026-11-12,Option,900,Estimate,0");
    expect(lines[2]).toBe("AUD-003,AZ,P3,2026-11-20,Confirmed,,Unavailable,0");
    expect(lines[3]).toBe("Total (confirmed),,,,,11600,Confirmed,");
    expect(lines[4]).toBe("Total (estimated),,,,,900,Estimate,");
    expect(lines[5]).toBe("Total (incl. estimates),,,,,12500,Includes estimates,3401");
    expect(lines[6]).toBe("Unavailable (1 reservation),,,,,,Unavailable,");
  });
  it("gated values on a full row are never read when canP=false", () => {
    const leaky = serializeReportCsv([rowFull], totalsOps, false);
    expect(leaky).not.toContain("7598"); // profit
    expect(leaky).not.toContain("4002"); // cost
  });
});

describe("CSV file format", () => {
  const csv = serializeReportCsv([rowOps], totalsOps, false);
  it("starts with a UTF-8 BOM", () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });
  it("uses CRLF line endings and ends with CRLF", () => {
    expect(csv).toContain("\r\n");
    expect(csv.split("\r\n").length).toBe(7); // header + 1 row + 4 total lines + trailing empty
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(/[^\r]\n/.test(csv)).toBe(false); // no bare LF
  });
  it("empty rows still produce header + the totals block (UI disables the button anyway)", () => {
    const empty = serializeReportCsv([], { confirmedRevenue: 0, estimateRevenue: 0, unavailableCount: 0, ar: 0 }, false);
    const ls = empty.replace(CSV_BOM, "").split("\r\n").filter(Boolean);
    expect(ls).toEqual([
      HEAD_OPS,
      "Total (confirmed),,,,,0,Confirmed,",
      "Total (estimated),,,,,0,Estimate,",
      "Total (incl. estimates),,,,,0,Includes estimates,0",
      "Unavailable (0 reservations),,,,,,Unavailable,",
    ]);
  });
});

describe("serializeByOfficeCsv (canP-only payload)", () => {
  const rows: ByOfficeExportRow[] = [
    { office: "AZ", count: 3, confirmedRevenue: 12500.4, estimateRevenue: 900, unavailableCount: 1, cost: 4002.34, confirmedProfit: 7718.16, estimateProfit: 200 },
    { office: "GE", count: 1, confirmedRevenue: 900, estimateRevenue: 0, unavailableCount: 0, cost: 700, confirmedProfit: 200, estimateProfit: 0 },
  ];
  const csv = serializeByOfficeCsv(rows);
  it("mirrors the on-screen by-office table, split by state (no total row)", () => {
    const lines = csv.replace(CSV_BOM, "").split("\r\n").filter(Boolean);
    expect(lines).toEqual([
      "Office,Reservations,Confirmed revenue (USD),Estimated revenue (USD),Revenue incl. estimates (USD),Unavailable rows,Cost (USD),Confirmed profit (USD),Profit incl. estimates (USD),Untranslated rows,Untranslated amounts",
      "AZ,3,12500,900,13400,1,4002,7718,7918,,",
      "GE,1,900,0,900,0,700,200,200,,",
    ]);
  });
  it("has BOM + CRLF like the main export", () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.endsWith("\r\n")).toBe(true);
  });
});

// ---- D1.3.3 — by-month / by-partner group-summary CSV -----------------------
describe("D1.3.3 serializeReportGroupCsv", () => {
  const gFull: GroupExportRow = {
    key: "2026-11", count: 2, confirmedRevenue: 11600.4, estimateRevenue: 900, unavailableCount: 1,
    ar: 6600, cost: 4352.8, opIncome: 351, confirmedProfit: 7598.2, estimateProfit: 400, ap: 3764.6,
  };
  const gPlain: GroupExportRow = { key: "2026-07", count: 3, confirmedRevenue: 63760.5, estimateRevenue: 0, unavailableCount: 0, ar: 0 };

  it("by-month canP header is exact and rows echo supplied group values (screen rounding, no recalculation)", () => {
    const csv = serializeReportGroupCsv("Month", [gFull], true);
    const lines = csv.replace(CSV_BOM, "").split("\r\n").filter(Boolean);
    expect(lines[0]).toBe("Month,Reservations,Confirmed revenue (USD),Estimated revenue (USD),Revenue incl. estimates (USD),Unavailable rows,Cost (USD),Op.income (USD),Confirmed profit (USD),Profit incl. estimates (USD),AR (USD),AP (USD),Untranslated rows,Untranslated amounts");
    expect(lines[1]).toBe("2026-11,2,11600,900,12500,1,4353,351,7598,7998,6600,3765,,");
    expect(lines).toHaveLength(2); // no total row — mirrors the on-screen summary table
  });

  it("by-partner canP header is exact", () => {
    const csv = serializeReportGroupCsv("Partner", [{ ...gFull, key: "WINGON" }], true);
    expect(csv.replace(CSV_BOM, "").split("\r\n")[0]).toBe("Partner,Reservations,Confirmed revenue (USD),Estimated revenue (USD),Revenue incl. estimates (USD),Unavailable rows,Cost (USD),Op.income (USD),Confirmed profit (USD),Profit incl. estimates (USD),AR (USD),AP (USD),Untranslated rows,Untranslated amounts");
    expect(csv).toContain("WINGON,2,11600,900,12500,1,");
  });

  it("non-canP headers are exact and gated columns are ABSENT (not blank) for both variants", () => {
    for (const [label, key] of [["Month", "2026-07"], ["Partner", "—"]] as const) {
      const csv = serializeReportGroupCsv(label, [{ ...gPlain, key }], false);
      const lines = csv.replace(CSV_BOM, "").split("\r\n").filter(Boolean);
      expect(lines[0]).toBe(`${label},Reservations,Confirmed revenue (USD),Estimated revenue (USD),Revenue incl. estimates (USD),Unavailable rows,AR (USD)`);
      for (const l of lines) expect(l.split(",").length).toBe(7);
      for (const h of GATED_HEADERS) expect(csv).not.toContain(h);
    }
  });

  it("gated values on a canP-shaped group are never read when canP=false (no leak channel)", () => {
    const csv = serializeReportGroupCsv("Month", [gFull], false);
    expect(csv).not.toContain("4353"); // cost
    expect(csv).not.toContain("7598"); // profit
    expect(csv).not.toContain("3765"); // ap
  });

  it("preserves BOM / CRLF / RFC4180 / formula-injection defence", () => {
    const csv = serializeReportGroupCsv("Partner", [{ ...gPlain, key: '=EVIL("x"), Ltd' }], false);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(/[^\r]\n/.test(csv)).toBe(false);
    expect(csv).toContain('"\'=EVIL(""x""), Ltd"'); // injection prefix + quoting via csvField
  });

  it("filenames: by-month / by-partner ± office ± `_filtered`; existing stems unchanged", () => {
    expect(reportCsvFilename("2026-01-01", "2026-12-31", undefined, "by-month")).toBe("karven-report-by-month_2026-01-01_2026-12-31.csv");
    expect(reportCsvFilename("2026-01-01", "2026-12-31", undefined, "by-month", true)).toBe("karven-report-by-month_2026-01-01_2026-12-31_filtered.csv");
    expect(reportCsvFilename("2026-01-01", "2026-12-31", undefined, "by-partner")).toBe("karven-report-by-partner_2026-01-01_2026-12-31.csv");
    expect(reportCsvFilename("2026-01-01", "2026-12-31", "AZ", "by-partner", true)).toBe("karven-report-by-partner_2026-01-01_2026-12-31_AZ_filtered.csv");
    // pre-D1.3.3 shapes stay byte-identical
    expect(reportCsvFilename("2026-01-01", "2026-12-31", "AZ", "by-office")).toBe("karven-report-by-office_2026-01-01_2026-12-31_AZ.csv");
    expect(reportCsvFilename("2026-01-01", "2026-12-31", "AZ")).toBe("karven-report_2026-01-01_2026-12-31_AZ.csv");
  });
});

describe("reportCsvFilename", () => {
  it("follows karven-report_{from}_{to}[_OFFICE].csv", () => {
    expect(reportCsvFilename("2026-01-01", "2026-12-31")).toBe("karven-report_2026-01-01_2026-12-31.csv");
    expect(reportCsvFilename("2026-01-01", "2026-12-31", "AZ")).toBe("karven-report_2026-01-01_2026-12-31_AZ.csv");
    expect(reportCsvFilename("2026-01-01", "2026-12-31", "AZ", "by-office")).toBe("karven-report-by-office_2026-01-01_2026-12-31_AZ.csv");
    expect(reportCsvFilename("2026-01-01", "2026-12-31", undefined, "by-office")).toBe("karven-report-by-office_2026-01-01_2026-12-31.csv");
  });
});

// ---- D1.3.2 — filtered main-CSV export (spec frozen in D1.3.1) --------------
describe("D1.3.2 filtered export", () => {
  it("filename: `_filtered` appended after the office code; all-rows names unchanged", () => {
    expect(reportCsvFilename("2026-01-01", "2026-12-31", undefined, undefined, true)).toBe("karven-report_2026-01-01_2026-12-31_filtered.csv");
    expect(reportCsvFilename("2026-01-01", "2026-12-31", "AZ", undefined, true)).toBe("karven-report_2026-01-01_2026-12-31_AZ_filtered.csv");
    // filtered=false/omitted ⇒ byte-identical to the pre-D1.3.2 names
    expect(reportCsvFilename("2026-01-01", "2026-12-31", "AZ", undefined, false)).toBe("karven-report_2026-01-01_2026-12-31_AZ.csv");
    expect(reportCsvFilename("2026-01-01", "2026-12-31", "AZ")).toBe("karven-report_2026-01-01_2026-12-31_AZ.csv");
  });

  it("isFilteredExportActive: filters activate it; AP only for canP; sorting is not an input", () => {
    const base = { statusCount: 0, partner: "", arOnly: false, apOnly: false, canP: true };
    expect(isFilteredExportActive(base)).toBe(false); // no filters ⇒ no filtered export (sorting alone can't change this)
    expect(isFilteredExportActive({ ...base, statusCount: 1 })).toBe(true);
    expect(isFilteredExportActive({ ...base, partner: "WINGON" })).toBe(true);
    expect(isFilteredExportActive({ ...base, arOnly: true, canP: false })).toBe(true);
    expect(isFilteredExportActive({ ...base, apOnly: true, canP: true })).toBe(true);
    expect(isFilteredExportActive({ ...base, apOnly: true, canP: false })).toBe(false); // AP ignored for non-canP ⇒ never activates
  });

  it("filtered payload reuses serializeReportCsv: echoes the supplied subset + filtered totals, no recalculation", () => {
    // Subset (1 of 3 rows) with deliberately independent totals — the serializer must echo them.
    const filteredTotals: ExportTotals = {
      confirmedRevenue: 11600.4, estimateRevenue: 0, unavailableCount: 0, ar: 3400.6,
      cost: 4002.34, opIncome: 120.5, confirmedProfit: 7597.66, estimateProfit: 0, ap: 1500.2,
    };
    const csv = serializeReportCsv([rowFull], filteredTotals, true);
    const lines = csv.replace(CSV_BOM, "").split("\r\n").filter(Boolean);
    expect(lines).toHaveLength(6); // header + 1 visible row + 3 total lines + the count line
    expect(lines[1].startsWith("AUD-001,")).toBe(true);
    expect(csv).not.toContain("AUD-002"); // non-visible rows are absent
    expect(lines[2]).toBe("Total (confirmed),,,,,11600,Confirmed,,,7598,,,,");
    expect(lines[4]).toBe("Total (incl. estimates),,,,,11600,Includes estimates,4002,121,7598,3401,1500,,");
    expect(csv.charCodeAt(0)).toBe(0xfeff); // BOM + CRLF preserved for the filtered variant
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("non-canP filtered payload strips gated columns exactly like the all-rows CSV", () => {
    const csv = serializeReportCsv([rowFull], { confirmedRevenue: 11600.4, estimateRevenue: 0, unavailableCount: 0, ar: 3400.6 }, false);
    const lines = csv.replace(CSV_BOM, "").split("\r\n").filter(Boolean);
    expect(lines[0]).toBe(HEAD_OPS);
    for (const h of GATED_HEADERS) expect(csv).not.toContain(h);
    for (const l of lines) expect(l.split(",").length).toBe(8);
    expect(csv).not.toContain("7598"); // profit of the full row is never read
  });

  it("scope pin (updated in D1.3.3): group serializer delivered; no separate AR/AP/xlsx exports exist", () => {
    expect(typeof (exportCsvModule as Record<string, unknown>)["serializeReportGroupCsv"]).toBe("function");
    for (const forbidden of ["serializeArCsv", "serializeApCsv", "serializeArOnlyCsv", "serializeApOnlyCsv", "serializeXlsx", "exportXlsx"]) {
      expect((exportCsvModule as Record<string, unknown>)[forbidden]).toBeUndefined();
    }
  });
});
