// S3e-2 — AUTHORIZATION + VALIDATION guards for hotel HOLD writes.
// PURE helpers (same shape as moneyGuards.ts): no DB, no React/Next, no server actions.
// They decide WHO may act and WHAT shape the data must have, and throw BEFORE any write.
// Tested in holdGuards.test.ts.
//
// SCOPE (S3e-2) — APPLICATION GUARDS ONLY. Database RLS on public.reservation_hold is
// DELIBERATELY UNCHANGED by this slice: its write policy stays private.auth_can_see_office
// with NO role gate (see lib/db/policySpec.ts + lib/db/moneyWriteSpec.ts, which document the
// LIVE reality). DB-level tightening is deferred to a future backup-gated migration 0079.
//
// 0079 IS STILL REQUIRED — these guards do NOT replace it. The live policy is FOR ALL with no
// role gate, so any write refused here is still reachable by calling PostgREST directly with the
// same signed-in session. This layer hardens the application path only (defence-in-depth).
// holdGuards.test.ts proves the app layer is never LOOSER than the DB manage scope
// (private.auth_can_manage_office) — that is FORWARD-COMPATIBILITY with 0079, i.e. 0079 will not
// break any role that works today. It is not evidence that 0079 can be skipped.
//
// Owner-accepted role matrix (this file is the single editable source of truth):
//   create / edit             → admin, master, supervisor, regular
//   extend / release / cancel → admin, master, supervisor
//   physical delete           → admin, master ONLY
//   finance                   → READ-ONLY (sees holds, writes nothing through the app)

// The ONE reading of "does this hold still bind the deadline". Imported rather than restated so
// the guard below and deriveOptionRelease can never drift apart. holds.ts is pure and imports
// nothing, so there is no cycle.
import { holdBinds, heldRooms } from "./holds";

/** Room types — mirrors the 0078 CHECK constraint reservation_hold_room_type_check. */
export const HOLD_ROOM_TYPES = ["sngl", "dbl", "twn", "dbl_exb", "trpl", "other"] as const;
export type HoldRoomType = (typeof HOLD_ROOM_TYPES)[number];
/** = the DB column default (0078). */
export const HOLD_DEFAULT_ROOM_TYPE: HoldRoomType = "other";

/** Hold lifecycle — mirrors the 0078 CHECK constraint reservation_hold_status_check. */
export const HOLD_STATUSES = ["requested", "held", "released", "cancelled"] as const;
export type HoldStatus = (typeof HOLD_STATUSES)[number];
/** = the DB column default (0078). */
export const HOLD_DEFAULT_STATUS: HoldStatus = "requested";

/** Statuses that no longer occupy rooms — they never bind an option-release deadline. */
export const HOLD_INACTIVE_STATUSES = ["released", "cancelled"] as const;

// ── 1) WHO ────────────────────────────────────────────────────────────────────────────────
export const HOLD_ACTIONS = ["create", "edit", "extend", "release", "cancel", "delete"] as const;
export type HoldAction = (typeof HOLD_ACTIONS)[number];

/** THE role matrix. Change a rule here and every action + the UI follow (all pinned by tests). */
export const HOLD_ACTION_ROLES: Readonly<Record<HoldAction, readonly string[]>> = Object.freeze({
  create:  Object.freeze(["admin", "master", "supervisor", "regular"]),
  edit:    Object.freeze(["admin", "master", "supervisor", "regular"]),
  extend:  Object.freeze(["admin", "master", "supervisor"]),
  release: Object.freeze(["admin", "master", "supervisor"]),
  cancel:  Object.freeze(["admin", "master", "supervisor"]),
  delete:  Object.freeze(["admin", "master"]),
});

/** Roles that may never write a hold through the app (they keep full READ visibility). */
export const HOLD_READ_ONLY_ROLES = Object.freeze(["finance"] as const);

export const HOLD_ACTION_LABELS: Readonly<Record<HoldAction, string>> = Object.freeze({
  create:  "create hotel holds",
  edit:    "edit hotel holds",
  extend:  "change a hold release deadline",
  release: "release hotel holds",
  cancel:  "cancel hotel holds",
  delete:  "permanently delete hotel holds",
});

const ROLE_LABELS: Readonly<Record<string, string>> = Object.freeze({
  admin: "Admin", master: "Master", supervisor: "Supervisor", regular: "Regular", finance: "Finance",
});
const roleList = (action: HoldAction): string =>
  HOLD_ACTION_ROLES[action].map((r) => ROLE_LABELS[r] ?? r).join("/");

export function canHoldAction(role: string | null | undefined, action: HoldAction): boolean {
  return HOLD_ACTION_ROLES[action].includes(String(role ?? ""));
}

/** Throws BEFORE any write when the role may not perform the action. */
export function assertHoldAction(role: string | null | undefined, action: HoldAction): void {
  if (canHoldAction(role, action)) return;
  if (role === "finance") throw new Error("Finance is read-only for hotel holds.");
  throw new Error(`Only ${roleList(action)} can ${HOLD_ACTION_LABELS[action]}.`);
}

// ── 2) WHICH FIELD NEEDS WHICH RIGHT ──────────────────────────────────────────────────────
// A patch is not one privilege: moving a deadline (extend) and giving rooms back (release)
// are commercial decisions, so they need Supervisor+ even inside an otherwise ordinary edit.
export const HOLD_FIELD_ACTIONS: Readonly<Record<string, HoldAction>> = Object.freeze({
  hotel_name: "edit",
  supplier_id: "edit",
  rooms: "edit",
  note: "edit",
  room_type: "edit",
  check_in: "edit",
  check_out: "edit",
  confirmed: "edit",        // legacy boolean kept by 0078; mirrors status 'held'
  release_date: "extend",   // moving a deadline in OR out → Supervisor+
  rooms_released: "release",// giving rooms back → Supervisor+
});

/** The ONLY columns a hold patch may touch (`status` is included but gated dynamically). */
export const HOLD_UPDATABLE_FIELDS: readonly string[] =
  Object.freeze([...Object.keys(HOLD_FIELD_ACTIONS), "status"].sort());

/** Which right a status transition needs: released → release, cancelled → cancel, else edit. */
export function statusAction(next: HoldStatus): HoldAction {
  if (next === "released") return "release";
  if (next === "cancelled") return "cancel";
  return "edit";
}

/** Cutting the room count on a hold that BINDS is a partial release, not an ordinary edit.
 *
 *  `rooms` sits in the field matrix as a plain `edit`, so nothing stopped a Regular from taking a
 *  20-room held allotment down to 0. heldRooms() then reads 0, the hotel space is effectively
 *  handed back, and the reservation loses it — the precise outcome `release` exists to keep at
 *  Supervisor+. Raising the count is a normal allotment change; so is any change on a hold that
 *  binds nothing (Waiting/Released/Cancelled), which cannot give space back because it holds none.
 *
 *  Deliberately NOT folded into HOLD_FIELD_ACTIONS: that table classifies a patch by the value it
 *  carries, and this rule needs the CURRENT row to compare against. */
export function roomsChangeAction(current: number, next: number, binds: boolean): HoldAction {
  const before = Number(current) || 0;
  return binds && next < before ? "release" : "edit";
}

/** Every right a patch requires (deduplicated, stable order). */
export function requiredHoldActions(patch: Record<string, unknown>): readonly HoldAction[] {
  const out: HoldAction[] = [];
  const add = (a: HoldAction) => { if (!out.includes(a)) out.push(a); };
  for (const k of Object.keys(patch)) {
    if (k === "status") { add(statusAction(parseHoldStatus(patch[k]))); continue; }
    // hasOwnProperty, not a bare lookup. A key like "toString" or "constructor" — reachable through
    // JSON.parse, which DOES create them as own keys — would otherwise resolve to the inherited
    // Function and be added as an "action" no role matrix knows, crashing assertHoldAction instead
    // of being ignored like every other unknown key.
    const a = Object.prototype.hasOwnProperty.call(HOLD_FIELD_ACTIONS, k) ? HOLD_FIELD_ACTIONS[k] : undefined;
    if (a) add(a);
  }
  return out;
}

/** Throws unless the role holds EVERY right the patch requires. */
export function assertHoldPatchAllowed(role: string | null | undefined, patch: Record<string, unknown>): void {
  const actions = requiredHoldActions(patch);
  if (actions.length === 0) throw new Error("Nothing to update on this hold.");
  for (const a of actions) assertHoldAction(role, a);
}

/** CREATE is not one privilege either. A NEW hold may be born carrying values that editing the
 *  same row would need Supervisor+ for: an explicit deadline (`extend`) or a released/cancelled
 *  birth status (`release`/`cancel`). Without this, "+ Add hold" is a way AROUND the field matrix —
 *  a Regular could pick any deadline on creation and it would roll up onto the reservation.
 *
 *  A BLANK deadline is NOT a claim: it means "suggest one for me", and the suggestion is system
 *  policy (resolveCreateReleaseDate), not a value the caller chose. Same for a blank status. */
export function requiredCreateActions(
  input: { releaseDate?: unknown; status?: unknown },
): readonly HoldAction[] {
  const out: HoldAction[] = ["create"];
  const add = (a: HoldAction) => { if (!out.includes(a)) out.push(a); };
  if (String(input.releaseDate ?? "").trim() !== "") add("extend");
  if (String(input.status ?? "").trim() !== "") add(statusAction(parseHoldStatus(input.status)));
  return out;
}

/** Throws unless the role holds EVERY right the new hold claims — never just `create`. */
export function assertHoldCreateAllowed(
  role: string | null | undefined, input: { releaseDate?: unknown; status?: unknown },
): void {
  for (const a of requiredCreateActions(input)) assertHoldAction(role, a);
}

/** Has this hold already been closed (released or cancelled)? */
export function isHoldClosed(status: string | null | undefined): boolean {
  return (HOLD_INACTIVE_STATUSES as readonly string[]).includes(String(status ?? ""));
}

/** Throws unless the role could itself have CLOSED this hold.
 *
 *  requiredHoldActions() classifies a patch by the values it CARRIES; it cannot see the row the
 *  patch lands on, so { status: "held" } always reads as a plain `edit`. Applied to an already
 *  released or cancelled hold that would let a Regular silently undo a Supervisor's decision.
 *  Re-opening or editing a closed hold therefore needs the same authority that closed it.
 *  Call this with the CURRENT status read from the row, in addition to assertHoldPatchAllowed. */
export function assertHoldNotClosed(
  role: string | null | undefined, currentStatus: string | null | undefined,
): void {
  const s = String(currentStatus ?? "");
  if (!isHoldClosed(s)) return;
  const closing: HoldAction = s === "released" ? "release" : "cancel";
  if (canHoldAction(role, closing)) return;
  throw new Error(`This hold is ${s} — only ${roleList(closing)} can change it.`);
}

/** The current-row fields the two row-aware guards read. */
export interface HoldRowState { status?: string | null; confirmed?: boolean }

/** Which right does taking a hold OUT of `held` need?
 *
 *  requiredHoldActions() classifies a patch by the value it CARRIES, so { status: "requested" } —
 *  and the legacy { confirmed: false }, which normalizeHoldState turns into the same thing —
 *  always read as a plain `edit`. On a hold the hotel has already CONFIRMED that is a downgrade of
 *  secured space, with two Supervisor-level effects:
 *    • the rooms stop counting as held (holdsSummary.confirmedRooms drops to exclude them);
 *    • the line stops driving the option deadline — un-holding the EARLIEST binding hold pushes
 *      the reservation's deadline OUT, which is an `extend` under another name.
 *  It is also the first half of a two-step bypass of roomsChangeAction: un-hold as an `edit` (the
 *  row now binds nothing), then cut the rooms to 0 as an `edit`, because a hold that binds nothing
 *  "cannot give space back". Each step is innocent alone; together a Regular hands a 20-room
 *  confirmed allotment back to the hotel with the status still reading Held at the end. Leaving
 *  `held` therefore needs exactly the authority that a release needs.
 *
 *  Re-confirming (→ 'held'), a patch that does not touch the state at all, and every change on a
 *  hold that was never held stay ordinary edits. Returns null when no extra right is required. */
export function unholdAction(row: HoldRowState, patch: Record<string, unknown>): HoldAction | null {
  // Legacy rows carry no status, only confirmed = true — holdBinds accepts either reading.
  const bound = holdBinds({
    confirmed: row.confirmed === true, status: row.status ?? null, rooms: 0, release_date: null,
  });
  if (!bound) return null;
  // hasOwnProperty, not `in`: a patch parsed from JSON can own inherited-looking keys.
  let next: HoldStatus | null = null;
  if (Object.prototype.hasOwnProperty.call(patch, "status")) next = parseHoldStatus(patch.status);
  else if (Object.prototype.hasOwnProperty.call(patch, "confirmed")) next = patch.confirmed ? "held" : "requested";
  if (next === null || next === "held") return null;
  // released/cancelled are already gated by statusAction; naming them here keeps the message right.
  return next === "cancelled" ? "cancel" : "release";
}

/** Throws unless the role may take this hold out of `held`. Call with the CURRENT row, alongside
 *  assertHoldPatchAllowed (values) and assertHoldNotClosed (already-closed rows). */
export function assertHoldNotUnheld(
  role: string | null | undefined, row: HoldRowState, patch: Record<string, unknown>,
): void {
  const a = unholdAction(row, patch);
  if (a !== null) assertHoldAction(role, a);
}

// ── 2b) A HOLD OF NOTHING CANNOT BE CONFIRMED ─────────────────────────────────────────────
// HOLD-SEED-0-ROOMS[B], owner decision 2026-07-29. Ticking "Confirmed" says the hotel is holding
// rooms for us. On a line standing on ZERO rooms that sentence is not true, and the row it creates
// is the exact state [A] taught the deadline to ignore: it reads "Held", it names no deadline, and
// it appears on no panel. Rather than seed a fake room or leave the silence, the state is refused
// at the moment it would be created — while the operator is looking at the row and can fix it.
//
// The rooms box already refuses 0 on the way in (holdDisplay.HOLD_ROOMS_MIN / readRoomsInput,
// "A hold needs at least 1 room."). This is the same ruling applied to the OTHER door: the seeded
// rows created by createDefaultHolds() carry rooms: 0 legitimately, and Confirm was the one path
// that could turn one into real inventory without a room count ever being typed.
//
// SCOPE, deliberately narrow:
//   • only a patch that PUTS the hold into 'held' is judged — an existing 0-room held row can
//     still be edited, released or cancelled, so nothing already in the database is trapped;
//   • seeded rows are neither deleted nor altered, and createDefaultHolds still seeds rooms: 0;
//   • entering rooms and confirming in ONE patch is allowed — the count that lands is what counts.

/** The one sentence an operator reads when a hold is confirmed with nothing on it. */
export const HOLD_CONFIRM_NEEDS_ROOMS = "Enter room count before confirming this hold.";

/** The current-row room columns this guard reads. */
export interface HoldRoomsState { rooms?: number | null; rooms_released?: number | null }

/** Does this patch put the hold INTO 'held'?
 *
 *  Mirrors normalizeHoldState's precedence EXACTLY: `status` wins wherever it is present, and the
 *  legacy `confirmed` boolean is read only when it does not. A patch touching neither leaves the
 *  state alone and is therefore not a confirmation — which is what keeps an existing 0-room held
 *  row editable instead of frozen. hasOwnProperty, not `in`: a patch parsed from JSON can own
 *  inherited-looking keys. */
export function patchConfirmsHold(patch: Record<string, unknown>): boolean {
  if (Object.prototype.hasOwnProperty.call(patch, "status")) return parseHoldStatus(patch.status) === "held";
  if (Object.prototype.hasOwnProperty.call(patch, "confirmed")) return patch.confirmed === true;
  return false;
}

/** Rooms the hold will STAND on once this patch lands — the patch's own numbers where it carries
 *  them, the row's where it does not. heldRooms() is reused rather than restated so this guard and
 *  the option deadline can never disagree about what an empty hold is. */
export function roomsAfterPatch(row: HoldRoomsState, patch: Record<string, unknown>): number {
  const rooms = Object.prototype.hasOwnProperty.call(patch, "rooms")
    ? parseRooms(patch.rooms) : Number(row.rooms) || 0;
  const rooms_released = Object.prototype.hasOwnProperty.call(patch, "rooms_released")
    ? parseRooms(patch.rooms_released, "Released rooms") : Number(row.rooms_released) || 0;
  return heldRooms({ confirmed: false, release_date: null, rooms, rooms_released });
}

/** Throws when a patch would confirm a hold that stands on no rooms. Call with the CURRENT row and
 *  the NORMALIZED patch, alongside the authorization guards above. */
export function assertHoldRoomsBeforeConfirm(row: HoldRoomsState, patch: Record<string, unknown>): void {
  if (!patchConfirmsHold(patch)) return;
  if (roomsAfterPatch(row, patch) > 0) return;
  throw new Error(HOLD_CONFIRM_NEEDS_ROOMS);
}

// ── 3) WHAT SHAPE THE DATA MUST HAVE ──────────────────────────────────────────────────────
// Mirrors the 0078 CHECK constraints so the user gets a readable message instead of a raw
// Postgres constraint error. Blank/absent → the DB default; explicitly INVALID → throw
// (never a silent fallback, which would hide a client bug behind wrong data).
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Blank → null. Otherwise a REAL calendar date in YYYY-MM-DD, else throw. */
export function parseHoldDate(x: unknown, field = "Date"): string | null {
  if (x === null || x === undefined) return null;
  const s = String(x).trim();
  if (s === "") return null;
  if (!DATE_RE.test(s)) throw new Error(`${field} must be a calendar date (YYYY-MM-DD).`);
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s)
    throw new Error(`${field} is not a real calendar date.`);
  return s;
}

export function parseRoomType(x: unknown): HoldRoomType {
  if (x === null || x === undefined || String(x).trim() === "") return HOLD_DEFAULT_ROOM_TYPE;
  const s = String(x).trim().toLowerCase();
  if (!(HOLD_ROOM_TYPES as readonly string[]).includes(s))
    throw new Error(`Unknown room type "${String(x)}". Allowed: ${HOLD_ROOM_TYPES.join(", ")}.`);
  return s as HoldRoomType;
}

export function parseHoldStatus(x: unknown): HoldStatus {
  if (x === null || x === undefined || String(x).trim() === "") return HOLD_DEFAULT_STATUS;
  const s = String(x).trim().toLowerCase();
  if (!(HOLD_STATUSES as readonly string[]).includes(s))
    throw new Error(`Unknown hold status "${String(x)}". Allowed: ${HOLD_STATUSES.join(", ")}.`);
  return s as HoldStatus;
}

/** Blank → 0. Otherwise a whole, non-negative room count, else throw. */
export function parseRooms(x: unknown, field = "Rooms"): number {
  if (x === null || x === undefined || String(x).trim() === "") return 0;
  const n = Number(x);
  if (!Number.isInteger(n) || n < 0)
    throw new Error(`${field} must be a whole number of rooms (0 or more).`);
  return n;
}

/** 0078: rooms_released >= 0 AND rooms_released <= rooms. */
export function parseRoomsReleased(x: unknown, rooms: number): number {
  const n = parseRooms(x, "Released rooms");
  if (n > rooms) throw new Error(`Cannot release ${n} rooms — only ${rooms} are on this hold.`);
  return n;
}

/** 0078: check_out is null or check_in is null or check_out >= check_in. */
/** ALPHA FIX — the authored sentence, in ONE place.
 *
 *  It used to exist only as a string literal thrown inside `parseStayDates`, which meant the SCREEN
 *  could not say it before calling the action — and a sentence thrown from a server action is
 *  replaced by Next in a production build with "An error occurred in the Server Components
 *  render..." plus a digest. The alpha tester met exactly that on `+ Add hold`. Naming it lets the
 *  client refuse in its own words while the server keeps throwing the identical text as the backup
 *  that a bypassed client can never get past. */
export const STAY_DATES_INVERTED = "Check-out cannot be earlier than check-in.";

/** …and the same sentence with the way OUT of it. A refusal that only says "no" leaves the operator
 *  to work out, unaided, which end of the stay to move first — so it says that too.
 *
 *  ADDENDUM (Revisor MINOR on PR #123): the advice used to read "To move a stay later, change the
 *  check-out first, then the check-in." That is right in ONE direction and actively wrong in the
 *  other. An operator moving a stay EARLIER — 20-22 down to 10-12 — who starts with the check-out
 *  gets refused and is then told to change the check-out first, which is precisely the action that
 *  was just refused. A refusal that instructs you to repeat it is worse than one that says nothing.
 *
 *  The replacement is symmetric because it is stated RELATIVE to the field the operator just
 *  touched: whichever one that was, the OTHER goes first. Moving later, the other end is the
 *  check-out; moving earlier, it is the check-in. One sentence, true both ways, and it never has to
 *  name a direction the screen cannot know the operator intended. */
export const STAY_DATES_INVERTED_HINT =
  `${STAY_DATES_INVERTED} Change the other date first — the far end of the stay before the near one.`;

/** Does this PAIR read backwards? PURE and NON-THROWING, so the browser can ask before it submits.
 *  Blank or unparseable on either side is not an inversion — there is no pair yet to be wrong. */
export function stayDatesInverted(checkIn: unknown, checkOut: unknown): boolean {
  const ci = String(checkIn ?? "").trim();
  const co = String(checkOut ?? "").trim();
  if (!DATE_RE.test(ci) || !DATE_RE.test(co)) return false;
  return co < ci;
}

export function parseStayDates(
  checkIn: unknown, checkOut: unknown,
): { checkIn: string | null; checkOut: string | null } {
  const ci = parseHoldDate(checkIn, "Check-in");
  const co = parseHoldDate(checkOut, "Check-out");
  // UNCHANGED BEHAVIOUR, single source for the words. This throw is the BACKUP: the screen refuses
  // first now, but a caller that skips the screen still cannot write an inverted pair here, and the
  // 0078 CHECK still cannot be written past even if this were removed.
  if (ci !== null && co !== null && co < ci)
    throw new Error(STAY_DATES_INVERTED);
  return { checkIn: ci, checkOut: co };
}

export const HOLD_HOTEL_NAME_MAX = 160;
export const HOLD_NOTE_MAX = 1000;
/** S3e keeps NO-NAME holds legal, but reservation_hold.hotel_name is NOT NULL (0025). */
export const HOLD_NO_NAME_PLACEHOLDER = "Hotel";
export function parseHotelName(x: unknown): string {
  const s = String(x ?? "").trim().slice(0, HOLD_HOTEL_NAME_MAX);
  return s === "" ? HOLD_NO_NAME_PLACEHOLDER : s;
}

// ── 4) DEFAULT RELEASE DEADLINE ───────────────────────────────────────────────────────────
// A new hold gets a suggested deadline so nobody has to remember one; it is ONLY a default.
// A manually entered deadline ALWAYS wins and is never overwritten (owner rule).
// Whole-day arithmetic on YYYY-MM-DD, which carries no clock and therefore no zone of its own.
// The zone question — "which day is it right now?" — is not open FOR HOLDS any more and is not
// answered here: S3e-4 settled it for every hold clock, chip and countdown on the Baku operational
// day, `operationalToday()` in @/lib/time/operationalDay. Elsewhere in the app the seam is still
// being finished (quotation expiry and the money-phase checks still read a UTC day), so this note
// claims only what it can prove. This function shifts a date it is GIVEN and is deliberately
// zone-free either way.

/** Suggested lead time: hotels usually hold group rooms until ~1 month before arrival. */
export const HOLD_DEFAULT_RELEASE_LEAD_DAYS = 30;

/** date ± days, in whole UTC days. Throws on a non-date. */
export function shiftDate(date: string, days: number): string {
  const base = parseHoldDate(date, "Date");
  if (base === null) throw new Error("Date is required.");
  const d = new Date(`${base}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** (check-in, else the reservation start) − lead days. When `today` is supplied the result is
 *  clamped into [today, anchor] so a brand-new hold never gets an already-expired deadline
 *  (and never one after arrival). No anchor → null (nothing to suggest). */
export function defaultReleaseDate(
  checkIn: string | null | undefined,
  reservationStart: string | null | undefined,
  today?: string | null,
  leadDays: number = HOLD_DEFAULT_RELEASE_LEAD_DAYS,
): string | null {
  const anchor = parseHoldDate(checkIn, "Check-in") ?? parseHoldDate(reservationStart, "Start date");
  if (anchor === null) return null;
  const computed = shiftDate(anchor, -leadDays);
  const t = parseHoldDate(today, "Today");
  if (t === null) return computed;
  // The clamp interval is [today, anchor]. When the anchor is ALREADY IN THE PAST that interval is
  // EMPTY, and whichever way it collapses one of the two rules is broken: returning the anchor
  // invents an ALREADY-EXPIRED deadline — a fabricated "release overdue" alert on a tour that has
  // long departed — and returning today invents one AFTER arrival. Neither is a suggestion worth
  // making, so suggest nothing. A null release_date binds nothing (holds.deriveOptionRelease skips
  // it), so the reservation keeps the deadline it already had, and a Supervisor can still enter one
  // deliberately. Silence beats a confident wrong answer.
  if (anchor < t) return null;
  if (computed < t) return t;                  // would already be expired → the earliest honest day
  if (computed > anchor) return anchor;        // a zero/negative lead would land after arrival
  return computed;
}

/** CREATE ONLY — WHICH ANCHOR the caller is allowed to hang the SUGGESTED deadline on.
 *
 *  `check_in` is an ordinary `edit` field, and it must stay one: a Regular has to be able to record
 *  the hotel's stay dates. On the UPDATE path that is harmless — changing check_in never touches
 *  release_date. On CREATE it is not, because defaultReleaseDate ANCHORS on check_in: a
 *  caller-supplied check-in is a caller-CHOSEN deadline wearing another name.
 *  addHold({ checkIn: target + 30d }) yields release_date = target for any target from today
 *  onwards, and recomputeOptionRelease then rolls it onto the reservation — the `extend` right,
 *  exercised by somebody who was refused it one screen away. The deferred migration 0079 cannot
 *  close this either: `regular` sits INSIDE the DB manage scope, so the row is perfectly legal at
 *  the database layer. It has to be closed here, in the application.
 *
 *  So only a caller who HOLDS `extend` may anchor the suggestion on their own check-in; for
 *  everyone else the suggestion falls back to the reservation's own start date — server-side truth
 *  no caller can influence. The check_in COLUMN is written exactly as supplied either way: what is
 *  withheld is the deadline anchor, never the stay dates. */
export function createReleaseAnchor(
  role: string | null | undefined, checkIn: string | null | undefined,
): string | null {
  return canHoldAction(role, "extend") ? (checkIn ?? null) : null;
}

/** CREATE ONLY. A manually entered deadline wins; otherwise suggest the default. */
export function resolveCreateReleaseDate(
  manual: unknown,
  checkIn: string | null | undefined,
  reservationStart: string | null | undefined,
  today?: string | null,
  leadDays: number = HOLD_DEFAULT_RELEASE_LEAD_DAYS,
): string | null {
  const m = parseHoldDate(manual, "Release date");
  return m ?? defaultReleaseDate(checkIn, reservationStart, today, leadDays);
}
