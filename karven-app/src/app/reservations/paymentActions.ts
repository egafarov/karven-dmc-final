"use server";

// ── A-008 SLICE 1 — a supplier payment is MONEY, and a lost answer was being shown red ────────
//
// `addSupplierPayment` inserts into `payment`, which has NO unique constraint and no idempotent
// probe, and its caller sat on the plain red wrapper. So a dropped socket produced "it failed"
// beside a form that still held every typed value — and the second press put a SECOND payment on
// the reservation. That is the same shape costActions and the invoice actions were fixed for.
//
// Two changes, both inside this module's existing throw sites:
//   1. THE DECIDED / LOST SPLIT (CC-26). postgrest-js returns a dropped socket, an aborted request
//      and a non-JSON 5xx in the SAME `error` field a constraint violation arrives in. The
//      discriminator is the CODE: present ⇒ the database ruled and rolled back ⇒ safe to say
//      nothing was written; absent ⇒ the answer was lost ⇒ the row may already exist, so never
//      "nothing was written" and never "try again". Decided refusals are MARKED with `refuse` so
//      the money wrapper paints them red; a lost answer is left unmarked and lands amber.
//   2. NO RAW DRIVER TEXT. Every throw here echoed `error.message` verbatim, so a statement
//      timeout, "sorry, too many clients already", a closed connection or a full disk reached the
//      operator word for word. `safeDatabaseMessage` is deliberately NOT used: it is a heuristic
//      that masks a fixed list and passes everything else through, and on realistic operational
//      failures most of them pass. These sentences are authored outright instead.
// A-008 TRANSPORT FIX 1 — the decided refusals below are RETURNED, not thrown.
//   In a production build Next replaces a THROWN server-action message with a fixed generic
//   sentence plus a digest, so the `KARVEN_REFUSED:` marker never reached `classifySaveError`
//   and every decided refusal here was painted AMBER — telling the operator a payment "may
//   already be recorded" when the insert had been refused, or never even attempted. A returned
//   value is ordinary serialized data and is not rewritten, so the authored sentence arrives
//   intact and the caller sets the tone. See lib/ui/saveResult.ts for the full reasoning.
//   The LOST ANSWER below still throws, unmarked, on purpose: amber is already correct for it.
import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { assertMoneyPrivileged, assertPaymentInsertAllowed } from "@/lib/reservation/moneyGuards";
import { operationalToday } from "@/lib/time/operationalDay";
import { type SaveResult, refused, saved } from "@/lib/ui/saveResult";

/** A read that runs BEFORE the insert. Nothing was attempted, so this may say so and may invite a
 *  retry. Marked: the operator should see it red, not as "your payment might be saved". */
const PAYMENT_READ_FAILED =
  "KARVEN could not open this reservation. No payment was recorded. Reload the page and try again.";

/** The database DECIDED against the insert — a real SQLSTATE came back, so it rolled back and
 *  "no payment was recorded" is a fact rather than a hope. */
const PAYMENT_WRITE_REFUSED =
  "This payment could not be recorded. No payment was recorded. " +
  "Reload the reservation and check the supplier payments before entering it again.";

/** The void UPDATE was refused. Its own sentence — "no payment was recorded" would be nonsense
 *  under a Void button. */
const PAYMENT_VOID_REFUSED =
  "This payment could not be voided. Nothing was changed. " +
  "Reload the reservation and check the payment before trying again.";

export interface SupplierPaymentInput {
  supplierId?: string | null;
  amount: number;
  currency?: string;
  paidOn?: string;
  method?: string;
  reference?: string;
  note?: string;
}

export async function addSupplierPayment(reservationId: string, input: SupplierPaymentInput): Promise<SaveResult> {
  const { supabase, userId, role } = await actionContext();
  // Decided before anything was read or written. RETURNED so the sentence survives production.
  if (!(Number(input.amount) > 0)) return refused("INVALID_INPUT", "Payment amount must be greater than 0.");
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id, status, start_date").eq("id", reservationId).single();
  // Pre-write: a refusal and a lost answer are the same outcome here, because the INSERT has not
  // been attempted. Safe to mark red and to invite a retry.
  if (error) return refused("READ_FAILED", PAYMENT_READ_FAILED);
  // B2.3.4.2 (D1) — authorization only, runs BEFORE the write; amounts untouched.
  // PACK-D: the phase gate asks a business-DAY question; it now asks it about Baku, matching the
  // client-payment path moved in PACK-A. The guard, its arguments and their order are unchanged.
  //
  // ── A-008 SLICE 1 ADDENDUM (Revisor MAJOR) ──────────────────────────────────────────────────
  // This guard runs BEFORE the insert and refuses deterministically: "The tour has started — only
  // Admin/Master/Finance can record payments now." Moving this action onto `wrapMoney` in the
  // parent commit made that sentence AMBER, because wrapMoney treats anything unmarked as a lost
  // answer — so a plain authorization refusal told the operator their payment "may already be
  // recorded on this reservation". That is false: no INSERT was attempted, and it sends someone to
  // hunt a payments table for a row that cannot be there.
  //
  // Marked HERE and not in moneyGuards.ts, deliberately. That module is shared with screens whose
  // wrapper prints `e.message` verbatim and decodes no marker, so marking it at the definition
  // would show them a literal "KARVEN_REFUSED:" prefix. Wrapping at the call site keeps the blast
  // radius to the one save path that needs it — the same reasoning serviceLineActions gives for
  // marking `actionContext` locally rather than at its definition.
  //
  // The RULE is untouched: same guard, same arguments, same order, same sentence. Only its tone.
  try {
    assertPaymentInsertAllowed(role, r.status as string, r.start_date as string | null, operationalToday());
  } catch (e) {
    return refused("NOT_PERMITTED", e instanceof Error ? e.message : String(e));
  }
  const { error: ei } = await supabase.from("payment").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    kind: "supplier", supplier_id: input.supplierId || null,
    amount: Number(input.amount), currency: input.currency || "USD",
    // PACK-D: `paid_on` is the payment's business date. The operator's own value always wins;
    // this only decides what an unsupplied date means, and it now means the Baku day - so a
    // supplier payment entered at 01:00 Baku is no longer filed under yesterday. Same column,
    // same shape, same amount: nothing about the money moved.
    paid_on: input.paidOn || operationalToday(),
    method: input.method || null, reference: input.reference || null, note: input.note || null, created_by: userId,
  });
  if (ei) {
    // THE decision point, and the reason this slice exists. A SQLSTATE means the database ruled and
    // rolled back — marked, so the operator sees a red "no payment was recorded" and may safely
    // correct and retry. No SQLSTATE means the answer was lost and the payment MAY be on the
    // record: thrown UNMARKED, so the money wrapper shows amber "go and check" instead of a red
    // failure that would invite a second payment onto a table with no unique constraint.
    if (String(ei.code ?? "")) return refused("WRITE_REFUSED", PAYMENT_WRITE_REFUSED);
    throw new Error("SUPPLIER_PAYMENT_LOST_ANSWER");
  }
  revalidatePath(`/reservations/${reservationId}`);
  return saved(undefined);
}

export async function voidReservationPayment(paymentId: string, reservationId: string): Promise<void> {
  const { supabase, role } = await actionContext();
  assertMoneyPrivileged(role, "void payments"); // B2.3.4.2 (D4) — before the write; void stays an UPDATE
  const { data, error } = await supabase.from("payment").update({ voided: true }).eq("id", paymentId).select("id");
  // SANITATION ONLY — the TONE of this path is deliberately left alone. Its caller is `confirmWrap`
  // (the plain wrapper), which prints a message verbatim and decodes no marker, so `refuse` would
  // be shown to the operator as literal text; and voiding is idempotent — a second void of an
  // already-voided payment changes nothing — so it is not a duplicate-money path and is out of this
  // slice's scope. What is fixed is the raw driver text this used to echo.
  if (error) throw new Error(PAYMENT_VOID_REFUSED);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/reservations/${reservationId}`);
}
