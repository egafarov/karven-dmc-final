"use server";

import { revalidatePath } from "next/cache";
import { actionContext as context } from "@/lib/supabase/actionContext";
import { cap, nonNeg, oneOf } from "@/lib/validate";
import { coerceNightsOrNull, normalizeCountries } from "@/lib/constructor/drafts";

const KINDS = ["landmark", "restaurant", "custom"] as const;
const TYPES = ["museum", "activity", "meal", "transfer"] as const;
const intNN = (x: unknown) => Math.max(0, Math.round(Number(x) || 0));
const cleanDays = (v: unknown): number[] => Array.isArray(v) ? [...new Set(v.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))] : [];

export async function createPlan(input: { name?: string; nights?: number | null; countries?: string[]; halal?: boolean; startDate?: string | null; endDate?: string | null; notes?: string }): Promise<string> {
  const { supabase, userId, tenantId, officeId } = await context();
  const { data, error } = await supabase.from("itinerary_plan").insert({
    tenant_id: tenantId, office_id: officeId, name: cap(input.name, 160) || "Untitled plan",
    nights: coerceNightsOrNull(input.nights), countries: normalizeCountries(input.countries), halal: !!input.halal,
    start_date: input.startDate || null, end_date: input.endDate || null, notes: cap(input.notes, 1000) || null, created_by: userId,
  }).select("id").single();
  if (error) throw new Error(error.message);
  revalidatePath("/constructor");
  return data.id as string;
}

export async function updatePlan(id: string, input: { name?: string; nights?: number | null; countries?: string[]; halal?: boolean; startDate?: string | null; endDate?: string | null; notes?: string }): Promise<void> {
  const { supabase } = await context();
  // Only patch provided fields, so untouched columns (e.g. a legacy plan's start_date/end_date) are preserved.
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.name !== undefined) patch.name = cap(input.name, 160) || "Untitled plan";
  if (input.nights !== undefined) patch.nights = coerceNightsOrNull(input.nights);
  if (input.countries !== undefined) patch.countries = normalizeCountries(input.countries);
  if (input.halal !== undefined) patch.halal = !!input.halal;
  if (input.startDate !== undefined) patch.start_date = input.startDate || null;
  if (input.endDate !== undefined) patch.end_date = input.endDate || null;
  if (input.notes !== undefined) patch.notes = cap(input.notes, 1000) || null;
  const { data, error } = await supabase.from("itinerary_plan").update(patch).eq("id", id).select("id");
  if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/constructor");
}

export async function deletePlan(id: string): Promise<void> {
  const { supabase } = await context();
  const { error } = await supabase.from("itinerary_plan").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/constructor");
}

export interface PlanItemInput {
  dayNo: number; sourceKind?: string; sourceId?: string | null; title: string; type?: string;
  startMin?: number; durationMin?: number; fee?: number; currency?: string; city?: string; closedDays?: number[]; note?: string;
}
/** Replace ALL items for a plan with the provided set (the builder saves the whole plan at once). */
export async function savePlanItems(planId: string, items: PlanItemInput[]): Promise<void> {
  const { supabase, tenantId } = await context();
  // verify the plan is writable by this user (RLS will also enforce on the delete/insert)
  const { data: plan } = await supabase.from("itinerary_plan").select("id").eq("id", planId).single();
  if (!plan) throw new Error("Plan not found or not permitted.");
  await supabase.from("itinerary_plan_item").delete().eq("plan_id", planId);
  const rows = (items ?? []).filter((i) => i.title?.trim()).map((i) => ({
    tenant_id: tenantId, plan_id: planId, day_no: Math.max(1, Math.round(Number(i.dayNo) || 1)),
    source_kind: oneOf(i.sourceKind, KINDS, "custom"), source_id: i.sourceId || null, title: cap(i.title, 160),
    type: oneOf(i.type, TYPES, "activity"), start_min: intNN(i.startMin), duration_min: intNN(i.durationMin),
    fee: nonNeg(i.fee), currency: cap(i.currency, 8) || "USD", city: cap(i.city, 80) || null,
    closed_days: cleanDays(i.closedDays), note: cap(i.note, 300) || null,
  }));
  if (rows.length) {
    const { error } = await supabase.from("itinerary_plan_item").insert(rows);
    if (error) throw new Error(error.message);
  }
  await supabase.from("itinerary_plan").update({ updated_at: new Date().toISOString() }).eq("id", planId);
  revalidatePath("/constructor");
}
