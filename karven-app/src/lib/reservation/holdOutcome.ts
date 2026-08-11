// A-008 HOLD TRANSPORT — what happened to a hold write, said in data instead of in an exception.
//
// THE DEFECT. `recomputeOptionRelease` runs AFTER the hold itself has COMMITTED — server actions
// are not transactional — so when it fails the hold IS on the record and only the reservation's
// option-release deadline is stale. PRs #110/#111 said exactly that, in the one sentence an
// operator is told to trust: "The hold was saved, but the reservation option-release deadline could
// not be updated…". It was THROWN, and `ReservationDetailClient.wrap` picked the amber tone by
// matching its prefix — `landed = m.startsWith(SAVED_BUT)`.
//
// That match cannot succeed in production. Next replaces a THROWN server-action message with a
// fixed generic sentence plus a digest (`app-page.runtime.prod.js` ships only the masking
// resolver), so `m` is never the authored sentence, `landed` is false, and a hold that genuinely
// saved is reported as a RED failure — which is precisely how an operator is taught to add it a
// second time, onto a table with no unique constraint. The message existed to prevent that exact
// duplicate and, in production, delivered it instead.
//
// THE FIX. A returned value is ordinary serialized data; Next does not rewrite it. So the outcome
// travels as data and the CALLER picks the tone with no string matching across the boundary.
//
// WHY NOT `SaveResult` (lib/ui/saveResult.ts, PR #116). That type models a two-way decision:
// `ok: true` OR a refusal. It has no room for "the write landed AND something after it did not",
// which is the whole subject here — squeezing it in as `ok: true` with a message would make the
// one case that must never be missed indistinguishable from a clean success at the type level.
// A hold write has THREE outcomes and they must not collapse, so they are three named variants:
//
//   saved        the hold is on the record and the deadline is current. Silent success.
//   saved_but    the hold IS on the record; the follow-up recompute failed. AMBER, and the caller
//                may reset its form exactly as for a success, because the write landed.
//   unconfirmed  the database never answered the hold write itself. It MAY or may not be there.
//                AMBER, and the caller must NOT reset — the typed values are the only copy.
//
//   refused      the server DECIDED against the write. Nothing is on the record. RED, and the
//                caller must put the last stored value back in the box.
//
// HHR-01 — `refused` was deliberately absent from this type, on the reasoning quoted in the line
// this replaces: "those still THROW, and `wrap` still paints any throw red". That reasoning was
// already refuted by the paragraph four lines above it, and the alpha caught the contradiction in
// the field: a THROWN sentence does not reach a production operator AT ALL. Next replaces it with
// a generic error plus a digest and answers the action call with HTTP 500, so the whole hold row —
// the Confirmed tick most visibly — met a framework failure page instead of the authored refusal
// the guards had carefully worded. The same mechanism that forced `saved_but` and `unconfirmed` to
// travel as data forces this one; there was never a reason for the refusal to be the exception.
//
// It is a SEPARATE kind, not a message flag, because the caller's action differs: on `refused` the
// box is put back to the stored value (nothing was written, so showing the stored value shows the
// truth), and on `unconfirmed` it must NOT be, because the write may have landed and the typed
// value is the operator's only copy of it. Collapsing the two is the money-screen mistake this
// project has refused since W3-002.
//
// PURE: no React, no DB, no server runtime.

export type HoldWriteOutcome =
  | { readonly kind: "saved" }
  | { readonly kind: "saved_but"; readonly message: string }
  | { readonly kind: "unconfirmed"; readonly message: string }
  | { readonly kind: "refused"; readonly message: string };

/** The hold write landed and the recompute that follows it succeeded. */
export function holdSaved(): HoldWriteOutcome {
  return { kind: "saved" };
}

/** The hold write COMMITTED; the option-release recompute after it did not finish.
 *  The message is authored by holdActions and must already carry the `SAVED_BUT` prefix — the
 *  caller renders it verbatim, so raw driver text must never reach this constructor. */
export function holdSavedBut(message: string): HoldWriteOutcome {
  return { kind: "saved_but", message };
}

/** No usable answer came back from the hold write itself. It may or may not be on the record. */
export function holdUnconfirmed(message: string): HoldWriteOutcome {
  return { kind: "unconfirmed", message };
}

/** HHR-01 — the server DECIDED against this write and nothing is on the record.
 *
 *  The message must be an AUTHORED sentence: one of holdActions' own constants, or one of the app
 *  guards' own refusals from lib/reservation/holdGuards.ts. Raw driver, PostgREST or framework
 *  text must never reach this constructor — the whole reason the refusal now travels as data is
 *  so the operator reads a sentence somebody wrote for them. */
export function holdRefused(message: string): HoldWriteOutcome {
  return { kind: "refused", message };
}

/** Did the write reach the record? True for a clean save AND for saved-but-incomplete — that is
 *  the distinction the caller resets its form on. False when the answer was lost, and false on a
 *  decided refusal, where "nothing was written" is a fact rather than a hope. */
export function holdLanded(o: HoldWriteOutcome): boolean {
  return o.kind === "saved" || o.kind === "saved_but";
}

/** Browser side: is this resolved value a hold outcome at all? `wrap` is shared with every other
 *  panel on the reservation screen, so it must be able to ignore everything that is not one of
 *  these — the guard is what keeps this transport from retoning anything it does not own. */
export function isHoldWriteOutcome(v: unknown): v is HoldWriteOutcome {
  if (typeof v !== "object" || v === null) return false;
  const k = (v as { kind?: unknown }).kind;
  if (k === "saved") return true;
  if (k !== "saved_but" && k !== "unconfirmed" && k !== "refused") return false;
  return typeof (v as { message?: unknown }).message === "string";
}
