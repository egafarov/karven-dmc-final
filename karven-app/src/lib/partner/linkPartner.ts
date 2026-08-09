// PCL-02 — LINKING A PARTNER RECORD TO A BOOKING THAT ONLY HAS A TYPED COMPANY NAME.
// Pure, import-free.
//
// THE DEAD END PCL-01 CREATED. Supervisor and Regular author against a free-text company name,
// so their reservations carry `partner_id = NULL`. At invoice time 0060's `set_invoice_number_v2`
// sees no partner and falls back to 0038's internal `INV-xxxxx`, and `invoice_block_generic_send`
// forbids an `INV-%` number from ever reaching status 'sent'. The booking is real, the money is
// real, and the invoice cannot be sent to the client. Nothing in the product could fix it,
// because nothing anywhere assigned `partner_id` to a row that already existed.
//
// WHAT THIS MODULE IS. The DECISION — may this partner be linked to this booking, and if not,
// what does the operator read. It is deliberately separate from the action that performs the
// write, so the rules can be executed by a test rather than described by one.
//
// THE FOUR REFUSALS, and why each is a refusal rather than a silent fix:
//
//   NOT_PERMITTED   The catalogue is Admin/Master (PCL-01). Linking IS reading: an id chosen from
//                   a directory you may not browse could only have been guessed. Answered before
//                   any partner row is read, so a refused caller learns nothing about the id.
//
//   ALREADY_LINKED  This booking already names a partner. Re-pointing it would silently change
//                   the invoice prefix of every future invoice, and on a booking with history it
//                   would rewrite who the money is owed by. Changing an existing link is a
//                   different operation with different consequences and is not this one.
//
//   INVOICE_SENT    A sent or paid invoice is a document the client is holding. Its number was
//                   assigned when it was issued and 0013/0038 keep it immutable. Linking would
//                   not renumber it — and must not try.
//
//   INVOICE_DRAFT   A live draft already exists. Linking cannot renumber it either: 0060's
//                   trigger fills a number only on INSERT, and only when it is empty. Rather than
//                   leave a linked booking whose one invoice is still un-sendable, the operator
//                   is sent to the path that already exists and is already tested — cancel the
//                   draft with a reason (0038 Option A), link, then re-issue. The re-issued
//                   invoice is a fresh INSERT, so it takes the partner number.
//
// WHAT LINKING DOES *NOT* NEED TO TOUCH, verified rather than assumed:
//   · document brand — `public.document_brand_id` (0079) resolves reservation override → partner
//     default → tenant default at read time, so the partner's letterhead applies the moment the
//     link lands. There is nothing to copy.
//   · invoice numbering — the 0060 trigger reads `reservation.partner_id` at issue time. The NEXT
//     invoice is correct with no further work; existing ones are untouched by construction.
//
// PURE: no React, no DOM, no database client, no server runtime.

/** The two roles that own the catalogue, and therefore the only ones that may bind to it. The
 *  list is duplicated from catalogueAccess.ts ON PURPOSE — this module is import-free so it can
 *  be executed in a node test with no alias resolution, and `linkRolesMatchCatalogue` in the test
 *  suite asserts the two lists are equal, so they cannot drift apart in silence. */
export const PARTNER_LINK_ROLES = ["admin", "master"] as const;

export function canLinkExistingBooking(role: unknown): boolean {
  return (PARTNER_LINK_ROLES as readonly string[]).includes(typeof role === "string" ? role : "");
}

export type LinkRefusalCode =
  | "NOT_PERMITTED"
  | "ALREADY_LINKED"
  | "INVOICE_SENT"
  | "INVOICE_DRAFT"
  | "NO_PARTNER_CHOSEN";

export interface LiveInvoice {
  /** 'draft' | 'sent' | 'paid' — 'cancelled' is never a LIVE invoice and must not be passed. */
  readonly status: string;
  readonly number: string;
}

export interface LinkInput {
  readonly role: unknown;
  readonly partnerId: unknown;
  /** The booking's CURRENT partner_id — null is the only linkable state. */
  readonly currentPartnerId: string | null;
  /** The one non-cancelled invoice for this booking, or null. */
  readonly liveInvoice: LiveInvoice | null;
}

export type LinkDecision =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: LinkRefusalCode; readonly message: string };

/* ── AUTHORED REFUSALS ───────────────────────────────────────────────────────────────────────
 * None of these names a table, a column, a policy or a role check. Each says what happened and
 * what the reader can do next — and every "do next" names a path that actually exists today. */

export const LINK_NOT_PERMITTED =
  "You may not link a partner record to this booking. Ask your Admin or office Master.";

/** NIT-1 — this used to end "— ask your Admin", which described a remedy that does not exist:
 *  nothing in KARVEN changes or unlinks a partner once a booking names one, for an Admin or for
 *  anyone else. Sending the reader to a person who also cannot do it is worse than saying so. */
export const LINK_ALREADY_LINKED =
  "This booking is already linked to a partner. KARVEN cannot yet change or remove that link.";

export const LINK_NO_PARTNER_CHOSEN =
  "Choose a partner to link.";

export const LINK_INVOICE_SENT =
  "This booking already has an issued invoice, so its partner cannot be changed. The invoice number was fixed when it was issued and KARVEN will not rewrite it.";

export const LINK_INVOICE_DRAFT =
  "This booking already has a draft invoice with an internal number, which linking cannot renumber. Cancel that draft invoice first (a reason is required), then link the partner and issue the invoice again — the new invoice will carry the partner's number.";

/** The partner is not in this reader's offices, or does not exist. ONE sentence for both, so the
 *  refusal cannot be used to probe which partner ids are real. */
export const LINK_PARTNER_NOT_AVAILABLE =
  "That partner is not available in your offices. Pick one from the list.";

/** The partner belongs to a different office than the booking. Mirrors the long-standing
 *  no-cross-office-attach rule the quotation save has always enforced. */
export const LINK_PARTNER_OTHER_OFFICE =
  "That partner belongs to another office than this booking. Pick a partner from the booking's own office.";

/* ── READ / WRITE FAILURES POINT AT THE RIGHT PROBLEM (MINOR-3) ──────────────────────────────
 * All three of these used to return LINK_PARTNER_NOT_AVAILABLE, which sent the operator to look
 * at the partner they had just picked from a list — the one thing that was demonstrably fine.
 * A misleading message is worse than a vague one: it spends the reader's time in the wrong place.
 * Each now names the step that actually failed, still without a table, a code or a driver word,
 * and the behaviour stays fail-closed: nothing is written on any of these paths. */

/** The reservation itself could not be read. */
export const LINK_BOOKING_UNAVAILABLE =
  "KARVEN could not open this booking just now. Nothing was changed. Reload the page and try again.";

/** The live-invoice probe failed. This is the one that MUST stay fail-closed: continuing without
 *  knowing whether an invoice exists could link a booking whose invoice is already issued. */
export const LINK_INVOICE_CHECK_FAILED =
  "KARVEN could not check whether this booking already has an invoice, so it did not link the partner. Nothing was changed. Reload the page and try again.";

/** The UPDATE itself came back with a decided error. Nothing was written. */
export const LINK_WRITE_FAILED =
  "KARVEN could not link the partner. Nothing was changed. Reload the page and try again, or ask your Admin.";

/** The row moved under us — someone linked it between the check and the write. Says nothing was
 *  changed, which the optimistic `partner_id IS NULL` guard on the UPDATE makes true. */
export const LINK_RACED =
  "This booking was linked by someone else a moment ago. Reload the page to see the partner it now names.";

/** Confirmation. Names the consequence the operator came here for. */
export const LINK_SAVED =
  "Partner linked. Invoices issued from now on will carry this partner's number.";

/* ── THE CONFIRMATION STEP (MINOR-2) ─────────────────────────────────────────────────────────
 * Linking is IRREVERSIBLE in this product: once a booking names a partner, `linkDecision` refuses
 * every further attempt and no unlink exists. A one-click select-then-Link on a row of badges is
 * not a proportionate way to make a one-way decision, so the write is now gated behind an explicit
 * confirmation that states three things — WHICH partner, WHAT changes downstream, and that it
 * cannot be undone here. */

/** The heading of the confirm step. */
export const LINK_CONFIRM_TITLE = "Link this partner?";

/**
 * The confirmation sentence, naming the partner the operator actually picked.
 *
 * The NAME is quoted verbatim from the record rather than paraphrased, because the whole point of
 * the step is to let someone catch that they chose the wrong row in a list of similar companies.
 * A blank or missing name would make the prompt meaningless, so it falls back to wording that is
 * still true rather than rendering `Link this booking to ""?`.
 */
export function linkConfirmPrompt(partnerName: unknown): string {
  const name = typeof partnerName === "string" ? partnerName.trim() : "";
  const who = name ? `“${name}”` : "the partner you selected";
  return `Link this booking to ${who}? Invoices issued from now on will use ${name ? name + "’s" : "that partner’s"} number and details. This screen cannot change or remove the link afterwards.`;
}

/** The confirm button. Says what it does, not "OK". */
export const LINK_CONFIRM_ACTION = "Yes, link this partner";
/** The way out. */
export const LINK_CONFIRM_CANCEL = "Keep the typed name";

/**
 * May this partner be linked to this booking?
 *
 * ORDER MATTERS and is asserted in the tests. The role is answered FIRST, before anything about
 * the booking or the partner is considered, so a caller who may not link cannot use the shape of
 * the refusal to learn whether an id, a booking or an invoice exists.
 */
export function linkDecision(input: LinkInput): LinkDecision {
  if (!canLinkExistingBooking(input.role)) {
    return { ok: false, code: "NOT_PERMITTED", message: LINK_NOT_PERMITTED };
  }
  const partnerId = typeof input.partnerId === "string" ? input.partnerId.trim() : "";
  if (!partnerId) {
    return { ok: false, code: "NO_PARTNER_CHOSEN", message: LINK_NO_PARTNER_CHOSEN };
  }
  if (input.currentPartnerId != null && String(input.currentPartnerId).trim() !== "") {
    return { ok: false, code: "ALREADY_LINKED", message: LINK_ALREADY_LINKED };
  }
  const live = input.liveInvoice;
  if (live) {
    // Anything that is not a draft is a document someone outside KARVEN may already hold.
    // Deny-by-default on the status: an unrecognised future status is treated as issued, not as
    // a draft, because guessing "draft" would be the guess that rewrites a real invoice.
    if (live.status === "draft") {
      return { ok: false, code: "INVOICE_DRAFT", message: LINK_INVOICE_DRAFT };
    }
    return { ok: false, code: "INVOICE_SENT", message: LINK_INVOICE_SENT };
  }
  return { ok: true };
}

/** Should the link control be offered at all? The control is hidden for everyone who could not
 *  use it, and for bookings that are already linked — an operational repair tool has no reason to
 *  appear on a booking that is not broken. Hiding is NOT the enforcement; `linkDecision` and the
 *  0080 trigger are. */
export function showLinkControl(role: unknown, currentPartnerId: string | null): boolean {
  return canLinkExistingBooking(role)
    && (currentPartnerId == null || String(currentPartnerId).trim() === "");
}
