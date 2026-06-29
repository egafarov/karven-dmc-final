"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";

export interface BlackoutInput {
  country: string; city?: string | null; name: string; kind?: string;
  from_date: string; to_date: string; note?: string | null;
}

async function gate() {
  const ctx = await actionContext();
  if (!["admin", "master", "supervisor"].includes(ctx.role)) throw new Error("Only Admin/Master/Supervisor can edit the blackout calendar.");
  return ctx;
}

function clean(input: BlackoutInput) {
  if (!input.from_date || !input.to_date) throw new Error("Both from and to dates are required.");
  if (input.to_date < input.from_date) throw new Error("End date cannot be before start date.");
  return {
    country: input.country?.trim() || "—",
    city: input.city?.trim() || null,
    name: input.name?.trim() || "Blackout",
    kind: input.kind === "hard" ? "hard" : "warning",
    from_date: input.from_date,
    to_date: input.to_date,
    note: input.note?.trim() || null,
  };
}

export async function createBlackout(input: BlackoutInput): Promise<void> {
  const { supabase, userId, tenantId } = await gate();
  const { error } = await supabase.from("blackout").insert({ tenant_id: tenantId, ...clean(input), created_by: userId });
  if (error) throw new Error(error.message);
  revalidatePath("/settings");
}

export async function updateBlackout(id: string, input: BlackoutInput): Promise<void> {
  const { supabase } = await gate();
  const { data, error } = await supabase.from("blackout").update(clean(input)).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/settings");
}

export async function deleteBlackout(id: string): Promise<void> {
  const { supabase } = await gate();
  const { data, error } = await supabase.from("blackout").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath("/settings");
}
