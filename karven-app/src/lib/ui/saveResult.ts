// A-008 TRANSPORT FIX 1 — a DECIDED refusal travels as a RETURN VALUE, never as a throw.
//
// THE DEFECT THIS EXISTS TO REMOVE. `saveOutcome.ts` marks a deliberate refusal with
// `KARVEN_REFUSED:` so the browser can tell "the server decided no" apart from "the answer was
// lost". That marker only works if the sentence carrying it survives the trip. It does not. In a
// PRODUCTION build Next replaces a THROWN server-action message with a fixed generic sentence plus
// a digest — `app-page.runtime.prod.js` ships only the masking resolver, and the dev-only
// message-revival path is absent from it, so there is no code path in a production build that can
// rebuild the original text. The marker is therefore gone by the time `classifySaveError` looks for
// it, every decided refusal classifies `unconfirmed`, and `wrapMoney` paints it AMBER.
//
// That is not a cosmetic slip. Amber says "this MAY already be on the record — go and check". Said
// over a refusal the database actually rolled back, or over a permission check that ran BEFORE any
// insert, it is a false statement about money: it sends an operator hunting for a row that cannot
// exist, and it is the same sentence they are taught to trust when a row really might.
//
// WHY A RETURN VALUE FIXES IT. A returned value is ordinary serialized data. Next does not rewrite
// it, so the authored sentence arrives intact and the CALLER decides the tone with no string
// matching across the boundary. The repo already proved this shape works: `headerActions`,
// `dayActions` and `addHold` all return, and `assignmentActions.ts` has carried an owner-reviewed
// `{ ok, data } | { ok, code, message }` result across nine actions since CORE-3A.
//
// WHAT DELIBERATELY STILL THROWS. A LOST ANSWER — a driver error with no SQLSTATE, meaning the
// write may or may not have landed. Masking is harmless there precisely because amber is already
// the correct default for it, so those paths keep throwing UNMARKED and keep reading amber.
//
// SCOPE. Extracted here because two modules need it in this slice (paymentActions, guideCashActions)
// and a private copy in each would drift. Nothing else is refactored onto it in this PR — the other
// 39 thrown-marker sites (serviceLineActions, costActions, quote/actions) have the same defect and
// get their own focused slices. This file is PURE: no React, no DB, no server runtime.

/** Why the server said no. Stable, non-leaking, and never raw driver text — the operator-facing
 *  wording lives in `message`, authored by the action that refused. */
export type SaveRefusalCode =
  /** The request never made sense — caught before anything was read or written. */
  | "INVALID_INPUT"
  /** The row could not be read, so the write was never attempted. */
  | "READ_FAILED"
  /** An authorization/phase guard refused BEFORE the write. Nothing was attempted. */
  | "NOT_PERMITTED"
  /** The database DECIDED against the write and rolled back — a real SQLSTATE came back. */
  | "WRITE_REFUSED";

/** The result of a save that can refuse. `ok: false` is a DECISION — the caller may state plainly
 *  that nothing was written. A lost answer is NOT modelled here: it is thrown, because "we do not
 *  know" is not a decision and must not be reported as one. */
export type SaveResult<T = undefined> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly code: SaveRefusalCode; readonly message: string };

/** The write happened. */
export function saved<T>(data: T): SaveResult<T> {
  return { ok: true, data };
}

/** The server decided against the write. `message` is an AUTHORED operator sentence — never a
 *  driver message, and never marked: the marker is a transport detail of the throwing path, and
 *  putting one here would print literally on any screen that renders `message` directly. */
export function refused(code: SaveRefusalCode, message: string): SaveResult<never> {
  return { ok: false, code, message };
}

/* ── A-008 MONEY-02 ADDITIONS ─────────────────────────────────────────────────────────────── */

/** Build a refusal, typed as the refusal ARM rather than as the whole union.
 *
 *  `refused()` above is declared `SaveResult<never>`, whose ok-true arm is uninhabitable in
 *  practice but is not eliminated by the compiler — so a guard helper that returns it cannot be
 *  narrowed by its caller, and `if (!x.ok) return x;` does not type-check. This is the same
 *  value, typed so that it does. */
export function deny(code: SaveRefusalCode, message: string): Extract<SaveResult<never>, { ok: false }> {
  return { ok: false, code, message };
}

/** Is this actually one of our results?
 *
 *  A TOTAL guard, in the shape PR #165 established for the Team screen. It exists because the
 *  alternative is worse than it looks: a caller that writes `if (!res.ok) …` reads `undefined.ok`
 *  when an action answers with nothing, and a caller that writes `if (res.ok === false) …` reads a
 *  malformed answer as SUCCESS. On a money screen the second one is a silent lie — it clears the
 *  editor and says "saved" over a write that may never have happened.
 *
 *  Anything unrecognised is NOT a decision. The caller must treat it as a lost answer and say
 *  amber, which is the only honest thing to say about a shape we do not understand. */
export function isSaveResult(value: unknown): value is SaveResult<unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const ok = (value as { ok?: unknown }).ok;
  if (ok === true) return true;
  if (ok !== false) return false;
  const { code, message } = value as { code?: unknown; message?: unknown };
  return typeof code === "string" && code.length > 0
    && typeof message === "string" && message.trim().length > 0;
}
