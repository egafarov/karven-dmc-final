// DFB-DIRECT-02 — WHETHER `Draft from booking` MAY BE OFFERED AT ALL, AND WHAT THE EMPTY
// HOLDS TABLE SAYS WHEN IT MAY NOT.
//
// THE DEFECT. `createDefaultHolds` seeds one hold per hotel NAMED IN THE FROZEN SNAPSHOT. A
// direct reservation's snapshot is `{ direct, saleCurrency, fx, startDate }` — it has no
// `stays` key at creation and never grows one — so the seeder found nothing, answered
// "Nothing to draft — the booking does not name a hotel yet", and could never answer anything
// else. On production that was 24 direct reservations out of 24, with 22 of them showing the
// button. The screen also invited the same dead press a second time, in the empty row:
// "No holds yet. Draft from the booking or add one below."
//
// Nothing was ever written wrongly. What was wrong was OFFERING an action the system already
// knew could not do anything, and then explaining the refusal with the word "yet" — which
// promises that waiting will help. For a direct booking it never will: the operator's only
// route to a hold is to add one by hand, and the form for that is already on the screen.
//
// WHAT THIS MODULE DOES NOT DO. It does not change hold seeding, and it does not widen where
// a hotel may come from. Notes, cost lines, held-room text and supplier assignments are NOT
// consulted here — inferring a hotel from any of them is a separate product question. The
// only question asked is the seeder's own, and after MANUAL-HOTEL-HOLD-01 that question is
// "does the snapshot contain a hotel STAY?" rather than "does it NAME a hotel" — see
// isDraftableStay below, which is now the single rule both this module and the seeder run.
//
// PURE. No React, no imports, no I/O. Executed directly in holdsDraftOffer.test.ts and pinned
// into the screen by draftFromBookingDirectHideDfbDirect02.test.ts.

/**
 * MANUAL-HOTEL-HOLD-01 — IS THIS SNAPSHOT ENTRY A HOTEL STAY THE SEEDER CAN DRAFT?
 *
 * THE DEFECT THIS REPLACES. Both this module and `createDefaultHolds` asked whether the stay had
 * a truthy `hotelName`. A Manual / off-catalogue stay whose name the operator had not typed yet
 * is `{ hotelId: "__manual__", hotelName: "", nights: 3 }` — a real hotel slot, with real nights,
 * priced into the quote — and it failed that test. Converting the quote wrote no hold row for it
 * and said nothing; the screen then hid `Draft from booking` for the same reason. Every OTHER
 * surface already renders that stay: the cost line as `Hotel` (hotelCostDescription), the voucher
 * and the guide sheet as `Hotel` (stayHotelLabel), the readview as `Hotel TBD`. Only operations
 * lost the row, and lost it silently — which is the one place a placeholder actually matters,
 * because a hold is the thing somebody has to go and confirm.
 *
 * THE RULE NOW. A stay is draftable when it IS a stay: an object that declares a hotel field.
 * Not when it names one. The name is a label and the hold table already has an authored fallback
 * for a missing one (`HOLD_NO_NAME_PLACEHOLDER` = "Hotel", applied by `parseHotelName`), so the
 * row is written with the same word the documents already print.
 *
 * WHAT IS STILL FALSE. Anything that is not an object; an object with no hotel field at all; and
 * — one level up, in `bookingNamesHotel` — a snapshot with no `stays` array, which is exactly the
 * direct reservation DFB-DIRECT-02 was about. Nothing is inferred from notes, cost lines, held
 * rooms, supplier assignments, service lines or any prose: this reads `stays` and nothing else.
 *
 * ONE function, TWO callers: `bookingNamesHotel` below (the screen's gate) and the seeder's own
 * filter in holdActions.ts. They were a restatement of each other before and drifted only because
 * nothing stopped them; now they cannot disagree, because there is only one rule.
 */
export function isDraftableStay(stay: unknown): boolean {
  if (!stay || typeof stay !== "object" || Array.isArray(stay)) return false;
  return "hotelName" in stay || "hotelId" in stay;
}

/**
 * Does the frozen booking snapshot contain a hotel stay the seeder could turn into a hold row?
 *
 * The NAME of this function is now narrower than what it answers — after MANUAL-HOTEL-HOLD-01 a
 * booking with an unnamed manual stay answers true, and it names nothing. It is kept because it
 * is also the screen's prop name, threaded through page.tsx, ReservationDetailClient and the
 * input key of `canOfferDraftFromBooking`; renaming is a six-file cosmetic change with no
 * behavioural gain, and is deliberately left as a separate slice rather than smuggled into a
 * production-safety fix. This paragraph is pinned by a test so the mismatch cannot go quiet.
 *
 * Anything that is not an object with an array of stays answers false, which is exactly the
 * direct-reservation snapshot, a legacy snapshot with no stays, and a null one.
 */
export function bookingNamesHotel(snapshot: unknown): boolean {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return false;
  const stays = (snapshot as { stays?: unknown }).stays;
  if (!Array.isArray(stays)) return false;
  return (stays as unknown[]).some(isDraftableStay);
}

/**
 * May the screen offer `Draft from booking`?
 *
 * All four conditions are restrictions, and folding them into ONE named decision is deliberate:
 * the button and the empty row's sentence both read this, so they cannot disagree about whether
 * drafting is on the table — which is how the screen came to invite the same dead press twice.
 *
 *  • the booking must name a hotel      — DFB-DIRECT-02: otherwise the seeder can only refuse
 *  • the role must be allowed to add    — unchanged: never offer a write without the right
 *  • the table must be empty            — unchanged: seeding is for a reservation with no holds
 *  • no confirmed draft may be in flight — PFR-E1-B: the button steps aside until the rows land
 */
export function canOfferDraftFromBooking(input: {
  bookingNamesHotel: boolean;
  mayAddHold: boolean;
  visibleHolds: number;
  draftPending: boolean;
}): boolean {
  return input.bookingNamesHotel
    && input.mayAddHold
    && input.visibleHolds === 0
    && !input.draftPending;
}

/** Archived or cancelled: nothing is offered, and the honest statement is about the record. */
export const HOLDS_EMPTY_READ_ONLY = "No hotel holds were recorded.";
/** The live empty table. */
export const HOLDS_EMPTY = "No holds yet.";
/** Both routes are open — a booking that names hotels, and a role that may add. */
export const HOLDS_EMPTY_DRAFT_OR_ADD = " Draft from the booking or add one below.";
/** DFB-DIRECT-02 — only the manual route exists. It names the one thing that will work and
 *  makes no promise about drafting, because drafting is not on this screen for this booking. */
export const HOLDS_EMPTY_ADD_ONLY = " Add one below.";

/**
 * The sentence in the empty holds row.
 *
 * `canDraftFromBooking` is the SAME value the button is rendered from, so the row can never
 * offer a route the button does not, or stay silent about one it does.
 */
export function holdsEmptyStateText(input: {
  holdsReadOnly: boolean;
  mayAddHold: boolean;
  canDraftFromBooking: boolean;
}): string {
  const head = input.holdsReadOnly ? HOLDS_EMPTY_READ_ONLY : HOLDS_EMPTY;
  if (!input.mayAddHold) return head;
  return head + (input.canDraftFromBooking ? HOLDS_EMPTY_DRAFT_OR_ADD : HOLDS_EMPTY_ADD_ONLY);
}
