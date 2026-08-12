"use server";

// Direct Reservations PR-1 — create a reservation WITHOUT a quotation (quotation_id = NULL).
// Backend only: no UI route/button ships in PR-1. Mirrors the convert flow's guarantees:
//   * partner is REQUIRED (owner decision) and must belong to the actor's office
//     (same rule as saveQuotation — no cross-office attach);
//   * the reservation gets a normal R-code from the tenant numbering pattern;
//   * a minimal valid snapshot is frozen at creation: { direct, fx, saleCurrency, startDate }
//     — fx comes from tenant_settings config exactly like a NEW quote (fxForNewQuote),
//     so the USD P&L math uses the same frozen-FX convention as quote-based bookings;
//   * the partner's CURRENT payment policy is snapshotted onto the reservation
//     (normalizePaymentSnapshot — identical to convertToReservation; LEG-002..004);
//   * pax lands in the EXISTING truth fields (expected_pax / expected_foc, 0061).
// Finance parity with quotation authoring (S3/LEG-010): finance is read-only for
// reservation AUTHORING; it can still edit money lines afterwards (owner rule).

// PFR-CD1 — `revalidatePath` and `actionContext` are no longer imported here. Every one of this
// file's three actions now goes through the wrappers in lib/server/actionSafety: a signed-out
// session refuses deterministically instead of throwing, and a cache hint that fails cannot undo
// a committed write. `createDirectReservation` was the last one still calling them bare.
import { safeActionContext, safeRevalidate } from "@/lib/server/actionSafety";
import {
  type DiscardDraftOutcome, discardDiscarded, discardRefused, discardDraftFailure,
  DISCARD_NOT_PERMITTED, DISCARD_FINANCE_READ_ONLY,
} from "@/lib/reservation/discardDraftOutcome";
import { reservationSaved, reservationRefused } from "@/lib/reservation/reservationWriteOutcome";
import {
  type FinalizeDraftOutcome, finalizeWriteFailure,
  FINALIZE_NOT_PERMITTED, FINALIZE_FINANCE_READ_ONLY, FINALIZE_READ_FAILED, FINALIZE_NOT_DIRECT,
  FINALIZE_ALREADY_CANCELLED, FINALIZE_PARTNER_REQUIRED, FINALIZE_PARTNER_NOT_VISIBLE,
  FINALIZE_DATES_REQUIRED, FINALIZE_DATES_ORDER, FINALIZE_PAX_REQUIRED, FINALIZE_SALE_CURRENCY,
  FINALIZE_NOT_FOUND,
} from "@/lib/reservation/finalizeDraftOutcome";
import {
  type CreateDirectOutcome, createDirectCreated, createDirectRefused, createDirectUnconfirmed,
  createDirectFailure,
  CREATE_NOT_PERMITTED, CREATE_FINANCE_READ_ONLY, CREATE_PARTNER_LINK_DENIED,
  CREATE_PARTNER_REQUIRED, CREATE_PARTNER_NOT_VISIBLE, CREATE_PARTNER_OTHER_OFFICE,
  CREATE_COMPANY_REQUIRED, CREATE_DATES_REQUIRED, CREATE_DATES_ORDER, CREATE_PAX_REQUIRED,
  CREATE_NO_ID,
} from "@/lib/reservation/createDirectOutcome";
import { cap, saleCcy } from "@/lib/validate";
import { parseTenantConfig, fxForNewQuote } from "@/lib/settings/config";
import { renderNumber } from "@/lib/settings/numbering";
import { normalizePaymentSnapshot } from "@/lib/partner/payment";
import { isDirectReservation } from "@/lib/reservation/direct";
import { canLinkPartner } from "@/lib/partner/catalogueAccess";
import { DEMO_INPUT } from "../pricing/demoInput";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface CreateDirectReservationInput {
  /** Admin/Master only, and REQUIRED for them — internal events use the own-company partner record. */
  partnerId?: string;
  /** PCL-01 — free-text company for Supervisor/Regular, who may not open the partner catalogue.
   *  REQUIRED for them, IGNORED for Admin/Master (whose partner row supplies the name). */
  partnerName?: string;
  title?: string;
  market: "group" | "individual";
  startDate: string;               // REQUIRED (YYYY-MM-DD)
  endDate: string;                 // REQUIRED (YYYY-MM-DD, >= startDate)
  pax: number;                     // REQUIRED (>= 1) → expected_pax (truth field)
  foc?: number;                    // optional (>= 0) → expected_foc
  saleCurrency?: string;           // USD | EUR (frozen for the whole reservation)
  paxNote?: string;
}

export async function createDirectReservation(input: CreateDirectReservationInput): Promise<CreateDirectOutcome> {
  const ctx = await safeActionContext();
  if (!ctx) return createDirectRefused(CREATE_NOT_PERMITTED);
  const { supabase, userId, tenantId, officeId, role } = ctx;
  if (role === "finance") return createDirectRefused(CREATE_FINANCE_READ_ONLY);

  // PCL-01 — WHO the booking is for, in one of two shapes. A role with catalogue access LINKS a
  // real partner (unchanged: still required, still office-scoped, still the source of the name
  // and the payment policy). A role without it TYPES the company, which lands in the same
  // `partner_name` column every reservation already has. Exactly one shape per role — never a
  // choice, because a partner_id chosen by someone who cannot read the directory could only have
  // been guessed, and a name typed by someone who could have linked the record throws away the
  // invoice prefix for nothing.
  const mayLink = canLinkPartner(role);
  if (input.partnerId && !mayLink) return createDirectRefused(CREATE_PARTNER_LINK_DENIED);

  let partnerId: string | null = null;
  let partnerName: string | null = null;
  let paymentSnapshot: Record<string, unknown> = {};

  if (mayLink) {
    // partner: REQUIRED, must exist and belong to the actor's office (mirror saveQuotation)
    if (!input.partnerId) return createDirectRefused(CREATE_PARTNER_REQUIRED);
    const { data: partner } = await supabase
      .from("partner")
      .select("id, office_id, name, payment_term_code, payment_method, prepayment_days_before_arrival, credit_days")
      .eq("id", input.partnerId).single();
    if (!partner) return createDirectRefused(CREATE_PARTNER_NOT_VISIBLE);
    if (partner.office_id !== officeId) return createDirectRefused(CREATE_PARTNER_OTHER_OFFICE);
    partnerId = partner.id as string;
    partnerName = (partner.name as string) ?? null;
    // partner payment-policy snapshot: SAME rule as convertToReservation (canonical term copied
    // as one unit; grandfathered/unset partner contributes nothing; LEG-002..004). The 0079
    // trigger would produce the identical four values from the identical row; it sees them
    // already set here and returns the row untouched.
    paymentSnapshot = normalizePaymentSnapshot({
      payment_term_code: partner.payment_term_code as string | null,
      payment_method: partner.payment_method as string | null,
      prepayment_days_before_arrival: partner.prepayment_days_before_arrival as number | null,
      credit_days: partner.credit_days as number | null,
    });
  } else {
    const typed = String(input.partnerName ?? "").trim();
    if (!typed) return createDirectRefused(CREATE_COMPANY_REQUIRED);
    partnerName = cap(typed, 200);
    // partner_id stays NULL, so no payment policy is snapshotted — there is no partner record to
    // take one from. That is the honest state: the schedule shows "unresolved" rather than
    // inventing deadlines from a company that exists only as a string.
  }

  // dates: REQUIRED and ordered
  if (!ISO_DATE.test(input.startDate ?? "") || !ISO_DATE.test(input.endDate ?? ""))
    return createDirectRefused(CREATE_DATES_REQUIRED);
  if (input.endDate < input.startDate) return createDirectRefused(CREATE_DATES_ORDER);

  // pax: REQUIRED → existing truth fields
  const pax = Math.round(Number(input.pax));
  if (!Number.isFinite(pax) || pax < 1) return createDirectRefused(CREATE_PAX_REQUIRED);
  const foc = Math.max(0, Math.round(Number(input.foc) || 0));

  const market = input.market === "individual" ? "individual" : "group";
  const sale = saleCcy(input.saleCurrency); // USD | EUR only (existing sale-currency rule)

  // tenant config: numbering pattern + FX defaults, exactly like a new quote
  const { data: ts } = await supabase.from("tenant_settings").select("config").maybeSingle();
  const cfg = parseTenantConfig(ts?.config);
  const code = renderNumber(cfg.numbering.reservation);
  const fx = fxForNewQuote(cfg, DEMO_INPUT.fx); // frozen at creation (units-per-USD; USD=1)

  // minimal valid snapshot — every snapshot consumer tolerates this shape
  // (audited: quotedRevenueUSD is never called for direct; stays/program/results absent → empty states)
  const snapshot = { direct: true, saleCurrency: sale, fx, startDate: input.startDate };

  const { data: res, error } = await supabase.from("reservation").insert({
    tenant_id: tenantId, office_id: officeId, code,
    quotation_id: null, // DIRECT: no origin quotation (single source rule — lib/reservation/direct.ts)
    partner_id: partnerId, partner_name: partnerName,
    title: cap(input.title, 160) || "Untitled reservation",
    market, start_date: input.startDate, end_date: input.endDate,
    // DRAFT lifecycle: a direct reservation starts as a discardable draft; the operator
    // finalizes it (draft → option) with the dedicated validated action below.
    status: "draft", snapshot,
    expected_pax: pax, expected_foc: foc, expected_pax_note: cap(input.paxNote, 300) || null,
    created_by: userId,
    ...paymentSnapshot,
  }).select("id").single();
  // The driver's sentence is classified, never forwarded. A coded answer proves the insert was
  // processed and rejected; no code proves nothing, and a creation is NOT idempotent — a second
  // press makes a second booking — so "go and look first" is the only safe instruction.
  if (error) return createDirectFailure(error);
  // `return res.id as string` used to be the last line, and `as string` is a lie the compiler
  // cannot catch: an insert that reported success with no row back was a TypeError inside a
  // server action, which reaches the operator as the same digest text this slice exists to
  // remove. The booking may well exist, so this is a lost answer rather than a refusal.
  const newId = typeof res?.id === "string" ? res.id : "";
  if (!newId) return createDirectUnconfirmed(CREATE_NO_ID);

  // The row is committed. A revalidate that throws past this point would turn a created
  // reservation into an error message, so it cannot be allowed to escape.
  safeRevalidate("/reservations");
  // only a LINKED partner has a profile page whose booking history just changed
  if (partnerId) safeRevalidate(`/partners/${partnerId}`);
  return createDirectCreated(newId);
}

/** Finalize a DIRECT draft: draft → option. Server-side re-validation of the same basics the
 *  create form promised (partner present+visible, ISO dates ordered, pax >= 1, USD/EUR sale
 *  currency in the frozen snapshot). Idempotent for already-finalized reservations; the update
 *  is optimistically guarded with .eq(status,'draft') so a concurrent discard can never race
 *  a finalize into resurrecting anything.
 *
 *  PFR-FD1 — IT ANSWERS NOW; IT DOES NOT THROW. This was the LAST raw path on the draft bar, and
 *  the one PR #143 and PR #144 each named as the debt they were leaving. Every validation above
 *  had a carefully authored sentence and threw it, which in a production build means the operator
 *  never saw it: Next substitutes its own page text plus a `digest`. Eleven authored refusals were
 *  being destroyed on the way out, and two `error.message`s were leaking raw on top.
 *
 *  Every exit is a RETURNED outcome now, over the SAME saved/refused/unconfirmed union the
 *  reservations list uses. The sentences live in lib/reservation/finalizeDraftOutcome, where they
 *  are executed by tests rather than read out of a "use server" file no test can import. The
 *  VALIDATION ITSELF is untouched — same conditions, same order, same guard on the update. */
export async function finalizeDirectReservation(reservationId: string): Promise<FinalizeDraftOutcome> {
  const ctx = await safeActionContext();
  if (!ctx) return reservationRefused(FINALIZE_NOT_PERMITTED);
  const { supabase, role } = ctx;
  if (role === "finance") return reservationRefused(FINALIZE_FINANCE_READ_ONLY);

  const { data: r, error } = await supabase.from("reservation")
    .select("id, quotation_id, status, partner_id, partner_name, start_date, end_date, expected_pax, snapshot")
    .eq("id", reservationId).single();
  // A READ cannot have written anything, so this is provably a refusal — and the driver's own
  // sentence is classified, never forwarded.
  if (error || !r) return reservationRefused(FINALIZE_READ_FAILED);
  if (!isDirectReservation(r)) return reservationRefused(FINALIZE_NOT_DIRECT);
  // stale-tab parity with the discard RPC: a cancelled draft says so instead of no-opping
  if (r.status === "cancelled") return reservationRefused(FINALIZE_ALREADY_CANCELLED);
  if (r.status !== "draft") return reservationSaved(); // already finalized — idempotent, and the
  // bar's reaction to `saved` is the same refresh it always did on this path

  // PCL-01 — the booking must still name WHO it is for, in whichever shape its author was
  // allowed to use. A draft with neither a linked partner nor a typed company is not finalizable.
  if (!r.partner_id && !String(r.partner_name ?? "").trim())
    return reservationRefused(FINALIZE_PARTNER_REQUIRED);
  // The visibility re-read runs only for a role that can still SELECT the catalogue. It never
  // proved EXISTENCE — partner_id is a foreign key, so a non-null value on a row this actor is
  // already holding cannot dangle — it proved office scope, and reservation_select has applied
  // that scope to the row above. Keeping it unconditional would mean a Supervisor could no
  // longer finalize a draft an Admin created, which is a break this slice must not introduce.
  if (r.partner_id && canLinkPartner(role)) {
    const { data: partner } = await supabase.from("partner").select("id").eq("id", r.partner_id).single();
    if (!partner) return reservationRefused(FINALIZE_PARTNER_NOT_VISIBLE);
  }
  const s = String(r.start_date ?? ""), e = String(r.end_date ?? "");
  if (!ISO_DATE.test(s) || !ISO_DATE.test(e)) return reservationRefused(FINALIZE_DATES_REQUIRED);
  if (e < s) return reservationRefused(FINALIZE_DATES_ORDER);
  const pax = Number(r.expected_pax);
  if (!Number.isFinite(pax) || pax < 1) return reservationRefused(FINALIZE_PAX_REQUIRED);
  const sc = (r.snapshot as { saleCurrency?: string } | null)?.saleCurrency;
  if (sc !== "USD" && sc !== "EUR") return reservationRefused(FINALIZE_SALE_CURRENCY);

  const { data: upd, error: e2 } = await supabase.from("reservation")
    .update({ status: "option", updated_at: new Date().toISOString() })
    .eq("id", reservationId).eq("status", "draft")
    .select("id");
  // The ONE place here that cannot prove what happened: a driver error with no code may mean the
  // update landed and the answer was lost. `finalizeWriteFailure` is the pure, executed rule.
  if (e2) return finalizeWriteFailure(e2);
  if (!upd?.length) return reservationRefused(FINALIZE_NOT_FOUND);

  // The status change is committed. A revalidate that throws past this point would turn a
  // completed finalize into an error message, so it cannot be allowed to escape.
  safeRevalidate("/reservations", `/reservations/${reservationId}`);
  return reservationSaved();
}

/** Permanently discard a DIRECT draft. The ONLY delete path in the app — table-level DELETE
 *  is revoked (0074), so everything funnels through the RPC, which re-checks atomically
 *  (caller scope + direct + still draft + ZERO rows in every child table, checked as owner)
 *  under an advisory lock. Nothing with operational/financial data can ever be deleted;
 *  finalized reservations get the friendly "cancel it instead" refusal from the RPC.
 *
 *  PFR-DD1 — IT ANSWERS NOW; IT DOES NOT THROW. Production smoke, two tabs on the same draft:
 *  tab B discards it, tab A presses Discard again, the RPC correctly raises
 *  `Not found or not permitted.` — and a PRODUCTION Next build replaced that thrown sentence with
 *  its own page text plus a `digest`, which the bar printed in red. Every exit below is a RETURNED
 *  outcome, because a returned value survives that boundary and a thrown one does not. The
 *  database's own text is never forwarded: `discardDraftFailure` matches it against the six
 *  sentences 0074 raises and returns one of the module's authored sentences instead. */
export async function discardDirectDraft(reservationId: string): Promise<DiscardDraftOutcome> {
  const ctx = await safeActionContext();
  if (!ctx) return discardRefused(DISCARD_NOT_PERMITTED, false);
  const { supabase, role } = ctx;
  if (role === "finance") return discardRefused(DISCARD_FINANCE_READ_ONLY, false);
  // read partner_id BEFORE the delete so the partner's cached pages can be revalidated after.
  // Its error is deliberately not read: this read decides nothing — the RPC is the authority on
  // whether the draft exists and may go — and a missing row here simply means no partner page to
  // refresh afterwards.
  const { data: pre } = await supabase.from("reservation").select("partner_id").eq("id", reservationId).single();
  const { error } = await supabase.rpc("discard_direct_draft_reservation", { p_reservation_id: reservationId });
  if (error) return discardDraftFailure(error);
  // The delete is committed. A revalidate that throws past this point would turn a completed
  // deletion into an error message, so it cannot be allowed to escape.
  safeRevalidate("/reservations");
  if (pre?.partner_id) safeRevalidate("/partners", `/partners/${pre.partner_id}`);
  return discardDiscarded();
}
