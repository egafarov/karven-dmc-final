"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { assertMoneyPrivileged, assertPaymentInsertAllowed } from "@/lib/reservation/moneyGuards";
import { type InvoiceLine, type DirectSellLine, buildDefaultInvoiceLines, buildDirectInvoiceLines, invoiceCurrencyFromSnapshot, invoiceTotal } from "@/lib/invoice/lines";
import { isDirectReservation } from "@/lib/reservation/direct";
import { isValidPartnerCode, assertSendableInvoiceNumber, bakuTodayISO } from "@/lib/invoice/partnerNumber";
import { sumPayments } from "@/lib/payment/balance";
import { operationalToday } from "@/lib/time/operationalDay";
import { saleCcy, cap } from "@/lib/validate";

/** Create (or re-issue) the invoice for a reservation. Returns the existing LIVE invoice if one
 *  exists; if the only invoices are cancelled (or none exist), issues a NEW one (Option A re-issue).
 *  The invoice number is assigned by the DB trigger (0060): partner-linked reservations get a
 *  partner number (WGN-2706-03 style, P2.1C); partner-less internal drafts keep the 0038 INV-
 *  fallback (which can never be sent). Office & tenant inherited from the reservation, not the actor. */
export async function createInvoiceForReservation(reservationId: string): Promise<string> {
  const { supabase, userId, role } = await actionContext();
  const { data: r, error: er } = await supabase
    .from("reservation").select("id, tenant_id, office_id, partner_id, partner_name, title, snapshot, quotation_id, status").eq("id", reservationId).single();
  if (er) throw new Error(er.message);

  // a live (non-cancelled) invoice already exists → return it (idempotent)
  const { data: live } = await supabase.from("invoice").select("id").eq("reservation_id", reservationId).neq("status", "cancelled").maybeSingle();
  if (live) return live.id as string;

  // B2.3.4.2 (D2) — the CREATE path is Admin/Master/Finance only (the idempotent
  // return above stays open so anyone may still OPEN an existing invoice).
  assertMoneyPrivileged(role, "issue invoices");

  // P2.1C: a linked partner must carry a valid short code BEFORE an invoice can be issued —
  // its code becomes the invoice prefix (WGN-2706-03). Partner-less reservations still get an
  // internal INV- draft (0038 fallback) which is blocked from ever being sent.
  if (r.partner_id) {
    const { data: p, error: ep } = await supabase.from("partner").select("code").eq("id", r.partner_id).single();
    if (ep) throw new Error(ep.message);
    if (!isValidPartnerCode(String(p.code ?? "")))
      throw new Error(
        "Cannot issue the invoice: the linked partner's code is not valid as an invoice prefix. " +
        "Set a 2-5 character code (A-Z/0-9, e.g. WGN) on the partner card first.",
      );
  }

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
  // a swallowed error here would mint a silent 0.00 invoice — fail LOUDLY instead
  if (esl) throw new Error(esl.message);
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
  if (error) throw new Error(error.message);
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
  if (error) throw new Error(error.message);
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
  if (ce) throw new Error(ce.message);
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
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/invoices/${id}`);
}

/** Re-derive invoice status from payments: fully paid -> 'paid'; if it drops below total
 *  again (a void) revert 'paid' -> 'sent'. Never touches cancelled invoices. */
async function syncInvoicePaidStatus(supabase: Awaited<ReturnType<typeof actionContext>>["supabase"], invoiceId: string) {
  const { data: inv } = await supabase.from("invoice").select("lines, status").eq("id", invoiceId).single();
  if (!inv || inv.status === "cancelled") return;
  const total = invoiceTotal((inv.lines as InvoiceLine[]) ?? []);
  const { data: pays } = await supabase.from("payment").select("amount, voided").eq("invoice_id", invoiceId);
  const paid = sumPayments((pays ?? []) as { amount: number; voided: boolean }[]);
  if (paid >= total && total > 0 && inv.status !== "paid")
    await supabase.from("invoice").update({ status: "paid", updated_at: new Date().toISOString() }).eq("id", invoiceId);
  else if (paid < total && inv.status === "paid")
    await supabase.from("invoice").update({ status: "sent", updated_at: new Date().toISOString() }).eq("id", invoiceId);
}

export interface AddPaymentInput { amount: number; paidOn?: string; method?: string; reference?: string; note?: string }
export async function addPayment(invoiceId: string, input: AddPaymentInput): Promise<void> {
  const { supabase, userId, role } = await actionContext();
  if (!(Number(input.amount) > 0)) throw new Error("Payment amount must be greater than 0.");
  const { data: inv, error: ei } = await supabase
    .from("invoice").select("tenant_id, office_id, reservation_id, currency").eq("id", invoiceId).single();
  if (ei) throw new Error(ei.message);
  // B2.3.4.2 (D1) — payment INSERT is phase-gated like cost/commission; before the write.
  const { data: res, error: rr } = await supabase.from("reservation").select("status, start_date").eq("id", inv.reservation_id).single();
  if (rr) throw new Error(rr.message);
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
  if (error) throw new Error(error.message);
  await syncInvoicePaidStatus(supabase, invoiceId);
  revalidatePath(`/invoices/${invoiceId}`);
}

export async function voidPayment(paymentId: string, invoiceId: string): Promise<void> {
  const { supabase, role } = await actionContext();
  assertMoneyPrivileged(role, "void payments"); // B2.3.4.2 (D4)
  const { data, error } = await supabase.from("payment").update({ voided: true }).eq("id", paymentId).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  await syncInvoicePaidStatus(supabase, invoiceId);
  revalidatePath(`/invoices/${invoiceId}`);
}

// Cancellation is intentionally NOT here — it must go through cancelInvoice() so a reason is
// captured into audit_log. setInvoiceStatus only moves draft→sent and sent→paid.
const NEXT: Record<string, string[]> = { draft: ["sent"], sent: ["paid"], paid: [], cancelled: [] };
export async function setInvoiceStatus(id: string, to: string): Promise<void> {
  const { supabase, role } = await actionContext();
  assertMoneyPrivileged(role, "change invoice status"); // B2.3.4.2 (D2) — state machine unchanged
  const { data: cur, error: e1 } = await supabase.from("invoice").select("status, number").eq("id", id).single();
  if (e1) throw new Error(e1.message);
  const from = cur.status as string;
  if (from === to) return;
  if (!NEXT[from]?.includes(to)) throw new Error(`Invalid invoice transition ${from} → ${to}`);
  // P2.1C send guard: generic internal INV- numbers can never go live (DB trigger 0060 mirrors this).
  if (to === "sent") assertSendableInvoiceNumber(String(cur.number ?? ""));
  const { data, error } = await supabase.from("invoice").update({ status: to, updated_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  revalidatePath(`/invoices/${id}`);
}
