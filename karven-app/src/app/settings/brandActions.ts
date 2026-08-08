"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";

import { isValidStampUrl } from "@/lib/settings/brand";
import { canUsePartnerCatalogue, PARTNER_CATALOGUE_WRITE_DENIED } from "@/lib/partner/catalogueAccess";

export interface BrandInput {
  name?: string; tagline?: string; contact_email?: string; contact_phone?: string;
  emergency_contact?: string; address?: string; website?: string; bank_details?: string; invoice_notes?: string; logo_url?: string;
  stamp_url?: string; show_stamp?: boolean; // P1-A4.1 (columns from 0052; document rendering comes in A4.2/A4.3)
}

function clean(input: BrandInput) {
  const logo = input.logo_url?.trim();
  if (logo && !/^https?:\/\//i.test(logo)) throw new Error("Logo URL must start with http:// or https://");
  // P1-A4 stamp URL (owner Q1): https URL or root-relative /path; empty allowed (Q6 warn-only —
  // show_stamp may stay enabled while the image URL is pending; documents will print nothing).
  const stamp = input.stamp_url?.trim();
  if (stamp && !isValidStampUrl(stamp)) {
    throw new Error("Stamp URL must start with https:// (or http://) or be a root-relative /path — javascript:, data:, ftp: and //host are not allowed.");
  }
  return {
    name: input.name?.trim() || "Brand",
    tagline: input.tagline ?? null,
    contact_email: input.contact_email ?? null,
    contact_phone: input.contact_phone ?? null,
    emergency_contact: input.emergency_contact ?? null,
    address: input.address ?? null,
    website: input.website ?? null,
    bank_details: input.bank_details ?? null,
    invoice_notes: input.invoice_notes ?? null,
    logo_url: logo || null,
    stamp_url: stamp || null,
    show_stamp: input.show_stamp === true,
  };
}

async function adminCtx() {
  const ctx = await actionContext();
  if (!["admin", "master"].includes(ctx.role)) throw new Error("Only Admin/Master can manage brands.");
  return ctx;
}

export async function createBrand(input: BrandInput): Promise<void> {
  const { supabase, userId, tenantId } = await adminCtx();
  const { error } = await supabase.from("brand").insert({ tenant_id: tenantId, ...clean(input), created_by: userId });
  if (error) throw new Error(error.message);
  revalidatePath("/settings");
}

export async function updateBrand(id: string, input: BrandInput): Promise<void> {
  const { supabase } = await adminCtx();
  const { data, error } = await supabase.from("brand").update(clean(input)).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/settings");
}

export async function setDefaultBrand(id: string): Promise<void> {
  const { supabase, tenantId } = await adminCtx();
  // unique partial index allows one default per tenant: clear the old default, then set the new.
  await supabase.from("brand").update({ is_default: false }).eq("tenant_id", tenantId).eq("is_default", true);
  const { data, error } = await supabase.from("brand").update({ is_default: true }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/settings");
}

export async function deleteBrand(id: string): Promise<void> {
  const { supabase } = await adminCtx();
  const { data: b } = await supabase.from("brand").select("is_default").eq("id", id).maybeSingle();
  if (b?.is_default) throw new Error("Cannot delete the default brand — set another brand as default first.");
  const { data, error } = await supabase.from("brand").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/settings");
}

/** Partner's default brand for its documents (null = use the tenant default). */
export async function setPartnerDefaultBrand(partnerId: string, brandId: string | null): Promise<void> {
  const { supabase, role } = await actionContext();
  // PCL-01 — this is a partner-row UPDATE, reached only from the partner detail screen, which is
  // now Admin/Master. Guarded here too because `UPDATE … RETURNING id` needs the row to be
  // visible under partner_select as well as writable under partner_write: after 0079 a
  // non-catalogue role would have got the bare "Not found or not permitted." below, which is
  // both true and useless. An authored sentence before the write says the same thing usefully.
  if (!canUsePartnerCatalogue(role)) throw new Error(PARTNER_CATALOGUE_WRITE_DENIED);
  const { data, error } = await supabase.from("partner").update({ default_brand_id: brandId }).eq("id", partnerId).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/partners/${partnerId}`);
}

/** Per-reservation brand override (null = fall back to partner default → tenant default). */
export async function setReservationBrand(reservationId: string, brandId: string | null): Promise<void> {
  const { supabase } = await actionContext();
  const { data, error } = await supabase.from("reservation").update({ brand_id: brandId }).eq("id", reservationId).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}
