// P2.1C — partner invoice numbering (PARTNER_CODE-DDMM-SEQ, e.g. WGN-2706-03) — PURE, no DB.
// Owner decisions (spec merged in PR #12, 8 Jul 2026): PARTNER_CODE = partner.code
// (2-5 chars A-Z/0-9); DDMM = invoice issue/create date; SEQ = per (tenant, partner)
// running number, minimum 2 digits, continuing naturally after 99 (100, 101, …);
// NO annual reset; not partner × legal entity; generic INV-% numbers must never reach 'sent'.
// The DB implementation is migration 0060 (partner_invoice_counter +
// private.next_partner_invoice_number + send-guard trigger); these pure mirrors define the
// contract that the unit tests pin and that the staging smoke (P2.1C-B2) verifies DB-side.

import { operationalToday } from "../time/operationalDay";

export const PARTNER_CODE_RE = /^[A-Z0-9]{2,5}$/;
export const GENERIC_INVOICE_PREFIX = "INV-";

export function isValidPartnerCode(code: unknown): boolean {
  return typeof code === "string" && PARTNER_CODE_RE.test(code.trim());
}

export function isGenericInvoiceNumber(number: unknown): boolean {
  return typeof number === "string" && number.startsWith(GENERIC_INVOICE_PREFIX);
}

/** Human-readable send block for generic internal numbers (mirrors the 0060 DB guard). */
export function assertSendableInvoiceNumber(number: string): void {
  if (isGenericInvoiceNumber(number))
    throw new Error(
      "This invoice has an internal INV- number and cannot be sent. " +
      "Link a partner with a valid 2-5 character code (A-Z/0-9) to the reservation and " +
      "re-issue the invoice to get a partner number (e.g. WGN-2706-03).",
    );
}

/** 'YYYY-MM-DD' of "today" in Asia/Baku. The DDMM source for the partner invoice number and
 *  the value written to invoice.issue_date.
 *
 *  This used to add four hours by hand:
 *      new Date(now.getTime() + 4 * 3_600_000).toISOString().slice(0, 10)
 *  which is an INVISIBLE calculation. It happened to agree with Asia/Baku only because
 *  Azerbaijan has had no DST since 2016 — a fact nothing in that line stated and nothing
 *  checked. If the law ever changes, the whole app moves with the IANA zone and this one
 *  number would silently keep drifting on its own.
 *
 *  It now IS the app-wide operational day. The name is kept because it carries the domain
 *  meaning here (the DDMM source), and the equivalence is pinned in partnerNumber.test.ts so
 *  the alias can never quietly diverge again. */
export function bakuTodayISO(now: Date = new Date()): string {
  return operationalToday(now);
}

/** SEQ rendering: minimum 2 digits, natural growth after 99 (03, 99, 100 — never truncated). */
export function renderInvoiceSeq(seq: number): string {
  if (!Number.isInteger(seq) || seq < 1) throw new Error("Invoice sequence must be a positive integer.");
  return String(seq).padStart(2, "0");
}

/** Full number CODE-DDMM-SEQ from an issue date ('YYYY-MM-DD' or Date → UTC date parts). */
export function formatPartnerInvoiceNumber(code: string, issueDate: string | Date, seq: number): string {
  const c = (code ?? "").trim();
  if (!isValidPartnerCode(c)) throw new Error("Partner code must be 2-5 characters A-Z/0-9.");
  const iso = typeof issueDate === "string" ? issueDate : issueDate.toISOString().slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error("Issue date must be YYYY-MM-DD.");
  return `${c}-${m[3]}${m[2]}-${renderInvoiceSeq(seq)}`;
}

/** Pure mirror of the 0060 counter semantics: keyed by tenant+partner ONLY (no date/year in the
 *  key — that is exactly what "no annual reset" means), monotonic, numbers never reused. */
export function nextInvoiceSeq(counters: Map<string, number>, tenantId: string, partnerId: string): number {
  const key = `${tenantId}::${partnerId}`;
  const next = (counters.get(key) ?? 0) + 1;
  counters.set(key, next);
  return next;
}
