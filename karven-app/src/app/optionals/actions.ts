"use server";

import { revalidatePath } from "next/cache";
import { actionContext as context } from "@/lib/supabase/actionContext";
import { nonNeg, cap, oneOf } from "@/lib/validate";

const TYPES = ["excursion", "meal"] as const;
const KINDS = ["pct", "fixed"] as const;
const BASIS = ["pp", "group"] as const;

export interface OptionalInput {
  name: string; city?: string; country?: string; type?: string; description?: string;
  pricePp?: number; currency?: string; minPax?: number; validityNote?: string;
  guideKind?: string; guideVal?: number; tlKind?: string; tlVal?: number; opKind?: string; opVal?: number;
}
function clean(input: OptionalInput) {
  return {
    name: cap(input.name, 160), city: cap(input.city, 80) || null, country: cap(input.country, 8) || null,
    type: oneOf(input.type, TYPES, "excursion"), description: cap(input.description, 1500) || null,
    price_pp: nonNeg(input.pricePp), currency: cap(input.currency, 8) || "USD", min_pax: Math.max(1, Math.round(Number(input.minPax) || 1)),
    validity_note: cap(input.validityNote, 200) || null,
    guide_kind: oneOf(input.guideKind, KINDS, "pct"), guide_val: nonNeg(input.guideVal),
    tl_kind: oneOf(input.tlKind, KINDS, "pct"), tl_val: nonNeg(input.tlVal),
    op_kind: oneOf(input.opKind, KINDS, "pct"), op_val: nonNeg(input.opVal),
  };
}
export async function saveOptional(id: string | null, input: OptionalInput): Promise<string> {
  const { supabase, userId, tenantId } = await context();
  if (!input.name?.trim()) throw new Error("Optional name is required.");
  if (id) {
    const { data, error } = await supabase.from("optional_catalog").update(clean(input)).eq("id", id).select("id");
    if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted.");
    revalidatePath("/optionals"); return id;
  }
  const { data, error } = await supabase.from("optional_catalog").insert({ ...clean(input), tenant_id: tenantId, created_by: userId }).select("id").single();
  if (error) throw new Error(error.message); revalidatePath("/optionals"); return data.id as string;
}
export async function setOptionalActive(id: string, active: boolean): Promise<void> {
  const { supabase } = await context();
  const { data, error } = await supabase.from("optional_catalog").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/optionals");
}
export async function deleteOptional(id: string): Promise<void> {
  const { supabase } = await context();
  const { error } = await supabase.from("optional_catalog").delete().eq("id", id);
  if (error) throw new Error(error.message); revalidatePath("/optionals");
}

export interface OptCostInput { optionalId: string; label?: string; supplier?: string; basis?: string; amount?: number; currency?: string }
export async function saveOptCost(id: string | null, input: OptCostInput): Promise<void> {
  const { supabase, userId, tenantId } = await context();
  const row = { label: cap(input.label, 120) || null, supplier: cap(input.supplier, 120) || null, basis: oneOf(input.basis, BASIS, "pp"), amount: nonNeg(input.amount), currency: cap(input.currency, 8) || "USD" };
  if (id) { const { data, error } = await supabase.from("optional_catalog_cost").update(row).eq("id", id).select("id"); if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted."); }
  else { const { error } = await supabase.from("optional_catalog_cost").insert({ ...row, tenant_id: tenantId, optional_id: input.optionalId, created_by: userId }); if (error) throw new Error(error.message); }
  revalidatePath("/optionals");
}
export async function deleteOptCost(id: string): Promise<void> {
  const { supabase } = await context();
  const { error } = await supabase.from("optional_catalog_cost").delete().eq("id", id);
  if (error) throw new Error(error.message); revalidatePath("/optionals");
}
