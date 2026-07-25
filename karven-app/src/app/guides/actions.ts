"use server";

import { revalidatePath } from "next/cache";
import { actionContext as context } from "@/lib/supabase/actionContext";
import { nonNeg, cap, oneOf } from "@/lib/validate";
import { catalogCountryCode, catalogHomeOfficeId } from "@/lib/catalog/geoWrite";

const ARR = ["Allowance", "Stays with group"] as const;
const cleanLangs = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.map((x) => cap(x, 8).toUpperCase()).filter(Boolean))] : [];
const clampRating = (x: unknown): number => { const n = Math.round(Number(x) || 0); return Math.min(10, Math.max(0, n)); };

export interface GuideInput {
  code?: string; firstName: string; lastName: string; nickname?: string; languages?: string[]; dob?: string | null;
  license?: string; guideDriver?: boolean; hometown?: string; rating?: number; expenseArrangement?: string; privateNotes?: string;
  // S2: controlled country + soft home office (guide had no geography column before).
  countryCode?: string; homeOfficeId?: string | null;
}

export async function createGuide(input: GuideInput): Promise<string> {
  const { supabase, userId, tenantId, role } = await context();
  if (!input.firstName?.trim() || !input.lastName?.trim()) throw new Error("First and last name are required.");
  if (!input.hometown?.trim()) throw new Error("Hometown is required.");
  const country_code = catalogCountryCode(input.countryCode);
  const home_office_id = await catalogHomeOfficeId(supabase, tenantId, input.homeOfficeId);
  const { data, error } = await supabase.from("guide").insert({
    tenant_id: tenantId, code: cap(input.code, 16) || null, first_name: cap(input.firstName, 80), last_name: cap(input.lastName, 80),
    country_code, home_office_id,
    nickname: cap(input.nickname, 60) || null, languages: cleanLangs(input.languages), dob: input.dob || null,
    license: cap(input.license, 80) || null, guide_driver: !!input.guideDriver, hometown: cap(input.hometown, 80),
    rating: role === "admin" ? clampRating(input.rating) : 0,                       // rating is Admin-only
    expense_arrangement: oneOf(input.expenseArrangement, ARR, "Allowance"), private_notes: cap(input.privateNotes, 1000) || null,
    created_by: userId,
  }).select("id").single();
  if (error) throw new Error(error.message);
  revalidatePath("/guides");
  return data.id as string;
}

export async function updateGuide(id: string, input: GuideInput): Promise<void> {
  const { supabase, role, tenantId } = await context();
  const clean: Record<string, unknown> = {
    code: cap(input.code, 16) || null, first_name: cap(input.firstName, 80) || "Guide", last_name: cap(input.lastName, 80) || "",
    country_code: catalogCountryCode(input.countryCode), home_office_id: await catalogHomeOfficeId(supabase, tenantId, input.homeOfficeId),
    nickname: cap(input.nickname, 60) || null, languages: cleanLangs(input.languages), dob: input.dob || null,
    license: cap(input.license, 80) || null, guide_driver: !!input.guideDriver, hometown: cap(input.hometown, 80) || null,
    expense_arrangement: oneOf(input.expenseArrangement, ARR, "Allowance"), private_notes: cap(input.privateNotes, 1000) || null,
  };
  if (role === "admin") clean.rating = clampRating(input.rating);   // only Admin may change the rating
  const { data, error } = await supabase.from("guide").update(clean).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/guides");
}

export async function setGuideActive(id: string, active: boolean): Promise<void> {
  const { supabase } = await context();
  const { data, error } = await supabase.from("guide").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/guides");
}

export interface GuideRateInput { guideId: string; serviceType: string; amount?: number; currency?: string; validTo?: string | null; note?: string }
export async function saveGuideRate(id: string | null, input: GuideRateInput): Promise<void> {
  const { supabase, userId, tenantId } = await context();
  if (!input.serviceType?.trim()) throw new Error("Service type is required.");
  const row = { service_type: cap(input.serviceType, 120), amount: nonNeg(input.amount), currency: cap(input.currency, 8) || "USD", valid_to: input.validTo || null, note: cap(input.note, 300) || null };
  if (id) {
    const { data, error } = await supabase.from("guide_rate").update(row).eq("id", id).select("id");
    if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted.");
  } else {
    const { error } = await supabase.from("guide_rate").insert({ ...row, tenant_id: tenantId, guide_id: input.guideId, created_by: userId });
    if (error) throw new Error(error.message);
  }
  revalidatePath("/guides");
}
export async function deleteGuideRate(id: string): Promise<void> {
  const { supabase } = await context();
  const { error } = await supabase.from("guide_rate").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/guides");
}
