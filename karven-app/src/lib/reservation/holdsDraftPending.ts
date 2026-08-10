// PFR-E1-B — WHAT THE HOLDS TABLE MAY SAY WHILE A SUCCESSFUL DRAFT IS NOT YET ON SCREEN.
//
// THE DEFECT. `Draft from booking` writes the rows, the banner reports "Drafted 2 hold line(s)…",
// and the table underneath still reads "No holds yet." until a hard reload. Two statements, one
// screen, one of them false — and it is the false one the operator acts on, by drafting again or
// by concluding the booking has no hotels.
//
// WHY THIS IS A SENTENCE AND NOT A REFRESH FIX. The refresh is already there and is already
// correct: `draftHolds` runs through `wrap`, whose `finally` calls `router.refresh()` inside a
// transition on every path; the table is a pure function of `props.holds` with no local copy to go
// stale; the route is `force-dynamic`; and `createDefaultHolds` calls `revalidatePath` twice. The
// discriminator run (PFR_E1B_REFRESH_DISCRIMINATOR_READY) showed a traveler add updating the same
// page live, so this is not a page-wide refresh outage either. Whatever delays the holds payload is
// a runtime behaviour that reading the source cannot settle, and inventing a mechanism to "fix"
// would be guessing. What CAN be fixed with certainty, today, is the lie: the empty state must not
// assert emptiness over a write it has been told succeeded.
//
// WHY NOT OPTIMISTIC ROWS. Showing the drafted rows immediately would need the rows, and
// `createDefaultHolds` returns a COUNT — its `Promise<number>` signature is pinned by
// holdSavedButReturnTransport.test.ts, and widening it is a server change this slice was told to
// avoid unless proven necessary. Inventing rows client-side from the snapshot would be worse: the
// stay dates, the suggested release date and the seeded defaults are all decided server-side
// (0078 defaults, seedStayDates, resolveCreateReleaseDate), and a client that re-derives them is a
// second implementation that can disagree with the database. The rows shown after the refresh are
// therefore always the real ones — this module never fabricates a row.
//
// PURE. No React, no imports, no I/O. Tested directly in holdsDraftPending.test.ts and pinned into
// the screen by addHoldDraftRefreshPfrE1B.test.ts.

/**
 * Has a draft been reported as saved while the table still shows nothing?
 *
 * `draftedCount` is null until a draft succeeds in this browser session and is reset by `wrap` at
 * the start of every subsequent action, so a later delete-all cannot leave this reading true.
 * Only a POSITIVE count counts: `createDefaultHolds` returns 0 both when the booking names no
 * hotel and when holds already exist, and neither is a row waiting to appear.
 */
export function draftedNotYetVisible(draftedCount: number | null | undefined, visibleHolds: number): boolean {
  return typeof draftedCount === "number" && draftedCount > 0 && visibleHolds === 0;
}

/**
 * The sentence that replaces "No holds yet." in exactly that state.
 *
 * It says three things in order, and each one is load-bearing: what happened, that it is on the
 * record (the count is returned only after an INSERT that came back without an error, so "saved"
 * is a fact, not a hope), and what to do if the table still does not fill. It must never read as
 * an error — nothing failed — and it must never claim the rows are visible.
 */
export function holdsDraftPendingText(draftedCount: number): string {
  return `Drafted ${draftedCount} hold line(s) from the booking. They are saved — the table is still loading them. `
    + `Reload the page if they do not appear.`;
}
