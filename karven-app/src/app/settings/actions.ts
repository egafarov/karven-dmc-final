"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { parseTenantConfig, coerceDocLines, coerceConfigTiers, DEFAULT_CHILD_POLICY, DEFAULT_PACKAGE_EXCLUDES, VALIDITY_MIN, VALIDITY_MAX, DEFAULT_VALIDITY_DAYS, DEFAULT_LEADERS, LEADERS_MIN, LEADERS_MAX } from "@/lib/settings/config";
import type { Tier } from "@/lib/pricing/engine";
import { coerceNumbering } from "@/lib/settings/numbering";
// SET-WRITE-01 — every action below RETURNS what it decided. Throwing was how a PostgREST
// sentence, and later a masked framework digest, reached an Admin's screen verbatim.
import { type SettingsWriteResult, LOGO_URL_INVALID } from "@/lib/settings/writeOutcome";

export interface SettingsInput {
  brand_name?: string; tagline?: string; contact_email?: string; contact_phone?: string;
  emergency_contact?: string; address?: string; website?: string; bank_details?: string; invoice_notes?: string; logo_url?: string;
}

export async function saveSettings(input: SettingsInput): Promise<SettingsWriteResult> {
  const { supabase, userId, tenantId, role } = await actionContext();
  if (!["admin", "master"].includes(role)) return { kind: "not_permitted" };
  const logo = input.logo_url?.trim();
  if (logo && !/^https?:\/\//i.test(logo)) return { kind: "invalid", message: LOGO_URL_INVALID };
  const row = {
    tenant_id: tenantId,
    brand_name: input.brand_name?.trim() || "MICE&Travel",
    tagline: input.tagline ?? null,
    contact_email: input.contact_email ?? null,
    contact_phone: input.contact_phone ?? null,
    emergency_contact: input.emergency_contact ?? null,
    address: input.address ?? null,
    website: input.website ?? null,
    bank_details: input.bank_details ?? null,
    invoice_notes: input.invoice_notes ?? null,
    logo_url: logo || null,
    updated_at: new Date().toISOString(),
    updated_by: userId,
  };
  const { error } = await supabase.from("tenant_settings").upsert(row, { onConflict: "tenant_id" });
  if (error) return { kind: "not_saved" };
  revalidatePath("/settings");
  return { kind: "saved" };
}

/** P1-A1 — save the FX-defaults section of tenant_settings.config.
 *  Server-side: the LATEST config is re-read and only the fxDefaults key is
 *  replaced (coerced via parseTenantConfig) — other config sections (added by
 *  later P1-A sub-batches) are preserved; the client never supplies the whole
 *  config object. Admin/Master only (also enforced by RLS, migration 0019). */
export async function saveFxDefaults(fxDefaults: Record<string, number>): Promise<SettingsWriteResult> {
  const { supabase, userId, tenantId, role } = await actionContext();
  if (!["admin", "master"].includes(role)) return { kind: "not_permitted" };
  const clean = parseTenantConfig({ fxDefaults }).fxDefaults;

  const { data: cur } = await supabase.from("tenant_settings").select("config").eq("tenant_id", tenantId).maybeSingle();
  const base = (cur?.config && typeof cur.config === "object" && !Array.isArray(cur.config)) ? { ...(cur.config as Record<string, unknown>) } : {};
  if (Object.keys(clean).length) base.fxDefaults = clean; else delete base.fxDefaults;

  const { error } = await supabase.from("tenant_settings").upsert(
    { tenant_id: tenantId, config: base, updated_at: new Date().toISOString(), updated_by: userId },
    { onConflict: "tenant_id" },
  );
  if (error) return { kind: "not_saved" };
  revalidatePath("/settings");
  return { kind: "saved" };
}

/** P1-A2/S1 — save quote & document defaults (validityDays + childPolicy + packageExcludes).
 *  Same discipline as saveFxDefaults: latest config re-read server-side; ONLY the owned
 *  keys are replaced (fxDefaults and any future sections preserved); values coerced
 *  server-side (validity 1–120 else 30; lines trimmed/blank-dropped/capped).
 *  Admin/Master only (also enforced by RLS, migration 0019). */
export async function saveQuoteDocumentDefaults(input: { validityDays: number; childPolicy: string[]; packageExcludes: string[] }): Promise<SettingsWriteResult> {
  const { supabase, userId, tenantId, role } = await actionContext();
  if (!["admin", "master"].includes(role)) return { kind: "not_permitted" };

  const n = Number(input.validityDays);
  const validityDays = Number.isInteger(n) && n >= VALIDITY_MIN && n <= VALIDITY_MAX ? n : DEFAULT_VALIDITY_DAYS;
  const childPolicy = coerceDocLines(input.childPolicy, DEFAULT_CHILD_POLICY);
  const packageExcludes = coerceDocLines(input.packageExcludes, DEFAULT_PACKAGE_EXCLUDES);

  const { data: cur } = await supabase.from("tenant_settings").select("config").eq("tenant_id", tenantId).maybeSingle();
  const base = (cur?.config && typeof cur.config === "object" && !Array.isArray(cur.config)) ? { ...(cur.config as Record<string, unknown>) } : {};
  const qd = (base.quoteDefaults && typeof base.quoteDefaults === "object" && !Array.isArray(base.quoteDefaults)) ? { ...(base.quoteDefaults as Record<string, unknown>) } : {};
  const dd = (base.documentDefaults && typeof base.documentDefaults === "object" && !Array.isArray(base.documentDefaults)) ? { ...(base.documentDefaults as Record<string, unknown>) } : {};
  qd.validityDays = validityDays;
  dd.childPolicy = childPolicy;
  dd.packageExcludes = packageExcludes;
  base.quoteDefaults = qd;
  base.documentDefaults = dd;

  const { error } = await supabase.from("tenant_settings").upsert(
    { tenant_id: tenantId, config: base, updated_at: new Date().toISOString(), updated_by: userId },
    { onConflict: "tenant_id" },
  );
  if (error) return { kind: "not_saved" };
  revalidatePath("/settings");
  return { kind: "saved" };
}

/** P1-A2/S2 — save quotation commercial defaults (leaders + tier ladder).
 *  Seeds BLANK NEW quotations only (Q4) — the builder's loaded-quote path never
 *  reads these. Same merge discipline: latest config re-read server-side; ONLY
 *  quoteDefaults.leaders/tiers replaced; validityDays, fxDefaults, documentDefaults
 *  and unknown future keys preserved. Values coerced server-side (leaders 0–10
 *  else 1; tier rows validated, invalid dropped, empty → built-in DEMO ladder).
 *  Admin/Master only (also enforced by RLS, migration 0019). */
export async function saveCommercialDefaults(input: { leaders: number; tiers: Tier[] }): Promise<SettingsWriteResult> {
  const { supabase, userId, tenantId, role } = await actionContext();
  if (!["admin", "master"].includes(role)) return { kind: "not_permitted" };

  const n = Number(input.leaders);
  const leaders = Number.isInteger(n) && n >= LEADERS_MIN && n <= LEADERS_MAX ? n : DEFAULT_LEADERS;
  const tiers = coerceConfigTiers(input.tiers);

  const { data: cur } = await supabase.from("tenant_settings").select("config").eq("tenant_id", tenantId).maybeSingle();
  const base = (cur?.config && typeof cur.config === "object" && !Array.isArray(cur.config)) ? { ...(cur.config as Record<string, unknown>) } : {};
  const qd = (base.quoteDefaults && typeof base.quoteDefaults === "object" && !Array.isArray(base.quoteDefaults)) ? { ...(base.quoteDefaults as Record<string, unknown>) } : {};
  qd.leaders = leaders;
  qd.tiers = tiers;
  base.quoteDefaults = qd;

  const { error } = await supabase.from("tenant_settings").upsert(
    { tenant_id: tenantId, config: base, updated_at: new Date().toISOString(), updated_by: userId },
    { onConflict: "tenant_id" },
  );
  if (error) return { kind: "not_saved" };
  revalidatePath("/settings");
  return { kind: "saved" };
}

/** P1-A3 — save document numbering patterns (reservation + quotation; invoice is
 *  the DB sequence and stays untouched, D1). Same merge discipline: latest config
 *  re-read server-side; ONLY the numbering key replaced; invalid patterns coerced
 *  to the built-in defaults ({RAND4} mandatory, no {SEQ} — D6/D8). Existing stored
 *  numbers are never renumbered (Q3). Admin/Master only (+ RLS 0019). */
export async function saveNumbering(input: { reservation: string; quotation: string }): Promise<SettingsWriteResult> {
  const { supabase, userId, tenantId, role } = await actionContext();
  if (!["admin", "master"].includes(role)) return { kind: "not_permitted" };
  const clean = coerceNumbering(input);

  const { data: cur } = await supabase.from("tenant_settings").select("config").eq("tenant_id", tenantId).maybeSingle();
  const base = (cur?.config && typeof cur.config === "object" && !Array.isArray(cur.config)) ? { ...(cur.config as Record<string, unknown>) } : {};
  base.numbering = clean;

  const { error } = await supabase.from("tenant_settings").upsert(
    { tenant_id: tenantId, config: base, updated_at: new Date().toISOString(), updated_by: userId },
    { onConflict: "tenant_id" },
  );
  if (error) return { kind: "not_saved" };
  revalidatePath("/settings");
  return { kind: "saved" };
}
