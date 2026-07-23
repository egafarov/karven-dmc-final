import { describe, it, expect } from "vitest";
import { parseNumberInput, numberToText, normalizeNumberText } from "./number";

describe("parseNumberInput", () => {
  it("blank clears to null by default (the field can be emptied)", () => {
    expect(parseNumberInput("")).toBeNull();
    expect(parseNumberInput("   ")).toBeNull();
  });
  it("blank settles to 0 when emptyAsZero (required numeric field)", () => {
    expect(parseNumberInput("", true)).toBe(0);
  });
  it("parses integers, decimals, negatives and exponent notation", () => {
    expect(parseNumberInput("25")).toBe(25);
    expect(parseNumberInput("12.5")).toBe(12.5);
    expect(parseNumberInput("-3")).toBe(-3);
    expect(parseNumberInput("1e3")).toBe(1000);
  });
  it("drops a stale leading zero (025 -> 25)", () => {
    expect(parseNumberInput("025")).toBe(25);
  });
  it("returns null for a non-finite / partial entry so the caller keeps the last good value", () => {
    expect(parseNumberInput("-")).toBeNull();
    expect(parseNumberInput("abc")).toBeNull();
    expect(parseNumberInput("1e")).toBeNull();
  });
});

describe("numberToText", () => {
  it("is empty for null/undefined/NaN and the number otherwise", () => {
    expect(numberToText(null)).toBe("");
    expect(numberToText(undefined)).toBe("");
    expect(numberToText(Number.NaN)).toBe("");
    expect(numberToText(0)).toBe("0");
    expect(numberToText(42.5)).toBe("42.5");
  });
});

describe("normalizeNumberText (onBlur)", () => {
  it("normalizes a stale leading zero", () => {
    expect(normalizeNumberText("025")).toBe("25");
  });
  it("blank stays blank, or becomes 0 when required", () => {
    expect(normalizeNumberText("")).toBe("");
    expect(normalizeNumberText("", true)).toBe("0");
  });
  it("leaves a still-partial entry untouched", () => {
    expect(normalizeNumberText("-")).toBe("-");
  });
});
