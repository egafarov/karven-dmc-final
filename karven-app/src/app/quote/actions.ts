"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  type QuotationStatus, type ReservationStatus,
  isValidQuotationTransition, isValidReservationTransition,
  canConvert, convertQuotation, makeReservationCode,
} from "@/lib/quote/status";
import { nextVersion } from "@/lib/quote/snapshot";

export interface SaveQuotationInput {
  partnerId?: string | null;
  partnerName?: string;
  title?: string;
  market: "group" | "individual";
  startDate?: string | null;
  endDate?: string | null;
  status?: QuotationStatus;
  snapshot: unknown;   // frozen calc (itinerary + inputs + results)
}

async function context() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in.");
  const { data: profile } = await supabase
    .from("profile").select("tenant_id, office_id").eq("id", user.id).single();
  if (!profile) throw new Error("No profile.");
  let officeId = profile.office_id as string | null;
  if (!officeId) {
    const { data: off } = await supabase.from("office").select("id").order("code").limit(1).maybeSingle();
    officeId = off?.id ?? null;
  }
  if (!officeId) throw new Error("No office to attach this record to.");
  return { supabase, userId: user.id, tenantId: profile.tenant_id as string, officeId };
}

export async function saveQuotation(input: SaveQuotationInput): Promise<string> {
  const { supabase, userId, tenantId, officeId } = await context();
  const { data, error } = await supabase.from("quotation").insert({
    tenant_id: tenantId, office_id: officeId,
    partner_id: input.partnerId || null,
    partner_name: input.partnerName?.trim() || null,
    title: input.title?.trim() || "Untitled quotation",
    market: input.market,
    start_date: input.startDate ?? null,
    end_date: input.endDate ?? null,
    status: input.status ?? "draft",
    snapshot: input.snapshot as object,
    created_by: userId,
  }).select("id").single();
  if (error) throw new Error(error.message);
  revalidatePath("/quotations");
  return data.id as string;
}

/** Recalculate: save the edited calc as a NEW version in the same chain; keeps the old one. */
export async function saveQuotationVersion(parentId: string, input: SaveQuotationInput): Promise<string> {
  const { supabase, userId, tenantId, officeId } = await context();
  const { data: orig, error: e0 } = await supabase
    .from("quotation").select("id, parent_quotation_id").eq("id", parentId).single();
  if (e0) throw new Error(e0.message);
  const rootId = (orig.parent_quotation_id as string | null) ?? (orig.id as string);
  const { data: chain } = await supabase
    .from("quotation").select("version").or(`id.eq.${rootId},parent_quotation_id.eq.${rootId}`);
  const version = nextVersion((chain ?? []).map((r) => Number(r.version)));

  const { data, error } = await supabase.from("quotation").insert({
    tenant_id: tenantId, office_id: officeId,
    parent_quotation_id: rootId, version,
    partner_id: input.partnerId || null,
    partner_name: input.partnerName?.trim() || null,
    title: input.title?.trim() || "Untitled quotation",
    market: input.market, start_date: input.startDate ?? null, end_date: input.endDate ?? null,
    status: input.status ?? "draft", snapshot: input.snapshot as object, created_by: userId,
  }).select("id").single();
  if (error) throw new Error(error.message);
  revalidatePath("/quotations");
  return data.id as string;
}

export async function setQuotationStatus(id: string, to: QuotationStatus): Promise<void> {
  const { supabase } = await context();
  const { data: cur, error: e1 } = await supabase.from("quotation").select("status").eq("id", id).single();
  if (e1) throw new Error(e1.message);
  const from = cur.status as QuotationStatus;
  if (from !== to && !isValidQuotationTransition(from, to))
    throw new Error(`Invalid quotation transition ${from} → ${to}`);
  const { error } = await supabase.from("quotation").update({ status: to, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/quotations");
}

export async function convertToReservation(quotationId: string): Promise<string> {
  const { supabase, userId, tenantId, officeId } = await context();
  const { data: q, error: eq } = await supabase
    .from("quotation").select("*").eq("id", quotationId).single();
  if (eq) throw new Error(eq.message);
  if (!canConvert(q.status as QuotationStatus))
    throw new Error(`Cannot convert a '${q.status}' quotation.`);

  const { reservationStatus } = convertQuotation(q.status as QuotationStatus);
  const code = makeReservationCode();

  const { data: res, error: er } = await supabase.from("reservation").insert({
    tenant_id: tenantId, office_id: officeId, code,
    quotation_id: q.id, partner_id: q.partner_id, partner_name: q.partner_name, title: q.title, market: q.market,
    start_date: q.start_date, end_date: q.end_date, status: reservationStatus,
    snapshot: q.snapshot, created_by: userId,
  }).select("id").single();
  if (er) throw new Error(er.message);

  // quotation becomes WON
  const { error: eu } = await supabase.from("quotation")
    .update({ status: "won", updated_at: new Date().toISOString() }).eq("id", q.id);
  if (eu) throw new Error(eu.message);

  revalidatePath("/quotations");
  revalidatePath("/reservations");
  return res.id as string;
}

export async function setReservationStatus(id: string, to: ReservationStatus): Promise<void> {
  const { supabase } = await context();
  const { data: cur, error: e1 } = await supabase.from("reservation").select("status").eq("id", id).single();
  if (e1) throw new Error(e1.message);
  const from = cur.status as ReservationStatus;
  if (from !== to && !isValidReservationTransition(from, to))
    throw new Error(`Invalid reservation transition ${from} → ${to}`);
  const { error } = await supabase.from("reservation").update({ status: to, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/reservations");
}
