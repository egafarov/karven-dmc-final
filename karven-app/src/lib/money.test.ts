import { describe, it, expect } from "vitest";
import { toMinor, fromMinor, addMinor, pctOf, formatMoney } from "./money";

describe("money — integer minor units (no float errors)", () => {
  it("0.1 + 0.2 == 0.30 exactly", () => {
    expect(addMinor(toMinor(0.1), toMinor(0.2))).toBe(30);
    expect(fromMinor(30)).toBe(0.3);
  });
  it("11% markup on cost 100.00 == 11.00", () => {
    expect(pctOf(toMinor(100), 11)).toBe(toMinor(11));
  });
  it("formats USD", () => {
    expect(formatMoney(toMinor(25500))).toBe("$25,500.00");
  });
});
