// CORE-2B B2 — pure Constructor import mapper tests.
import { describe, it, expect } from "vitest";
import {
  constructorSeedFromDraft,
  draftDayCount,
  catFromItem,
  type ConstructorItemInput,
  type ConstructorPlanInput,
} from "./constructorImport";

const item = (over: Partial<ConstructorItemInput> = {}): ConstructorItemInput => ({
  day_no: 1, title: "Item", type: "activity", source_kind: "landmark", note: "", start_min: 540, ...over,
});

describe("constructorSeedFromDraft — metadata", () => {
  it("imports the draft title", () => {
    expect(constructorSeedFromDraft({ name: "AZ 4N classic", nights: 4 }, []).title).toBe("AZ 4N classic");
  });

  it("imports halal", () => {
    expect(constructorSeedFromDraft({ nights: 3, halal: true }, []).halalFriendly).toBe(true);
    expect(constructorSeedFromDraft({ nights: 3, halal: false }, []).halalFriendly).toBe(false);
  });

  it("imports + cleans countries (dedupe / uppercase / whitelist)", () => {
    expect(constructorSeedFromDraft({ nights: 3, countries: ["az", "GE", "az", "XX", "tr"] }, []).countries)
      .toEqual(["AZ", "GE", "TR"]);
  });

  it("ignores Constructor start/end dates (not part of the seed)", () => {
    const withDates = { name: "x", nights: 3, start_date: "2026-01-01", end_date: "2026-01-30" };
    const seed = constructorSeedFromDraft(withDates, []);
    expect(seed.dayCount).toBe(4); // 3 nights -> 4 days; dates play no role
    expect(seed.program).toHaveLength(4);
  });
});

describe("constructorSeedFromDraft — programme days", () => {
  it("creates nights+1 empty days when there are no items", () => {
    const seed = constructorSeedFromDraft({ nights: 4 }, []);
    expect(seed.dayCount).toBe(5);
    expect(seed.program).toHaveLength(5);
    expect(seed.program.every((d) => d.items.length === 0)).toBe(true); // empty days preserved
  });

  it("day count = max(nights+1, maxItemDay, 1)", () => {
    expect(draftDayCount(4, [])).toBe(5);                        // nights wins
    expect(draftDayCount(2, [item({ day_no: 6 })])).toBe(6);     // items win
    expect(draftDayCount(null, [])).toBe(1);                     // floor of 1
    expect(draftDayCount(null, [item({ day_no: 3 })])).toBe(3);  // items when nights unknown
  });

  it("stored nights never become an explicit tourDuration on the seed", () => {
    const seed = constructorSeedFromDraft({ nights: 9 }, []) as Record<string, unknown>;
    expect(seed.tourDuration).toBeUndefined(); // no duration written; B1 derives from programme length
    expect((seed as { dayCount: number }).dayCount).toBe(10);
  });

  it("does NOT clamp a day-32 item — yields a >30-night programme", () => {
    const seed = constructorSeedFromDraft({ nights: 4 }, [item({ day_no: 32, title: "Late" })]);
    expect(seed.dayCount).toBe(32); // 31 nights — valid; B1 warns, never clamps
    expect(seed.program).toHaveLength(32);
    expect(seed.program[31].items.map((i) => i.name)).toEqual(["Late"]);
  });

  it("degenerate one-day draft stays one programme day (Builder then blocks it)", () => {
    const seed = constructorSeedFromDraft({ nights: null }, []);
    expect(seed.dayCount).toBe(1); // 1 day -> 0 nights -> invalid_duration at the Builder
    expect(seed.program).toHaveLength(1);
  });
});

describe("constructorSeedFromDraft — items", () => {
  it("places items on their day and preserves stable order (day_no, start_min, index)", () => {
    const seed = constructorSeedFromDraft({ nights: 2 }, [
      item({ day_no: 2, title: "D2 late", start_min: 600 }),
      item({ day_no: 1, title: "D1 late", start_min: 600 }),
      item({ day_no: 1, title: "D1 early", start_min: 540 }),
      item({ day_no: 1, title: "D1 tie-b", start_min: 540 }),
    ]);
    expect(seed.program[0].items.map((i) => i.name)).toEqual(["D1 early", "D1 tie-b", "D1 late"]);
    expect(seed.program[1].items.map((i) => i.name)).toEqual(["D2 late"]);
  });

  it("maps every real type / source_kind to a non-pricing programme category", () => {
    expect(catFromItem("transfer", "custom")).toBe("trans");
    expect(catFromItem("meal", "restaurant")).toBe("meal");
    expect(catFromItem("activity", "restaurant")).toBe("meal");  // restaurant source => meal
    expect(catFromItem("museum", "landmark")).toBe("land");
    expect(catFromItem("activity", "landmark")).toBe("land");
    expect(catFromItem("activity", "custom")).toBe("land");      // activity type => land
    expect(catFromItem("mystery", "custom")).toBe("custom");     // unknown => custom
    expect(catFromItem(undefined, undefined)).toBe("custom");
  });

  it("uses the note as desc and never imports fee/currency/closed-days/city as pricing", () => {
    const rich = { ...item({ day_no: 1, title: "Museum", note: "Bring passport", type: "museum" }),
      fee: 50, currency: "USD", closed_days: [1, 2], city: "Baku", duration_min: 120 };
    const seed = constructorSeedFromDraft({ nights: 2 }, [rich]);
    const pi = seed.program[0].items[0] as Record<string, unknown>;
    expect(pi.name).toBe("Museum");
    expect(pi.cat).toBe("land");
    expect(pi.desc).toBe("Bring passport");
    expect(pi.fee).toBeUndefined();
    expect(pi.currency).toBeUndefined();
    expect(pi.closed_days).toBeUndefined();
    expect(pi.city).toBeUndefined();
  });

  it("drops items with no valid day / empty title", () => {
    const seed = constructorSeedFromDraft({ nights: 3 }, [
      item({ day_no: 0, title: "no day" }),
      item({ day_no: 2, title: "   " }),
      item({ day_no: 2, title: "kept" }),
    ]);
    expect(seed.program[1].items.map((i) => i.name)).toEqual(["kept"]);
    expect(seed.program.flatMap((d) => d.items)).toHaveLength(1);
  });

  it("creates no stays / results / tiers / partner / template on the seed", () => {
    const seed = constructorSeedFromDraft({ nights: 3, name: "x" }, [item()]) as Record<string, unknown>;
    expect(Object.keys(seed).sort()).toEqual(["countries", "dayCount", "halalFriendly", "program", "title"]);
  });
});

describe("constructorSeedFromDraft — purity", () => {
  it("does not mutate the input plan or items", () => {
    const plan: ConstructorPlanInput = { name: "x", nights: 3, countries: ["AZ"], halal: true };
    const items = [item({ day_no: 1, title: "A" }), item({ day_no: 2, title: "B" })];
    const planBefore = JSON.stringify(plan);
    const itemsBefore = JSON.stringify(items);
    constructorSeedFromDraft(plan, items);
    expect(JSON.stringify(plan)).toBe(planBefore);
    expect(JSON.stringify(items)).toBe(itemsBefore);
  });
});

describe("constructorSeedFromDraft — CORE-2C notes & typical meals", () => {
  it("catFromItem maps note->note and typical/real meal->meal", () => {
    expect(catFromItem("note", "custom")).toBe("note");
    expect(catFromItem("meal", "custom")).toBe("meal");      // typical meal (custom source)
    expect(catFromItem("meal", "restaurant")).toBe("meal");  // real restaurant
  });
  it("imports a note preserving day/order/title with no fee/source/currency leak", () => {
    const seed = constructorSeedFromDraft({ nights: 2 }, [
      item({ day_no: 1, title: "Free time for shopping", type: "note", source_kind: "custom", start_min: 540 }),
      item({ day_no: 1, title: "Local dinner", type: "meal", source_kind: "custom", start_min: 1080 }),
    ]);
    const d1 = seed.program[0].items;
    expect(d1.map((i) => i.name)).toEqual(["Free time for shopping", "Local dinner"]);
    expect(d1[0].cat).toBe("note");
    expect(d1[1].cat).toBe("meal");
    const rec = d1[0] as Record<string, unknown>;
    expect(rec.fee).toBeUndefined();
    expect(rec.source_id).toBeUndefined();
    expect(rec.currency).toBeUndefined();
  });
});
