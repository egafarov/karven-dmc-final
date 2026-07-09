"use server";

// P2-CORE-1 — reservation truth edits (group lifecycle fields). Validation lives in the
// pure lib (truth.ts); this action only authenticates, validates, appends the block log
// server-side (append-only) and updates the reservation row. RLS (can_manage) applies.
// These are operational fields — no pricing/markup/P&L value is computed or changed here.

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { appendBlockLog, validateTruthPatch, type TruthPatch } from "@/lib/reservation/truth";

export async function updateReservationTruth(
  reservationId: string,
  rawPatch: Record<string, unknown>,
  blockLogNote?: string,
): Promise<void> {
  const { supabase, userId } = await actionContext();

  const { data: r, error: er } = await supabase
    .from("reservation").select("id, status, block_log").eq("id", reservationId).single();
  if (er) throw new Error(er.message);
  if (r.status === "archived" || r.status === "cancelled")
    throw new Error("This reservation is read-only (cancelled/archived).");

  const patch: TruthPatch & { block_log?: unknown; updated_at?: string } = validateTruthPatch(rawPatch);

  const note = (blockLogNote ?? "").trim();
  if (note) {
    const { data: prof } = await supabase.from("profile").select("full_name").eq("id", userId).maybeSingle();
    const by = (prof?.full_name as string | null) || "user";
    patch.block_log = appendBlockLog(r.block_log, note, by, new Date().toISOString());
  }

  if (Object.keys(patch).length === 0) return;
  patch.updated_at = new Date().toISOString();

  const { data, error } = await supabase.from("reservation").update(patch).eq("id", reservationId).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");

  revalidatePath(`/reservations/${reservationId}`);
  revalidatePath("/reservations");
}
