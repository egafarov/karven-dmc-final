/**
 * S3e-2 — tests for the application-level hotel-hold guards.
 * Pure unit tests: no DB, no staging, no network. They pin (a) the owner-accepted role matrix,
 * (b) per-field privilege classification, (c) input validation mirroring the 0078 CHECKs,
 * (d) the default release deadline, and (e) the CONTAINMENT proof that the app layer is never
 * looser than the live DB manage scope — i.e. that these guards are FORWARD-COMPATIBLE with the
 * deferred migration 0079 and break no role that works today. That proof is NOT a reason to skip
 * 0079: the live policy is FOR ALL with no role gate, so every write refused here is still
 * reachable by calling PostgREST directly. 0079 remains REQUIRED.
 */
import { describe, it, expect } from "vitest";
import {
  HOLD_ACTIONS, HOLD_ACTION_ROLES, HOLD_ACTION_LABELS, HOLD_READ_ONLY_ROLES, HOLD_INACTIVE_STATUSES,
  isHoldClosed, assertHoldNotClosed,
  HOLD_ROOM_TYPES, HOLD_STATUSES, HOLD_DEFAULT_ROOM_TYPE, HOLD_DEFAULT_STATUS,
  HOLD_FIELD_ACTIONS, HOLD_UPDATABLE_FIELDS, HOLD_DEFAULT_RELEASE_LEAD_DAYS,
  HOLD_NO_NAME_PLACEHOLDER, HOLD_HOTEL_NAME_MAX,
  canHoldAction, assertHoldAction, statusAction, roomsChangeAction, requiredHoldActions, assertHoldPatchAllowed,
  unholdAction, assertHoldNotUnheld, type HoldRowState,
  HOLD_CONFIRM_NEEDS_ROOMS, patchConfirmsHold, roomsAfterPatch, assertHoldRoomsBeforeConfirm,
  requiredCreateActions, assertHoldCreateAllowed,
  parseHoldDate, parseRoomType, parseHoldStatus, parseRooms, parseRoomsReleased,
  parseStayDates, parseHotelName, shiftDate, defaultReleaseDate, resolveCreateReleaseDate,
  createReleaseAnchor,
  type HoldAction,
} from "./holdGuards";
import { ALL_ROLES } from "../auth/capabilities";
import { canAccessOffice, canManageOffice } from "../auth/officeScope";
import { F1_MATRIX, F1_USERS, F1_OFFICES, F1_OFFICE_IDS } from "../auth/officeScopeFixtures";

const CREATE_EDIT = ["admin", "master", "supervisor", "regular"];
const SUPERVISOR_UP = ["admin", "master", "supervisor"];
const ADMIN_MASTER = ["admin", "master"];

describe("owner-accepted role matrix", () => {
  it("create/edit = Regular and above; extend/release/cancel = Supervisor and above; delete = Admin/Master", () => {
    expect([...HOLD_ACTION_ROLES.create].sort()).toEqual([...CREATE_EDIT].sort());
    expect([...HOLD_ACTION_ROLES.edit].sort()).toEqual([...CREATE_EDIT].sort());
    for (const a of ["extend", "release", "cancel"] as const)
      expect([...HOLD_ACTION_ROLES[a]].sort(), a).toEqual([...SUPERVISOR_UP].sort());
    expect([...HOLD_ACTION_ROLES.delete].sort()).toEqual([...ADMIN_MASTER].sort());
  });

  it("FINANCE is read-only for holds — it may perform no hold action at all", () => {
    expect([...HOLD_READ_ONLY_ROLES]).toEqual(["finance"]);
    for (const a of HOLD_ACTIONS) {
      expect(canHoldAction("finance", a), a).toBe(false);
      expect(() => assertHoldAction("finance", a), a).toThrow("Finance is read-only for hotel holds.");
    }
  });

  it("every action names only known roles, and every role is a known app role", () => {
    for (const a of HOLD_ACTIONS)
      for (const r of HOLD_ACTION_ROLES[a])
        expect(ALL_ROLES as readonly string[], `${a}:${r}`).toContain(r);
  });

  it("unknown / missing roles can do nothing", () => {
    for (const role of [null, undefined, "", "guest", "ADMIN"])
      for (const a of HOLD_ACTIONS) expect(canHoldAction(role, a), `${String(role)}:${a}`).toBe(false);
  });

  it("denial messages name the allowed roles and the action", () => {
    expect(() => assertHoldAction("regular", "extend")).toThrow(
      "Only Admin/Master/Supervisor can change a hold release deadline.");
    expect(() => assertHoldAction("supervisor", "delete")).toThrow(
      "Only Admin/Master can permanently delete hotel holds.");
    for (const a of HOLD_ACTIONS) expect(HOLD_ACTION_LABELS[a], a).toMatch(/\S/);
  });

  it("admin and master may do everything; regular is blocked exactly on extend/release/cancel/delete", () => {
    for (const a of HOLD_ACTIONS) {
      expect(canHoldAction("admin", a), a).toBe(true);
      expect(canHoldAction("master", a), a).toBe(true);
    }
    for (const a of ["create", "edit"] as const) expect(() => assertHoldAction("regular", a)).not.toThrow();
    for (const a of ["extend", "release", "cancel", "delete"] as const)
      expect(() => assertHoldAction("regular", a), a).toThrow(/^Only /);
    expect(() => assertHoldAction("supervisor", "release")).not.toThrow();
  });
});

describe("per-field privilege classification (a patch is not one privilege)", () => {
  it("moving a deadline needs EXTEND and giving rooms back needs RELEASE, even inside an edit", () => {
    expect(HOLD_FIELD_ACTIONS.release_date).toBe("extend");
    expect(HOLD_FIELD_ACTIONS.rooms_released).toBe("release");
    for (const f of ["hotel_name", "supplier_id", "rooms", "note", "room_type", "check_in", "check_out", "confirmed"])
      expect(HOLD_FIELD_ACTIONS[f], f).toBe("edit");
  });

  it("the updatable allowlist is exactly the 0078 + legacy hold columns (no id/tenant/office/audit)", () => {
    expect([...HOLD_UPDATABLE_FIELDS]).toEqual([
      "check_in", "check_out", "confirmed", "hotel_name", "note", "release_date",
      "room_type", "rooms", "rooms_released", "status", "supplier_id",
    ]);
    for (const forbidden of ["id", "tenant_id", "office_id", "reservation_id", "created_by", "created_at", "updated_by", "updated_at"])
      expect(HOLD_UPDATABLE_FIELDS, forbidden).not.toContain(forbidden);
  });

  it("status transitions map to the right privilege", () => {
    expect(statusAction("released")).toBe("release");
    expect(statusAction("cancelled")).toBe("cancel");
    expect(statusAction("held")).toBe("edit");
    expect(statusAction("requested")).toBe("edit");
  });

  it("requiredHoldActions collects every right a patch needs and ignores unknown keys", () => {
    expect(requiredHoldActions({ rooms: 3 })).toEqual(["edit"]);
    expect(requiredHoldActions({ rooms: 3, release_date: "2026-08-01" })).toEqual(["edit", "extend"]);
    expect(requiredHoldActions({ status: "cancelled" })).toEqual(["cancel"]);
    expect(requiredHoldActions({ rooms_released: 2, note: "x" })).toEqual(["release", "edit"]);
    expect(requiredHoldActions({ tenant_id: "x", id: "y" })).toEqual([]);
  });

  it("a regular may edit rooms but NOT slip a deadline change into the same patch", () => {
    expect(() => assertHoldPatchAllowed("regular", { rooms: 4, note: "ok" })).not.toThrow();
    expect(() => assertHoldPatchAllowed("regular", { rooms: 4, release_date: "2026-09-01" }))
      .toThrow("Only Admin/Master/Supervisor can change a hold release deadline.");
    expect(() => assertHoldPatchAllowed("regular", { status: "cancelled" }))
      .toThrow("Only Admin/Master/Supervisor can cancel hotel holds.");
    // Confirming a hold ("we have the rooms") is an ordinary edit, so this guard lets it pass.
    // It is NOT a licence to re-open a released/cancelled hold: statusAction("held") cannot see
    // the row's current status, so updateHold() re-checks it and refuses unless the caller also
    // holds `release`/`cancel`. Both layers together give: regular may confirm, only Supervisor+
    // may undo a closure. The second layer is assertHoldNotClosed — tested just below.
    expect(() => assertHoldPatchAllowed("regular", { status: "held" })).not.toThrow();
    expect(() => assertHoldPatchAllowed("regular", { status: "released" }))
      .toThrow("Only Admin/Master/Supervisor can release hotel holds.");
    expect(() => assertHoldPatchAllowed("supervisor", { rooms: 4, release_date: "2026-09-01", rooms_released: 1 })).not.toThrow();
    expect(() => assertHoldPatchAllowed("finance", { note: "x" })).toThrow("Finance is read-only for hotel holds.");
  });

  it("an empty or unknown-only patch is rejected instead of silently writing nothing", () => {
    expect(() => assertHoldPatchAllowed("admin", {})).toThrow("Nothing to update on this hold.");
    expect(() => assertHoldPatchAllowed("admin", { office_id: "x" })).toThrow("Nothing to update on this hold.");
  });
});

/** THE ROOM-COUNT HOLE. `rooms` is a plain `edit` in the field matrix — correct as far as the
 *  matrix can see, because the matrix classifies a patch by the VALUE it carries and never sees the
 *  row it lands on. Consequence: a Regular could take a CONFIRMED 20-room allotment down to 0.
 *  heldRooms() then reads 0, the hotel space is effectively handed back, and the reservation has
 *  lost it — precisely the outcome `release` exists to keep at Supervisor and above, reached
 *  through a field labelled `edit`. Only a comparison against the current row can tell an allotment
 *  cut from an increase, which is why this is a separate function rather than a matrix entry. */
describe("cutting the rooms on a binding hold is a release, not an edit", () => {
  it("a CUT on a hold that BINDS claims `release`", () => {
    expect(roomsChangeAction(20, 0, true)).toBe("release");
    expect(roomsChangeAction(20, 19, true)).toBe("release");   // one room back is still space back
    expect(roomsChangeAction(1, 0, true)).toBe("release");
  });

  it("raising the count is an ordinary allotment change whatever the hold's state", () => {
    for (const binds of [true, false]) {
      expect(roomsChangeAction(0, 20, binds)).toBe("edit");
      expect(roomsChangeAction(19, 20, binds)).toBe("edit");
      expect(roomsChangeAction(20, 20, binds), "an unchanged count is not a release").toBe("edit");
    }
  });

  it("a hold that binds NOTHING cannot give space back, so any change stays an edit", () => {
    // Waiting / Released / Cancelled hold no rooms against the hotel. Charging Supervisor authority
    // to tidy the numbers on a cancelled line would be a refusal with no safety behind it.
    expect(roomsChangeAction(20, 0, false)).toBe("edit");
    expect(roomsChangeAction(20, 5, false)).toBe("edit");
  });

  it("a missing or unparseable current count is treated as 0 — never as a licence to cut", () => {
    // `Number(x) || 0` on a null/NaN row value yields 0, so `next < 0` is false and the change reads
    // as an `edit`. That is the SAFE direction: a row with no known count holds no known space, so
    // the guard must not manufacture a release refusal out of missing data. The opposite default
    // (treat unknown as huge) would block every edit on a legacy row.
    expect(roomsChangeAction(NaN, 0, true)).toBe("edit");
    expect(roomsChangeAction(undefined as unknown as number, 0, true)).toBe("edit");
    expect(roomsChangeAction(null as unknown as number, 5, true)).toBe("edit");
  });

  it("the roles it resolves to are exactly the matrix rows — no third privilege is invented", () => {
    for (const role of CREATE_EDIT) expect(canHoldAction(role, roomsChangeAction(5, 9, true)), role).toBe(true);
    // the whole point: a cut on a binding hold is refused for regular, allowed from supervisor up
    expect(canHoldAction("regular", roomsChangeAction(20, 0, true))).toBe(false);
    for (const role of SUPERVISOR_UP) expect(canHoldAction(role, roomsChangeAction(20, 0, true)), role).toBe(true);
    // finance is read-only for every hold action, cut or not
    for (const [c, n, b] of [[20, 0, true], [5, 9, false]] as const)
      expect(canHoldAction("finance", roomsChangeAction(c, n, b))).toBe(false);
  });
});

/** THE TWO-STEP LAUNDER. roomsChangeAction keeps a room CUT on a BINDING hold at Supervisor+, but
 *  it can only judge the row it is handed: un-tick "confirmed" first and that same row stops
 *  binding, so the identical 20 → 0 cut reclassifies as a plain `edit` and a Regular walks the
 *  allotment out in two individually-legal saves. The rooms rule was never wrong — nothing charged
 *  for the un-holding STEP. unholdAction prices the move OUT of `held` as the release it enables. */
describe("taking a hold out of `held` is a release/cancel, not a free edit", () => {
  const HELD: HoldRowState = { status: "held", confirmed: true };
  const LEGACY: HoldRowState = { status: null, confirmed: true };   // pre-0078 row: boolean only
  const BOUND = [HELD, LEGACY];

  it("un-holding a bound hold claims `release`; cancelling it claims `cancel`", () => {
    for (const row of BOUND) {
      const why = JSON.stringify(row);
      expect(unholdAction(row, { status: "requested" }), why).toBe("release");
      expect(unholdAction(row, { confirmed: false }), why).toBe("release");
      expect(unholdAction(row, { status: "released" }), why).toBe("release");
      expect(unholdAction(row, { status: "cancelled" }), why).toBe("cancel");
    }
  });

  it("re-confirming, or a patch that says nothing about the state, claims nothing", () => {
    for (const row of BOUND) {
      const why = JSON.stringify(row);
      expect(unholdAction(row, { status: "held" }), why).toBeNull();
      expect(unholdAction(row, { confirmed: true }), why).toBeNull();
      expect(unholdAction(row, { rooms: 5, note: "x" }), why).toBeNull();
      expect(unholdAction(row, {}), why).toBeNull();
    }
  });

  it("`status` outranks `confirmed`, exactly as normalizeHoldState writes them", () => {
    // holdActions.normalizeHoldState: when a patch carries `status`, `confirmed` is DERIVED from it
    // and the caller's own `confirmed` is ignored. The guard must read the patch the same way, or
    // {status:'cancelled', confirmed:true} would be judged a re-confirm and written as a cancel.
    expect(unholdAction(HELD, { status: "cancelled", confirmed: true })).toBe("cancel");
    expect(unholdAction(HELD, { status: "held", confirmed: false })).toBeNull();
  });

  it("a hold that binds nothing has no `held` to leave — and is still gated by value", () => {
    const UNBOUND: HoldRowState[] = [
      { status: "requested", confirmed: false },
      { status: "released", confirmed: true },      // 0078 status outranks the legacy boolean
      { status: "cancelled", confirmed: true },
      { status: null, confirmed: false },
      {},                                           // nothing known at all
    ];
    for (const row of UNBOUND)
      for (const patch of [{ status: "cancelled" }, { status: "released" }, { confirmed: false }])
        expect(unholdAction(row, patch), JSON.stringify([row, patch])).toBeNull();
    // …which is not a hole: naming released/cancelled in the patch is priced by the VALUE guard,
    // and the two are asserted together in updateHold, so the STRICTER of the pair always wins.
    expect(requiredHoldActions({ status: "cancelled" })).toEqual(["cancel"]);
    expect(requiredHoldActions({ status: "released" })).toEqual(["release"]);
  });

  it("a blank status is an `edit` by value but still a release when it un-holds a bound row", () => {
    // parseHoldStatus(blank) → 'requested' (the 0078 column default), so the value guard reads
    // {status:null} as an ordinary edit. On a row that BINDS, that same write hands the rooms back.
    expect(requiredHoldActions({ status: null })).toEqual(["edit"]);
    expect(unholdAction(HELD, { status: null })).toBe("release");
    expect(unholdAction(HELD, { status: "" })).toBe("release");
  });

  it("an unknown status is refused here too, not smuggled past the guard", () => {
    expect(() => unholdAction(HELD, { status: "expired" })).toThrow(/Unknown hold status/);
  });

  /** unholdAction reads the patch with hasOwnProperty; normalizeHoldPatch (holdActions.ts) reads it
   *  with a bare `in`. Those two disagree the moment a hold column shares a name with something on
   *  Object.prototype — the guard would see no state change while the normalizer wrote one. No
   *  column does, and a server-action payload is a plain object, so the pair cannot diverge. Pin
   *  the REASON, not the coincidence: a future column named `constructor` would break this test. */
  it("no hold column is reachable through Object.prototype, so `in` and hasOwnProperty agree", () => {
    const inherited = Object.getOwnPropertyNames(Object.prototype);
    for (const f of [...HOLD_UPDATABLE_FIELDS, "confirmed", "status"])
      expect(inherited, `column "${f}" collides with Object.prototype`).not.toContain(f);
    // JSON.parse DOES create these as own keys; neither side treats them as a state change.
    expect(unholdAction(HELD, JSON.parse('{"toString":"x","constructor":1}'))).toBeNull();
  });

  it("Regular cannot un-hold; Supervisor and above can; Finance never can", () => {
    for (const row of BOUND) {
      const why = JSON.stringify(row);
      expect(() => assertHoldNotUnheld("regular", row, { confirmed: false }), why)
        .toThrow("Only Admin/Master/Supervisor can release hotel holds.");
      expect(() => assertHoldNotUnheld("regular", row, { status: "cancelled" }), why)
        .toThrow("Only Admin/Master/Supervisor can cancel hotel holds.");
      for (const role of SUPERVISOR_UP) {
        expect(() => assertHoldNotUnheld(role, row, { confirmed: false }), role).not.toThrow();
        expect(() => assertHoldNotUnheld(role, row, { status: "cancelled" }), role).not.toThrow();
      }
      expect(() => assertHoldNotUnheld("finance", row, { confirmed: false }), why)
        .toThrow("Finance is read-only for hotel holds.");
      // an edit that leaves the hold held is nobody's release — Regular keeps working normally
      expect(() => assertHoldNotUnheld("regular", row, { rooms: 12 }), why).not.toThrow();
      expect(() => assertHoldNotUnheld("regular", row, { status: "held" }), why).not.toThrow();
    }
  });

  it("the launder is closed: step ONE now costs what step TWO always cost", () => {
    // step two, unchanged and still correct: a cut on a hold that binds nothing is a plain edit…
    expect(roomsChangeAction(20, 0, false)).toBe("edit");
    expect(canHoldAction("regular", "edit")).toBe(true);
    // …so the whole bypass lived in step one being free. It is not free any more.
    expect(unholdAction(HELD, { confirmed: false })).toBe("release");
    expect(canHoldAction("regular", "release")).toBe(false);
    // and the direct one-step cut was never available to a Regular in the first place
    expect(canHoldAction("regular", roomsChangeAction(20, 0, true))).toBe(false);
  });
});

/** THE CREATE PATH. "+ Add hold" writes the same privileged columns an edit does, so guarding it
 *  with `create` alone made it a documented way AROUND the field matrix. */
describe("creating a hold needs every right the new row claims, not just `create`", () => {
  it("a plain hold claims nothing beyond create — a suggested deadline is not an `extend`", () => {
    for (const input of [{}, { releaseDate: null }, { releaseDate: "" }, { releaseDate: "  " },
      { status: null }, { status: "" }, { releaseDate: "", status: "" }])
      expect([...requiredCreateActions(input)], JSON.stringify(input)).toEqual(["create"]);
    // …so everyone who may create, may create a plain hold
    for (const role of ["admin", "master", "supervisor", "regular"])
      expect(() => assertHoldCreateAllowed(role, {})).not.toThrow();
    expect(() => assertHoldCreateAllowed("finance", {})).toThrow("Finance is read-only for hotel holds.");
  });

  it("choosing the deadline yourself is an `extend`, exactly as it is on an edit", () => {
    expect([...requiredCreateActions({ releaseDate: "2026-08-01" })]).toEqual(["create", "extend"]);
    expect(() => assertHoldCreateAllowed("regular", { releaseDate: "2026-08-01" }))
      .toThrow("Only Admin/Master/Supervisor can change a hold release deadline.");
    for (const role of ["admin", "master", "supervisor"])
      expect(() => assertHoldCreateAllowed(role, { releaseDate: "2026-08-01" })).not.toThrow();
    // the SAME field on the SAME role must decide the same way whichever path it arrives by
    expect(requiredCreateActions({ releaseDate: "2026-08-01" })).toContain(HOLD_FIELD_ACTIONS.release_date);
  });

  it("a hold born released or cancelled needs the right that would have closed it", () => {
    expect([...requiredCreateActions({ status: "released" })]).toEqual(["create", "release"]);
    expect([...requiredCreateActions({ status: "cancelled" })]).toEqual(["create", "cancel"]);
    // …otherwise a regular could insert a row it is then locked out of by assertHoldNotClosed
    for (const s of ["released", "cancelled"])
      expect(() => assertHoldCreateAllowed("regular", { status: s })).toThrow(/Only Admin\/Master\/Supervisor/);
    // An ordinary opening status still routes through statusAction, so it claims `edit` — the same
    // right changing that column would need on an existing row. That is deliberate, not noise:
    // create and edit share one role set, so it costs a Regular nothing while keeping ONE
    // classification for the status column instead of a create-only special case that could drift.
    for (const s of ["requested", "held"])
      expect([...requiredCreateActions({ status: s })], s).toEqual(["create", "edit"]);
    for (const role of ["admin", "master", "supervisor", "regular"])
      expect(() => assertHoldCreateAllowed(role, { status: "held" }), role).not.toThrow();
    expect(() => assertHoldCreateAllowed("finance", { status: "held" }))
      .toThrow("Finance is read-only for hotel holds.");
    // an unknown status is refused outright rather than silently defaulted
    expect(() => requiredCreateActions({ status: "parked" })).toThrow('Unknown hold status "parked"');
  });

  it("claims accumulate — the role must clear every one of them", () => {
    expect([...requiredCreateActions({ releaseDate: "2026-08-01", status: "cancelled" })])
      .toEqual(["create", "extend", "cancel"]);
    for (const role of ["admin", "master", "supervisor"])
      expect(() => assertHoldCreateAllowed(role, { releaseDate: "2026-08-01", status: "cancelled" })).not.toThrow();
    expect(() => assertHoldCreateAllowed("regular", { releaseDate: "2026-08-01", status: "cancelled" })).toThrow();
    expect(() => assertHoldCreateAllowed("finance", { releaseDate: "2026-08-01" }))
      .toThrow("Finance is read-only for hotel holds.");
  });

  it("create and edit decide the same way on the same privileged values, for every role", () => {
    // The point of the fix: "+ Add hold" must not be a softer door than the edit row. Assert exact
    // agreement, and COUNT both outcomes so the loop cannot pass by never deciding anything.
    const ok = (fn: () => void) => { try { fn(); return true; } catch { return false; } };
    let allowed = 0, refused = 0;
    for (const role of ALL_ROLES) {
      for (const value of ["2026-08-01"]) {
        const agree = ok(() => assertHoldCreateAllowed(role, { releaseDate: value }));
        expect(agree, `${role} release_date: create and edit disagree`)
          .toBe(ok(() => assertHoldPatchAllowed(role, { release_date: value })));
        if (agree) allowed++; else refused++;
      }
      for (const value of ["released", "cancelled"]) {
        const agree = ok(() => assertHoldCreateAllowed(role, { status: value }));
        expect(agree, `${role} status=${value}: create and edit disagree`)
          .toBe(ok(() => assertHoldPatchAllowed(role, { status: value })));
        if (agree) allowed++; else refused++;
      }
    }
    // 5 roles × 3 privileged values = 15 decisions; admin/master/supervisor pass all 3,
    // regular and finance are refused all 3 — so the matrix is genuinely exercised both ways
    expect(allowed + refused).toBe(ALL_ROLES.length * 3);
    expect(allowed).toBe(9);
    expect(refused).toBe(6);
  });
});

/** THE SECOND LAYER. assertHoldPatchAllowed judges the patch; this judges the ROW it lands on.
 *  Without it { status: "held" } reads as a plain `edit`, so a Regular could quietly re-open a
 *  hold a Supervisor had released — the release decision would not stick. */
describe("a closed hold may only be changed by whoever could have closed it", () => {
  it("closed means exactly the two inactive statuses — nothing else is treated as final", () => {
    expect([...HOLD_INACTIVE_STATUSES]).toEqual(["released", "cancelled"]);
    for (const s of ["released", "cancelled"]) expect(isHoldClosed(s)).toBe(true);
    // an open hold, a hold with no status yet, and an unknown value must all stay editable —
    // guessing "unknown ⇒ closed" would lock rows nobody can ever fix again
    for (const s of ["requested", "held", "", null, undefined, "waitlist"]) expect(isHoldClosed(s)).toBe(false);
  });

  it("an open hold is never blocked, for any role", () => {
    for (const role of ALL_ROLES)
      for (const s of ["requested", "held", "", null]) expect(() => assertHoldNotClosed(role, s)).not.toThrow();
  });

  it("a regular cannot re-open or edit a hold that was released or cancelled", () => {
    expect(() => assertHoldNotClosed("regular", "released"))
      .toThrow("This hold is released — only Admin/Master/Supervisor can change it.");
    expect(() => assertHoldNotClosed("regular", "cancelled"))
      .toThrow("This hold is cancelled — only Admin/Master/Supervisor can change it.");
    // finance is read-only everywhere, so it is refused here too — never silently allowed through
    expect(() => assertHoldNotClosed("finance", "released")).toThrow("This hold is released");
    expect(() => assertHoldNotClosed(null, "released")).toThrow("This hold is released");
  });

  it("supervisor and above may re-open what they were entitled to close", () => {
    for (const role of ["supervisor", "admin", "master"])
      for (const s of ["released", "cancelled"]) expect(() => assertHoldNotClosed(role, s)).not.toThrow();
  });

  it("the closed-hold gate lets through exactly the roles that hold release AND cancel", () => {
    // the two lists are identical today; this asserts the DERIVATION, so if one ever widens the
    // gate follows it instead of silently keeping a stale copy of the old matrix
    const gate = (fn: () => void, allowed: boolean) =>
      allowed ? expect(fn).not.toThrow() : expect(fn).toThrow("only Admin/Master/Supervisor can change it.");
    for (const role of ALL_ROLES) {
      gate(() => assertHoldNotClosed(role, "released"), canHoldAction(role, "release"));
      gate(() => assertHoldNotClosed(role, "cancelled"), canHoldAction(role, "cancel"));
    }
  });
});

describe("input validation mirrors the 0078 CHECK constraints", () => {
  it("room types and statuses equal the DB enums, and blank falls back to the DB default", () => {
    expect([...HOLD_ROOM_TYPES]).toEqual(["sngl", "dbl", "twn", "dbl_exb", "trpl", "other"]);
    expect([...HOLD_STATUSES]).toEqual(["requested", "held", "released", "cancelled"]);
    expect(HOLD_DEFAULT_ROOM_TYPE).toBe("other");
    expect(HOLD_DEFAULT_STATUS).toBe("requested");
    for (const blank of [null, undefined, "", "  "]) {
      expect(parseRoomType(blank)).toBe("other");
      expect(parseHoldStatus(blank)).toBe("requested");
    }
    expect(parseRoomType(" DBL ")).toBe("dbl");
    expect(parseHoldStatus("HELD")).toBe("held");
  });

  it("an INVALID enum value throws instead of silently falling back (a silent fallback hides bugs)", () => {
    expect(() => parseRoomType("suite")).toThrow(/Unknown room type "suite"/);
    expect(() => parseHoldStatus("expired")).toThrow(/Unknown hold status "expired"/);
  });

  it("rooms must be whole and non-negative; blank is 0", () => {
    for (const blank of [null, undefined, "", "   "]) expect(parseRooms(blank)).toBe(0);
    expect(parseRooms("7")).toBe(7);
    expect(parseRooms(0)).toBe(0);
    for (const bad of [-1, 2.5, "abc", Infinity, NaN])
      expect(() => parseRooms(bad), String(bad)).toThrow(/whole number of rooms/);
  });

  it("rooms_released is bounded by rooms (0078: >= 0 and <= rooms)", () => {
    expect(parseRoomsReleased(3, 10)).toBe(3);
    expect(parseRoomsReleased(10, 10)).toBe(10);
    expect(parseRoomsReleased("", 10)).toBe(0);
    expect(() => parseRoomsReleased(11, 10)).toThrow("Cannot release 11 rooms — only 10 are on this hold.");
    expect(() => parseRoomsReleased(-1, 10)).toThrow(/Released rooms/);
  });

  it("dates must be real calendar dates; blank is null", () => {
    for (const blank of [null, undefined, "", "  "]) expect(parseHoldDate(blank)).toBe(null);
    expect(parseHoldDate("2026-07-27")).toBe("2026-07-27");
    expect(() => parseHoldDate("27.07.2026", "Release date")).toThrow("Release date must be a calendar date (YYYY-MM-DD).");
    expect(() => parseHoldDate("2026-02-30", "Check-in")).toThrow("Check-in is not a real calendar date.");
    expect(() => parseHoldDate("2026-13-01")).toThrow(/calendar date/);
  });

  it("check-out may not precede check-in (0078 stay-date ordering)", () => {
    expect(parseStayDates("2026-08-01", "2026-08-04")).toEqual({ checkIn: "2026-08-01", checkOut: "2026-08-04" });
    expect(parseStayDates("2026-08-01", "2026-08-01")).toEqual({ checkIn: "2026-08-01", checkOut: "2026-08-01" });
    expect(parseStayDates(null, "2026-08-04")).toEqual({ checkIn: null, checkOut: "2026-08-04" });
    expect(() => parseStayDates("2026-08-05", "2026-08-04")).toThrow("Check-out cannot be earlier than check-in.");
  });

  it("NO-NAME holds stay legal — a blank hotel name becomes the placeholder, never null (column is NOT NULL)", () => {
    expect(parseHotelName("")).toBe(HOLD_NO_NAME_PLACEHOLDER);
    expect(parseHotelName("   ")).toBe(HOLD_NO_NAME_PLACEHOLDER);
    expect(parseHotelName(null)).toBe(HOLD_NO_NAME_PLACEHOLDER);
    expect(parseHotelName("  Hilton Baku  ")).toBe("Hilton Baku");
    expect(parseHotelName("x".repeat(500))).toHaveLength(HOLD_HOTEL_NAME_MAX);
  });
});

describe("default release deadline (suggestion only — a manual date always wins)", () => {
  it("shiftDate does whole-day UTC arithmetic across month and year ends", () => {
    expect(HOLD_DEFAULT_RELEASE_LEAD_DAYS).toBe(30);
    expect(shiftDate("2026-08-31", -30)).toBe("2026-08-01");
    expect(shiftDate("2026-01-15", -30)).toBe("2025-12-16");
    expect(shiftDate("2028-03-01", -1)).toBe("2028-02-29"); // leap year
    expect(shiftDate("2026-07-01", 30)).toBe("2026-07-31");
  });

  it("anchors on check-in, falls back to the reservation start, and is null without either", () => {
    expect(defaultReleaseDate("2026-09-10", "2026-09-01")).toBe("2026-08-11");
    expect(defaultReleaseDate(null, "2026-09-01")).toBe("2026-08-02");
    expect(defaultReleaseDate(null, null)).toBe(null);
    expect(defaultReleaseDate("", "")).toBe(null);
  });

  it("with today supplied, a new hold never gets an already-expired deadline nor one after arrival", () => {
    expect(defaultReleaseDate("2026-12-01", null, "2026-07-27")).toBe("2026-11-01"); // far future: untouched
    expect(defaultReleaseDate("2026-08-05", null, "2026-07-27")).toBe("2026-07-27"); // would be in the past → today
    expect(defaultReleaseDate("2026-07-27", null, "2026-07-27")).toBe("2026-07-27"); // arrival IS today → today
    // A zero/negative lead would otherwise land AFTER arrival — clamped back to arrival.
    expect(defaultReleaseDate("2026-08-01", null, "2026-07-01", -10)).toBe("2026-08-01");
  });

  it("an anchor that has ALREADY PASSED gets no suggestion at all — never a fabricated expiry", () => {
    // The clamp interval is [today, anchor]; once the anchor is in the past that interval is EMPTY.
    // Collapsing it to the anchor would invent an already-overdue release on a departed tour;
    // collapsing it to today would invent one after arrival. Suggest nothing instead — null binds
    // nothing (deriveOptionRelease skips it), so the reservation keeps the deadline it already had
    // and a Supervisor can still type one deliberately.
    expect(defaultReleaseDate("2026-07-10", null, "2026-07-27")).toBe(null);
    expect(defaultReleaseDate(null, "2026-01-01", "2026-07-27")).toBe(null);  // same via the fallback anchor
    expect(defaultReleaseDate("2026-07-26", null, "2026-07-27")).toBe(null);  // one day past is enough
    expect(defaultReleaseDate("2026-07-10", null, null)).toBe("2026-06-10");  // no `today` → plain arithmetic
  });

  it("a manually entered deadline is returned unchanged and is never replaced by the default", () => {
    expect(resolveCreateReleaseDate("2026-10-15", "2026-09-10", "2026-09-01", "2026-07-27")).toBe("2026-10-15");
    expect(resolveCreateReleaseDate("2026-01-01", "2026-09-10", "2026-09-01", "2026-07-27")).toBe("2026-01-01");
    expect(resolveCreateReleaseDate(null, "2026-09-10", null, null)).toBe("2026-08-11");
    expect(resolveCreateReleaseDate("", null, null, null)).toBe(null);
    expect(() => resolveCreateReleaseDate("15/10/2026", null, null, null)).toThrow(/Release date/);
  });

  it("the lead time is ONE editable constant (owner may change it in one place)", () => {
    expect(defaultReleaseDate("2026-09-10", null, null, 45)).toBe("2026-07-27");
    expect(defaultReleaseDate("2026-09-10", null, null, 0)).toBe("2026-09-10");
  });
});

/** THE ESCALATION THIS CLOSES. `check_in` is an ordinary `edit` field and must stay one — a Regular
 *  has to be able to record the hotel's stay dates. But on the CREATE path defaultReleaseDate
 *  ANCHORS on check_in, so a caller-supplied check-in is a caller-CHOSEN deadline wearing another
 *  name: addHold({ checkIn: target + 30d }) produced release_date = target for any target from
 *  today onwards, and recomputeOptionRelease rolled it straight onto the reservation — the `extend`
 *  right, exercised by somebody refused it one screen away. Migration 0079 cannot close this either
 *  (`regular` sits INSIDE the DB manage scope, so the row is perfectly legal at the database
 *  layer), which is precisely why the gate lives in the application. */
describe("the CREATE deadline anchor is role-gated (a chosen check-in IS a chosen deadline)", () => {
  const TODAY = "2026-07-27";
  const START = "2026-10-01";        // the reservation's own start date — server-side, caller-proof
  const FROM_START = "2026-09-01";   // = START − HOLD_DEFAULT_RELEASE_LEAD_DAYS
  const suggest = (role: string | null | undefined, checkIn: string | null) =>
    resolveCreateReleaseDate(null, createReleaseAnchor(role, checkIn), START, TODAY);

  it("only an `extend` holder may anchor the suggestion on their own check-in", () => {
    let kept = 0, withheld = 0;
    for (const role of ALL_ROLES) {
      const anchored = createReleaseAnchor(role, "2026-11-20");
      if (canHoldAction(role, "extend")) { kept += 1; expect(anchored, role).toBe("2026-11-20"); }
      else { withheld += 1; expect(anchored, role).toBe(null); }
    }
    expect(kept, "admin/master/supervisor keep their anchor").toBe(3);
    expect(withheld, "regular and finance lose it").toBe(2);
    for (const role of [null, undefined, "", "guest", "ADMIN"])
      expect(createReleaseAnchor(role, "2026-11-20"), String(role)).toBe(null);
    expect(createReleaseAnchor("admin", null)).toBe(null);        // nothing supplied → nothing to anchor on
    expect(createReleaseAnchor("admin", undefined)).toBe(null);
  });

  it("a Regular cannot reach a CHOSEN deadline through check-in — a Supervisor can", () => {
    for (const target of ["2026-08-15", "2026-12-31", "2027-06-01"]) {
      const checkIn = shiftDate(target, HOLD_DEFAULT_RELEASE_LEAD_DAYS);   // the exact escalation input
      // NON-VACUITY: the attack really does land on `target` for a role that HOLDS `extend`…
      expect(suggest("supervisor", checkIn), target).toBe(target);
      // …and is neutralised — never `target`, always the reservation's own start — for every role
      // that does not. The check_in COLUMN is still written exactly as supplied; only the deadline
      // anchor is withheld.
      for (const role of ["regular", "finance", null]) {
        expect(suggest(role, checkIn), `${String(role)}:${target}`).toBe(FROM_START);
        expect(suggest(role, checkIn), `${String(role)}:${target}`).not.toBe(target);
      }
    }
  });

  it("withholding the anchor never blocks recording the stay dates or creating the hold", () => {
    expect(HOLD_FIELD_ACTIONS.check_in).toBe("edit");                    // still an ordinary edit
    expect(() => assertHoldPatchAllowed("regular", { check_in: "2027-01-01" })).not.toThrow();
    expect(() => assertHoldCreateAllowed("regular", {})).not.toThrow();  // creating still works
    expect(suggest("regular", "2027-05-05")).toBe(FROM_START);           // a deadline is still suggested
    // …and with no reservation start either there is simply nothing to suggest — never an invented
    // date. A null release_date binds nothing, so the reservation keeps whatever it already had.
    expect(resolveCreateReleaseDate(null, createReleaseAnchor("regular", "2027-05-05"), null, TODAY)).toBe(null);
    // A DELIBERATE deadline is untouched by this gate: it needs `extend` (requiredCreateActions),
    // and once the caller holds it, the typed date wins outright over any suggestion.
    expect(resolveCreateReleaseDate("2026-11-11", createReleaseAnchor("supervisor", "2027-05-05"), START, TODAY))
      .toBe("2026-11-11");
  });
});

describe("CONTAINMENT — the app guards are never looser than the live DB manage scope", () => {
  // S3e-2 ships NO migration: the DB write policy stays auth_can_see_office. This proves the
  // combination actually enforced (app role gate ∧ can_see) implies auth_can_manage_office for
  // EVERY user × office in the shared F1 fixture matrix — i.e. adding these guards can only
  // narrow the APPLICATION path, never widen it. finance_a1 → F1A1A is the single see≠manage row
  // and is covered because finance may perform no hold write at all.
  //
  // WHAT THIS DOES *NOT* PROVE: it does not show the DB is safe. The live policy is FOR ALL with
  // no role gate, so a signed-in user can still reach every one of these writes through PostgREST
  // without going near the app. What it proves is that when 0079 finally narrows the DB to
  // auth_can_manage_office, no role that works today starts failing — the app is already inside
  // the tighter boundary. 0079 REMAINS REQUIRED.
  const writeActions: readonly HoldAction[] = ["create", "edit", "extend", "release", "cancel", "delete"];

  it("the fixture matrix still describes the live helpers (see/manage parity)", () => {
    expect(F1_MATRIX).toHaveLength(72);
    for (const row of F1_MATRIX) {
      const u = F1_USERS[row.user];
      const target = F1_OFFICE_IDS[row.target];
      expect(canAccessOffice(u, F1_OFFICES, target), `see ${row.user}→${row.target}`).toBe(row.see);
      expect(canManageOffice(u, F1_OFFICES, target), `manage ${row.user}→${row.target}`).toBe(row.manage);
    }
  });

  it("app role gate ∧ can_see ⇒ can_manage, for every action and every user × office", () => {
    let seeNotManage = 0, allowed = 0, refused = 0;
    for (const row of F1_MATRIX) {
      const u = F1_USERS[row.user];
      const target = F1_OFFICE_IDS[row.target];
      if (row.see && !row.manage) seeNotManage += 1;
      for (const a of writeActions) {
        const appAllows = canHoldAction(u.role, a) && canAccessOffice(u, F1_OFFICES, target);
        if (appAllows) { allowed += 1; expect(row.manage, `${a}: ${row.user}→${row.target} allowed by app but not manageable`).toBe(true); }
        else refused += 1;
      }
    }
    expect(seeNotManage, "exactly one see≠manage row exists: finance_a1 → F1A1A").toBe(1);
    // COUNT the allowances. An implication is vacuously true when the antecedent never holds, so
    // without this the whole containment proof could pass while asserting literally nothing.
    // Derivation — write actions per role: admin/master 6, supervisor 5, regular 2, finance 0;
    // × offices that role SEES: admin 8×6=48, master_ra 4×6=24, master_a1 2×6=12, master_rc 2×6=12,
    // supervisor_a1 2×5=10, regular_a1 1×2=2, finance_a1 2×0=0, master_null/regular_null 0 = 108.
    expect(allowed, "the app must actually allow writes — an all-refused matrix proves nothing").toBe(108);
    expect(allowed + refused, "every user × office × action must be decided").toBe(F1_MATRIX.length * writeActions.length);
    expect(refused).toBe(324);
  });
});

describe("guard purity & signature pins", () => {
  it("guards decide authorization and shape only — they never see money", () => {
    expect(assertHoldAction.length).toBe(2);      // (role, action)
    expect(canHoldAction.length).toBe(2);         // (role, action)
    expect(assertHoldPatchAllowed.length).toBe(2);// (role, patch)
  });

  it("the exported matrix is frozen — no consumer can mutate a rule at runtime", () => {
    expect(Object.isFrozen(HOLD_ACTION_ROLES)).toBe(true);
    expect(Object.isFrozen(HOLD_ACTION_ROLES.delete)).toBe(true);
    expect(Object.isFrozen(HOLD_FIELD_ACTIONS)).toBe(true);
  });
});

// ── HOLD-SEED-0-ROOMS[B] — a hold of nothing cannot be confirmed (owner decision 2026-07-29) ──
// [A] taught the deadline to ignore a hold standing on zero rooms. [B] closes the door that
// creates one: "Confirmed" says the hotel is holding rooms for us, and on an empty line that
// sentence is untrue. The operator is told at the moment they can still fix it, instead of the
// system seeding a fake room or going quiet.
describe("HOLD-SEED-0-ROOMS[B] — confirming needs a room count", () => {
  const seeded = { rooms: 0, rooms_released: 0 };            // exactly what createDefaultHolds inserts
  const real = { rooms: 5, rooms_released: 0 };

  it("REFUSES a seeded 0-room row being marked Confirmed, in both spellings", () => {
    for (const patch of [{ confirmed: true }, { status: "held" }]) {
      expect(() => assertHoldRoomsBeforeConfirm(seeded, patch), JSON.stringify(patch))
        .toThrow(HOLD_CONFIRM_NEEDS_ROOMS);
    }
    // and the sentence is the one the operator was promised — pinned, not paraphrased
    expect(HOLD_CONFIRM_NEEDS_ROOMS).toBe("Enter room count before confirming this hold.");
  });

  it("ALLOWS a hold with rooms to be confirmed, exactly as before", () => {
    for (const patch of [{ confirmed: true }, { status: "held" }])
      expect(() => assertHoldRoomsBeforeConfirm(real, patch), JSON.stringify(patch)).not.toThrow();
  });

  it("ALLOWS entering the rooms and confirming in ONE save — the count that lands is what counts", () => {
    expect(() => assertHoldRoomsBeforeConfirm(seeded, { rooms: 5, status: "held" })).not.toThrow();
    expect(() => assertHoldRoomsBeforeConfirm(seeded, { rooms: 5, confirmed: true })).not.toThrow();
    // …and the reverse: confirming while cutting the count to nothing is still refused
    expect(() => assertHoldRoomsBeforeConfirm(real, { rooms: 0, status: "held" }))
      .toThrow(HOLD_CONFIRM_NEEDS_ROOMS);
  });

  it("counts rooms NET of released — a fully given-back block cannot be re-confirmed", () => {
    expect(() => assertHoldRoomsBeforeConfirm({ rooms: 20, rooms_released: 20 }, { status: "held" }))
      .toThrow(HOLD_CONFIRM_NEEDS_ROOMS);
    // one room still standing is a real hold again
    expect(() => assertHoldRoomsBeforeConfirm({ rooms: 20, rooms_released: 19 }, { status: "held" }))
      .not.toThrow();
    expect(roomsAfterPatch({ rooms: 20, rooms_released: 19 }, {})).toBe(1);
    expect(roomsAfterPatch({ rooms: 20, rooms_released: 20 }, {})).toBe(0);
    expect(roomsAfterPatch({ rooms: 3, rooms_released: 9 }, {})).toBe(0);   // never negative
  });

  it("does NOT trap rows already in the database — only the transition INTO held is judged", () => {
    // An existing 0-room held row must stay editable, releasable and cancellable; the owner rule
    // is "cannot be MARKED confirmed", not "cannot be touched". Nothing is deleted or migrated.
    for (const patch of [
      { note: "called the hotel" }, { hotel_name: "Hilton" }, { release_date: "2026-08-01" },
      { status: "released" }, { status: "cancelled" }, { status: "requested" },
      { confirmed: false }, { rooms: 4 },
    ]) {
      expect(() => assertHoldRoomsBeforeConfirm(seeded, patch), JSON.stringify(patch)).not.toThrow();
    }
  });

  it("patchConfirmsHold mirrors normalizeHoldState's precedence — status wins over the boolean", () => {
    expect(patchConfirmsHold({ status: "held" })).toBe(true);
    expect(patchConfirmsHold({ confirmed: true })).toBe(true);
    // status present → the legacy boolean is ignored, both ways round
    expect(patchConfirmsHold({ status: "requested", confirmed: true })).toBe(false);
    expect(patchConfirmsHold({ status: "held", confirmed: false })).toBe(true);
    for (const st of ["requested", "released", "cancelled"])
      expect(patchConfirmsHold({ status: st }), st).toBe(false);
    // a patch that touches neither leaves the state alone
    expect(patchConfirmsHold({ note: "x" })).toBe(false);
    expect(patchConfirmsHold({})).toBe(false);
    // only a real `true` confirms — a truthy string is not a decision
    expect(patchConfirmsHold({ confirmed: "yes" as unknown as boolean })).toBe(false);
  });

  it("inherited-looking keys from JSON.parse are not read as a confirmation", () => {
    // Same hazard requiredHoldActions guards against: JSON.parse CREATES these as own keys.
    expect(patchConfirmsHold(JSON.parse('{"constructor": true}'))).toBe(false);
    expect(patchConfirmsHold(JSON.parse('{"toString": true}'))).toBe(false);
    expect(() => assertHoldRoomsBeforeConfirm(seeded, JSON.parse('{"constructor": true}'))).not.toThrow();
  });

  it("an invalid room count is still refused by its OWN message, not swallowed by this guard", () => {
    expect(() => assertHoldRoomsBeforeConfirm(seeded, { rooms: "abc", status: "held" }))
      .toThrow("Rooms must be a whole number of rooms (0 or more).");
  });

  it("is INDEPENDENT of the role matrix — it is a truth rule, not a privilege", () => {
    // Nothing here consults a role: an Admin cannot confirm an empty hold either, because the
    // problem is that the statement would be false, not that the user lacks authority.
    expect(() => assertHoldRoomsBeforeConfirm(seeded, { status: "held" })).toThrow(HOLD_CONFIRM_NEEDS_ROOMS);
    expect(assertHoldRoomsBeforeConfirm.length).toBe(2);   // (row, patch) — no role parameter
  });

  it("leaves the [A] deadline reading and the authorization guards alone", () => {
    // [B] adds a rule; it must not have quietly changed what binds or who may un-hold.
    expect(unholdAction({ status: "held", confirmed: true }, { status: "requested" })).toBe("release");
    expect(roomsChangeAction(20, 0, true)).toBe("release");
    expect(roomsChangeAction(5, 10, true)).toBe("edit");
  });
});
