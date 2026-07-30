// S3e-3 — the hotel-hold display vocabulary, tested as PURE data.
// Two jobs. (1) Every word an operator reads on a hold line is fixed in ONE place, so the table,
// the confirmations and these tests cannot drift apart — and the picker can never offer a value the
// server would refuse. (2) The module CLASSIFIES and never acts: an overdue hold is DESCRIBED, never
// released and never cancelled. The owner rule "an expired deadline waits for a person" is kept here
// by the plainest means available — there is nothing in this module to call.
import { describe, it, expect } from "vitest";
import {
  HOLD_ROOM_TYPE_LABELS, HOLD_ROOM_TYPE_OPTIONS, HOLD_DEFAULT_ROOM_TYPE,
  holdRoomTypeLabel, holdRoomTypeValue,
  HOLD_STATUS_LABELS, HOLD_STATUS_TONES, holdStatusOf, holdStatusLabel, holdStatusTone,
  HOLD_DUE_SOON_DAYS, holdDeadlineStatus, holdRoomsCaption, heldRooms, holdBinds, holdNamesDeadline,
  HOLD_ROOMS_MIN, readRoomsInput,
} from "./holdDisplay";
import { HOLD_ROOM_TYPES, HOLD_STATUSES, parseRoomType } from "./holdGuards";
import { optionReleaseStatus } from "./option";
import { holdDeadlineAlert } from "./holdAlerts";
import {
  heldRooms as heldRoomsSource, holdBinds as holdBindsSource,
  holdNamesDeadline as holdNamesDeadlineSource, type Hold,
} from "./holds";

// `rooms: 1`, not 0. HOLD-SEED-0-ROOMS[A] made the per-hold clock gate on holdNamesDeadline —
// binding AND still standing on rooms — so a fixture that held nothing would silence every clock
// assertion below and pass for the wrong reason. A hold under test holds a room unless it says
// otherwise; the zero case is exercised deliberately, by name, further down.
const hold = (o: Partial<Hold> = {}): Hold => ({ confirmed: false, release_date: null, rooms: 1, ...o });
const TODAY = "2026-07-09";

describe("hold room types — the words an operator says to a hotel", () => {
  it("offers exactly the six agreed words, in the 0078 order", () => {
    expect(HOLD_ROOM_TYPE_OPTIONS.map((o) => o.label)).toEqual(["SNG", "DBL", "TWN", "DBL+EXB", "TRPL", "Other"]);
    expect(HOLD_ROOM_TYPE_OPTIONS.map((o) => o.value)).toEqual([...HOLD_ROOM_TYPES]);
  });
  it("never offers a value the server would refuse", () => {
    for (const o of HOLD_ROOM_TYPE_OPTIONS) expect(parseRoomType(o.value)).toBe(o.value);
  });
  it("no two room types read the same on screen", () => {
    expect(new Set(Object.values(HOLD_ROOM_TYPE_LABELS)).size).toBe(HOLD_ROOM_TYPES.length);
  });
  it("blank or absent reads as the default, not as an empty cell", () => {
    expect(HOLD_DEFAULT_ROOM_TYPE).toBe("other");
    for (const blank of ["", "   ", null, undefined]) expect(holdRoomTypeLabel(blank)).toBe("Other");
  });
  it("stored values are read case-insensitively and trimmed", () => {
    expect(holdRoomTypeLabel(" DBL_EXB ")).toBe("DBL+EXB");
    expect(holdRoomTypeValue(" TWN ")).toBe("twn");
  });
  it("an UNKNOWN stored value stays VISIBLE as a label — odd data is never hidden as Other", () => {
    expect(holdRoomTypeLabel("suite")).toBe("suite");
    expect(holdRoomTypeLabel(" quad ")).toBe("quad");
  });
  it("…but a PICKER always stands on something the server accepts", () => {
    for (const odd of ["suite", "quad", "", null, undefined, 7]) expect(holdRoomTypeValue(odd)).toBe("other");
    for (const v of HOLD_ROOM_TYPES) expect(holdRoomTypeValue(v)).toBe(v);
  });
});

describe("hold statuses — one word per state", () => {
  it("shows exactly the four agreed words, in lifecycle order", () => {
    expect(HOLD_STATUSES.map((s) => HOLD_STATUS_LABELS[s]))
      .toEqual(["Requested / Waiting", "Held", "Released", "Cancelled"]);
    expect(Object.keys(HOLD_STATUS_LABELS)).toEqual([...HOLD_STATUSES]);
    expect(Object.keys(HOLD_STATUS_TONES)).toEqual([...HOLD_STATUSES]);
  });
  it("status is the source of truth — the legacy tick never overrides it", () => {
    expect(holdStatusOf({ status: "held", confirmed: false })).toBe("held");
    expect(holdStatusOf({ status: "requested", confirmed: true })).toBe("requested");
    expect(holdStatusOf({ status: "cancelled", confirmed: true })).toBe("cancelled");
  });
  it("a legacy row with no status is read from the tick", () => {
    expect(holdStatusOf({ status: null, confirmed: true })).toBe("held");
    expect(holdStatusOf({ status: null, confirmed: false })).toBe("requested");
    expect(holdStatusOf({ status: undefined, confirmed: true })).toBe("held");
  });
  it("an unrecognised status falls back to the tick, never to a made-up state", () => {
    expect(holdStatusOf({ status: "pending", confirmed: true })).toBe("held");
    expect(holdStatusOf({ status: " HELD ", confirmed: false })).toBe("held");
    expect(holdStatusLabel({ status: "", confirmed: false })).toBe("Requested / Waiting");
  });
  it("closed lines share ONE tone, so they read as history at a glance", () => {
    expect(holdStatusTone(hold({ status: "released" }))).toBe("closed");
    expect(holdStatusTone(hold({ status: "cancelled" }))).toBe("closed");
    expect(holdStatusTone(hold({ status: "held" }))).toBe("held");
    expect(holdStatusTone(hold({ status: "requested" }))).toBe("waiting");
  });
});

describe("per-hold deadline — truthful, and a WARNING only", () => {
  it("only a BINDING hold has a clock — waiting/released/cancelled rows hold no rooms", () => {
    for (const s of ["requested", "released", "cancelled"])
      expect(holdDeadlineStatus("option", hold({ status: s, release_date: "2026-01-01" }), TODAY).state).toBe("none");
    expect(holdDeadlineStatus("option", hold({ status: "released", confirmed: true, release_date: "2026-01-01" }), TODAY).state).toBe("none");
  });
  it("a binding hold with NO date has no clock either — no date is invented", () => {
    expect(holdDeadlineStatus("option", hold({ status: "held", release_date: null }), TODAY))
      .toEqual({ state: "none", daysLeft: null });
  });
  it("counts the days for a held hold, and for a legacy confirmed one", () => {
    expect(holdDeadlineStatus("option", hold({ status: "held", release_date: "2026-07-08" }), TODAY))
      .toEqual({ state: "overdue", daysLeft: -1 });
    expect(holdDeadlineStatus("option", hold({ confirmed: true, release_date: "2026-07-08" }), TODAY).state).toBe("overdue");
  });
  it("the warning window is four days, and it opens on the day itself", () => {
    expect(HOLD_DUE_SOON_DAYS).toBe(4);
    expect(holdDeadlineStatus("option", hold({ status: "held", release_date: "2026-07-09" }), TODAY)).toEqual({ state: "due_soon", daysLeft: 0 });
    expect(holdDeadlineStatus("option", hold({ status: "held", release_date: "2026-07-13" }), TODAY)).toEqual({ state: "due_soon", daysLeft: 4 });
    expect(holdDeadlineStatus("option", hold({ status: "held", release_date: "2026-07-14" }), TODAY)).toEqual({ state: "ok", daysLeft: 5 });
    expect(holdDeadlineStatus("option", hold({ status: "held", release_date: "2026-07-14" }), TODAY, 6).state).toBe("due_soon");
  });
  it("never disagrees with the reservation-level clock by a day", () => {
    for (const d of ["2026-07-01", "2026-07-09", "2026-07-13", "2026-07-14", "2026-09-30"])
      expect(holdDeadlineStatus("option", hold({ status: "held", release_date: d }), TODAY))
        .toEqual(optionReleaseStatus("option", d, TODAY));
  });
  it("the clock belongs to the OPTION — it goes quiet the moment the reservation leaves it", () => {
    // A booking that is already confirmed owns its rooms: the release date on the hold is spent
    // history, not a countdown. A cancelled or archived one is history outright. Counting days in
    // either case put "⛔ Overdue by 2 016 day(s)" on a line whose reservation-level chips — which
    // apply this very rule one level up — say nothing at all.
    const held = hold({ status: "held", release_date: "2020-01-01" });
    // S3e-4b, owner 2026-07-29 — DECISION REVERSED for `confirmed`/`in_operation`. They used to sit
    // in the silent list on the reasoning quoted above ("a confirmed booking owns its rooms"). The
    // owner overruled it: a confirmed group often still holds a block whose rooms carry a real
    // release date. Closed statuses are unchanged — those really are history.
    // in_operation joins the silent list for a different reason (2nd owner ruling 2026-07-29): the
    // tour is under way, so the release date is behind us and there is nothing left to release.
    for (const s of ["completed", "cancelled", "archived", "in_operation", "quote", ""])
      expect(holdDeadlineStatus(s, held, TODAY), s).toEqual({ state: "none", daysLeft: null });
    for (const s of ["option", "confirmed"])
      expect(holdDeadlineStatus(s, held, TODAY, undefined, "2026-09-01").state, s).toBe("overdue");
    // …and a CONFIRMED booking whose tour has already begun goes quiet as well
    expect(holdDeadlineStatus("confirmed", held, TODAY, undefined, "2026-07-01"))
      .toEqual({ state: "none", daysLeft: null });
  });
  it("it is the SAME clock as the reservation's for EVERY status — not a copy of the rule", () => {
    // Passed straight through, so the two surfaces cannot be taught different rules later.
    // S3e-4b: the shared source of truth is now the reservation-level classifier (its status gate
    // was widened), so this compares against holdDeadlineAlert rather than the option-only helper.
    for (const s of ["option", "confirmed", "in_operation", "completed", "cancelled", "archived", "quote"])
      expect(holdDeadlineStatus(s, hold({ status: "held", release_date: "2026-07-13" }), TODAY), s)
        .toEqual(holdDeadlineAlert(s, "2026-07-13", "2026-07-13", TODAY).clock);
  });
});

describe("NO AUTO-CANCEL — the vocabulary describes, it never acts", () => {
  it("an overdue hold is left exactly as it was", () => {
    const overdue = Object.freeze(hold({ status: "held", confirmed: true, release_date: "2020-01-01", rooms: 12 }));
    const before = JSON.stringify(overdue);
    expect(holdDeadlineStatus("option", overdue, TODAY).state).toBe("overdue");
    expect(holdStatusOf(overdue)).toBe("held");
    expect(holdBinds(overdue)).toBe(true);
    expect(holdRoomsCaption(overdue)).toBe(null);
    expect(JSON.stringify(overdue)).toBe(before);
  });
  it("expiry alone changes nothing a person has not changed", () => {
    const h = hold({ status: "held", confirmed: true, release_date: "2020-01-01", rooms: 5 });
    holdDeadlineStatus("option", h, TODAY);
    expect(h.status).toBe("held");
    expect(heldRooms(h)).toBe(5);
  });
});

describe("rooms given back — said once, and only where it is true", () => {
  it("says nothing when nothing was given back", () => {
    expect(holdRoomsCaption(hold({ status: "held", rooms: 10 }))).toBe(null);
    expect(holdRoomsCaption(hold({ status: "held", rooms: 10, rooms_released: 0 }))).toBe(null);
    expect(holdRoomsCaption(hold({ status: "held", rooms: 10, rooms_released: -3 }))).toBe(null);
  });
  it("a hold that still binds reports what is LEFT as well as what went back", () => {
    expect(holdRoomsCaption(hold({ status: "held", rooms: 10, rooms_released: 3 })))
      .toBe("7 of 10 still held · 3 given back");
  });
  it("a closed hold is never described as 'still held', whatever its own count says", () => {
    expect(holdRoomsCaption(hold({ status: "released", rooms: 10, rooms_released: 10 }))).toBe("10 of 10 given back");
    expect(holdRoomsCaption(hold({ status: "cancelled", confirmed: true, rooms: 8, rooms_released: 2 }))).toBe("2 of 8 given back");
  });
  it("re-exports the ONE reading of binds/namesDeadline/heldRooms — the screen cannot drift", () => {
    // Identity, not equivalence: the screen must call the SAME functions the deadline calls.
    // holdNamesDeadline joined this list in HOLD-SEED-0-ROOMS[A] — it is the reading every DATE and
    // CLOCK on a hold must use, and pinning it here is what stops a screen quietly reverting to
    // holdBinds and counting down on rooms nobody holds.
    expect(holdBinds).toBe(holdBindsSource);
    expect(holdNamesDeadline).toBe(holdNamesDeadlineSource);
    expect(heldRooms).toBe(heldRoomsSource);
  });
});

// The rooms box was the one place on the hold screen where NOT answering was read as an answer.
// `parseInt(x) || 0` turned an empty field into a deliberate-looking 0, so pressing Add created a
// hold that held nothing, and tabbing out of a cleared cell handed a standing allotment back.
// These are the words and the refusals that replace that guess.
describe("reading a rooms box — an empty answer is not the number nought", () => {
  it("blank on a NEW hold refuses, and says plainly that nothing was created", () => {
    for (const raw of ["", "   ", "\t", null, undefined]) {
      const got = readRoomsInput(raw);
      expect(got.rooms, JSON.stringify(raw)).toBe(null);
      expect(got.problem, JSON.stringify(raw))
        .toBe("Rooms is empty — type how many rooms, at least 1. The hold was not created.");
    }
  });

  it("blank on an EXISTING hold refuses, and names the number still standing there", () => {
    // Saying only "nothing was saved" leaves an operator wondering what the line is worth now. The
    // number they can go and read off the row is the one thing that makes the refusal safe to trust.
    expect(readRoomsInput("", 6)).toEqual({
      rooms: null,
      problem: "Rooms is empty — type how many rooms, at least 1. Nothing was saved — the hold still has 6.",
    });
    // …including on a 0-room draft row, which is described honestly rather than quietly "corrected".
    expect(readRoomsInput("", 0).problem).toContain("the hold still has 0.");
    expect(readRoomsInput(" ", 20).problem).toContain("the hold still has 20.");
  });

  it("zero is refused in words of its own — it is not a small hold, it is no hold", () => {
    expect(HOLD_ROOMS_MIN).toBe(1);
    expect(readRoomsInput("0").problem).toBe("A hold needs at least 1 room. The hold was not created.");
    expect(readRoomsInput("00", 4).problem)
      .toBe("A hold needs at least 1 room. Nothing was saved — the hold still has 4.");
    expect(readRoomsInput("0", 4).rooms).toBe(null);
  });

  it("anything that is not a whole count is refused — never rounded, truncated or part-read", () => {
    // "3 rooms" used to come back as 3, which is the most dangerous kind of wrong: it looks right.
    for (const raw of ["abc", "3 rooms", "3.5", "3,5", "-2", "+2", "1e3", "1,000", "２", "99999999999999999999"])
      expect(readRoomsInput(raw), raw).toEqual({
        rooms: null,
        problem: "Rooms must be a whole number, at least 1. The hold was not created.",
      });
  });

  it("1 and above still reads normally — the fix refuses guesses, not operators", () => {
    expect(readRoomsInput("1")).toEqual({ rooms: 1, problem: null });
    expect(readRoomsInput("7")).toEqual({ rooms: 7, problem: null });
    expect(readRoomsInput("250")).toEqual({ rooms: 250, problem: null });
    expect(readRoomsInput(" 12 ")).toEqual({ rooms: 12, problem: null });
    expect(readRoomsInput("007")).toEqual({ rooms: 7, problem: null });
    expect(readRoomsInput(25)).toEqual({ rooms: 25, problem: null });
    // the number standing on the row never changes how a NEW value is read
    expect(readRoomsInput("3", 9)).toEqual({ rooms: 3, problem: null });
    expect(readRoomsInput("3", 0)).toEqual({ rooms: 3, problem: null });
  });

  it("a count and a refusal are never both, so a caller cannot use a refused box", () => {
    for (const raw of ["", " ", "0", "x", "1", "5", "3.5", null])
      expect(readRoomsInput(raw, 2).rooms === null, JSON.stringify(raw))
        .toBe(readRoomsInput(raw, 2).problem !== null);
  });

  it("classifies only — reading a box neither saves, releases nor touches a hold", () => {
    const h = Object.freeze(hold({ status: "held", confirmed: true, rooms: 9 }));
    const before = JSON.stringify(h);
    readRoomsInput("", h.rooms);
    readRoomsInput("0", h.rooms);
    expect(JSON.stringify(h)).toBe(before);
    expect(heldRooms(h)).toBe(9);
  });
});

// ── HOLD-SEED-0-ROOMS[A] — the row clock goes quiet when the row holds nothing ────────────────
// The reservation-level deadline stopped taking its date from a zero-room hold; the per-hold chip
// has to go quiet on exactly the same rows, or one screen shows "⛔ Overdue" two lines under
// "no release deadline set". These pin that the two now move together.
describe("HOLD-SEED-0-ROOMS: no rooms held, no countdown shown", () => {
  const PAST = "2020-01-01";

  it("a 'held' row standing on zero rooms gets no clock, however overdue its date looks", () => {
    expect(holdDeadlineStatus("option", hold({ status: "held", release_date: PAST, rooms: 0 }), TODAY))
      .toEqual({ state: "none", daysLeft: null });
    // legacy shape — confirmed boolean, no status
    expect(holdDeadlineStatus("option", hold({ confirmed: true, release_date: PAST, rooms: 0 }), TODAY))
      .toEqual({ state: "none", daysLeft: null });
  });

  it("an allotment released down to nothing stops counting, status notwithstanding", () => {
    const emptied = hold({ status: "held", release_date: PAST, rooms: 20, rooms_released: 20 });
    expect(holdDeadlineStatus("option", emptied, TODAY)).toEqual({ state: "none", daysLeft: null });
    // one room still standing keeps the clock running — the rule is "nothing held", not
    // "something was given back"
    const almost = hold({ status: "held", release_date: PAST, rooms: 20, rooms_released: 19 });
    expect(holdDeadlineStatus("option", almost, TODAY).state).toBe("overdue");
  });

  it("the row and the reservation deadline agree — same reading, both quiet together", () => {
    const empty = hold({ status: "held", release_date: PAST, rooms: 0 });
    expect(holdNamesDeadline(empty)).toBe(false);
    expect(holdDeadlineStatus("option", empty, TODAY).state).toBe("none");
    // …and the lifecycle answer is deliberately UNCHANGED, so the authorization guards that read
    // holdBinds with a placeholder room count keep working. See holds.test.ts for the full pin.
    expect(holdBinds(empty)).toBe(true);
  });

  it("a row that still holds rooms is untouched by any of this", () => {
    expect(holdDeadlineStatus("option", hold({ status: "held", release_date: PAST, rooms: 3 }), TODAY).state)
      .toBe("overdue");
  });
});
