"use server";

import { revalidatePath } from "next/cache";
import { actionContext as context } from "@/lib/supabase/actionContext";
import { cap, nonNeg, oneOf } from "@/lib/validate";
import { MEAL_KINDS } from "@/lib/restaurant/mealPriceDefault";

// Server actions for the tenant's typical-meal price defaults (Spec Pack S · Phase S1, D5=A).
// Writes are admin/master/supervisor only — enforced by RLS (0076) AND re-checked here for a
// clear message (defense-in-depth; mirrors the restaurant catalogue write roles).
const WRITE_ROLES = ["admin", "master", "supervisor"];

export interface MealDefaultInput {
  country?: string | null;
  officeId?: string | null;
  mealKind?: string;
  label?: string;
  pricePp?: number;
  currency?: string;
  validFrom?: string | null;
  validTo?: string | null;
  note?: string;
}

export async function saveMealDefault(id: string | null, input: MealDefaultInput): Promise<void> {
  const { supabase, userId, tenantId, role } = await context();
  if (!WRITE_ROLES.includes(role)) throw new Error("Not permitted.");
  // Office must belong to the caller's tenant. office RLS is tenant-scoped, so a foreign id returns
  // nothing here — prevents storing a cross-tenant office_id (review fix; a DB trigger backs this up).
  if (input.officeId) {
    const { data: off } = await supabase.from("office").select("id").eq("id", input.officeId).maybeSingle();
    if (!off) throw new Error("Office not found in your organization.");
  }
  const validFrom = input.validFrom || null;
  const validTo = input.validTo || null;
  if (validFrom && validTo && validFrom > validTo) throw new Error("Valid-from must be on or before valid-to.");
  const row = {
    country: cap(input.country, 80) || null,
    office_id: input.officeId || null,
    meal_kind: oneOf(input.mealKind, MEAL_KINDS, "Both"),
    label: cap(input.label, 120) || null,
    price_pp: nonNeg(input.pricePp),
    currency: (cap(input.currency, 8) || "USD").toUpperCase(),
    valid_from: validFrom,
    valid_to: validTo,
    note: cap(input.note, 300) || null,
  };
  if (id) {
    const { data, error } = await supabase.from("meal_price_default").update(row).eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Not found or not permitted.");
  } else {
    const { error } = await supabase.from("meal_price_default").insert({ ...row, tenant_id: tenantId, created_by: userId });
    if (error) throw new Error(error.message);
  }
  revalidatePath("/restaurants");
}

export async function setMealDefaultActive(id: string, active: boolean): Promise<void> {
  const { supabase, role } = await context();
  if (!WRITE_ROLES.includes(role)) throw new Error("Not permitted.");
  const { data, error } = await supabase.from("meal_price_default").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/restaurants");
}
