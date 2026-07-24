import { describe, it, expect } from "vitest";
import { normalizeCuisines, primaryCuisine, displayCuisines, cuisinesLabel } from "./cuisines";

describe("normalizeCuisines", () => {
  it("trims, drops blanks, de-dupes, preserves order", () => {
    expect(normalizeCuisines([" Azerbaijani ", "Chinese", "Azerbaijani", "", "  "])).toEqual(["Azerbaijani", "Chinese"]);
  });
  it("keeps custom (non-listed) values — never drops data", () => {
    expect(normalizeCuisines(["Georgian home cooking"])).toEqual(["Georgian home cooking"]);
  });
  it("falls back to the legacy single cuisine when the array is empty", () => {
    expect(normalizeCuisines([], "Turkish")).toEqual(["Turkish"]);
    expect(normalizeCuisines(null, "Turkish")).toEqual(["Turkish"]);
  });
  it("returns [] when both are empty", () => {
    expect(normalizeCuisines([], null)).toEqual([]);
    expect(normalizeCuisines(undefined)).toEqual([]);
  });
  it("does not fall back when the array already has values", () => {
    expect(normalizeCuisines(["Chinese"], "Turkish")).toEqual(["Chinese"]);
  });
  it("caps individual value length and total count", () => {
    expect(normalizeCuisines(["x".repeat(200)])[0].length).toBe(60);
    expect(normalizeCuisines(Array.from({ length: 30 }, (_, i) => `c${i}`)).length).toBe(12);
  });
  it("coerces non-string entries safely", () => {
    expect(normalizeCuisines([123, null, undefined, "Asian"])).toEqual(["123", "Asian"]);
  });
});

describe("primaryCuisine", () => {
  it("returns the first cuisine or null", () => {
    expect(primaryCuisine(["Azerbaijani", "Chinese"])).toBe("Azerbaijani");
    expect(primaryCuisine([])).toBeNull();
  });
});

describe("displayCuisines / cuisinesLabel", () => {
  it("prefers the array but falls back to legacy cuisine", () => {
    expect(displayCuisines({ cuisines: ["Asian", "Chinese"] })).toEqual(["Asian", "Chinese"]);
    expect(displayCuisines({ cuisine: "Slavic", cuisines: [] })).toEqual(["Slavic"]);
    expect(displayCuisines({ cuisine: null, cuisines: null })).toEqual([]);
  });
  it("labels with a middot separator", () => {
    expect(cuisinesLabel({ cuisines: ["Azerbaijani", "Chinese"] })).toBe("Azerbaijani · Chinese");
    expect(cuisinesLabel({ cuisine: "Turkish", cuisines: [] })).toBe("Turkish");
  });
});
