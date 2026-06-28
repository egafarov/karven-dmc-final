"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";

export interface TravelerInput {
  fullName?: string | null; kind?: string; roomNo?: string | null; roomType?: string | null;
  passport?: string | null; dob?: string | null; nationality?: string | null; note?: string | null;
}

export async function addTraveler(reservationId: string, input: TravelerInput): Promise<void> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) throw new Error(error.message);
  const { error: ei } = await supabase.from("traveler").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    full_name: input.fullName?.trim() || null, kind: input.kind === "child" ? "child" : "adult",
    room_no: input.roomNo?.trim() || null, room_type: input.roomType || null,
    passport: input.passport?.trim() || null, dob: input.dob || null, nationality: input.nationality?.trim() || null, note: input.note || null,
    created_by: userId,
  });
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
}

export async function updateTraveler(id: string, reservationId: string, patch: Record<string, unknown>): Promise<void> {
  const { supabase } = await actionContext();
  const allowed = ["full_name", "kind", "room_no", "room_type", "passport", "dob", "nationality", "note"];
  const clean: Record<string, unknown> = {};
  for (const k of allowed) if (k in patch) clean[k] = patch[k];
  const { data, error } = await supabase.from("traveler").update(clean).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}

export async function deleteTraveler(id: string, reservationId: string): Promise<void> {
  const { supabase } = await actionContext();
  const { data, error } = await supabase.from("traveler").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}
