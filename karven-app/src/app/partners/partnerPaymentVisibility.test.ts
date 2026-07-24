// Owner decision (2026-07-22) — partner-side payment terms (term/method/prepayment/credit days)
// are visible ONLY to Admin/Master/Finance. The pure role gate is unit-tested in
// lib/partner/payment.test.ts; THIS file source-pins that the partner UI + server loader +
// server action are wired to it SAFELY, that the partner LIST never exposes payment fields, and
// that supplier-side operational finance is NOT gated by this helper (Supervisor/Regular keep it).
// The detail page/client are large async components, so we source-pin the wiring (mirrors
// reservationProfitVisibility.test.ts / autoNotesConfirmUi.test.ts) rather than render them.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const detailPage = readFileSync(resolve(HERE, "[id]/page.tsx"), "utf8");
const detailClient = readFileSync(resolve(HERE, "[id]/PartnerDetailClient.tsx"), "utf8");
const actions = readFileSync(resolve(HERE, "actions.ts"), "utf8");
const listPage = readFileSync(resolve(HERE, "page.tsx"), "utf8");
const reservationClient = readFileSync(resolve(HERE, "../reservations/[id]/ReservationDetailClient.tsx"), "utf8");

const PAY_FIELDS = ["payment_term_code", "payment_method", "prepayment_days_before_arrival", "credit_days"];

describe("partner detail server loader gates + strips payment terms (Supervisor/Regular)", () => {
  it("computes canSeePayment via canSeePartnerPaymentTerms and passes it to the client", () => {
    expect(detailPage).toContain("canSeePartnerPaymentTerms");
    expect(detailPage).toMatch(/const canSeePayment = canSeePartnerPaymentTerms\(role\)/);
    expect(detailPage).toContain("canSeePayment={canSeePayment}");
  });
  it("nulls all four payment fields in the row sent to unauthorized roles (not sent to client)", () => {
    for (const f of PAY_FIELDS) expect(detailPage).toContain(`${f}: null`);
    expect(detailPage).toContain("partner={partnerForClient}");
    expect(detailPage).toContain("reviewNotes={reviewNotesForClient}");
  });
});

describe("partner detail client hides the Payment card unless authorized", () => {
  it("declares canSeePayment and renders <PaymentCard> only when it is true", () => {
    expect(detailClient).toContain("canSeePayment: boolean");
    expect(detailClient).toContain("{props.canSeePayment && (");
    expect(detailClient).toContain("<PaymentCard");
  });
});

describe("updatePartner rejects payment writes from unauthorized roles (defense in depth)", () => {
  it("reads role from context and guards the payment block with canSeePartnerPaymentTerms(role)", () => {
    expect(actions).toContain("const { supabase, role } = await context();");
    expect(actions).toContain("if (!canSeePartnerPaymentTerms(role))");
  });
});

describe("partner LIST never exposes payment terms (regression)", () => {
  it("the list loader/UI reference none of the four payment fields", () => {
    for (const f of PAY_FIELDS) expect(listPage).not.toContain(f);
  });
});

describe("supplier-side operational finance is untouched (Supervisor/Regular keep it)", () => {
  it("the reservation detail is NOT gated by the partner-payment helper", () => {
    expect(reservationClient).not.toContain("canSeePartnerPaymentTerms");
  });
});

// Owner decision (2026-07-24) — credit_limit is a commercial figure gated EXACTLY like partner
// payment terms (Admin/Master/Finance only), via the SAME canSeePartnerPaymentTerms helper.
describe("partner credit_limit is gated exactly like payment terms (owner 2026-07-24)", () => {
  it("loader strips credit_limit from the row sent to unauthorized roles (never reaches the client)", () => {
    expect(detailPage).toContain("credit_days: null, credit_limit: null");
  });
  it("client renders the Credit limit field ONLY when canSeePayment", () => {
    expect(detailClient).toContain('props.canSeePayment && <F label="Credit limit"');
    // and the non-privileged save omits credit_limit (never clobbers it)
    expect(detailClient).toContain("else delete patch.credit_limit;");
  });
  it("updatePartner drops a non-privileged credit_limit write (clobber-safe; other edits still save)", () => {
    expect(actions).toContain('if ("credit_limit" in clean && !canSeePartnerPaymentTerms(role)) delete clean.credit_limit;');
  });
  it("createPartner ignores credit_limit from a non-privileged creator (defense in depth)", () => {
    expect(actions).toContain("credit_limit: canSeePartnerPaymentTerms(role) ? (input.creditLimit ?? null) : null");
  });
  it("does NOT remove unrelated partner fields — the allowed patch list still carries them all", () => {
    for (const f of ["name", "tier", "status", "currency", "segment_focus", "default_commission_pct", "notes"])
      expect(actions).toContain(`"${f}"`);
    expect(actions).toContain('"credit_limit"'); // still allowed — privileged roles keep full edit/save
  });
});
