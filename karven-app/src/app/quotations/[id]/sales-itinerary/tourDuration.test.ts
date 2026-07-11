// CORE-2B B1.5 — Sales Itinerary authoritative tour-duration selector tests. PURE.
import { describe, it, expect } from "vitest";
import { salesTourDurationNights, salesTourDurationLabel } from "./tourDuration";

const td = (nights: number, source: string) => ({ tourDuration: { nights, source } });

describe("salesTourDurationNights — source order (never hotel nights)", () => {
  it("modern explicit duration is used", () => {
    expect(salesTourDurationNights(td(5, "manual"), "2026-07-10", "2026-07-15")).toBe(5);
    expect(salesTourDurationNights(td(3, "template"), "2026-07-10", "2026-07-13")).toBe(3);
  });

  it("modern explicit is independent of hotel-night totals by construction", () => {
    const snap = { ...td(5, "manual"), stays: [{ nights: 99 }, { nights: 99 }] }; // stays ignored
    expect(salesTourDurationNights(snap, "2026-07-10", "2026-07-15")).toBe(5);
  });

  it("valid modern stored span fallback works when explicit metadata is absent", () => {
    expect(salesTourDurationNights({ market: "group" }, "2026-07-10", "2026-07-14")).toBe(4);
  });

  it("untouched legacy uses the exact stored date span", () => {
    expect(salesTourDurationNights({}, "2026-03-01", "2026-03-10")).toBe(9);
  });

  it("explicit source 'legacy' with a valid stored span uses the span (not the stored nights)", () => {
    expect(salesTourDurationNights(td(99, "legacy"), "2026-03-01", "2026-03-10")).toBe(9);
  });

  it("legacy programme/date mismatch does not rewrite the stored-span duration", () => {
    const snap = { ...td(99, "legacy"), program: [{ title: "D1", items: [] }, { title: "D2", items: [] }] };
    expect(salesTourDurationNights(snap, "2026-03-01", "2026-03-10")).toBe(9); // span, not programme, not 99
  });
});

describe("salesTourDurationNights — null-safety & malformed", () => {
  it("null dates with no valid explicit duration return null (no hotel/programme inference here)", () => {
    // §10.7: this selector deliberately does NOT infer from hotel/programme (per §7); it returns
    // null so the label renders "—" rather than a misleading number.
    expect(salesTourDurationNights({}, null, null)).toBeNull();
    expect(salesTourDurationNights({}, "2026-03-01", null)).toBeNull();
  });

  it("MultiQuote-like snapshot with null dates returns null, not 0 nights", () => {
    expect(salesTourDurationNights({ multi: true, segments: [], results: [] }, null, null)).toBeNull();
  });

  it("malformed explicit duration is ignored safely (falls back to span)", () => {
    expect(salesTourDurationNights({ tourDuration: { nights: "x", source: "manual" } }, "2026-07-10", "2026-07-14")).toBe(4);
    expect(salesTourDurationNights({ tourDuration: { nights: 0, source: "manual" } }, "2026-07-10", "2026-07-14")).toBe(4);
  });

  it("selector does not mutate the source snapshot", () => {
    const snap = { ...td(5, "manual"), program: [{ title: "D", items: [] }] };
    const before = JSON.stringify(snap);
    salesTourDurationNights(snap, "2026-07-10", "2026-07-15");
    expect(JSON.stringify(snap)).toBe(before);
  });
});

describe("salesTourDurationLabel — formatting", () => {
  it("singular '1 night'", () => {
    expect(salesTourDurationLabel({}, "2026-07-10", "2026-07-11")).toBe("1 night");
    expect(salesTourDurationLabel(td(1, "manual"), "2026-07-10", "2026-07-11")).toBe("1 night");
  });
  it("plural 'N nights'", () => {
    expect(salesTourDurationLabel(td(5, "manual"), "2026-07-10", "2026-07-15")).toBe("5 nights");
  });
  it("no valid single-tour duration renders '—'", () => {
    expect(salesTourDurationLabel({ multi: true }, null, null)).toBe("—");
  });
});
