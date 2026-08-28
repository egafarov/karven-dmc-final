// QUOTEUNPRICED01 — MAY THIS QUOTATION LEAVE THE DESK?
//
// PR #200 taught the builder to CLASSIFY an unfinished hotel night as unpriced (`source: "none"`),
// which lit the warning banner, the amber chip and D0's range guard. What it did not do is protect
// the two irreversible paths: a quotation with an unpriced night could still be marked Sent, and
// could still be converted into a reservation. Detection without a gate is a smoke alarm nobody
// wired to anything.
//
// THIS MODULE IS THE GATE, and it is deliberately tiny and pure:
//
//   · it reads the SAVED snapshot, never a client-supplied array. A stale tab, a hidden control or
//     a hand-made request cannot talk their way past it, and a quotation written long before this
//     slice is judged by the same rule as one written a minute ago;
//   · it does not re-define what "unpriced" means. `isUnpricedNightRow` lives in build.ts with the
//     builder that decides it, and this module applies that one definition to stored rows;
//   · it owns the RULE and nothing else. The two refusal sentences live with their own screen's
//     vocabulary — CONVERT_UNPRICED_NIGHTS in lib/quote/convertOutcome, QUOTATION_UNPRICED_NIGHTS
//     in lib/quote/quotationWriteOutcome — because convertOutcome is pinned to a single type-only
//     import so that no sentence in it can be swapped at runtime, and one shared string would have
//     cost that guarantee. What keeps the two from drifting is an executed test: they must open
//     with the same sentence, and only the tail may differ.
//
// SAVING IS NOT GATED, on purpose. An unfinished quotation is normal work in progress and must
// stay saveable; what must not happen is that it leaves the building.
//
// WHAT IT CANNOT SEE, stated rather than papered over: a snapshot whose night rows carry no
// `source` key at all — written before the field existed — is not evidence of an unpriced night,
// and this module does not invent one. It refuses on proof, never on absence of proof.

import { isUnpricedNightRow } from "./build";

/** The gate itself. True = this quotation must not be sent or converted yet. */
export function snapshotHasUnpricedNights(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const nights = (raw as Record<string, unknown>).nights;
  return Array.isArray(nights) && nights.some(isUnpricedNightRow);
}
