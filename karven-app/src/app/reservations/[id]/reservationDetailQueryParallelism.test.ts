// PERF (PR-B) — the reservation detail page batches every id/user-only read into ONE Promise.all
// instead of ~14 sequential round-trips, WITHOUT changing behavior, data visibility, or pricing.
// This is a large async, DB-backed server component, so we source-pin the query set + the invariants
// (mirrors reservationProfitVisibility.test.ts / partnersDirectoryRefresh.test.ts).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const page = readFileSync(resolve(HERE, "page.tsx"), "utf8");

// the batch = the first Promise.all after the notFound guard
const batchStart = page.indexOf("await Promise.all([", page.indexOf("if (!r) notFound();"));
const batch = page.slice(batchStart, page.indexOf("]);", batchStart));

describe("Reservation detail — parallelized query batch (PR-B, behavior-preserving)", () => {
  it("still reads every table it read before (no query dropped)", () => {
    for (const t of [
      "reservation", "brand", "office", "reservation_segment", "profile", "invoice",
      "reservation_cost", "payment", "traveler", "reservation_commission", "itinerary_day",
      "reservation_hold", "optional_tour", "guide_cash", "blackout", "reservation_note",
      "supplier", "audit_log", "reservation_supplier_category", "reservation_supplier_assignment",
      "restaurant", "restaurant_menu", "guide", "transport_company",
    ]) {
      expect(page.includes(`from("${t}")`)).toBe(true);
    }
  });

  it("batches the independent id/user-only reads into ONE Promise.all", () => {
    expect(batchStart).toBeGreaterThan(-1);
    for (const t of [
      "brand", "office", "reservation_segment", "profile", "invoice", "reservation_cost",
      "traveler", "reservation_commission", "itinerary_day", "reservation_hold",
      "optional_tour", "guide_cash", "blackout", "reservation_note",
    ]) {
      expect(batch.includes(`from("${t}")`)).toBe(true);
    }
  });

  it("keeps the 404 guard BEFORE the batch (a missing reservation short-circuits)", () => {
    const nf = page.indexOf("if (!r) notFound();");
    expect(nf).toBeGreaterThan(-1);
    expect(nf).toBeLessThan(batchStart);
    expect(page.includes('.from("reservation").select(')).toBe(true);
  });

  it("dependent reads still run AFTER the batch (supplier names from costs + payments)", () => {
    const supIdx = page.indexOf("const supIds =");
    expect(supIdx).toBeGreaterThan(batchStart);
    expect(page).toContain('.in("id", supIds)');
  });

  it("preserves data-visibility + pricing invariants (unchanged by this PR)", () => {
    expect(page).toContain("const showProfit = canSeeProfit(");
    expect(page).toContain("revenueUSD={showProfit ? revenueUSD : 0}");
    expect(page).toContain("commissions={showProfit ? (commissions ?? []) : []}");
    expect(page).toContain('const canSeeAudit = ["admin", "master", "finance"].includes(role);');
  });
});
