// W3-002 / W3-004-A — what actually happened to a save?
//
// Both tickets are the same shape. The write COMMITTED, and then the RESPONSE died on the way
// back: a heavy `revalidatePath` re-render timed out, the edge returned 503, the socket dropped.
// The screen read that thrown error as "failed", the operator pressed save again, and a second
// quotation version / a second reservation service line appeared. The failure was false and the
// duplicate was real.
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

/** Marker the server actions put in front of a refusal they DECIDED.
 *  Its presence proves two things at once: the request reached the server, and the server chose
 *  not to write. Anything without it — a 503 from a revalidate, a dropped socket, a masked
 *  framework error — is by definition not a decision, and therefore not a refusal. */
export const REFUSAL_MARKER = "KARVEN_REFUSED:";

/** Server side: mark a deliberate refusal so the browser can tell it apart from a lost answer. */
export function refuse(message: string): string {
  return `${REFUSAL_MARKER} ${message}`;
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
  "does not exist",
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
 *  It must do three things — say we do not know, say what to do, and say why pressing the
 *  button again is not free. "Try again" on its own is how the duplicate gets created. */
export const UNCONFIRMED_SERVICE_LINE =
  "The server did not confirm this save, so it may already be on the reservation. The list has been refreshed — check it before you press save again, because saving twice can create a second line.";

/** Browser side: the same, for a quotation save / new version. There is no auto-refresh here and
 *  the screen deliberately does NOT navigate away, so the operator is told where to look. */
export const UNCONFIRMED_QUOTATION_SAVE =
  "The server did not confirm this save, so the quotation may already be saved. Open Quotations in another tab and check the list before you press save again, because saving twice can create two versions.";
