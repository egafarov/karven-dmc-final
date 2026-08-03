// Direct Reservations PR-3 — documents & invoice contract (static source pins).
// Style follows directReservationBackend/Ui tests. What must stay true:
//   * the direct invoice draft comes ONLY from ACTIVE service SELL lines — the query feeding
//     it selects no cost/net/supplier column, so AP values cannot reach an invoice;
//   * the quote invoice path (snapshot builder) stays byte-identical;
//   * client-facing documents fetch service lines ONLY behind the direct guard and select
//     ONLY name/category/service_date/status — never sale amounts, never cost, never supplier;
//   * no reservation document touches reservation_cost / profit / margin;
//   * the Sales Itinerary stays quotation-only (its ONLY reservation-side surface is the
//     Source-quote header link, gated on quotationId — null for direct → "—");
//   * quote-based document rendering is unchanged (existing sections/empty-states pinned).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
// Scrub NON-DATA text before leak-matching: code comments AND the inline print-CSS template
// (its `@page{margin:14mm}` would otherwise trip the margin check — CSS, not money data).
const stripComments = (src: string) => src
  .replace(/<style>\{`[\s\S]*?`\}<\/style>/g, "")
  .replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

const invoiceActions = read("../invoices/actions.ts");
const linesLib = read("../../lib/invoice/lines.ts");
const docServicesLib = read("../../lib/reservation/docServices.ts");
const voucher = read("./[id]/voucher/page.tsx");
const rooming = read("./[id]/rooming-list/page.tsx");
const finalItin = read("./[id]/final-itinerary/page.tsx");
const guideSheet = read("./[id]/guide-sheet/page.tsx");
const header = read("./[id]/ReservationHeader.tsx");
const cockpit = read("./ReservationsClient.tsx");
const detailPage = read("./[id]/page.tsx");

const DOC_SELECT = '.select("name, category, service_date, status")';
const SELL_SELECT = '.select("name, service_date, status, sell_basis, sell_qty, sell_unit_price")';

describe("direct invoice — ACTIVE sell lines only, quote path untouched", () => {
  it("reservation select carries quotation_id (the direct guard's input)", () => {
    expect(invoiceActions).toContain('"id, tenant_id, office_id, partner_id, partner_name, title, snapshot, quotation_id, status"');
  });
  it("sell-line query is gated by direct, ACTIVE-only, chronological, and selects the SALE side only", () => {
    expect(invoiceActions).toMatch(/const \{ data: sellLines, error: esl \} = direct\s*\n?\s*\? await supabase\.from\("reservation_service_line"\)/);
    expect(invoiceActions).toContain(SELL_SELECT);
    expect(invoiceActions).toContain('.eq("status", "active")');
    expect(invoiceActions).toContain('.order("service_date", { nullsFirst: false })');
    expect(invoiceActions).not.toMatch(/cost_basis|cost_qty|cost_unit_price|cost_currency|cost_line_id|supplier_id/);
  });
  it("a failed sell-line read throws — it can never mint a silent 0.00 invoice", () => {
    // The rule this test guards is "it throws", not "it throws Postgres text". The error-sanitation
    // slice kept the throw and changed only what the operator reads: preCheckFailure sanitises the
    // driver message, and this read precedes the INSERT, so it stays the confident branch. Pinning
    // the raw spelling would have made the sanitiser look like a regression to the next reader.
    expect(invoiceActions).toContain("if (esl) throw preCheckFailure(esl);");
    expect(invoiceActions, "silently continuing here is what mints the 0.00 invoice")
      .not.toMatch(/if \(esl\)\s*(?:return|\{\s*\})/);
  });
  it("builders: direct → buildDirectInvoiceLines, quote → buildDefaultInvoiceLines (unchanged)", () => {
    expect(invoiceActions).toContain("? buildDirectInvoiceLines((sellLines ?? []) as DirectSellLine[]");
    expect(invoiceActions).toContain(': buildDefaultInvoiceLines(r.snapshot, r.title ?? "Tour package")');
  });
  it("builder itself excludes cancelled lines AND zero-sell (pure-cost) lines", () => {
    expect(linesLib).toContain('l.status === "active"');
    expect(linesLib).toContain("lineAmount(l) > 0");
  });
  it("idempotent live-invoice return + AMF issue guard still run BEFORE any line building", () => {
    const iLive = invoiceActions.indexOf("if (live) return live.id as string;");
    const iGuard = invoiceActions.indexOf('assertMoneyPrivileged(role, "issue invoices");');
    const iDirect = invoiceActions.indexOf("const direct = isDirectReservation(r);");
    expect(iLive).toBeGreaterThan(-1);
    expect(iGuard).toBeGreaterThan(iLive);
    expect(iDirect).toBeGreaterThan(iGuard);
  });
});

describe("documents — client-safe projection only, fetched behind the direct guard", () => {
  const docs: [string, string][] = [["voucher", voucher], ["final-itinerary", finalItin], ["guide-sheet", guideSheet]];
  it.each(docs)("%s: service-line query selects name/category/service_date/status ONLY", (_n, src) => {
    expect(src).toContain(DOC_SELECT);
    expect(src).toMatch(/const \{ data: svcRows \} = direct\s*\n?\s*\? await supabase\.from\("reservation_service_line"\)/);
  });
  it.each(docs)("%s: no sale/cost/AP tokens anywhere; exactly ONE service-line query", (_n, src) => {
    expect(src).not.toMatch(/reservation_cost|sell_|cost_|supplier_id/);
    expect(stripComments(src)).not.toMatch(/profit|margin/i);
    expect(src.split("reservation_service_line")).toHaveLength(2);
  });
  it("voucher never mentions the partner (ALPHA-001, supplier-facing doc) and pins its select", () => {
    expect(stripComments(voucher)).not.toMatch(/partner/i);
    expect(voucher).toContain('.select("code,title,market,start_date,end_date,status,snapshot,actual_pax,actual_foc,expected_pax,expected_foc,selected_tier_label,quotation_id")');
  });
  it("direct printables carry honest empty states, never quote-programme wording", () => {
    expect(voucher).toContain("No services entered yet.");
    expect(voucher).toContain("{!direct && (");
    expect(guideSheet).toContain("No services entered yet.");
    expect(guideSheet).toContain("{!direct && (");
    expect(finalItin).toContain("Programme as per the booked services below.");
    expect(finalItin).toContain("No services entered yet.");
  });
  it("rooming list needs no service data at all and stays money-free", () => {
    expect(rooming).not.toContain("reservation_service_line");
    expect(rooming).not.toMatch(/reservation_cost|sell_|cost_/);
    expect(stripComments(rooming)).not.toMatch(/profit|margin/i);
  });
  it("projection layer exposes only name/date/category (docServices.ts)", () => {
    expect(docServicesLib).toContain("DocServiceItem");
    expect(stripComments(docServicesLib)).not.toMatch(/sell_|cost_|supplier/i);
  });
  it("quote sections & empty-states survive byte-identically", () => {
    expect(voucher).toContain("No accommodation.");
    expect(voucher).toContain("As per programme.");
    expect(finalItin).toContain("No day plan entered yet. Build it on the reservation page.");
    expect(guideSheet).toContain("As per programme.");
    expect(rooming).toContain("No travelers entered.");
  });
});

describe("Sales Itinerary stays quotation-only", () => {
  it("its only reservation-side surface is the Source-quote link, gated on quotationId", () => {
    expect(header).toMatch(/\{h\.quotationId[\s\S]{0,260}sales-itinerary[\s\S]{0,260}: <span/);
  });
  it("no other reservation surface links a sales itinerary", () => {
    for (const src of [cockpit, detailPage, voucher, rooming, finalItin, guideSheet]) {
      expect(src).not.toContain("sales-itinerary");
    }
  });
  it("the route itself lives under /quotations (quotation-only by construction)", () => {
    expect(() => read("../quotations/[id]/sales-itinerary/page.tsx")).not.toThrow();
  });
});
