import type { createClient } from "@/lib/supabase/server";

type DB = Awaited<ReturnType<typeof createClient>>;

export interface Brand {
  name: string;
  tagline: string;
  contact: string;      // "email · phone"
  emergency: string;
  address: string;
  website: string;
  bank: string;         // bank details block (invoice)
  invoiceNotes: string; // default invoice payment terms
  logo: string;         // optional logo URL for document headers
}

export const DEFAULT_BRAND: Brand = {
  name: "MICE&Travel",
  tagline: "Incoming DMC · Azerbaijan & Georgia",
  contact: "sales@miceandtravel.example",
  emergency: "+994 50 000 00 00 (24/7 operations)",
  address: "",
  website: "",
  bank: "",
  invoiceNotes: "",
  logo: "",
};

const join = (...xs: (string | null | undefined)[]) => xs.map((x) => x?.trim()).filter(Boolean).join(" · ");

type BrandRow = {
  name?: string | null; tagline?: string | null; contact_email?: string | null; contact_phone?: string | null;
  emergency_contact?: string | null; address?: string | null; website?: string | null;
  bank_details?: string | null; invoice_notes?: string | null; logo_url?: string | null;
};
/** Map a `brand` table row to the document Brand shape. */
function brandFromRow(d: BrandRow): Brand {
  return {
    name: d.name || DEFAULT_BRAND.name,
    tagline: d.tagline || DEFAULT_BRAND.tagline,
    contact: join(d.contact_email, d.contact_phone) || DEFAULT_BRAND.contact,
    emergency: d.emergency_contact || DEFAULT_BRAND.emergency,
    address: d.address || "",
    website: d.website || "",
    bank: d.bank_details || "",
    invoiceNotes: d.invoice_notes || "",
    logo: d.logo_url || "",
  };
}

/** The tenant's default brand (falls back to legacy tenant_settings, then DEFAULT_BRAND). */
export async function loadBrand(supabase: DB): Promise<Brand> {
  const { data: def } = await supabase.from("brand").select("*").eq("is_default", true).maybeSingle();
  if (def) return brandFromRow(def);
  const { data } = await supabase.from("tenant_settings").select("*").maybeSingle();
  if (!data) return DEFAULT_BRAND;
  return brandFromRow({ ...data, name: data.brand_name });
}

async function loadBrandById(supabase: DB, id: string | null | undefined): Promise<Brand | null> {
  if (!id) return null;
  const { data } = await supabase.from("brand").select("*").eq("id", id).maybeSingle();
  return data ? brandFromRow(data) : null;
}

/** Brand for a reservation's documents: reservation override → partner default → tenant default. */
export async function loadBrandForReservation(supabase: DB, reservationId: string): Promise<Brand> {
  const { data: r } = await supabase.from("reservation").select("brand_id, partner_id").eq("id", reservationId).maybeSingle();
  const own = await loadBrandById(supabase, r?.brand_id);
  if (own) return own;
  if (r?.partner_id) {
    const { data: p } = await supabase.from("partner").select("default_brand_id").eq("id", r.partner_id).maybeSingle();
    const partnerBrand = await loadBrandById(supabase, p?.default_brand_id);
    if (partnerBrand) return partnerBrand;
  }
  return loadBrand(supabase);
}

/** Brand for a quotation's Sales Itinerary: partner default → tenant default. */
export async function loadBrandForQuotation(supabase: DB, quotationId: string): Promise<Brand> {
  const { data: q } = await supabase.from("quotation").select("partner_id").eq("id", quotationId).maybeSingle();
  if (q?.partner_id) {
    const { data: p } = await supabase.from("partner").select("default_brand_id").eq("id", q.partner_id).maybeSingle();
    const partnerBrand = await loadBrandById(supabase, p?.default_brand_id);
    if (partnerBrand) return partnerBrand;
  }
  return loadBrand(supabase);
}
