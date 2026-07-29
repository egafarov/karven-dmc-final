import { describe, it, expect } from "vitest";
import {
  buildHoldsBoard, filterHoldsBoard, holdOnClosedReservation, CLOSED_RES_STATUSES,
  type HoldsBoardHold, type HoldsBoardReservation,
} from "./holdsBoard";

const TODAY = "2026-07-28";
const OFFICES = new Map([["o-az", "AZ"], ["o-ge", "GE"]]);

const RES: HoldsBoardReservation[] = [
  { id: "r1", code: "R-1", title: "Baku group", partner_name: "ALPHA", status: "option", office_id: "o-az" },
  { id: "r2", code: "R-2", title: "Tbilisi group", partner_name: "BETA", status: "confirmed", office_id: "o-ge" },
  { id: "r3", code: "R-3", title: "Dead tour", partner_name: "GAMMA", status: "cancelled", office_id: "o-az" },
];

const H = (over: Partial<HoldsBoardHold>): HoldsBoardHold => ({
  id: "h1", reservation_id: "r1", confirmed: false, release_date: null, rooms: 5,
  status: "held", hotel_name: "Wyndham", room_type: "dbl", ...over,
});

describe("buildHoldsBoard — join, classify, drop what RLS hid", () => {
  it("joins reservation fields and office code onto the hold line", () => {
    const [row] = buildHoldsBoard([H({ release_date: "2026-08-10" })], RES, OFFICES, TODAY);
    expect(row).toMatchObject({
      code: "R-1", partner: "ALPHA", resStatus: "option", hotel: "Wyndham",
      roomTypeLabel: "DBL", rooms: 5, holdState: "held", officeCode: "AZ",
    });
  });
  it("drops released/cancelled lines and lines whose reservation is not visible", () => {
    const rows = buildHoldsBoard([
      H({ id: "a", status: "released" }),
      H({ id: "b", status: "cancelled" }),
      H({ id: "c", reservation_id: "r-hidden" }),
      H({ id: "d" }),
    ], RES, OFFICES, TODAY);
    expect(rows.map((r) => r.holdId)).toEqual(["d"]);
  });
  it("held rooms are net of released; requested rooms are the asked count", () => {
    const rows = buildHoldsBoard([
      H({ id: "a", rooms: 10, rooms_released: 4 }),
      H({ id: "b", rooms: 7, status: "requested" }),
    ], RES, OFFICES, TODAY);
    const byId = Object.fromEntries(rows.map((r) => [r.holdId, r]));
    expect(byId["a"].rooms).toBe(6);
    expect(byId["b"].rooms).toBe(7);
    expect(byId["b"].holdState).toBe("requested");
  });
  it("legacy confirmed=true with no status counts as held (0078 back-compat)", () => {
    const [row] = buildHoldsBoard([H({ status: null, confirmed: true })], RES, OFFICES, TODAY);
    expect(row.holdState).toBe("held");
  });
  it("the clock runs for LIVE reservations and only on binding dated lines", () => {
    const rows = buildHoldsBoard([
      H({ id: "opt", release_date: "2026-07-25" }),
      H({ id: "conf", reservation_id: "r2", release_date: "2026-07-25" }),
      H({ id: "wait", status: "requested", release_date: "2026-07-25" }),
    ], RES, OFFICES, TODAY);
    const byId = Object.fromEntries(rows.map((r) => [r.holdId, r]));
    // S3e-4b, owner 2026-07-29 — DECISION REVERSED: a CONFIRMED reservation's hold now runs the
    // clock too (r2 is confirmed). What has NOT changed is the other half of the rule — a Waiting
    // line binds nothing, so it never counts down whatever its reservation status is.
    expect(byId["opt"].clock.state).toBe("overdue");
    expect(byId["conf"].clock.state).toBe("overdue");
    expect(byId["wait"].clock.state).toBe("none");
  });
  it("a still-HELD line on a cancelled reservation is KEPT and flagged suspect", () => {
    const rows = buildHoldsBoard([H({ reservation_id: "r3" })], RES, OFFICES, TODAY);
    expect(rows).toHaveLength(1);
    expect(holdOnClosedReservation(rows[0])).toBe(true);
    expect(CLOSED_RES_STATUSES).toEqual(["completed", "cancelled", "archived"]);
  });
  it("a WAITING ask on a closed reservation is NOT flagged as held — it holds nothing", () => {
    const rows = buildHoldsBoard([H({ reservation_id: "r3", status: "requested" })], RES, OFFICES, TODAY);
    expect(holdOnClosedReservation(rows[0])).toBe(false);
  });
  it("no-deadline flag: ONLY a held, dateless line on a LIVE reservation — the riskiest unknown", () => {
    const rows = buildHoldsBoard([
      H({ id: "risky" }),                                        // held, option, no date
      H({ id: "asked", status: "requested" }),                   // waiting binds nothing
      H({ id: "ours", reservation_id: "r2" }),                   // confirmed reservation, held, no date
      H({ id: "dated", release_date: "2026-08-10" }),
    ], RES, OFFICES, TODAY);
    const byId = Object.fromEntries(rows.map((r) => [r.holdId, r]));
    expect(byId["risky"].noDeadline).toBe(true);
    expect(byId["asked"].noDeadline).toBe(false);
    // S3e-4b: "held with nobody writing down until when" is just as blind on a confirmed group as
    // on an option, so this row is now flagged too (it used to be excluded as "rooms are ours").
    expect(byId["ours"].noDeadline).toBe(true);
    expect(byId["dated"].noDeadline).toBe(false);
  });
  it("urgency sort: overdue first, then the dateless held-on-option unknowns, then due soon, then dated", () => {
    const rows = buildHoldsBoard([
      H({ id: "undated" }),
      H({ id: "far", release_date: "2026-09-20" }),
      H({ id: "soon", release_date: "2026-07-30" }),
      H({ id: "over1", release_date: "2026-07-27" }),
      H({ id: "over9", release_date: "2026-07-19" }),
    ], RES, OFFICES, TODAY);
    expect(rows.map((r) => r.holdId)).toEqual(["over9", "over1", "undated", "soon", "far"]);
  });
  it("blank hotel and missing office read as placeholders, never as invented data", () => {
    const [row] = buildHoldsBoard(
      [H({ hotel_name: " ", reservation_id: "r1" })],
      [{ ...RES[0], office_id: null }], OFFICES, TODAY,
    );
    expect(row.hotel).toBe("Hotel not named");
    expect(row.officeCode).toBe("—");
  });
});

describe("filterHoldsBoard — the chips the screen offers", () => {
  const rows = buildHoldsBoard([
    H({ id: "a", release_date: "2026-07-20" }),
    H({ id: "b", release_date: "2026-07-30" }),
    H({ id: "c", status: "requested", hotel_name: "Episode" }),
    H({ id: "d", reservation_id: "r2" }),
  ], RES, OFFICES, TODAY);
  const F = (over: Partial<Parameters<typeof filterHoldsBoard>[1]>) =>
    filterHoldsBoard(rows, { view: "all", office: "", q: "", ...over });
  it("view: overdue / due_soon / no_deadline / held / requested", () => {
    expect(F({ view: "overdue" }).map((r) => r.holdId)).toEqual(["a"]);
    expect(F({ view: "due_soon" }).map((r) => r.holdId)).toEqual(["b"]);
    // "d" is held on the CONFIRMED reservation r2 with no release date — S3e-4b makes that a
    // no-deadline row (it used to be excluded because the reservation was not on option).
    expect(F({ view: "no_deadline" }).map((r) => r.holdId)).toEqual(["d"]);
    expect(F({ view: "held" }).map((r) => r.holdId).sort()).toEqual(["a", "b", "d"]);
    expect(F({ view: "requested" }).map((r) => r.holdId)).toEqual(["c"]);
  });
  it("view no_deadline isolates the dateless held-on-option lines", () => {
    const withRisky = buildHoldsBoard([H({ id: "risky" }), H({ id: "dated", release_date: "2026-08-10" })], RES, OFFICES, TODAY);
    expect(filterHoldsBoard(withRisky, { view: "no_deadline", office: "", q: "" }).map((r) => r.holdId)).toEqual(["risky"]);
  });
  it("office filter works on office CODE", () => {
    expect(F({ office: "GE" }).map((r) => r.holdId)).toEqual(["d"]);
  });
  it("text filter matches code, partner, hotel and title, case-insensitively", () => {
    expect(F({ q: "episode" }).map((r) => r.holdId)).toEqual(["c"]);
    expect(F({ q: "beta" }).map((r) => r.holdId)).toEqual(["d"]);
    expect(F({ q: "r-1" }).length).toBe(3);
  });
});
