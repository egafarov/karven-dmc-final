"use server";

import { revalidatePath } from "next/cache";
import { actionContext as context } from "@/lib/supabase/actionContext";
import { nonNeg, cap, oneOf } from "@/lib/validate";

const UNITS = ["PP", "PG", "item", "day"] as const;

export interface ExtraInput {
  name: string; supplier?: string; officeId?: string | null; city?: string; type?: string;
  unit?: string; cost?: number; currency?: string; minPax?: number; leadTime?: string; commissionable?: boolean; note?: string;
}
function clean(input: ExtraInput) {
  return {
    name: cap(input.name, 160), supplier: cap(input.supplier, 120) || null, office_id: input.officeId || null,
    city: cap(input.city, 80) || null, type: cap(input.type, 40) || "Other", unit: oneOf(input.unit, UNITS, "PG"),
    cost: nonNeg(input.cost), currency: cap(input.currency, 8) || "USD", min_pax: Math.max(1, Math.round(Number(input.minPax) || 1)),
    lead_time: cap(input.leadTime, 40) || null, commissionable: !!input.commissionable, note: cap(input.note, 500) || null,
  };
}
export async function saveExtra(id: string | null, input: ExtraInput): Promise<void> {
  const { supabase, userId, tenantId } = await context();
  if (!input.name?.trim()) throw new Error("Service name is required.");
  if (id) {
    const { data, error } = await supabase.from("extra_service").update(clean(input)).eq("id", id).select("id");
    if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted.");
  } else {
    const { error } = await supabase.from("extra_service").insert({ ...clean(input), tenant_id: tenantId, created_by: userId });
    if (error) throw new Error(error.message);
  }
  revalidatePath("/extra-services");
}
export async function setExtraActive(id: string, active: boolean): Promise<void> {
  const { supabase } = await context();
  const { data, error } = await supabase.from("extra_service").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/extra-services");
}
export async function deleteExtra(id: string): Promise<void> {
  const { supabase } = await context();
  const { error } = await supabase.from("extra_service").delete().eq("id", id);
  if (error) throw new Error(error.message); revalidatePath("/extra-services");
}
