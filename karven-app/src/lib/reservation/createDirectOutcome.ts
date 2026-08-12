// PFR-CD1 — WHAT CREATING A DIRECT RESERVATION DECIDED, AND THE ONE SENTENCE AND TONE FOR IT.
//
// The third and last raw path on the direct-reservation line. PR #144 took `Discard draft`,
// PR #145 took `Finalize reservation`, and this takes the form that starts them both:
// `createDirectReservation` reported nine authored refusals by throwing, plus one bare
// `error.message` from the insert, and `NewDirectReservationForm` ended
// `catch (e) { setErr(e instanceof Error ? e.message : String(e)) }` — raw.
//
// TWO THINGS AN HONEST HEADER HAS TO SAY ABOUT THIS ONE.
//
// FIRST: the client mirror already catches most of these. `validateDirectCreate` (lib/reservation/
// directUi) checks partner-or-company, dates, date order, pax and currency BEFORE the action is
// called, and prints its own authored sentence. So the SERVER's copies of those rules are
// defence-in-depth — reachable by a tampered payload or by the mirror drifting away from the
// server, and almost never in a day's work. They are worth fixing anyway (a refusal an operator
// cannot read is a support call either way), but this module does not pretend they were the
// everyday defect. The everyday defect is the last two: a database refusal, and a lost answer.
//
// SECOND: the action could CRASH, not merely mis-report. It ended `return res.id as string`, and
// `as string` is a lie the compiler cannot catch — if the insert reported success with no row
// back, that is a TypeError inside a server action, which is the digest again by another road.
// There is a typed "no answer" for it now instead of a throw.
//
// NO DRIFT BY CONSTRUCTION. The rules this action shares with the client mirror are spelled ONCE,
// in directUi, and the sentences below are BUILT from those constants rather than retyped beside
// them. A mirror and a server that agree by convention drift; ones that agree by concatenation
// cannot. `§coupling` in this module's test executes that claim.
//
// THE UNION CARRIES AN ID, and that is why it is its own union rather than a reuse of
// reservationWriteOutcome the way PFR-FD1 managed: a successful creation has to tell the form
// WHERE to go. That is the same reason PFR-DD1's discard kept its own (`offerCancel`), and the
// tone agreement between all four is asserted in the test rather than left to memory.
//
// PURE. No React, no I/O, no `next/*`.

import { databaseAnswered } from "../quote/convertOutcome";
import { type ScreenTone } from "../ui/saveOutcome";
import { DIRECT_COMPANY_NAME_REQUIRED, PARTNER_REQUIRED_FOR_DIRECT, DATES_REQUIRED_FOR_DIRECT,
  DATE_ORDER_FOR_DIRECT, PAX_REQUIRED_FOR_DIRECT } from "./directUi";
import { PARTNER_LINK_DENIED } from "../partner/catalogueAccess";

/** Every decision creating a direct reservation can reach without throwing. */
export type CreateDirectOutcome =
  | { kind: "created"; reservationId: string }
  | { kind: "refused"; message: string }
  | { kind: "unconfirmed"; message: string };

export type CreateDirectKind = CreateDirectOutcome["kind"];

/** Every kind, in the order a reader meets them. Used to prove the mappings are total. */
export const CREATE_DIRECT_KINDS: readonly CreateDirectKind[] =
  Object.freeze(["created", "refused", "unconfirmed"] as const);

export const createDirectCreated = (reservationId: string): CreateDirectOutcome =>
  ({ kind: "created", reservationId });
export const createDirectRefused = (message: string): CreateDirectOutcome =>
  ({ kind: "refused", message });
export const createDirectUnconfirmed = (message: string): CreateDirectOutcome =>
  ({ kind: "unconfirmed", message });

/** A returned value is only an outcome if it really is one — and a `created` is only a `created`
 *  if it carries a NON-EMPTY id. An empty one would send the form to `/reservations/`, which is
 *  the list: the operator would be told nothing went wrong and shown no reservation. */
export function isCreateDirectOutcome(value: unknown): value is CreateDirectOutcome {
  if (!value || typeof value !== "object") return false;
  const v = value as { kind?: unknown; reservationId?: unknown; message?: unknown };
  if (v.kind === "created") return typeof v.reservationId === "string" && v.reservationId.trim() !== "";
  if (v.kind === "refused" || v.kind === "unconfirmed") return typeof v.message === "string";
  return false;
}

/* ─────────────────────────────────────────────────────────────────────────────
   THE SENTENCES.
   The five rules the CLIENT MIRROR also enforces are built from the mirror's own constants and a
   tail. They therefore cannot drift from it, and an operator who trips the same rule twice — once
   in the browser, once on a tampered payload — reads the same words both times.
   ────────────────────────────────────────────────────────────────────────── */

/** The clause every refusal ends with: what state the world is in, and the one next move. */
const NOTHING_CREATED = " Nothing was created";

export const CREATE_PARTNER_REQUIRED =
  PARTNER_REQUIRED_FOR_DIRECT + NOTHING_CREATED + " — choose the partner and try again.";

export const CREATE_COMPANY_REQUIRED =
  DIRECT_COMPANY_NAME_REQUIRED + NOTHING_CREATED + " — type the company name and try again.";

export const CREATE_DATES_REQUIRED =
  DATES_REQUIRED_FOR_DIRECT + NOTHING_CREATED + " — set both dates and try again.";

export const CREATE_DATES_ORDER =
  DATE_ORDER_FOR_DIRECT + NOTHING_CREATED + " — correct the dates and try again.";

export const CREATE_PAX_REQUIRED =
  PAX_REQUIRED_FOR_DIRECT + NOTHING_CREATED + " — correct the pax and try again.";

/** PCL-01's own refusal, reused rather than restated. It already promises nothing it cannot
 *  deliver — its header explains at length why it does not offer "an Admin can link it later" —
 *  so the only thing added here is the state of the world. */
export const CREATE_PARTNER_LINK_DENIED = PARTNER_LINK_DENIED + NOTHING_CREATED + ".";

/* The rules below have NO mirror: the browser cannot check them, so these sentences are the only
   ones an operator will ever read for them. */

/** `actionContext` refuses deterministically and nothing is read or written. It does NOT guess
 *  which of its reasons fired — "not signed in", "no profile" and "no office assigned" have the
 *  same two next moves. */
export const CREATE_NOT_PERMITTED =
  "KARVEN could not confirm your account, so nothing was created. Sign in again — if it keeps "
  + "happening, ask your administrator.";

/** Authoring parity (S3/LEG-010): finance may edit money on a reservation, never author one. */
export const CREATE_FINANCE_READ_ONLY =
  "Finance cannot create a reservation, so nothing was created. Ask the office that will operate "
  + "this booking to create it.";

/** The chosen partner is not readable by this actor. The sentence says what to do and does NOT
 *  say whether the record exists — that is not this screen's business to reveal. */
export const CREATE_PARTNER_NOT_VISIBLE =
  "That partner is not one you can use, so nothing was created. Choose a partner from your own "
  + "office and try again.";

/** The chosen partner belongs to another office. Distinct from the one above on purpose: this one
 *  the operator can see and fix, and telling them "not visible" would be a lie. */
export const CREATE_PARTNER_OTHER_OFFICE =
  "That partner belongs to another office, so nothing was created. Choose a partner from your own "
  + "office and try again.";

/** The database ANSWERED and refused the insert. Safe to say nothing was created, because a
 *  Postgres or PostgREST code is proof the statement was processed and rejected. */
export const CREATE_WRITE_REFUSED =
  "KARVEN could not create this reservation, and nothing was created. Try again — if it keeps "
  + "happening, ask your administrator.";

/** No answer came back. The sentence that must NOT claim an outcome: a creation is not
 *  idempotent, so a second press could produce a DUPLICATE booking. "Go and look" is the only
 *  honest instruction, and it is the one that stops the duplicate. */
export const CREATE_WRITE_UNCONFIRMED =
  "KARVEN did not get an answer, so it cannot tell whether this reservation was created. Open the "
  + "reservations list and look for it before you try again.";

/** The insert reported success and no row came back. Before this slice that line was
 *  `return res.id as string`, which is a TypeError inside a server action — the digest again. The
 *  booking may well exist, so this is amber and says so. */
export const CREATE_NO_ID =
  "KARVEN created the reservation but could not open it, so it cannot tell you its number. Open "
  + "the reservations list and look for it before you try again.";

/** The browser's own last resort, for a request that never reached — or never left — the server.
 *  It exists so the form has something honest to print WITHOUT reading `.message` off anything. */
export const CREATE_ACTION_UNCONFIRMED =
  "KARVEN did not get an answer from the server, so it cannot tell whether this reservation was "
  + "created. Open the reservations list and look for it before you try again.";

/** Every sentence this module can put in front of an operator. Exported so the ban on database
 *  and framework text is executed over ALL of them, not over whichever ones a test listed. */
export const CREATE_SENTENCES: readonly string[] = Object.freeze([
  CREATE_PARTNER_REQUIRED, CREATE_COMPANY_REQUIRED, CREATE_DATES_REQUIRED, CREATE_DATES_ORDER,
  CREATE_PAX_REQUIRED, CREATE_PARTNER_LINK_DENIED, CREATE_NOT_PERMITTED, CREATE_FINANCE_READ_ONLY,
  CREATE_PARTNER_NOT_VISIBLE, CREATE_PARTNER_OTHER_OFFICE, CREATE_WRITE_REFUSED,
  CREATE_WRITE_UNCONFIRMED, CREATE_NO_ID, CREATE_ACTION_UNCONFIRMED,
]);

/** The five sentences that MUST keep quoting the client mirror, paired with the constant they
 *  quote. Exported so the coupling is executed rather than described. */
export const CREATE_MIRRORED: ReadonlyArray<readonly [string, string]> = Object.freeze([
  [CREATE_PARTNER_REQUIRED, PARTNER_REQUIRED_FOR_DIRECT],
  [CREATE_COMPANY_REQUIRED, DIRECT_COMPANY_NAME_REQUIRED],
  [CREATE_DATES_REQUIRED, DATES_REQUIRED_FOR_DIRECT],
  [CREATE_DATES_ORDER, DATE_ORDER_FOR_DIRECT],
  [CREATE_PAX_REQUIRED, PAX_REQUIRED_FOR_DIRECT],
] as const);

/* ─────────────────────────────────────────────────────────────────────────────
   THE CLASSIFIER AND THE REACTION.
   ────────────────────────────────────────────────────────────────────────── */

/** THE tone mapping, total over the union. A `default` branch is deliberately absent: a fourth
 *  kind must fail to compile here rather than silently render as a success. */
export function createDirectTone(outcome: CreateDirectOutcome): ScreenTone {
  switch (outcome.kind) {
    case "created": return "ok";
    case "refused": return "err";
    case "unconfirmed": return "warn";
  }
}

/** A failed INSERT, classified. `databaseAnswered` is the same rule PR #142..#145 use and it is
 *  imported rather than restated. The error object is read for its CODE and never for its
 *  MESSAGE — that is the door the raw PostgREST text and the framework digest both came through.
 *
 *  The unconfirmed side matters more here than anywhere else in this family: every other write on
 *  this line is idempotent or guarded, but pressing "Create reservation" twice makes TWO
 *  bookings. "Go and look first" is not politeness, it is the thing that prevents the duplicate. */
export function createDirectFailure(
  err: { code?: string | null } | null | undefined,
): CreateDirectOutcome {
  return databaseAnswered(err?.code)
    ? createDirectRefused(CREATE_WRITE_REFUSED)
    : createDirectUnconfirmed(CREATE_WRITE_UNCONFIRMED);
}

/** The whole of the form's decision after a create, as data. It never inspects an Error and never
 *  reads `.message` off anything.
 *
 *  `done` is TRUE only for a recognised `created` carrying a non-empty id. Anything else — a
 *  refusal, a lost answer, or a shape this module does not recognise — leaves the operator on the
 *  form with a sentence. That last case is not hypothetical: the action this replaced resolved
 *  with a bare string id, so a stale bundle handing one back must NOT be read as a success by a
 *  form that would then navigate to `/reservations/undefined`. */
export function createDirectReaction(result: unknown): {
  done: boolean; reservationId: string; message: string; tone: ScreenTone;
} {
  if (!isCreateDirectOutcome(result))
    return { done: false, reservationId: "", message: CREATE_ACTION_UNCONFIRMED, tone: "warn" };
  if (result.kind === "created")
    return { done: true, reservationId: result.reservationId, message: "", tone: "ok" };
  return { done: false, reservationId: "", message: result.message, tone: createDirectTone(result) };
}
