"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { suggestPartnerCode, type Tier, type PartnerStatus, type ContactRole, type Channel } from "@/lib/partner/terms";

async function context() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in.");
  const { data: profile } = await supabase.from("profile").select("tenant_id, office_id").eq("id", user.id).single();
  if (!profile) throw new Error("No profile.");
  let officeId = profile.office_id as string | null;
  if (!officeId) {
    const { data: off } = await supabase.from("office").select("id").order("code").limit(1).maybeSingle();
    officeId = off?.id ?? null;
  }
  if (!officeId) throw new Error("No office to attach this record to.");
  return { supabase, userId: user.id, tenantId: profile.tenant_id as string, officeId };
}

export interface CreatePartnerInput {
  name: string; code?: string; country?: string; tier?: Tier; status?: PartnerStatus;
  currency?: string; sourceMarkets?: string; languages?: string; segmentFocus?: string;
  creditLimit?: number | null; creditDays?: number; defaultCommissionPct?: number; paymentTerms?: string; notes?: string;
}

export async function createPartner(input: CreatePartnerInput): Promise<string> {
  const { supabase, userId, tenantId, officeId } = await context();
  if (!input.name?.trim()) throw new Error("Partner name is required.");

  let code = input.code?.trim().toUpperCase();
  if (!code) {
    const { data: existing } = await supabase.from("partner").select("code");
    code = suggestPartnerCode(input.name, (existing ?? []).map((r) => r.code as string));
  }
  const { data, error } = await supabase.from("partner").insert({
    tenant_id: tenantId, office_id: officeId, code, name: input.name.trim(),
    country: input.country?.trim() || null, tier: input.tier ?? "regular", status: input.status ?? "active",
    currency: input.currency || "USD", source_markets: input.sourceMarkets || null, languages: input.languages || null,
    segment_focus: input.segmentFocus || null, credit_limit: input.creditLimit ?? null, credit_days: input.creditDays ?? 0,
    default_commission_pct: input.defaultCommissionPct ?? 0, payment_terms: input.paymentTerms || null, notes: input.notes || null,
    created_by: userId,
  }).select("id").single();
  if (error) throw new Error(error.message);
  revalidatePath("/partners");
  return data.id as string;
}

export async function updatePartner(id: string, patch: Record<string, unknown>): Promise<void> {
  const { supabase } = await context();
  const allowed = ["name", "country", "tier", "status", "currency", "source_markets", "languages",
    "segment_focus", "credit_limit", "credit_days", "default_commission_pct", "payment_terms", "notes", "active"];
  const clean: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const k of allowed) if (k in patch) clean[k] = patch[k];
  const { error } = await supabase.from("partner").update(clean).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/partners/${id}`);
  revalidatePath("/partners");
}

export interface AddContactInput {
  partnerId: string; name: string; role?: ContactRole; email?: string; phone?: string;
  channel?: Channel | null; language?: string; isDecisionMaker?: boolean; isEmergency?: boolean; notes?: string;
}
export async function addContact(input: AddContactInput): Promise<void> {
  const { supabase, userId, tenantId, officeId } = await context();
  if (!input.name?.trim()) throw new Error("Contact name is required.");
  const { error } = await supabase.from("partner_contact").insert({
    tenant_id: tenantId, office_id: officeId, partner_id: input.partnerId, name: input.name.trim(),
    role: input.role ?? "other", email: input.email || null, phone: input.phone || null,
    channel: input.channel || null, language: input.language || null,
    is_decision_maker: !!input.isDecisionMaker, is_emergency: !!input.isEmergency, notes: input.notes || null,
    created_by: userId,
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/partners/${input.partnerId}`);
}

/** Never hard-delete — deactivate. */
export async function setContactActive(id: string, partnerId: string, active: boolean): Promise<void> {
  const { supabase } = await context();
  const { error } = await supabase.from("partner_contact").update({ active }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/partners/${partnerId}`);
}
