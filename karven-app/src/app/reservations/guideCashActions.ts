"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { assertMoneyPrivileged } from "@/lib/reservation/moneyGuards";
import { nonNeg, cap, oneOf } from "@/lib/validate";

const KINDS = ["advance", "collection", "expense", "return"] as const;
export interface GuideCashInput { guideName: string; kind?: string; amount?: number; currency?: string; spentOn?: string | null; note?: string }

export async function addGuideCash(reservationId: string, input: GuideCashInput): Promise<void> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) throw new Error(error.message);
  const { error: ei } = await supabase.from("guide_cash").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    guide_name: cap(input.guideName, 120) || "Guide", kind: oneOf(input.kind, KINDS, "advance"),
    amount: nonNeg(input.amount), currency: cap(input.currency, 8) || "USD", spent_on: input.spentOn || null, note: cap(input.note, 1000) || null,
    created_by: userId,
  });
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
}

export async function updateGuideCash(id: string, reservationId: string, patch: Record<string, unknown>): Promise<void> {
  const { supabase } = await actionContext();
  const c: Record<string, unknown> = {};
  if ("guide_name" in patch) c.guide_name = cap(patch.guide_name, 120) || "Guide";
  if ("kind" in patch) c.kind = oneOf(patch.kind, KINDS, "advance");
  if ("amount" in patch) c.amount = nonNeg(patch.amount);
  if ("currency" in patch) c.currency = cap(patch.currency, 8) || "USD";
  if ("spent_on" in patch) c.spent_on = patch.spent_on || null;
  if ("note" in patch) c.note = cap(patch.note, 1000) || null;
  const { data, error } = await supabase.from("guide_cash").update(c).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}

// B2.3.4.2 (D5): guide cash is OPERATIONAL — add/update stay open to all roles in
// their office at all phases (0037 archived-lock remains the outer guard); only
// DELETE is restricted to Admin/Master/Finance. Authorization only, no calculation.
export async function deleteGuideCash(id: string, reservationId: string): Promise<void> {
  const { supabase, role } = await actionContext();
  assertMoneyPrivileged(role, "delete guide cash entries");
  const { data, error } = await supabase.from("guide_cash").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}
