"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { assertMoneyPrivileged, assertPaymentInsertAllowed } from "@/lib/reservation/moneyGuards";
import { type InvoiceLine, type DirectSellLine, buildDefaultInvoiceLines, buildDirectInvoiceLines, invoiceCurrencyFromSnapshot, invoiceTotal } from "@/lib/invoice/lines";
import { isDirectReservation } from "@/lib/reservation/direct";
import { invoicePartnerCodeRefusal, assertSendableInvoiceNumber, bakuTodayISO } from "@/lib/invoice/partnerNumber";
import { sumPayments } from "@/lib/payment/balance";
import { operationalToday } from "@/lib/time/operationalDay";
import { saleCcy, cap } from "@/lib/validate";
import { safeDatabaseMessage, DB_REFUSAL_TEXT } from "@/lib/ui/saveOutcome";


/* ─────────────────────────────────────────────────────────────────────────────
 * ERROR SANITATION — every failure on this screen used to print whatever came
 * back from PostgREST. "new row violates row-level security policy for table
 * \"payment\"" is not something an operator can act on; it names an internal
 * object and it appears on the one screen where money is entered.
 *
 * This module follows the rule CC-26 established in costActions.ts, because the
 * distinction it draws is the one that matters here too: supabase-js does NOT
 * throw on transport failure — postgrest-js returns a dropped socket, an aborted
 * request and a non-JSON 5xx from the gateway in the SAME `error` field a
 * constraint violation arrives in. So "we got an error object" says nothing at
 * all about whether the write landed, and writes are never auto-retried.
 *
 * The discriminator is the CODE. A real Postgres/PostgREST decision always
 * carries one (23505, 42501, P0001, PGRST116…); the transport paths carry none.
 *   code present → a decision  → nothing was written, say so, retry is safe.
 *   code absent  → a lost answer → it MAY already be recorded; say that instead,
 *                  and name the list to check, because on this screen pressing
 *                  the button twice records the money twice.
 *
 * NO REFUSAL MARKER HERE. costActions.ts wraps its decisions in the marker from
 * lib/ui/saveOutcome because ReservationDetailClient.wrapMoney decodes it. The
 * invoice screen has no decoder: InvoiceClient and ReservationsClient both do
 * `setMsg(e instanceof Error ? e.message : String(e))`, so a marked sentence
 * would be printed to the operator with the marker still on it. Until this screen
 * grows the amber/red vocabulary, the distinction is carried by the WORDS —
 * which is the only channel it actually has. Sanitising the TEXT is what this
 * slice owns; the TONE is a later, UI-side slice.
 *
 * WHICH CODES MAY SPEAK. Deny-by-default: only the codes under which KARVEN
 * raises its OWN operator sentences pass through the sanitiser, and they were
 * READ OUT OF THE MIGRATIONS this module can actually reach, not assumed:
 *   P0001  bare `raise exception`, in FOUR reachable places:
 *            0038 cancel_invoice — "A cancellation reason is required." and
 *                 "Invoice not found, not permitted, or not cancellable (must
 *                 be draft or sent)." (reached by cancelInvoice's RPC);
 *            0060 block_generic_invoice_send — "GENERIC_NUMBER_NOT_SENDABLE: …"
 *                 (reached by setInvoiceStatus's UPDATE);
 *            0060 next_partner_invoice_number — "PARTNER_NOT_FOUND: partner
 *                 does not exist in this tenant" and "INVALID_PARTNER_CODE:
 *                 partner code must be 2-5 characters A-Z/0-9 …". These two are
 *                 easy to miss because nothing in THIS file calls that function:
 *                 they arrive on the invoice INSERT, raised inside the BEFORE
 *                 INSERT trigger set_invoice_number_v2 that fills the number.
 *                 They are the DB half of the partner-code guard asserted above,
 *                 and they cover the race the app check cannot — a partner whose
 *                 code is emptied between that read and this write.
 *                 PARTNER_NOT_FOUND is also the exact sentence saveOutcome cites
 *                 as its reason for keeping bare "does not exist" out of the sign
 *                 list; the tests assert it survives rather than trusting that.
 *   23514  `raise … using errcode = 'check_violation'` — 0037's
 *          block_archived_edit, whose trigger is installed ON public.invoice
 *          and therefore fires on updateInvoice, setInvoiceStatus and the
 *          cancel RPC's UPDATE.
 * Losing any of those would be a real regression: 0038's sentence is the only
 * place that tells an operator WHY a cancel bounced, 0060's two name the partner
 * record to fix, and 0037's names the action that works. Everything else becomes
 * the neutral sentence.
 * Allowing 23514 opens no door the sign list does not already close — a genuine
 * CHECK violation carries 'violates check constraint', which safeDatabaseMessage
 * redacts. Only our authored sentences survive the round trip.
 * ────────────────────────────────────────────────────────────────────────── */
type DbErr = { message?: string | null; code?: string | null } | null | undefined;

const AUTHORED_DB_CODES: ReadonlySet<string> = new Set(["P0001", "23514"]);

const authoredOrNeutral = (err: DbErr): string =>
  AUTHORED_DB_CODES.has(String(err?.code ?? "")) ? safeDatabaseMessage(err?.message) : DB_REFUSAL_TEXT;

/** A read that runs BEFORE any write on the same path. Its failure means the write was never
 *  attempted, so "Nothing was written." is unconditionally true and this is ALWAYS the confident
 *  branch — code or no code. Routing these through writeFailure would tell an operator a payment
 *  "may already be recorded" when the INSERT had never been issued at all. */
const preCheckFailure = (err: DbErr): Error => new Error(authoredOrNeutral(err));

/** A WRITE. See the code/no-code rule above. `lostAnswer` is per-action on purpose: the whole
 *  value of the uncertain branch is telling the operator WHERE to look, and "check the Payments
 *  list" and "check the invoice status" are not the same instruction. */
const writeFailure = (err: DbErr, lostAnswer: string): Error =>
  String(err?.code ?? "") ? new Error(authoredOrNeutral(err)) : new Error(lostAnswer);

/** Re-pressing this one is safe and the sentence says so, because it is TRUE here and nowhere
 *  else in this file: createInvoiceForReservation opens with an idempotent probe that returns the
 *  existing live invoice, so a retry after a lost answer opens the invoice instead of minting a
 *  second one. Withholding that would send an operator to Finance over a page reload.
 *
 *  The claim rests on the probe, so the probe now has to be sound: it raises its own error as a
 *  pre-write failure rather than falling through. A probe that could fail silently would make this
 *  sentence a promise the code does not keep — and the failure it invites is a duplicate invoice.
 *  invoiceActionsSanitized.test.ts pins the probe, its error branch AND their position above the
 *  INSERT, so this sentence cannot outlive the mechanism that earns it. */
const LOST_ISSUE_INVOICE =
  "KARVEN did not get an answer from the database and cannot confirm whether the invoice was issued. " +
  "Reload the reservation and open the invoice again — if one was created you will see it, and the " +
  "button opens the existing invoice rather than creating a second one.";

const LOST_CANCEL_INVOICE =
  "KARVEN did not get an answer from the database and cannot confirm whether this invoice was cancelled. " +
  "Reload the invoice and check its status before cancelling again.";

const LOST_EDIT_INVOICE =
  "KARVEN did not get an answer from the database and cannot confirm whether these changes were saved. " +
  "Reload the invoice and check the lines before saving again.";

/** The one sentence in this file that must warn, not reassure. A payment has no idempotent probe
 *  and no uniqueness constraint, so a second Record Payment on a lost answer puts the same money
 *  on the invoice twice — the exact duplicate W3-002 documented on the service-line panel. */
const LOST_ADD_PAYMENT =
  "KARVEN did not get an answer from the database and cannot confirm whether this payment was recorded. " +
  "Reload the invoice and check the Payments list before entering it again, because entering it twice " +
  "records the money twice.";

const LOST_VOID_PAYMENT =
  "KARVEN did not get an answer from the database and cannot confirm whether this payment was voided. " +
  "Reload the invoice and check the Payments list before voiding it again.";

const LOST_INVOICE_STATUS =
  "KARVEN did not get an answer from the database and cannot confirm whether the invoice status changed. " +
  "Reload the invoice and check its status before trying again.";

/** A DIFFERENT KIND OF SENTENCE from the six above, and the difference is the whole point.
 *
 *  The LOST_ sentences describe a write we are unsure about. This one describes a write that
 *  definitely LANDED, followed by a follow-up that did not. Server actions are not transactional:
 *  the payment INSERT commits on its own, and syncInvoicePaidStatus is a separate round trip after
 *  it. When that round trip fails, the money is on the record and only the invoice's derived status
 *  is stale — a fully paid invoice can sit there still reading 'sent'.
 *
 *  So it must NOT be thrown. Throwing after a committed money write is the one move that turns a
 *  cosmetic staleness into a real accounting error: the operator reads a failure, presses Record
 *  payment again, and the same money is on the invoice twice. It is RETURNED instead, so the
 *  success path keeps every one of its effects — the form clears, the list refreshes — and the
 *  warning rides alongside them.
 *
 *  Same wording for a payment and for a void: both are "the payment change", and both leave the
 *  operator needing to look at the same two numbers before touching anything. */
const PAID_STATUS_UNCONFIRMED =
  "The payment change was recorded, but KARVEN could not confirm the invoice status. " +
  "Reload the invoice and check the balance/status before doing anything again.";

/** Create (or re-issue) the invoice for a reservation. Returns the existing LIVE invoice if one
 *  exists; if the only invoices are cancelled (or none exist), issues a NEW one (Option A re-issue).
 *  The invoice number is assigned by the DB trigger (0060): partner-linked reservations get a
 *  partner number (WGN-2706-03 style, P2.1C); partner-less internal drafts keep the 0038 INV-
 *  fallback (which can never be sent). Office & tenant inherited from the reservation, not the actor. */
export async function createInvoiceForReservation(reservationId: string): Promise<string> {
  const { supabase, userId, role } = await actionContext();
  const { data: r, error: er } = await supabase
    .from("reservation").select("id, tenant_id, office_id, partner_id, partner_name, title, snapshot, quotation_id, status").eq("id", reservationId).single();
  if (er) throw preCheckFailure(er);

  // a live (non-cancelled) invoice already exists → return it (idempotent)
  const { data: live, error: elive } = await supabase.from("invoice").select("id").eq("reservation_id", reservationId).neq("status", "cancelled").maybeSingle();
  // This probe used to drop its error on the floor, and that made the whole idempotency claim
  // conditional: a failed probe left `live` undefined, execution fell through, and the INSERT below
  // minted a SECOND invoice for a reservation that already had one. maybeSingle() fails exactly when
  // more than one row comes back — i.e. in the very state where continuing is most damaging.
  // It is a read, and it precedes every write in this function, so nothing has been created when it
  // stops. That is what keeps LOST_ISSUE_INVOICE honest: a retry after a lost answer either OPENS the
  // existing invoice or refuses — it can no longer quietly create a duplicate.
  if (elive) throw preCheckFailure(elive);
  if (live) return live.id as string;

  // B2.3.4.2 (D2) — the CREATE path is Admin/Master/Finance only (the idempotent
  // return above stays open so anyone may still OPEN an existing invoice).
  assertMoneyPrivileged(role, "issue invoices");

  // P2.1C: a linked partner must carry a valid short code before an invoice can be issued — its
  // code becomes the invoice prefix (WGN-2706-03). Partner-less reservations still get an
  // internal INV- draft (0038 fallback) which is blocked from ever being sent.
  //
  // PCL-01 removed the pre-check that used to live here (`from("partner").select("code")`). It
  // was a convenience, never the authority: 0060's BEFORE INSERT trigger reads the partner as
  // SECURITY DEFINER and raises INVALID_PARTNER_CODE / PARTNER_NOT_FOUND itself. Keeping the
  // read would have broken Finance outright — after 0079 Finance cannot SELECT a partner, so a
  // read whose only job was to be helpful would have refused every partner invoice. Dropping it
  // also closes the race the comment block at the top of this file already described: the app
  // read and this INSERT are two statements, and a code emptied between them slipped through.
  // The authored sentences now come from invoicePartnerCodeRefusal at the insert below.

  // Direct reservations (PR-3): the draft comes from the ACTIVE service SELL lines — the query
  // selects the sale side ONLY (no cost/net/supplier columns), so internal AP values can never
  // reach an invoice. Quote-based reservations keep the snapshot builder byte-identically and
  // issue ZERO extra queries.
  const direct = isDirectReservation(r);
  // DRAFT lifecycle (0074): a direct draft is not a working booking yet — finalize first.
  // Quote-based reservations are never 'draft', so the quote invoice path is unaffected.
  if (direct && r.status === "draft") throw new Error("Finalize the reservation before issuing an invoice.");
  const { data: sellLines, error: esl } = direct
    ? await supabase.from("reservation_service_line")
        .select("name, service_date, status, sell_basis, sell_qty, sell_unit_price")
        .eq("reservation_id", reservationId).eq("status", "active")
        .order("service_date", { nullsFirst: false }).order("created_at")
    : { data: null, error: null };
  // a swallowed error here would mint a silent 0.00 invoice — fail LOUDLY instead. Loudly, but
  // not in Postgres: this read precedes the INSERT, so nothing was written and the operator gets
  // the confident sentence rather than a column name.
  if (esl) throw preCheckFailure(esl);
  const lines = direct
    ? buildDirectInvoiceLines((sellLines ?? []) as DirectSellLine[], r.title ?? "Reserved services")
    : buildDefaultInvoiceLines(r.snapshot, r.title ?? "Tour package");
  const currency = invoiceCurrencyFromSnapshot(r.snapshot); // sale currency frozen in the snapshot (USD/EUR; direct snapshots carry it too)
  const { data, error } = await supabase.from("invoice").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: r.id,
    partner_name: r.partner_name, lines, currency, created_by: userId,
    issue_date: bakuTodayISO(), // DDMM source for the partner number (Asia/Baku business date)
    // number assigned by the DB trigger: partner → CODE-DDMM-SEQ (0060), else INV- (0038 fallback)
  }).select("id").single();
  if (error) {
    // PCL-01 — the 0060 trigger's own partner-prefix refusals, restated in KARVEN's words before
    // the generic sanitiser sees them. Both arrive as P0001, which the sanitiser would let
    // through verbatim: "INVALID_PARTNER_CODE: partner code must be 2-5 characters A-Z/0-9 to be
    // used as the invoice prefix" is true but reads like a database, and does not say WHERE to
    // fix it. Anything that is not one of those two tags falls through untouched.
    const authored = invoicePartnerCodeRefusal(error);
    if (authored) throw new Error(authored);
    throw writeFailure(error, LOST_ISSUE_INVOICE);
  }
  revalidatePath("/reservations");
  revalidatePath(`/reservations/${reservationId}`);
  return data.id as string;
}

/** Cancel a sent/draft invoice with a REQUIRED reason (Option A). The cancelled invoice is kept in
 *  history; a corrected one can then be re-issued via createInvoiceForReservation. The reason is
 *  recorded in audit_log.reason (the RPC sets the audit GUC inside the cancelling transaction). */
export async function cancelInvoice(invoiceId: string, reservationId: string, reason: string): Promise<void> {
  const { supabase, role } = await actionContext();
  assertMoneyPrivileged(role, "cancel invoices"); // B2.3.4.2 (D3) — reason/RPC behavior unchanged
  if (!reason || !reason.trim()) throw new Error("A cancellation reason is required.");
  const { error } = await supabase.rpc("cancel_invoice", { p_invoice_id: invoiceId, p_reason: reason.trim().slice(0, 500) });
  // 0038 raises BOTH of this RPC's refusals with a bare `raise exception` (P0001), so its own
  // sentences — including "not cancellable (must be draft or sent)" — survive; 0037's archived
  // lock arrives as 23514 and survives too. Only unrecognised database text is replaced.
  if (error) throw writeFailure(error, LOST_CANCEL_INVOICE);
  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath(`/reservations/${reservationId}`);
}

export interface UpdateInvoiceInput {
  lines?: InvoiceLine[];
  notes?: string | null;
  dueDate?: string | null;
  partnerName?: string | null;
  currency?: string;
}
export async function updateInvoice(id: string, input: UpdateInvoiceInput): Promise<void> {
  const { supabase, role } = await actionContext();
  assertMoneyPrivileged(role, "edit invoices"); // B2.3.4.2 (D2) — draft-only rule below unchanged
  // Locks on send: an invoice may only be edited while it is a draft (server-side enforcement,
  // not just the hidden UI button).
  const { data: cur, error: ce } = await supabase.from("invoice").select("status").eq("id", id).single();
  if (ce) throw preCheckFailure(ce);
  if (cur.status !== "draft") throw new Error("This invoice is locked — only draft invoices can be edited.");
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.lines !== undefined) {
    patch.lines = input.lines
      .filter((l) => l && (l.description?.trim() || l.qty || l.unitPrice))
      .map((l) => ({ description: String(l.description ?? "").slice(0, 300), qty: Number(l.qty) || 0, unitPrice: Number(l.unitPrice) || 0 }));
  }
  if (input.notes !== undefined) patch.notes = cap(input.notes, 4000);
  if (input.dueDate !== undefined) patch.due_date = input.dueDate;
  if (input.partnerName !== undefined) patch.partner_name = cap(input.partnerName, 200);
  if (input.currency !== undefined) patch.currency = saleCcy(input.currency);
  const { data, error } = await supabase.from("invoice").update(patch).eq("id", id).select("id");
  if (error) throw writeFailure(error, LOST_EDIT_INVOICE);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/invoices/${id}`);
}

/** Re-derive invoice status from payments: fully paid -> 'paid'; if it drops below total
 *  again (a void) revert 'paid' -> 'sent'. Never touches cancelled invoices.
 *
 *  Every one of these four round trips used to discard its error. Both callers reach this AFTER
 *  their own money write has committed, so a failure here is never "your payment was rejected" —
 *  it is "your payment is recorded and the invoice status did not catch up". Silence made that
 *  invisible: a fully paid invoice kept reading 'sent', the balance kept showing an amount due,
 *  and nothing on the screen said why.
 *
 *  It RETURNS the warning rather than throwing it. Throwing would abort the caller after the
 *  money had already landed — see PAID_STATUS_UNCONFIRMED for why that is the dangerous shape.
 *  null means "nothing to report": either the status is now right, or there was deliberately
 *  nothing to do. Those two are not distinguished on purpose, because neither needs the operator.
 *
 *  The DECISION RULE is untouched — same thresholds, same two transitions, same instants. This
 *  slice only changed what happens when the database says no. */
async function syncInvoicePaidStatus(
  supabase: Awaited<ReturnType<typeof actionContext>>["supabase"], invoiceId: string,
): Promise<string | null> {
  const { data: inv, error: einv } = await supabase.from("invoice").select("lines, status").eq("id", invoiceId).single();
  // A read that fails and a row that is missing are the same thing here: the status cannot be
  // judged, so it cannot be trusted. The old code returned on `!inv` and could not tell them apart.
  if (einv || !inv) return PAID_STATUS_UNCONFIRMED;
  if (inv.status === "cancelled") return null;   // deliberately out of scope, not a failure
  // `lines` is JSONB, so the TYPE is a promise the database does not keep: a legacy or
  // hand-edited row can hold an object or a string. invoiceTotal's own `?? []` covers null and
  // undefined and then calls .reduce, so anything else threw a TypeError — RIGHT HERE, below a
  // committed payment. That is the one shape this slice exists to prevent, and a comment claiming
  // "nothing below may throw" does not enforce itself.
  // Treated as EMPTY rather than as a failure: a malformed row is not evidence that the status
  // sync went wrong, and warning on it would fire on every payment against that invoice forever.
  // Empty lines mean total 0, so neither transition condition holds and this returns null — the
  // status is simply left alone, which is the correct answer when the total is unknowable here.
  // InvoiceClient already guards the same column the same way; this makes the server agree.
  const lines = Array.isArray(inv.lines) ? (inv.lines as InvoiceLine[]) : [];
  const total = invoiceTotal(lines);
  const { data: pays, error: epay } = await supabase.from("payment").select("amount, voided").eq("invoice_id", invoiceId);
  if (epay) return PAID_STATUS_UNCONFIRMED;
  const paid = sumPayments((pays ?? []) as { amount: number; voided: boolean }[]);
  if (paid >= total && total > 0 && inv.status !== "paid") {
    const { error } = await supabase.from("invoice").update({ status: "paid", updated_at: new Date().toISOString() }).eq("id", invoiceId);
    if (error) return PAID_STATUS_UNCONFIRMED;
  } else if (paid < total && inv.status === "paid") {
    const { error } = await supabase.from("invoice").update({ status: "sent", updated_at: new Date().toISOString() }).eq("id", invoiceId);
    if (error) return PAID_STATUS_UNCONFIRMED;
  }
  return null;
}

export interface AddPaymentInput { amount: number; paidOn?: string; method?: string; reference?: string; note?: string }
/** Returns null when everything landed, or an operator-safe warning when the PAYMENT landed and
 *  the invoice status could not be confirmed. It never returns a warning for a failed payment —
 *  those still throw, above. Widening `void` to `string | null` is additive: a caller that
 *  ignores the result behaves exactly as before. */
export async function addPayment(invoiceId: string, input: AddPaymentInput): Promise<string | null> {
  const { supabase, userId, role } = await actionContext();
  if (!(Number(input.amount) > 0)) throw new Error("Payment amount must be greater than 0.");
  const { data: inv, error: ei } = await supabase
    .from("invoice").select("tenant_id, office_id, reservation_id, currency").eq("id", invoiceId).single();
  if (ei) throw preCheckFailure(ei);
  // B2.3.4.2 (D1) — payment INSERT is phase-gated like cost/commission; before the write.
  const { data: res, error: rr } = await supabase.from("reservation").select("status, start_date").eq("id", inv.reservation_id).single();
  if (rr) throw preCheckFailure(rr);
  // PACK-A: the phase gate asks "has the tour started?", which is a business-DAY question. It
  // was asking UTC while every other screen asked Baku, so for four hours each night the same
  // reservation could be payable here and locked there. The RULE is untouched; only which day
  // it is asked about.
  assertPaymentInsertAllowed(role, res.status as string, res.start_date as string | null, operationalToday());
  const { error } = await supabase.from("payment").insert({
    tenant_id: inv.tenant_id, office_id: inv.office_id, reservation_id: inv.reservation_id, invoice_id: invoiceId,
    kind: "client", amount: Number(input.amount), currency: inv.currency,
    // PACK-A: the server-side fallback for the payment business date. An operator value always
    // wins; this only decides what an unsupplied date means, and it now means the Baku day.
    paid_on: input.paidOn || operationalToday(),
    method: input.method || null, reference: input.reference || null, note: input.note || null, created_by: userId,
  });
  if (error) throw writeFailure(error, LOST_ADD_PAYMENT);
  // PAST THIS LINE THE MONEY IS ON THE RECORD. Nothing below may throw.
  const warning = await syncInvoicePaidStatus(supabase, invoiceId);
  revalidatePath(`/invoices/${invoiceId}`);
  return warning;
}

/** Same contract as addPayment: null, or the warning that the VOID landed and the status did not
 *  catch up. The two refusals above it still throw — nothing has been written at that point. */
export async function voidPayment(paymentId: string, invoiceId: string): Promise<string | null> {
  const { supabase, role } = await actionContext();
  assertMoneyPrivileged(role, "void payments"); // B2.3.4.2 (D4)
  const { data, error } = await supabase.from("payment").update({ voided: true }).eq("id", paymentId).select("id");
  if (error) throw writeFailure(error, LOST_VOID_PAYMENT);
  if (!data?.length) throw new Error("Not found or not permitted.");
  // PAST THIS LINE THE VOID IS ON THE RECORD. Nothing below may throw.
  const warning = await syncInvoicePaidStatus(supabase, invoiceId);
  revalidatePath(`/invoices/${invoiceId}`);
  return warning;
}

// Cancellation is intentionally NOT here — it must go through cancelInvoice() so a reason is
// captured into audit_log. setInvoiceStatus only moves draft→sent and sent→paid.
const NEXT: Record<string, string[]> = { draft: ["sent"], sent: ["paid"], paid: [], cancelled: [] };
export async function setInvoiceStatus(id: string, to: string): Promise<void> {
  const { supabase, role } = await actionContext();
  assertMoneyPrivileged(role, "change invoice status"); // B2.3.4.2 (D2) — state machine unchanged
  const { data: cur, error: e1 } = await supabase.from("invoice").select("status, number").eq("id", id).single();
  if (e1) throw preCheckFailure(e1);
  const from = cur.status as string;
  if (from === to) return;
  if (!NEXT[from]?.includes(to)) throw new Error(`Invalid invoice transition ${from} → ${to}`);
  // P2.1C send guard: generic internal INV- numbers can never go live (DB trigger 0060 mirrors this).
  if (to === "sent") assertSendableInvoiceNumber(String(cur.number ?? ""));
  const { data, error } = await supabase.from("invoice").update({ status: to, updated_at: new Date().toISOString() }).eq("id", id).select("id");
  // 0060's block_generic_invoice_send raises GENERIC_NUMBER_NOT_SENDABLE with a bare `raise
  // exception` (P0001) — the DB half of the send guard asserted above — so it still reaches the
  // operator instead of becoming "could not save this".
  if (error) throw writeFailure(error, LOST_INVOICE_STATUS);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/invoices/${id}`);
}
