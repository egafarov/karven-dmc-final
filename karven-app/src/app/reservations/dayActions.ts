"use server";

import { actionContext } from "@/lib/supabase/actionContext";
import { addDaysStr } from "@/lib/quote/build";
import { hasStartDate } from "@/lib/quote/startDate";
import { dayPlanDayCount } from "@/lib/reservation/dayPlanSpan";

type Stay = { hotelName: string; nights: number };

// Q-SD/D — GENERATE DAYS REFUSES, IT DOES NOT INVENT.
//
// This line used to end in a wall clock:
//     const start = r.start_date || snap.startDate || <the UTC day>;
// so a reservation with no start date anywhere got a day-by-day plan dated from whatever day the
// server happened to be having. Those dates are then printed on the voucher and the guide sheet
// and read by operations — an invented date is not a placeholder, it is a wrong instruction to a
// driver. PR #99 removed exactly this defect from the quotation builder; the same rule now holds
// on this write path. Since PR #99 a snapshot startDate may legitimately be "", which is falsy,
// so the fallback had become MORE reachable, not less.
//
// Validated, not truthiness-checked: a snapshot can carry junk in `startDate`, and `addDaysStr`
// builds an Invalid Date from junk and THROWS on toISOString — which would have surfaced as a raw
// "Invalid time value" in the operator's face. `hasStartDate` is the same validator PR #99 uses,
// so the builder and this action cannot disagree about what a usable start date is.
//
// ── A-006 (alpha) — WHAT CHANGED, AND WHY IT IS THE SAME DECISION, NOT A NEW ONE ─────────────
//
// 1. THE REFUSAL IS NOW RETURNED INSTEAD OF THROWN — and this slice is the follow-up the previous
//    author asked for by name. Their own note read: "HONEST LIMIT: in production Next replaces a
//    thrown action message with a generic sentence plus a digest. The operator therefore sees a
//    RED 'could not complete' rather than this exact sentence … Carrying the exact wording across
//    that boundary needs a change in the CALLER, which is outside this slice." The alpha addendum
//    asks for exactly that: fail closed with an authored VISIBLE message. A returned value is
//    ordinary serialized data and is not masked, so the sentence now arrives intact; the caller
//    re-throws it locally, where `wrap` prints it verbatim. The owner's "refuse, do not invent"
//    decision is untouched — only the transport of the refusal is.
//
// 2. THE DAY COUNT ASKS THE BOOKING, NOT ONLY THE SNAPSHOT. `dayCount` was
//    `Math.max(1, totalNights + 1)` with the nights summed from `snapshot.stays`. directActions.ts
//    freezes a direct snapshot as `{ direct, saleCurrency, fx, startDate }` and states in its own
//    comment that stays/program/results are ABSENT — so every direct reservation, of any length,
//    generated exactly ONE day and reported "Generated 1-day skeleton from the booking." Alpha
//    hit this on a 10–12 Sep 2026 booking that needed 3. The nights + 1 rule is UNCHANGED and the
//    stays still win whenever they yield anything; `dayPlanDayCount` only adds the reservation's
//    own persisted start_date/end_date as a second source, exactly as the start date above
//    already prefers the column and then the snapshot. When neither source can say, it refuses
//    rather than floor to 1 — a guessed single day is indistinguishable on screen from a computed
//    one, and it reaches the voucher either way.
//
// 3. NO REVALIDATE. Every action here used to end in `revalidatePath('/reservations/{id}')`.
//    W3-004-A removed that from serviceLineActions.ts and the reasoning transfers verbatim: it is
//    NOT the cause of the 503s — heavy `force-dynamic` route renders are the likely root cause,
//    and lightening them is a later slice — but it COUPLES a committed write to one of those
//    fragile renders inside the same response, so a render failure surfaces as "the save failed".
//    ReservationDetailClient is the only caller and its `wrap` already calls `router.refresh()` in
//    a `finally`, on success and on failure alike, so the screen still updates.
//
// A plain thrown Error, not the KARVEN_REFUSED marker: this action is called through `wrap` in
// ReservationDetailClient, which prints `e.message` directly and has no marker decoder, so a
// marker here would be shown to the operator as literal text. Same choice, same reason, as the
// authored sentences in optionalActions.ts. This module therefore imports nothing from
// lib/ui/saveOutcome — the sentences below are authored here and sanitise by construction,
// because no database text is ever put into them in the first place.
//
// Not exported — a "use server" module may only export async functions and types — so the wording
// is pinned from the source by dayActionsStartDateRefusal.test.ts.
const DAY_PLAN_NEEDS_START_DATE =
  "Add a reservation start date before generating the day-by-day plan. Nothing has been created.";

/** A-006 — the start date is real but the LENGTH is not knowable: no stays to count nights from,
 *  and no usable end date on the reservation either. Refused rather than floored to a single day,
 *  because a one-row plan looks generated and decided and then prints on the voucher. */
const DAY_PLAN_NEEDS_END_DATE =
  "Add the reservation end date before generating the day-by-day plan — KARVEN counts the days " +
  "from the booking's own dates. Nothing has been created.";

/** The reservation could not be read. The insert had not been attempted, so nothing is on the
 *  record whichever way the read failed. */
const DAY_PLAN_READ_FAILED =
  "KARVEN could not open this reservation. Nothing has been created. Reload the page and try again.";

/** The insert was REFUSED by the database (a real SQLSTATE came back, so it rolled back). No
 *  database text is echoed — an operator can act on none of it. */
const DAY_PLAN_WRITE_REFUSED =
  "KARVEN could not create the day-by-day plan. Nothing has been created. " +
  "Reload the reservation and check its day plan before trying again.";

/** Build a skeleton day plan from the reservation snapshot (idempotent — only if empty).
 *  One day per night + a final departure day; hotel pre-filled from the stay covering each night.
 *
 *  @returns `created` = rows written (0 when a plan already exists), and `refusal` = an authored
 *           operator sentence when nothing was created. Returned rather than thrown so the wording
 *           survives Next's production masking; the caller re-throws it locally for `wrap`.
 *           A THROWN error from here means the answer was lost — see the note on that path. */
export async function generateDaysFromSnapshot(
  reservationId: string,
): Promise<{ created: number; refusal: string | null }> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase
    .from("reservation").select("tenant_id, office_id, start_date, end_date, snapshot").eq("id", reservationId).single();
  if (error) return { created: 0, refusal: DAY_PLAN_READ_FAILED };

  const { count } = await supabase.from("itinerary_day").select("id", { count: "exact", head: true }).eq("reservation_id", reservationId);
  if ((count ?? 0) > 0) return { created: 0, refusal: null };

  const snap = (r.snapshot ?? {}) as { stays?: Stay[]; checkIns?: string[]; startDate?: string };
  const stays = snap.stays ?? [];
  // The reservation column wins, then the snapshot. There is no third source: if neither holds a
  // real day, this reservation does not have a start date yet and no plan can honestly be built.
  const start = hasStartDate(r.start_date) ? r.start_date
    : hasStartDate(snap.startDate) ? snap.startDate
    : null;
  // Refused BEFORE the rows are built and before any insert — nothing is half-written, and there is
  // nothing for the operator to go and check. Deliberately placed AFTER the idempotency check
  // above: if a plan already exists the honest answer is "already exists", not "add a start date"
  // for something nobody needs to generate.
  if (start === null) return { created: 0, refusal: DAY_PLAN_NEEDS_START_DATE };
  const totalNights = stays.reduce((n, s) => n + (Number(s.nights) || 0), 0);

  // map each night offset -> hotel name
  const hotelByOffset: string[] = [];
  let off = 0;
  for (const s of stays) { for (let k = 0; k < (Number(s.nights) || 0); k++) hotelByOffset[off++] = s.hotelName; }

  // nights + 1, with the booking's own dates as the second source. Null = the booking does not say.
  const dayCount = dayPlanDayCount(totalNights, start, r.end_date);
  if (dayCount === null) return { created: 0, refusal: DAY_PLAN_NEEDS_END_DATE };
  const rows = Array.from({ length: dayCount }, (_, i) => ({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    day_no: i + 1, day_date: addDaysStr(start, i),
    title: i === 0 ? "Arrival" : i === dayCount - 1 ? "Departure" : `Day ${i + 1}`,
    hotel: i < totalNights ? (hotelByOffset[i] ?? null) : null,
    created_by: userId,
  }));
  const { error: ei } = await supabase.from("itinerary_day").insert(rows);
  if (ei) {
    // Decided vs lost answer (CC-26). A SQLSTATE means the database ruled and rolled back, so the
    // authored refusal is true. Without one the answer was lost and the rows MAY be on the record —
    // that case is THROWN, so it lands in `wrap`'s failure branch instead of claiming "nothing has
    // been created". Re-pressing the button after either is safe here in a way it is not on a money
    // screen: this action is idempotent, so a second press on an already-created plan returns
    // "Day plan already exists." rather than a duplicate set of days.
    if (String(ei.code ?? "")) return { created: 0, refusal: DAY_PLAN_WRITE_REFUSED };
    throw new Error("DAY_PLAN_INSERT_LOST_ANSWER");
  }
  return { created: rows.length, refusal: null };
  // No revalidatePath — see note 3 at the top of this file. `wrap` refreshes.
}

export interface DayInput { day_no?: number; day_date?: string | null; title?: string; summary?: string; hotel?: string; guide?: string; transport?: string; meals?: string; notes?: string }

const DAY_ROW_FAILED =
  "KARVEN could not save this day. Reload the reservation and check its day plan before trying again.";

export async function addDay(reservationId: string, input: DayInput): Promise<void> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) throw new Error(DAY_PLAN_READ_FAILED);
  const { data: last } = await supabase.from("itinerary_day").select("day_no").eq("reservation_id", reservationId).order("day_no", { ascending: false }).limit(1).maybeSingle();
  const nextNo = (last?.day_no ?? 0) + 1;
  const { error: ei } = await supabase.from("itinerary_day").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    day_no: input.day_no ?? nextNo, day_date: input.day_date ?? null, title: input.title ?? `Day ${nextNo}`,
    created_by: userId,
  });
  // Authored, never `ei.message`: a policy or constraint sentence names internals an operator can
  // do nothing with. Deliberately does NOT say "nothing was created" — unlike the generate path
  // this one is not idempotent, so a lost answer may well have added the day.
  if (ei) throw new Error(DAY_ROW_FAILED);
}

export async function updateDay(id: string, reservationId: string, patch: Record<string, unknown>): Promise<void> {
  const { supabase } = await actionContext();
  const allowed = ["day_no", "day_date", "title", "summary", "hotel", "guide", "transport", "meals", "notes"];
  const clean: Record<string, unknown> = {};
  for (const k of allowed) if (k in patch) clean[k] = patch[k];
  // `reservationId` used to exist here only to feed `revalidatePath`. Rather than drop it (and
  // change a signature four call sites depend on) it now does real work: the day id is BOUND to
  // its reservation, so a stale or tampered id from another booking matches nothing instead of
  // editing a row on a reservation this screen is not showing. Same guarantee the 0073 RPC gives
  // its service lines — "a mismatched pair cancels nothing" — and RLS still applies on top.
  const { data, error } = await supabase.from("itinerary_day").update(clean)
    .eq("id", id).eq("reservation_id", reservationId).select("id");
  if (error) throw new Error(DAY_ROW_FAILED);
  if (!data?.length) throw new Error("This day is no longer on the reservation, or you are not allowed to change it. Reload the page.");
}

export async function deleteDay(id: string, reservationId: string): Promise<void> {
  const { supabase } = await actionContext();
  // Bound to the reservation for the same reason as updateDay above — and it matters more on a
  // delete, where a mismatched id would otherwise remove a day from a different booking.
  const { data, error } = await supabase.from("itinerary_day").delete()
    .eq("id", id).eq("reservation_id", reservationId).select("id");
  if (error) throw new Error("KARVEN could not remove this day. Reload the reservation and check its day plan before trying again.");
  if (!data?.length) throw new Error("This day is no longer on the reservation, or you are not allowed to remove it. Reload the page.");
}
