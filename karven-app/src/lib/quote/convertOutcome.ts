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

/** The three decisions `convertToReservation` can reach without throwing. */
export type ConvertQuotationResult =
  | { kind: "converted"; reservationId: string }
  | { kind: "already_converted"; code: string | null }
  | { kind: "not_convertible"; status: string };

export type ConvertQuotationKind = ConvertQuotationResult["kind"];

/** Every kind, in the order a reader meets them. Used to prove the mapping is total. */
export const CONVERT_QUOTATION_KINDS: readonly ConvertQuotationKind[] =
  Object.freeze(["converted", "already_converted", "not_convertible"] as const);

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

/** THE mapping, total over the union. A `default` branch is deliberately absent: a fourth kind must
 *  fail to compile here rather than fall through to a wrong sentence.
 *
 *  `successText` is the SCREEN's own success sentence, passed in rather than copied, so the
 *  quotations list keeps sole ownership of its wording — the same shape PFR-E1-D used for the
 *  cost table's verify sentence. */
export function convertQuotationMessage(result: ConvertQuotationResult, successText: string): string {
  switch (result.kind) {
    case "converted": return successText;
    case "already_converted": return alreadyConvertedText(result.code);
    case "not_convertible": return notConvertibleText(result.status);
  }
}

/** Did this answer put a reservation on the record? Only `converted` ever did. */
export function convertedReservationId(result: ConvertQuotationResult): string | null {
  return result.kind === "converted" ? result.reservationId : null;
}
