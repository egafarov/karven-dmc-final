// PFR-AH3 — the four remaining throw/digest paths, EXECUTED as outcomes.
//
// The action cannot be imported (it is "use server"); it is pinned in
// app/quote/convertRemainingDigestPathsPfrAh3.test.ts. This file runs the decisions and the copy.
import { describe, it, expect } from "vitest";
import {
  CONVERT_QUOTATION_KINDS, CONVERT_QUOTATION_UNREADABLE, CONVERT_STOP_SALE,
  CONVERT_NOT_CREATED, CONVERT_CREATION_UNCONFIRMED, convertedNotMarkedWonText,
  convertQuotationMessage, mayHaveCreatedReservation, databaseAnswered,
  convertedCostLinesDrafted,
  type ConvertQuotationResult, type ConvertSuccessText,
} from "./convertOutcome";
import { isDatabaseInternalMessage } from "../ui/saveOutcome";

/** REVISOR MINOR-2 (PR #141) — the screen owns TWO success sentences now; see convertOutcome.ts.
 *  The sweeps below are unchanged in intent and simply run over both branches. */
const OK: ConvertSuccessText = {
  withCostLines: "Converted → reservation created (Won). Its hotel cost lines were drafted.",
  withoutCostLines: "Converted → reservation created (Won). Open the reservation to check its hotel holds.",
};

/** Everything an operator must never be shown. */
const FORBIDDEN = [
  "digest", "application error", "pgrst", "42501", "23505", "row-level security",
  "permission denied", "violates", "constraint", "relation \"", "server components", "error:",
];

/** Every kind, with a representative payload — the single source for the sweeps below. */
const ALL: ConvertQuotationResult[] = [
  { kind: "converted", reservationId: "r-1", costLinesDrafted: true },
  { kind: "converted", reservationId: "r-2", costLinesDrafted: false },
  { kind: "already_converted", code: "R-260810-AB12" },
  { kind: "already_converted", code: null },
  { kind: "not_convertible", status: "lost" },
  { kind: "quotation_unreadable" },
  { kind: "stop_sale" },
  { kind: "not_created" },
  { kind: "creation_unconfirmed" },
  { kind: "converted_not_marked_won", code: "R-260810-CD34" },
  // PFR-AH4 — the three pre-insert answers. Every sweep below therefore covers them too.
  { kind: "not_permitted" },
  { kind: "picks_invalid" },
  { kind: "not_prepared" },
  // QUOTEUNPRICED01 — the twelfth answer: a saved quotation with a hotel night nobody priced.
  { kind: "unpriced_nights" },
];

describe("PFR-AH3 · the union grew to cover every handled outcome", () => {
  // PFR-AH4 RESTATED — the union grew again, from eight to eleven, when the three throw sources
  // PFR-AH3 could not reach (`actionContext`, `applyPicksToSnapshot`, the preparation helpers)
  // became answers too. AH3's own eight are still here, still first, and still worded.
  // QUOTEUNPRICED01 RESTATED — twelve now, not eleven, since the send/convert gate gave conversion
  // one more thing it can decide. Appended, like AH4's three before it, so the claim this test
  // really owns is untouched: AH3's own eight are still the first eight, still in reading order.
  it("names all twelve kinds, with AH3's eight still first and in reading order", () => {
    expect(CONVERT_QUOTATION_KINDS).toHaveLength(12);
    expect([...CONVERT_QUOTATION_KINDS].slice(0, 8)).toEqual([
      "converted", "already_converted", "not_convertible", "quotation_unreadable",
      "stop_sale", "not_created", "creation_unconfirmed", "converted_not_marked_won",
    ]);
    expect([...CONVERT_QUOTATION_KINDS].sort()).toEqual([
      "already_converted", "converted", "converted_not_marked_won", "creation_unconfirmed",
      "not_convertible", "not_created", "not_permitted", "not_prepared",
      "picks_invalid", "quotation_unreadable", "stop_sale", "unpriced_nights",
    ]);
  });
  it("is frozen, so a caller cannot append at runtime", () => {
    expect(Object.isFrozen(CONVERT_QUOTATION_KINDS)).toBe(true);
  });
  it("the sample above covers every kind — the sweeps below are therefore total", () => {
    expect([...new Set(ALL.map((r) => r.kind))].sort()).toEqual([...CONVERT_QUOTATION_KINDS].sort());
  });
  it("the mapping is TOTAL and every sentence is usable", () => {
    for (const r of ALL) {
      const t = convertQuotationMessage(r, OK);
      expect(t, `${r.kind} must be worded`).toBeTruthy();
      expect(t.trim().length, `${r.kind} must not be a stub`).toBeGreaterThan(30);
    }
  });
});

describe("PFR-AH3 · no answer may carry technical text", () => {
  it("every kind, checked against the forbidden list", () => {
    for (const r of ALL) {
      const t = convertQuotationMessage(r, OK).toLowerCase();
      for (const bad of FORBIDDEN) expect(t, `${r.kind} leaked "${bad}"`).not.toContain(bad);
    }
  });
  it("and none of them trips the project's own database-text detector", () => {
    for (const r of ALL) {
      expect(isDatabaseInternalMessage(convertQuotationMessage(r, OK)), `${r.kind}`).toBe(false);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   THE LOAD-BEARING DISTINCTION: refused vs never-answered
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH3 · a decided refusal and a lost answer are not the same event", () => {
  it("a database CODE is proof the server answered", () => {
    for (const c of ["23505", "42501", "23503", "PGRST116", "P0001"]) expect(databaseAnswered(c)).toBe(true);
  });
  it("no code is proof of nothing — it must read as unknown", () => {
    for (const c of [undefined, null, "", "   ", 0, 500, {}]) expect(databaseAnswered(c)).toBe(false);
  });

  it("the REFUSED sentence may say nothing was created, because the server said so", () => {
    expect(CONVERT_NOT_CREATED).toContain("nothing was created");
  });
  it("the UNCONFIRMED sentence must NEVER say that — this is the duplicate-booking guard", () => {
    const t = CONVERT_CREATION_UNCONFIRMED.toLowerCase();
    expect(t).not.toContain("nothing was created");
    expect(t).not.toContain("was not created");
    expect(t, "it must admit it does not know").toContain("cannot tell");
  });
  it("the UNCONFIRMED sentence sends the operator to LOOK, not to retry", () => {
    expect(CONVERT_CREATION_UNCONFIRMED).toContain("Open Reservations");
    expect(CONVERT_CREATION_UNCONFIRMED).toContain("BEFORE converting again");
    expect(CONVERT_CREATION_UNCONFIRMED).toContain("two bookings");
  });
  it("the two sentences are genuinely different text", () => {
    expect(CONVERT_NOT_CREATED).not.toBe(CONVERT_CREATION_UNCONFIRMED);
  });
});

describe("PFR-AH3 · the Won-update failure never hides a real booking", () => {
  const t = convertedNotMarkedWonText("R-260810-CD34");
  it("names the reservation that exists", () => {
    expect(t).toContain("Reservation R-260810-CD34 was created");
  });
  it("says the booking is real, and does not call the conversion a failure", () => {
    expect(t).toContain("The booking is real");
    expect(t.toLowerCase()).not.toContain("nothing was created");
  });
  it("tells the operator NOT to convert again — the expensive mistake here", () => {
    expect(t).toContain("Do not convert it again.");
  });

  // MINOR-1 (Revisor, PR #139). This assertion used to read "names the one manual fix" and pinned
  // "set it to Won by hand" — an instruction the app makes IMPOSSIBLE. Q_NEXT in lib/quote/status
  // lists no source status with `won` as a target ("won is reached only via convert, not manual"),
  // so the dropdown never offers Won and isValidQuotationTransition rejects a forced call. The pin
  // is therefore INVERTED: the sentence must never send an operator hunting for that control.
  it("never offers a manual Won — the state machine does not allow one", () => {
    const low = t.toLowerCase();
    for (const impossible of [
      "set it to won by hand", "set it to won", "mark it as won yourself",
      "change the status to won", "set the status to won", "mark the quotation won",
    ]) {
      expect(low, `impossible instruction: "${impossible}"`).not.toContain(impossible);
    }
    expect(low, "no 'by hand' fix of any wording survives here").not.toContain("by hand");
  });

  it("names the action that DOES exist — an Admin review", () => {
    expect(t).toContain("ask your Admin to review its status");
    expect(t, "and it still tells them to refresh first").toContain("refresh this page");
  });
});

/** MINOR-1 regression: the impossible instruction must not come back anywhere in this module. */
describe("PFR-AH3 · no sentence in the module promises a manual Won", () => {
  it("checked across every kind's rendered message", () => {
    for (const r of ALL) {
      const low = convertQuotationMessage(r, OK).toLowerCase();
      expect(low, `${r.kind}`).not.toContain("by hand");
      expect(low, `${r.kind}`).not.toContain("set it to won");
    }
  });
});

describe("PFR-AH3 · the read and stop-sale refusals may safely claim nothing happened", () => {
  it("an unreadable quotation created nothing — a read cannot write", () => {
    expect(CONVERT_QUOTATION_UNREADABLE).toContain("nothing was created");
    expect(CONVERT_QUOTATION_UNREADABLE, "and it offers the two real next moves")
      .toMatch(/Refresh the page.*administrator/s);
  });
  it("stop-sale names the cause and the fix, not a database", () => {
    expect(CONVERT_STOP_SALE).toContain("stop-sale night");
    expect(CONVERT_STOP_SALE).toContain("nothing was created");
    expect(CONVERT_STOP_SALE).toContain("Resolve the stopped night");
  });
});

describe("PFR-AH3 · which outcomes may have put a reservation on the record", () => {
  it("converted, creation_unconfirmed and converted_not_marked_won — and only those", () => {
    const flagged = ALL.filter(mayHaveCreatedReservation).map((r) => r.kind);
    expect([...new Set(flagged)].sort())
      .toEqual(["converted", "converted_not_marked_won", "creation_unconfirmed"]);
  });
  it("every refusal that claims nothing was created is NOT flagged — the two agree", () => {
    for (const r of ALL) {
      const saysNothing = convertQuotationMessage(r, OK).toLowerCase().includes("nothing was created");
      if (saysNothing) expect(mayHaveCreatedReservation(r), `${r.kind} contradicts itself`).toBe(false);
    }
  });
  it("no refusal is ever the success sentence", () => {
    for (const r of ALL) {
      if (r.kind !== "converted") {
        expect(convertQuotationMessage(r, OK)).not.toBe(OK.withCostLines);
        expect(convertQuotationMessage(r, OK)).not.toBe(OK.withoutCostLines);
      }
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   REVISOR MINOR-2 (PR #141) — A SUCCESSFUL CONVERSION MAY ONLY CLAIM WHAT IT WATCHED HAPPEN.
   ────────────────────────────────────────────────────────────────────────── */
describe("MINOR-2 · the success sentence follows the cost-line outcome, not the hope", () => {
  it("only a `converted` answer that drafted them may say so", () => {
    expect(convertedCostLinesDrafted({ kind: "converted", reservationId: "r-1", costLinesDrafted: true })).toBe(true);
    expect(convertedCostLinesDrafted({ kind: "converted", reservationId: "r-1", costLinesDrafted: false })).toBe(false);
    // Every other kind returns before either seeder, so there are no drafted rows on any of them —
    // including the one that DID create a reservation.
    for (const r of ALL.filter((x) => x.kind !== "converted"))
      expect(convertedCostLinesDrafted(r), `${r.kind}`).toBe(false);
    expect(convertedCostLinesDrafted({ kind: "converted_not_marked_won", code: "R-1" })).toBe(false);
  });

  it("the two branches print different sentences — the distinction is not decorative", () => {
    const drafted = convertQuotationMessage({ kind: "converted", reservationId: "r", costLinesDrafted: true }, OK);
    const not = convertQuotationMessage({ kind: "converted", reservationId: "r", costLinesDrafted: false }, OK);
    expect(drafted).toBe(OK.withCostLines);
    expect(not).toBe(OK.withoutCostLines);
    expect(drafted).not.toBe(not);
  });

  it("neither branch may be blank — a missing sentence is not a safe default", () => {
    for (const drafted of [true, false]) {
      const t = convertQuotationMessage({ kind: "converted", reservationId: "r", costLinesDrafted: drafted }, OK);
      expect(t.trim().length, `costLinesDrafted=${drafted}`).toBeGreaterThan(30);
      for (const bad of FORBIDDEN) expect(t.toLowerCase(), `leaked "${bad}"`).not.toContain(bad);
    }
  });
});
