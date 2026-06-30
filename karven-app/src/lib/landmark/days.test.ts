import { describe, it, expect } from "vitest";
import { isClosedOn, isClosedOnDate, closedDaysLabel, comboSaving, WEEKDAYS } from "./days";

describe("landmark day helpers", () => {
  it("isClosedOn: Khan Palace closed Monday (1)", () => {
    expect(isClosedOn([1], 1)).toBe(true);   // Monday
    expect(isClosedOn([1], 2)).toBe(false);  // Tuesday
  });
  it("isClosedOn: empty closed_days = open every day", () => {
    for (let d = 0; d <= 6; d++) expect(isClosedOn([], d)).toBe(false);
  });
  it("isClosedOn: ignores junk values", () => {
    expect(isClosedOn([9, -1, "1"] as unknown as number[], 1)).toBe(true);
    expect(isClosedOn(null, 1)).toBe(false);
  });
  it("isClosedOnDate: 2026-06-29 is a Monday → closed when Monday closed", () => {
    expect(isClosedOnDate([1], "2026-06-29")).toBe(true);   // Monday
    expect(isClosedOnDate([1], "2026-06-30")).toBe(false);  // Tuesday
    expect(isClosedOnDate([1], "")).toBe(false);
  });
  it("closedDaysLabel", () => {
    expect(closedDaysLabel([])).toBe("Daily");
    expect(closedDaysLabel([1])).toBe("Closed: Mon");
    expect(closedDaysLabel([1, 0])).toBe("Closed: Sun, Mon"); // sorted
  });
  it("comboSaving: Ateshgah(15)+Yanardag(15)=30 − combo 25 = 5", () => {
    expect(comboSaving([15, 15], 25)).toBe(5);
    expect(comboSaving([15, 15, 15], 35)).toBe(10);
    expect(comboSaving([10], 20)).toBe(0); // never negative
  });
  it("WEEKDAYS index matches JS getDay", () => {
    expect(WEEKDAYS[0]).toBe("Sun");
    expect(WEEKDAYS[1]).toBe("Mon");
  });
});
