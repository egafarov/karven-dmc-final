// QUOTESALESDOC01 — WHAT THE SALES ITINERARY SAYS WHEN IT REFUSES TO BE A DOCUMENT.
//
// THE RISK THIS EXISTS FOR. PR #201 closed the three WRITE paths a quotation with an unpriced
// hotel night could leave the desk through: the pipeline's Send, the conversion, and saving it as
// Sent. None of them is the only way an offer reaches a partner. The Sales Itinerary is a branded,
// printable, partner-facing document — it can be printed, exported to PDF by the browser,
// screenshotted, or simply shown on a screen in a meeting — and it is reachable by URL for any
// quotation the operator may read, whatever its status.
//
// An unpriced night contributes ZERO to the frozen `results` the document prints. So the document
// did not merely look unfinished: it printed a REAL, LOWER, plausible price under our own logo.
// Showing it with a small warning beside it is not safe enough, because the part that leaves the
// building is the part with the price on it. The page therefore refuses to render the document at
// all — no branding, no price table, no totals, no print control.
//
// THIS MODULE OWNS THE WORDS AND THE WAY BACK, and nothing else. The RULE stays where PR #201 put
// it (`snapshotHasUnpricedNights` over `isUnpricedNightRow`), which is why nothing here decides
// anything: a second opinion about what "unpriced" means is exactly what that slice removed.
//
// The first sentence is deliberately the SAME sentence the send, convert and save refusals open
// with — an operator who meets this on a fourth control must not have to work out whether it is a
// fourth problem. Only the instruction differs, because the action being refused differs.
// The sentences are held together by an executed test, never by a shared constant: lib/quote/
// convertOutcome is pinned to a single type-only import, and one shared string would spend that.

/** The heading. Says the DOCUMENT is not ready — not that the quotation is broken, and not that
 *  the operator did something wrong. The quotation is fine; it is simply not finished. */
export const SALES_ITINERARY_UNPRICED_TITLE = "Sales itinerary is not ready";

/** The reason and the one next move, in the operator's language. It names the document rather than
 *  the storage, because "snapshot" and "night row" are not words an operator has to learn. */
export const SALES_ITINERARY_UNPRICED_BODY =
  "This quotation has unpriced hotel nights. Price every night before generating a partner-facing sales itinerary.";

/** The pipeline. */
export const SALES_ITINERARY_LIST_HREF = "/quotations";

/** THE editable quotation — the route the Quotation Pipeline itself uses to reopen a row in the
 *  builder (`/quote?from=<id>`), not a route invented for this panel. A refusal that points at a
 *  screen which does not exist is worse than no refusal at all: it costs the operator the time to
 *  discover that too. The id is encoded because it lands in a query string. */
export const salesItineraryEditHref = (quotationId: string): string =>
  `/quote?from=${encodeURIComponent(quotationId)}`;
