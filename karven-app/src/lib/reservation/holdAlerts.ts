// Hold-deadline ALERTS — PURE classification, no DB, no React, no side effects. Tested in
// holdAlerts.test.ts; screen usage pinned in s3e4StructuralGuard.test.ts.
// INTERNAL OPERATOR VOCABULARY ONLY: nothing from this module may appear on a partner-facing
// document (voucher / itineraries / rooming list / invoice / guide sheet) — the structural
// guard pins those pages clean.
//
// S3e-4 separates the TWO questions an option deadline can raise, because one enum cannot
// say "unbacked AND overdue" without hiding one of the facts:
//   - the CLOCK — how close the effective deadline is (ok / due_soon / overdue), the same
//     optionReleaseStatus arithmetic every other surface uses, so no two screens disagree;
//   - the ISSUE — whether the STORED date is telling the truth: `unbacked` (a date with no
//     binding hold behind it) or `mismatch` (stored differs from the binding-hold minimum).
// A reservation can be red on the clock and amber on the issue at the same time; both are
// shown, neither is smoothed over. There is NO false green: with an issue present the alert
// never reads as calm, whatever the clock says.
//
// NOTHING AUTO-CANCELS, AUTO-RELEASES OR AUTO-DELETES — this module only NAMES states; a
// person acts, exactly as the owner ruled for every hold surface before it.

import { optionReleaseStatus, type OptionRelease } from "./option";
import { deriveOptionRelease, type Hold } from "./holds";

/** Truth problems a stored deadline can have, independent of how soon it is. */
export type HoldDeadlineIssue = "none" | "unbacked" | "mismatch";

export interface HoldDeadlineAlert {
  issue: HoldDeadlineIssue;
  /** Clock on the EFFECTIVE date below. state "none" = the clock is not running. */
  clock: OptionRelease;
  /** The date the clock runs on: the EARLIEST of stored/derived that exists. Earliest wins
   *  on purpose — when the two disagree, the conservative date is the one that cannot hide
   *  urgency behind the other. */
  effectiveDate: string | null;
  storedDate: string | null;
  derivedDate: string | null;
}

/** Exact operator wording (LOCKED by the S3e-4 task). Internal screens only. */
export const HOLD_ALERT_TEXT = Object.freeze({
  due_soon: "Due soon",
  overdue: "Overdue",
  unbacked: "No held rooms back this deadline",
  mismatch: "Stored deadline differs from held-room deadline",
});

/** Classify stored-vs-derived deadline truth + clock. `derivedDate` is the MIN release date
 *  over BINDING holds (deriveOptionRelease); pass null when holds were fetched and nothing
 *  binds a date — and `undefined` NEVER: a caller that has not fetched holds must not call
 *  this (cockpit's attentionFlags keeps its legacy stored-date clock for that case).
 *  The clock gates on reservation status exactly like optionReleaseStatus — confirmed /
 *  cancelled / archived / completed / draft reservations have NO running option clock and NO
 *  issue: their stored date is history, not a promise. */
export function holdDeadlineAlert(
  reservationStatus: string,
  storedDate: string | null | undefined,
  derivedDate: string | null | undefined,
  today: string,
  warnDays?: number,
): HoldDeadlineAlert {
  const stored = storedDate ?? null;
  const derived = derivedDate ?? null;
  if (reservationStatus !== "option" || (!stored && !derived)) {
    return { issue: "none", clock: { state: "none", daysLeft: null }, effectiveDate: null, storedDate: stored, derivedDate: derived };
  }
  // ISO YYYY-MM-DD compares chronologically as a string — same convention as deriveOptionRelease.
  const effective = stored && derived ? (stored <= derived ? stored : derived) : (stored ?? derived);
  const clock = optionReleaseStatus(reservationStatus, effective, today, warnDays);
  const issue: HoldDeadlineIssue =
    stored && !derived ? "unbacked" : derived !== stored ? "mismatch" : "none";
  return { issue, clock, effectiveDate: effective, storedDate: stored, derivedDate: derived };
}

/** Same classification, deriving the binding minimum from raw hold rows itself. */
export function holdDeadlineAlertFromHolds(
  reservationStatus: string,
  storedDate: string | null | undefined,
  holds: Hold[],
  today: string,
  warnDays?: number,
): HoldDeadlineAlert {
  return holdDeadlineAlert(reservationStatus, storedDate, deriveOptionRelease(holds), today, warnDays);
}

/** Chips for an attention column — red clock first, then the amber truth issue. Pure data;
 *  the clock texts are byte-identical to the cockpit's existing release chips so the list
 *  keeps its vocabulary, and the issue texts are the LOCKED sentences above. */
export function holdAlertFlags(a: HoldDeadlineAlert): { level: "red" | "amber"; text: string }[] {
  const out: { level: "red" | "amber"; text: string }[] = [];
  if (a.clock.state === "overdue") out.push({ level: "red", text: `⏰ release overdue ${Math.abs(a.clock.daysLeft ?? 0)}d` });
  else if (a.clock.state === "due_soon") out.push({ level: "amber", text: `⏰ release ${a.clock.daysLeft}d` });
  if (a.issue === "unbacked") out.push({ level: "amber", text: HOLD_ALERT_TEXT.unbacked });
  if (a.issue === "mismatch") out.push({ level: "amber", text: HOLD_ALERT_TEXT.mismatch });
  return out;
}
