"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { nonNeg, cap, saleCcy } from "@/lib/validate";
import { tourStarted } from "@/lib/reservation/phase";
import { operationalToday } from "@/lib/time/operationalDay";

/** Has the parent tour started? Post-start segment-price corrections require a reason. */
async function segmentTourStarted(
  supabase: Awaited<ReturnType<typeof actionContext>>["supabase"], reservationId: string,
): Promise<boolean> {
  const { data: r } = await supabase.from("reservation").select("status, start_date").eq("id", reservationId).single();
  if (!r) return false;
  // PACK-D: same business-DAY question as the other money actions, now asked about Baku. This
  // decides only whether a post-start segment-price correction needs a REASON - the correction
  // itself, its amounts and its RPC are untouched.
  return tourStarted(r.status as string, r.start_date as string | null, operationalToday());
}

export interface SegmentInput { officeId: string; country?: string; label: string; segmentSell?: number; currency?: string; isLead?: boolean; note?: string }

export async function addSegment(reservationId: string, input: SegmentInput): Promise<void> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase.from("reservation").select("tenant_id").eq("id", reservationId).single();
  if (error) throw new Error(error.message);
  if (!input.officeId) throw new Error("Pick an office for the segment.");
  // only one lead per reservation (also enforced by a partial unique index)
  if (input.isLead) await supabase.from("reservation_segment").update({ is_lead: false }).eq("reservation_id", reservationId).eq("is_lead", true);
  const { error: ei } = await supabase.from("reservation_segment").insert({
    tenant_id: r.tenant_id, reservation_id: reservationId, office_id: input.officeId,
    country: cap(input.country, 80) || null, label: cap(input.label, 120) || "Segment",
    segment_sell: nonNeg(input.segmentSell), currency: saleCcy(input.currency),
    is_lead: !!input.isLead, note: cap(input.note, 1000) || null, created_by: userId,
  });
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
}

export async function updateSegment(id: string, reservationId: string, patch: Record<string, unknown>, reason?: string): Promise<void> {
  const { supabase } = await actionContext();
  const c: Record<string, unknown> = {};
  if ("office_id" in patch) c.office_id = patch.office_id;
  if ("country" in patch) c.country = cap(patch.country, 80) || null;
  if ("label" in patch) c.label = cap(patch.label, 120) || "Segment";
  if ("segment_sell" in patch) c.segment_sell = nonNeg(patch.segment_sell);
  if ("currency" in patch) c.currency = saleCcy(patch.currency);
  if ("note" in patch) c.note = cap(patch.note, 1000) || null;
  if ("is_lead" in patch) c.is_lead = !!patch.is_lead;
  if (c.is_lead === true) await supabase.from("reservation_segment").update({ is_lead: false }).eq("reservation_id", reservationId).eq("is_lead", true);

  if (await segmentTourStarted(supabase, reservationId)) {
    // post-start: the segment selling price is a sale price → correction needs an audited reason
    if (!reason || !reason.trim()) throw new Error("The tour has started — a correction reason is required (it is recorded in the audit log).");
    const { error } = await supabase.rpc("correct_reservation_segment", { p_id: id, p_patch: c, p_reason: reason.trim().slice(0, 500) });
    if (error) throw new Error(error.message);
    // structural fields not covered by the value-correction RPC
    const struct: Record<string, unknown> = {};
    if ("office_id" in c) struct.office_id = c.office_id;
    if ("is_lead" in c) struct.is_lead = c.is_lead;
    if (Object.keys(struct).length) {
      const { error: es } = await supabase.from("reservation_segment").update(struct).eq("id", id);
      if (es) throw new Error(es.message);
    }
  } else {
    const { data, error } = await supabase.from("reservation_segment").update(c).eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Not found or not permitted.");
  }
  revalidatePath(`/reservations/${reservationId}`);
}

export async function deleteSegment(id: string, reservationId: string): Promise<void> {
  const { supabase } = await actionContext();
  const { data, error } = await supabase.from("reservation_segment").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}
