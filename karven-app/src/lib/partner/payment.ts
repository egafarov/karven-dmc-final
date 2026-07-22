// S1 / LEG-002/003 — controlled partner payment policy (PURE, no DB; tested in
// payment.test.ts). Stable internal codes are the database identity; display labels are
// presentation only. Payment METHOD is a separate short free-text label (LEG-002; capped,
// never a taxonomy, never logged as text — audit stores only payment_method_changed).
// The DB is the final authority (0070 CHECKs + partner_payment_policy_guard); this module
// mirrors those rules for friendly messages and normalizes exactly like the trigger:
// the ONLY silent change permitted anywhere is the approved upon_arrival blank→Cash default.

export const PAYMENT_TERM_CODES = ["full_prepayment", "upon_arrival", "split_50_50", "credit"] as const;
export type PaymentTermCode = (typeof PAYMENT_TERM_CODES)[number];

export const PAYMENT_TERM_LABEL: Record<PaymentTermCode, string> = {
  full_prepayment: "Full prepayment",
  upon_arrival: "Upon arrival",
  split_50_50: "50% after departure",
  credit: "Credit",
};

/** Second-half / credit anchor explanations (LEG-003; "departure" = return to HOME country). */
export const PAYMENT_TERM_HINT: Record<PaymentTermCode, string> = {
  full_prepayment: "100% before arrival — optional X calendar days before arrival.",
  upon_arrival: "100% on arrival, before services begin. Blank method defaults to Cash (editable).",
  split_50_50: "50% before arrival (optional X days) + 50% within 7 calendar days after the group returns to its home country.",
  credit: "100% due Credit days after the Return home date — never from invoice or local tour dates.",
};

export const PAYMENT_METHOD_MAX_LEN = 60;

export function isValidPaymentTermCode(code: string | null | undefined): code is PaymentTermCode {
  return code != null && (PAYMENT_TERM_CODES as readonly string[]).includes(code);
}

// Owner decision (2026-07-22) — partner-side payment terms (term code, method, prepayment
// days, credit days) are commercial and may be seen ONLY by Admin, Master and Finance.
// Supervisor and Regular work operationally and must NOT see or edit them. This is DISTINCT
// from supplier-side operational finance (cost lines, cost-sheet reconciliation, supplier
// payments/AP), which Supervisor/Regular DO see within their office scope, and from
// profit/margin (finance/visibility.ts). Pure role gate; no DB.
export const PARTNER_PAYMENT_VISIBILITY_ROLES = ["admin", "master", "finance"] as const;
export const canSeePartnerPaymentTerms = (role: string | null | undefined): boolean =>
  (PARTNER_PAYMENT_VISIBILITY_ROLES as readonly string[]).includes(role ?? "");

export interface PaymentPolicyInput {
  termCode: string | null;
  method: string | null;
  prepaymentDays: number | string | null;
  creditDays: number | string | null;
}

export interface PaymentPolicy {
  payment_term_code: PaymentTermCode | null;
  payment_method: string | null;
  prepayment_days_before_arrival: number | null;
  credit_days: number | null;
}

const intOrNull = (v: number | string | null | undefined): number | null | "invalid" => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).trim());
  return Number.isInteger(n) ? n : "invalid";
};

/** Validate + normalize a partner payment policy (mirror of the 0070 rules).
 *  Throws Error with a user-facing message on contradictions — values are never
 *  silently deleted; the only silent normalization is upon_arrival blank→Cash. */
export function validatePaymentPolicy(input: PaymentPolicyInput): PaymentPolicy {
  const term = input.termCode === null || input.termCode === "" ? null : input.termCode;
  if (term !== null && !isValidPaymentTermCode(term)) throw new Error("Unknown payment term.");

  let method = (input.method ?? "").trim();
  if (method.length > PAYMENT_METHOD_MAX_LEN) throw new Error(`Payment method is too long (max ${PAYMENT_METHOD_MAX_LEN} characters).`);

  const prepay = intOrNull(input.prepaymentDays);
  const credit = intOrNull(input.creditDays);
  if (prepay === "invalid") throw new Error("Days before arrival must be a whole number.");
  if (credit === "invalid") throw new Error("Credit days must be a whole number.");
  if (prepay !== null && prepay < 0) throw new Error("Days before arrival cannot be negative.");

  if (term === null) {
    if (credit !== null || prepay !== null)
      throw new Error("Pick a payment term first — days cannot be stored without a controlled term.");
  } else if (term === "full_prepayment" || term === "split_50_50") {
    if (credit !== null) throw new Error(`Credit days apply only to the Credit term — clear them for “${PAYMENT_TERM_LABEL[term]}”.`);
  } else if (term === "upon_arrival") {
    if (prepay !== null) throw new Error("Days before arrival do not apply to “Upon arrival”.");
    if (credit !== null) throw new Error("Credit days do not apply to “Upon arrival”.");
    if (method === "") method = "Cash"; // the single approved silent default (LEG-003)
  } else if (term === "credit") {
    if (prepay !== null) throw new Error("Days before arrival do not apply to “Credit”.");
    if (credit === null || credit <= 0) throw new Error("Credit days are required (a whole number greater than 0).");
  }

  return {
    payment_term_code: (term as PaymentTermCode | null),
    payment_method: method === "" ? null : method,
    prepayment_days_before_arrival: term === "full_prepayment" || term === "split_50_50" ? prepay : null,
    credit_days: term === "credit" ? credit : null,
  };
}

/** S1 / LEG-002 — conversion-time snapshot normalizer (0070 canonical Reservation rule:
 *  a NULL term NEVER carries term-specific values, and a term is NEVER manufactured).
 *  The partner policy is copied as ONE unit only when the stored term is canonical.
 *  A grandfathered/unset partner (term NULL — possibly still holding stale legacy
 *  credit_days) contributes NOTHING: every snapshot field stays NULL, the reservation
 *  CHECK stays satisfied and the schedule shows "unresolved" instead of fabricated
 *  deadlines. Unrelated legacy conversions therefore never fail on payment data. */
export type PaymentSnapshotSource = {
  payment_term_code?: string | null;
  payment_method?: string | null;
  prepayment_days_before_arrival?: number | null;
  credit_days?: number | null;
} | null | undefined;

export type PaymentSnapshot = {
  payment_term_code: PaymentTermCode;
  payment_method: string | null;
  prepayment_days_before_arrival: number | null;
  credit_days: number | null;
};

export function normalizePaymentSnapshot(pp: PaymentSnapshotSource): PaymentSnapshot | Record<string, never> {
  if (!pp || !pp.payment_term_code || !isValidPaymentTermCode(pp.payment_term_code)) return {};
  return {
    payment_term_code: pp.payment_term_code,
    payment_method: pp.payment_method ?? null,
    prepayment_days_before_arrival: pp.prepayment_days_before_arrival ?? null,
    credit_days: pp.credit_days ?? null,
  };
}
