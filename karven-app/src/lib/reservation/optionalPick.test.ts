// D1-A — the catalogue-to-reservation pick. Every test here is about the same question: when the
// catalogue holds something the reservation row cannot express, does the code SAY SO, or does it
// quietly produce a number that makes the margin look decided?
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  pickCatalogOptional, pickLandmark,
  type CatalogOptional, type CatalogOptionalCost, type CatalogLandmark,
} from "./optionalPick";
import { optionalEcon } from "./optionals";

const OPT: CatalogOptional = {
  id: "opt-1", name: "Mtkvari River Boat Cruise", city: "Tbilisi", country: "GE",
  type: "excursion", description: "Evening cruise through the Old Town.",
  price_pp: 34, currency: "USD", min_pax: 10,
  guide_kind: "pct", guide_val: 5, tl_kind: "pct", tl_val: 10,
  op_kind: "pct", op_val: 0, validity_note: null,
};

const LM: CatalogLandmark = {
  id: "lm-1", name: "Palace of the Shirvanshahs", city: "Baku", type: "Historical",
  paid: true, fee: 24, currency: "AZN", duration_min: 60, closed_days: [],
  museum_guide_required: false, museum_guide_cost: 0, museum_guide_currency: null,
  description: "The 15th-century royal seat in the Old City.",
};

describe("D1-A pick — a catalogue optional", () => {
  it("carries the fields the reservation row can hold, exactly", () => {
    const { draft, notCarried } = pickCatalogOptional(OPT, []);
    expect(draft.name).toBe("Mtkvari River Boat Cruise");
    expect(draft.price_pp).toBe(34);
    expect(draft.currency).toBe("USD");
    expect(draft.min_pax).toBe(10);
    expect(draft.guide_pct).toBe(5);
    expect(draft.tl_pct).toBe(10);
    expect(draft.cost_pp).toBe(0);
    expect(notCarried).toEqual([]);
  });

  it("NEVER prefills uptake — pax stays 0 so the P&L cannot claim an unsold optional", () => {
    // min_pax 10 is a threshold, not a booking. Seeding pax from it would make optionalEcon
    // report a sell of 340 for an optional nobody has taken.
    const { draft } = pickCatalogOptional({ ...OPT, min_pax: 10 }, []);
    expect(draft.pax).toBe(0);
    const e = optionalEcon({ ...draft, pax: draft.pax });
    expect(e.runs).toBe(false);
    expect(e.sell).toBe(0);
    expect(e.profit).toBe(0);
  });

  it("sums only the per-person cost lines that share the optional's currency", () => {
    const costs: CatalogOptionalCost[] = [
      { optional_id: "opt-1", label: "Ticket", basis: "pp", amount: 12, currency: "USD" },
      { optional_id: "opt-1", label: "Snack", basis: "pp", amount: 3.5, currency: "USD" },
      { optional_id: "other", label: "Not mine", basis: "pp", amount: 99, currency: "USD" },
    ];
    const { draft, notCarried } = pickCatalogOptional(OPT, costs);
    expect(draft.cost_pp).toBe(15.5);
    expect(notCarried).toEqual([]);
  });

  it("REFUSES to divide a group cost by a pax count nobody entered", () => {
    const costs: CatalogOptionalCost[] = [
      { optional_id: "opt-1", label: "Boat charter", basis: "group", amount: 260, currency: "USD" },
    ];
    const { draft, notCarried } = pickCatalogOptional(OPT, costs);
    expect(draft.cost_pp).toBe(0);
    expect(notCarried).toHaveLength(1);
    expect(notCarried[0]).toContain("Boat charter");
    expect(notCarried[0]).toContain("whole group");
    expect(notCarried[0]).toContain("USD 260.00");
  });

  it("REFUSES to convert a cost line in another currency, and says which", () => {
    const costs: CatalogOptionalCost[] = [
      { optional_id: "opt-1", label: "Tasting set", basis: "pp", amount: 12, currency: "AZN" },
    ];
    const { draft, notCarried } = pickCatalogOptional(OPT, costs);
    expect(draft.cost_pp).toBe(0);
    expect(notCarried[0]).toContain("AZN");
    expect(notCarried[0]).toContain("USD");
  });

  it("converts a FIXED per-person commission to a percentage only when there is a price", () => {
    const withPrice = pickCatalogOptional({ ...OPT, guide_kind: "fixed", guide_val: 3.4 }, []);
    expect(withPrice.draft.guide_pct).toBe(10);   // 3.40 of a 34.00 price
    expect(withPrice.notCarried).toEqual([]);

    const noPrice = pickCatalogOptional({ ...OPT, price_pp: 0, guide_kind: "fixed", guide_val: 3.4 }, []);
    expect(noPrice.draft.guide_pct).toBe(0);
    expect(noPrice.notCarried.some((s) => s.includes("Guide commission is a fixed amount"))).toBe(true);
  });

  it("never drops the operator commission in silence", () => {
    const { draft, notCarried } = pickCatalogOptional({ ...OPT, op_kind: "pct", op_val: 10 }, []);
    // it has no column, so it must not appear as if it were carried
    expect(draft).not.toHaveProperty("op_pct");
    expect(notCarried.some((s) => s.includes("operator commission"))).toBe(true);
    expect(notCarried.some((s) => s.includes("10%"))).toBe(true);
  });

  it("a zero commission is not a report — silence is correct when there is nothing to say", () => {
    const { notCarried } = pickCatalogOptional({ ...OPT, guide_val: 0, tl_val: 0, op_val: 0 }, []);
    expect(notCarried).toEqual([]);
  });

  it("puts the catalogue's own words in the note, and caps them where the server does", () => {
    const long = "x".repeat(2000);
    const { draft } = pickCatalogOptional({ ...OPT, description: long }, []);
    expect(draft.note.length).toBeLessThanOrEqual(1000);
    const normal = pickCatalogOptional(OPT, []);
    expect(normal.draft.note).toContain("Tbilisi");
    expect(normal.draft.note).toContain("excursion");
  });

  it("defaults a missing currency to USD rather than writing an empty one", () => {
    const { draft } = pickCatalogOptional({ ...OPT, currency: null }, []);
    expect(draft.currency).toBe("USD");
  });
});

describe("D1-A pick — a landmark entrance", () => {
  it("puts the fee in COST, leaves the SELLING price at zero, and says why", () => {
    const { draft, notCarried } = pickLandmark(LM);
    expect(draft.cost_pp).toBe(24);
    expect(draft.currency).toBe("AZN");
    expect(draft.price_pp).toBe(0);   // the fee is what we PAY; the sell is a decision
    expect(notCarried[0]).toContain("COST per person");
    expect(notCarried[0]).toContain("Set your own selling price");
  });

  it("a free landmark carries no cost and still asks for a price", () => {
    const { draft, notCarried } = pickLandmark({ ...LM, paid: false, fee: 0 });
    expect(draft.cost_pp).toBe(0);
    expect(draft.price_pp).toBe(0);
    expect(notCarried[0]).toContain("no entrance fee");
  });

  it("does NOT fold the museum guide into a per-person cost, because the basis is unknown", () => {
    const { draft, notCarried } = pickLandmark({
      ...LM, museum_guide_required: true, museum_guide_cost: 20, museum_guide_currency: "AZN",
    });
    expect(draft.cost_pp).toBe(24);   // the fee only
    expect(notCarried.some((s) => s.includes("museum guide"))).toBe(true);
    expect(notCarried.some((s) => s.includes("per person or per visit"))).toBe(true);
  });

  it("names the closed days in words an operator reads, not weekday numbers", () => {
    const { draft } = pickLandmark({ ...LM, closed_days: [1] });
    expect(draft.note).toContain("closed Monday");
    expect(draft.note).not.toContain("closed 1");
  });

  it("carries city, type and duration into the note", () => {
    const { draft } = pickLandmark(LM);
    expect(draft.note).toContain("Baku");
    expect(draft.note).toContain("Historical");
    expect(draft.note).toContain("60 min");
  });

  it("never prefills uptake here either", () => {
    expect(pickLandmark(LM).draft.pax).toBe(0);
  });
});

describe("D1-A pick — the shape the reservation actually stores", () => {
  it("both picks produce every field optional_tour needs, and nothing it does not", () => {
    const keys = ["name", "channel", "price_pp", "cost_pp", "currency", "min_pax", "pax", "guide_pct", "tl_pct", "note"];
    for (const r of [pickCatalogOptional(OPT, []), pickLandmark(LM)]) {
      expect(Object.keys(r.draft).sort()).toEqual([...keys].sort());
      expect(["on_site", "operator_sold"]).toContain(r.draft.channel);
      expect(r.draft.price_pp).toBeGreaterThanOrEqual(0);
      expect(r.draft.cost_pp).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(r.draft.min_pax)).toBe(true);
      expect(Number.isInteger(r.draft.pax)).toBe(true);
    }
  });

  it("is PURE — no database, no network, no React in the module source", () => {
    // the whole point of the module: a prefill must be provable without a server
    const src = readFileSync(join(process.cwd(), "src", "lib", "reservation", "optionalPick.ts"), "utf8");
    for (const forbidden of ["supabase", "createClient", "use server", "useState", "fetch(", "revalidatePath"]) {
      expect(src, `optionalPick.ts must not contain "${forbidden}"`).not.toContain(forbidden);
    }
  });
});
