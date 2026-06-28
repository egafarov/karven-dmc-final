"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { addDaysStr } from "@/lib/quote/build";

type Stay = { hotelName: string; nights: number };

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
  const start = (r.start_date as string) || snap.startDate || new Date().toISOString().slice(0, 10);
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
