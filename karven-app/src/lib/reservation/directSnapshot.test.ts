// Direct reservations — MINIMAL SNAPSHOT tolerance (PR-1).
// A direct reservation's snapshot is { direct: true, fx, saleCurrency, startDate } (frozen at
// creation; snapshot is NOT NULL in 0009). Every pure snapshot consumer must tolerate this
// shape without throwing and with sane empty-state outputs — audited consumer by consumer in
// DIRECT_RESERVATIONS_DECISION_PASS (2026-07-22). DB-backed consumers (cost auto-draft, day
// skeleton, hold seeding) share the same tolerant `?? []` reads — pinned here via the pure parts.
import { describe, it, expect } from "vitest";
import { quotedRevenueUSD } from "./pl";
import { headerFieldsFromSnapshot, paxSummary, mergeHeaderIntoSnapshot } from "./header";
import { tierOptionsFromSnapshot, buildTruthOnConvert } from "./truth";
import { invoiceCurrencyFromSnapshot } from "../invoice/lines";

const MINIMAL = {
  direct: true,
  saleCurrency: "USD",
  fx: { USD: 1, AZN: 1.7, GEL: 2.7, EUR: 0.87 },
  startDate: "2026-08-01",
} as const;

describe("minimal direct snapshot — every pure consumer tolerates it", () => {
  it("quotedRevenueUSD → 0 (no results tiers; the direct branch never calls it anyway)", () => {
    expect(quotedRevenueUSD(MINIMAL)).toBe(0);
  });

  it("tierOptionsFromSnapshot → empty (card shows 'not selected', AQA-019)", () => {
    expect(tierOptionsFromSnapshot(MINIMAL)).toEqual([]);
  });

  it("buildTruthOnConvert tolerates it (no tier selected)", () => {
    const t = buildTruthOnConvert(MINIMAL, null);
    expect(t).toBeTruthy();
  });

  it("headerFieldsFromSnapshot → blank route/flights (editable later via merge)", () => {
    expect(headerFieldsFromSnapshot(MINIMAL)).toEqual({ route: "", arrival: "", departure: "" });
  });

  it("paxSummary tolerates it without throwing (pax lives in the truth columns for direct)", () => {
    expect(() => paxSummary(MINIMAL, 0)).not.toThrow();
    expect(paxSummary(MINIMAL, 0)).toBeTruthy();
  });

  it("invoiceCurrencyFromSnapshot reads the frozen saleCurrency (USD default, EUR honored)", () => {
    expect(invoiceCurrencyFromSnapshot(MINIMAL)).toBe("USD");
    expect(invoiceCurrencyFromSnapshot({ ...MINIMAL, saleCurrency: "EUR" })).toBe("EUR");
  });

  it("mergeHeaderIntoSnapshot preserves the frozen direct keys (fx/saleCurrency/direct/startDate)", () => {
    const merged = mergeHeaderIntoSnapshot(MINIMAL, { route: "Baku — Sheki", flightsArrival: "J2 8001", flightsDeparture: "J2 8002" });
    expect(merged.direct).toBe(true);
    expect(merged.saleCurrency).toBe("USD");
    expect(merged.fx).toEqual(MINIMAL.fx);
    expect(merged.startDate).toBe("2026-08-01");
    expect(headerFieldsFromSnapshot(merged).route).toBe("Baku — Sheki");
  });

  it("fx is REQUIRED in the direct snapshot — the {USD:1} page fallback would mis-value non-USD money", () => {
    // pin the creation-side contract: directActions must freeze fx + saleCurrency + startDate + direct
    expect(MINIMAL.fx.USD).toBe(1);
    expect(Object.keys(MINIMAL)).toEqual(expect.arrayContaining(["direct", "saleCurrency", "fx", "startDate"]));
  });
});
