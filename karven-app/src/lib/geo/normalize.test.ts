import { describe, it, expect } from "vitest";
import { geoNormalize } from "./normalize";

// S1 owner correction (2026-07-17): SQL and TypeScript geography normalization must be
// SEMANTICALLY IDENTICAL. These vectors are the committed TS side of the cross-vector
// contract; karven-app/supabase/tests/s1_geo_matrix.sql section 4i asserts the SAME
// literals against private.geo_normalize on a live chain. Update BOTH together.
const VECTORS: ReadonlyArray<readonly [string | null, string]> = [
  ["São Paulo", "SAOPAULO"], ["Sao Paulo", "SAOPAULO"],
  ["München", "MUNCHEN"],    ["Munchen", "MUNCHEN"],
  ["İzmir", "IZMIR"],        ["Izmir", "IZMIR"],
  ["Réunion", "REUNION"],    ["Reunion", "REUNION"],
  ["Bakı", "BAKI"],          ["Baki", "BAKI"],
  ["Azərbaycan", "AZERBAYCAN"],
  ["Tbilisi", "TBILISI"],
  ["Hong Kong", "HONGKONG"], ["HONGKONG", "HONGKONG"],
  ["O'Hare", "OHARE"],       ["Saint-Denis", "SAINTDENIS"],
  ["  double   space  ", "DOUBLESPACE"],
  ["Åland", "ALAND"],        ["Curaçao", "CURACAO"],
  ["Þórshöfn", "THORSHOFN"], ["Łódź", "LODZ"],
  ["ﬁne", "FINE"],
  ["Баку", ""], ["", ""], [null, ""],
];

describe("geoNormalize — the ONE shared algorithm (SQL == TS == seed)", () => {
  it("matches every committed cross-vector (mirrored in s1_geo_matrix §4i)", () => {
    for (const [input, expected] of VECTORS) expect(geoNormalize(input)).toBe(expected);
  });
  it("required equivalence pairs normalize identically", () => {
    expect(geoNormalize("São Paulo")).toBe(geoNormalize("Sao Paulo"));
    expect(geoNormalize("München")).toBe(geoNormalize("Munchen"));
    expect(geoNormalize("İzmir")).toBe(geoNormalize("Izmir"));
    expect(geoNormalize("Réunion")).toBe(geoNormalize("Reunion"));
    expect(geoNormalize("Bakı")).toBe(geoNormalize("Baki"));
  });
  it("punctuation, apostrophes, hyphens and repeated spaces fold away", () => {
    expect(geoNormalize("O'Hare")).toBe("OHARE");
    expect(geoNormalize("Saint - Denis")).toBe("SAINTDENIS");
    expect(geoNormalize("Hong    Kong")).toBe("HONGKONG");
  });
  it("is idempotent", () => {
    for (const [input] of VECTORS) {
      const once = geoNormalize(input);
      expect(geoNormalize(once)).toBe(once);
    }
  });
  it("never mutates its input", () => {
    const input = "São Paulo";
    const copy = `${input}`;
    void geoNormalize(input);
    expect(input).toBe(copy);
  });
  it("Azerbaijani/Turkish letters are covered by the explicit map", () => {
    expect(geoNormalize("Sumqayıt")).toBe("SUMQAYIT");
    expect(geoNormalize("Ələt")).toBe("ELET");
    expect(geoNormalize("İstanbul")).toBe("ISTANBUL");
    expect(geoNormalize("Şəki")).toBe("SEKI");
  });
});
