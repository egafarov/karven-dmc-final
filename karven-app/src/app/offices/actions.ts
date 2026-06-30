"use server";

import { revalidatePath } from "next/cache";
import { actionContext as context } from "@/lib/supabase/actionContext";
import { cap, oneOf } from "@/lib/validate";

const KINDS = ["real", "virtual"] as const;
const cleanCountries = (v: unknown): string[] => Array.isArray(v) ? [...new Set(v.map((x) => cap(x, 8).toUpperCase()).filter(Boolean))] : [];

async function adminCtx() {
  const ctx = await context();
  if (ctx.role !== "admin") throw new Error("Offices are managed by Admin only.");
  return ctx;
}

export interface OfficeInput {
  code: string; name: string; city?: string; kind?: string; parentOfficeId?: string | null; currency?: string;
  countries?: string[]; legalName?: string; contact?: string; address?: string; bank?: string; notes?: string; active?: boolean;
}

function normalize(input: OfficeInput) {
  const kind = oneOf(input.kind, KINDS, "real");
  if (!input.code?.trim()) throw new Error("Office code is required.");
  if (kind === "virtual" && !input.parentOfficeId) throw new Error("A virtual office must have a parent (operating) office.");
  return {
    code: cap(input.code, 8).toUpperCase(), name: cap(input.name, 160) || "Office", city: cap(input.city, 80) || null,
    kind, parent_office_id: kind === "virtual" ? (input.parentOfficeId || null) : null, currency: cap(input.currency, 8) || "USD",
    countries: cleanCountries(input.countries), legal_name: cap(input.legalName, 160) || null, contact: cap(input.contact, 160) || null,
    address: cap(input.address, 300) || null, bank: cap(input.bank, 200) || null, notes: cap(input.notes, 1000) || null,
  };
}

export async function createOffice(input: OfficeInput): Promise<string> {
  const { supabase, tenantId } = await adminCtx();
  const row = normalize(input);
  const { data, error } = await supabase.from("office").insert({ ...row, tenant_id: tenantId, active: input.active !== false }).select("id").single();
  if (error) throw new Error(error.code === "23505" ? `Office code ${row.code} already exists — codes must be unique.` : error.message);
  revalidatePath("/offices");
  return data.id as string;
}

export async function updateOffice(id: string, input: OfficeInput): Promise<void> {
  const { supabase } = await adminCtx();
  if (input.parentOfficeId === id) throw new Error("An office cannot be its own parent.");
  const row = normalize(input);
  const { data, error } = await supabase.from("office").update(row).eq("id", id).select("id");
  if (error) throw new Error(error.code === "23505" ? `Office code ${row.code} already exists — codes must be unique.` : error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/offices");
}

export async function setOfficeActive(id: string, active: boolean): Promise<void> {
  const { supabase } = await adminCtx();
  const { data, error } = await supabase.from("office").update({ active }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/offices");
}

export async function deleteOffice(id: string): Promise<void> {
  const { supabase } = await adminCtx();
  // block if this office operates virtual offices
  const { data: kids } = await supabase.from("office").select("code").eq("parent_office_id", id);
  if (kids?.length) throw new Error(`Cannot delete — it operates virtual office(s): ${kids.map((k) => k.code).join(", ")}. Reassign them first.`);
  const { error } = await supabase.from("office").delete().eq("id", id);
  if (error) throw new Error(error.code === "23503" ? "Cannot delete — this office is still referenced by users, suppliers or reservations. Deactivate it instead." : error.message);
  revalidatePath("/offices");
}
