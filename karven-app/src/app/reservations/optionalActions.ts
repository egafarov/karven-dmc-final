"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";

export interface OptionalInput {
  name: string; channel?: string; price_pp?: number; cost_pp?: number; currency?: string;
  min_pax?: number; pax?: number; guide_pct?: number; tl_pct?: number; note?: string;
}

export async function addOptional(reservationId: string, input: OptionalInput): Promise<void> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) throw new Error(error.message);
  const { error: ei } = await supabase.from("optional_tour").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    name: input.name?.trim() || "Optional", channel: input.channel === "operator_sold" ? "operator_sold" : "on_site",
    price_pp: Number(input.price_pp) || 0, cost_pp: Number(input.cost_pp) || 0, currency: input.currency || "USD",
    min_pax: Number(input.min_pax) || 0, pax: Number(input.pax) || 0,
    guide_pct: Number(input.guide_pct) || 0, tl_pct: Number(input.tl_pct) || 0, note: input.note || null,
    created_by: userId,
  });
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
}

export async function updateOptional(id: string, reservationId: string, patch: Record<string, unknown>): Promise<void> {
  const { supabase } = await actionContext();
  const allowed = ["name", "channel", "price_pp", "cost_pp", "currency", "min_pax", "pax", "guide_pct", "tl_pct", "note"];
  const clean: Record<string, unknown> = {};
  for (const k of allowed) if (k in patch) clean[k] = patch[k];
  const { data, error } = await supabase.from("optional_tour").update(clean).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}

export async function deleteOptional(id: string, reservationId: string): Promise<void> {
  const { supabase } = await actionContext();
  const { data, error } = await supabase.from("optional_tour").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}
