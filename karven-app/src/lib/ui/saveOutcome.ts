// W3-002 / W3-004-A — what actually happened to a save?
//
// Both tickets are the same shape. The write COMMITTED, and then the RESPONSE died on the way
// back. The screen read that thrown error as "failed", the operator pressed save again, and a
// second quotation version / a second reservation service line appeared. The failure was false
// and the duplicate was real.
//
// DIAGNOSIS (corrected, and this module claims nothing more): heavy `force-dynamic` route
// renders are the likely root cause of the 503s themselves. `revalidatePath` is not that cause —
// it is a COUPLING that ties a successful write to one of those fragile renders inside the same
// response, and so amplifies the failure into a false "save failed". This slice does NOT fix the
// 503. It makes the outcome honest, and where it is safe it decouples a committed write from a
// route refresh it never needed. Route-lightening is a later slice.
//
// Two tones cannot describe that, so the vocabulary here has THREE states:
//   saved        the server answered; the write is on the record.
//   refused      the server DECIDED against it; nothing was written; correct it and try again.
//   unconfirmed  no usable answer came back. It MAY already be on the record. Refresh, look,
//                and only then decide — pressing save again can duplicate money.
//
// `unconfirmed` is the DEFAULT, deliberately. Misreading a refusal as unconfirmed costs the
// operator one refresh. Misreading an unconfirmed as a refusal puts a second money row on a
// reservation. The cheap mistake is the one we choose.
//
// This slice makes the FEEDBACK honest. It does NOT make retry safe — there is still no
// idempotency key on the service-line RPC and no uniqueness constraint on a quotation version.
// That is future migration work AFTER 0079/0080 (both reserved for reservation-hold work);
// its number is TBD and must not be pre-assigned here.
//
// Companion to the existing hold pattern: `SAVED_BUT` (ReservationDetailClient + holdGuards)
// covers the case where the SERVER can still tell us "it landed, but the follow-up failed".
// This module covers the case it cannot reach — when the answer itself never arrives.
//
// PURE: no React, no DB, no server runtime. Tested in saveOutcome.test.ts.

export type SaveOutcome = "saved" | "refused" | "unconfirmed";

/** PFR-AH4 — THE THREE TONES, named once for the whole app.
 *
 *  Every write screen in KARVEN had already invented this same triple privately: QuoteClient's
 *  `savedTone`, MultiQuoteClient's `msgErr` boolean, the reservation panel's wrapMoney colours.
 *  The quotations LIST had invented none of them, and rendered a refusal and a success in the
 *  same neutral white box — which is how "nothing was changed" came to look exactly like
 *  "Status → Sent" on the screen where an operator moves a dozen quotations in a row.
 *
 *  Naming the vocabulary here, next to the three OUTCOMES it renders, is what stops the fourth
 *  screen from inventing a fourth spelling of the same idea:
 *    ok    the server answered and it is done.
 *    warn  something needs a human's attention — including "we do not know", which is the one
 *          state that must never be painted as either done or failed.
 *    err   the server DECIDED against it, and nothing was written. */
export type ScreenTone = "ok" | "warn" | "err";

/** One thing to render: the sentence and its tone, together. They travel as ONE value on purpose —
 *  a refusal painted like a success is the defect this vocabulary exists to close, and two
 *  independent variables are exactly how a caller lets them drift apart. */
export interface ScreenMessage {
  readonly text: string;
  readonly tone: ScreenTone;
}

/** Marker the server actions put in front of a refusal they DECIDED.
 *  Its presence proves two things at once: the request reached the server, and the server chose
 *  not to write. Anything without it — a 503 from a revalidate, a dropped socket, a masked
 *  framework error — is by definition not a decision, and therefore not a refusal. */
export const REFUSAL_MARKER = "KARVEN_REFUSED:";

/** Server side: mark a deliberate refusal so the browser can tell it apart from a lost answer.
 *  Idempotent — an already-marked sentence passes through untouched, so a guard may be wrapped
 *  again by a caller re-throwing it without producing a doubled marker. */
export function refuse(message: string): string {
  const text = String(message ?? "").trimStart();
  return text.startsWith(REFUSAL_MARKER) ? text : `${REFUSAL_MARKER} ${message}`;
}

/** Server side: re-throw a guard raised by SHARED code (actionContext, assertCanApproveSaleRanges)
 *  as a marked refusal — locally, in the save path that cares.
 *  Marking those helpers at their own definition would put the marker in front of every other
 *  screen in the app, most of which print `e.message` raw and would show it to an operator.
 *  Wrapping at the call site keeps the blast radius to the two save paths this slice owns. */
export function asRefusal(err: unknown): Error {
  return new Error(refuse(err instanceof Error ? err.message : String(err ?? "")));
}

function errorText(err: unknown): string {
  if (err instanceof Error) return err.message ?? "";
  if (typeof err === "string") return err;
  return "";
}

/** Fragments only Postgres/PostgREST writes. An operator can do nothing with any of them, and
 *  several name internal objects. Messages our own migrations `raise` are operator sentences and
 *  are deliberately NOT in this list — those stay visible, because they say what to fix. */
const DB_INTERNAL_SIGNS = [
  // PostgreSQL server text
  "violates row-level security policy",
  "duplicate key value violates",
  "violates foreign key constraint",
  "violates check constraint",
  "violates not-null constraint",
  "null value in column",
  "invalid input syntax for",
  "permission denied for",
  "could not serialize access",
  "deadlock detected",
  "syntax error at or near",
  // "does not exist" alone is too broad — our own migrations raise sentences like
  // "PARTNER_NOT_FOUND: partner does not exist in this tenant", which an operator CAN act on.
  // Only the quoted-identifier forms name an internal object.
  'relation "',
  'column "',
  "function public.",
  // PostgREST text. The code (PGRST116/202/…) lives in `error.code`, never in `error.message`,
  // so matching on "pgrst" alone would have caught nothing real — these are the actual sentences.
  "in the schema cache",
  "could not find the function",
  "json object requested",
  "cannot coerce the result",
  "rows returned",
  "pgrst",
  "jwt",
];

export function isDatabaseInternalMessage(message: unknown): boolean {
  const low = String(message ?? "").toLowerCase();
  return DB_INTERNAL_SIGNS.some((s) => low.includes(s));
}

/** The operator-facing text for a refusal whose cause came from the database.
 *  Never returns raw Postgres text: it names no table, column, constraint or policy. */
export const DB_REFUSAL_TEXT =
  "KARVEN could not save this. Nothing was written. Check the values and try again, or ask your administrator.";

/** Server side: turn a database error into something an operator can read, while keeping our own
 *  authored guard sentences intact. */
export function safeDatabaseMessage(message: unknown): string {
  const text = String(message ?? "").trim();
  if (!text || isDatabaseInternalMessage(text)) return DB_REFUSAL_TEXT;
  return text;
}

/** Browser side: refused, or unconfirmed? Never guesses "saved". */
export function classifySaveError(err: unknown): Exclude<SaveOutcome, "saved"> {
  return errorText(err).trimStart().startsWith(REFUSAL_MARKER) ? "refused" : "unconfirmed";
}

/** Browser side: the sentence to show for a REFUSAL, with the marker stripped.
 *  Falls back to the neutral database sentence rather than echoing anything unrecognised. */
export function refusalMessage(err: unknown): string {
  const text = errorText(err).trimStart();
  if (!text.startsWith(REFUSAL_MARKER)) return DB_REFUSAL_TEXT;
  const body = text.slice(REFUSAL_MARKER.length).trim();
  if (!body || isDatabaseInternalMessage(body)) return DB_REFUSAL_TEXT;
  return body;
}

/** Browser side: the sentence for an UNCONFIRMED save on a reservation service line.
 *  It must do three things — say we do not know, say what to CHECK, and say why pressing the
 *  button again is not free. Bare "try again" is how the duplicate gets created.
 *
 *  It deliberately does NOT say "the list has been refreshed". The panel does ask for a refresh,
 *  but the refresh reads the same heavy route whose render is the suspected root cause — so
 *  promising it succeeded would be the same false confidence in a new place. The operator is
 *  told to check the record, not told that the screen is already correct. */
export const UNCONFIRMED_SERVICE_LINE =
  "The save may have completed — this service may already be on the reservation. Check the Services list above before you press Add again, because pressing twice can create a second service.";

/** Browser side: the same, for a quotation save / new version. The builder deliberately does NOT
 *  navigate away, so the operator is told where to look without losing their work. */
export const UNCONFIRMED_QUOTATION_SAVE =
  "The save may have completed — the quotation may already exist. Open Quotations in another tab and check the list before you press Save again, because pressing twice can create two rows in the list.";

/** …and for a TEMPLATE save. A separate sentence on purpose: a template does not live in the
 *  quotations list, so reusing the quotation wording would send the operator to the wrong screen
 *  to look for the wrong object — and "go and check" is the whole value of amber. */
export const UNCONFIRMED_TEMPLATE_SAVE =
  "The save may have completed — the template may already exist. Open Templates in another tab and check the list before you press Save again, because pressing twice can create two template versions.";

/** PFR-AH4 — …and for SAVING THE PARTNER'S DEFAULT PAX TIERS from the quotation builder. That
 *  button is on the quote screen but calls a PARTNER action, and its catch was the last place on
 *  either quotation screen that still printed `e.message` raw. In production that text is Next's
 *  generic page sentence plus a digest; before this it was whatever Postgres said.
 *
 *  A separate sentence, for the same reason the template one is separate: a partner default does
 *  not live on this screen, so it names where to go and look. It also names the role rule, because
 *  the single most common cause of a refusal here is that the operator is neither an Admin nor the
 *  office-tree Master — and the partner action does not mark its refusals, so that sentence cannot
 *  reach the browser on its own. */
export const UNCONFIRMED_PARTNER_TIERS =
  "KARVEN could not confirm whether the partner's default tiers were saved. Open the partner and "
  + "check its default tiers before saving again — and note that only an Admin or the office-tree "
  + "Master may change them.";

/** The line that sits under a SUCCESS on the direct-services panel.
 *  W3-004's documented production repro is not a false failure at all — it is a false
 *  CONFIRMATION: the action resolved, "Service added." appeared, and the screen refresh that
 *  should have shown the new row failed on its own leg, leaving a green message above a table
 *  that does not contain the service. The operator pressed Add again. `router.refresh()` reports
 *  nothing back, so the panel cannot detect that; what it can do is stop the green line from
 *  implying the list below is proof, and name the safe move (reload, not re-add). */
export const SAVED_BUT_VERIFY_LIST =
  "If you do not see it in the list above, reload the page — do not add it again.";
