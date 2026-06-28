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

/** Load the signed-in user's tenant brand for document headers (RLS-scoped); defaults if unset. */
export async function loadBrand(supabase: DB): Promise<Brand> {
  const { data } = await supabase.from("tenant_settings").select("*").maybeSingle();
  if (!data) return DEFAULT_BRAND;
  return {
    name: data.brand_name || DEFAULT_BRAND.name,
    tagline: data.tagline || DEFAULT_BRAND.tagline,
    contact: join(data.contact_email, data.contact_phone) || DEFAULT_BRAND.contact,
    emergency: data.emergency_contact || DEFAULT_BRAND.emergency,
    address: data.address || "",
    website: data.website || "",
    bank: data.bank_details || "",
    invoiceNotes: data.invoice_notes || "",
    logo: data.logo_url || "",
  };
}
