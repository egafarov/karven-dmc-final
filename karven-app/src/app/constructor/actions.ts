"use server";

import { revalidatePath } from "next/cache";
import { actionContext as context } from "@/lib/supabase/actionContext";
import { cap } from "@/lib/validate";
import { coerceNightsOrNull, normalizeCountries } from "@/lib/constructor/drafts";
import { normalizePlanItemForPersistence } from "@/lib/constructor/programmeItemPersistence";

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
  // Provenance (0072): system-derived auto notes round-trip origin='auto' + a content fingerprint so a
  // later save preserves them; omitted => normalizer defaults to origin='manual'. savePlanItems persists
  // both via `...normalizePlanItemForPersistence(item).row`.
  origin?: string; autoHash?: string | null;
}
/** Replace ALL items for a plan with the provided set (the builder saves the whole plan at once). */
export async function savePlanItems(planId: string, items: PlanItemInput[]): Promise<void> {
  const { supabase, tenantId } = await context();
  // verify the plan is writable by this user (RLS will also enforce on the delete/insert)
  const { data: plan } = await supabase.from("itinerary_plan").select("id").eq("id", planId).single();
  if (!plan) throw new Error("Plan not found or not permitted.");
  // CORE-2C B2 — normalize each item through the pure persistence layer: existing service/catalogue rows
  // keep their mapping; typical meals (custom+meal) and programme notes (custom+note) enforce the locked
  // supplier-less representation; incompatible new-semantic combinations fail before the insert.
  // HARDENING (data-loss safety): build and fully validate EVERY row BEFORE deleting anything, so an
  // invalid payload throws while the plan's existing items are still intact. The delete stays a pre-insert
  // "replace all" step — it just no longer runs until validation/normalization has fully passed.
  const rows: Record<string, unknown>[] = [];
  for (const i of items ?? []) {
    if (!i.title?.trim()) continue; // preserve legacy: silently drop empty-title items
    const res = normalizePlanItemForPersistence(i);
    if (!res.ok) throw new Error(`Invalid programme item (${res.reason}).`);
    rows.push({ tenant_id: tenantId, plan_id: planId, ...res.row });
  }
  // Validation passed — only now replace: delete existing rows, then insert the new set (same order as before).
  await supabase.from("itinerary_plan_item").delete().eq("plan_id", planId);
  if (rows.length) {
    const { error } = await supabase.from("itinerary_plan_item").insert(rows);
    if (error) throw new Error(error.message);
  }
  await supabase.from("itinerary_plan").update({ updated_at: new Date().toISOString() }).eq("id", planId);
  revalidatePath("/constructor");
}
