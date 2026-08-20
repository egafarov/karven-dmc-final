"use server";

// S3e-2 — server actions for hotel HOLDS. Every write goes through the pure app guards in
// lib/reservation/holdGuards.ts: finance is READ-ONLY, extend/release/cancel need Supervisor+,
// and physical delete is Admin/Master only.
//
// NO DATABASE CHANGE IN THIS SLICE. The RLS policy on public.reservation_hold is deliberately
// left as it is (private.auth_can_see_office, FOR ALL, no role gate).
//
// 0079 REMAINS REQUIRED. While that policy stands, every write refused here is still reachable by
// calling PostgREST directly with the same session, bypassing the app entirely. These guards are
// defence-in-depth for the application path only — they are NOT a substitute for DB-level RLS.
// holdGuards.test.ts proves the app gate is never LOOSER than the DB manage scope, i.e. that it is
// forward-compatible with 0079; it does not prove 0079 is unnecessary.

// A-008 HOLD TRANSPORT — the post-write SAVED_BUT outcome is RETURNED, not thrown. See
// lib/reservation/holdOutcome.ts for why: a thrown sentence is replaced by Next in a production
// build, so the prefix ReservationDetailClient.wrap matched on never arrived and a hold that had
// genuinely saved was reported as a red failure — the exact duplicate the message exists to stop.
//
// HHR-01 — and the DECIDED refusals on an existing hold ROW now travel the same way. The sentence
// this replaces read "DECIDED refusals still throw and still read red", which was true of the
// intention and false of the delivery: a thrown sentence does not read red in production, it does
// not read at all. `updateHold` and `deleteHold` therefore RETURN `refused`; the row actions built
// on them (releaseHold, cancelHold) inherit it; `addHold` and `createDefaultHolds` are untouched
// by this slice and still throw their decided refusals. recomputeOptionRelease is unchanged.
import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import {
  type HoldWriteOutcome, holdSaved, holdSavedBut, holdUnconfirmed, holdRefused,
} from "@/lib/reservation/holdOutcome";
import { deriveOptionRelease, holdBinds, type Hold } from "@/lib/reservation/holds";
// DR-2 — the pure snapshot->stay-dates derivation. Import-free by design; see the module header.
import { seedStayDates } from "@/lib/reservation/holdSeedStay";
// PFR-E1-C — the three answers the seeder can give. A TYPE-ONLY import: this module builds the
// values, the client reads them, and neither owns the vocabulary alone.
import { type DraftHoldsResult } from "@/lib/reservation/draftHoldsResult";
import { operationalToday } from "@/lib/time/operationalDay";
import { cap } from "@/lib/validate";
import {
  assertHoldAction, assertHoldCreateAllowed, assertHoldNotClosed, assertHoldNotUnheld,
  assertHoldRoomsBeforeConfirm,
  assertHoldPatchAllowed, roomsChangeAction, HOLD_UPDATABLE_FIELDS, HOLD_NOTE_MAX,
  HOLD_DEFAULT_STATUS, parseHotelName, parseRooms, parseRoomsReleased, parseRoomType,
  parseHoldStatus, parseHoldDate, parseStayDates, resolveCreateReleaseDate, createReleaseAnchor,
} from "@/lib/reservation/holdGuards";
// MANUAL-HOTEL-HOLD-01 — the seeder and the screen's `Draft from booking` gate now run the SAME
// rule, imported rather than restated, so a stay the button offers is always a stay this can seed.
import { isDraftableStay } from "@/lib/reservation/holdsDraftOffer";

const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);
const uuidOrNull = (x: unknown): string | null => {
  const s = String(x ?? "").trim();
  return s !== "" && isUuid(s) ? s : null;
};
// S3e-4 — the anchor day for suggested release dates is the BAKU operational day, the same
// day every alert classifier reads: a hold suggested at 00:30 in Baku must not be born
// already overdue on the screens that judge it four lines later.
const todayIso = (): string => operationalToday();

/** One message for "the row is not there" and "RLS hid it from you" — never leak which. */
const NOT_FOUND = "Not found or not permitted.";
/** PostgREST returns this code from .single() when the filtered set is empty. */
const isMissingRow = (e: { code?: string } | null): boolean => e?.code === "PGRST116";

/* ─────────────────────────────────────────────────────────────────────────────────────────────
 * RED-PATH ERROR SANITATION.
 *
 * PR #110 fixed the AMBER paths — the recompute that runs after the hold has already committed.
 * These are the other kind: the write was refused, or the read before it failed, and nothing is
 * on the record. They used to throw `err.message`, and ReservationDetailClient.wrap prints that
 * verbatim, so a column name or an RLS policy sentence reached the operator.
 *
 * Red and amber are not interchangeable here and the difference is mechanical, not stylistic:
 * `wrap` decides the tone by testing whether the message STARTS WITH the amber prefix. None of
 * the sentences below may begin with it, and none may imply a hold was saved — the whole point
 * is that nothing was. A test asserts both directions.
 *
 * WHEN "nothing was written" may be said — and this is where the first draft of this slice was
 * WRONG, caught in review. It reasoned: every one of these is a SINGLE statement, PostgREST runs
 * it in its own transaction, therefore an error means it rolled back. True — but only when the
 * SERVER ANSWERED. postgrest-js returns a dropped socket, an aborted request and a non-JSON 5xx
 * in the same `error` field a constraint violation arrives in, and on those the statement MAY
 * have committed while the answer died on the way back.
 *
 * So the discriminator is the same one costActions.ts and the invoice actions use — the CODE:
 *   code present → the database DECIDED → nothing was written, and saying so is safe;
 *   code absent  → the answer was LOST → it may already be on the record. Never "nothing was
 *                  written", never "try again": on addHold that sentence is how a duplicate hold
 *                  is created, because a hold has no unique constraint and no idempotent probe.
 *
 * A lost answer is NOT the amber saved-but-follow-up-failed shape and must not borrow its prefix:
 * that prefix asserts the hold DID land, which a lost answer cannot promise either.
 *
 * A-008 SLICE 1 — that rule is unchanged and is the reason this slice took the shape it did. What
 * changed is only the TONE of the addHold lost answer, from red to amber, and it is delivered
 * WITHOUT the forbidden prefix: `addHold` now RETURNS its unconfirmed sentence instead of throwing
 * it, so the caller renders amber itself. Two reasons this had to be a return value:
 *   · a thrown sentence never reaches the operator in production at all — Next replaces it with a
 *     generic message plus a digest (optionalActionsSanitized.test.ts), so the careful wording
 *     below was being written for a screen that could not show it. `headerActions` and `dayActions`
 *     moved to return values for exactly this reason;
 *   · red is what invites the second press. The wording already says "may already be there, go and
 *     look" — a red box saying that is a screen arguing with itself, and on a table with no unique
 *     constraint the operator's instinct wins.
 * The DECIDED refusals still throw and still read red. Only "we do not know" turned amber.
 *
 * WHICH database sentences may still speak. Deny by default, read out of the migrations:
 *   · 0078's private.reservation_hold_biu() raises 'S3E: reservation <id> not found'
 *     (foreign_key_violation) — the ONE runtime sentence any of these paths can carry. 0078's
 *     six other raises live in the migration's own DO-block assertions and never run against a
 *     request;
 *   · 0074's sentences ('Finance is read-only for reservation authoring.', …) live inside the
 *     public.discard_direct_draft_reservation RPC. This module calls no RPC at all (`.rpc(`
 *     appears zero times), so none of them can arrive here;
 *   · 0025/0032/0033/0035/0055 — the other hold migrations — raise nothing.
 * ────────────────────────────────────────────────────────────────────────────────────────── */

/** 0078's S3E sentence is MAPPED, not masked, and not passed through either. It MEANS what
 *  NOT_FOUND means, and NOT_FOUND is the safer of the two: the database sentence carries an
 *  internal slice codename and the raw reservation id, and confirming which ids exist is exactly
 *  what NOT_FOUND deliberately refuses to do. The operator keeps the meaning and loses the
 *  internals. If 0078 ever rewords it this stops matching and the caller falls back to the generic
 *  authored sentence — a degradation, never a leak. The test reads the migration, not this note. */
const isMissingReservationForHold = (e: { message?: string | null; code?: string | null } | null): boolean =>
  e?.code === "23503" && String(e?.message ?? "").includes("S3E: reservation");

/** A READ that runs BEFORE any write on its path. Nothing was attempted — not even a lost one —
 *  so this sentence may say "nothing was changed" unconditionally, and may invite a retry.
 *  Worded for the RESERVATION rather than for its holds: four of the six sites read the
 *  reservation row itself, where "could not read this reservation's holds" was simply untrue. */
const HOLD_READ_FAILED =
  "KARVEN could not read this reservation. Nothing was changed. Reload the reservation and try again.";

/** A hold write the database REFUSED — a real SQLSTATE came back, so the statement rolled back
 *  and "nothing was written" is a fact rather than a hope. */
const HOLD_WRITE_FAILED =
  "This hold could not be saved. Nothing was written. Reload the reservation, check the holds already on it, and try again.";

/** Its own sentence: "nothing was written" reads as nonsense under a Remove button. */
const HOLD_DELETE_FAILED =
  "This hold could not be removed. Nothing was deleted. Reload the reservation and check its holds before trying again.";

/* The three LOST-ANSWER sentences. None claims the write failed and none says "try again"; each
 * names the record to check and the action not to repeat. Three rather than one because what to
 * look FOR differs per action, and "go and look" is only useful when it says what at. */

/** The dangerous one. A hold has no unique constraint and addHold has no idempotent probe, so
 *  "nothing was written, try again" on a lost answer is precisely how a second hold appears. */
const HOLD_ADD_UNCONFIRMED =
  "KARVEN did not get an answer from the database and cannot confirm whether this hold was saved. " +
  "It may already be on the reservation. Reload the reservation and check its holds before adding it again.";

const HOLD_UPDATE_UNCONFIRMED =
  "KARVEN did not get an answer from the database and cannot confirm whether this hold was updated. " +
  "The change may already be saved. Reload the reservation and check the hold before changing it again.";

const HOLD_DELETE_UNCONFIRMED =
  "KARVEN did not get an answer from the database and cannot confirm whether this hold was removed. " +
  "It may already be gone. Reload the reservation and check its holds before removing it again.";

/** The discriminator. A Postgres/PostgREST decision always carries a code (23503, 23514, 42501,
 *  PGRST116…); the transport paths carry none. Written as Boolean(String(...)) rather than a bare
 *  truthiness test so a numeric 0 code cannot be mistaken for "no answer". */
const wasRefusedByDatabase = (e: { code?: string | null } | null): boolean =>
  Boolean(String(e?.code ?? ""));

/** BLOCK_ARCHIVED_EDIT — 0078 deferred this rule to S3e-2 by name (see the migration header:
 *  "block_archived_edit: DEFERRED to S3e-2 (needs app code/actions/tests). NOT in 0078.").
 *  A cancelled or archived reservation is a CLOSED record: its holds are history and nothing on it
 *  may be written any more — the same rule updateReservationTruth already applies to the
 *  reservation's own fields, worded identically so the user meets one sentence, not two.
 *  The SCREEN cannot reach these actions (the holds section renders only while status = 'option'),
 *  which is exactly why the check belongs here: the direct server-action call is the only path
 *  left, and while the DB policy carries no role gate it is the only place that can refuse it. */
const RESERVATION_CLOSED = "This reservation is read-only (cancelled/archived).";
const isClosedReservation = (status: unknown): boolean => status === "cancelled" || status === "archived";
async function assertReservationOpen(
  supabase: Awaited<ReturnType<typeof actionContext>>["supabase"], reservationId: string,
): Promise<void> {
  const { data, error } = await supabase.from("reservation")
    .select("status").eq("id", reservationId).single();
  if (error) throw new Error(isMissingRow(error) ? NOT_FOUND : HOLD_READ_FAILED);   // never leak which
  if (isClosedReservation(data?.status)) throw new Error(RESERVATION_CLOSED);
}

/** The guarded row moved between the read the guards judged and the write. Every decision above —
 *  binds / room-cut / un-hold / already-closed — is made against a row read a moment earlier, so
 *  the UPDATE is filtered by those same columns (a compare-and-swap). Without it a second user
 *  confirming the hold, or changing its count, in that window turns an approved `edit` into the
 *  release it was checked not to be. */
const HOLD_CHANGED =
  "This hold could not be saved — it was changed by someone else, or you no longer have permission. Reload the reservation and try again.";

/** A patch that carries a blank `status`. Its own sentence, so the refusal names the field. */
const HOLD_STATUS_REQUIRED = "Hold status is required.";

/* ── HHR-01 — CARRYING AN APP GUARD'S REFUSAL OUT AS A VALUE ──────────────────────────────────
 *
 * The app guards in lib/reservation/holdGuards.ts refuse by THROWING an authored sentence, and
 * that shape is right for them: they are pure, they are used by more than one action, and a guard
 * that returns a message every caller must remember to check is a guard that gets forgotten.
 *
 * What was wrong was letting the throw leave the ACTION. Across the Next server-action boundary a
 * thrown message is not a message any more — production replaces it with a generic error plus a
 * digest and answers HTTP 500 — so "Only Supervisor and above can move a release date." reached
 * the operator as a framework failure page. These two helpers keep the guards exactly as they are
 * and convert the refusal at the boundary, where the outcome type can carry it.
 *
 * DENY BY DEFAULT ON THE SENTENCE ITSELF. Everything holdGuards throws is `new Error(<authored
 * sentence>)` — pinned by a test that reads that module — but the same catch would also collect a
 * PROGRAMMING fault inside a guard, whose message is framework text of exactly the kind this whole
 * slice exists to keep off the screen. So a caught message is passed on only when it still looks
 * like a sentence somebody wrote; anything else becomes the module's own generic refusal. A guard
 * runs BEFORE the write, so "nothing was saved" is a fact in either case.
 */
const HOLD_GUARD_FAILED =
  "KARVEN could not check whether this change is allowed, so nothing was saved. Reload the reservation and try again.";

/** Text that betrays a driver, a framework or a stack rather than an author. */
const NOT_AUTHORED =
  /digest|PGRST|SQLSTATE|row-level security|permission denied for|cannot read|cannot access|is not a function|is not defined|undefined|\bnull\b|\[object /i;

/** Is this a sentence written for an operator? Deny by default. */
function isAuthoredRefusal(message: string): boolean {
  const m = message.trim();
  if (m === "" || m.length > 400) return false;
  if (!/[.!?]$/.test(m)) return false;
  return !NOT_AUTHORED.test(m);
}

/** Run one pure app guard; return its refusal sentence, or null when it allowed the write. */
function guardRefusal(run: () => void): string | null {
  try { run(); return null; }
  catch (e) { const m = e instanceof Error ? String(e.message ?? "") : ""; return isAuthoredRefusal(m) ? m : HOLD_GUARD_FAILED; }
}

/** The same, for the one guard that has to ask the database (block_archived_edit). */
async function guardRefusalAsync(run: () => Promise<void>): Promise<string | null> {
  try { await run(); return null; }
  catch (e) { const m = e instanceof Error ? String(e.message ?? "") : ""; return isAuthoredRefusal(m) ? m : HOLD_GUARD_FAILED; }
}

/** Every caller reaches the recompute AFTER its own write has already committed — server actions
 *  are not transactional. So a failure here must never read as "your change was rejected": the user
 *  would press "+ Add hold" again and create a duplicate row (there is no unique constraint).
 *  It still throws rather than silently leaving a stale deadline on the reservation — the message
 *  says exactly what landed and what did not. */
const RECOMPUTE_FAILED = "The hold was saved, but the reservation option-release deadline could not be updated";

/** …and the CAUSE appended after it. It used to be `err.message` — raw PostgREST text, printed
 *  verbatim by ReservationDetailClient.wrap, on the one message an operator is told to trust.
 *
 *  DENY BY DEFAULT, and the reachability was read out of the migrations rather than assumed. The
 *  recompute touches exactly three round trips — read reservation_hold, read reservation, update
 *  reservation.option_release_date — and none of them can carry an authored KARVEN sentence:
 *    · 0037's block_archived_edit is installed on ['reservation_cost','reservation_commission',
 *      'reservation_segment','invoice'] — NOT on public.reservation, so its sentence is out of
 *      reach here;
 *    · the only other raise on a reservation UPDATE is 0070's
 *      RESERVATION_RETURN_HOME_MIXED_UPDATE, which fires only when return_home_date CHANGES.
 *      This UPDATE writes option_release_date and updated_at, so it cannot fire — and the token
 *      is machine text an operator could do nothing with even if it did;
 *    · the hold migrations (0025/0032/0033/0035/0055) contain no `raise` at all.
 *  So there is nothing to preserve, and everything to redact. holdRecomputeSanitized.test.ts reads
 *  those migrations instead of trusting this paragraph.
 *
 *  WHICH round trip failed is exactly the internal detail being hidden, so all three share one
 *  sentence: the operator's next move is identical in every case. It must not read as a refusal —
 *  the hold IS on the record — which is why it ends by forbidding the retry rather than inviting
 *  it. The prefix above stays BYTE-FOR-BYTE: wrap() matches it to choose amber over red. */
const RECOMPUTE_DB_CAUSE =
  "the database did not answer. Reload the reservation and check the option-release date — do not enter the hold again.";


/** The write above has already COMMITTED — server actions are not transactional — so whatever
 *  the recompute did, the hold IS on the record. This therefore never reports a failure: it
 *  reports a LANDED write whose follow-up did not finish, which is what `RECOMPUTE_FAILED` has
 *  always said. Returned rather than thrown because a thrown sentence is replaced by Next in a
 *  production build, so the prefix `wrap` matched on never arrived and a saved hold read RED.
 *
 *  Any message that is NOT our own authored `RECOMPUTE_FAILED` sentence is REPLACED rather than
 *  echoed. recomputeOptionRelease throws only that sentence today, but this is the one message an
 *  operator is told to trust, and an unexpected throw here could carry raw driver text into it. */
function savedButFrom(e: unknown): HoldWriteOutcome {
  const m = e instanceof Error ? e.message : String(e);
  return holdSavedBut(m.startsWith(RECOMPUTE_FAILED) ? m : `${RECOMPUTE_FAILED}: ${RECOMPUTE_DB_CAUSE}`);
}

/** Recompute the reservation's option-release deadline from its holds.
 *  OWNER RULE (S3e-2): a manually entered deadline is NEVER destroyed. The derived value takes
 *  over only when at least one BINDING hold (status 'held', or legacy confirmed = true) actually
 *  carries a release date. No holds, or holds that bind nothing → the manual date stays. */
async function recomputeOptionRelease(
  supabase: Awaited<ReturnType<typeof actionContext>>["supabase"], reservationId: string,
): Promise<void> {
  const { data: holds, error: eh } = await supabase.from("reservation_hold")
    .select("confirmed, release_date, rooms, status, rooms_released").eq("reservation_id", reservationId);
  if (eh) throw new Error(`${RECOMPUTE_FAILED}: ${RECOMPUTE_DB_CAUSE}`);  // never swallow — it would go stale
  if (!holds || holds.length === 0) return;
  const derived = deriveOptionRelease(holds as Hold[]);
  if (derived === null) return;                    // nothing binds → keep the manual deadline
  const { data: cur, error: er } = await supabase.from("reservation")
    .select("option_release_date").eq("id", reservationId).single();
  if (er) throw new Error(`${RECOMPUTE_FAILED}: ${RECOMPUTE_DB_CAUSE}`);
  if (cur && cur.option_release_date === derived) return;   // no real change → no write
  const { data: upd, error: eu } = await supabase.from("reservation")
    .update({ option_release_date: derived, updated_at: new Date().toISOString() })
    .eq("id", reservationId).select("id");
  if (eu) throw new Error(`${RECOMPUTE_FAILED}: ${RECOMPUTE_DB_CAUSE}`);
  // An UPDATE that RLS filters out comes back SUCCESSFUL with zero rows — there is no error to
  // catch. Without this the screen would report the hold saved and quietly keep the stale deadline.
  // Today every role the app lets write a hold is also inside the reservation write scope
  // (can_manage — proven over the F1 matrix in holdGuards.test.ts), so this can only fire on a real
  // anomaly; after 0079 it is the difference between a visible failure and a wrong date.
  if (!upd?.length) throw new Error(`${RECOMPUTE_FAILED}: the reservation was not writable.`);
}

/** The columns of the row a patch is validated against (cross-field 0078 CHECKs need them). */
type CurrentHold = {
  reservation_id: string;
  rooms: number; rooms_released: number | null;
  check_in: string | null; check_out: string | null;
  status: string | null; confirmed: boolean;
};

/** Validate + normalize an already-authorized patch against the current row, mirroring the 0078
 *  CHECK constraints so the user sees a readable message instead of a raw Postgres error. */
function normalizeHoldPatch(patch: Record<string, unknown>, cur: CurrentHold): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if ("hotel_name" in patch) out.hotel_name = parseHotelName(patch.hotel_name);
  if ("supplier_id" in patch) out.supplier_id = uuidOrNull(patch.supplier_id);
  if ("note" in patch) out.note = cap(String(patch.note ?? ""), HOLD_NOTE_MAX) || null;
  if ("room_type" in patch) out.room_type = parseRoomType(patch.room_type);
  if ("release_date" in patch) out.release_date = parseHoldDate(patch.release_date, "Release date");

  // rooms / rooms_released are one CHECK together: rooms_released <= rooms, both >= 0.
  const rooms = "rooms" in patch ? parseRooms(patch.rooms) : Number(cur.rooms) || 0;
  const released = "rooms_released" in patch
    ? parseRoomsReleased(patch.rooms_released, rooms) : Number(cur.rooms_released) || 0;
  if ("rooms" in patch) {
    if (released > rooms)
      throw new Error(`This hold has ${released} released room(s) — it cannot be reduced to ${rooms}.`);
    out.rooms = rooms;
  }
  if ("rooms_released" in patch) out.rooms_released = released;

  // check_out >= check_in, evaluated against whichever side the patch does not carry.
  if ("check_in" in patch || "check_out" in patch) {
    const st = parseStayDates("check_in" in patch ? patch.check_in : cur.check_in,
      "check_out" in patch ? patch.check_out : cur.check_out);
    if ("check_in" in patch) out.check_in = st.checkIn;
    if ("check_out" in patch) out.check_out = st.checkOut;
  }
  return { ...out, ...normalizeHoldState(patch, cur) };
}

/** Keep the 0078 lifecycle `status` and the legacy boolean `confirmed` in step, so both the new
 *  and the old reading of a hold agree (holds.holdBinds accepts either). Un-ticking "confirmed"
 *  is an ordinary edit — it sends the hold back to waiting, it does NOT release or cancel it.
 *
 *  `status` is the source of truth whenever it is present: `confirmed` is then DERIVED from it and
 *  any `confirmed` the caller also sent is ignored. Honouring both independently would allow
 *  {status:'held', confirmed:false} — a row that binds the deadline (holdBinds → true) but renders
 *  as "Waiting". The two fields can never be written into disagreement. */
function normalizeHoldState(patch: Record<string, unknown>, cur: CurrentHold): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if ("status" in patch) {
    out.status = parseHoldStatus(patch.status);
    out.confirmed = out.status === "held";
  } else if ("confirmed" in patch) {
    const c = !!patch.confirmed;
    out.confirmed = c;
    if (c) out.status = "held";
    else if (parseHoldStatus(cur.status) === "held") out.status = "requested";
  }
  return out;
}

type Stay = { hotelId?: string; hotelName?: string; nights?: unknown };

/** Seed one hold per hotel from the frozen snapshot (idempotent — only if none yet).
 *
 *  PFR-E1-C — it returns WHICH of its three decisions it reached, not a bare count. The count used
 *  to be 0 for two different answers — "this reservation already has holds" and "the booking names
 *  no hotel" — and the client, which can only test truthiness, printed the no-hotel sentence for
 *  both. On a retry after a reload an operator was told their booking has no hotels while the
 *  hotels sat in the table in front of them. Only this function knows which branch it took, so only
 *  this function can say. Nothing about what is WRITTEN changes: the idempotency guard, the row
 *  shape, the revalidates and every throw are exactly as they were. */
export async function createDefaultHolds(reservationId: string): Promise<DraftHoldsResult> {
  const { supabase, userId, role } = await actionContext();
  assertHoldAction(role, "create");
  const { data: r, error } = await supabase.from("reservation")
    .select("tenant_id, office_id, start_date, snapshot, status").eq("id", reservationId).single();
  // Same discipline as updateHold: "no such reservation" and "RLS hid it from you" get ONE message,
  // so a caller cannot probe which reservations exist. Any other error keeps its own text.
  if (error) throw new Error(isMissingRow(error) ? NOT_FOUND : HOLD_READ_FAILED);
  // Read from the row we already have — no second round-trip just to learn the status.
  if (isClosedReservation(r.status)) throw new Error(RESERVATION_CLOSED);

  // FAIL CLOSED. Discarding this error yields count = null → (null ?? 0) > 0 is false → a second
  // default set is seeded on top of the first, and no unique constraint exists to catch it.
  const { count, error: ec } = await supabase.from("reservation_hold")
    .select("id", { count: "exact", head: true }).eq("reservation_id", reservationId);
  if (ec) throw new Error(HOLD_READ_FAILED);
  // IDEMPOTENCY, unchanged — same guard, same position, same "write nothing". Only the ANSWER is
  // now distinguishable from the no-hotel one below.
  if ((count ?? 0) > 0) return { kind: "already_has_holds" };

  const snap = (r.snapshot ?? {}) as { stays?: Stay[]; checkIns?: unknown };
  const stays = snap.stays ?? [];
  // DR-2 — the RELEASE DEADLINE is computed exactly as before: manual null, checkIn null, anchored
  // on the reservation's arrival. The stay dates seeded below are a DIFFERENT date, and feeding one
  // into the other is the single mistake this slice must not make. Passing the new check-in as the
  // second argument here would silently move every seeded deadline, so the call stays byte-for-byte
  // what it was and a guard pins it.
  const suggested = resolveCreateReleaseDate(null, null, r.start_date as string | null, todayIso());
  // The index is captured BEFORE the filter, and that ordering is the whole correctness of DR-2:
  // snapshot.checkIns is aligned with the FULL stays array, so any dropped stay would shift every
  // later hold onto the previous stay's dates. Wrong dates on a hotel hold are worse than no
  // dates, which is why the pairing happens first. MANUAL-HOTEL-HOLD-01 made the filter keep MORE
  // stays, not fewer, so this ordering matters at least as much as it did — and it is unchanged.
  const rows = stays
    .map((st, index) => ({ st, index }))
    // MANUAL-HOTEL-HOLD-01 — the filter asks whether this IS a hotel stay, not whether it NAMES
    // one. `st.hotelName` truthiness dropped a Manual stay whose name had not been typed yet —
    // a real slot with real nights, priced into the quote, and rendered as `Hotel` by the cost
    // lines, the voucher and the guide sheet — so operations lost the one row somebody has to go
    // and confirm, with no warning. `parseHotelName` below already writes the same authored
    // fallback, so nothing else in this row had to change. The rule is shared with the screen's
    // gate so the two can never disagree about what is draftable.
    .filter(({ st }) => isDraftableStay(st))
    .map(({ st, index }) => ({
      tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
      supplier_id: uuidOrNull(st.hotelId), hotel_name: parseHotelName(st.hotelName),
      rooms: 0, rooms_released: 0, release_date: suggested,
      // Blank stays blank when the booking does not say: seedStayDates returns both null unless the
      // snapshot recorded a real check-in for THIS stay and a whole number of nights beside it.
      ...seedStayDates(snap.checkIns, index, st.nights),
      status: HOLD_DEFAULT_STATUS, confirmed: false, created_by: userId,
    }));
  // The snapshot named no hotel. Reached ONLY here, after the idempotency guard above has already
  // let this reservation through as empty — which is what makes the sentence it produces true.
  if (rows.length === 0) return { kind: "no_hotel" };
  const { error: ei } = await supabase.from("reservation_hold").insert(rows);
  if (ei) throw new Error(
    isMissingReservationForHold(ei) ? NOT_FOUND
      : wasRefusedByDatabase(ei) ? HOLD_WRITE_FAILED
        : HOLD_ADD_UNCONFIRMED);
  revalidatePath(`/reservations/${reservationId}`);
  revalidatePath("/reservations");   // the list shows the option deadline too — same as the other three actions
  // `count` is rows.length and is therefore ≥ 1: the empty case returned `no_hotel` above, so a
  // `seeded` result never carries a zero.
  return { kind: "seeded", count: rows.length };
}

export interface HoldInput {
  hotelName: string; supplierId?: string | null; rooms?: number | string | null;
  releaseDate?: string | null; confirmed?: boolean; note?: string;
  roomType?: string | null; checkIn?: string | null; checkOut?: string | null; status?: string | null;
}

/**
 * Create ONE hold.
 *
 * @returns `null` when the hold is on the record, or the LOST-ANSWER sentence when the database
 *          never answered — which the caller renders AMBER. Returned rather than thrown for the
 *          two reasons in the module header: a thrown sentence is replaced by Next in production,
 *          and a red "we do not know" is what invites the second press on a table with no unique
 *          constraint. DECIDED refusals still throw, and still read red.
 */
export async function addHold(reservationId: string, input: HoldInput): Promise<HoldWriteOutcome> {
  const { supabase, userId, role } = await actionContext();
  // NOT merely "create". A new hold may carry values that EDITING the same row would need
  // Supervisor+ for, and creating must clear the SAME field matrix: an explicit release date is an
  // `extend`, a released/cancelled birth status is a `release`/`cancel`. Guarding only `create`
  // let a Regular choose any deadline here and roll it up onto the reservation via
  // recomputeOptionRelease — the very hole setOptionReleaseDate closes one screen away.
  assertHoldCreateAllowed(role, input);
  const { data: r, error } = await supabase.from("reservation")
    .select("tenant_id, office_id, start_date, status").eq("id", reservationId).single();
  if (error) throw new Error(isMissingRow(error) ? NOT_FOUND : HOLD_READ_FAILED);   // never leak which
  if (isClosedReservation(r.status)) throw new Error(RESERVATION_CLOSED);        // block_archived_edit

  const rooms = parseRooms(input.rooms);
  const { checkIn, checkOut } = parseStayDates(input.checkIn, input.checkOut);
  const explicitStatus = input.status != null && String(input.status).trim() !== "";
  const status = explicitStatus ? parseHoldStatus(input.status)
    : (input.confirmed === true ? "held" : HOLD_DEFAULT_STATUS);
  // `confirmed` is DERIVED from the resolved status, never taken from the caller — exactly the rule
  // normalizeHoldState applies on update. Honouring both independently allowed the insert of
  // {status:'held', confirmed:false}: a row that BINDS the deadline (holdBinds reads status) while
  // the UI chip renders "Waiting" (reads confirmed) — the disagreement the update path forbids.
  const confirmed = status === "held";
  // HOLD-SEED-0-ROOMS[B]: a hold born 'held' must stand on rooms. Judged on the RESOLVED status
  // above, not on the caller's fields, so { confirmed: true } and { status: 'held' } are refused
  // alike. A new hold has nothing released yet, hence rooms_released: 0.
  assertHoldRoomsBeforeConfirm({ rooms, rooms_released: 0 }, { status });

  const { error: ei } = await supabase.from("reservation_hold").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    supplier_id: uuidOrNull(input.supplierId), hotel_name: parseHotelName(input.hotelName),
    room_type: parseRoomType(input.roomType), rooms, rooms_released: 0,
    check_in: checkIn, check_out: checkOut,
    // A manually entered deadline always wins; otherwise suggest one instead of leaving it empty.
    // The ANCHOR of that suggestion is ROLE-GATED. check_in is an `edit` field, but here it FEEDS
    // the deadline (anchor − lead days), so passing checkIn = target + 30d handed a Regular the
    // very date it is refused on an edit — and 0079 cannot close it, since `regular` is inside the
    // DB manage scope. Only an `extend` holder may anchor on their own check-in; everyone else
    // anchors on the reservation's own start date. The check_in COLUMN below is unaffected.
    release_date: resolveCreateReleaseDate(
      input.releaseDate, createReleaseAnchor(role, checkIn), r.start_date as string | null, todayIso()),
    status, confirmed, note: cap(input.note, HOLD_NOTE_MAX) || null, created_by: userId,
  });
  if (ei) {
    // DECIDED — a real SQLSTATE came back, so the statement rolled back. Thrown, so it reads RED.
    if (isMissingReservationForHold(ei)) throw new Error(NOT_FOUND);
    if (wasRefusedByDatabase(ei)) throw new Error(HOLD_WRITE_FAILED);
    // LOST — the row MAY be on the record. Returned, so the caller renders it AMBER. Returned
    // HERE, before the recompute below, so this path skips it exactly as the old throw did.
    return holdUnconfirmed(HOLD_ADD_UNCONFIRMED);
  }
  // NO REVALIDATE — and this is the third form of the same lesson. These two lines used to sit
  // BELOW the await (a RECOMPUTE_FAILED skipped the refresh); PR #110 moved them into a `finally`
  // so they could not be skipped; and PR #117 put the outcome-forming `catch` beside them. That
  // left the last version of the hazard: `revalidatePath` sets `pathWasRevalidated`, and Next
  // reads exactly that flag to decide whether to render the page INTO THIS RESPONSE
  //     skipPageRendering ||= workStore.pathWasRevalidated === undefined || … ActionDidNotRevalidate
  // so these calls were opting a committed hold into a same-response render of two force-dynamic
  // routes — the heavy render W3-004-A identified as the 503 source. A failure there reaches the
  // browser as an error, `wrap` paints it RED, and the outcome this function carefully computed is
  // never read. Red over a hold that landed is how the duplicate gets entered.
  //
  // Nothing is lost by dropping them. Both routes are `force-dynamic`, so there is no cached
  // render to invalidate server-side, and the client already refreshes unconditionally in
  // `wrap`'s finally — `router.refresh()` bumps the GLOBAL segment-cache version, so the
  // reservations LIST is invalidated too, which is what these calls were reaching for. Same
  // decision, same reasoning, as headerActions / dayActions / serviceLineActions in PR #113.
  let outcome: HoldWriteOutcome = holdSaved();
  try { await recomputeOptionRelease(supabase, reservationId); }
  catch (e) { outcome = savedButFrom(e); }
  // Reached whenever the insert was CONFIRMED. `outcome` is a clean `saved` unless the recompute
  // failed, in which case it carries the authored SAVED_BUT sentence — RETURNED now rather than
  // thrown, because a thrown one is replaced by Next in production and the hold, which really is
  // on the record, was being reported as a red failure.
  return outcome;
}

export async function updateHold(id: string, reservationId: string, patch: Record<string, unknown>): Promise<HoldWriteOutcome> {
  const { supabase, role } = await actionContext();
  if (!isUuid(String(id ?? "").trim())) return holdRefused(NOT_FOUND);

  const requested: Record<string, unknown> = {};
  for (const k of HOLD_UPDATABLE_FIELDS) if (k in patch) requested[k] = patch[k];
  // A blank status is NOT "leave it alone": it would fall through to the default and silently
  // un-confirm a held hold. Refuse it rather than guess what the caller meant.
  if ("status" in requested && String(requested.status ?? "").trim() === "")
    return holdRefused(HOLD_STATUS_REQUIRED);
  // The role gate, before any read or write. The guard is unchanged and still throws; only the
  // BOUNDARY changed — see guardRefusal. Same for every `guardRefusal(` below.
  const notAllowed = guardRefusal(() => assertHoldPatchAllowed(role, requested));
  if (notAllowed) return holdRefused(notAllowed);

  const { data: cur, error: ec } = await supabase.from("reservation_hold")
    .select("reservation_id, rooms, rooms_released, check_in, check_out, status, confirmed")
    .eq("id", id).single();
  if (ec) return holdRefused(isMissingRow(ec) ? NOT_FOUND : HOLD_READ_FAILED);
  if (!cur) return holdRefused(NOT_FOUND);
  const row = cur as CurrentHold;

  // The ROW decides which reservation is recomputed and revalidated — never the caller's argument.
  // Trusting the argument would recompute a foreign reservation and leave the real one stale.
  const ownerId = String(row.reservation_id ?? "");
  if (reservationId && ownerId && ownerId !== reservationId) return holdRefused(NOT_FOUND);
  const target = ownerId || reservationId;

  // Releasing or cancelling is a Supervisor+ decision, so RE-OPENING or editing a closed hold needs
  // the same authority. Without this, `regular` could undo a supervisor's release with
  // {status:'held'} — statusAction('held') classifies as a plain `edit`. The rule itself lives in
  // holdGuards so it is unit-tested behaviourally rather than pinned as a string in this file.
  const closed = guardRefusal(() => assertHoldNotClosed(role, row.status));
  if (closed) return holdRefused(closed);
  // block_archived_edit — 0078 deferred it here
  const readOnly = await guardRefusalAsync(() => assertReservationOpen(supabase, target));
  if (readOnly) return holdRefused(readOnly);

  // …and the mirror image of that rule: taking a CONFIRMED hold back OUT of `held` is a downgrade
  // of secured space, not an edit. It also disarms the room-cut guard below — un-hold first and
  // the row "binds nothing", so cutting it to 0 reads as an ordinary edit. Both halves are needed.
  const unheld = guardRefusal(() => assertHoldNotUnheld(role, row, requested));
  if (unheld) return holdRefused(unheld);

  // CUTTING the room count on a BINDING hold gives hotel space back — the same real-world act as
  // Release, reached through a field the matrix calls a plain `edit`. Without this a Regular could
  // take a 20-room held allotment to 0 (heldRooms → 0) and hand the whole block back while the
  // status still read "Held". Only the CURRENT row can tell an allotment cut from an increase, so
  // the rule cannot live in the value-only field matrix.
  if ("rooms" in requested) {
    const binds = holdBinds({
      confirmed: row.confirmed, status: row.status, rooms: row.rooms, release_date: null,
    });
    // parseRooms is inside the guard as well: it refuses an unreadable count with its own authored
    // sentence, and that sentence used to leave the action as a throw exactly like the rest.
    const cut = guardRefusal(() => assertHoldAction(role, roomsChangeAction(row.rooms, parseRooms(requested.rooms), binds)));
    if (cut) return holdRefused(cut);
  }

  // normalizeHoldPatch mirrors the 0078 CHECK constraints and refuses a shape they would reject —
  // an inverted stay, a released-rooms cut, a date that is not a date. Authored sentences, all of
  // them, and all of them previously thrown out of the action and replaced by a digest.
  let clean: Record<string, unknown> = {};
  const badShape = guardRefusal(() => { clean = normalizeHoldPatch(requested, row); });
  if (badShape) return holdRefused(badShape);
  // HOLD-SEED-0-ROOMS[B]: refuse to mark a hold Confirmed/Held while it stands on no rooms.
  // Judged on `clean`, AFTER normalizeHoldState has resolved status vs the legacy boolean, so the
  // two spellings of "confirm" cannot diverge — and on the rooms the patch itself carries, so
  // typing a count and confirming in the SAME save is allowed. A patch that does not touch the
  // state is not a confirmation, so an existing 0-room held row stays editable and releasable.
  // THE ALPHA'S B3, EXACTLY. PR #137 seeds a converted quotation's holds at 0 rooms, so the very
  // first thing an operator does to one of those rows — tick Confirmed — lands here, and here is
  // where the digest came from. The refusal is right and stays; only its transport changes.
  const noRooms = guardRefusal(() => assertHoldRoomsBeforeConfirm(row, clean));
  if (noRooms) return holdRefused(noRooms);
  // COMPARE-AND-SWAP on exactly the columns the guards above judged. Every decision made so far —
  // closed?, un-hold?, is this a room cut? — was taken against a row read a moment ago. Another
  // user confirming the hold, or raising its count, inside that window would turn an approved
  // `edit` into the very release it was checked not to be (a Regular's "5 → 10" landing on a row
  // someone else just took to 20 IS a cut). Matching no row is then the correct outcome.
  let q = supabase.from("reservation_hold").update(clean).eq("id", id);
  // NULL never matches `eq` in PostgREST, so a legacy row carrying no status needs `is`.
  q = row.status === null || row.status === undefined ? q.is("status", null) : q.eq("status", row.status);
  if (row.rooms !== null && row.rooms !== undefined) q = q.eq("rooms", row.rooms);
  if (row.confirmed !== null && row.confirmed !== undefined) q = q.eq("confirmed", row.confirmed);
  const { data, error } = await q.select("id");
  if (error) {
    // DECIDED — the 0078 trigger, then any other real SQLSTATE. Both mean the statement rolled
    // back, so both are RETURNED as `refused` and both read RED. Order preserved: the 0078 map
    // runs first because its code (23503) would also satisfy wasRefusedByDatabase.
    if (isMissingReservationForHold(error)) return holdRefused(NOT_FOUND);
    if (wasRefusedByDatabase(error)) return holdRefused(HOLD_WRITE_FAILED);
    // LOST — no SQLSTATE, so the update MAY have landed. RETURNED, so the caller renders it
    // AMBER: a thrown sentence is replaced by Next in production and would have arrived RED,
    // and red on a write that may have committed is what teaches an operator to press again.
    // Returned HERE, before the recompute, exactly as addHold does with its own lost answer —
    // there is no committed write to roll a deadline up from when we do not know it happened.
    return holdUnconfirmed(HOLD_UPDATE_UNCONFIRMED);
  }
  // The row was readable a line ago, so "zero rows" here is a lost race or a write-scope refusal —
  // NOT_FOUND ("Not found or not permitted") would send the user looking for a hold they can see.
  if (!data?.length) return holdRefused(HOLD_CHANGED);
  // No revalidate — see addHold: the client refreshes, and these calls only coupled a committed
  // write to a same-response render that can destroy the outcome below.
  let outcome: HoldWriteOutcome = holdSaved();
  try { await recomputeOptionRelease(supabase, target); }
  catch (e) { outcome = savedButFrom(e); }
  return outcome;
}

/** Give the held space back — Supervisor+. Soft: the line stays on the record for history. */
export async function releaseHold(id: string, reservationId: string): Promise<HoldWriteOutcome> {
  return await updateHold(id, reservationId, { status: "released" });
}

/** Cancel the hold — Supervisor+. Soft, same as release but records a different reason. */
export async function cancelHold(id: string, reservationId: string): Promise<HoldWriteOutcome> {
  return await updateHold(id, reservationId, { status: "cancelled" });
}

/** PHYSICAL delete — Admin/Master only. Everyone else releases or cancels instead, which keeps
 *  the line (and its 0078 audit trail) on the reservation. */
export async function deleteHold(id: string, reservationId: string): Promise<HoldWriteOutcome> {
  const { supabase, role } = await actionContext();
  // HHR-01 — the row's ✕ is a visible row control like every other one, so its refusal travels the
  // same way. Same guards, same order, same meanings: only the transport changed.
  const notAllowed = guardRefusal(() => assertHoldAction(role, "delete"));
  if (notAllowed) return holdRefused(notAllowed);
  if (!isUuid(String(id ?? "").trim())) return holdRefused(NOT_FOUND);
  // block_archived_edit. The reservation must be read BEFORE the delete — afterwards the row is
  // gone and there is nothing left to resolve the owner from. Which reservation is decided by the
  // ROW, never by the argument, exactly as the delete's own filter does one line below.
  const { data: pre, error: ep } = await supabase.from("reservation_hold")
    .select("reservation_id").eq("id", id).single();
  if (ep) return holdRefused(isMissingRow(ep) ? NOT_FOUND : HOLD_READ_FAILED);
  const owner = String(pre?.reservation_id ?? "");
  if (reservationId && owner && owner !== reservationId) return holdRefused(NOT_FOUND);
  const readOnly = await guardRefusalAsync(() => assertReservationOpen(supabase, owner || reservationId));
  if (readOnly) return holdRefused(readOnly);
  // Filtered by BOTH keys. updateHold refuses a hold that belongs to a different reservation than
  // the caller named by reading the row first; a DELETE has nothing left to look at afterwards, so
  // the check has to live in the filter — a mismatch simply matches no row, deletes nothing, and
  // comes back as NOT_FOUND below. (A blank reservationId keeps the old tolerant behaviour.)
  const del = supabase.from("reservation_hold").delete().eq("id", id);
  const { data, error } = await (reservationId ? del.eq("reservation_id", reservationId) : del)
    .select("id, reservation_id");
  if (error) {
    // DECIDED — a real SQLSTATE, so nothing was deleted. RETURNED as `refused`, so it reads RED.
    if (wasRefusedByDatabase(error)) return holdRefused(HOLD_DELETE_FAILED);
    // LOST — the row MAY already be gone. RETURNED, so the caller renders it AMBER; same
    // reasoning as the update above, and the same placement before the recompute.
    return holdUnconfirmed(HOLD_DELETE_UNCONFIRMED);
  }
  const row = data?.[0];
  if (!row) return holdRefused(NOT_FOUND);
  // Recompute the reservation the deleted row actually belonged to, not the one we were told.
  const target = String(row.reservation_id ?? "") || reservationId;
  // No revalidate — see addHold.
  let outcome: HoldWriteOutcome = holdSaved();
  try { await recomputeOptionRelease(supabase, target); }
  catch (e) { outcome = savedButFrom(e); }
  return outcome;
}
