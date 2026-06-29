"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";

export interface SettingsInput {
  brand_name?: string; tagline?: string; contact_email?: string; contact_phone?: string;
  emergency_contact?: string; address?: string; website?: string; bank_details?: string; invoice_notes?: string; logo_url?: string;
}

export async function saveSettings(input: SettingsInput): Promise<void> {
  const { supabase, userId, tenantId, role } = await actionContext();
  if (!["admin", "master"].includes(role)) throw new Error("Only Admin/Master can edit company settings.");
  const logo = input.logo_url?.trim();
  if (logo && !/^https?:\/\//i.test(logo)) throw new Error("Logo URL must start with http:// or https://");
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
  if (error) throw new Error(error.message);
  revalidatePath("/settings");
}
