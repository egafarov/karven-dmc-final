"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { nonNeg, clampPct, cap, oneOf } from "@/lib/validate";

const CHANNELS = ["on_site", "operator_sold"] as const;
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
    name: cap(input.name, 200) || "Optional", channel: oneOf(input.channel, CHANNELS, "on_site"),
    price_pp: nonNeg(input.price_pp), cost_pp: nonNeg(input.cost_pp), currency: cap(input.currency, 8) || "USD",
    min_pax: nonNeg(input.min_pax), pax: nonNeg(input.pax),
    guide_pct: clampPct(input.guide_pct), tl_pct: clampPct(input.tl_pct), note: cap(input.note, 1000) || null,
    created_by: userId,
  });
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
}

// sanitize a patch so an update can't write negatives / bad enums / unbounded text
function cleanOptional(patch: Record<string, unknown>): Record<string, unknown> {
  const c: Record<string, unknown> = {};
  if ("name" in patch) c.name = cap(patch.name, 200) || "Optional";
  if ("channel" in patch) c.channel = oneOf(patch.channel, CHANNELS, "on_site");
  if ("price_pp" in patch) c.price_pp = nonNeg(patch.price_pp);
  if ("cost_pp" in patch) c.cost_pp = nonNeg(patch.cost_pp);
  if ("currency" in patch) c.currency = cap(patch.currency, 8) || "USD";
  if ("min_pax" in patch) c.min_pax = nonNeg(patch.min_pax);
  if ("pax" in patch) c.pax = nonNeg(patch.pax);
  if ("guide_pct" in patch) c.guide_pct = clampPct(patch.guide_pct);
  if ("tl_pct" in patch) c.tl_pct = clampPct(patch.tl_pct);
  if ("note" in patch) c.note = cap(patch.note, 1000) || null;
  return c;
}

export async function updateOptional(id: string, reservationId: string, patch: Record<string, unknown>): Promise<void> {
  const { supabase } = await actionContext();
  const clean = cleanOptional(patch);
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
