// PFR-AH2 — WHAT CONVERSION DECIDED, AND THE ONE SENTENCE FOR EACH ANSWER.
//
// THE DEFECT (production smoke, 2026-08-10). Converting an already-converted quotation from a
// stale tab did the right thing to the DATA — no second reservation, no duplicate holds, the
// unique index and the status guard both held — and then told the operator about it with a raw
// Next.js error page containing a `digest`. The write was safe; the REPORT was framework text.
//
// WHY MARKING THE THROW IS NOT ENOUGH, and this is the whole reason for this module. The project
// already has `refuse()` (lib/ui/saveOutcome), which prefixes a deliberate refusal so the browser
// can tell a decision apart from a lost answer. It does not survive here: a sentence THROWN from a
// server action is replaced by Next in a production build with a generic message plus a digest, so
// the marker never arrives. holdActions learned this the hard way in A-008 and fixed it the only
// way that works — the outcome is RETURNED, not thrown. PFR-E1-C and PFR-E1-D then did the same
// for the two seeders. This is the same cure applied to conversion.
//
// THREE ANSWERS:
//   converted        a reservation was created; `reservationId` is it.
//   already_converted  the quotation is already Won. Nothing was created, and that is correct.
//                    `code` is the existing reservation's number when it is visible to this user,
//                    and null when RLS hides it — the sentence must work either way.
//   not_convertible  the quotation is in a state conversion does not accept (today: `lost`).
//
// EXPECTED refusals only. A dropped connection or a database fault is NOT one of these — those
// still fail through the existing app conventions, because inventing a fourth kind for them would
// be exactly the "we decided no" claim that this project spends its refusal marker avoiding.
//
// THE STATUS IS NEVER ECHOED RAW. `not_convertible` carries the status, but the sentence renders it
// through a fixed label table with a generic fallback, so no database value can reach an operator's
// screen through this path even if a new status appears.
//
// PURE. No React, no imports, no I/O. The server builds these values; the client reads them.

// PFR-AH3 — the four remaining throw/digest paths joined the union.
//
// PFR-AH2 converted the two EXPECTED business refusals. Four older throws stayed, and each could
// still put a Next.js failure page in front of an operator: the quotation read, the stop-sale
// guard, a non-23505 insert error, and the "mark the quotation Won" update. Two of them also threw
// `error.message` RAW, so PostgREST text could reach the screen directly.
//
// THE HARD ONE IS THE INSERT, and it is why this file now classifies instead of just wording.
// supabase-js reports a constraint violation and a dropped connection in the SAME `error` field, so
// "we got an error" says nothing about whether the row exists. Only the CODE separates them:
//   · a code present  → the database answered, and its answer was no → nothing was written.
//   · no code at all  → we never got an answer → the row MAY exist.
// Saying "nothing was created" in the second case is the exact false-refusal this project has been
// hunting since W3-002: the operator believes it failed, presses convert again, and now there are
// two bookings. `creation_unconfirmed` exists so that sentence is never told.
//
// THE WON UPDATE IS NOT A FAILURE OF THE CONVERSION. By the time it runs, the reservation IS on the
// record. Reporting that as "conversion failed" would be a lie in the most expensive direction —
// the operator would convert again. It gets its own kind, it names the reservation, and it says the
// quotation may still look unconverted until refreshed.

/** Every decision `convertToReservation` can reach without throwing. */
export type ConvertQuotationResult =
  /** REVISOR MINOR-2 (PR #141). `costLinesDrafted` is true ONLY when the drafter answered `seeded`
   *  — that is, when rows are provably on the reservation. It is false for every other outcome of
   *  that fail-safe step, including the one that matters: money RLS (0055/0074) allows a cost-line
   *  insert only for admin/master/finance or while the tour has not started, so a Supervisor
   *  converting a tour that starts today is REFUSED, the wrapper swallows it exactly as designed,
   *  and the conversion still succeeds. What must not survive that is a success sentence promising
   *  cost lines the operator will not find. The permission rule itself is untouched — this field
   *  reports it, it does not relax it. */
  | { kind: "converted"; reservationId: string; costLinesDrafted: boolean }
  | { kind: "already_converted"; code: string | null }
  | { kind: "not_convertible"; status: string }
  /** The quotation itself could not be read. No write was attempted. */
  | { kind: "quotation_unreadable" }
  /** A stopped night is in the snapshot. Selling it is refused; nothing was written. */
  | { kind: "stop_sale" }
  /** The database ANSWERED and refused the insert. Nothing was written — proven, not assumed. */
  | { kind: "not_created" }
  /** No answer came back from the insert. The reservation may or may not exist. NEVER claim it
   *  does not: this is the branch that turns into a duplicate booking if worded as a refusal. */
  | { kind: "creation_unconfirmed" }
  /** The reservation WAS created, but the quotation could not be marked Won. */
  | { kind: "converted_not_marked_won"; code: string };

export type ConvertQuotationKind = ConvertQuotationResult["kind"];

/** Every kind, in the order a reader meets them. Used to prove the mapping is total. */
export const CONVERT_QUOTATION_KINDS: readonly ConvertQuotationKind[] =
  Object.freeze([
    "converted", "already_converted", "not_convertible", "quotation_unreadable",
    "stop_sale", "not_created", "creation_unconfirmed", "converted_not_marked_won",
  ] as const);

/** Did the database DECIDE, or did we simply never hear back?
 *
 *  A PostgreSQL SQLSTATE ("23505", "42501", …) or a PostgREST code ("PGRST116") is proof the
 *  server processed the statement and answered. Its absence is proof of nothing, so it must be
 *  read as "unknown" rather than "failed". Pure and exported so the rule is executed in tests
 *  rather than trusted in a server file no test can import. */
export function databaseAnswered(code: unknown): boolean {
  return typeof code === "string" && code.trim() !== "";
}

/** Operator-facing names for the states conversion refuses. Anything not listed renders through
 *  the generic fallback below rather than reaching the screen as a database value. */
const STATUS_LABEL: Readonly<Record<string, string>> = Object.freeze({
  won: "already won", lost: "lost", expired: "expired",
});

/** The quotation is already Won. Names the reservation when the operator may see it, and says
 *  plainly that nothing was created — the stale tab's whole confusion is "did I just double it?". */
export function alreadyConvertedText(code: string | null): string {
  return code
    ? `This quotation has already been converted to reservation ${code}. Nothing new was created — open that reservation to carry on.`
    : "This quotation has already been converted to a reservation. Nothing new was created — refresh this page to see it.";
}

/** A state conversion does not accept. Today only `lost` reaches here. */
export function notConvertibleText(status: string): string {
  const label = STATUS_LABEL[String(status ?? "").trim().toLowerCase()];
  return label
    ? `This quotation is marked ${label} and can no longer be converted. Nothing was created.`
    : "This quotation can no longer be converted. Nothing was created — refresh this page to see its current state.";
}

/* ---- PFR-AH3 sentences. Each says WHAT HAPPENED, whether anything was written, and the one
 *      next move. None of them names a table, a code, a policy or a framework. ---- */

/** The quotation could not be read. No write was attempted, so "nothing was created" is provable
 *  here — a read cannot have created a booking. */
export const CONVERT_QUOTATION_UNREADABLE =
  "KARVEN could not open this quotation, so nothing was created. Refresh the page and try again — "
  + "if it keeps happening, ask your administrator to check your access to it.";

/** A stopped night. The authored wording PFR-AH2 left thrown, now returned. */
export const CONVERT_STOP_SALE =
  "This quotation has a stop-sale night, so it was not converted and nothing was created. "
  + "Resolve the stopped night in the quotation first, then convert it.";

/** The database ANSWERED and refused. Safe to say nothing exists, because it told us so. */
export const CONVERT_NOT_CREATED =
  "KARVEN could not create the reservation, and nothing was created. Check the quotation and try "
  + "again, or ask your administrator.";

/** No answer came back. The one sentence in this file that must NOT claim an outcome — and the
 *  reason `databaseAnswered` exists. It names the safe move (go and look) instead of "try again",
 *  because trying again is precisely how the second booking appears. */
export const CONVERT_CREATION_UNCONFIRMED =
  "KARVEN did not get an answer, so it cannot tell whether the reservation was created. Open "
  + "Reservations and look for this booking BEFORE converting again — converting twice can create "
  + "two bookings.";

/** The reservation exists; only the quotation's own status did not move. Names the booking so the
 *  operator can see it is real, and never suggests converting again.
 *
 *  IT MUST NOT OFFER A MANUAL "set it to Won" — that instruction was here and it was impossible.
 *  `Q_NEXT` in lib/quote/status.ts lists no source status with `won` as a target ("won is reached
 *  only via convert, not manual"), so the status dropdown never offers Won and
 *  `isValidQuotationTransition` rejects a forced call. Telling an operator to do it would send them
 *  hunting for a control that does not exist — the same defect class as the archived-adjustment
 *  sentence CC-26 had to rewrite. The honest next step is an Admin review. */
export function convertedNotMarkedWonText(code: string): string {
  return `Reservation ${code} was created, but this quotation could not be marked as Won. `
    + "The booking is real — refresh this page. If the quotation still does not show as Won, "
    + "ask your Admin to review its status. Do not convert it again.";
}

/** THE SCREEN'S TWO SUCCESS SENTENCES. Both still belong to the quotations list and are passed in
 *  rather than copied here — the same shape PFR-E1-D used for the cost table's verify sentence.
 *
 *  WHY TWO (Revisor MINOR-2, PR #141). Conversion drafts the hotel cost lines as a FAIL-SAFE step:
 *  it is wrapped, its failure is swallowed, and the booking is committed either way. A single
 *  success sentence therefore had to be either a claim that is sometimes false, or so vague it
 *  told the operator nothing. Two sentences let it be neither — the drafted one may name the rows
 *  because the server watched them land, and the other names the recovery instead of pretending.
 *
 *  It is an OBJECT and not an optional second string on purpose: a caller who forgets the second
 *  sentence must fail to compile, rather than quietly reinstate the one-claim-fits-all defect. */
export interface ConvertSuccessText {
  /** Printed only when the server CONFIRMED the cost lines were written. */
  readonly withCostLines: string;
  /** Printed whenever it did not, or could not tell. Must never claim cost lines exist. */
  readonly withoutCostLines: string;
}

/** THE mapping, total over the union. A `default` branch is deliberately absent: a new kind must
 *  fail to compile here rather than fall through to a wrong sentence. */
export function convertQuotationMessage(result: ConvertQuotationResult, success: ConvertSuccessText): string {
  switch (result.kind) {
    case "converted": return result.costLinesDrafted ? success.withCostLines : success.withoutCostLines;
    case "already_converted": return alreadyConvertedText(result.code);
    case "not_convertible": return notConvertibleText(result.status);
    case "quotation_unreadable": return CONVERT_QUOTATION_UNREADABLE;
    case "stop_sale": return CONVERT_STOP_SALE;
    case "not_created": return CONVERT_NOT_CREATED;
    case "creation_unconfirmed": return CONVERT_CREATION_UNCONFIRMED;
    case "converted_not_marked_won": return convertedNotMarkedWonText(result.code);
  }
}

/** Kinds after which a reservation is known or suspected to exist. The screen must never invite a
 *  retry for these, and the server must never treat them as "nothing happened". */
export function mayHaveCreatedReservation(result: ConvertQuotationResult): boolean {
  return result.kind === "converted"
    || result.kind === "creation_unconfirmed"
    || result.kind === "converted_not_marked_won";
}

/** Did this answer put a reservation on the record? Only `converted` ever did. */
export function convertedReservationId(result: ConvertQuotationResult): string | null {
  return result.kind === "converted" ? result.reservationId : null;
}

/** May this answer say the hotel cost lines exist? Only a `converted` answer that watched them
 *  land. `converted_not_marked_won` returns false and must: that path returns before either
 *  seeder, so there are no drafted rows on it at all. */
export function convertedCostLinesDrafted(result: ConvertQuotationResult): boolean {
  return result.kind === "converted" && result.costLinesDrafted;
}
