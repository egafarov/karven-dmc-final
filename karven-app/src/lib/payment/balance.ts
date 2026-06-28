// Payment/balance helpers — PURE, no DB. Tested in balance.test.ts.

export interface PaymentRow { amount: number; voided?: boolean }

const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

/** Sum of non-voided payment amounts. */
export const sumPayments = (payments: PaymentRow[]): number =>
  round2((payments ?? []).filter((p) => !p.voided).reduce((s, p) => s + (Number(p.amount) || 0), 0));

/** Outstanding balance = total − paid (can be negative if overpaid). */
export const balance = (total: number, paid: number): number => round2((Number(total) || 0) - (Number(paid) || 0));

export type PaymentStatus = "unpaid" | "partial" | "paid" | "overpaid";
export function paymentStatus(total: number, paid: number): PaymentStatus {
  const t = Number(total) || 0, p = Number(paid) || 0;
  if (p <= 0) return "unpaid";
  if (round2(p) >= round2(t)) return round2(p) > round2(t) ? "overpaid" : "paid";
  return "partial";
}
