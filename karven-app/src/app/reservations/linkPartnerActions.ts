"use server";

// PCL-02 — the Admin/Master repair action for a booking that carries only a typed company name.
// The rules live in lib/partner/linkPartner.ts (pure, executed by tests); this file is only the
// request work: which rows are read, in what order, and what is written.
//
// READ ORDER IS THE SECURITY PROPERTY. The role is answered before a partner row is touched, and
// the partner is then read through the CALLER'S OWN client — never a service role, never a
// SECURITY DEFINER helper. That single choice is what makes the office scope check free and
// unforgeable: after PCL-01/0079 `partner_select` is admin/master + auth_can_see_office, so a
// partner outside the caller's subtree simply is not there, and the same authored sentence is
// returned whether the id was out of scope or invented. Nothing about the catalogue leaks.

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { normalizePaymentSnapshot } from "@/lib/partner/payment";
import { type SaveResult, saved, refused } from "@/lib/ui/saveResult";
import {
  linkDecision,
  LINK_PARTNER_NOT_AVAILABLE, LINK_PARTNER_OTHER_OFFICE, LINK_RACED, LINK_SAVED,
  LINK_BOOKING_UNAVAILABLE, LINK_INVOICE_CHECK_FAILED, LINK_WRITE_FAILED,
} from "@/lib/partner/linkPartner";

/**
 * Link an existing partner record to a reservation that currently has only a free-text company
 * name. Returns an authored outcome; never throws for a rule the operator can act on.
 */
export async function linkReservationPartner(
  reservationId: string,
  partnerId: string,
): Promise<SaveResult<string>> {
  const { supabase, role } = await actionContext();

  // 1 — the role and the input, alone, before ANY row is read. `linkDecision` answers these two
  //     first by construction, so running it against an empty booking here returns exactly the
  //     refusals that do not depend on the booking. A caller who may not link therefore never
  //     causes a partner or reservation row to be selected at all.
  const upfront = linkDecision({ role, partnerId, currentPartnerId: null, liveInvoice: null });
  if (!upfront.ok) {
    return refused(upfront.code === "NOT_PERMITTED" ? "NOT_PERMITTED" : "INVALID_INPUT", upfront.message);
  }

  // 2 — the booking. `reservation_select` has already scoped this to the caller's offices.
  const { data: r, error: er } = await supabase
    .from("reservation")
    .select("id, tenant_id, office_id, partner_id, partner_name")
    .eq("id", reservationId).single();
  // MINOR-3 — the BOOKING could not be read. Saying "partner not available" here sent the reader
  // to inspect the partner they had just picked from a list, which was the one thing that was fine.
  if (er) return refused("READ_FAILED", LINK_BOOKING_UNAVAILABLE);

  // 3 — the one live (non-cancelled) invoice, if any. Same definition the issue path uses.
  const { data: inv, error: ei } = await supabase
    .from("invoice").select("status, number")
    .eq("reservation_id", reservationId).neq("status", "cancelled").maybeSingle();
  // A failed probe is NOT "no invoice": continuing would risk linking a booking whose invoice is
  // already issued. It precedes every write here, so nothing was changed — and the sentence now
  // names THAT check rather than blaming the partner (MINOR-3).
  if (ei) return refused("READ_FAILED", LINK_INVOICE_CHECK_FAILED);

  // 4 — the full decision, on real values this time.
  const decision = linkDecision({
    role,
    partnerId,
    currentPartnerId: (r.partner_id as string | null) ?? null,
    liveInvoice: inv ? { status: String(inv.status), number: String(inv.number) } : null,
  });
  if (!decision.ok) {
    const code = decision.code === "NOT_PERMITTED" ? "NOT_PERMITTED"
      : decision.code === "NO_PARTNER_CHOSEN" ? "INVALID_INPUT"
      : "WRITE_REFUSED";
    return refused(code, decision.message);
  }

  // 5 — the partner, through the caller's own RLS client. Visibility IS the scope check.
  const { data: p } = await supabase
    .from("partner")
    .select("id, name, office_id, payment_term_code, payment_method, prepayment_days_before_arrival, credit_days")
    .eq("id", partnerId).maybeSingle();
  if (!p) return refused("NOT_PERMITTED", LINK_PARTNER_NOT_AVAILABLE);
  // No cross-office attach — the same rule saveQuotation has always applied, stated against the
  // BOOKING's office rather than the actor's, because an Admin is global and the booking is not.
  if (p.office_id !== r.office_id) return refused("NOT_PERMITTED", LINK_PARTNER_OTHER_OFFICE);

  // 6 — the write. `.is("partner_id", null)` makes the ALREADY_LINKED rule race-proof: if another
  //     operator linked this booking between step 4 and here, zero rows come back and nothing was
  //     overwritten. The payment policy is snapshotted by the SAME canonical rule conversion uses
  //     (lib/partner/payment) — a partner with no canonical term contributes nothing, exactly as
  //     it would have at conversion time.
  const paymentSnapshot = normalizePaymentSnapshot({
    payment_term_code: p.payment_term_code as string | null,
    payment_method: p.payment_method as string | null,
    prepayment_days_before_arrival: p.prepayment_days_before_arrival as number | null,
    credit_days: p.credit_days as number | null,
  });
  const { data: upd, error: eu } = await supabase.from("reservation")
    .update({
      partner_id: p.id,
      partner_name: (p.name as string) ?? r.partner_name,
      ...paymentSnapshot,
      updated_at: new Date().toISOString(),
    })
    .eq("id", reservationId)
    .is("partner_id", null)
    .select("id");
  // MINOR-3 — a failed WRITE is not a missing partner either. The 0080 trigger's own refusal also
  // lands here; it is answered with this neutral sentence rather than its raise text, which names
  // offices and a record type an operator cannot act on.
  if (eu) return refused("WRITE_REFUSED", LINK_WRITE_FAILED);
  if (!upd?.length) return refused("WRITE_REFUSED", LINK_RACED);

  revalidatePath(`/reservations/${reservationId}`);
  revalidatePath("/reservations");
  revalidatePath(`/partners/${p.id}`);
  return saved(LINK_SAVED);
}
