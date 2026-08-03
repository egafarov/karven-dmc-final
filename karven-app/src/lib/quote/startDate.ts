// Q-SD — THE TOUR START DATE IS REQUIRED AND EXPLICIT.
//
// The builder used to open every brand-new quotation on the literal 2026-07-10. A pre-filled date
// input reads as an ANSWER, not a placeholder, so the salesperson had to notice a date they never
// chose in order to correct it - and a quotation is not a scratch screen: that date chains every
// check-in, sets the departure, drives which seasonal rate resolves, and anchors the offer
// validity window. A wrong one is a wrong price sent to a partner under our name.
//
// The decision (owner, 2026-08): start blank, and refuse to save or to print a document until a
// real date is entered. Blank is a visible, refused state - never a silently defaulted one.
//
// The date was invented in TWO places, and removing only the visible one would have left the
// rule half-true: the builder seeded it, and parseSnapshot handed the same literal back for any
// stored snapshot with no startDate key. Both are gone. A quotation with no start date reads as
// blank everywhere, and blank is refused - there is no longer any route by which a date nobody
// chose can reach a partner.
//
// This module is the single vocabulary for that rule so the builder and the Sales Itinerary
// document cannot drift apart on what "has a start date" means.
import { isDateStr } from "../pricing-range/dateRange";

/** True only for a real calendar day. "" and junk are both "no start date".
 *  Deliberately the SAME validator `defaultValidityWindow` already applies, so the builder's idea
 *  of a usable start date and the validity window's idea of one can never disagree. */
export const hasStartDate = (v: unknown): v is string => isDateStr(v);

/** The reason, in the operator's language. Used verbatim by the field banner and the save refusal
 *  so the screen and the message cannot say two different things. */
export const START_DATE_REQUIRED =
  "Enter the tour start date. Every check-in, the departure and the offer validity are counted from it.";

/** The document side. A refusal must name the screen the operator has to go to - "go and check"
 *  is worthless if it points at the wrong place. */
/** A TEMPLATE is deliberately allowed to have no start date - it is a reusable shell, and a
 *  shell has no trip. That decision is not being revisited here; only its auto-name is.
 *
 *  The auto-name is a last resort: it is used only when the operator gave the template neither
 *  a title nor a partner. With a blank date it used to render as "Template ·" - a dangling
 *  separator that reads as a truncated or broken record in the Templates list. This says the
 *  same thing out loud instead, and it deliberately does NOT invent a trip date: naming an
 *  undated shell after some day would put a date in front of the operator that nobody chose,
 *  which is exactly the defect PR #99 removed from the builder.
 *
 *  A stored date is validated, not merely truthiness-checked, so a snapshot carrying junk in
 *  `startDate` names the template "no date" rather than "Template · garbage". */
export const TEMPLATE_NO_DATE_LABEL = "no date";
export const templateAutoName = (startDate: unknown): string =>
  `Template · ${hasStartDate(startDate) ? startDate : TEMPLATE_NO_DATE_LABEL}`;

export const START_DATE_REQUIRED_DOCUMENT =
  "A Sales Itinerary prints the travel dates, so it cannot be produced for a quotation that has no start date. Open this quotation in the Quotation builder, set the start date, and save it again.";
