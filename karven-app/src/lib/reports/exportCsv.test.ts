import { describe, it, expect } from "vitest";
import {
  csvField, serializeReportCsv, serializeByOfficeCsv, serializeReportGroupCsv, reportCsvFilename, isFilteredExportActive, CSV_BOM,
  type ExportRow, type ExportTotals, type ByOfficeExportRow, type GroupExportRow,
} from "./exportCsv";
import * as exportCsvModule from "./exportCsv";

const rowFull: ExportRow = {
  code: "AUD-001", office: "AZ", partner: "WINGON", start: "2026-11-08", status: "Confirmed",
  revenue: 11600.4, ar: 3400.6, cost: 4002.34, opIncome: 120.5, profit: 7597.66, margin: 65.5, ap: 1500.2,
};
const rowOps: ExportRow = {
  code: "AUD-002", office: "GE", partner: "Plain Partner", start: "2026-11-12", status: "Option",
  revenue: 900, ar: 0,
};
const totalsFull: ExportTotals = { revenue: 12500.4, cost: 4002.34, opIncome: 120.5, profit: 7718.16, margin: 61.7, ar: 3400.6, ap: 1500.2 };
const totalsOps: ExportTotals = { revenue: 12500.4, ar: 3400.6 };

const GATED_HEADERS = ["Cost (USD)", "Op.income (USD)", "Profit (USD)", "Margin %", "AP (USD)"];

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
  const csv = serializeReportCsv([rowFull, rowOps], totalsFull, true);
  const lines = csv.replace(CSV_BOM, "").split("\r\n");

  it("includes all finance columns in screen order", () => {
    expect(lines[0]).toBe("Code,Office,Partner,Start,Status,Revenue (USD),Cost (USD),Op.income (USD),Profit (USD),Margin %,AR (USD),AP (USD)");
  });
  it("serializes rows with screen rounding (Math.round money, margin as-is)", () => {
    expect(lines[1]).toBe("AUD-001,AZ,WINGON,2026-11-08,Confirmed,11600,4002,121,7598,65.5,3401,1500");
  });
  it("fills missing finance fields as 0 and keeps ISO dates", () => {
    expect(lines[2]).toBe("AUD-002,GE,Plain Partner,2026-11-12,Option,900,0,0,0,0,0,0");
  });
  it("Total row serializes the passed-in totals — not recomputed from rows", () => {
    // totalsFull.revenue (12500.4 → 12500) is deliberately ≠ sum of row revenues (12500.4+900):
    // the serializer must echo T, proving it computes nothing new.
    expect(lines[3]).toBe("Total,,,,,12500,4002,121,7718,61.7,3401,1500");
  });
});

describe("serializeReportCsv — canP=false (security gating)", () => {
  const csv = serializeReportCsv(
    [{ ...rowOps }, { code: "AUD-003", office: "AZ", partner: "P2", start: "2026-12-01", status: "Confirmed", revenue: 500, ar: 100 }],
    totalsOps, false,
  );
  const lines = csv.replace(CSV_BOM, "").split("\r\n");

  it("header contains only operational columns", () => {
    expect(lines[0]).toBe("Code,Office,Partner,Start,Status,Revenue (USD),AR (USD)");
  });
  it("no gated column name appears anywhere in the file", () => {
    for (const h of GATED_HEADERS) expect(csv).not.toContain(h);
  });
  it("rows and Total have exactly 7 columns — gated columns absent, not blank", () => {
    for (const l of lines.filter(Boolean)) expect(l.split(",").length).toBe(7);
    expect(lines[3]).toBe("Total,,,,,12500,3401");
  });
  it("gated values on a full row are never read when canP=false", () => {
    const leaky = serializeReportCsv([rowFull], totalsOps, false);
    expect(leaky).not.toContain("7598"); // profit
    expect(leaky).not.toContain("4002"); // cost
    expect(leaky).not.toContain("65.5"); // margin
  });
});

describe("CSV file format", () => {
  const csv = serializeReportCsv([rowOps], totalsOps, false);
  it("starts with a UTF-8 BOM", () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });
  it("uses CRLF line endings and ends with CRLF", () => {
    expect(csv).toContain("\r\n");
    expect(csv.split("\r\n").length).toBe(4); // header + 1 row + total + trailing empty
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(/[^\r]\n/.test(csv)).toBe(false); // no bare LF
  });
  it("empty rows still produce header + Total only (UI disables the button anyway)", () => {
    const empty = serializeReportCsv([], { revenue: 0, ar: 0 }, false);
    const ls = empty.replace(CSV_BOM, "").split("\r\n").filter(Boolean);
    expect(ls).toEqual(["Code,Office,Partner,Start,Status,Revenue (USD),AR (USD)", "Total,,,,,0,0"]);
  });
});

describe("serializeByOfficeCsv (canP-only payload)", () => {
  const rows: ByOfficeExportRow[] = [
    { office: "AZ", count: 2, revenue: 12500.4, cost: 4002.34, profit: 7718.16, margin: 61.7 },
    { office: "GE", count: 1, revenue: 900, cost: 700, profit: 200, margin: 22.2 },
  ];
  const csv = serializeByOfficeCsv(rows);
  it("mirrors the on-screen by-office table (no total row)", () => {
    const lines = csv.replace(CSV_BOM, "").split("\r\n").filter(Boolean);
    expect(lines).toEqual([
      "Office,Reservations,Revenue (USD),Cost (USD),Profit (USD),Margin %",
      "AZ,2,12500,4002,7718,61.7",
      "GE,1,900,700,200,22.2",
    ]);
  });
  it("has BOM + CRLF like the main export", () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.endsWith("\r\n")).toBe(true);
  });
});

// ---- D1.3.3 — by-month / by-partner group-summary CSV -----------------------
describe("D1.3.3 serializeReportGroupCsv", () => {
  const gFull: GroupExportRow = { key: "2026-11", count: 1, revenue: 11600.4, ar: 6600, cost: 4352.8, opIncome: 351, profit: 7598.2, margin: 65.5, ap: 3764.6 };
  const gPlain: GroupExportRow = { key: "2026-07", count: 3, revenue: 63760.5, ar: 0 };

  it("by-month canP header is exact and rows echo supplied group values (screen rounding, no recalculation)", () => {
    const csv = serializeReportGroupCsv("Month", [gFull], true);
    const lines = csv.replace(CSV_BOM, "").split("\r\n").filter(Boolean);
    expect(lines[0]).toBe("Month,Reservations,Revenue (USD),Cost (USD),Op.income (USD),Profit (USD),Margin %,AR (USD),AP (USD)");
    expect(lines[1]).toBe("2026-11,1,11600,4353,351,7598,65.5,6600,3765"); // echoed values, money=Math.round, margin as-is
    expect(lines).toHaveLength(2); // no total row — mirrors the on-screen summary table
  });

  it("by-partner canP header is exact", () => {
    const csv = serializeReportGroupCsv("Partner", [{ ...gFull, key: "WINGON" }], true);
    expect(csv.replace(CSV_BOM, "").split("\r\n")[0]).toBe("Partner,Reservations,Revenue (USD),Cost (USD),Op.income (USD),Profit (USD),Margin %,AR (USD),AP (USD)");
    expect(csv).toContain("WINGON,1,11600,");
  });

  it("non-canP headers are exact and gated columns are ABSENT (not blank) for both variants", () => {
    for (const [label, key] of [["Month", "2026-07"], ["Partner", "—"]] as const) {
      const csv = serializeReportGroupCsv(label, [{ ...gPlain, key }], false);
      const lines = csv.replace(CSV_BOM, "").split("\r\n").filter(Boolean);
      expect(lines[0]).toBe(`${label},Reservations,Revenue (USD),AR (USD)`);
      for (const l of lines) expect(l.split(",").length).toBe(4);
      for (const h of GATED_HEADERS) expect(csv).not.toContain(h);
    }
  });

  it("gated values on a canP-shaped group are never read when canP=false (no leak channel)", () => {
    const csv = serializeReportGroupCsv("Month", [gFull], false);
    expect(csv).not.toContain("4353"); // cost
    expect(csv).not.toContain("7598"); // profit
    expect(csv).not.toContain("65.5"); // margin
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
    // Subset (1 of 2 rows) with deliberately independent totals — the serializer must echo them.
    const filteredTotals: ExportTotals = { revenue: 11600.4, cost: 4002.34, opIncome: 120.5, profit: 7597.66, margin: 65.5, ar: 3400.6, ap: 1500.2 };
    const csv = serializeReportCsv([rowFull], filteredTotals, true);
    const lines = csv.replace(CSV_BOM, "").split("\r\n").filter(Boolean);
    expect(lines).toHaveLength(3); // header + 1 visible row + Total (filtered subset only)
    expect(lines[1].startsWith("AUD-001,")).toBe(true);
    expect(csv).not.toContain("AUD-002"); // non-visible rows are absent
    expect(lines[2]).toBe("Total,,,,,11600,4002,121,7598,65.5,3401,1500"); // echoed Tv, screen rounding
    expect(csv.charCodeAt(0)).toBe(0xfeff); // BOM + CRLF preserved for the filtered variant
    expect(csv.endsWith("\r\n")).toBe(true);
  });

  it("non-canP filtered payload strips gated columns exactly like the all-rows CSV", () => {
    const csv = serializeReportCsv([rowFull], { revenue: 11600.4, ar: 3400.6 }, false);
    const lines = csv.replace(CSV_BOM, "").split("\r\n").filter(Boolean);
    expect(lines[0]).toBe("Code,Office,Partner,Start,Status,Revenue (USD),AR (USD)");
    for (const h of GATED_HEADERS) expect(csv).not.toContain(h);
    for (const l of lines) expect(l.split(",").length).toBe(7);
    expect(csv).not.toContain("7598"); // profit of the full row is never read
  });

  it("scope pin (updated in D1.3.3): group serializer delivered; no separate AR/AP/xlsx exports exist", () => {
    expect(typeof (exportCsvModule as Record<string, unknown>)["serializeReportGroupCsv"]).toBe("function");
    for (const forbidden of ["serializeArCsv", "serializeApCsv", "serializeArOnlyCsv", "serializeApOnlyCsv", "serializeXlsx", "exportXlsx"]) {
      expect((exportCsvModule as Record<string, unknown>)[forbidden]).toBeUndefined();
    }
  });
});
