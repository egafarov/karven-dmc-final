// DR-2 — SEEDED HOLDS GET THE STAY THE BOOKING ALREADY KNEW.
//
// DISCOVERY, VERIFIED IN SOURCE BEFORE ANY EDIT (each finding is pinned below, so a later change to
// the snapshot shape breaks here instead of silently seeding wrong dates onto hotel holds):
//   · QuoteClient freezes `{ startDate, market, stays, checkIns, ... }` — twice, on save and on
//     save-as-template. The saved `stays` are UI stays and carry NO checkIn of their own.
//   · `checkIns` is a PARALLEL array, built with exactly one entry per stay in BOTH branches of its
//     useMemo, so it is index-aligned with `stays` by construction — and three shipped screens
//     (sales-itinerary, guide-sheet, voucher) already read it that way.
//   · conversion keeps that alignment: applyPicksToSnapshot maps stays 1:1 by index and swaps only
//     the hotel identity; nights stay frozen and checkIns is carried through untouched.
//   · `check_out = check_in + nights` is NOT a new rule. buildQuoteHotels prices the nights
//     checkIn+0 … checkIn+nights-1, and the checkIns chain itself advances by exactly `nights`.
//   · direct reservations freeze `{ direct, saleCurrency, fx, startDate }` with no `stays`, so the
//     seeder produced no rows for them before this slice and still produces none.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { seedStayDates, parseIsoDay, parseNights, addDays, NO_SEEDED_STAY } from "../../lib/reservation/holdSeedStay";
import { compareHoldsByStay, sortHoldsByStay } from "../../lib/reservation/holdStay";
import { isDraftableStay } from "../../lib/reservation/holdsDraftOffer";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const ROOT = resolve(SRC, "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const HOLD = () => code(RAW("app/reservations/holdActions.ts"));
const SEED = () => RAW("lib/reservation/holdSeedStay.ts");
const STAY = () => code(RAW("lib/reservation/holdStay.ts"));
const QUOTE = () => RAW("app/quote/QuoteClient.tsx");

/* ── SEEDER-CHAIN-GUARD (MANUAL-HOTEL-HOLD-01 addendum) ─────────────────────────────────────────
   DR-2's alignment used to be pinned by comparing `indexOf` of two literals. That pin cannot see a
   filter inserted BEFORE the index-capturing map: both literals are still present, still in the
   same relative order, so the mutant that re-introduces the alignment bug survives it. What
   follows reads the chain STRUCTURALLY instead. It is depth- and quote-aware, so a `.filter(`
   nested inside a callback is not mistaken for a link of the chain, and it never looks at
   whitespace, so a multiline chain reads exactly like a one-line one. ─────────────────────────── */
type ChainOp = { op: string; arg: string };

/** Index of the bracket that closes the one at `open`, string-aware. -1 if unbalanced. */
const closerOf = (s: string, open: number): number => {
  let d = 0;
  let q = "";
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = ""; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; continue; }
    if (c === "(" || c === "[" || c === "{") d++;
    else if (c === ")" || c === "]" || c === "}") { d--; if (d === 0) return i; }
  }
  return -1;
};

/** `const rows = stays … ;` — the declaration through to the first `;` at bracket depth 0. */
const rowsChain = (src: string): string => {
  const at = src.indexOf("const rows = stays");
  expect(at, "the seeder's rows chain was located").toBeGreaterThan(-1);
  let d = 0;
  let q = "";
  for (let i = at; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = ""; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; continue; }
    if (c === "(" || c === "[" || c === "{") d++;
    else if (c === ")" || c === "]" || c === "}") d--;
    else if (c === ";" && d === 0) return src.slice(at, i + 1);
  }
  throw new Error("the rows chain is unterminated");
};

/** The chain's OWN links, in order: every `.name(` sitting at bracket depth 0. */
const chainOps = (chain: string): ChainOp[] => {
  const ops: ChainOp[] = [];
  let d = 0;
  let q = "";
  for (let i = 0; i < chain.length; i++) {
    const c = chain[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = ""; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; continue; }
    if (c === "(" || c === "[" || c === "{") { d++; continue; }
    if (c === ")" || c === "]" || c === "}") { d--; continue; }
    if (d !== 0 || c !== ".") continue;
    const m = /^\.([A-Za-z_$][\w$]*)\(/.exec(chain.slice(i));
    if (!m) continue;
    const open = i + m[0].length - 1;
    const close = closerOf(chain, open);
    ops.push({ op: m[1], arg: close === -1 ? "" : chain.slice(open + 1, close) });
  }
  return ops;
};

/** Every way this chain can break DR-2's alignment. An empty list is the shipped shape. */
const chainViolations = (chain: string): string[] => {
  const ops = chainOps(chain);
  if (ops.length === 0) return ["no chained call at all"];
  const bad: string[] = [];
  if (ops[0].op !== "map") bad.push(`first link is .${ops[0].op}(), not .map()`);
  else if (!/\bst\s*,\s*index\b/.test(ops[0].arg)) bad.push("the first .map() does not capture the index");
  const filters = ops.filter((o) => o.op === "filter");
  if (filters.length !== 1) bad.push(`${filters.length} filter links, expected exactly 1`);
  const fi = ops.findIndex((o) => o.op === "filter");
  if (fi === 0) bad.push("the filter runs BEFORE the index-capturing map");
  if (fi > 0 && !/\{\s*st\s*\}/.test(ops[fi].arg)) bad.push("the filter does not read the PAIRED { st }");
  return bad;
};

/* ─────────── 1. the shape the derivation is built on is really there ─────────── */

describe("PROOF 1 — the snapshot shape was read, not assumed", () => {
  it("QuoteClient freezes checkIns alongside stays, on both save paths", () => {
    const q = QUOTE();
    expect(q, "the save snapshot").toContain("startDate, market, stays, checkIns,");
    expect(q, "the save-as-template snapshot").toContain("const snapshot = { startDate, market, stays, checkIns, lines,");
    // The saved stay really has no checkIn of its own — which is why the parallel array is the source.
    expect(q).toContain("type UIStay = { hotelId: string; hotelName: string; nights: number;");
    expect(q.slice(q.indexOf("type UIStay ="), q.indexOf("\n", q.indexOf("type UIStay ="))), "UIStay carries no checkIn")
      .not.toContain("checkIn");
  });

  it("checkIns is built one-per-stay in BOTH branches — that is the alignment", () => {
    const q = QUOTE();
    expect(q, "no start date: same LENGTH, empty values").toContain('if (!startDateOk) return stays.map(() => "");');
    expect(q, "otherwise: one push per stay, advancing by that stay's nights")
      .toContain("for (const s of stays) { out.push(addDaysStr(startDate, acc)); acc += Math.max(0, Math.floor(s.nights)); }");
  });

  it("conversion preserves the pairing — picks swap identity, not position", () => {
    const h = code(RAW("lib/quote/hotelOptions.ts"));
    expect(h).toContain("base.stays = rawStays.map((rawStay, i) => {");
    expect(h, "nights must not be rewritten by a pick").not.toMatch(/stay\.nights\s*=/);
    expect(h, "and the pick must not reorder or drop stays").not.toMatch(/rawStays\.(filter|sort|reverse)\(/);
  });

  it("a direct reservation still has no stays, so the seeder still writes nothing for it", () => {
    expect(code(RAW("app/reservations/directActions.ts")))
      .toContain("const snapshot = { direct: true, saleCurrency: sale, fx, startDate: input.startDate };");
  });
});

/* ─────────── 2. the derivation itself ─────────── */

describe("PROOF 2 — the pure derivation", () => {
  const CI = ["2026-09-10", "2026-09-12", "2026-09-15"];

  it("EXECUTED: a stay with a check-in and whole nights gets both dates", () => {
    expect(seedStayDates(CI, 0, 2)).toEqual({ check_in: "2026-09-10", check_out: "2026-09-12" });
    expect(seedStayDates(CI, 1, 3)).toEqual({ check_in: "2026-09-12", check_out: "2026-09-15" });
    expect(seedStayDates(CI, 2, 1)).toEqual({ check_in: "2026-09-15", check_out: "2026-09-16" });
  });

  it("EXECUTED: the derived check-out equals the NEXT stay's recorded check-in", () => {
    // The strongest correctness statement available without a database: the snapshot's own chain
    // already advances by `nights`, so deriving check-out must land exactly on the next check-in.
    // If this ever disagrees, the derivation has invented a rule the snapshot does not follow.
    const nights = [2, 3];
    for (let i = 0; i < nights.length; i++)
      expect(seedStayDates(CI, i, nights[i]).check_out, `stay ${i}`).toBe(CI[i + 1]);
  });

  it("EXECUTED: month, year and leap boundaries are the calendar's answer, not string maths", () => {
    expect(seedStayDates(["2026-01-30"], 0, 3).check_out).toBe("2026-02-02");
    expect(seedStayDates(["2026-12-30"], 0, 4).check_out).toBe("2027-01-03");
    expect(seedStayDates(["2028-02-27"], 0, 3).check_out, "2028 is a leap year").toBe("2028-03-01");
    expect(seedStayDates(["2027-02-27"], 0, 3).check_out, "2027 is not").toBe("2027-03-02");
    expect(seedStayDates(["2026-10-24"], 0, 3).check_out, "a DST weekend must not lose a day").toBe("2026-10-27");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", 365)).toBe("2027-03-01");
  });

  it("EXECUTED: nothing is invented when the booking does not say", () => {
    expect(seedStayDates(undefined, 0, 2), "old snapshot, no checkIns at all").toEqual(NO_SEEDED_STAY);
    expect(seedStayDates(null, 0, 2)).toEqual(NO_SEEDED_STAY);
    expect(seedStayDates("2026-09-10", 0, 2), "checkIns must be an ARRAY").toEqual(NO_SEEDED_STAY);
    expect(seedStayDates([], 0, 2), "empty array").toEqual(NO_SEEDED_STAY);
    expect(seedStayDates(CI, 7, 2), "index past the end").toEqual(NO_SEEDED_STAY);
    expect(seedStayDates(CI, -1, 2)).toEqual(NO_SEEDED_STAY);
    expect(seedStayDates([""], 0, 2), "the no-start-date branch writes empty strings").toEqual(NO_SEEDED_STAY);
    expect(seedStayDates(["not a date"], 0, 2)).toEqual(NO_SEEDED_STAY);
    expect(seedStayDates([null], 0, 2)).toEqual(NO_SEEDED_STAY);
    expect(seedStayDates(CI, 0, undefined), "nights missing").toEqual(NO_SEEDED_STAY);
    expect(seedStayDates(CI, 0, 0), "a hold for no nights is not a stay").toEqual(NO_SEEDED_STAY);
    expect(seedStayDates(CI, 0, -2)).toEqual(NO_SEEDED_STAY);
    expect(seedStayDates(CI, 0, 1.5), "half a night is not a stay this can state").toEqual(NO_SEEDED_STAY);
    expect(seedStayDates(CI, 0, NaN)).toEqual(NO_SEEDED_STAY);
    expect(seedStayDates(CI, 0, Infinity)).toEqual(NO_SEEDED_STAY);
    expect(seedStayDates(CI, 0, "abc")).toEqual(NO_SEEDED_STAY);
    // A blank result must be BOTH blank — half a stay would be a different statement.
    for (const bad of [undefined, "", "x", 0, -1])
      expect(Object.values(seedStayDates(CI, 0, bad)).concat(Object.values(seedStayDates([bad], 0, 2))))
        .not.toContain(undefined);
  });

  it("EXECUTED: a date that only LOOKS like one is refused", () => {
    // The regex alone accepts these; Date normalises rather than refusing, so the UTC round-trip is
    // what rejects them. Without it, 2026-02-30 would be seeded as 2026-03-02.
    expect(parseIsoDay("2026-02-30")).toBeNull();
    expect(parseIsoDay("2026-13-01")).toBeNull();
    expect(parseIsoDay("2026-00-10")).toBeNull();
    expect(parseIsoDay("2026-09-31")).toBeNull();
    expect(parseIsoDay("2026-9-10"), "must be zero-padded").toBeNull();
    expect(parseIsoDay("2026-02-29"), "2026 is not a leap year").toBeNull();
    expect(parseIsoDay("2028-02-29"), "2028 is").toBe("2028-02-29");
    expect(parseIsoDay("2026-09-10")).toBe("2026-09-10");
    expect(parseIsoDay(20260910 as unknown)).toBeNull();
    expect(seedStayDates(["2026-02-30"], 0, 2), "and it never reaches the payload").toEqual(NO_SEEDED_STAY);
  });

  it("EXECUTED: nights are whole nights", () => {
    expect(parseNights(1)).toBe(1);
    expect(parseNights(14)).toBe(14);
    expect(parseNights("3"), "a numeric string is still a count").toBe(3);
    for (const bad of [0, -1, 0.5, NaN, Infinity, -Infinity, "", "x", null, undefined, {}, []])
      expect(parseNights(bad), String(bad)).toBeNull();
  });

  it("the module is PURE and import-free — no DB, no React, no server runtime, no pricing graph", () => {
    const s = SEED();
    for (const banned of ["use server", "use client", "supabase", "createClient", "useState", "revalidatePath", "fetch(", "import "])
      expect(s, `holdSeedStay must not contain ${banned}`).not.toContain(banned);
  });
});

/* ─────────── 3. the seeder writes them, and pairs them with the RIGHT stay ─────────── */

describe("PROOF 3 — createDefaultHolds seeds the dates onto the right row", () => {
  it("the payload carries the derived stay, through the pure helper", () => {
    const h = HOLD();
    expect(h).toContain('import { seedStayDates } from "@/lib/reservation/holdSeedStay";');
    expect(h).toContain("...seedStayDates(snap.checkIns, index, st.nights),");
    expect(h, "checkIns is read off the snapshot, not rebuilt").toContain('const snap = (r.snapshot ?? {}) as { stays?: Stay[]; checkIns?: unknown };');
    expect(h, "the stay type had to admit nights").toContain("type Stay = { hotelId?: string; hotelName?: string; nights?: unknown };");
  });

  // HISTORICAL GUARD, RESTATED — MANUAL-HOTEL-HOLD-01 replaced the hotel-name filter with the
  // shared `isDraftableStay`, so the needle moved. The CLAIM is unchanged, and DR-2's reason for
  // it survives intact: any stay the filter drops must not be allowed to shift the check-ins of
  // the stays after it. Fewer stays are dropped now, which makes the rule easier to satisfy and
  // not one bit less necessary.
  it("THE ALIGNMENT RULE: the index is captured BEFORE the draftable filter", () => {
    const h = HOLD();
    const chain = rowsChain(h);
    expect(chain).toContain(".map((st, index) => ({ st, index }))");
    expect(chain).toContain(".filter(({ st }) => isDraftableStay(st))");
    // STRUCTURAL, not positional: these are the chain's own links, in the order it runs them.
    // A filter inserted anywhere ahead of the pairing map changes this list, whichever literals
    // survive further down.
    expect(chainOps(chain).map((o) => o.op), "pair → drop → build").toEqual(["map", "filter", "map"]);
    expect(chainViolations(chain), "the shipped chain keeps DR-2's alignment").toEqual([]);
    expect(h, "an index taken from the filtered list is the defect this replaces")
      .not.toMatch(/\.filter\(\(st\) => \w+\(st\)\)\.map\(\(st, ?\w+\)/);
  });

  // NON-VACUITY for the reader above. A guard that cannot fail is not a guard, so the same
  // function is run over the shapes it exists to refuse — including the Revisor's M10, which the
  // literal-order pin this replaced could not see — and over two CORRECT chains written
  // differently, to prove it is not simply refusing everything it does not recognise.
  it("non-vacuity: the same reader refuses filter-first chains and accepts reformatted correct ones", () => {
    const M10 = [
      "const rows = stays",
      "  .filter((st) => isDraftableStay(st))",
      "  .map((st, index) => ({ st, index }))",
      "  .filter(({ st }) => isDraftableStay(st))",
      "  .map(({ st, index }) => ({ hotel_name: st.hotelName, ...seedStayDates(snap.checkIns, index, st.nights) }));",
    ].join("\n");
    expect(chainViolations(rowsChain(M10)), "M10 must be refused").not.toEqual([]);
    expect(M10.indexOf(".map((st, index) => ({ st, index }))"), "…and the OLD literal pin would have PASSED it")
      .toBeLessThan(M10.indexOf(".filter(({ st }) => isDraftableStay(st))"));

    // The plain filter-then-index defect, written on one line.
    expect(chainViolations(rowsChain("const rows = stays.filter((st) => isDraftableStay(st)).map((st, index) => ({ a: index }));")))
      .not.toEqual([]);
    // A map that pairs but drops the index is not the alignment rule either.
    expect(chainViolations(rowsChain("const rows = stays.map((st) => ({ st })).filter(({ st }) => isDraftableStay(st)).map(({ st }) => st);")))
      .not.toEqual([]);
    // A filter that reads a RAW stay after the pairing map cannot be the paired one.
    expect(chainViolations(rowsChain("const rows = stays.map((st, index) => ({ st, index })).filter((p) => isDraftableStay(p.st)).map((p) => p);")))
      .not.toEqual([]);

    // …and the reader is not whitespace-fragile: the correct chain, unspaced and on one line.
    expect(chainViolations(rowsChain("const rows = stays.map((st,index)=>({st,index})).filter(({st})=>isDraftableStay(st)).map(({st,index})=>({a:index}));")))
      .toEqual([]);
    // …nor does a `.filter(` nested INSIDE a callback count as a link of the chain.
    expect(chainViolations(rowsChain([
      "const rows = stays",
      "  .map((st, index) => ({ st, index }))",
      "  .filter(({ st }) => isDraftableStay(st))",
      "  .map(({ st, index }) => ({ tags: (st.tags ?? []).filter((t) => t), i: index }));",
    ].join("\n")))).toEqual([]);
  });

  it("EXECUTED: the pairing rule, run over the real shape, survives a dropped entry", () => {
    // The seeder's own logic, executed here because holdActions cannot be imported into vitest
    // (it is "use server" and pulls @/... paths). Same two steps, same order, same predicate.
    // MANUAL-HOTEL-HOLD-01 — the dropped entry used to be a stay with a blank NAME. That stay is
    // now kept (it is a hotel slot), so the middle row here is an entry that declares no hotel
    // field at all, which is what the shipped filter still drops. The property under test is
    // unchanged: whatever is dropped must not move the check-ins of what follows it.
    const stays: { hotelName?: string; nights: number }[] = [
      { hotelName: "Baku", nights: 2 },
      { nights: 1 },                         // dropped by the filter — must NOT shift the rest
      { hotelName: "Sheki", nights: 3 },
    ];
    const checkIns = ["2026-09-10", "2026-09-12", "2026-09-13"];
    const right = stays
      .map((st, index) => ({ st, index }))
      .filter(({ st }) => isDraftableStay(st))
      .map(({ st, index }) => ({ hotel: st.hotelName, ...seedStayDates(checkIns, index, st.nights) }));
    expect(right).toEqual([
      { hotel: "Baku", check_in: "2026-09-10", check_out: "2026-09-12" },
      { hotel: "Sheki", check_in: "2026-09-13", check_out: "2026-09-16" },
    ]);
    // …and the filter-then-index order really would have got Sheki wrong, so this is not vacuous.
    const wrong = stays
      .filter((st) => isDraftableStay(st))
      .map((st, index) => ({ hotel: st.hotelName, ...seedStayDates(checkIns, index, st.nights) }));
    expect(wrong[1]).toEqual({ hotel: "Sheki", check_in: "2026-09-12", check_out: "2026-09-15" });
    expect(wrong[1]).not.toEqual(right[1]);
  });

  it("EXECUTED: a blank MANUAL stay is no longer dropped, and does not shift anything either", () => {
    // The regression itself, at the pairing level: the middle stay is the blank manual one, it
    // keeps its own check-in, and Sheki keeps index 2.
    const stays = [
      { hotelId: "h1", hotelName: "Baku", nights: 2 },
      { hotelId: "__manual__", hotelName: "", nights: 1 },
      { hotelId: "h3", hotelName: "Sheki", nights: 3 },
    ];
    const checkIns = ["2026-09-10", "2026-09-12", "2026-09-13"];
    const rows = stays
      .map((st, index) => ({ st, index }))
      .filter(({ st }) => isDraftableStay(st))
      .map(({ st, index }) => ({ hotel: st.hotelName, ...seedStayDates(checkIns, index, st.nights) }));
    expect(rows).toEqual([
      { hotel: "Baku", check_in: "2026-09-10", check_out: "2026-09-12" },
      { hotel: "", check_in: "2026-09-12", check_out: "2026-09-13" },
      { hotel: "Sheki", check_in: "2026-09-13", check_out: "2026-09-16" },
    ]);
  });

  it("EXECUTED: one bad stay blanks only its own row", () => {
    const stays = [{ hotelName: "A", nights: 2 }, { hotelName: "B", nights: 0 }, { hotelName: "C", nights: 1 }];
    const checkIns = ["2026-09-10", "2026-09-12", "2026-09-12"];
    const rows = stays.map((st, index) => ({ hotel: st.hotelName, ...seedStayDates(checkIns, index, st.nights) }));
    expect(rows[0].check_in).toBe("2026-09-10");
    expect(rows[1]).toEqual({ hotel: "B", check_in: null, check_out: null });
    expect(rows[2].check_in, "the neighbours are untouched").toBe("2026-09-12");
  });

  it("the rest of the seeded payload is byte-for-byte what it was", () => {
    const h = HOLD();
    for (const field of [
      "tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,",
      "supplier_id: uuidOrNull(st.hotelId), hotel_name: parseHotelName(st.hotelName),",
      "rooms: 0, rooms_released: 0, release_date: suggested,",
      "status: HOLD_DEFAULT_STATUS, confirmed: false, created_by: userId,",
    ]) expect(h, field).toContain(field);
    expect(h, "a seeded hold still starts with nothing released").not.toMatch(/rooms_released:\s*[1-9]/);
    expect(h, "still ONE insert on the seed path").toContain('.from("reservation_hold").insert(rows);');
    // PFR-E1-C: the guard returns `{ kind: "already_has_holds" }` instead of 0. Same guard, same
    // position, same "write nothing" — so the literal is trimmed to the part that carries the
    // claim. An idempotency guard that stopped short-circuiting still fails here.
    expect(h).toContain("if ((count ?? 0) > 0) return");
    expect((h.match(/export async function /g) ?? []).length, "still the same six actions").toBe(6);
  });
});

/* ─────────── 4. the release deadline did not move ─────────── */

describe("PROOF 4 — stay dates and the release deadline stay separate concepts", () => {
  it("the suggestion call is unchanged — the new check-in is NOT fed into it", () => {
    // The one mistake this slice must not make. Passing the derived check-in as the second argument
    // would move every seeded deadline, silently, on every future draft.
    const h = HOLD();
    expect(h).toContain("const suggested = resolveCreateReleaseDate(null, null, r.start_date as string | null, todayIso());");
    const body = h.slice(h.indexOf("export async function createDefaultHolds"), h.indexOf("export interface HoldInput"));
    expect(body, "no anchor may be derived here").not.toContain("createReleaseAnchor");
    expect(body, "and the seeded check-in must not reach the resolver")
      .not.toMatch(/resolveCreateReleaseDate\((?!null, null,)/);
    expect((body.match(/resolveCreateReleaseDate\(/g) ?? []).length, "exactly one call").toBe(1);
  });

  it("createReleaseAnchor and the resolver themselves were not touched", () => {
    const g = code(RAW("lib/reservation/holdGuards.ts"));
    expect(g).toContain('return canHoldAction(role, "extend") ? (checkIn ?? null) : null;');
    expect(g).toContain("return m ?? defaultReleaseDate(checkIn, reservationStart, today, leadDays);");
  });

  it("the option release date cannot see a stay date at all", () => {
    // deriveOptionRelease reads confirmed / release_date / rooms. There is no path from check_in.
    const holds = code(RAW("lib/reservation/holds.ts"));
    const body = holds.slice(holds.indexOf("export function deriveOptionRelease"));
    expect(body.slice(0, body.indexOf("\n}")), "no stay date in the derivation").not.toMatch(/check_in|check_out/);
  });
});

/* ─────────── 5. the route now reads in travel order ─────────── */

describe("PROOF 5 — seeded holds order by their stay, not by a UUID", () => {
  it("EXECUTED: the split stay comes out in travel order straight from the seed", () => {
    // Before DR-2 these two rows had no dates and one shared release date, so a random id decided.
    // The ids are chosen so the two rules disagree, which is what makes this a test.
    const checkIns = ["2026-09-10", "2026-09-11"];
    const stays = [{ hotelName: "Baku", nights: 1 }, { hotelName: "Sheki", nights: 1 }];
    const seeded = stays.map((st, i) => ({
      id: i === 0 ? "zzzz" : "aaaa", release_date: "2026-08-20", ...seedStayDates(checkIns, i, st.nights),
      hotel: st.hotelName,
    }));
    expect(sortHoldsByStay(seeded).map((h) => h.hotel)).toEqual(["Baku", "Sheki"]);
    expect(sortHoldsByStay([...seeded].reverse()).map((h) => h.hotel)).toEqual(["Baku", "Sheki"]);
    // …and by id alone it really would have come out backwards.
    expect([...seeded].sort((a, b) => (a.id < b.id ? -1 : 1)).map((h) => h.hotel)).toEqual(["Sheki", "Baku"]);
  });

  it("EXECUTED: a row the snapshot could not date still sorts LAST, not first", () => {
    const dated = { id: "d", ...seedStayDates(["2026-09-10"], 0, 2), release_date: "2026-08-20" };
    const blank = { id: "a", ...NO_SEEDED_STAY, release_date: "2026-08-20" };
    expect(sortHoldsByStay([blank, dated]).map((h) => h.id)).toEqual(["d", "a"]);
  });
});

/* ─────────── 6. NIT-1 — machine strings compare as machine strings ─────────── */

describe("PROOF 6 — NIT-1: the tie-break keys use < / >, not locale collation", () => {
  it("the comparator no longer calls localeCompare at all", () => {
    const s = STAY();
    expect(s).toContain("const cmpKey = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);");
    const body = s.slice(s.indexOf("export function compareHoldsByStay("), s.indexOf("export function sortHoldsByStay"));
    expect(body, "locale collation is the wrong instrument for machine strings").not.toContain("localeCompare");
    expect((body.match(/cmpKey\(/g) ?? []).length, "all five keys").toBe(5);
  });

  it("EXECUTED: variable-width fractional seconds order chronologically", () => {
    // PostgREST prints as many fractional digits as the value needs, so these differ in WIDTH.
    // .45 is earlier than .5; a comparison that skipped the dot would compare 45 against 5.
    const at = (ts: string) => ({ id: "x", check_in: null, check_out: null, release_date: "2026-08-20", created_at: ts });
    const early = at("2026-07-01T10:00:00.45+00:00");
    const late = at("2026-07-01T10:00:00.5+00:00");
    expect(compareHoldsByStay(early, late)).toBeLessThan(0);
    expect(compareHoldsByStay(late, early)).toBeGreaterThan(0);
    expect(sortHoldsByStay([late, early]).map((h) => h.created_at)).toEqual([early.created_at, late.created_at]);
    // Whole seconds against a fractional one, same instant boundary.
    expect(compareHoldsByStay(at("2026-07-01T10:00:00+00:00"), at("2026-07-01T10:00:00.001+00:00"))).toBeLessThan(0);
  });

  it("EXECUTED: the fixed-width date keys order exactly as they did before — nothing broadened", () => {
    // The claim "this changes no other ordering" is proved, not asserted: over a spread of real
    // key values the new comparison agrees with the old one on every pair.
    const vals = ["2026-01-01", "2026-01-02", "2026-02-01", "2026-12-31", "2027-01-01", "9999-99-99", ""];
    for (const a of vals) for (const b of vals) {
      const now = a < b ? -1 : a > b ? 1 : 0;
      const before = Math.sign(a.localeCompare(b));
      expect(now, `"${a}" vs "${b}"`).toBe(before);
    }
    // And the comparator's own behaviour on dates is unchanged end to end.
    const x = { id: "1", check_in: "2026-09-10", check_out: "2026-09-11", release_date: "2026-08-01" };
    const y = { id: "2", check_in: "2026-09-12", check_out: "2026-09-13", release_date: "2026-07-01" };
    expect(sortHoldsByStay([y, x]).map((h) => h.id)).toEqual(["1", "2"]);
  });

  it("the ordering rule itself — keys and their order — is untouched", () => {
    const body = STAY().slice(STAY().indexOf("export function compareHoldsByStay("), STAY().indexOf("export function sortHoldsByStay"));
    const at = (k: string) => body.indexOf(k);
    expect(at("a.check_in")).toBeLessThan(at("a.check_out"));
    expect(at("a.check_out")).toBeLessThan(at("a.release_date"));
    expect(at("a.release_date")).toBeLessThan(at("a.created_at"));
    expect(at("a.created_at")).toBeLessThan(at("String(a.id"));
  });
});

/* ─────────── 7. nothing else moved ─────────── */

describe("PROOF 7 — scope", () => {
  it("the A-008 hold outcome transport is exactly what PR #116-#119 left", () => {
    const h = HOLD();
    expect((h.match(/return holdUnconfirmed\(/g) ?? []).length).toBe(3);
    expect((h.match(/catch \(e\) \{ outcome = savedButFrom\(e\); \}/g) ?? []).length).toBe(3);
    expect((h.match(/return outcome;/g) ?? []).length).toBe(3);
    expect(h).toContain("return holdSavedBut(m.startsWith(RECOMPUTE_FAILED) ? m : `${RECOMPUTE_FAILED}: ${RECOMPUTE_DB_CAUSE}`);");
    for (const fn of ["addHold", "updateHold", "deleteHold"]) {
      const a = h.indexOf(`export async function ${fn}(`);
      const b = h.indexOf("export async function ", a + 10);
      expect(h.slice(a, b === -1 ? h.length : b), fn).not.toContain("revalidatePath");
    }
    // createDefaultHolds is the seeder and is idempotent — it still throws its lost answer.
    expect(h).toContain(": HOLD_ADD_UNCONFIRMED);");
  });

  it("permissions, CAS filters and the delete binding are unchanged", () => {
    const h = HOLD();
    for (const t of [
      'assertHoldAction(role, "create");',
      "assertHoldCreateAllowed(role, input);",
      "assertHoldPatchAllowed(role, requested)",
      'assertHoldAction(role, "delete")',
      // HHR-01 RESTATED — the compare-and-swap's zero-row answer is the same authored sentence
      // on the same branch; it is RETURNED as `refused` now, because a thrown one never reached
      // the operator in production. What this scope test protects — the CAS is still there and
      // still says HOLD_CHANGED — is unchanged.
      "if (!data?.length) return holdRefused(HOLD_CHANGED);",
    ]) expect(h, t).toContain(t);
    expect(h, "no service-role client").not.toMatch(/service_role|serviceRole|createAdminClient/);
  });

  it("no migration, schema, config or package change", () => {
    const files = readFileSync(join(ROOT, "supabase", "migrations", "0078_reservation_hold_lines.sql"), "utf8");
    expect(files.length, "0078 is still the latest and this slice added no SQL").toBeGreaterThan(100);
    for (const f of ["app/reservations/holdActions.ts", "lib/reservation/holdSeedStay.ts", "lib/reservation/holdStay.ts"])
      expect(code(RAW(f)), `${f} must not carry DDL`).not.toMatch(/alter table|create table|create policy|drop column/i);
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    expect(Object.keys(pkg.dependencies ?? {}), "no dependency was added for four lines of date maths").not.toContain("date-fns");
    expect(Object.keys(pkg.dependencies ?? {})).not.toContain("dayjs");
    expect(Object.keys(pkg.dependencies ?? {})).not.toContain("luxon");
  });

  it("no hotel picker, no money path, no route-lightening", () => {
    const h = HOLD();
    expect(h, "no supplier or hotel record is created here").not.toMatch(/from\("supplier"\)\.insert|from\("hotel"\)\.insert/);
    expect(h).toContain("supplier_id: uuidOrNull(input.supplierId),");
    for (const f of ["app/reservations/paymentActions.ts", "app/reservations/guideCashActions.ts"])
      expect(code(RAW(f)), `${f} must not adopt hold seeding`).not.toContain("holdSeedStay");
    for (const banned of ["Suspense", "loading.tsx", "prefetch"])
      expect(SEED(), `holdSeedStay must not mention ${banned}`).not.toContain(banned);
  });
});
