"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";

export interface SegmentInput { officeId: string; country?: string; label: string; segmentSell?: number; currency?: string; isLead?: boolean; note?: string }

export async function addSegment(reservationId: string, input: SegmentInput): Promise<void> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase.from("reservation").select("tenant_id").eq("id", reservationId).single();
  if (error) throw new Error(error.message);
  if (!input.officeId) throw new Error("Pick an office for the segment.");
  const { error: ei } = await supabase.from("reservation_segment").insert({
    tenant_id: r.tenant_id, reservation_id: reservationId, office_id: input.officeId,
    country: input.country || null, label: input.label?.trim() || "Segment",
    segment_sell: Number(input.segmentSell) || 0, currency: input.currency || "USD",
    is_lead: !!input.isLead, note: input.note || null, created_by: userId,
  });
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
}

export async function updateSegment(id: string, reservationId: string, patch: Record<string, unknown>): Promise<void> {
  const { supabase } = await actionContext();
  const allowed = ["office_id", "country", "label", "segment_sell", "currency", "is_lead", "note"];
  const clean: Record<string, unknown> = {};
  for (const k of allowed) if (k in patch) clean[k] = patch[k];
  // only one lead per reservation: clear others first when setting this one lead
  if (clean.is_lead === true) await supabase.from("reservation_segment").update({ is_lead: false }).eq("reservation_id", reservationId).eq("is_lead", true);
  const { data, error } = await supabase.from("reservation_segment").update(clean).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}

export async function deleteSegment(id: string, reservationId: string): Promise<void> {
  const { supabase } = await actionContext();
  const { data, error } = await supabase.from("reservation_segment").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}
