import { describe, it, expect } from "vitest";
import { tourStarted, canEditMoney } from "./phase";

describe("reservation phase rules", () => {
  it("tourStarted: future start date, status option → not started", () => {
    expect(tourStarted("option", "2026-07-10", "2026-06-29")).toBe(false);
  });
  it("tourStarted: start date today or past → started", () => {
    expect(tourStarted("confirmed", "2026-06-29", "2026-06-29")).toBe(true);
    expect(tourStarted("confirmed", "2026-06-01", "2026-06-29")).toBe(true);
  });
  it("tourStarted: in_operation/completed/archived → started even with future date", () => {
    expect(tourStarted("in_operation", "2026-07-10", "2026-06-29")).toBe(true);
    expect(tourStarted("completed", null, "2026-06-29")).toBe(true);
    expect(tourStarted("archived", "2099-01-01", "2026-06-29")).toBe(true);
  });
  it("tourStarted: DRAFT never counts as started — even with past dates (0074 backfill rule)", () => {
    expect(tourStarted("draft", "2020-01-01", "2026-06-29")).toBe(false);
    expect(tourStarted("draft", "2026-06-29", "2026-06-29")).toBe(false); // boundary: start today
    // → canEditMoney stays true for every role while drafting a backfilled booking
    for (const role of ["regular", "supervisor", "finance", "master", "admin"])
      expect(canEditMoney(role, "draft", "2020-01-01", "2026-06-29")).toBe(true);
  });

  it("canEditMoney: before start any role may edit", () => {
    for (const role of ["regular", "supervisor", "finance", "master", "admin"])
      expect(canEditMoney(role, "option", "2026-07-10", "2026-06-29")).toBe(true);
  });
  it("canEditMoney: after start only finance/master/admin (corrections); regular/supervisor blocked", () => {
    expect(canEditMoney("regular", "in_operation", "2026-06-20", "2026-06-29")).toBe(false);
    expect(canEditMoney("supervisor", "in_operation", "2026-06-20", "2026-06-29")).toBe(false);
    expect(canEditMoney("finance", "in_operation", "2026-06-20", "2026-06-29")).toBe(true);
    expect(canEditMoney("master", "in_operation", "2026-06-20", "2026-06-29")).toBe(true);
    expect(canEditMoney("admin", "in_operation", "2026-06-20", "2026-06-29")).toBe(true);
  });
});
