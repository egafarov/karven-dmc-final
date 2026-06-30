import { describe, it, expect } from "vitest";
import { rateStatus, contractStatus, derivePreview } from "./status";

describe("hotel status helpers", () => {
  it("rateStatus", () => {
    expect(rateStatus("2026-04-01", "2026-10-31", "2026-06-30")).toBe("active");
    expect(rateStatus("2026-04-01", "2026-07-15", "2026-06-30")).toBe("expiring"); // <30 days left
    expect(rateStatus("2026-01-01", "2026-03-31", "2026-06-30")).toBe("expired");
    expect(rateStatus("2026-09-01", "2026-12-31", "2026-06-30")).toBe("future");
    expect(rateStatus(null, null, "2026-06-30")).toBe("none");
  });
  it("contractStatus", () => {
    expect(contractStatus("2026-12-31", "2026-06-30")).toBe("valid");
    expect(contractStatus("2026-07-10", "2026-06-30")).toBe("expiring");
    expect(contractStatus("2026-05-01", "2026-06-30")).toBe("expired");
    expect(contractStatus(null, "2026-06-30")).toBe("none");
  });
  it("derivePreview matches the locked formulas (single 110, suppl 20, exb 35, 2 nights)", () => {
    const p = derivePreview(110, 20, 35, 2);
    expect(p.dblPP).toBe(130);          // 2*(110+20)/2
    expect(p.ss).toBe(90);              // 2*110 - 130
    expect(p.exbPP).toBe(110);          // 2*(110+20+35)/3
    expect(p.roomTriple).toBe(330);     // 2*(165)
  });
});
