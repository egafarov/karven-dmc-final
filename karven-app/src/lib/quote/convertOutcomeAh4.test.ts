// PFR-AH4 — the three conversion paths PFR-AH3 could not reach, and the TONE for all eleven.
//
// PR #139 converted the four throws it could see inside `convertToReservation`. Three sources
// stayed, and each still put Next's generic page text plus a `digest` in the quotations list's
// message box: `actionContext()` (unwrapped here, unlike the save paths), `applyPicksToSnapshot`
// (which throws BY DESIGN on an index the quotation does not have), and the preparation helpers
// between the stop-sale guard and the insert. All three run BEFORE `from("reservation").insert`,
// which is why all three may say "nothing was created" as a fact.
//
// The action is "use server" and cannot be imported; it is pinned in
// app/quote/quoteScreenRawDigestPathsPfrAh4.test.ts. This file runs the decisions and the copy.
import { describe, it, expect } from "vitest";
import {
  CONVERT_QUOTATION_KINDS, CONVERT_NOT_PERMITTED, CONVERT_PICKS_INVALID, CONVERT_NOT_PREPARED,
  convertQuotationMessage, convertQuotationTone, convertQuotationScreenMessage,
  mayHaveCreatedReservation, convertedReservationId, convertedCostLinesDrafted,
  type ConvertQuotationResult, type ConvertSuccessText,
} from "./convertOutcome";
import { isDatabaseInternalMessage } from "../ui/saveOutcome";

const OK: ConvertSuccessText = {
  withCostLines: "Converted → reservation created (Won). Its hotel cost lines were drafted.",
  withoutCostLines: "Converted → reservation created (Won). Open the reservation to check its hotel holds.",
};

const FORBIDDEN = [
  "digest", "application error", "pgrst", "42501", "23505", "row-level security",
  "permission denied", "violates", "constraint", "relation \"", "server components", "error:",
  "invalid hotel pick", "not signed in", "no office assigned",
];

/** The three kinds this slice added, with the one thing they have in common. */
const NEW_KINDS = ["not_permitted", "picks_invalid", "not_prepared"] as const;
const NEW: ConvertQuotationResult[] = NEW_KINDS.map((kind) => ({ kind }) as ConvertQuotationResult);
const NEW_TEXT = [CONVERT_NOT_PERMITTED, CONVERT_PICKS_INVALID, CONVERT_NOT_PREPARED];

describe("PFR-AH4 §1 — the three pre-insert answers", () => {
  it("joined the union, after AH3's eight", () => {
    for (const k of NEW_KINDS) expect(CONVERT_QUOTATION_KINDS).toContain(k);
    // QUOTEUNPRICED01 RESTATED — twelve now. AH4's three are still in the union and still
    // pre-insert; the count moved because a later slice appended one more, not because any of
    // these three changed.
    expect(CONVERT_QUOTATION_KINDS).toHaveLength(12);
  });

  it("each one is worded, and each one may promise nothing was created", () => {
    for (const r of NEW) {
      const t = convertQuotationMessage(r, OK);
      expect(t, `${r.kind} must be worded`).toBeTruthy();
      expect(t.trim().length, `${r.kind} must not be a stub`).toBeGreaterThan(40);
      // Every one of them runs before the reservation insert, so this claim is provable, not hoped.
      expect(t.toLowerCase(), `${r.kind} must say so`).toContain("nothing was created");
    }
  });

  it("NONE of them is flagged as maybe-created — that is what makes the claim safe", () => {
    for (const r of NEW) expect(mayHaveCreatedReservation(r), r.kind).toBe(false);
    for (const r of NEW) expect(convertedReservationId(r), r.kind).toBeNull();
    for (const r of NEW) expect(convertedCostLinesDrafted(r), r.kind).toBe(false);
  });

  it("each names the ONE next move that actually works for its cause", () => {
    // Not signed in / no office: the operator cannot fix the data, only the session.
    expect(CONVERT_NOT_PERMITTED).toContain("Sign in again");
    expect(CONVERT_NOT_PERMITTED).toContain("administrator");
    // Invalid picks: this is the only one the operator CAN fix on the spot, which is exactly why
    // it is not flattened into the generic preparation failure.
    expect(CONVERT_PICKS_INVALID).toContain("Refresh");
    expect(CONVERT_PICKS_INVALID).toContain("choose the confirmed hotels again");
    // Preparation: nothing an operator can name, so it offers the two moves that exist.
    expect(CONVERT_NOT_PREPARED).toContain("Refresh the page and try");
    expect(CONVERT_NOT_PREPARED).toContain("administrator");
  });

  it("the three are genuinely different sentences — none is a copy of another", () => {
    expect(new Set(NEW_TEXT).size).toBe(3);
  });

  it("none of them carries technical text, and none trips the DB-text detector", () => {
    for (const t of NEW_TEXT) {
      const low = t.toLowerCase();
      for (const bad of FORBIDDEN) expect(low, `leaked "${bad}"`).not.toContain(bad);
      expect(isDatabaseInternalMessage(t)).toBe(false);
    }
  });

  it("and none of them invites a retry that could double a booking", () => {
    // "Try again" is safe HERE and nowhere else in this union: these three provably wrote nothing.
    // The pin exists so a later edit cannot reuse this wording on `creation_unconfirmed`.
    for (const t of NEW_TEXT) expect(t.toLowerCase()).not.toContain("convert it again");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE TONE — because eleven answers used to render identically
   ────────────────────────────────────────────────────────────────────────── */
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
  ...NEW,
  // QUOTEUNPRICED01 — the twelfth answer, so every sweep below still covers the whole union.
  { kind: "unpriced_nights" },
];

describe("PFR-AH4 §2 — the tone mapping is total, and it says what the answer means", () => {
  it("the sample covers every kind, so the sweeps below are total", () => {
    expect([...new Set(ALL.map((r) => r.kind))].sort()).toEqual([...CONVERT_QUOTATION_KINDS].sort());
  });

  it("every kind gets one of the three tones — no answer renders untoned", () => {
    for (const r of ALL) expect(["ok", "warn", "err"], r.kind).toContain(convertQuotationTone(r));
  });

  it("ONLY a real conversion is green", () => {
    const green = ALL.filter((r) => convertQuotationTone(r) === "ok").map((r) => r.kind);
    expect([...new Set(green)]).toEqual(["converted"]);
  });

  it("the three that may have created a booking are amber, never red", () => {
    // Painting these red tells an operator to undo or retry something that is real. `already_converted`
    // joins them for the same reason: a reservation exists, it is just not a new one.
    for (const r of ALL.filter(mayHaveCreatedReservation)) {
      if (r.kind === "converted") continue;
      expect(convertQuotationTone(r), r.kind).toBe("warn");
    }
    expect(convertQuotationTone({ kind: "already_converted", code: "R-1" })).toBe("warn");
  });

  it("every answer that says nothing was created is RED — a refusal must look like one", () => {
    for (const r of ALL) {
      const saysNothing = convertQuotationMessage(r, OK).toLowerCase().includes("nothing was created");
      if (saysNothing) expect(convertQuotationTone(r), `${r.kind} must be red`).toBe("err");
    }
  });

  it("the tone and the sentence travel together, so a caller cannot pair them wrongly", () => {
    for (const r of ALL) {
      expect(convertQuotationScreenMessage(r, OK)).toEqual({
        text: convertQuotationMessage(r, OK), tone: convertQuotationTone(r),
      });
    }
  });

  it("PR #141 is untouched: the cost-line branch still chooses the sentence, and stays green", () => {
    const drafted = convertQuotationScreenMessage({ kind: "converted", reservationId: "r", costLinesDrafted: true }, OK);
    const not = convertQuotationScreenMessage({ kind: "converted", reservationId: "r", costLinesDrafted: false }, OK);
    expect(drafted).toEqual({ text: OK.withCostLines, tone: "ok" });
    expect(not).toEqual({ text: OK.withoutCostLines, tone: "ok" });
  });
});
