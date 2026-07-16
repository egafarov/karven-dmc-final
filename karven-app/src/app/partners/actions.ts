"use server";

import { revalidatePath } from "next/cache";
import { actionContext as context } from "@/lib/supabase/actionContext";
import { suggestPartnerCode, type Tier, type PartnerStatus, type ContactRole, type Channel } from "@/lib/partner/terms";
import { isValidPartnerCode } from "@/lib/invoice/partnerNumber";
import { validatePartnerPaxTiersInput } from "@/lib/pricing/paxTiers";
import type { Tier as PaxTier } from "@/lib/pricing/engine";

export interface CreatePartnerInput {
  name: string; code?: string; country?: string; tier?: Tier; status?: PartnerStatus;
  currency?: string; sourceMarkets?: string; languages?: string; segmentFocus?: string;
  creditLimit?: number | null; creditDays?: number; defaultCommissionPct?: number; paymentTerms?: string; notes?: string;
}

export async function createPartner(input: CreatePartnerInput): Promise<string> {
  const { supabase, userId, tenantId, officeId } = await context();
  if (!input.name?.trim()) throw new Error("Partner name is required.");

  let code = input.code?.trim().toUpperCase();
  // P2.1C: the partner code doubles as the invoice prefix (WGN-2706-03) — a user-typed code
  // must be 2-5 chars A-Z/0-9. (Auto-suggested codes are unchanged; invoice issue re-validates.)
  if (code && !isValidPartnerCode(code))
    throw new Error("Partner code must be 2-5 characters, A-Z or 0-9 only — it is used as the invoice prefix (e.g. WGN → WGN-2706-03).");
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
  const { data, error } = await supabase.from("partner").update(clean).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/partners/${id}`);
  revalidatePath("/partners");
}

/** S3 / LEG-009/010 — replace (or remove, with null) a partner's COMPLETE pax-tier setup.
 *  Full replacement in ONE update (transactional); row order + duplicates stored verbatim.
 *  Role matrix: Admin (global) or Master (office tree) — enforced here for a clean message AND
 *  authoritatively in the DB by the 0067 column-guard trigger (F1 helpers; never client role).
 *  Finance / Supervisor / Regular are rejected. Saved quotations are NEVER touched by this. */
export async function savePartnerPaxTiers(partnerId: string, tiers: PaxTier[] | null): Promise<void> {
  const { supabase, role } = await context();
  if (role !== "admin" && role !== "master")
    throw new Error("Partner default tiers are managed by Admin or the office-tree Master only.");
  const clean = validatePartnerPaxTiersInput(tiers);
  const { data, error } = await supabase.from("partner")
    .update({ default_pax_tiers: clean, updated_at: new Date().toISOString() })
    .eq("id", partnerId).select("id");
  if (error) {
    if (error.message.includes("PARTNER_PAX_TIERS_FORBIDDEN"))
      throw new Error("You may only manage default tiers for partners inside your office tree.");
    throw new Error(error.message);
  }
  if (!data?.length) throw new Error("Partner not found or not permitted.");
  revalidatePath(`/partners/${partnerId}`);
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
  const { data, error } = await supabase.from("partner_contact").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/partners/${partnerId}`);
}
