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
// ADDENDUM (MAJOR-1 / MINOR-1) — the alternates chain is entirely pure, so the Sales Itinerary
// line and the conversion pick are EXECUTED here against production code, not modelled.
import {
  coerceAlts, optionNames, applyPicksToSnapshot, stayHotelLabel, type HotelAlt,
} from "../../lib/quote/hotelOptions";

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

  it("the ALTERNATES picker carries the same fix — and the reason it was skipped was WRONG", () => {
    // SUPERSEDED, NOT DELETED. This test used to read "the ALTERNATES picker was not touched by
    // this slice", and justified it: the `|| "Hotel"` fallback supposedly existed to stop an
    // alternate ever printing with no name, so clearing it would introduce an empty-alternate
    // state. That justification does not survive contact with coerceAlts, which drops a nameless
    // alternate before anything is saved or printed (`if (!hotelName) continue;`). There was no
    // state to protect — only a stale catalogue name being kept, on an option that the Sales
    // Itinerary prints and that conversion can promote into a confirmed reservation hotel.
    // MAJOR-1 of the review closed it; §A below executes the whole chain.
    expect(CODE).toContain('st.alts[ai] = v === MANUAL');
    expect(CODE).toContain('? { hotelName: st.alts[ai].hotelId ? "" : st.alts[ai].hotelName }');
    expect(CODE).toContain(': { hotelId: v, hotelName: hotelById[v]?.name ?? "" };');
    expect(CODE, "no fabricated name on the switch path").not.toContain('{ hotelName: st.alts[ai].hotelName || "Hotel" }');
    expect(CODE).toContain('[MANUAL]: "— typed name —"');
  });

  it("no clock, no randomness, and no new import came in with this change", () => {
    for (const banned of ["Math.random", "Date.now(", "operationalToday("]) {
      expect(`${banned}: ${CODE.includes(banned)}`).toBe(`${banned}: false`);
    }
  });
});

/* ═══════════════════════════════════════════════════════════════════════════════
   ADDENDUM — PR #154 review. MAJOR-1 (alternates), MINOR-3 (make lead), MINOR-1.
   ═══════════════════════════════════════════════════════════════════════════════

   MAJOR-1 is the lead's defect one row down, and it is worse there, because an
   alternate is not decoration. `optionNames` prints it on the Sales Itinerary, and
   `applyPicksToSnapshot` can promote it at conversion into a reservation stay with
   `hotelId: ""`, `hotelName: "<the hotel nobody chose>"`, `confirmedHotel: true` —
   which the voucher then inherits as the hotel's identity.

   The original slice justified skipping it: the `|| "Hotel"` fallback supposedly
   stopped an alternate printing nameless. `coerceAlts` had already made that untrue.
   The three functions in that chain are PURE, so nothing below is a model of them. */

/** TRANSCRIBED from the alternates onChange in QuoteClient.tsx — pinned verbatim above. */
const pickAlt = (alt: HotelAlt, v: string): HotelAlt =>
  v === MANUAL
    ? { hotelName: alt.hotelId ? "" : alt.hotelName }
    : { hotelId: v, hotelName: CATALOGUE[v]?.name ?? "" };

/** The same write as it shipped in PR #154's first commit — the shape MAJOR-1 rejects. */
const pickAltBeforeFix = (alt: HotelAlt, v: string): HotelAlt =>
  v === MANUAL
    ? { hotelName: alt.hotelName || "Hotel" }
    : { hotelId: v, hotelName: CATALOGUE[v]?.name ?? "" };

const stayWithAlts = (lead: string, alts: HotelAlt[]) => ({ hotelName: lead, alts, orSimilar: true });

describe("ADDENDUM §A — MAJOR-1: a catalogue alternative switched to Manual loses the stale name", () => {
  it("before the fix it kept the hotel the operator had just moved away from", () => {
    const alt = pickAlt({ hotelName: "" }, "h1");            // operator picks Hilton Baku
    expect(alt).toEqual({ hotelId: "h1", hotelName: "Hilton Baku" });
    expect(pickAltBeforeFix(alt, MANUAL)).toEqual({ hotelName: "Hilton Baku" });
  });

  it("after the fix the catalogue name is gone and no name is invented", () => {
    const alt = pickAlt({ hotelName: "" }, "h1");
    const manual = pickAlt(alt, MANUAL);
    expect(manual).toEqual({ hotelName: "" });
    expect(manual.hotelName).not.toBe("Hotel");
  });

  it("a name the operator TYPED is theirs and survives the switch", () => {
    expect(pickAlt({ hotelName: "Guest House Xinaliq" }, MANUAL))
      .toEqual({ hotelName: "Guest House Xinaliq" });
  });

  it("catalogue selection itself is untouched, including the unknown-id fallback", () => {
    expect(pickAlt({ hotelName: "" }, "h2")).toEqual({ hotelId: "h2", hotelName: "Sheki Palace" });
    expect(pickAlt({ hotelId: "h1", hotelName: "Hilton Baku" }, "h2"))
      .toEqual({ hotelId: "h2", hotelName: "Sheki Palace" });
    expect(pickAlt({ hotelName: "" }, "ghost")).toEqual({ hotelId: "ghost", hotelName: "" });
  });

  it("an emptied alternative is DROPPED by coerceAlts — the fallback was protecting nothing", () => {
    const emptied = pickAlt(pickAlt({ hotelName: "" }, "h1"), MANUAL);
    expect(coerceAlts([emptied])).toEqual([]);
    expect(coerceAlts([{ hotelName: "   " }]), "whitespace too").toEqual([]);
    expect(coerceAlts([emptied, { hotelName: "Real Name" }])).toEqual([{ hotelName: "Real Name" }]);
  });
});

describe("ADDENDUM §B — MAJOR-1: the chain the stale alternative used to travel", () => {
  it("the Sales Itinerary can no longer print the hotel nobody chose", () => {
    const stale = pickAltBeforeFix(pickAlt({ hotelName: "" }, "h1"), MANUAL);
    const clean = pickAlt(pickAlt({ hotelName: "" }, "h1"), MANUAL);
    // The real document line, from the real formatter.
    expect(optionNames(stayWithAlts("Sheki Palace", coerceAlts([stale]))))
      .toBe("Sheki Palace / Hilton Baku");
    expect(optionNames(stayWithAlts("Sheki Palace", coerceAlts([clean]))))
      .toBe("Sheki Palace");
  });

  it("conversion can no longer promote it into a CONFIRMED reservation hotel", () => {
    const stale = pickAltBeforeFix(pickAlt({ hotelName: "" }, "h1"), MANUAL);
    const before = applyPicksToSnapshot(
      { stays: [{ hotelId: "h2", hotelName: "Sheki Palace", nights: 2, alts: [stale] }] },
      { 0: 1 },
    );
    const s = (before.stays as Record<string, unknown>[])[0];
    // This is the reservation the voucher would have inherited its hotel identity from.
    expect(s.hotelId).toBe("");
    expect(s.hotelName).toBe("Hilton Baku");
    expect(s.confirmedHotel).toBe(true);
  });

  it("…because after the fix there is no such option to pick", () => {
    const clean = pickAlt(pickAlt({ hotelName: "" }, "h1"), MANUAL);
    // coerceAlts drops it, so option 1 does not exist and the server refuses the pick outright.
    expect(() => applyPicksToSnapshot(
      { stays: [{ hotelId: "h2", hotelName: "Sheki Palace", nights: 2, alts: [clean] }] },
      { 0: 1 },
    )).toThrow(/option 1 does not exist/);
  });

  it("a REAL alternative still converts exactly as it did — the fix narrows nothing legitimate", () => {
    const real = pickAlt({ hotelName: "" }, "h1");
    const out = applyPicksToSnapshot(
      { stays: [{ hotelId: "h2", hotelName: "Sheki Palace", nights: 2, alts: [real] }] },
      { 0: 1 },
    );
    const s = (out.stays as Record<string, unknown>[])[0];
    expect(s.hotelId).toBe("h1");
    expect(s.hotelName).toBe("Hilton Baku");
    expect(s.confirmedHotel).toBe(true);
    expect(s.alts).toEqual([{ hotelId: "h2", hotelName: "Sheki Palace" }]);   // former lead retained
  });

  it("a typed manual alternative still converts — only the STALE one disappeared", () => {
    const typed = pickAlt({ hotelName: "Guest House Xinaliq" }, MANUAL);
    const out = applyPicksToSnapshot(
      { stays: [{ hotelId: "h2", hotelName: "Sheki Palace", nights: 2, alts: [typed] }] },
      { 0: 1 },
    );
    const s = (out.stays as Record<string, unknown>[])[0];
    expect(s.hotelId).toBe("");
    expect(s.hotelName).toBe("Guest House Xinaliq");
    expect(s.confirmedHotel).toBe(true);
  });
});

/* ── §C — MINOR-3: `make lead` is the other writer into manual mode ─────────────
   It was unpinned, so a change that made it drag the OUTGOING lead's catalogue name
   into the new manual lead would have shipped unnoticed. The path is transcribed and
   pinned here; the source pins below are what stop the transcription drifting. */

interface AltStay { hotelId: string; hotelName: string; mCur: string; useManual: boolean; alts: HotelAlt[] }

/** TRANSCRIBED from the `make lead` onClick in QuoteClient.tsx — pinned verbatim below. */
const makeLead = (st: AltStay, ai: number): AltStay => {
  const nx: AltStay = { ...st, alts: [...st.alts] };
  const alt = nx.alts[ai];
  const formerLead: HotelAlt = { ...(nx.hotelId !== MANUAL ? { hotelId: nx.hotelId } : {}), hotelName: nx.hotelName || "Hotel" };
  if (alt.hotelId) {
    nx.hotelId = alt.hotelId;
    nx.hotelName = CATALOGUE[alt.hotelId]?.name ?? alt.hotelName;
    nx.useManual = false;
    nx.mCur = CATALOGUE[alt.hotelId]?.currency ?? nx.mCur;
  } else {
    nx.hotelId = MANUAL;
    nx.hotelName = alt.hotelName || "Hotel";
    nx.useManual = true;
  }
  nx.alts[ai] = formerLead;
  return nx;
};

const leadStay = (o: Partial<AltStay> = {}): AltStay =>
  ({ hotelId: "h1", hotelName: "Hilton Baku", mCur: "AZN", useManual: false, alts: [], ...o });

describe("ADDENDUM §C — MINOR-3: make lead cannot drag the outgoing lead's identity", () => {
  it("promoting a TYPED manual alternative gives the typed name, never the old lead's", () => {
    const out = makeLead(leadStay({ alts: [{ hotelName: "Guest House Xinaliq" }] }), 0);
    expect(out.hotelId).toBe(MANUAL);
    expect(out.hotelName).toBe("Guest House Xinaliq");
    expect(out.hotelName, "the outgoing lead must not follow it into manual mode").not.toBe("Hilton Baku");
    expect(out.useManual).toBe(true);
  });

  it("the outgoing lead is demoted WITH its own identity, not the incoming one's", () => {
    const out = makeLead(leadStay({ alts: [{ hotelName: "Guest House Xinaliq" }] }), 0);
    expect(out.alts[0]).toEqual({ hotelId: "h1", hotelName: "Hilton Baku" });
  });

  it("promoting a CATALOGUE alternative reads the catalogue, not the alternative's stored name", () => {
    // The alt row carries a name, but the catalogue is the authority for a catalogue hotel.
    const out = makeLead(leadStay({ alts: [{ hotelId: "h2", hotelName: "stale copy" }] }), 0);
    expect(out.hotelId).toBe("h2");
    expect(out.hotelName).toBe("Sheki Palace");
    expect(out.useManual).toBe(false);
    expect(out.mCur).toBe("USD");
    expect(out.alts[0]).toEqual({ hotelId: "h1", hotelName: "Hilton Baku" });
  });

  it("a manual lead with no name demotes to nothing printable, and coerceAlts drops it", () => {
    // The state PR #154's lead fix makes reachable: manual lead, name not typed yet.
    const out = makeLead(leadStay({ hotelId: MANUAL, hotelName: "", useManual: true, alts: [{ hotelId: "h2", hotelName: "Sheki Palace" }] }), 0);
    expect(out.hotelName).toBe("Sheki Palace");     // the promoted catalogue hotel
    expect(out.alts[0]).toEqual({ hotelName: "Hotel" });
    // PRE-EXISTING and deliberately NOT changed here: `|| "Hotel"` on this path predates the
    // slice — `+ alternative` has always been able to create a blank alternate, and promoting
    // one has always produced this literal. Reported for a separate slice rather than widened
    // into this addendum, whose scope is the stale-identity defect.
    expect(coerceAlts(out.alts), "and it is at least a name, so it is kept")
      .toEqual([{ hotelName: "Hotel" }]);
  });

  it("promoting a NAMELESS alternative does not reach for the old lead either", () => {
    const out = makeLead(leadStay({ alts: [{ hotelName: "" }] }), 0);
    expect(out.hotelName).not.toBe("Hilton Baku");
    expect(out.hotelName).toBe("Hotel");            // pre-existing fallback, pinned as-is
    expect(out.hotelId).toBe(MANUAL);
  });
});

/* ── §D — MINOR-1: one word for a stay whose hotel has no name yet ─────────────
   TAKEN, with a deviation stated openly: the fallback is "Hotel", not the suggested
   "Hotel TBD". The complaint is INCONSISTENCY across six surfaces; adding a fourth
   spelling to two of them would deepen it. "Hotel" is what this repo has printed for
   exactly this case since P0-1 (optionNames, applyPicksToSnapshot) and what the cost
   sheet uses (draftCostRows), so the voucher and the client's own itinerary now agree
   word for word. Scope held to the two readviews named: no validation, no hold or
   cost behaviour, and nothing is written anywhere. */

describe("ADDENDUM §D — MINOR-1: the voucher and guide sheet stop printing an empty cell", () => {
  it("stayHotelLabel answers the question every readview was answering differently", () => {
    expect(stayHotelLabel("Hilton Baku")).toBe("Hilton Baku");
    expect(stayHotelLabel("")).toBe("Hotel");
    expect(stayHotelLabel("   ")).toBe("Hotel");
    expect(stayHotelLabel(null)).toBe("Hotel");
    expect(stayHotelLabel(undefined)).toBe("Hotel");
    expect(stayHotelLabel(42)).toBe("42");
  });

  it("it trims and caps exactly as the module always did — same expression, one owner", () => {
    expect(stayHotelLabel("  Sheki Palace  ")).toBe("Sheki Palace");
    expect(stayHotelLabel("x".repeat(200))).toBe("x".repeat(120));
  });

  it("the Sales Itinerary line is BYTE-IDENTICAL to before the refactor", () => {
    for (const lead of ["Hilton Baku", "", "   ", "  Sheki Palace  "]) {
      expect(optionNames(stayWithAlts(lead, [{ hotelName: "Alt One" }])))
        .toBe(`${lead.trim().slice(0, 120) || "Hotel"} / Alt One`);
    }
  });

  it("the conversion former-lead label is BYTE-IDENTICAL to before the refactor", () => {
    const out = applyPicksToSnapshot(
      { stays: [{ hotelId: "", hotelName: "", nights: 1, alts: [{ hotelName: "Alt One" }] }] },
      { 0: 1 },
    );
    expect(((out.stays as Record<string, unknown>[])[0].alts as HotelAlt[])[0]).toEqual({ hotelName: "Hotel" });
  });

  it("both documents render through it, and neither prints the raw field any more", () => {
    for (const doc of [["app", "reservations", "[id]", "voucher", "page.tsx"],
      ["app", "reservations", "[id]", "guide-sheet", "page.tsx"]]) {
      const src = read(...doc);
      const where = doc[doc.length - 2];
      expect(`${where} imports it: ${src.includes('import { stayHotelLabel } from "@/lib/quote/hotelOptions";')}`)
        .toBe(`${where} imports it: true`);
      expect(`${where} renders it: ${src.includes("{stayHotelLabel(st.hotelName)}")}`)
        .toBe(`${where} renders it: true`);
      expect(`${where} raw field: ${src.includes(">{st.hotelName}<")}`)
        .toBe(`${where} raw field: false`);
    }
  });

  it("no new wording was invented — the repo still knows exactly one fallback word", () => {
    const helper = read("lib", "quote", "hotelOptions.ts");
    for (const invented of ["Hotel TBD", "TBD", "Unnamed", "Not set", "N/A"]) {
      expect(`${invented}: ${helper.includes(invented)}`).toBe(`${invented}: false`);
    }
  });

  it("MINOR-1 stayed a display fallback: it writes nothing and blocks nothing", () => {
    const helper = read("lib", "quote", "hotelOptions.ts");
    // Scoped to the new function's own body. The MODULE does throw — applyPicksToSnapshot
    // refuses an out-of-range pick, which is pre-existing and is what §B relies on — so a
    // module-wide ban would have been a pin that fails for the wrong reason.
    const at = helper.indexOf("export function stayHotelLabel(");
    const body = helper.slice(at, helper.indexOf("}", at) + 1);
    expect(at, "the helper is still there").toBeGreaterThan(-1);
    expect(body).toContain('return capName(hotelName) || "Hotel";');
    for (const banned of ["throw", "if (", "supabase", "insert(", "update(", "revalidate"]) {
      expect(`${banned}: ${body.includes(banned)}`).toBe(`${banned}: false`);
    }
    for (const banned of ["supabase", "insert(", "revalidate"]) {
      expect(`module ${banned}: ${helper.includes(banned)}`).toBe(`module ${banned}: false`);
    }
    // The operator-facing editors still show the field as EMPTY, so it still reads as unfinished
    // work; only the printed documents fall back.
    expect(CODE).toContain('<TxtIn w="w-44" value={s.hotelName} onChange={(v) => patchStay(i, (st) => { st.hotelName = v; })} />');
    expect(CODE, "the builder must not adopt the document fallback").not.toContain("stayHotelLabel");
  });
});

/* ── §E — the addendum's source pins ──────────────────────────────────────────
   The transcriptions in §A and §C are only honest while the screen still says what
   they say. Comment-stripped, as everywhere in this file. */

describe("ADDENDUM §E — the screen matches the addendum's transcriptions", () => {
  it("the alternates switch clears a CATALOGUE name and keeps a typed one", () => {
    expect(CODE).toContain('? { hotelName: st.alts[ai].hotelId ? "" : st.alts[ai].hotelName }');
    expect(CODE, "no invented name on this path").not.toContain('st.alts[ai].hotelName || "Hotel"');
  });

  it("the typed-name input for an alternative is unchanged", () => {
    expect(CODE).toContain('{!a.hotelId && <TxtIn w="w-36" placeholder="Hotel name…" value={a.hotelName} onChange={(v) => patchStay(i, (st) => { st.alts[ai] = { hotelName: v }; })} />}');
  });

  it("make lead still reads the catalogue for a catalogue alternative", () => {
    expect(CODE).toContain("st.hotelId = alt.hotelId; st.hotelName = hotelById[alt.hotelId]?.name ?? alt.hotelName;");
    expect(CODE).toContain("st.useManual = false; st.mCur = hotelById[alt.hotelId]?.currency ?? st.mCur;");
  });

  it("make lead takes the ALTERNATIVE's name into manual mode — never the outgoing lead's", () => {
    // The one line MINOR-3 exists for: `alt.hotelName`, not `st.hotelName`.
    expect(CODE).toContain('st.hotelId = MANUAL; st.hotelName = alt.hotelName || "Hotel"; st.useManual = true;');
  });

  it("the outgoing lead is captured BEFORE the promotion overwrites it", () => {
    const at = CODE.indexOf("const formerLead: HotelAlt = {");
    const promote = CODE.indexOf("st.hotelId = alt.hotelId;");
    const assign = CODE.indexOf("st.alts[ai] = formerLead;");
    expect(at, "the capture is still there").toBeGreaterThan(-1);
    expect(at, "…and still precedes the promotion, or it would capture the new lead").toBeLessThan(promote);
    expect(assign, "…and is written back after").toBeGreaterThan(promote);
    expect(CODE).toContain('const formerLead: HotelAlt = { ...(st.hotelId !== MANUAL ? { hotelId: st.hotelId } : {}), hotelName: st.hotelName || "Hotel" };');
  });

  it("the LEAD fix from the original slice is still in place", () => {
    expect(CODE).toContain(
      'onChange={(v) => patchStay(i, (st) => { st.hotelId = v; if (v !== MANUAL) { st.hotelName = hotelById[v]?.name ?? ""; st.mCur = hotelById[v]?.currency ?? "USD"; } else { st.hotelName = ""; } })}',
    );
  });

  it("nothing in this addendum touched pricing, FX, tiers or the save path", () => {
    expect(CODE).toContain("return buildQuoteHotels(apiStays, { market, ratesByHotel, stopsByHotel });");
    expect(CODE).toContain("const input: PricingInput = { hotels: built.hotels, lines, combos: DEMO_INPUT.combos, veh, fx, leaders, tiers, childPolicy: DEMO_INPUT.childPolicy, overrides, saleCurrency };");
    expect(CODE).toContain('hotelId: s.hotelId === MANUAL ? "" : s.hotelId,');
    const helper = read("lib", "quote", "hotelOptions.ts");
    expect(helper, "the pick rule itself is untouched").toContain('stay.hotelId = chosen.hotelId ?? "";');
    expect(helper).toContain("stay.confirmedHotel = true;");
    expect(helper, "and coerceAlts still drops the nameless").toContain("if (!hotelName) continue;");
  });
});
