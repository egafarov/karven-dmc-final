import { describe, it, expect } from "vitest";
import { restaurantsInProgramme, type ProgramLite, type RestaurantInfo } from "./guidesheet";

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
