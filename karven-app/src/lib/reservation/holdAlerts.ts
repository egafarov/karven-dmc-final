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

import { releaseCountdown, type OptionRelease } from "./option";
import { deriveOptionRelease, type Hold } from "./holds";
import { tourStarted } from "./phase";
// Type-only: ties the three status strings below to the real status union, so renaming a status
// is a COMPILE error here instead of silently switching every widened surface off.
import type { ReservationStatus } from "../quote/status";

/** S3e-4b (owner decision 2026-07-29) — the statuses whose hotel-hold deadline is still a
 *  LIVE operational fact. A confirmed or in-operation tour is still holding real rooms at a
 *  real hotel with a real release date; the deadline does not stop mattering the moment the
 *  option becomes a booking. These are the same three statuses the rooming-vs-holds advisory
 *  already treats as live, so no two surfaces disagree about what "live" means.
 *  Closed statuses (completed / cancelled / archived / draft) stay silent: their stored date
 *  is history, not a promise. */
export const HOLD_ALERT_STATUSES: readonly string[] = Object.freeze(["option", "confirmed", "in_operation"] satisfies readonly ReservationStatus[]);

/** Which set of words a surface must use for this reservation. Owner rule: the operator
 *  wording for a confirmed booking must NEVER imply it is still merely "on option". */
export type HoldAlertVocabulary = "option" | "operational";

/** Does the deadline still MEAN anything today? A release date always falls before the stay, so
 *  the moment the group is in the hotel every hold date is behind us and there is nothing left to
 *  release — counting days there would paint every running tour red for its whole duration and
 *  teach operators to ignore the colour (owner decision 2026-07-29, after the S3e-4b review).
 *  `tourStarted` already treats in_operation / completed / archived as started by status alone, so
 *  a caller that cannot supply a start date still gets the right answer for those. */
export const holdDeadlineActionable = (
  reservationStatus: string,
  startDate: string | null | undefined,
  today: string,
): boolean => HOLD_ALERT_STATUSES.includes(reservationStatus) && !tourStarted(reservationStatus, startDate, today);

/** Truth problems a stored deadline can have, independent of how soon it is. */
export type HoldDeadlineIssue = "none" | "unbacked" | "mismatch";

export interface HoldDeadlineAlert {
  issue: HoldDeadlineIssue;
  /** Chosen at classification time so a screen cannot pick the wrong words by accident. */
  vocabulary: HoldAlertVocabulary;
  /** Clock on the EFFECTIVE date below. state "none" = the clock is not running. */
  clock: OptionRelease;
  /** The date the clock runs on: the EARLIEST of stored/derived that exists. Earliest wins
   *  on purpose — when the two disagree, the conservative date is the one that cannot hide
   *  urgency behind the other. */
  effectiveDate: string | null;
  storedDate: string | null;
  derivedDate: string | null;
}

/** Exact operator wording for a reservation still ON OPTION (LOCKED by the S3e-4 task;
 *  `unbacked` reworded by the owner 2026-07-29 — "back" read as a verb to an ESL operator,
 *  "behind" is unambiguous). Internal screens only. */
export const HOLD_ALERT_TEXT = Object.freeze({
  due_soon: "Due soon",
  overdue: "Overdue",
  unbacked: "No held rooms behind this deadline",
  mismatch: "Stored deadline differs from held-room deadline",
});

/** The SAME facts for a reservation that is no longer an option (confirmed / in operation).
 *  LOCKED by the owner (S3e-4b): name the HOTEL's deadline, never imply the booking is still
 *  merely on option. The two issue sentences are deliberately identical in both vocabularies
 *  — neither mentions "option", so re-wording them per status would only invent drift. */
export const HOLD_ALERT_TEXT_OPERATIONAL = Object.freeze({
  due_soon: "Hotel release due soon",
  overdue: "Hotel release overdue",
  unbacked: "No held rooms behind this deadline",
  mismatch: "Stored deadline differs from held-room deadline",
});

/** Heading for the deadline block on a reservation screen. */
export const HOLD_DEADLINE_HEADING = Object.freeze({
  option: "Option release deadline",
  operational: "Hotel hold deadline",
});

/** The words this alert must be shown with — always take them from here, never hard-code
 *  one vocabulary on a screen that can show both kinds of reservation. */
export const holdAlertText = (v: HoldAlertVocabulary) =>
  (v === "option" ? HOLD_ALERT_TEXT : HOLD_ALERT_TEXT_OPERATIONAL);

/** The vocabulary a status must speak in. Only a true option speaks "option". */
export const holdAlertVocabulary = (reservationStatus: string): HoldAlertVocabulary =>
  (reservationStatus === "option" ? "option" : "operational");

/** Classify stored-vs-derived deadline truth + clock. `derivedDate` is the MIN release date
 *  over BINDING holds (deriveOptionRelease); pass null when holds were fetched and nothing
 *  binds a date — and `undefined` NEVER: a caller that has not fetched holds must not call
 *  this (cockpit's attentionFlags keeps its legacy stored-date clock for that case).
 *  The clock gates on `holdDeadlineActionable` — a live status whose tour has not started yet —
 *  while cancelled / archived / completed / draft, and anything already under way, stay silent:
 *  their date is history, not a promise. The words differ by status even though the arithmetic does
 *  not; `vocabulary` carries that choice so a screen cannot mislabel a confirmed booking. */
export function holdDeadlineAlert(
  reservationStatus: string,
  storedDate: string | null | undefined,
  derivedDate: string | null | undefined,
  today: string,
  warnDays?: number,
  /** Tour start. Optional: without it the status alone still silences in_operation / completed /
   *  archived; with it, a CONFIRMED group whose tour has already begun goes quiet too. */
  startDate?: string | null,
): HoldDeadlineAlert {
  const stored = storedDate ?? null;
  const derived = derivedDate ?? null;
  const vocabulary = holdAlertVocabulary(reservationStatus);
  if (!holdDeadlineActionable(reservationStatus, startDate, today) || (!stored && !derived)) {
    return { issue: "none", vocabulary, clock: { state: "none", daysLeft: null }, effectiveDate: null, storedDate: stored, derivedDate: derived };
  }
  // ISO YYYY-MM-DD compares chronologically as a string — same convention as deriveOptionRelease.
  const effective = stored && derived ? (stored <= derived ? stored : derived) : (stored ?? derived);
  // The status gate is one line above; from here it is pure arithmetic on the effective date.
  const clock = releaseCountdown(effective, today, warnDays);
  const issue: HoldDeadlineIssue =
    stored && !derived ? "unbacked" : derived !== stored ? "mismatch" : "none";
  return { issue, vocabulary, clock, effectiveDate: effective, storedDate: stored, derivedDate: derived };
}

/** Same classification, deriving the binding minimum from raw hold rows itself. */
export function holdDeadlineAlertFromHolds(
  reservationStatus: string,
  storedDate: string | null | undefined,
  holds: Hold[],
  today: string,
  warnDays?: number,
  startDate?: string | null,
): HoldDeadlineAlert {
  return holdDeadlineAlert(reservationStatus, storedDate, deriveOptionRelease(holds), today, warnDays, startDate);
}

/** Chips for an attention column — red clock first, then the amber truth issue. Pure data;
 *  on an OPTION the clock texts stay byte-identical to the cockpit's existing release chips
 *  so that list keeps its vocabulary, and a confirmed / in-operation booking gets the owner's
 *  operational words instead (S3e-4b). The issue texts are the LOCKED sentences above. */
export function holdAlertFlags(a: HoldDeadlineAlert): { level: "red" | "amber"; text: string }[] {
  const out: { level: "red" | "amber"; text: string }[] = [];
  const T = holdAlertText(a.vocabulary);
  const option = a.vocabulary === "option";
  if (a.clock.state === "overdue") {
    const n = Math.abs(a.clock.daysLeft ?? 0);
    out.push({ level: "red", text: option ? `⏰ release overdue ${n}d` : `⏰ ${T.overdue} ${n}d` });
  } else if (a.clock.state === "due_soon") {
    // Bare countdown in BOTH vocabularies — "due soon 3d" would state the same fact twice, and the
    // option chip beside it is the bare form. The full "Hotel release due soon" label is for the
    // dashboard and the board, where it stands on its own rather than in front of a number.
    // Capitalised in the operational vocabulary to match its overdue twin above, which takes the
    // owner's LOCKED "Hotel release overdue" verbatim: one voice per vocabulary, no drift.
    out.push({ level: "amber", text: option ? `⏰ release ${a.clock.daysLeft}d` : `⏰ Hotel release ${a.clock.daysLeft}d` });
  }
  if (a.issue === "unbacked") out.push({ level: "amber", text: T.unbacked });
  if (a.issue === "mismatch") out.push({ level: "amber", text: T.mismatch });
  return out;
}
