"use server";

// P0-2: save the operational-header fields (route, arrival/departure flights)
// into the reservation snapshot (JSONB). No schema change, no migration.
//
// Safety: the whole snapshot is NEVER accepted from the client — the latest
// snapshot is re-read server-side and only the three capped/trimmed string
// fields are merged into it (mergeHeaderIntoSnapshot, unit-tested to preserve
// all existing keys). RLS scopes which reservations the user may update; the
// update is additionally rejected for cancelled/archived reservations.
//
// ── A-005 (alpha) — WHY THIS FILE CHANGED ────────────────────────────────────
// Alpha: type a Route / Arrival flight / Departure flight, reload, blank, and nothing
// on screen ever said why. Two causes met here, and neither was missing storage.
//
// 1. NO REVALIDATE. This action used to end in `revalidatePath('/reservations/{id}')`.
//    That is the exact coupling W3-004-A removed from serviceLineActions.ts, for the
//    exact reason: it does NOT cause the 503s — heavy `force-dynamic` route renders are
//    the likely root cause of those, and lightening them is a later slice — what it does
//    is put one of those fragile renders BETWEEN a committed UPDATE and its answer, inside
//    the same server-action response. The snapshot write had already landed, the render
//    then failed, and the browser was told the save failed. `ReservationHeader` already
//    calls `router.refresh()` itself and is the ONLY caller of this module, so the screen
//    still updates; what is gone is an expensive render standing between a committed write
//    and its "ok".
//
// 2. THE OUTCOME IS NOW RETURNED, NOT THROWN. Every failure used to leave here as raw
//    `error.message` — Postgres/PostgREST text — into a caller whose entire failure handling
//    was a bare `catch { }`. Raw AND invisible. It is not enough to sanitise it and keep
//    throwing: a thrown action message is replaced by Next in production with a generic
//    sentence plus a digest (optionalActionsSanitized.test.ts), so an authored sentence that
//    is thrown never reaches the operator at all. The contract is therefore:
//        null    → written.
//        string  → the database DECIDED against it; nothing was written; RED.
//        throw   → no usable answer; it MAY be written; AMBER.
//    The sentences live in lib/reservation/headerSave.ts because vitest cannot load a
//    "use server" module, and an untestable sentence rots.
//
// THE DECIDED / LOST-ANSWER SPLIT (CC-26, same rule as invoice + hold actions):
// postgrest-js delivers a dropped socket, an aborted request and a non-JSON 5xx in the SAME
// `error` field a constraint violation arrives in. The discriminator is the CODE. Code present
// ⇒ the database decided ⇒ nothing was written ⇒ safe to say so. Code absent ⇒ the answer was
// lost ⇒ the row MAY already carry the new value ⇒ never "nothing was written", never
// "try again" — so that case is re-thrown into the caller's amber path rather than returned.

import { actionContext } from "@/lib/supabase/actionContext";
import { mergeHeaderIntoSnapshot, type HeaderFieldsPatch } from "@/lib/reservation/header";
import {
  HEADER_READ_FAILED, HEADER_NOT_PERMITTED, HEADER_LOCKED_STATUS, HEADER_SAVE_REFUSED,
} from "@/lib/reservation/headerSave";

/**
 * Save route / arrival flight / departure flight into the reservation snapshot.
 *
 * @returns `null` when the change is on the record, or an operator-facing sentence when the
 *          database decided against it (nothing written). Throws only when no usable answer
 *          came back — the caller renders that as amber "may have been saved".
 */
export async function updateHeaderFields(
  reservationId: string, patch: HeaderFieldsPatch,
): Promise<string | null> {
  const { supabase } = await actionContext(); // authenticated client; RLS enforces tenant/office scope

  const { data: r, error } = await supabase
    .from("reservation").select("id, status, snapshot").eq("id", reservationId).single();
  // Pre-write: a refusal and a lost answer are the SAME outcome here, because the UPDATE has not
  // been attempted. Nothing is on the record either way, so this is safely a red refusal.
  if (error) return HEADER_READ_FAILED;
  if (!r) return HEADER_NOT_PERMITTED;
  if (r.status === "cancelled" || r.status === "archived") return HEADER_LOCKED_STATUS;

  // accept only the three known string fields — anything else in the patch is ignored
  const clean: HeaderFieldsPatch = {};
  if ("route" in patch) clean.route = patch.route;
  if ("flightsArrival" in patch) clean.flightsArrival = patch.flightsArrival;
  if ("flightsDeparture" in patch) clean.flightsDeparture = patch.flightsDeparture;

  const merged = mergeHeaderIntoSnapshot(r.snapshot, clean);
  const { data: upd, error: eu } = await supabase
    .from("reservation").update({ snapshot: merged }).eq("id", reservationId).select("id");
  if (eu) {
    // THE decision point. A SQLSTATE means the database ruled on this statement and rolled it
    // back. No SQLSTATE means we would be guessing — and the guess that tells an operator their
    // work is definitely gone, when it may be saved, is the one this refuses to make. It is
    // thrown rather than returned precisely so it lands in the caller's amber branch.
    //
    // ADDENDUM (Revisor MAJOR): the coded branch used to return `safeDatabaseMessage(eu.message)`.
    // That helper masks a FIXED LIST of Postgres fragments and passes anything unrecognised
    // through — which for real operational failures means most of them: statement/lock timeout,
    // "sorry, too many clients already", a closed connection, an aborted transaction, a full
    // disk. `eu.message` is no longer read at all, so the guarantee no longer rests on a word
    // list. Nothing authored is lost: the only `raise` reachable from an UPDATE of this table is
    // 0070's RESERVATION_RETURN_HOME_MIXED_UPDATE, gated on `return_home_date` changing (this
    // statement writes `snapshot` alone) and a machine token rather than an operator sentence.
    if (String(eu.code ?? "")) return HEADER_SAVE_REFUSED;
    throw new Error("HEADER_SAVE_LOST_ANSWER");
  }
  // The server answered with an empty set: a decision (RLS matched no updatable row), not a
  // lost answer.
  if (!upd?.length) return HEADER_NOT_PERMITTED;
  return null;
  // No revalidatePath — see note 1 at the top of this file. The caller refreshes.
}
