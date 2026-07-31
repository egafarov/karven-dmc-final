// D1-A — the catalogue-to-reservation pick. Every test here is about the same question: when the
// catalogue holds something the reservation row cannot express, does the code SAY SO, or does it
// quietly produce a number that makes the margin look decided?
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  pickCatalogOptional, pickLandmark, noteWithWarnings,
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
    const { draft, converted, notCarried } = pickLandmark(LM);
    expect(draft.cost_pp).toBe(24);
    expect(draft.currency).toBe("AZN");
    expect(draft.price_pp).toBe(0);   // the fee is what we PAY; the sell is a decision
    // The fee going into COST is a conversion that HAPPENED, and it stays true once a price is
    // set - so it is reported as a conversion. Only the missing price is a warning, and only
    // while it is actually missing.
    expect(converted[0]).toContain("COST per person");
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

describe("D1-A pick — the operator corrects the price or the currency AFTER picking", () => {
  // Both are inputs to the arithmetic, not decorations. A pick that is never recomputed leaves the
  // screen showing percentages taken from a price that is no longer in the box, and the row then
  // pays something the operator was never shown.
  const FIXED: CatalogOptional = { ...OPT, price_pp: 30, guide_kind: "fixed", guide_val: 7, tl_kind: "pct", tl_val: 0 };

  it("recomputes a FIXED guide commission against the new price", () => {
    const before = pickCatalogOptional(FIXED, []);
    expect(before.draft.guide_pct).toBe(23.33); // 7.00 of 30.00
    const after = pickCatalogOptional(FIXED, [], { price_pp: 70 });
    expect(after.draft.price_pp).toBe(70);
    expect(after.draft.guide_pct).toBe(10); // 7.00 of 70.00
    // ...and the sentence follows the number instead of describing the price that has gone.
    expect(after.converted.join(" ")).toContain("USD 70.00");
    expect(after.converted.join(" ")).not.toContain("USD 30.00");
  });

  it("drops the commission to zero, and says why, when the price is cleared", () => {
    const after = pickCatalogOptional(FIXED, [], { price_pp: 0 });
    expect(after.draft.guide_pct).toBe(0);
    expect(after.converted).toEqual([]);
    expect(after.notCarried.join(" ")).toContain("no selling price yet");
  });

  it("re-tests every catalogue cost line against the NEW currency", () => {
    const costs: CatalogOptionalCost[] = [
      { optional_id: "opt-1", label: "boat", basis: "pp", amount: 12, currency: "USD" },
      { optional_id: "opt-1", label: "drinks", basis: "pp", amount: 5, currency: "EUR" },
    ];
    const asUsd = pickCatalogOptional(OPT, costs);
    expect(asUsd.draft.cost_pp).toBe(12);
    expect(asUsd.notCarried.join(" ")).toContain("drinks");

    const asEur = pickCatalogOptional(OPT, costs, { currency: "eur" });
    expect(asEur.draft.currency).toBe("EUR");
    expect(asEur.draft.cost_pp).toBe(5); // now the EUR line is the one that fits...
    expect(asEur.notCarried.join(" ")).toContain("boat"); // ...and the USD one is the one reported
  });

  it("never silently reinterprets a landmark fee under a new currency", () => {
    const same = pickLandmark(LM);
    expect(same.draft.cost_pp).toBe(24);
    expect(same.notCarried.join(" ")).not.toContain("NOT converted");

    const moved = pickLandmark(LM, { currency: "USD" });
    expect(moved.draft.cost_pp).toBe(24); // the NUMBER is untouched...
    expect(moved.draft.currency).toBe("USD");
    expect(moved.notCarried.join(" ")).toContain("recorded in AZN"); // ...and that is said out loud
    expect(moved.notCarried.join(" ")).toContain("NOT converted");
  });

  it("keeps the operator's own selling price on a landmark", () => {
    const priced = pickLandmark(LM, { price_pp: 40 });
    expect(priced.draft.price_pp).toBe(40);
    expect(priced.draft.cost_pp).toBe(24);
  });
});

describe("D1-A — the warnings are SAVED with the row, not only shown", () => {
  it("puts the catalogue's words and the warnings into one note", () => {
    const note = noteWithWarnings("Tbilisi · excursion", ["Divide the group cost yourself."]);
    expect(note).toContain("Tbilisi · excursion");
    expect(note).toContain("CHECK: Divide the group cost yourself.");
  });

  it("returns just the description when there is nothing to warn about", () => {
    expect(noteWithWarnings("Tbilisi", [])).toBe("Tbilisi");
    expect(noteWithWarnings("", [])).toBe("");
  });

  it("keeps the WARNING whole and trims the description when the server cap bites", () => {
    // The server stores 1000 characters. Half a description is a cosmetic loss; half a warning
    // about a cost that still has to be divided is a wrong Cost/pp that nobody is told about.
    const warning = "The catalogue cost is for the whole group. Divide it yourself.";
    const note = noteWithWarnings("x".repeat(1200), [warning]);
    expect(note.length).toBeLessThanOrEqual(1000);
    expect(note.endsWith(`CHECK: ${warning}`)).toBe(true);
  });

  it("is what a real pick would actually store, end to end", () => {
    const res = pickCatalogOptional(OPT, [
      { optional_id: "opt-1", label: "lunch", basis: "group", amount: 400, currency: "USD" },
    ]);
    const note = noteWithWarnings(res.draft.note, res.notCarried);
    expect(note).toContain("Tbilisi");
    expect(note).toContain("CHECK:");
    expect(note).toContain("whole group");
    expect(note.length).toBeLessThanOrEqual(1000);
  });
});

describe("D1-A BLOCKER — one optional's warnings must never be saved onto another", () => {
  // The sequence that produced it: pick something with a warning and Add it (its warnings stay on
  // screen on purpose — they are unfinished work), then type a DIFFERENT optional by hand and Add
  // that one too. The second row inherited the first row's warning and stamped it into its note,
  // so a booking carried a "divide this cost yourself" instruction about a cost it never had.
  //
  // The rule the client implements — `const addWarnings = pickId ? pickNotes : []` — is stated
  // here as a function so the behaviour is proved, not merely pinned as a string.
  const warningsForSave = (pickActive: boolean, notes: readonly string[]): readonly string[] =>
    (pickActive ? notes : []);

  const pickedWithWarning = () =>
    pickCatalogOptional(OPT, [{ optional_id: "opt-1", label: "lunch", basis: "group", amount: 400, currency: "USD" }]);

  it("a manual Add after a catalogue Add saves no warning from the previous optional", () => {
    const picked = pickedWithWarning();
    expect(picked.notCarried.length).toBeGreaterThan(0);

    // First row — a live pick, so its own warnings travel with it.
    const firstNote = noteWithWarnings(picked.draft.note, warningsForSave(true, picked.notCarried));
    expect(firstNote).toContain("CHECK:");
    expect(firstNote).toContain("whole group");

    // Second row — typed by hand, no pick active. Nothing of the first row may come with it.
    const secondNote = noteWithWarnings("", warningsForSave(false, picked.notCarried));
    expect(secondNote).toBe("");
    expect(secondNote).not.toContain("CHECK:");
    expect(secondNote).not.toContain("whole group");
  });

  it("a manual Add still keeps its own typed description", () => {
    // Clearing the leftover warnings must not also throw away what the operator wrote.
    expect(noteWithWarnings("Airport transfer, late arrival", warningsForSave(false, ["stale"])))
      .toBe("Airport transfer, late arrival");
  });
});

describe("D1-A — a landmark warning must stop being shown once it is false", () => {
  it("asks for a selling price only while there is none", () => {
    const unpriced = pickLandmark(LM);
    expect(unpriced.notCarried.join(" ")).toContain("Set your own selling price");

    const priced = pickLandmark(LM, { price_pp: 40 });
    expect(
      priced.notCarried.join(" "),
      "the operator has priced it — repeating the instruction is simply false",
    ).not.toContain("Set your own selling price");
  });

  it("still says the fee was carried as a COST, priced or not", () => {
    // That fact does not stop being true when a price is set, so it belongs with the CONVERSIONS
    // rather than with the warnings — which is also what finally gives pickLandmark a use for them.
    for (const res of [pickLandmark(LM), pickLandmark(LM, { price_pp: 40 })]) {
      expect(res.converted.join(" ")).toContain("carried as the COST per person");
      expect(res.draft.cost_pp).toBe(24);
    }
  });

  it("a free landmark that has been priced warns about nothing at all", () => {
    const free = pickLandmark({ ...LM, paid: false, fee: 0 }, { price_pp: 10 });
    expect(free.draft.cost_pp).toBe(0);
    expect(free.draft.price_pp).toBe(10);
    expect(free.notCarried).toEqual([]);
    expect(free.converted).toEqual([]);
  });
});

describe("D1-A — the note budget drops WHOLE warnings, never half of one", () => {
  it("keeps as many complete warnings as fit and drops the rest", () => {
    const long = "y".repeat(400); // 407 with the CHECK: prefix
    const note = noteWithWarnings("", [long, long, long, long]);
    expect(note.length).toBeLessThanOrEqual(1000);
    const parts = note.split(" · ");
    expect(parts.length, "407 + 3 + 407 fits; a third would not").toBe(2);
    for (const part of parts) expect(part).toBe(`CHECK: ${long}`);
  });

  it("never emits a warning cut mid-sentence, even against a huge description", () => {
    // A cut warning is worse than an absent one: it still reads as a complete instruction.
    const w = "The catalogue cost is for the whole group. Divide it yourself.";
    const note = noteWithWarnings("d".repeat(2000), [w, w, w]);
    expect(note.length).toBeLessThanOrEqual(1000);
    const marks = note.split(" · ").filter((p) => p.startsWith("CHECK: "));
    expect(marks.length).toBe(3);
    for (const mark of marks) expect(mark).toBe(`CHECK: ${w}`);
  });
});

describe("D1-A — what a pick actually puts into the add-row form", () => {
  // These are the exact numbers observed on the PR #84 Vercel preview (2026-07-31) once the page
  // was hydrated, pinned here so the fill can never silently drift. Each key below is the form
  // input the operator sees, in the order the add row shows them:
  //   Name | Channel | Price/pp | Cost/pp | Cur | Min | Pax | Guide% | TL%
  const formOf = (d: {
    name: string; channel: string; price_pp: number; cost_pp: number; currency: string;
    min_pax: number; pax: number; guide_pct: number; tl_pct: number;
  }) => ({
    Name: d.name, Channel: d.channel, Price: d.price_pp, Cost: d.cost_pp,
    Cur: d.currency, Min: d.min_pax, Pax: d.pax, Guide: d.guide_pct, TL: d.tl_pct,
  });

  it("a catalogue optional fills every money field the operator can see", () => {
    // Preview: "Welcome Dinner with Folklore Show" -> 59 USD, min 10, guide 5%, TL 10%.
    const dinner: CatalogOptional = {
      id: "opt-dinner", name: "Welcome Dinner with Folklore Show", city: "Baku", country: "AZ",
      type: "meal", description: null, price_pp: 59, currency: "USD", min_pax: 10,
      guide_kind: "pct", guide_val: 5, tl_kind: "pct", tl_val: 10,
      op_kind: "pct", op_val: 0, validity_note: null,
    };
    const res = pickCatalogOptional(dinner, []);
    expect(formOf(res.draft)).toEqual({
      Name: "Welcome Dinner with Folklore Show", Channel: "on_site",
      Price: 59, Cost: 0, Cur: "USD", Min: 10, Pax: 0, Guide: 5, TL: 10,
    });
    // percentages carried as percentages: nothing was converted, so nothing is claimed to be
    expect(res.converted).toEqual([]);
    // ...and with no cost lines there is nothing that could not be carried
    expect(res.notCarried).toEqual([]);
  });

  it("a landmark fills COST and leaves the SELLING price for the operator", () => {
    // Preview: "Ateshgah (Fire Temple)" -> cost 15 AZN, price 0, no commissions, min 0.
    const ateshgah: CatalogLandmark = {
      id: "lm-ateshgah", name: "Ateshgah (Fire Temple)", city: "Absheron", country: "AZ",
      type: "Historical", paid: true, fee: 15, currency: "AZN", duration_min: 60, closed_days: [],
      museum_guide_required: false, museum_guide_cost: 0, museum_guide_currency: null, description: null,
    };
    const res = pickLandmark(ateshgah);
    expect(formOf(res.draft)).toEqual({
      Name: "Ateshgah (Fire Temple)", Channel: "on_site",
      Price: 0, Cost: 15, Cur: "AZN", Min: 0, Pax: 0, Guide: 0, TL: 0,
    });
    // the two sentences must stay TRUE for this state: the fee was carried as a cost, and the row
    // still has no selling price.
    expect(res.converted.join(" ")).toContain("carried as the COST per person");
    expect(res.notCarried.join(" ")).toContain("Set your own selling price");
  });

  it("a catalogue optional with a per-person cost line fills Cost/pp too", () => {
    const res = pickCatalogOptional(OPT, [
      { optional_id: "opt-1", label: "boat", basis: "pp", amount: 12, currency: "USD" },
    ]);
    expect(formOf(res.draft)).toEqual({
      Name: "Mtkvari River Boat Cruise", Channel: "on_site",
      Price: 34, Cost: 12, Cur: "USD", Min: 10, Pax: 0, Guide: 5, TL: 10,
    });
    expect(res.notCarried).toEqual([]);
  });

  it("every filled field is a STRING the form can hold, and pax is never seeded", () => {
    // applyPick does String(...) on each number before setOp. A NaN or undefined reaching the form
    // would render an empty box that looks like a deliberate zero.
    for (const res of [pickCatalogOptional(OPT, []), pickLandmark(LM)]) {
      const d = res.draft;
      for (const [key, value] of Object.entries(formOf(d))) {
        const asString = String(value);
        expect(asString, `${key} must survive String() as a real value`).not.toBe("NaN");
        expect(asString, `${key} must not be undefined`).not.toBe("undefined");
      }
      expect(d.pax, "uptake is a fact, never a prefill").toBe(0);
    }
  });
});
