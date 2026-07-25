// RP-UX-1 (no-migration UI/copy task, 2026-07-25). Source-pins the partner-facing Sales
// Itinerary price-row labels: EVERY row leads with the paying-pax group size; an optional
// operator label / vehicle (r.note, e.g. "Sprinter" / "Midi-bus") is only a SECONDARY
// qualifier — never a bare vehicle row without pax; a digit-led note (e.g. "10+1 FOC
// Sprinter") shows alone to avoid redundancy. Plus an anti-leak guard (no
// net/cost/margin/markup/supplier data in the partner document) and the reservations
// "Balance due (confirmed)" KPI label + tooltip. Server/client components use RSC/hooks,
// so we pin SOURCE regions (same approach as tierVehicleLabelClarity / paxTierAuthoringS3).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const sales = read("app", "quotations", "[id]", "sales-itinerary", "page.tsx");
const reservations = read("app", "reservations", "ReservationsClient.tsx");

describe("RP-UX-1 — Sales Itinerary price-row labels (M1)", () => {
  it("every price row leads with the paying-pax group size", () => {
    expect(sales).toContain("From {r.pax} paying pax");
    // pax<=0 rows fall back to the note or an explicit "On request" (never a blank / bare row)
    expect(sales).toContain("r.pax <= 0");
    expect(sales).toContain('note || "On request"');
  });

  it("operator label / vehicle is only a SECONDARY qualifier; old bare-note pattern is gone", () => {
    expect(sales).toContain("· {note}");
    // a digit-led operator note already carries the group size → shown alone (no redundant pax prefix)
    expect(sales).toContain("/^\\d/.test(note)");
    // the OLD note-first cell (bare "Sprinter"/"Midi-bus" with no pax) used a template literal:
    expect(sales).not.toContain('`From ${r.pax} paying pax`');
  });

  it("does NOT leak net / cost / margin / markup / supplier into the partner document", () => {
    // field-name tokens that would indicate an internal P&L leak (bare "margin" is avoided —
    // it appears only in the print CSS `@page{margin:14mm}`, not as data):
    for (const forbidden of ["netCost", "supplierCost", "markup", "profit", "marginPct"]) {
      expect(sales).not.toContain(forbidden);
    }
    // the partner price still comes ONLY from the frozen sell (priceOf → r.sell / r.sellLocal)
    expect(sales).toContain("money(priceOf(r), saleCcy)");
  });
});

describe("RP-UX-1 — Reservations Balance-due KPI label (f4)", () => {
  it("KPI is labelled confirmed-only with a precise tooltip", () => {
    expect(reservations).toContain('label="Balance due (confirmed)"');
    expect(reservations).toContain('title="Confirmed & in-operation reservations only"');
  });
  it("the KPI sum still filters CONFIRMED / IN-OPERATION only (calc unchanged)", () => {
    expect(reservations).toContain('["confirmed", "in_operation"].includes(r.status)');
    expect(reservations).toContain("balanceDue(asCockpit(r))");
  });
});

describe("RP-UX-2 — Sales Itinerary partner-facing wording", () => {
  it("uses 'Price per person' (the sell / package rate), NOT the internal 'Net per person'", () => {
    expect(sales).toContain("Price per person in ");
    // internally "net" = supplier cost; it must never appear on the partner-facing document
    expect(sales).not.toContain("Net per person");
    expect(sales).not.toContain("net per person");
  });
  it("the partner price is still rendered ONLY from the frozen sell + no internal finance terms", () => {
    expect(sales).toContain("money(priceOf(r), saleCcy)");
    for (const forbidden of ["netCost", "supplierCost", "markup", "profit", "marginPct"]) {
      expect(sales).not.toContain(forbidden);
    }
  });
});
