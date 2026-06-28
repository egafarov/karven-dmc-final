import { describe, it, expect } from "vitest";
import { optionReleaseStatus } from "./option";

describe("optionReleaseStatus", () => {
  it("none when not on option or no date", () => {
    expect(optionReleaseStatus("confirmed", "2026-07-10", "2026-07-01").state).toBe("none");
    expect(optionReleaseStatus("option", null, "2026-07-01").state).toBe("none");
  });
  it("ok when far from the deadline", () => {
    expect(optionReleaseStatus("option", "2026-07-20", "2026-07-01")).toEqual({ state: "ok", daysLeft: 19 });
  });
  it("due_soon within warn window (default 4 days, inclusive)", () => {
    expect(optionReleaseStatus("option", "2026-07-05", "2026-07-01")).toEqual({ state: "due_soon", daysLeft: 4 });
    expect(optionReleaseStatus("option", "2026-07-01", "2026-07-01")).toEqual({ state: "due_soon", daysLeft: 0 });
  });
  it("overdue once past the deadline", () => {
    expect(optionReleaseStatus("option", "2026-06-30", "2026-07-01")).toEqual({ state: "overdue", daysLeft: -1 });
  });
  it("respects a custom warn window", () => {
    expect(optionReleaseStatus("option", "2026-07-10", "2026-07-01", 14).state).toBe("due_soon");
  });
});
