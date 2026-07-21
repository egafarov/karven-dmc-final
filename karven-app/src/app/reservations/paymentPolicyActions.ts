"use server";

// S1 / LEG-004 — set (or clear) the reservation's RETURN HOME DATE: the actual date the
// group returns to its HOME COUNTRY. Independent from the local tour end and never
// derived from any other reservation, tour or hotel date. Mirrors the setOptionReleaseDate action
// pattern + the truth/header cancelled-archived guard. The write touches EXACTLY
// return_home_date + updated_at — the 0070 mixed-update guard rejects anything wider,
// and the dedicated DB audit records exactly {reservation_id, old, new}.
import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function setReturnHomeDate(reservationId: string, date: string | null): Promise<void> {
  const { supabase } = await actionContext(); // authenticated client; RLS scopes the reservation

  const clean = date && date.trim() !== "" ? date.trim() : null;
  if (clean !== null) {
    if (!ISO_DATE.test(clean)) throw new Error("Return home date must be a calendar date (YYYY-MM-DD).");
    const d = new Date(clean + "T00:00:00Z");
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== clean)
      throw new Error("Return home date is not a valid calendar date.");
  }

  const { data: r, error: er } = await supabase
    .from("reservation").select("id, status").eq("id", reservationId).single();
  if (er) throw new Error(er.message);
  if (r.status === "cancelled" || r.status === "archived")
    throw new Error("Return home date cannot be edited on a cancelled or archived reservation.");

  const { data, error } = await supabase.from("reservation")
    .update({ return_home_date: clean, updated_at: new Date().toISOString() })
    .eq("id", reservationId).select("id");
  if (error) {
    if (error.message.includes("RESERVATION_RETURN_HOME_MIXED_UPDATE"))
      throw new Error("Return home date must be saved on its own — retry the save.");
    throw new Error(error.message);
  }
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
  revalidatePath("/reservations");
}
