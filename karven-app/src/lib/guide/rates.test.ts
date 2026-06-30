import { describe, it, expect } from "vitest";
import { fullDayRate } from "./rates";

describe("guide rate helpers", () => {
  it("fullDayRate finds the full-day service", () => {
    expect(fullDayRate([{ service_type: "Half-day guiding (EN)", amount: 90 }, { service_type: "Full-day guiding (EN)", amount: 150 }])).toBe(150);
    expect(fullDayRate([{ service_type: "Full day guiding", amount: 140 }])).toBe(140);
  });
  it("returns 0 when no full-day rate", () => {
    expect(fullDayRate([{ service_type: "Airport transfer guiding", amount: 50 }])).toBe(0);
    expect(fullDayRate([])).toBe(0);
  });
  it("ignores inactive rates", () => {
    expect(fullDayRate([{ service_type: "Full-day guiding", amount: 150, active: false }])).toBe(0);
  });
});
