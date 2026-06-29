import { describe, it, expect } from "vitest";
import { settlement, type Segment } from "./segments";

const s = (officeId: string, label: string, sell: number, isLead = false): Segment => ({ officeId, label, segmentSell: sell, isLead });

describe("co-work inter-office settlement", () => {
  it("lead owes each non-lead office its segment price; retains the rest", () => {
    const segs = [s("az", "Azerbaijan", 400, true), s("ge", "Georgia", 300), s("am", "Armenia", 250)];
    const r = settlement(segs, 1000); // partner billed 1000
    expect(r.leadOfficeId).toBe("az");
    expect(r.owes).toEqual([
      { officeId: "ge", label: "Georgia", amount: 300 },
      { officeId: "am", label: "Armenia", amount: 250 },
    ]);
    expect(r.totalOwed).toBe(550);
    expect(r.segmentsTotal).toBe(950);
    expect(r.leadRetains).toBe(450);   // 1000 − 550 (covers AZ segment 400 + 50 lead markup)
    expect(r.unbalanced).toBe(50);     // 1000 − 950 = lead markup over the summed segments
  });

  it("balanced tour: partner total = Σ segments → unbalanced 0, lead retains its own segment", () => {
    const segs = [s("az", "AZ", 400, true), s("ge", "GE", 300), s("am", "AM", 250)];
    const r = settlement(segs, 950);
    expect(r.unbalanced).toBe(0);
    expect(r.leadRetains).toBe(400);   // exactly AZ's own segment
  });

  it("no lead set → leadOfficeId null, owes covers all segments", () => {
    const r = settlement([s("ge", "GE", 300), s("am", "AM", 250)], 600);
    expect(r.leadOfficeId).toBe(null);
    expect(r.totalOwed).toBe(550);
    expect(r.leadRetains).toBe(50);
  });

  it("single-office (no co-work): nothing owed, lead retains the full total", () => {
    const r = settlement([s("az", "AZ", 500, true)], 500);
    expect(r.owes).toEqual([]);
    expect(r.totalOwed).toBe(0);
    expect(r.leadRetains).toBe(500);
    expect(r.unbalanced).toBe(0);
  });
});
