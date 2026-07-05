/**
 * F4.3 — unit tests for the PURE materialization helpers. No DB, no mocks even.
 */
import { describe, it, expect } from "vitest";
import { mergeSalesProgram, buildFinalDayOps, MaterializeConflictError } from "./materialize";

const GE = "office-ge";
const AM = "office-am";

describe("F4.3 — mergeSalesProgram", () => {
  const ownerProgram = [
    { title: "Day 1 Baku", items: [{ name: "Old city" }] },              // owner day (no officeId)
    { title: "Day 2 Baku", items: [{ name: "Gobustan" }] },
  ];

  it("appends contribution days after the program and tags them with officeId", () => {
    const merged = mergeSalesProgram(ownerProgram, [
      { dayNo: 3, title: "Day 3 Tbilisi", items: [{ name: "Old town walk" }] },
    ], GE);
    expect(merged.length).toBe(3);
    expect(merged[2]).toEqual({ title: "Day 3 Tbilisi", items: [{ name: "Old town walk" }], officeId: GE });
    // owner days untouched (no officeId added, content identical)
    expect(merged[0]).toEqual({ title: "Day 1 Baku", items: [{ name: "Old city" }] });
    expect(merged[1]).toEqual({ title: "Day 2 Baku", items: [{ name: "Gobustan" }] });
  });

  it("re-approve replaces ONLY the same office's days", () => {
    const first = mergeSalesProgram(ownerProgram, [{ dayNo: 3, title: "GE v1" }], GE);
    const second = mergeSalesProgram(first, [{ dayNo: 3, title: "GE v2", items: [{ name: "new" }] }], GE);
    expect(second[2]).toEqual({ title: "GE v2", items: [{ name: "new" }], officeId: GE });
    expect(second.length).toBe(3);
  });

  it("conflict: an owner's day cannot be overwritten — STOP", () => {
    expect(() => mergeSalesProgram(ownerProgram, [{ dayNo: 1, title: "steal" }], GE))
      .toThrow(MaterializeConflictError);
    expect(() => mergeSalesProgram(ownerProgram, [{ dayNo: 2, title: "steal" }], GE))
      .toThrow(/belongs to the owner office/);
  });

  it("conflict: another office's day cannot be overwritten — STOP", () => {
    const withGe = mergeSalesProgram(ownerProgram, [{ dayNo: 3, title: "GE day" }], GE);
    expect(() => mergeSalesProgram(withGe, [{ dayNo: 3, title: "AM steal" }], AM))
      .toThrow(/day 3 belongs to office office-ge/);
  });

  it("conflict: a gap beyond the program end — STOP with clear message", () => {
    expect(() => mergeSalesProgram(ownerProgram, [{ dayNo: 5, title: "far away" }], GE))
      .toThrow(/beyond the program/);
  });

  it("never touches pricing/results/tiers — only whitelisted keys survive in written days", () => {
    const merged = mergeSalesProgram([], [
      { dayNo: 1, title: "D1", items: [{ name: "walk", usageHint: "x" }], somethingElse: "dropped" },
    ], GE);
    expect(Object.keys(merged[0]).sort()).toEqual(["items", "officeId", "title"]);
    expect(Object.keys(merged[0].items[0])).toEqual(["name"]);
  });

  it("money keys in days are rejected (defense in depth)", () => {
    expect(() => mergeSalesProgram([], [{ dayNo: 1, unitPrice: 5 }], GE)).toThrow(/money\/pricing/);
    expect(() => mergeSalesProgram([], { a: 1 }, GE)).toThrow(/JSON array/);
  });

  it("does not mutate the input program", () => {
    const input = [{ title: "Day 1", items: [] }];
    const snapshotBefore = JSON.stringify(input);
    mergeSalesProgram(input, [{ dayNo: 2, title: "D2" }], GE);
    expect(JSON.stringify(input)).toBe(snapshotBefore);
  });
});

describe("F4.3 — buildFinalDayOps", () => {
  const existing = [
    { id: "d1", day_no: 1, office_id: "office-az" }, // owner's day
    { id: "d3", day_no: 3, office_id: GE },          // GE's own earlier day
  ];

  it("inserts new day_no rows with ONLY safe columns + office_id from the contribution", () => {
    const ops = buildFinalDayOps([
      { dayNo: 4, dayDate: "2026-08-04", title: "Tbilisi", summary: "s", hotel: "H", guide: "G",
        transport: "bus", meals: "BLD", notes: "n" },
    ], GE, existing);
    expect(ops.updates).toEqual([]);
    expect(ops.inserts.length).toBe(1);
    expect(ops.inserts[0]).toEqual({
      day_no: 4, day_date: "2026-08-04", title: "Tbilisi", summary: "s", hotel: "H",
      guide: "G", transport: "bus", meals: "BLD", notes: "n", office_id: GE,
    });
  });

  it("updates the office's OWN existing day with a partial whitelisted patch", () => {
    const ops = buildFinalDayOps([{ dayNo: 3, title: "updated", meals: "BL" }], GE, existing);
    expect(ops.inserts).toEqual([]);
    expect(ops.updates).toEqual([{ id: "d3", patch: { title: "updated", meals: "BL", office_id: GE } }]);
  });

  it("conflict: another office's / owner's day_no — STOP", () => {
    expect(() => buildFinalDayOps([{ dayNo: 1, title: "steal" }], GE, existing))
      .toThrow(MaterializeConflictError);
    expect(() => buildFinalDayOps([{ dayNo: 3, title: "steal" }], AM, existing))
      .toThrow(/day 3 belongs to office office-ge/);
  });

  it("rejects duplicates, missing/invalid day numbers, money keys and non-array days", () => {
    expect(() => buildFinalDayOps([{ dayNo: 2 }, { dayNo: 2 }], GE, [])).toThrow(/Duplicate day 2/);
    expect(() => buildFinalDayOps([{ dayNo: 0 }], GE, [])).toThrow(/Invalid day number/);
    expect(() => buildFinalDayOps([{ dayNo: 2, supplierCost: 1 }], GE, [])).toThrow(/money\/pricing/);
    expect(() => buildFinalDayOps("nope", GE, [])).toThrow(/JSON array/);
  });

  it("ignores unknown fields (whitelist only, no money columns possible)", () => {
    const ops = buildFinalDayOps([{ dayNo: 5, title: "T", randomField: "dropped" }], GE, []);
    expect(Object.keys(ops.inserts[0]).sort()).toEqual(["day_no", "office_id", "title"]);
  });
});
