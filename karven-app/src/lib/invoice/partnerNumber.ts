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

/* ── PCL-01: the partner-code guard becomes the DATABASE's, and speaks in KARVEN's words ──────
 *
 * `createInvoiceForReservation` used to read `partner.code` before inserting, purely to produce
 * a friendly sentence when the code could not serve as an invoice prefix. After the catalogue
 * lockdown (0079) Finance can no longer SELECT a partner, so that read returns PGRST116 and the
 * pre-check — which existed only to be helpful — would have become the thing that stopped
 * Finance issuing any partner invoice at all.
 *
 * It was never the authority. The number is assigned by the BEFORE INSERT trigger
 * `invoice_set_number` → private.set_invoice_number_v2 → private.next_partner_invoice_number
 * (0060), which is SECURITY DEFINER: it reads the partner inside the database, where no
 * caller's policy applies, and raises PARTNER_NOT_FOUND / INVALID_PARTNER_CODE itself. That
 * check is also strictly better than the app one, because it cannot be raced — the app read and
 * the insert were two statements, and a code emptied between them slipped through.
 *
 * So the read goes, and this function turns the trigger's raise into the same operator sentence
 * the app used to print. The DB text is matched on its stable ERROR TAG, never on its prose.
 */

/** The two tags 0060 raises from `next_partner_invoice_number`. Matched as substrings because
 *  Postgres prefixes nothing and postgrest-js appends nothing, but the human half after the
 *  colon is free to be reworded in a later migration without breaking this. */
export const PARTNER_CODE_INVALID_TAG = "INVALID_PARTNER_CODE";
export const PARTNER_MISSING_TAG = "PARTNER_NOT_FOUND";

/** Same sentence the pre-check used to raise, kept word for word so the operator experience is
 *  unchanged: it names the fix (a 2-5 character code) and where to make it (the partner card). */
export const INVOICE_PARTNER_CODE_INVALID =
  "Cannot issue the invoice: the linked partner's code is not valid as an invoice prefix. " +
  "Set a 2-5 character code (A-Z/0-9, e.g. WGN) on the partner card first.";

/** The partner behind this reservation is gone or belongs to another tenant. Rare, and not
 *  something the reader can fix alone, so it says who to ask instead of what to type. */
export const INVOICE_PARTNER_MISSING =
  "Cannot issue the invoice: the partner linked to this reservation no longer exists. Ask your Admin or office Master to check the reservation's partner.";

/**
 * Is this insert failure the partner-prefix guard, and if so what should the operator read?
 * Returns null for everything else, so the caller falls through to its normal
 * decision/lost-answer sanitiser and nothing is swallowed.
 *
 * Both tags arrive as SQLSTATE P0001 (a bare `raise exception`), which is a DECISION: the
 * statement reached the database and rolled back. Saying "cannot issue" is therefore a fact.
 */
export function invoicePartnerCodeRefusal(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const message = String((error as { message?: unknown }).message ?? "");
  if (message.includes(PARTNER_CODE_INVALID_TAG)) return INVOICE_PARTNER_CODE_INVALID;
  if (message.includes(PARTNER_MISSING_TAG)) return INVOICE_PARTNER_MISSING;
  return null;
}
