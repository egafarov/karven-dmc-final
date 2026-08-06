"use server";

// ── A-008 SLICE 1 — guide cash is a money row, and its lost answer was being shown red ────────
//
// `addGuideCash` inserts into `guide_cash`, which has NO unique constraint and no idempotent probe,
// and its caller sat on the plain red wrapper. A dropped socket therefore produced "it failed"
// beside a form that still held the typed amount, and the second press put a SECOND cash entry on
// the reservation. Same shape, same fix, as costActions and the invoice actions.
//
// ADD gets the decided/lost split (CC-26): a SQLSTATE means the database ruled and rolled back, so
// the refusal is MARKED with `refuse` and reads red; no SQLSTATE means the answer was lost, so it
// is thrown UNMARKED and the money wrapper renders amber "go and look" instead of a red failure.
//
// UPDATE and DELETE are SANITISED ONLY — their raw `error.message` echoes are replaced with
// authored sentences, but their tone is untouched: they run through the plain wrapper (which
// decodes no marker and would print one literally), they are row-scoped by id rather than inserts,
// and so neither can duplicate a cash row. Changing their tone is out of this slice's scope.
// A-008 TRANSPORT FIX 1 — the decided refusals below are RETURNED, not thrown. A thrown message
//   is replaced by Next in a production build, so the marker never survived and a refused cash
//   entry read AMBER ("it may already be on the record") when nothing had been written. The LOST
//   ANSWER still throws unmarked: amber is the correct default there. See lib/ui/saveResult.ts.
import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { assertMoneyPrivileged } from "@/lib/reservation/moneyGuards";
import { nonNeg, cap, oneOf } from "@/lib/validate";
import { type SaveResult, refused, saved } from "@/lib/ui/saveResult";

/** A read that runs BEFORE the insert: nothing was attempted, so it may say so and invite a retry. */
const CASH_READ_FAILED =
  "KARVEN could not open this reservation. No cash entry was added. Reload the page and try again.";

/** The database DECIDED against the insert — a real SQLSTATE, so it rolled back. */
const CASH_WRITE_REFUSED =
  "This cash entry could not be added. Nothing was added. " +
  "Reload the reservation and check the guide cash list before entering it again.";

/** Row-scoped update/delete failures. Authored rather than echoed; tone deliberately unchanged. */
const CASH_UPDATE_FAILED =
  "KARVEN could not save this cash entry. Reload the reservation and check it before trying again.";
const CASH_DELETE_FAILED =
  "KARVEN could not remove this cash entry. Reload the reservation and check the list before trying again.";

const KINDS = ["advance", "collection", "expense", "return"] as const;
export interface GuideCashInput { guideName: string; kind?: string; amount?: number; currency?: string; spentOn?: string | null; note?: string }

export async function addGuideCash(reservationId: string, input: GuideCashInput): Promise<SaveResult> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  // Pre-write: the INSERT has not been attempted, so a refusal and a lost answer are the same
  // outcome and it is safe to mark this red and invite a retry.
  if (error) return refused("READ_FAILED", CASH_READ_FAILED);
  const { error: ei } = await supabase.from("guide_cash").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    guide_name: cap(input.guideName, 120) || "Guide", kind: oneOf(input.kind, KINDS, "advance"),
    amount: nonNeg(input.amount), currency: cap(input.currency, 8) || "USD", spent_on: input.spentOn || null, note: cap(input.note, 1000) || null,
    created_by: userId,
  });
  if (ei) {
    // Decided ⇒ marked ⇒ red, and safe to correct and retry. Lost ⇒ unmarked ⇒ amber, because the
    // cash row may already be there and `guide_cash` has no unique constraint to catch a second.
    if (String(ei.code ?? "")) return refused("WRITE_REFUSED", CASH_WRITE_REFUSED);
    throw new Error("GUIDE_CASH_LOST_ANSWER");
  }
  revalidatePath(`/reservations/${reservationId}`);
  return saved(undefined);
}

export async function updateGuideCash(id: string, reservationId: string, patch: Record<string, unknown>): Promise<void> {
  const { supabase } = await actionContext();
  const c: Record<string, unknown> = {};
  if ("guide_name" in patch) c.guide_name = cap(patch.guide_name, 120) || "Guide";
  if ("kind" in patch) c.kind = oneOf(patch.kind, KINDS, "advance");
  if ("amount" in patch) c.amount = nonNeg(patch.amount);
  if ("currency" in patch) c.currency = cap(patch.currency, 8) || "USD";
  if ("spent_on" in patch) c.spent_on = patch.spent_on || null;
  if ("note" in patch) c.note = cap(patch.note, 1000) || null;
  const { data, error } = await supabase.from("guide_cash").update(c).eq("id", id).select("id");
  if (error) throw new Error(CASH_UPDATE_FAILED);   // sanitation only — tone unchanged (see header)
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}

// B2.3.4.2 (D5): guide cash is OPERATIONAL — add/update stay open to all roles in
// their office at all phases (0037 archived-lock remains the outer guard); only
// DELETE is restricted to Admin/Master/Finance. Authorization only, no calculation.
export async function deleteGuideCash(id: string, reservationId: string): Promise<void> {
  const { supabase, role } = await actionContext();
  assertMoneyPrivileged(role, "delete guide cash entries");
  const { data, error } = await supabase.from("guide_cash").delete().eq("id", id).select("id");
  if (error) throw new Error(CASH_DELETE_FAILED);   // sanitation only — tone unchanged (see header)
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}
