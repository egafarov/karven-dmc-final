// QUOTE-MANUAL-HOTEL-01 (2026-08-18) — the quote builder's hotel picker.
//
// Symptom: pick a catalogue hotel for a stay, then change that stay to
// "— Manual / off-catalogue —", and the Name field opens already filled with the catalogue
// hotel the operator has just moved away from.
//
// Why it mattered more than a tidy-up: for a manual stay the builder sends
// `hotelId: ""` and `hotelName: s.hotelName` into buildQuoteHotels, and that name is what
// every per-night line — and therefore the itinerary and the voucher — prints. So the
// pre-filled field was not cosmetic: leave it alone and the quote names a hotel nobody
// chose, at a price taken from the manual row. An empty field asks to be typed in; a
// filled one asks to be believed.
//
// Cause: one branch. The picker's write was
//     st.hotelId = v; if (v !== MANUAL) { st.hotelName = …; st.mCur = …; }
// with no else, so the name written by the previous catalogue choice simply survived.
//
// QuoteClient is a "use client" component with hooks and server-action imports, so it
// cannot be imported here. The picker's write is TRANSCRIBED below and the exact source
// line is pinned, so the transcription cannot drift away from the screen in silence; the
// consequence is then measured through the REAL buildQuoteHotels, not a stand-in.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Stay, type QuoteContext, buildQuoteHotels } from "../../lib/quote/build";
import type { RateRow } from "../../lib/rates/resolve";

const read = (...p: string[]) =>
  readFileSync(join(process.cwd(), "src", ...p), "utf8").replace(/\r\n/g, "\n");
const JSX_COMMENT = new RegExp("\\{\\s*/\\*[\\s\\S]*?\\*/\\s*\\}", "g");
const BLOCK_COMMENT = new RegExp("/\\*[\\s\\S]*?\\*/", "g");
const LINE_COMMENT = new RegExp("(^|[^:])//[^\\n]*", "gm");
const CODE = read("app", "quote", "QuoteClient.tsx")
  .replace(JSX_COMMENT, " ").replace(BLOCK_COMMENT, " ").replace(LINE_COMMENT, "$1");

const MANUAL = "__manual__";

/** The catalogue the picker reads through `hotelById`. */
const CATALOGUE: Record<string, { name: string; currency: string }> = {
  h1: { name: "Hilton Baku", currency: "AZN" },
  h2: { name: "Sheki Palace", currency: "USD" },
};

/** One stay row, reduced to the four fields the picker writes. */
interface StayRow { hotelId: string; hotelName: string; mCur: string; nights: number }
const blankStay = (): StayRow => ({ hotelId: "", hotelName: "", mCur: "USD", nights: 2 });

/** TRANSCRIBED from the picker's onChange in QuoteClient.tsx — pinned verbatim below. */
const pick = (st: StayRow, v: string): StayRow => {
  const nx: StayRow = { ...st, hotelId: v };
  if (v !== MANUAL) {
    nx.hotelName = CATALOGUE[v]?.name ?? "";
    nx.mCur = CATALOGUE[v]?.currency ?? "USD";
  } else {
    nx.hotelName = "";
  }
  return nx;
};

/** The same write as it shipped BEFORE this slice: no else branch. Kept so the defect is
 *  something this file executes rather than something it merely describes. */
const pickBeforeFix = (st: StayRow, v: string): StayRow => {
  const nx: StayRow = { ...st, hotelId: v };
  if (v !== MANUAL) {
    nx.hotelName = CATALOGUE[v]?.name ?? "";
    nx.mCur = CATALOGUE[v]?.currency ?? "USD";
  }
  return nx;
};

/** TRANSCRIBED from the apiStays mapping in QuoteClient.tsx — also pinned verbatim below.
 *  This is the exact hand-off from the screen to the document builder. */
const toApiStay = (s: StayRow): Stay => ({
  hotelId: s.hotelId === MANUAL ? "" : s.hotelId,
  hotelName: s.hotelName,
  checkIn: "2026-09-10",
  nights: s.nights,
  manual: s.hotelId === MANUAL ? { cur: s.mCur, single: 80, suppl: 12, exb: 20 } : undefined,
});

const rate = (o: Partial<RateRow> & Pick<RateRow, "id" | "sgl" | "dbl_twin" | "exb" | "valid_from" | "valid_to" | "created_at">): RateRow =>
  ({ market: "group", board: "BB", currency: "USD", trpl: null, active: true, ...o });

const CTX: QuoteContext = {
  market: "group",
  ratesByHotel: {
    h1: [rate({ id: "r1", sgl: 100, dbl_twin: 120, exb: 30, valid_from: "2026-01-01", valid_to: "2026-12-31", created_at: "2026-01-02T00:00:00Z" })],
  },
  stopsByHotel: {},
};

describe("QUOTE-MANUAL-HOTEL-01 — the defect, executed", () => {
  it("before the fix, switching to Manual left the catalogue hotel's name behind", () => {
    const after = pickBeforeFix(pick(blankStay(), "h1"), MANUAL);
    expect(after.hotelId).toBe(MANUAL);
    expect(after.hotelName).toBe("Hilton Baku");   // the operator never typed this
  });

  it("and the stale name reached the document, through the real builder", () => {
    const stale = pickBeforeFix(pick(blankStay(), "h1"), MANUAL);
    const built = buildQuoteHotels([toApiStay(stale)], CTX);
    expect(built.nights).toHaveLength(2);
    expect(built.nights.every((n) => n.source === "manual")).toBe(true);
    expect(built.nights.map((n) => n.hotelName)).toEqual(["Hilton Baku", "Hilton Baku"]);
  });
});

describe("QUOTE-MANUAL-HOTEL-01 — the fix", () => {
  it("switching to Manual clears the name", () => {
    const after = pick(pick(blankStay(), "h1"), MANUAL);
    expect(after.hotelId).toBe(MANUAL);
    expect(after.hotelName).toBe("");
  });

  it("so the document falls back to the builder's neutral placeholder, not to someone else's hotel", () => {
    // buildQuoteHotels already answers a blank name with `hotel ${index + 1}`. That is the
    // point of the fix: a stay nobody has named now reads as an unnamed stay — visibly
    // unfinished — instead of confidently printing a hotel the operator moved away from.
    const clean = pick(pick(blankStay(), "h1"), MANUAL);
    const built = buildQuoteHotels([toApiStay(clean)], CTX);
    expect(built.nights.map((n) => n.hotelName)).toEqual(["hotel 1", "hotel 1"]);
    expect(built.nights.map((n) => n.hotelName)).not.toContain("Hilton Baku");
    expect(built.warnings, "a manual stay with no hotelId is still silent").toEqual([]);
  });

  it("a name the operator then types is what the document prints", () => {
    const typed = { ...pick(pick(blankStay(), "h1"), MANUAL), hotelName: "Guest House Xinaliq" };
    const built = buildQuoteHotels([toApiStay(typed)], CTX);
    expect(built.nights.map((n) => n.hotelName)).toEqual(["Guest House Xinaliq", "Guest House Xinaliq"]);
  });

  it("it clears the name no matter how many catalogue hotels were tried first", () => {
    let s = blankStay();
    for (const id of ["h1", "h2", "h1", "h2"]) s = pick(s, id);
    expect(s.hotelName).toBe("Sheki Palace");
    expect(pick(s, MANUAL).hotelName).toBe("");
  });
});

describe("QUOTE-MANUAL-HOTEL-01 — what deliberately did NOT change", () => {
  it("choosing a catalogue hotel still copies its name and its currency", () => {
    const s = pick(blankStay(), "h1");
    expect(s).toEqual({ hotelId: "h1", hotelName: "Hilton Baku", mCur: "AZN", nights: 2 });
    const t = pick(s, "h2");
    expect(t).toEqual({ hotelId: "h2", hotelName: "Sheki Palace", mCur: "USD", nights: 2 });
  });

  it("an id that is not in the catalogue still falls back to empty name and USD", () => {
    expect(pick(blankStay(), "ghost")).toEqual({ hotelId: "ghost", hotelName: "", mCur: "USD", nights: 2 });
  });

  it("the manual currency SURVIVES the switch — it is a default, not a claim about identity", () => {
    // Cleared alongside the name it would leave the operator retyping AZN for an Azerbaijani
    // guest house every time, and an empty currency is a worse starting point than a wrong-ish
    // one they can see and change in the Manual /night row.
    const s = pick(pick(blankStay(), "h1"), MANUAL);
    expect(s.mCur).toBe("AZN");
  });

  it("nothing else on the row is touched", () => {
    const s = { ...blankStay(), nights: 5 };
    expect(pick(s, MANUAL).nights).toBe(5);
    expect(pick(s, "h1").nights).toBe(5);
  });

  it("a catalogue hotel chosen after Manual still fills the name back in", () => {
    const s = pick(pick(blankStay(), "h1"), MANUAL);
    expect(s.hotelName).toBe("");
    expect(pick(s, "h2").hotelName).toBe("Sheki Palace");
  });

  it("catalogue stays still price from the catalogue — the builder path is unchanged", () => {
    const built = buildQuoteHotels([toApiStay(pick(blankStay(), "h1"))], CTX);
    expect(built.nights.every((n) => n.source === "catalogue")).toBe(true);
    expect(built.nights.map((n) => n.hotelName)).toEqual(["Hilton Baku", "Hilton Baku"]);
    expect(built.nights.map((n) => n.single)).toEqual([100, 100]);
  });
});

// ── Source pins ────────────────────────────────────────────────────────────────
// Comment-stripped source only: the paragraph that explains this fix must never be able
// to stand in for the fix. These are also what stops the transcription above from quietly
// describing a screen that has moved on.

describe("QUOTE-MANUAL-HOTEL-01 — the screen matches the transcription", () => {
  it("non-vacuity: the file was read and still contains the picker", () => {
    expect(CODE.length).toBeGreaterThan(20000);
    expect(CODE).toContain('const MANUAL = "__manual__";');
    expect(CODE).toContain("const isManual = s.hotelId === MANUAL;");
    expect(CODE).toContain('[MANUAL]: "— Manual / off-catalogue —"');
  });

  it("the picker's write has BOTH branches, exactly as transcribed", () => {
    expect(CODE).toContain(
      'onChange={(v) => patchStay(i, (st) => { st.hotelId = v; if (v !== MANUAL) { st.hotelName = hotelById[v]?.name ?? ""; st.mCur = hotelById[v]?.currency ?? "USD"; } else { st.hotelName = ""; } })}',
    );
  });

  it("the else branch clears the NAME and nothing else — mCur is not in it", () => {
    const m = /else \{ st\.hotelName = ""; \}/.exec(CODE);
    expect(m, "the clearing branch").not.toBeNull();
    expect(CODE).not.toContain('else { st.hotelName = ""; st.mCur');
  });

  it("the Name field is still the operator's own, bound straight to hotelName", () => {
    expect(CODE).toContain('<TxtIn w="w-44" value={s.hotelName} onChange={(v) => patchStay(i, (st) => { st.hotelName = v; })} />');
    expect(CODE).toContain("{isManual && (<label");
  });

  it("the hand-off to the document builder is unchanged, which is why this defect reached print", () => {
    // Pinned as ONE contiguous fragment on purpose: `hotelName: s.hotelName,` on its own also
    // occurs in the S3b preview mapping further up the file, so a lone substring check would
    // keep passing while this hand-off quietly changed. (Found by the mutation gate: M6.)
    expect(CODE).toContain(
      '      hotelId: s.hotelId === MANUAL ? "" : s.hotelId,\n      hotelName: s.hotelName,\n      checkIn: checkIns[i],\n',
    );
    expect(CODE).toContain("manual: s.useManual || s.hotelId === MANUAL ? { cur: s.mCur, single: s.mSingle, suppl: s.mSuppl, exb: s.mExb } : undefined,");
  });

  it("the ALTERNATES picker was not touched by this slice", () => {
    // It carries the same shape of staleness — switching an alternate to "— typed name —"
    // keeps the catalogue name it had — but its `|| "Hotel"` fallback exists to stop an
    // alternate from ever printing with no name at all. Clearing it would introduce the
    // empty-alternate state that fallback was written to prevent, which is a decision about
    // what an alternate means, not a one-branch bug fix. Left as found, on purpose.
    expect(CODE).toContain('st.alts[ai] = v === MANUAL ? { hotelName: st.alts[ai].hotelName || "Hotel" } : { hotelId: v, hotelName: hotelById[v]?.name ?? "" };');
    expect(CODE).toContain('[MANUAL]: "— typed name —"');
  });

  it("no clock, no randomness, and no new import came in with this change", () => {
    for (const banned of ["Math.random", "Date.now(", "operationalToday("]) {
      expect(`${banned}: ${CODE.includes(banned)}`).toBe(`${banned}: false`);
    }
  });
});
