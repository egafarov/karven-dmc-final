"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
// SET-WRITE-01 — the gate and the validator ANSWER now instead of throwing. Throwing put a
// PostgREST sentence (and, in a production build, a bare framework digest) on the Admin's screen.
import { type SettingsWriteResult, BLACKOUT_DATES_REQUIRED, BLACKOUT_DATES_ORDER } from "@/lib/settings/writeOutcome";

export interface BlackoutInput {
  country: string; city?: string | null; name: string; kind?: string;
  from_date: string; to_date: string; note?: string | null;
}

async function gate() {
  const ctx = await actionContext();
  return { ctx, allowed: ["admin", "master", "supervisor"].includes(ctx.role) };
}

type Cleaned =
  | { ok: true; row: Record<string, unknown> }
  | { ok: false; message: string };

function clean(input: BlackoutInput): Cleaned {
  if (!input.from_date || !input.to_date) return { ok: false, message: BLACKOUT_DATES_REQUIRED };
  if (input.to_date < input.from_date) return { ok: false, message: BLACKOUT_DATES_ORDER };
  return {
    ok: true,
    row: {
      country: input.country?.trim() || "—",
      city: input.city?.trim() || null,
      name: input.name?.trim() || "Blackout",
      kind: input.kind === "hard" ? "hard" : "warning",
      from_date: input.from_date,
      to_date: input.to_date,
      note: input.note?.trim() || null,
    },
  };
}

export async function createBlackout(input: BlackoutInput): Promise<SettingsWriteResult> {
  const { ctx, allowed } = await gate();
  if (!allowed) return { kind: "not_permitted" };
  const c = clean(input);
  if (!c.ok) return { kind: "invalid", message: c.message };
  const { error } = await ctx.supabase.from("blackout").insert({ tenant_id: ctx.tenantId, ...c.row, created_by: ctx.userId });
  if (error) return { kind: "not_saved" };
  revalidatePath("/settings");
  return { kind: "saved" };
}

export async function updateBlackout(id: string, input: BlackoutInput): Promise<SettingsWriteResult> {
  const { ctx, allowed } = await gate();
  if (!allowed) return { kind: "not_permitted" };
  const c = clean(input);
  if (!c.ok) return { kind: "invalid", message: c.message };
  const { data, error } = await ctx.supabase.from("blackout").update(c.row).eq("id", id).select("id");
  if (error) return { kind: "not_saved" };
  if (!data?.length) return { kind: "not_found" };
  revalidatePath("/settings");
  return { kind: "saved" };
}

export async function deleteBlackout(id: string): Promise<SettingsWriteResult> {
  const { ctx, allowed } = await gate();
  if (!allowed) return { kind: "not_permitted" };
  const { data, error } = await ctx.supabase.from("blackout").delete().eq("id", id).select("id");
  if (error) return { kind: "not_saved" };
  if (!data?.length) return { kind: "not_found" };
  revalidatePath("/settings");
  return { kind: "saved" };
}
