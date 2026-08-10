/**
 * PFR-E1-C — the three answers and their sentences, EXECUTED. The server branches and the client
 * wiring are pinned in app/reservations/draftHoldsDiscriminationPfrE1C.test.ts.
 */
import { describe, it, expect } from "vitest";
import {
  DRAFT_HOLDS_KINDS, DRAFT_HOLDS_ALREADY, DRAFT_HOLDS_NO_HOTEL,
  draftHoldsMessage, draftHoldsSeededCount, draftHoldsSeededText,
  type DraftHoldsResult,
} from "./draftHoldsResult";

const SEEDED = (count: number): DraftHoldsResult => ({ kind: "seeded", count });
const ALREADY: DraftHoldsResult = { kind: "already_has_holds" };
const NO_HOTEL: DraftHoldsResult = { kind: "no_hotel" };

describe("the union has exactly three answers, and the mapping is total", () => {
  it("every kind is registered", () => {
    expect([...DRAFT_HOLDS_KINDS]).toEqual(["seeded", "already_has_holds", "no_hotel"]);
  });

  it("every kind produces a sentence — no answer falls through to silence", () => {
    for (const result of [SEEDED(1), SEEDED(9), ALREADY, NO_HOTEL]) {
      const said = draftHoldsMessage(result);
      expect(`${result.kind}: ${said.text.length > 20}`).toBe(`${result.kind}: true`);
      expect(["success", "notice"]).toContain(said.tone);
    }
  });
});

describe("the ambiguity this slice exists to remove", () => {
  it("already_has_holds and no_hotel say DIFFERENT things", () => {
    expect(draftHoldsMessage(ALREADY).text).not.toBe(draftHoldsMessage(NO_HOTEL).text);
  });

  it("already_has_holds never claims the booking names no hotel", () => {
    const t = draftHoldsMessage(ALREADY).text;
    expect(t, "the mapping returns the authored constant, not a paraphrase of it").toBe(DRAFT_HOLDS_ALREADY);
    expect(t).not.toContain("does not name a hotel");
    expect(t.toLowerCase()).not.toContain("nothing to draft —");
    // …it names the real state, and the remedy for the case that produced this ticket.
    expect(t).toContain("already has hotel holds");
    expect(t).toContain("Reload the page if they are not visible");
  });

  it("no_hotel keeps its exact original wording — this slice narrows WHEN it is used, not WHAT it says", () => {
    expect(DRAFT_HOLDS_NO_HOTEL)
      .toBe("Nothing to draft — the booking does not name a hotel yet. Add a hold by hand below.");
    expect(draftHoldsMessage(NO_HOTEL).text).toBe(DRAFT_HOLDS_NO_HOTEL);
  });

  it("the seeded sentence keeps its exact original wording, with the real count", () => {
    expect(draftHoldsMessage(SEEDED(2)).text).toBe(
      "Drafted 2 hold line(s) from the booking — each one still shows 0 rooms and is Waiting. "
      + "Enter the rooms, then confirm with the hotel.");
    expect(draftHoldsSeededText(5)).toContain("Drafted 5 hold line(s)");
  });
});

describe("tone — a notice is not a success and not a refusal", () => {
  it("already_has_holds is the only notice", () => {
    expect(draftHoldsMessage(ALREADY).tone).toBe("notice");
    expect(draftHoldsMessage(SEEDED(1)).tone).toBe("success");
    expect(draftHoldsMessage(NO_HOTEL).tone).toBe("success");
  });

  it("no sentence reads as a failure — nothing failed on any of these three paths", () => {
    for (const result of [SEEDED(3), ALREADY, NO_HOTEL]) {
      const t = draftHoldsMessage(result).text.toLowerCase();
      for (const wrong of ["error", "failed", "refused", "could not", "unable"]) {
        expect(`${result.kind}/${wrong}: ${t.includes(wrong)}`).toBe(`${result.kind}/${wrong}: false`);
      }
    }
  });

  it("no raw database, PostgREST or framework text reaches the operator", () => {
    for (const result of [SEEDED(3), ALREADY, NO_HOTEL]) {
      const t = draftHoldsMessage(result).text;
      for (const leak of ["reservation_hold", "supabase", "PGRST", "SQLSTATE", "23505", "row-level",
        "revalidate", "router", "digest", "undefined", "null"]) {
        expect(`${result.kind}/${leak}: ${t.includes(leak)}`).toBe(`${result.kind}/${leak}: false`);
      }
    }
  });
});

describe("draftHoldsSeededCount — only a seeded answer put rows on the record", () => {
  it("it reports the count for seeded and ZERO for both of the others", () => {
    expect(draftHoldsSeededCount(SEEDED(2))).toBe(2);
    expect(draftHoldsSeededCount(SEEDED(1))).toBe(1);
    expect(draftHoldsSeededCount(ALREADY), "nothing was written").toBe(0);
    expect(draftHoldsSeededCount(NO_HOTEL), "nothing was written").toBe(0);
  });

  it("PR #133's pending state can therefore never be lit by a non-seeded answer", () => {
    // The screen feeds this into setDraftedHolds, guarded by `> 0`. Proven here so the guard in the
    // component is not the only thing standing between "already has holds" and a false
    // "Drafted 0 hold line(s)…" sitting under an empty table.
    for (const result of [ALREADY, NO_HOTEL]) {
      expect(`${result.kind} lights pending: ${draftHoldsSeededCount(result) > 0}`)
        .toBe(`${result.kind} lights pending: false`);
    }
  });
});

describe("the module is PURE", () => {
  it("it has no imports and fabricates no row", () => {
    // Guarded structurally in the E1-C screen suite; asserted here as behaviour: the sentences
    // carry a count and nothing that looks like a hold row.
    for (const shape of ["check_in", "check_out", "release_date", "hotel_name", "Requested"]) {
      expect(`${shape}: ${draftHoldsMessage(SEEDED(2)).text.includes(shape)}`).toBe(`${shape}: false`);
    }
  });
});
