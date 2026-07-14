// SLICE-01A — pure breadcrumb model tests (node env, no render).
import { describe, it, expect } from "vitest";
import { DASHBOARD_CRUMB, withDashboard, isCurrentCrumb, currentIndex } from "./pageHeader";

describe("pageHeader model — Dashboard crumb", () => {
  it("Dashboard always links deterministically to /dashboard", () => {
    expect(DASHBOARD_CRUMB.label).toBe("Dashboard");
    expect(DASHBOARD_CRUMB.href).toBe("/dashboard");
  });
  it("Dashboard crumb is frozen (immutable shared constant)", () => {
    expect(Object.isFrozen(DASHBOARD_CRUMB)).toBe(true);
  });
});

describe("pageHeader model — withDashboard()", () => {
  it("prepends the Dashboard root and keeps trail order", () => {
    const t = withDashboard({ label: "Reservations", href: "/reservations" }, { label: "KAR-1" });
    expect(t.map((b) => b.label)).toEqual(["Dashboard", "Reservations", "KAR-1"]);
    expect(t[0]).toEqual(DASHBOARD_CRUMB);
  });
  it("the final (current) node carries no href", () => {
    const t = withDashboard({ label: "Reservations" });
    expect(t[t.length - 1].href).toBeUndefined();
  });
  it("does not mutate the shared DASHBOARD_CRUMB", () => {
    const snap = JSON.stringify(DASHBOARD_CRUMB);
    withDashboard({ label: "X" }, { label: "Y" });
    expect(JSON.stringify(DASHBOARD_CRUMB)).toBe(snap);
  });
});

describe("pageHeader model — current node helpers", () => {
  it("isCurrentCrumb is true only when href is missing/empty", () => {
    expect(isCurrentCrumb({ label: "Now" })).toBe(true);
    expect(isCurrentCrumb({ label: "Now", href: "" })).toBe(true);
    expect(isCurrentCrumb({ label: "Back", href: "/x" })).toBe(false);
  });
  it("currentIndex points at the last node (-1 when empty)", () => {
    expect(currentIndex([])).toBe(-1);
    expect(currentIndex([{ label: "A" }])).toBe(0);
    expect(currentIndex(withDashboard({ label: "R", href: "/r" }, { label: "C" }))).toBe(2);
  });
});
