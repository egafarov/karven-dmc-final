// B2.3.4.2 — AUTHORIZATION-ONLY guards for money writes (owner decisions D1–D5,
// frozen in lib/db/moneyWriteSpec.ts). Pure helpers, no DB, no calculation:
// they only decide WHO may perform a write and throw BEFORE anything is written.
// Amounts, totals, paid/balance, invoice numbering (0038), P&L and reports are
// never touched here. Tested in moneyGuards.test.ts (incl. spec-linkage pins).
import { canEditMoney } from "./phase";

/** = phase.ts PRIVILEGED set (admin/master/finance) — pinned ≡ moneyWriteSpec.POST_START_ROLES. */
export const MONEY_PRIVILEGED_ROLES = ["admin", "master", "finance"] as const;

export function isMoneyPrivileged(role: string): boolean {
  return (MONEY_PRIVILEGED_ROLES as readonly string[]).includes(role);
}

/** D2/D3/D4/D5: invoice create/edit/status/cancel, payment void, guide-cash delete —
 *  Admin/Master/Finance only, at ALL phases. Throws before any write. */
export function assertMoneyPrivileged(role: string, what: string): void {
  if (!isMoneyPrivileged(role)) throw new Error(`Only Admin/Master/Finance can ${what}.`);
}

/** D1: payment INSERT (supplier or client) — pre-start: anyone in their office
 *  (office scope stays enforced by RLS); post-start: Admin/Master/Finance only.
 *  Mirrors canEditMoney exactly (same rule as cost/commission edits). */
export function assertPaymentInsertAllowed(
  role: string, status: string | null | undefined, startDate: string | null | undefined, today: string,
): void {
  if (!canEditMoney(role, status, startDate, today))
    throw new Error("The tour has started — only Admin/Master/Finance can record payments now.");
}
