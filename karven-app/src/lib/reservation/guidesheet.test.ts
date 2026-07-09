import { describe, it, expect } from "vitest";
import { restaurantsInProgramme, guideSheetPax, type ProgramLite, type RestaurantInfo } from "./guidesheet";

const byName: Record<string, RestaurantInfo> = {
  "shirvanshah restaurant": { name: "Shirvanshah Restaurant", city: "Baku", phone: "+994 50 111", callAhead: true, menus: ["Set A"] },
  "firuze": { name: "Firuze", city: "Baku", phone: "+994 50 222", callAhead: false, menus: [] },
};
const prog: ProgramLite = [
  { items: [{ cat: "land", name: "Maiden Tower" }, { cat: "meal", name: "Firuze" }] },
  { items: [{ cat: "meal", name: "Shirvanshah Restaurant" }, { cat: "meal", name: "Firuze" }] }, // dup Firuze
];

describe("restaurantsInProgramme", () => {
  it("returns distinct matched restaurants", () => {
    const r = restaurantsInProgramme(prog, byName);
    expect(r.length).toBe(2);
  });
  it("orders call-ahead first", () => {
    const r = restaurantsInProgramme(prog, byName);
    expect(r[0].name).toBe("Shirvanshah Restaurant");
    expect(r[0].callAhead).toBe(true);
  });
  it("ignores unmatched names and non-meal items", () => {
    const r = restaurantsInProgramme([{ items: [{ cat: "meal", name: "Unknown Diner" }, { cat: "land", name: "Firuze" }] }], byName);
    expect(r).toEqual([]);
  });
});

describe("guideSheetPax — group size (never 0 pax when unknown)", () => {
  it("prefers entered travelers over truth fields", () => {
    expect(guideSheetPax(12, { actual_pax: 28, expected_pax: 30, selected_tier_pax: 40 })).toBe(12);
  });
  it("uses actual when no travelers entered", () => {
    expect(guideSheetPax(0, { actual_pax: 28, expected_pax: 30, selected_tier_pax: 40 })).toBe(28);
  });
  it("uses expected when no travelers/actual", () => {
    expect(guideSheetPax(0, { expected_pax: 30, selected_tier_pax: 40 })).toBe(30);
  });
  it("uses selected tier when only the tier is set", () => {
    expect(guideSheetPax(0, { selected_tier_pax: 40 })).toBe(40);
  });
  it("returns null when the size is unknown (sheet prints 'PAX TBD', never '0 pax')", () => {
    expect(guideSheetPax(0, { actual_pax: null, expected_pax: null, selected_tier_pax: null })).toBeNull();
    expect(guideSheetPax(0, {})).toBeNull();
  });
});
