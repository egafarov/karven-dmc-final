"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { cap, oneOf } from "@/lib/validate";

const VIS = ["private", "office", "shared"] as const;

export async function addReservationNote(reservationId: string, body: string, visibility: string): Promise<void> {
  const { supabase, userId, tenantId, officeId } = await actionContext();
  const text = cap(body, 2000)?.trim();
  if (!text) throw new Error("Note is empty.");
  const { error } = await supabase.from("reservation_note").insert({
    tenant_id: tenantId, reservation_id: reservationId, office_id: officeId,
    body: text, visibility: oneOf(visibility, VIS, "office"), created_by: userId,
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/reservations/${reservationId}`);
}

export async function deleteReservationNote(id: string, reservationId: string): Promise<void> {
  const { supabase } = await actionContext();
  const { error } = await supabase.from("reservation_note").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/reservations/${reservationId}`);
}
