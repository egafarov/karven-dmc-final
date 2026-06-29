"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";

const KINDS = new Set(["advance", "collection", "expense", "return"]);
export interface GuideCashInput { guideName: string; kind?: string; amount?: number; currency?: string; spentOn?: string | null; note?: string }

export async function addGuideCash(reservationId: string, input: GuideCashInput): Promise<void> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) throw new Error(error.message);
  const { error: ei } = await supabase.from("guide_cash").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    guide_name: input.guideName?.trim() || "Guide", kind: KINDS.has(input.kind ?? "") ? input.kind : "advance",
    amount: Number(input.amount) || 0, currency: input.currency || "USD", spent_on: input.spentOn || null, note: input.note || null,
    created_by: userId,
  });
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
}

export async function updateGuideCash(id: string, reservationId: string, patch: Record<string, unknown>): Promise<void> {
  const { supabase } = await actionContext();
  const allowed = ["guide_name", "kind", "amount", "currency", "spent_on", "note"];
  const clean: Record<string, unknown> = {};
  for (const k of allowed) if (k in patch) clean[k] = patch[k];
  const { data, error } = await supabase.from("guide_cash").update(clean).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}

export async function deleteGuideCash(id: string, reservationId: string): Promise<void> {
  const { supabase } = await actionContext();
  const { data, error } = await supabase.from("guide_cash").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}
