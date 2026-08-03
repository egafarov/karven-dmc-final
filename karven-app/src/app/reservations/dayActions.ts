"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { addDaysStr } from "@/lib/quote/build";
import { hasStartDate } from "@/lib/quote/startDate";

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
// A plain thrown Error, not the KARVEN_REFUSED marker: this action is called through `wrap` in
// ReservationDetailClient, which prints `e.message` directly and has no marker decoder, so a
// marker here would be shown to the operator as literal text. Same choice, same reason, as the
// authored sentences in optionalActions.ts. Not exported — a "use server" module may only export
// async actions — so the wording is pinned from the source by dayActionsStartDateRefusal.test.ts.
//
// HONEST LIMIT: in production Next replaces a thrown action message with a generic sentence plus a
// digest (recorded in optionalActionsSanitized.test.ts). The operator therefore sees a RED "could
// not complete" rather than this exact sentence — but red is correct, nothing was written, and the
// button stays available. Carrying the exact wording across that boundary needs a change in the
// CALLER, which is outside this slice.
const DAY_PLAN_NEEDS_START_DATE =
  "Add a reservation start date before generating the day-by-day plan. Nothing has been created.";

/** Build a skeleton day plan from the reservation snapshot (idempotent — only if empty).
 *  One day per night + a final departure day; hotel pre-filled from the stay covering each night. */
export async function generateDaysFromSnapshot(reservationId: string): Promise<number> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase
    .from("reservation").select("tenant_id, office_id, start_date, snapshot").eq("id", reservationId).single();
  if (error) throw new Error(error.message);

  const { count } = await supabase.from("itinerary_day").select("id", { count: "exact", head: true }).eq("reservation_id", reservationId);
  if ((count ?? 0) > 0) return 0;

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
  if (start === null) throw new Error(DAY_PLAN_NEEDS_START_DATE);
  const totalNights = stays.reduce((n, s) => n + (Number(s.nights) || 0), 0);

  // map each night offset -> hotel name
  const hotelByOffset: string[] = [];
  let off = 0;
  for (const s of stays) { for (let k = 0; k < (Number(s.nights) || 0); k++) hotelByOffset[off++] = s.hotelName; }

  const dayCount = Math.max(1, totalNights + 1); // nights + departure day
  const rows = Array.from({ length: dayCount }, (_, i) => ({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    day_no: i + 1, day_date: addDaysStr(start, i),
    title: i === 0 ? "Arrival" : i === dayCount - 1 ? "Departure" : `Day ${i + 1}`,
    hotel: i < totalNights ? (hotelByOffset[i] ?? null) : null,
    created_by: userId,
  }));
  const { error: ei } = await supabase.from("itinerary_day").insert(rows);
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
  return rows.length;
}

export interface DayInput { day_no?: number; day_date?: string | null; title?: string; summary?: string; hotel?: string; guide?: string; transport?: string; meals?: string; notes?: string }

export async function addDay(reservationId: string, input: DayInput): Promise<void> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) throw new Error(error.message);
  const { data: last } = await supabase.from("itinerary_day").select("day_no").eq("reservation_id", reservationId).order("day_no", { ascending: false }).limit(1).maybeSingle();
  const nextNo = (last?.day_no ?? 0) + 1;
  const { error: ei } = await supabase.from("itinerary_day").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    day_no: input.day_no ?? nextNo, day_date: input.day_date ?? null, title: input.title ?? `Day ${nextNo}`,
    created_by: userId,
  });
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
}

export async function updateDay(id: string, reservationId: string, patch: Record<string, unknown>): Promise<void> {
  const { supabase } = await actionContext();
  const allowed = ["day_no", "day_date", "title", "summary", "hotel", "guide", "transport", "meals", "notes"];
  const clean: Record<string, unknown> = {};
  for (const k of allowed) if (k in patch) clean[k] = patch[k];
  const { data, error } = await supabase.from("itinerary_day").update(clean).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}

export async function deleteDay(id: string, reservationId: string): Promise<void> {
  const { supabase } = await actionContext();
  const { data, error } = await supabase.from("itinerary_day").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}
