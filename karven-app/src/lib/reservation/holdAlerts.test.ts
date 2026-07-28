import { describe, it, expect } from "vitest";
import {
  holdDeadlineAlert, holdDeadlineAlertFromHolds, holdAlertFlags, HOLD_ALERT_TEXT,
} from "./holdAlerts";
import type { Hold } from "./holds";

const TODAY = "2026-07-28";

describe("holdDeadlineAlert — status gate (the option clock runs only on option)", () => {
  for (const status of ["draft", "confirmed", "in_operation", "completed", "cancelled", "archived"]) {
    it(`${status}: no clock, no issue — the stored date is history, not a promise`, () => {
      const a = holdDeadlineAlert(status, "2026-07-20", "2026-08-05", TODAY);
      expect(a.issue).toBe("none");
      expect(a.clock.state).toBe("none");
      expect(a.effectiveDate).toBeNull();
    });
  }
  it("option with no stored and no derived date: nothing to alert on", () => {
    expect(holdDeadlineAlert("option", null, null, TODAY)).toEqual({
      issue: "none", clock: { state: "none", daysLeft: null },
      effectiveDate: null, storedDate: null, derivedDate: null,
    });
  });
});

describe("holdDeadlineAlert — backed and matching (stored === derived)", () => {
  it("far away: ok, no issue", () => {
    expect(holdDeadlineAlert("option", "2026-08-15", "2026-08-15", TODAY)).toMatchObject({
      issue: "none", clock: { state: "ok", daysLeft: 18 }, effectiveDate: "2026-08-15",
    });
  });
  it("exactly at the warn-window edge (4d): due_soon", () => {
    expect(holdDeadlineAlert("option", "2026-08-01", "2026-08-01", TODAY).clock).toEqual({ state: "due_soon", daysLeft: 4 });
  });
  it("deadline is today (0d): due_soon, not overdue", () => {
    expect(holdDeadlineAlert("option", "2026-07-28", "2026-07-28", TODAY).clock).toEqual({ state: "due_soon", daysLeft: 0 });
  });
  it("yesterday: overdue by 1", () => {
    expect(holdDeadlineAlert("option", "2026-07-27", "2026-07-27", TODAY).clock).toEqual({ state: "overdue", daysLeft: -1 });
  });
});

describe("holdDeadlineAlert — unbacked (stored date, nothing binding behind it)", () => {
  it("NEVER a false green: the issue shows even when the clock is calm", () => {
    const a = holdDeadlineAlert("option", "2026-08-20", null, TODAY);
    expect(a.issue).toBe("unbacked");
    expect(a.clock.state).toBe("ok");
  });
  it("an unbacked deadline still runs its clock — urgency is not hidden either", () => {
    expect(holdDeadlineAlert("option", "2026-07-25", null, TODAY)).toMatchObject({
      issue: "unbacked", clock: { state: "overdue", daysLeft: -3 }, effectiveDate: "2026-07-25",
    });
  });
});

describe("holdDeadlineAlert — mismatch (stored differs from the binding minimum)", () => {
  it("stored EARLIER than derived: the clock runs on the stored (earliest) date", () => {
    const a = holdDeadlineAlert("option", "2026-07-30", "2026-08-06", TODAY);
    expect(a.issue).toBe("mismatch");
    expect(a.effectiveDate).toBe("2026-07-30");
    expect(a.clock).toEqual({ state: "due_soon", daysLeft: 2 });
  });
  it("derived EARLIER than stored: the clock runs on the derived (earliest) date — the conservative one", () => {
    const a = holdDeadlineAlert("option", "2026-08-20", "2026-07-27", TODAY);
    expect(a.issue).toBe("mismatch");
    expect(a.effectiveDate).toBe("2026-07-27");
    expect(a.clock.state).toBe("overdue");
  });
  it("no stored date while holds bind one: that is a mismatch too, clock on the derived date", () => {
    const a = holdDeadlineAlert("option", null, "2026-08-02", TODAY);
    expect(a.issue).toBe("mismatch");
    expect(a.effectiveDate).toBe("2026-08-02");
  });
  it("equal dates are NOT a mismatch", () => {
    expect(holdDeadlineAlert("option", "2026-08-02", "2026-08-02", TODAY).issue).toBe("none");
  });
});

describe("holdDeadlineAlert — warnDays passes through to the shared clock", () => {
  it("warnDays 0: only the very day is due_soon", () => {
    expect(holdDeadlineAlert("option", "2026-07-29", "2026-07-29", TODAY, 0).clock.state).toBe("ok");
    expect(holdDeadlineAlert("option", "2026-07-28", "2026-07-28", TODAY, 0).clock.state).toBe("due_soon");
  });
});

describe("HOLD_ALERT_TEXT — the exact operator wording, locked", () => {
  it("says exactly what the S3e-4 task ordered", () => {
    expect(HOLD_ALERT_TEXT.due_soon).toBe("Due soon");
    expect(HOLD_ALERT_TEXT.overdue).toBe("Overdue");
    expect(HOLD_ALERT_TEXT.unbacked).toBe("No held rooms back this deadline");
    expect(HOLD_ALERT_TEXT.mismatch).toBe("Stored deadline differs from held-room deadline");
  });
});

describe("holdDeadlineAlertFromHolds — derives the binding minimum itself", () => {
  const H = (over: Partial<Hold>): Hold => ({ confirmed: false, release_date: null, rooms: 5, ...over });
  it("held rows bind; requested/released/cancelled rows never do", () => {
    const holds = [
      H({ status: "held", release_date: "2026-08-06" }),
      H({ status: "requested", release_date: "2026-07-29" }),
      H({ status: "released", release_date: "2026-07-01" }),
      H({ status: "cancelled", release_date: "2026-07-02" }),
    ];
    const a = holdDeadlineAlertFromHolds("option", "2026-08-06", holds, TODAY);
    expect(a.derivedDate).toBe("2026-08-06");
    expect(a.issue).toBe("none");
  });
  it("legacy confirmed=true rows without a status still bind (0078 back-compat)", () => {
    const a = holdDeadlineAlertFromHolds("option", null, [H({ confirmed: true, release_date: "2026-08-01" })], TODAY);
    expect(a.derivedDate).toBe("2026-08-01");
  });
  it("the MIN of several binding dates wins", () => {
    const holds = [H({ status: "held", release_date: "2026-08-09" }), H({ status: "held", release_date: "2026-08-03" })];
    expect(holdDeadlineAlertFromHolds("option", "2026-08-03", holds, TODAY).derivedDate).toBe("2026-08-03");
  });
  it("no binding dates → derived null → a stored-only deadline reads as unbacked", () => {
    const holds = [H({ status: "requested", release_date: "2026-08-01" })];
    expect(holdDeadlineAlertFromHolds("option", "2026-08-03", holds, TODAY).issue).toBe("unbacked");
  });
});

describe("holdAlertFlags — chips for an attention column", () => {
  it("overdue + mismatch: red clock chip first, then the amber truth chip, exact words", () => {
    expect(holdAlertFlags(holdDeadlineAlert("option", "2026-08-20", "2026-07-25", TODAY))).toEqual([
      { level: "red", text: "⏰ release overdue 3d" },
      { level: "amber", text: "Stored deadline differs from held-room deadline" },
    ]);
  });
  it("due_soon + unbacked: two amber chips", () => {
    expect(holdAlertFlags(holdDeadlineAlert("option", "2026-07-30", null, TODAY))).toEqual([
      { level: "amber", text: "⏰ release 2d" },
      { level: "amber", text: "No held rooms back this deadline" },
    ]);
  });
  it("calm backed deadline: no chips at all", () => {
    expect(holdAlertFlags(holdDeadlineAlert("option", "2026-09-01", "2026-09-01", TODAY))).toEqual([]);
  });
  it("non-option reservation: no chips", () => {
    expect(holdAlertFlags(holdDeadlineAlert("confirmed", "2026-07-01", null, TODAY))).toEqual([]);
  });
});
