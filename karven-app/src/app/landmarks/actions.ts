"use server";

import { revalidatePath } from "next/cache";
import { actionContext as context } from "@/lib/supabase/actionContext";
import { nonNeg, cap, oneOf } from "@/lib/validate";

const TYPES = ["Historical", "Religious", "Natural", "Museum", "Monument", "Other"] as const;
const GUIDE = ["Free", "Paid"] as const;
const DRIVER = ["Free", "Paid", "n/a"] as const;

const cleanDays = (v: unknown): number[] =>
  Array.isArray(v) ? [...new Set(v.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b) : [];

export interface LandmarkInput {
  code?: string; name: string; country?: string; city?: string; type?: string;
  paid?: boolean; fee?: number; currency?: string; durationMin?: number; closedDays?: number[];
  guide?: string; driver?: string; museumGuideRequired?: boolean; museumGuideCost?: number;
  museumGuideCurrency?: string; description?: string;
}

export async function createLandmark(input: LandmarkInput): Promise<string> {
  const { supabase, userId, tenantId } = await context();
  if (!input.name?.trim()) throw new Error("Landmark name is required.");
  const paid = input.paid !== false;
  const { data, error } = await supabase.from("landmark").insert({
    tenant_id: tenantId, code: cap(input.code, 16) || null, name: cap(input.name, 160),
    country: cap(input.country, 80) || null, city: cap(input.city, 80) || null,
    type: oneOf(input.type, TYPES, "Historical"), paid,
    fee: paid ? nonNeg(input.fee) : 0, currency: cap(input.currency, 8) || "USD",
    duration_min: Math.max(0, Math.round(Number(input.durationMin) || 0)), closed_days: cleanDays(input.closedDays),
    guide: oneOf(input.guide, GUIDE, "Free"), driver: oneOf(input.driver, DRIVER, "Free"),
    museum_guide_required: !!input.museumGuideRequired, museum_guide_cost: nonNeg(input.museumGuideCost),
    museum_guide_currency: input.museumGuideRequired ? (cap(input.museumGuideCurrency, 8) || cap(input.currency, 8) || "USD") : null,
    description: cap(input.description, 2000) || null, created_by: userId,
  }).select("id").single();
  if (error) throw new Error(error.message);
  revalidatePath("/landmarks");
  return data.id as string;
}

export async function updateLandmark(id: string, input: LandmarkInput): Promise<void> {
  const { supabase } = await context();
  const paid = input.paid !== false;
  const clean: Record<string, unknown> = {
    code: cap(input.code, 16) || null, name: cap(input.name, 160) || "Landmark",
    country: cap(input.country, 80) || null, city: cap(input.city, 80) || null,
    type: oneOf(input.type, TYPES, "Historical"), paid,
    fee: paid ? nonNeg(input.fee) : 0, currency: cap(input.currency, 8) || "USD",
    duration_min: Math.max(0, Math.round(Number(input.durationMin) || 0)), closed_days: cleanDays(input.closedDays),
    guide: oneOf(input.guide, GUIDE, "Free"), driver: oneOf(input.driver, DRIVER, "Free"),
    museum_guide_required: !!input.museumGuideRequired, museum_guide_cost: nonNeg(input.museumGuideCost),
    museum_guide_currency: input.museumGuideRequired ? (cap(input.museumGuideCurrency, 8) || cap(input.currency, 8) || "USD") : null,
    description: cap(input.description, 2000) || null,
  };
  const { data, error } = await supabase.from("landmark").update(clean).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/landmarks");
}

/** Never hard-delete — deactivate. */
export async function setLandmarkActive(id: string, active: boolean): Promise<void> {
  const { supabase } = await context();
  const { data, error } = await supabase.from("landmark").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/landmarks");
}

/* ---- combined tickets ---- */
export interface ComboInput { name: string; price?: number; currency?: string; memberIds?: string[]; note?: string }

export async function createCombo(input: ComboInput): Promise<string> {
  const { supabase, userId, tenantId } = await context();
  if (!input.name?.trim()) throw new Error("Combo name is required.");
  const { data, error } = await supabase.from("landmark_combo").insert({
    tenant_id: tenantId, name: cap(input.name, 160), price: nonNeg(input.price),
    currency: cap(input.currency, 8) || "USD", note: cap(input.note, 500) || null, created_by: userId,
  }).select("id").single();
  if (error) throw new Error(error.message);
  await setComboMembers(data.id as string, input.memberIds ?? []);
  revalidatePath("/landmarks");
  return data.id as string;
}

export async function updateCombo(id: string, input: ComboInput): Promise<void> {
  const { supabase } = await context();
  const { data, error } = await supabase.from("landmark_combo").update({
    name: cap(input.name, 160) || "Combo", price: nonNeg(input.price),
    currency: cap(input.currency, 8) || "USD", note: cap(input.note, 500) || null,
  }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  if (input.memberIds) await setComboMembers(id, input.memberIds);
  revalidatePath("/landmarks");
}

export async function setComboActive(id: string, active: boolean): Promise<void> {
  const { supabase } = await context();
  const { data, error } = await supabase.from("landmark_combo").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/landmarks");
}

/** Replace a combo's member set. */
export async function setComboMembers(comboId: string, memberIds: string[]): Promise<void> {
  const { supabase } = await context();
  await supabase.from("landmark_combo_member").delete().eq("combo_id", comboId);
  const rows = [...new Set((memberIds ?? []).filter(Boolean))].map((landmark_id) => ({ combo_id: comboId, landmark_id }));
  if (rows.length) {
    const { error } = await supabase.from("landmark_combo_member").insert(rows);
    if (error) throw new Error(error.message);
  }
  revalidatePath("/landmarks");
}
