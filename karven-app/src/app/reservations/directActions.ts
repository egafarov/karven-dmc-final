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

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { cap, saleCcy } from "@/lib/validate";
import { parseTenantConfig, fxForNewQuote } from "@/lib/settings/config";
import { renderNumber } from "@/lib/settings/numbering";
import { normalizePaymentSnapshot } from "@/lib/partner/payment";
import { DEMO_INPUT } from "../pricing/demoInput";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface CreateDirectReservationInput {
  partnerId: string;               // REQUIRED — internal events use the own-company partner record
  title?: string;
  market: "group" | "individual";
  startDate: string;               // REQUIRED (YYYY-MM-DD)
  endDate: string;                 // REQUIRED (YYYY-MM-DD, >= startDate)
  pax: number;                     // REQUIRED (>= 1) → expected_pax (truth field)
  foc?: number;                    // optional (>= 0) → expected_foc
  saleCurrency?: string;           // USD | EUR (frozen for the whole reservation)
  paxNote?: string;
}

export async function createDirectReservation(input: CreateDirectReservationInput): Promise<string> {
  const { supabase, userId, tenantId, officeId, role } = await actionContext();
  if (role === "finance") throw new Error("Finance is read-only for reservation authoring.");

  // partner: REQUIRED, must exist and belong to the actor's office (mirror saveQuotation)
  if (!input.partnerId) throw new Error("Partner is required for a direct reservation.");
  const { data: partner } = await supabase
    .from("partner")
    .select("id, office_id, name, payment_term_code, payment_method, prepayment_days_before_arrival, credit_days")
    .eq("id", input.partnerId).single();
  if (!partner) throw new Error("Partner not found or not visible.");
  if (partner.office_id !== officeId) throw new Error("That partner belongs to another office.");

  // dates: REQUIRED and ordered
  if (!ISO_DATE.test(input.startDate ?? "") || !ISO_DATE.test(input.endDate ?? ""))
    throw new Error("Start and end dates are required (YYYY-MM-DD).");
  if (input.endDate < input.startDate) throw new Error("End date must not be before the start date.");

  // pax: REQUIRED → existing truth fields
  const pax = Math.round(Number(input.pax));
  if (!Number.isFinite(pax) || pax < 1) throw new Error("Pax must be at least 1.");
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

  // partner payment-policy snapshot: SAME rule as convertToReservation (canonical term
  // copied as one unit; grandfathered/unset partner contributes nothing; LEG-002..004)
  const paymentSnapshot = normalizePaymentSnapshot({
    payment_term_code: partner.payment_term_code as string | null,
    payment_method: partner.payment_method as string | null,
    prepayment_days_before_arrival: partner.prepayment_days_before_arrival as number | null,
    credit_days: partner.credit_days as number | null,
  });

  const { data: res, error } = await supabase.from("reservation").insert({
    tenant_id: tenantId, office_id: officeId, code,
    quotation_id: null, // DIRECT: no origin quotation (single source rule — lib/reservation/direct.ts)
    partner_id: partner.id, partner_name: (partner.name as string) ?? null,
    title: cap(input.title, 160) || "Untitled reservation",
    market, start_date: input.startDate, end_date: input.endDate,
    status: "option", snapshot,
    expected_pax: pax, expected_foc: foc, expected_pax_note: cap(input.paxNote, 300) || null,
    created_by: userId,
    ...paymentSnapshot,
  }).select("id").single();
  if (error) throw new Error(error.message);

  revalidatePath("/reservations");
  revalidatePath(`/partners/${partner.id}`);
  return res.id as string;
}
