/**
 * PFR-E1-B — the decision and the sentence, executed. The screen wiring is pinned separately in
 * app/reservations/holdDraftRefreshPfrE1B.test.ts; this file owns the behaviour.
 */
import { describe, it, expect } from "vitest";
import { draftedNotYetVisible, holdsDraftPendingText } from "./holdsDraftPending";

describe("draftedNotYetVisible — true in exactly one state", () => {
  it("a confirmed draft with nothing on screen is the whole of it", () => {
    expect(draftedNotYetVisible(2, 0)).toBe(true);
    expect(draftedNotYetVisible(1, 0)).toBe(true);
  });

  it("once the rows arrive it is over — this is what makes it self-clearing", () => {
    expect(draftedNotYetVisible(2, 2)).toBe(false);
    expect(draftedNotYetVisible(2, 1), "even a partial arrival ends the pending state").toBe(false);
  });

  it("nothing drafted in this session is not pending — the plain empty state survives", () => {
    expect(draftedNotYetVisible(null, 0)).toBe(false);
    expect(draftedNotYetVisible(undefined, 0)).toBe(false);
  });

  it("a ZERO count is not a row on its way", () => {
    // createDefaultHolds returns 0 both for "the booking names no hotel" and for "it already has
    // holds". Neither is something the table should promise is coming.
    expect(draftedNotYetVisible(0, 0)).toBe(false);
  });

  it("it never invents a pending state out of a negative or non-numeric count", () => {
    expect(draftedNotYetVisible(-1, 0)).toBe(false);
    expect(draftedNotYetVisible(Number.NaN, 0)).toBe(false);
  });
});

describe("holdsDraftPendingText — honest in all three of its clauses", () => {
  const s2 = holdsDraftPendingText(2);

  it("it reports what happened, with the real count", () => {
    expect(s2).toContain("Drafted 2 hold line(s)");
    expect(holdsDraftPendingText(1)).toContain("Drafted 1 hold line(s)");
    expect(holdsDraftPendingText(7)).toContain("Drafted 7 hold line(s)");
  });

  it("it says the rows are SAVED — which is a fact at this point, not a hope", () => {
    // The count is returned only after an INSERT that came back without an error.
    expect(s2).toContain("They are saved");
  });

  it("it never claims the table is empty, and never contradicts the banner", () => {
    expect(s2).not.toContain("No holds yet");
    expect(s2).not.toContain("does not name a hotel");
    expect(s2.toLowerCase()).not.toContain("nothing to draft");
  });

  it("it does not read as a failure — nothing failed", () => {
    for (const wrong of ["error", "failed", "refused", "could not", "unable", "try again"]) {
      expect(`${wrong}: ${s2.toLowerCase().includes(wrong)}`).toBe(`${wrong}: false`);
    }
  });

  it("it names the remedy, and only as a fallback", () => {
    expect(s2).toContain("Reload the page if they do not appear");
    // …and it says the table is working on it, so a reload reads as the exception, not the routine.
    expect(s2).toContain("still loading");
  });

  it("no technical vocabulary reaches the operator", () => {
    for (const leak of ["router", "refresh(", "RSC", "revalidate", "props", "reservation_hold",
      "supabase", "PGRST", "undefined", "null"]) {
      expect(`${leak}: ${s2.includes(leak)}`).toBe(`${leak}: false`);
    }
  });
});

describe("the module is PURE — it can never disagree with the database", () => {
  it("it fabricates no row, no date and no default", () => {
    const src = holdsDraftPendingText(3);
    // A row would need dates, rooms and a status. The sentence carries a count and nothing else.
    for (const shape of ["check_in", "check_out", "rooms", "release_date", "status", "Waiting"]) {
      expect(`${shape}: ${src.includes(shape)}`).toBe(`${shape}: false`);
    }
  });
});
