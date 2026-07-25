"use server";

import { revalidatePath } from "next/cache";
import { actionContext as context } from "@/lib/supabase/actionContext";
import { cap, oneOf } from "@/lib/validate";
import { VEHICLE_CATEGORIES } from "@/lib/transport/vehicles";
import { catalogCountryCode, catalogHomeOfficeId } from "@/lib/catalog/geoWrite";

const intNN = (x: unknown) => Math.max(0, Math.round(Number(x) || 0));

/* ---- vehicle types ---- */
export interface VehicleInput { name: string; category?: string; maxCapacity?: number; suggestedMin?: number; note?: string }
export async function saveVehicle(id: string | null, input: VehicleInput): Promise<void> {
  const { supabase, userId, tenantId } = await context();
  if (!input.name?.trim()) throw new Error("Vehicle type name is required.");
  const row = { name: cap(input.name, 80), category: oneOf(input.category, VEHICLE_CATEGORIES, "Other"), max_capacity: intNN(input.maxCapacity), suggested_min: intNN(input.suggestedMin), note: cap(input.note, 300) || null };
  if (id) { const { data, error } = await supabase.from("vehicle_type").update(row).eq("id", id).select("id"); if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted."); }
  else { const { error } = await supabase.from("vehicle_type").insert({ ...row, tenant_id: tenantId, created_by: userId }); if (error) throw new Error(error.message); }
  revalidatePath("/transport");
}
export async function setVehicleActive(id: string, active: boolean): Promise<void> {
  const { supabase } = await context();
  const { data, error } = await supabase.from("vehicle_type").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/transport");
}

/* ---- transport companies ---- */
export interface CompanyInput { code?: string; name: string; country?: string; countryCode?: string; homeOfficeId?: string | null; city?: string; phone?: string; email?: string; address?: string; legalDetails?: string; fleet?: string; notes?: string }
export async function saveCompany(id: string | null, input: CompanyInput): Promise<string> {
  const { supabase, userId, tenantId } = await context();
  if (!input.name?.trim()) throw new Error("Company name is required.");
  const home_office_id = await catalogHomeOfficeId(supabase, tenantId, input.homeOfficeId);
  const row = { code: cap(input.code, 16) || null, name: cap(input.name, 160), country: cap(input.country, 80) || null, country_code: catalogCountryCode(input.countryCode), home_office_id, city: cap(input.city, 80) || null, phone: cap(input.phone, 80) || null, email: cap(input.email, 160) || null, address: cap(input.address, 300) || null, legal_details: cap(input.legalDetails, 300) || null, fleet: cap(input.fleet, 1000) || null, notes: cap(input.notes, 1000) || null };
  if (id) { const { data, error } = await supabase.from("transport_company").update(row).eq("id", id).select("id"); if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted."); revalidatePath("/transport"); return id; }
  const { data, error } = await supabase.from("transport_company").insert({ ...row, tenant_id: tenantId, created_by: userId }).select("id").single();
  if (error) throw new Error(error.message); revalidatePath("/transport"); return data.id as string;
}
export async function setCompanyActive(id: string, active: boolean): Promise<void> {
  const { supabase } = await context();
  const { data, error } = await supabase.from("transport_company").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/transport");
}
export interface TCContactInput { companyId: string; firstName?: string; lastName?: string; mobile?: string; note?: string }
export async function saveCompanyContact(id: string | null, input: TCContactInput): Promise<void> {
  const { supabase, userId, tenantId } = await context();
  const row = { first_name: cap(input.firstName, 80) || null, last_name: cap(input.lastName, 80) || null, mobile: cap(input.mobile, 80) || null, note: cap(input.note, 300) || null };
  if (id) { const { data, error } = await supabase.from("transport_company_contact").update(row).eq("id", id).select("id"); if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted."); }
  else { const { error } = await supabase.from("transport_company_contact").insert({ ...row, tenant_id: tenantId, company_id: input.companyId, created_by: userId }); if (error) throw new Error(error.message); }
  revalidatePath("/transport");
}
export async function deleteCompanyContact(id: string): Promise<void> {
  const { supabase } = await context();
  const { error } = await supabase.from("transport_company_contact").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/transport");
}

/* ---- routes ---- */
export interface RouteInput { country?: string; fromPlace?: string; toPlace?: string; km?: number; driveTime?: string; note?: string }
export async function saveRoute(id: string | null, input: RouteInput): Promise<void> {
  const { supabase, userId, tenantId } = await context();
  const row = { country: cap(input.country, 40) || null, from_place: cap(input.fromPlace, 120) || null, to_place: cap(input.toPlace, 120) || null, km: intNN(input.km), drive_time: cap(input.driveTime, 40) || null, note: cap(input.note, 300) || null };
  if (id) { const { data, error } = await supabase.from("transport_route").update(row).eq("id", id).select("id"); if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted."); }
  else { const { error } = await supabase.from("transport_route").insert({ ...row, tenant_id: tenantId, created_by: userId }); if (error) throw new Error(error.message); }
  revalidatePath("/transport");
}
export async function deleteRoute(id: string): Promise<void> {
  const { supabase } = await context();
  const { error } = await supabase.from("transport_route").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/transport");
}
