"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";

import { isValidStampUrl } from "@/lib/settings/brand";
import { canUsePartnerCatalogue, PARTNER_CATALOGUE_WRITE_DENIED } from "@/lib/partner/catalogueAccess";
// SET-WRITE-01 — the four BRAND actions reached from /settings answer instead of throwing.
//
// The two below them are NOT settings writes and are deliberately left as they are. They are not
// in the same state, though, and the first draft of this note implied they were:
//   setReservationBrand is called from the reservation detail screen, which routes it through
//   that screen's shared `wrap` — three tones, and a `landed` answer the caller can read. What
//   that wrapper still does with a thrown message belongs to that screen's own slice, not here.
//   setPartnerDefaultBrand is called from PartnerDetailClient, which has NO wrapper at all: the
//   select handler ends `.catch((err) => setMsg(err.message))`, so it still shows raw text — and
//   in a production build, a bare framework digest. That is OPEN DEBT this slice did not fix. It
//   is out of scope because cleaning it means changing the partner screen, which no test in this
//   PR covers; settingsWriteOutcomeSetWrite01.test.tsx pins the debt so it cannot be forgotten.
import {
  type SettingsWriteResult, LOGO_URL_INVALID, STAMP_URL_INVALID, BRAND_DEFAULT_UNDELETABLE,
} from "@/lib/settings/writeOutcome";

export interface BrandInput {
  name?: string; tagline?: string; contact_email?: string; contact_phone?: string;
  emergency_contact?: string; address?: string; website?: string; bank_details?: string; invoice_notes?: string; logo_url?: string;
  stamp_url?: string; show_stamp?: boolean; // P1-A4.1 (columns from 0052; document rendering comes in A4.2/A4.3)
}

type Cleaned =
  | { ok: true; row: Record<string, unknown> }
  | { ok: false; message: string };

function clean(input: BrandInput): Cleaned {
  const logo = input.logo_url?.trim();
  if (logo && !/^https?:\/\//i.test(logo)) return { ok: false, message: LOGO_URL_INVALID };
  // P1-A4 stamp URL (owner Q1): https URL or root-relative /path; empty allowed (Q6 warn-only —
  // show_stamp may stay enabled while the image URL is pending; documents will print nothing).
  const stamp = input.stamp_url?.trim();
  if (stamp && !isValidStampUrl(stamp)) return { ok: false, message: STAMP_URL_INVALID };
  return {
    ok: true,
    row: {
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
    },
  };
}

async function adminCtx() {
  const ctx = await actionContext();
  return { ctx, allowed: ["admin", "master"].includes(ctx.role) };
}

export async function createBrand(input: BrandInput): Promise<SettingsWriteResult> {
  const { ctx, allowed } = await adminCtx();
  if (!allowed) return { kind: "not_permitted" };
  const c = clean(input);
  if (!c.ok) return { kind: "invalid", message: c.message };
  const { error } = await ctx.supabase.from("brand").insert({ tenant_id: ctx.tenantId, ...c.row, created_by: ctx.userId });
  if (error) return { kind: "not_saved" };
  revalidatePath("/settings");
  return { kind: "saved" };
}

export async function updateBrand(id: string, input: BrandInput): Promise<SettingsWriteResult> {
  const { ctx, allowed } = await adminCtx();
  if (!allowed) return { kind: "not_permitted" };
  const c = clean(input);
  if (!c.ok) return { kind: "invalid", message: c.message };
  const { data, error } = await ctx.supabase.from("brand").update(c.row).eq("id", id).select("id");
  if (error) return { kind: "not_saved" };
  if (!data?.length) return { kind: "not_found" };
  revalidatePath("/settings");
  return { kind: "saved" };
}

export async function setDefaultBrand(id: string): Promise<SettingsWriteResult> {
  const { ctx, allowed } = await adminCtx();
  if (!allowed) return { kind: "not_permitted" };
  // unique partial index allows one default per tenant: clear the old default, then set the new.
  await ctx.supabase.from("brand").update({ is_default: false }).eq("tenant_id", ctx.tenantId).eq("is_default", true);
  const { data, error } = await ctx.supabase.from("brand").update({ is_default: true }).eq("id", id).select("id");
  if (error) return { kind: "not_saved" };
  if (!data?.length) return { kind: "not_found" };
  revalidatePath("/settings");
  return { kind: "saved" };
}

export async function deleteBrand(id: string): Promise<SettingsWriteResult> {
  const { ctx, allowed } = await adminCtx();
  if (!allowed) return { kind: "not_permitted" };
  const { data: b } = await ctx.supabase.from("brand").select("is_default").eq("id", id).maybeSingle();
  if (b?.is_default) return { kind: "invalid", message: BRAND_DEFAULT_UNDELETABLE };
  const { data, error } = await ctx.supabase.from("brand").delete().eq("id", id).select("id");
  if (error) return { kind: "not_saved" };
  if (!data?.length) return { kind: "not_found" };
  revalidatePath("/settings");
  return { kind: "saved" };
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
