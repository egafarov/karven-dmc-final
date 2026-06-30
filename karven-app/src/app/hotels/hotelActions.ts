"use server";

import { revalidatePath } from "next/cache";
import { actionContext as context } from "@/lib/supabase/actionContext";
import { nonNeg, cap, oneOf } from "@/lib/validate";

const MARKETS = ["group", "individual"] as const;
const BOARDS = ["RO", "BB", "HB", "FB"] as const;
const cleanArr = (v: unknown): string[] => Array.isArray(v) ? [...new Set(v.map((x) => cap(x, 24)).filter(Boolean))] : [];

async function hotelOwner(supabase: Awaited<ReturnType<typeof context>>["supabase"], supplierId: string) {
  const { data } = await supabase.from("supplier").select("tenant_id, office_id").eq("id", supplierId).single();
  if (!data) throw new Error("Hotel not found or not permitted.");
  return data as { tenant_id: string; office_id: string };
}

/* ---- hotel (supplier, category=hotel) ---- */
export interface HotelInput {
  name: string; city?: string; country?: string; stars?: number; currency?: string;
  website?: string; phone?: string; address?: string; contractUntil?: string | null;
  roomTypes?: string[]; occupancy?: string[]; childPolicy?: string; notes?: string;
}
export async function createHotel(input: HotelInput): Promise<string> {
  const { supabase, userId, tenantId, officeId } = await context();
  if (!input.name?.trim()) throw new Error("Hotel name is required.");
  const { data, error } = await supabase.from("supplier").insert({
    tenant_id: tenantId, office_id: officeId, category: "hotel", name: cap(input.name, 160),
    city: cap(input.city, 80) || null, country: cap(input.country, 80) || null,
    stars: input.stars ? Math.min(5, Math.max(1, Math.round(Number(input.stars)))) : null,
    currency: cap(input.currency, 8) || "USD", website: cap(input.website, 160) || null, phone: cap(input.phone, 80) || null,
    address: cap(input.address, 300) || null, contract_until: input.contractUntil || null,
    room_types: cleanArr(input.roomTypes), occupancy: cleanArr(input.occupancy),
    child_policy: cap(input.childPolicy, 400) || null, notes: cap(input.notes, 1000) || null, created_by: userId,
  }).select("id").single();
  if (error) throw new Error(error.message);
  revalidatePath("/hotels");
  return data.id as string;
}
export async function updateHotel(id: string, input: HotelInput): Promise<void> {
  const { supabase } = await context();
  const { data, error } = await supabase.from("supplier").update({
    name: cap(input.name, 160) || "Hotel", city: cap(input.city, 80) || null, country: cap(input.country, 80) || null,
    stars: input.stars ? Math.min(5, Math.max(1, Math.round(Number(input.stars)))) : null,
    currency: cap(input.currency, 8) || "USD", website: cap(input.website, 160) || null, phone: cap(input.phone, 80) || null,
    address: cap(input.address, 300) || null, contract_until: input.contractUntil || null,
    room_types: cleanArr(input.roomTypes), occupancy: cleanArr(input.occupancy),
    child_policy: cap(input.childPolicy, 400) || null, notes: cap(input.notes, 1000) || null,
  }).eq("id", id).eq("category", "hotel").select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/hotels");
}
export async function setHotelActive(id: string, active: boolean): Promise<void> {
  const { supabase } = await context();
  const { data, error } = await supabase.from("supplier").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/hotels");
}

/* ---- rates (stored on hotel_rate; engine derives suppl = dbl_twin - sgl) ---- */
export interface RateInput {
  hotelId: string; market?: string; board?: string; currency?: string;
  single?: number; doubleSuppl?: number; extraBed?: number; triple?: number | null;
  chdNoBed?: number | null; chdBed?: number | null; validFrom: string; validTo: string; contractRef?: string; notes?: string;
}
export async function saveHotelRate(id: string | null, input: RateInput): Promise<void> {
  const { supabase, userId } = await context();
  if (!input.validFrom || !input.validTo) throw new Error("Rate validity dates are required.");
  if (input.validTo < input.validFrom) throw new Error("Valid-to must be on or after valid-from.");
  const single = nonNeg(input.single);
  const row = {
    market: oneOf(input.market, MARKETS, "group"), board: oneOf(input.board, BOARDS, "BB"), currency: cap(input.currency, 8) || "USD",
    sgl: single, dbl_twin: single + nonNeg(input.doubleSuppl), exb: nonNeg(input.extraBed),
    trpl: input.triple == null || input.triple === undefined ? null : nonNeg(input.triple),
    chd_no_bed: input.chdNoBed == null ? null : nonNeg(input.chdNoBed), chd_bed: input.chdBed == null ? null : nonNeg(input.chdBed),
    valid_from: input.validFrom, valid_to: input.validTo, contract_ref: cap(input.contractRef, 80) || null, notes: cap(input.notes, 300) || null,
  };
  if (id) {
    const { data, error } = await supabase.from("hotel_rate").update(row).eq("id", id).select("id");
    if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted.");
  } else {
    const o = await hotelOwner(supabase, input.hotelId);
    const { error } = await supabase.from("hotel_rate").insert({ ...row, tenant_id: o.tenant_id, office_id: o.office_id, supplier_id: input.hotelId, created_by: userId });
    if (error) throw new Error(error.message);
  }
  revalidatePath("/hotels");
}
export async function setRateActive(id: string, active: boolean): Promise<void> {
  const { supabase } = await context();
  const { data, error } = await supabase.from("hotel_rate").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/hotels");
}
export async function deleteHotelRate(id: string): Promise<void> {
  const { supabase } = await context();
  const { error } = await supabase.from("hotel_rate").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/hotels");
}

/* ---- stop-sale ---- */
export interface StopInput { hotelId: string; roomType?: string | null; market?: string | null; dateFrom: string; dateTo: string; reason?: string }
export async function saveStopSale(input: StopInput): Promise<void> {
  const { supabase, userId } = await context();
  if (!input.dateFrom || !input.dateTo) throw new Error("Stop-sale dates are required.");
  const o = await hotelOwner(supabase, input.hotelId);
  const { error } = await supabase.from("stop_sale").insert({
    tenant_id: o.tenant_id, office_id: o.office_id, supplier_id: input.hotelId,
    room_type: input.roomType || null, market: input.market || null, date_from: input.dateFrom, date_to: input.dateTo,
    reason: cap(input.reason, 200) || null, created_by: userId,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/hotels");
}
export async function deleteStopSale(id: string): Promise<void> {
  const { supabase } = await context();
  const { error } = await supabase.from("stop_sale").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/hotels");
}

/* ---- contacts ---- */
export interface HotelContactInput { hotelId: string; firstName?: string; lastName?: string; position?: string; mobile?: string; email?: string; dob?: string | null; birthdayRemind?: boolean; note?: string }
export async function saveHotelContact(id: string | null, input: HotelContactInput): Promise<void> {
  const { supabase, userId } = await context();
  const row = { first_name: cap(input.firstName, 80) || null, last_name: cap(input.lastName, 80) || null, position: cap(input.position, 80) || null, mobile: cap(input.mobile, 80) || null, email: cap(input.email, 160) || null, dob: input.dob || null, birthday_remind: !!input.birthdayRemind, note: cap(input.note, 300) || null };
  if (id) {
    const { data, error } = await supabase.from("supplier_contact").update(row).eq("id", id).select("id");
    if (error) throw new Error(error.message); if (!data?.length) throw new Error("Not found or not permitted.");
  } else {
    const o = await hotelOwner(supabase, input.hotelId);
    const { error } = await supabase.from("supplier_contact").insert({ ...row, tenant_id: o.tenant_id, office_id: o.office_id, supplier_id: input.hotelId, created_by: userId });
    if (error) throw new Error(error.message);
  }
  revalidatePath("/hotels");
}
export async function deleteHotelContact(id: string): Promise<void> {
  const { supabase } = await context();
  const { error } = await supabase.from("supplier_contact").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/hotels");
}
