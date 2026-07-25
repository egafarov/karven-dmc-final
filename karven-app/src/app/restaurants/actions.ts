"use server";

import { revalidatePath } from "next/cache";
import { actionContext as context } from "@/lib/supabase/actionContext";
import { nonNeg, clampPct, cap, oneOf } from "@/lib/validate";
import { HALAL, MENU_TYPES, APPLIES } from "@/lib/restaurant/menu";
import { normalizeCuisines, primaryCuisine } from "@/lib/restaurant/cuisines";
import { catalogCountryCode, catalogHomeOfficeId } from "@/lib/catalog/geoWrite";

export interface RestaurantInput {
  code?: string; name: string; country?: string; city?: string; cuisine?: string; cuisines?: string[]; capacity?: number;
  // S2: controlled country + soft home office (legacy free-text `country` is kept in parallel).
  countryCode?: string; homeOfficeId?: string | null;
  halal?: string; availability?: string; phone?: string; email?: string; website?: string; address?: string;
  commissionable?: boolean; commissionPct?: number; commissionNote?: string; notes?: string;
}

/** Multi-cuisine (Spec Pack S1): normalise the full set and derive the legacy primary `cuisine`
 *  (kept for back-compat readers). Falls back to the single `cuisine` when no array is supplied. */
function cuisineCols(input: RestaurantInput): { cuisines: string[]; cuisine: string | null } {
  const cuisines = normalizeCuisines(input.cuisines, input.cuisine);
  return { cuisines, cuisine: primaryCuisine(cuisines) };
}

export async function createRestaurant(input: RestaurantInput): Promise<string> {
  const { supabase, userId, tenantId } = await context();
  if (!input.name?.trim()) throw new Error("Restaurant name is required.");
  const cc = cuisineCols(input);
  const country_code = catalogCountryCode(input.countryCode);
  const home_office_id = await catalogHomeOfficeId(supabase, tenantId, input.homeOfficeId);
  const { data, error } = await supabase.from("restaurant").insert({
    tenant_id: tenantId, code: cap(input.code, 16) || null, name: cap(input.name, 160),
    country: cap(input.country, 80) || null, country_code, home_office_id, city: cap(input.city, 80) || null, cuisine: cc.cuisine, cuisines: cc.cuisines,
    capacity: Math.max(0, Math.round(Number(input.capacity) || 0)), halal: oneOf(input.halal, HALAL, "Not halal"),
    availability: cap(input.availability, 120) || null, phone: cap(input.phone, 80) || null, email: cap(input.email, 160) || null,
    website: cap(input.website, 160) || null, address: cap(input.address, 300) || null,
    commissionable: !!input.commissionable, commission_pct: input.commissionable ? clampPct(input.commissionPct) : 0,
    commission_note: cap(input.commissionNote, 300) || null, notes: cap(input.notes, 1000) || null, created_by: userId,
  }).select("id").single();
  if (error) throw new Error(error.message);
  revalidatePath("/restaurants");
  return data.id as string;
}

export async function updateRestaurant(id: string, input: RestaurantInput): Promise<void> {
  const { supabase, tenantId } = await context();
  const cc = cuisineCols(input);
  const country_code = catalogCountryCode(input.countryCode);
  const home_office_id = await catalogHomeOfficeId(supabase, tenantId, input.homeOfficeId);
  const { data, error } = await supabase.from("restaurant").update({
    code: cap(input.code, 16) || null, name: cap(input.name, 160) || "Restaurant",
    country: cap(input.country, 80) || null, country_code, home_office_id, city: cap(input.city, 80) || null, cuisine: cc.cuisine, cuisines: cc.cuisines,
    capacity: Math.max(0, Math.round(Number(input.capacity) || 0)), halal: oneOf(input.halal, HALAL, "Not halal"),
    availability: cap(input.availability, 120) || null, phone: cap(input.phone, 80) || null, email: cap(input.email, 160) || null,
    website: cap(input.website, 160) || null, address: cap(input.address, 300) || null,
    commissionable: !!input.commissionable, commission_pct: input.commissionable ? clampPct(input.commissionPct) : 0,
    commission_note: cap(input.commissionNote, 300) || null, notes: cap(input.notes, 1000) || null,
  }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/restaurants");
}

export async function setRestaurantActive(id: string, active: boolean): Promise<void> {
  const { supabase } = await context();
  const { data, error } = await supabase.from("restaurant").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/restaurants");
}

/* ---- menus ---- */
export interface MenuInput {
  restaurantId: string; name: string; menuType?: string; applies?: string; costPp?: number; currency?: string;
  validTo?: string | null; minPax?: number; underMinPrice?: number; guideFreeMin?: number; content?: string;
}
export async function saveMenu(id: string | null, input: MenuInput): Promise<void> {
  const { supabase, userId, tenantId } = await context();
  if (!input.name?.trim()) throw new Error("Menu name is required.");
  const row = {
    name: cap(input.name, 160), menu_type: oneOf(input.menuType, MENU_TYPES, "Set"), applies: oneOf(input.applies, APPLIES, "Both"),
    cost_pp: nonNeg(input.costPp), currency: cap(input.currency, 8) || "USD", valid_to: input.validTo || null,
    min_pax: Math.max(0, Math.round(Number(input.minPax) || 0)), under_min_price: nonNeg(input.underMinPrice),
    guide_free_min: Math.max(0, Math.round(Number(input.guideFreeMin) || 0)), content: cap(input.content, 1000) || null,
  };
  if (id) {
    const { data, error } = await supabase.from("restaurant_menu").update(row).eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Not found or not permitted.");
  } else {
    const { error } = await supabase.from("restaurant_menu").insert({ ...row, tenant_id: tenantId, restaurant_id: input.restaurantId, created_by: userId });
    if (error) throw new Error(error.message);
  }
  revalidatePath("/restaurants");
}
export async function setMenuActive(id: string, active: boolean): Promise<void> {
  const { supabase } = await context();
  const { data, error } = await supabase.from("restaurant_menu").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/restaurants");
}

/* ---- contacts ---- */
export interface RContactInput {
  restaurantId: string; firstName?: string; lastName?: string; position?: string; mobile?: string; email?: string; note?: string; isCallAhead?: boolean;
}
export async function saveContact(id: string | null, input: RContactInput): Promise<void> {
  const { supabase, userId, tenantId } = await context();
  const row = {
    first_name: cap(input.firstName, 80) || null, last_name: cap(input.lastName, 80) || null, position: cap(input.position, 80) || null,
    mobile: cap(input.mobile, 80) || null, email: cap(input.email, 160) || null, note: cap(input.note, 300) || null, is_call_ahead: !!input.isCallAhead,
  };
  // only one call-ahead default per restaurant
  if (row.is_call_ahead) await supabase.from("restaurant_contact").update({ is_call_ahead: false }).eq("restaurant_id", input.restaurantId).eq("is_call_ahead", true);
  if (id) {
    const { data, error } = await supabase.from("restaurant_contact").update(row).eq("id", id).select("id");
    if (error) throw new Error(error.message);
    if (!data?.length) throw new Error("Not found or not permitted.");
  } else {
    const { error } = await supabase.from("restaurant_contact").insert({ ...row, tenant_id: tenantId, restaurant_id: input.restaurantId, created_by: userId });
    if (error) throw new Error(error.message);
  }
  revalidatePath("/restaurants");
}
export async function setContactActive(id: string, active: boolean): Promise<void> {
  const { supabase } = await context();
  const { data, error } = await supabase.from("restaurant_contact").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/restaurants");
}
