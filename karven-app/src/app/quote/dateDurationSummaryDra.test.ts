// DR-A — THE DATE / DURATION SUMMARY IS NO LONGER FROZEN AT MOUNT.
//
// THE REPORT said the reservation / quotation summary was "hardcoded to start date + 3 nights",
// reproducing on 5 of 5 independent test reservations. It is not a hardcoded 3. The quote builder
// held its programme in a `useState` INITIALIZER, which runs ONCE, at mount:
//
//     const [program, setProgram] = useState(() => {
//       const fromSnap = cleanProgram(loaded?.snapshot?.program);
//       if (fromSnap.length) return fromSnap;
//       const totalN = stays.reduce((a, s) => a + Math.max(0, Math.floor(s.nights)), 0);
//       return seedProgram(totalN + 1);
//     });
//
// At that instant `stays` was still the PLACEHOLDER seed — `props.hotels.slice(0, 3)` with nights
// [2, 1, 3]. (QUOTEDEFAULT01 has since removed that seed outright: a new quotation now starts with
// ZERO stays, because the first three catalogue hotels included a ZZ ALPHA TEST fixture. None of
// the DR-A arithmetic below depends on it — these tests ask what the frozen-at-mount programme did
// with a GIVEN set of stays, and that is unchanged.)
// The tester's tenant showed TWO hotels, so every new quote froze at 2 + 1 = 3 nights
// and stayed there no matter what itinerary was then built, because CORE-2B makes the programme
// the sole authority for duration. The saved end_date, the reservation converted from it and the
// header summary all reported a number computed before any real data existed. A three-hotel
// catalogue would have produced a constant SIX, and an empty one a constant TWO — the "3" is data,
// not a literal, which is why it reproduced identically five times.
//
// CORE-2B IS NOT CHANGED HERE and these tests exist partly to prove that: hotel stays still never
// become the persisted source of truth. What changed is only the DRAFT the operator starts from.
//
// Everything below runs the REAL seams — draftProgramme / effectiveProgramme, the committed
// builderDurationDecision (which itself delegates to the B1.3 persistence functions), and the
// reservation's own durationNights — plus source pins on the two files a future edit could
// silently un-fix. Relative imports throughout: the vitest config resolves no "@/" alias.
//
// SIZE, STATED PRECISELY (the first report of this file said "69 tests" without saying what was
// being counted): this file declares 35 `it(...)` blocks — 31 plain and 4 `it.each(...)` — and
// vitest reports 70 executed cases, because the four `it.each` blocks expand their tables. Both
// numbers are real; they count different things. Anyone quoting one should say which.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { builderDurationDecision, builderDurationWarnings } from "./builderDuration";
import {
  draftProgramme,
  effectiveProgramme,
  applyProgrammeEdit,
  programmeIsOperatorOwned,
  stayNightsOf,
} from "../../lib/quote/draftProgramme";
import { cleanProgram, type ProgramDay } from "../../lib/quote/program";
import { stayNightsFromSnapshot, programmeDayCountFromSnapshot } from "../../lib/quote/persistDuration";
import { durationNights, durationLabel } from "../../lib/reservation/truth";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");

type Stay = { hotelId?: string; hotelName: string; nights: number };
const stay = (hotelName: string, nights: number, hotelId = hotelName.toLowerCase()): Stay =>
  ({ hotelId, hotelName, nights });

/** The placeholder seed a NEW quote USED TO mount with, reproduced from QuoteClient's own
 *  initializer as it stood when DR-A was written: the first three catalogue hotels at nights
 *  [2, 1, 3]. QUOTEDEFAULT01 removed that seed, so this is now a HISTORICAL fixture — kept, not
 *  deleted, because every DR-A assertion it drives is about the arithmetic the frozen programme
 *  performed on a given set of stays, which this slice does not touch. The source pin further
 *  down is inverted to match: it now asserts the seed's ABSENCE. */
const placeholderStays = (catalogueSize: number): Stay[] =>
  Array.from({ length: Math.min(3, catalogueSize) }, (_, i) =>
    stay(`Catalogue hotel ${i + 1}`, [2, 1, 3][i] ?? 1, `cat${i + 1}`));

/** THE OLD, DEFECTIVE BEHAVIOUR — the programme frozen at mount, verbatim. Kept so the tests can
 *  state what they are protecting against instead of only asserting the new numbers. */
const frozenAtMountProgramme = (staysAtMount: Stay[]): ProgramDay[] => {
  const totalN = staysAtMount.reduce((a, s) => a + Math.max(0, Math.floor(s.nights)), 0);
  const n = Math.max(1, totalN + 1);
  return Array.from({ length: n }, (_, i) => ({ title: `Day ${i + 1}`, items: [] }));
};

/**
 * The DR-A builder programme state, mirroring QuoteClient exactly:
 *   · `edited` — the operator's OWN programme; a loaded snapshot's counts as theirs at once.
 *   · the draft — RECOMPUTED from the CURRENT stays on every read, never stored.
 *   · `setProgram` — the first edit promotes the draft the operator is looking at into their copy.
 * The equivalence between this and the component is source-pinned in the last describe block.
 */
function builder(initial: { snapshotProgram?: unknown; stays: Stay[] }) {
  const fromSnap = cleanProgram(initial.snapshotProgram);
  let edited: ProgramDay[] | null = fromSnap.length ? fromSnap : null;
  let stays: Stay[] = initial.stays;

  return {
    setStays(next: Stay[]) { stays = next; },
    get stays() { return stays; },
    get draft(): ProgramDay[] { return draftProgramme(stays); },
    get program(): ProgramDay[] { return effectiveProgramme(edited, draftProgramme(stays)); },
    get operatorOwned(): boolean { return programmeIsOperatorOwned(edited); },
    setProgram(updater: ProgramDay[] | ((p: ProgramDay[]) => ProgramDay[])) {
      edited = applyProgrammeEdit(edited, draftProgramme(stays), updater); // the REAL transition
    },
    /** Rename a day — the smallest real operator edit, and the one that takes ownership. */
    renameDay(index: number, title: string) {
      this.setProgram((p) => p.map((d, i) => (i === index ? { ...d, title } : d)));
    },
    decide(startDate: string) {
      return builderDurationDecision({ startDate, program: this.program, stays });
    },
  };
}

const ok = (d: ReturnType<typeof builderDurationDecision>) => {
  if (!d.ok) throw new Error(`expected an ok duration decision, got ${d.code}: ${d.message}`);
  return d;
};

/* ─────────────────────────────────────────────────────────────────────────────
   1 · NO FROZEN PLACEHOLDER SUMMARY
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-A · the frozen placeholder summary is gone", () => {
  it("the tester's exact case: a 2-hotel catalogue no longer reports 3 nights forever", () => {
    const b = builder({ stays: placeholderStays(2) });

    // The mount state genuinely is 3 nights — that is where the "+3" came from, and it is honest
    // for as long as the placeholder stays are what the quote actually contains.
    expect(stayNightsOf(b.stays)).toBe(3);
    expect(ok(b.decide("2026-09-01")).nights).toBe(3);

    // The operator now builds the real itinerary. The OLD code answered 3 here. The new code does
    // not, and — the point of the test — does not answer 3 for ANY of these.
    for (const [stays, nights] of [
      [[stay("Fairmont Baku", 6)], 6],
      [[stay("Fairmont Baku", 1)], 1],
      [[stay("Fairmont Baku", 2), stay("Rooms Tbilisi", 5)], 7],
      [[stay("Fairmont Baku", 4), stay("Rooms Tbilisi", 4), stay("Shahdag", 4)], 12],
    ] as [Stay[], number][]) {
      b.setStays(stays);
      const d = ok(b.decide("2026-09-01"));
      expect(d.nights, `stays ${JSON.stringify(stays.map((s) => s.nights))}`).toBe(nights);
      expect(frozenAtMountProgramme(placeholderStays(2)).length - 1).toBe(3); // what the old code would have said
    }
  });

  it("the frozen number was catalogue size, never a literal 3", () => {
    // Proof the report's "3" is data. Two hotels froze at 2+1; three froze at 2+1+3; none froze at
    // the single manual placeholder's 2. Nothing in the codebase ever contained a hardcoded +3.
    expect(frozenAtMountProgramme(placeholderStays(2)).length - 1).toBe(3);
    expect(frozenAtMountProgramme(placeholderStays(3)).length - 1).toBe(6);
    expect(frozenAtMountProgramme(placeholderStays(9)).length - 1).toBe(6); // slice(0, 3) caps it
    expect(frozenAtMountProgramme([stay("Hotel 1", 2)]).length - 1).toBe(2); // empty catalogue path
  });

  it("no source file stamps a 3-night default anywhere on the quote duration path", () => {
    // Comments are stripped first: these files DISCUSS the "+3" defect at length, and a pin that
    // fired on prose would only teach the next author to delete the explanation.
    const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

    // The stripper is itself pinned, so a broken regex cannot turn this into a test that passes
    // because it examines nothing: draftProgramme.ts's prose DOES say "+3", and the code does not.
    const draft = read("lib", "quote", "draftProgramme.ts");
    expect(draft).toMatch(/\+3\b/);
    expect(code(draft)).not.toMatch(/\+3\b/);
    expect(code(draft)).toContain("export function draftProgramme");

    for (const [name, src] of [
      ["draftProgramme.ts", draft],
      ["builderDuration.ts", read("app", "quote", "builderDuration.ts")],
      ["persistDuration.ts", read("lib", "quote", "persistDuration.ts")],
    ] as [string, string][]) {
      expect(code(src), name).not.toMatch(/nights\s*[:=]\s*3\b/);
      expect(code(src), name).not.toMatch(/\+\s*3\b/);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · BEFORE THE OPERATOR EDITS — THE DRAFT FOLLOWS THE STAYS
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-A · while untouched, the draft programme follows the stays", () => {
  it("adding, lengthening and removing stays all move the summary", () => {
    const b = builder({ stays: [stay("Fairmont Baku", 2)] });
    expect(b.operatorOwned).toBe(false);

    expect(ok(b.decide("2026-05-10")).nights).toBe(2);
    expect(ok(b.decide("2026-05-10")).endDate).toBe("2026-05-12");

    b.setStays([stay("Fairmont Baku", 2), stay("Rooms Tbilisi", 3)]);   // add a city
    expect(ok(b.decide("2026-05-10")).nights).toBe(5);
    expect(ok(b.decide("2026-05-10")).endDate).toBe("2026-05-15");

    b.setStays([stay("Fairmont Baku", 4), stay("Rooms Tbilisi", 3)]);   // lengthen the first
    expect(ok(b.decide("2026-05-10")).nights).toBe(7);
    expect(ok(b.decide("2026-05-10")).endDate).toBe("2026-05-17");

    b.setStays([stay("Rooms Tbilisi", 3)]);                             // drop a stay
    expect(ok(b.decide("2026-05-10")).nights).toBe(3);
    expect(ok(b.decide("2026-05-10")).endDate).toBe("2026-05-13");

    expect(b.operatorOwned).toBe(false); // still nobody's programme but the draft's
  });

  it("the draft honours CORE-2B: days = nights + 1", () => {
    for (const nights of [1, 2, 3, 5, 8, 14, 21]) {
      const days = draftProgramme([stay("H", nights)]).length;
      expect(days, `${nights} nights`).toBe(nights + 1);
      expect(ok(builderDurationDecision({ startDate: "2026-01-01", program: draftProgramme([stay("H", nights)]), stays: [stay("H", nights)] })).nights).toBe(nights);
    }
  });

  it("a loaded quotation's own programme is the operator's from the first render", () => {
    // Opening a saved 8-day quote whose hotels cover 3 nights must NOT reseed to 4 days.
    const b = builder({
      snapshotProgram: Array.from({ length: 8 }, (_, i) => ({ title: `Day ${i + 1}`, items: [] })),
      stays: [stay("Fairmont Baku", 3)],
    });
    expect(b.operatorOwned).toBe(true);
    expect(b.program).toHaveLength(8);
    expect(ok(b.decide("2026-06-01")).nights).toBe(7);
    expect(ok(b.decide("2026-06-01")).endDate).toBe("2026-06-08");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · AFTER THE OPERATOR EDITS — THE STAYS NO LONGER REWRITE IT
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-A · once the operator owns the programme, stays cannot rewrite its duration", () => {
  it("a single day rename takes ownership, and later stay edits leave the duration alone", () => {
    const b = builder({ stays: [stay("Fairmont Baku", 2), stay("Rooms Tbilisi", 3)] });
    expect(ok(b.decide("2026-04-02")).nights).toBe(5);

    b.renameDay(0, "Arrival — Baku, Old City walk");
    expect(b.operatorOwned).toBe(true);
    expect(b.program).toHaveLength(6);
    expect(b.program[0].title).toBe("Arrival — Baku, Old City walk");

    b.setStays([stay("Fairmont Baku", 9), stay("Rooms Tbilisi", 9), stay("Shahdag", 9)]);
    const d = ok(b.decide("2026-04-02"));
    expect(d.nights).toBe(5);                 // NOT 27
    expect(d.endDate).toBe("2026-04-07");
    expect(b.program).toHaveLength(6);
    expect(b.program[0].title).toBe("Arrival — Baku, Old City walk"); // and the words survive

    b.setStays([]);                            // even removing every hotel
    expect(ok(b.decide("2026-04-02")).nights).toBe(5);
  });

  it("the operator changing the programme itself is what changes the duration", () => {
    const b = builder({ stays: [stay("Fairmont Baku", 4)] });
    b.renameDay(0, "Arrival");
    expect(ok(b.decide("2026-04-02")).nights).toBe(4);

    b.setProgram((p) => [...p, { title: "Day 6 — extension", items: [] }]);
    expect(ok(b.decide("2026-04-02")).nights).toBe(5);
    expect(ok(b.decide("2026-04-02")).endDate).toBe("2026-04-07");

    b.setProgram((p) => p.slice(0, 3));
    expect(ok(b.decide("2026-04-02")).nights).toBe(2);
  });

  it("effectiveProgramme is the whole rule, and it prefers the operator's copy exactly", () => {
    const mine: ProgramDay[] = [{ title: "Mine", items: [] }, { title: "Also mine", items: [] }];
    const draft = draftProgramme([stay("H", 6)]);
    expect(effectiveProgramme(mine, draft)).toBe(mine);
    expect(effectiveProgramme(null, draft)).toBe(draft);
    expect(programmeIsOperatorOwned(mine)).toBe(true);
    expect(programmeIsOperatorOwned(null)).toBe(false);
    // An emptied programme is still THEIRS — it must not silently fall back to the draft.
    expect(effectiveProgramme([], draft)).toEqual([]);
    expect(programmeIsOperatorOwned([])).toBe(true);
  });

  it("the first edit starts from the DRAFT the operator is looking at, not from nothing", () => {
    const draft = draftProgramme([stay("Fairmont Baku", 5)]); // six days on screen
    const after = applyProgrammeEdit(null, draft, (p) => p.map((d, i) => (i === 2 ? { ...d, title: "Gobustan" } : d)));
    expect(after).toHaveLength(6);            // days 1, 2 and 4-6 survive the edit
    expect(after[2].title).toBe("Gobustan");
    expect(after[0].title).toBe("Day 1");

    // A second edit builds on THEIR copy, and the draft is now irrelevant to it.
    const other = draftProgramme([stay("Fairmont Baku", 20)]);
    const again = applyProgrammeEdit(after, other, (p) => [...p, { title: "Day 7 — extension", items: [] }]);
    expect(again).toHaveLength(7);            // not 21
    expect(again[2].title).toBe("Gobustan");

    // A direct value replaces wholesale, and emptying the programme is respected as an edit.
    expect(applyProgrammeEdit(after, draft, [])).toEqual([]);
    expect(applyProgrammeEdit(null, draft, [{ title: "Only day", items: [] }])).toHaveLength(1);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · INCOMPLETE DATA STAYS INCOMPLETE
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-A · incomplete data is reported as incomplete, never fabricated", () => {
  const incomplete: [string, unknown][] = [
    ["no stays at all", []],
    ["a stay with zero nights", [{ hotelName: "H", nights: 0 }]],
    ["a stay with no nights field", [{ hotelName: "H" }]],
    ["a stay with a negative night count", [{ hotelName: "H", nights: -4 }]],
    ["a stay with a non-numeric night count", [{ hotelName: "H", nights: "soon" }]],
    ["a NaN night count", [{ hotelName: "H", nights: Number.NaN }]],
    ["stays that are not an array", null],
    ["stays that are an object", { hotelName: "H", nights: 3 }],
    ["a stay that is not an object", ["Fairmont"]],
  ];

  it.each(incomplete)("%s yields an empty draft, not a made-up trip", (_label, stays) => {
    expect(stayNightsOf(stays)).toBe(0);
    expect(draftProgramme(stays)).toEqual([]);
  });

  it.each(incomplete)("%s refuses in words instead of stamping a duration", (_label, stays) => {
    const d = builderDurationDecision({ startDate: "2026-09-01", program: draftProgramme(stays), stays });
    expect(d.ok).toBe(false);
    if (d.ok) throw new Error("unreachable");
    expect(d.code).toBe("invalid_duration");
    expect(d.message).toContain("needs a programme of at least 2 days");
    expect(d.message).not.toMatch(/\b3\b/);
  });

  it("a missing arrival date does not invent one either", () => {
    const stays = [stay("Fairmont Baku", 4)];
    const d = ok(builderDurationDecision({ startDate: "", program: draftProgramme(stays), stays }));
    expect(d.nights).toBe(4);       // the programme still states a duration
    expect(d.endDate).toBeNull();   // but no departure is derived from nothing
    expect(durationLabel(null, d.endDate)).toBe("—");
  });

  it("a one-day programme is refused rather than clamped to something", () => {
    const program = [{ title: "Day 1", items: [] }];
    const d = builderDurationDecision({ startDate: "2026-09-01", program, stays: [] });
    expect(d.ok).toBe(false);
    if (d.ok) throw new Error("unreachable");
    expect(d.code).toBe("invalid_duration");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · THE QUOTE AND THE RESERVATION IT BECOMES AGREE
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-A · quote → reservation carries the corrected duration unchanged", () => {
  it("convertToReservation copies the quotation's stored dates verbatim", () => {
    const actions = read("app", "quote", "actions.ts");
    expect(actions).toContain("start_date: q.start_date, end_date: q.end_date");
    // It must not re-derive, offset or default the reservation's dates.
    expect(actions).not.toMatch(/end_date:\s*(?!q\.end_date)[^,\n]*addDays/);
  });

  it("the reservation's own night count reproduces the quote's, for every duration", () => {
    for (const nights of [1, 2, 3, 4, 7, 10, 30]) {
      const stays = [stay("Fairmont Baku", nights)];
      const d = ok(builderDurationDecision({ startDate: "2026-10-04", program: draftProgramme(stays), stays }));
      expect(d.nights).toBe(nights);
      // The reservation reads nothing but the two dates it was handed.
      expect(durationNights(d.startDate, d.endDate)).toBe(nights);
      expect(durationLabel(d.startDate, d.endDate)).toBe(nights === 1 ? "1 night" : `${nights} nights`);
    }
  });

  it("the operator's edited programme — not the hotels — is what the reservation inherits", () => {
    const b = builder({ stays: [stay("Fairmont Baku", 2), stay("Rooms Tbilisi", 3)] });
    b.renameDay(0, "Arrival");
    b.setStays([stay("Fairmont Baku", 11)]);
    const d = ok(b.decide("2026-10-04"));
    expect(d.startDate).toBe("2026-10-04");
    expect(d.endDate).toBe("2026-10-09");
    expect(durationNights(d.startDate, d.endDate)).toBe(5); // the programme's 5, not the hotels' 11
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · THE SAME HOTEL TWICE IS TWO STAYS
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-A · repeated hotels stay distinct", () => {
  it("Baku → Sheki → Baku counts both Baku stays", () => {
    const stays = [
      stay("Fairmont Baku", 2, "h-baku"),
      stay("Sheki Palace", 1, "h-sheki"),
      stay("Fairmont Baku", 3, "h-baku"), // same hotel, same id, back at the end of the tour
    ];
    expect(stayNightsOf(stays)).toBe(6);
    expect(draftProgramme(stays)).toHaveLength(7);
    expect(ok(builderDurationDecision({ startDate: "2026-08-12", program: draftProgramme(stays), stays })).nights).toBe(6);
    expect(ok(builderDurationDecision({ startDate: "2026-08-12", program: draftProgramme(stays), stays })).endDate).toBe("2026-08-18");
  });

  it("dropping the repeat would change the answer — so nothing is deduplicating", () => {
    const withRepeat = [stay("Fairmont Baku", 2, "h-baku"), stay("Sheki Palace", 1, "h-sheki"), stay("Fairmont Baku", 3, "h-baku")];
    const deduped = [stay("Fairmont Baku", 2, "h-baku"), stay("Sheki Palace", 1, "h-sheki")];
    expect(stayNightsOf(withRepeat)).not.toBe(stayNightsOf(deduped));
    expect(stayNightsOf(deduped)).toBe(3);
  });

  it("two identical rows are not collapsed either", () => {
    const twice = [stay("Fairmont Baku", 4, "h-baku"), stay("Fairmont Baku", 4, "h-baku")];
    expect(stayNightsOf(twice)).toBe(8);
    expect(draftProgramme(twice)).toHaveLength(9);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   7 · PAST, FUTURE, LEAP DAYS AND YEAR ENDS
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-A · the arithmetic is the same whenever the tour happens", () => {
  const cases: [string, string, number, string][] = [
    ["a tour years in the past", "2019-01-05", 4, "2019-01-09"],
    ["a tour years in the future", "2031-11-20", 4, "2031-11-24"],
    ["across a month end", "2026-01-30", 3, "2026-02-02"],
    ["across a year end", "2026-12-29", 5, "2027-01-03"],
    ["across a leap day", "2028-02-27", 3, "2028-03-01"],
    ["across a NON-leap February", "2027-02-26", 3, "2027-03-01"],
    ["across the spring clock change", "2026-03-28", 2, "2026-03-30"],
    ["across the autumn clock change", "2026-10-24", 2, "2026-10-26"],
  ];

  it.each(cases)("%s: %s + %i nights → %s", (_label, start, nights, end) => {
    const stays = [stay("Fairmont Baku", nights)];
    const d = ok(builderDurationDecision({ startDate: start, program: draftProgramme(stays), stays }));
    expect(d.nights).toBe(nights);
    expect(d.endDate).toBe(end);
    // and the reservation, reading only those dates, gets the identical number back
    expect(durationNights(d.startDate, d.endDate)).toBe(nights);
  });

  it("the same itinerary gives the same night count at every start date", () => {
    const stays = [stay("Fairmont Baku", 2), stay("Rooms Tbilisi", 4)];
    const nights = cases.map(([, start]) => ok(builderDurationDecision({ startDate: start, program: draftProgramme(stays), stays })).nights);
    expect(new Set(nights)).toEqual(new Set([6]));
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   8 · THE DIVERGENCE WARNING
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-A · divergence between programme duration and accommodation is surfaced", () => {
  const warn = (startDate: string, program: unknown, stays: unknown) => {
    const d = builderDurationDecision({ startDate, program, stays });
    return d.ok ? builderDurationWarnings(d.notices).map((w) => w.code) : [];
  };

  it("while the draft is following the stays there is nothing to warn about", () => {
    const stays = [stay("Fairmont Baku", 2), stay("Rooms Tbilisi", 3)];
    expect(warn("2026-05-10", draftProgramme(stays), stays)).toEqual([]);
  });

  it("hotels claiming more nights than the operator's programme raises a warning", () => {
    const owned = draftProgramme([stay("Fairmont Baku", 3)]); // 4 days = 3 nights, now theirs
    const stays = [stay("Fairmont Baku", 3), stay("Rooms Tbilisi", 4)]; // 7 nights of hotel
    expect(warn("2026-05-10", owned, stays)).toContain("hotels_over");

    const d = builderDurationDecision({ startDate: "2026-05-10", program: owned, stays });
    if (!d.ok) throw new Error("unreachable");
    const message = builderDurationWarnings(d.notices).find((w) => w.code === "hotels_over")?.message ?? "";
    expect(message).toContain("7");
    expect(message).toContain("3");
    expect(d.nights).toBe(3);          // the warning ADVISES; it does not change the duration
    expect(d.endDate).toBe("2026-05-13");
  });

  it("partial hotel coverage is left as ordinary information, not a warning", () => {
    // 5-night tour, hotels for 3 — a correct quote whose other nights are non-hotel accommodation.
    const owned = draftProgramme([stay("Fairmont Baku", 5)]);
    const stays = [stay("Fairmont Baku", 3)];
    expect(warn("2026-05-10", owned, stays)).not.toContain("hotels_under");
    const d = builderDurationDecision({ startDate: "2026-05-10", program: owned, stays });
    if (!d.ok) throw new Error("unreachable");
    expect(d.notices.map((n) => n.code)).toContain("hotels_under"); // the notice still exists
  });

  it("a quote with no hotels yet is not warned at", () => {
    const owned = draftProgramme([stay("Fairmont Baku", 4)]);
    expect(warn("2026-05-10", owned, [])).toEqual([]);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   9 · THE TWO NIGHT-SUMMING ENTRY POINTS AGREE
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-A · stayNightsOf and stayNightsFromSnapshot cannot drift apart", () => {
  const shapes: unknown[] = [
    [],
    [{ hotelName: "H", nights: 3 }],
    [{ hotelName: "H", nights: 2 }, { hotelName: "H2", nights: 4 }],
    [{ hotelName: "H", nights: 2.7 }],
    [{ hotelName: "H", nights: "5" }],
    [{ hotelName: "H", nights: -1 }, { hotelName: "H2", nights: 6 }],
    [{ hotelName: "H", nights: Number.NaN }],
    [{ hotelName: "H" }],
    ["not an object"],
    [null],
    null,
    undefined,
    {},
  ];

  it.each(shapes.map((s, i) => [i, s] as [number, unknown]))("shape #%i sums identically", (_i, stays) => {
    expect(stayNightsOf(stays)).toBe(stayNightsFromSnapshot({ stays }));
  });

  it("the draft's day count is exactly what the persistence layer will read back", () => {
    for (const nights of [1, 3, 7, 12]) {
      const stays = [{ hotelName: "H", nights }];
      const program = draftProgramme(stays);
      expect(programmeDayCountFromSnapshot({ program, stays })).toBe(nights + 1);
    }
    expect(programmeDayCountFromSnapshot({ program: draftProgramme([]), stays: [] })).toBe(0);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   10 · SOURCE PINS — the fix cannot be quietly undone
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-A · structural pins", () => {
  const client = () => read("app", "quote", "QuoteClient.tsx");

  it("the builder no longer seeds its programme from stays inside a mount-once initializer", () => {
    const src = client();
    expect(src).not.toContain("seedProgram");
    expect(src).not.toMatch(/useState<ProgramDay\[\]>\(/);
  });

  it("the builder holds the operator's copy separately and recomputes the draft each render", () => {
    const src = client();
    expect(src).toContain("useState<ProgramDay[] | null>");
    expect(src).toContain("draftProgramme(stays)");
    expect(src).toContain("effectiveProgramme(programEdited, programDraft)");
    // the first edit promotes the draft — through the pure transition this test exercises directly
    expect(src).toContain("applyProgrammeEdit(prev, programDraft, updater)");
    expect(src).toMatch(/useMemo\(\(\) => draftProgramme\(stays\), \[stays\]\)/);
  });

  // ADDENDUM (PR #124 review, MINOR). Two ways to re-freeze the draft at mount that the pins above
  // did not both catch. Measured before adding these, by mutating QuoteClient.tsx and re-running:
  //
  //   useMemo(() => draftProgramme(stays), [])                          -> already KILLED
  //   useState<ProgramDay[] | null>(() => …: draftProgramme(stays))     -> SURVIVED
  //
  // The second is the real gap, and it is the nastier of the two: seeding the "not yet edited"
  // state with a copy of the draft keeps `useState<ProgramDay[] | null>`, keeps
  // `draftProgramme(stays)` and keeps `effectiveProgramme(programEdited, programDraft)` in the
  // file, so every pin above still passed — while `programEdited` would be non-null from the
  // first render, `effectiveProgramme` would always return that frozen mount-time copy, and the
  // exact defect DR-A exists to remove would be back with the fix's own vocabulary on top of it.
  // `null` is not an implementation detail here; it IS the "the operator has not written one yet"
  // fact, and these two lines are pinned verbatim so it cannot be paraphrased away.
  it("neither re-freeze regression can slip back in: live draft deps, and a null unedited programme", () => {
    const src = client();
    expect(src, "the draft must follow the CURRENT stays, not the ones at mount")
      .toContain("const programDraft = useMemo(() => draftProgramme(stays), [stays]);");
    expect(src, "an unedited programme must start as null, never as a seeded copy")
      .toContain("return fromSnap.length ? fromSnap : null;");
  });

  // RESTATED by QUOTEDEFAULT01, not deleted. This used to pin the placeholder seed as SHIPPED
  // behaviour, so that the reproduction above could claim to describe today's mount state. The
  // seed is gone: a brand-new quotation was opening with the first three catalogue hotels already
  // SELECTED, which in the AZ Supervisor office meant every new quotation began life holding
  // `ZZ ALPHA TEST El Resort Sheki`. Inverting the assertion keeps this file's grip on the same
  // two lines — they cannot come back without THIS named test failing — while telling the truth
  // about which direction is correct. Comments are stripped first, because QuoteClient's new
  // initializer quotes both removed lines verbatim while explaining why they went. LINE comments
  // are stripped FIRST here, unlike the helper used earlier in this file: QuoteClient carries a
  // line comment ending in the path "lib/pricing-range/" followed by a star, which a block-first
  // stripper reads as the opening of a block comment and then runs 396 lines to a later JSX
  // comment's closer — deleting the seed this test is about, and passing on nothing. The guard
  // below proves the stripper still leaves the file's code behind.
  it("the placeholder seed this test reproduces is GONE from the builder (QUOTEDEFAULT01)", () => {
    const strip = (s: string) => s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
    const src = strip(client());
    expect(src, "the stripper did not swallow the component").toContain("const apiStays: Stay[] = stays.map(");
    expect(src, "no live-catalogue seed").not.toContain("props.hotels.slice(0, 3)");
    expect(src, "no invented night sequence").not.toContain("const nightsSeq = [2, 1, 3]");
    expect(src, "no invented manual placeholder either").not.toContain('hotelName: "Hotel 1"');
    expect(src, "a NEW quotation starts with no stays at all").toContain("return [];");
    // and the one path that DOES restore stays is still there, untouched by that removal
    expect(src, "loaded quotations/versions/templates still restore their own stays")
      .toContain("if (init) return init.stays.map(");
  });

  it("the draft module stays pure — no React, no server, no database", () => {
    const src = read("lib", "quote", "draftProgramme.ts");
    for (const forbidden of ["react", "use client", "use server", "supabase", "createClient", ".insert(", ".update("]) {
      expect(src, `draftProgramme.ts must not contain "${forbidden}"`).not.toContain(forbidden);
    }
    expect(src.match(/^import .*$/gm) ?? []).toEqual(['import { seedProgram, type ProgramDay } from "./program";']);
  });

  it("CORE-2B is untouched: the programme is still the only thing persistence reads for duration", () => {
    const persist = read("lib", "quote", "persistDuration.ts");
    expect(persist).toContain("durationFromProgramme(programmeDays)");
    expect(persist).not.toContain("draftProgramme");
    expect(persist).toContain("hotels never define tour duration");
  });

  it("the hold / direct-reservation stay logic from PR #120–#123 is not on this path", () => {
    const src = read("lib", "quote", "draftProgramme.ts") + read("app", "quote", "builderDuration.ts");
    for (const forbidden of ["holdSeedStay", "holdGuards", "holdStay", "release_date"]) {
      expect(src).not.toContain(forbidden);
    }
  });
});
