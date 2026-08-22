// PFR-AC2 — QUOTE → RESERVATION CONVERSION DRAFTS THE HOTEL COST LINES.
//
// OWNER DECISION (2026-08-11), after the PFR-AC1 discovery. The quotation already names the hotel,
// the nights and the frozen per-night rate, so copying them onto the cost sheet by hand is work the
// system can do. The rows are DRAFTS: `pending`, described as not confirmed, and fully editable.
//
// WHAT THE OWNER ACCEPTED, IN SO MANY WORDS. A `pending` cost line counts in the reservation P&L
// and in AP the moment it is written — every report filters only `status != 'cancelled'`. That is
// expected OPERATIONAL COST VISIBILITY. It is not supplier confirmation, not payment approval and
// not an invoice, and this file proves the last three by construction: nothing on the conversion
// path touches invoice, payment, guide-cash, document or supplier-assignment data.
//
// HOTEL ONLY, AND THE LIMIT IS THE SAFETY ARGUMENT. Every hotel line carries a real catalogue
// supplier id, an amount and a currency frozen at quotation time, and a service date the snapshot
// already holds. Service lines stay with the manual button: a per-person price would land in a
// total column, a museum combo double-counts its member lines, transport is not in the snapshot at
// all, and `results[]` is the SALE side — writing it as cost would invert the P&L.
//
// THE ONE THING THIS SLICE HAD TO FIX BEYOND THE SEEDING. "Draft from quotation" used to render
// only while the cost table was EMPTY. Auto-seeding the hotel rows would have hidden it forever
// and left the operator typing every meal and entrance by hand — more manual work than before the
// automation. So the gate is gone and the drafter became a category-aware TOP-UP.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  hotelCostAmount, hotelCostCurrency, hotelCostDescription, hotelCostDate,
  HOTEL_DRAFT_NOTE, withoutFilledCategories, draftDecisionKind, nightsOfStay,
  // REVISOR MINOR-1 — the row construction itself, now executable.
  buildCostCandidates, buildHotelCostCandidates, buildServiceCostCandidates,
  draftSupplierId, serviceCostAmount, serviceCostCategory, serviceCostDescription,
  skippedCandidateCount, type DraftCostOwner,
} from "../../lib/reservation/draftCostRows";
import { DRAFT_COST_LINES_KINDS } from "../../lib/reservation/draftCostLinesResult";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
/** Comments are prose about the code, never the code. Every "the file does / does not say X"
 *  assertion below reads THIS — the project has been bitten repeatedly by a pin that matched its
 *  own explanatory comment. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const Q = () => code(RAW("app/quote/actions.ts"));
const A = () => code(RAW("app/reservations/costActions.ts"));
const UI = () => code(RAW("app/reservations/[id]/ReservationDetailClient.tsx"));
const LIST = () => code(RAW("app/quotations/QuotationsClient.tsx"));

/** One function's body by brace matching, validated at every call site. */
const body = (src: string, signature: string): string => {
  const at = src.indexOf(signature);
  expect(at, `signature present: ${signature}`).toBeGreaterThan(-1);
  const open = src.indexOf("{", at);
  let depth = 0;
  for (let k = open; k < src.length; k++) {
    if (src[k] === "{") depth++;
    else if (src[k] === "}") { depth--; if (depth === 0) return src.slice(open, k + 1); }
  }
  throw new Error(`unbalanced braces after ${signature}`);
};
const convert = () => body(Q(), "export async function convertToReservation(");
const drafter = () => body(A(), "export async function createDefaultCostLines(");

describe("§0 the scans are not vacuous", () => {
  it("every file loads and each extracted region really is its function", () => {
    expect(RAW("app/quote/actions.ts")).toMatch(/^\s*["']use server["']/);
    expect(RAW("app/reservations/costActions.ts")).toMatch(/^\s*["']use server["']/);
    expect(RAW("app/reservations/[id]/ReservationDetailClient.tsx")).toMatch(/^\s*["']use client["']/);
    expect(convert().length).toBeGreaterThan(2000);
    expect(convert()).toContain('from("reservation").insert');
    expect(drafter().length).toBeGreaterThan(1200);
    expect(drafter()).toContain('.from("reservation_cost").insert(rows)');
    expect(code(convert()), "comment stripping really ran").not.toContain("PFR-AC2");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE MONEY RULES, EXECUTED — not matched as strings
   ────────────────────────────────────────────────────────────────────────── */
describe("§1 the hotel line is built from the frozen quotation, and the arithmetic is run", () => {
  const NIGHTS = [
    { stayIndex: 0, cur: "AZN", single: 100, suppl: 40 },
    { stayIndex: 0, cur: "AZN", single: 100, suppl: 40 },
    { stayIndex: 1, cur: "USD", single: 80, suppl: 30 },
  ];

  it("the amount is one DBL room for the whole stay, rounded to cents", () => {
    // 2 nights × (100 + 40) = 280 — the same sum the drafter has always written, now executed.
    expect(hotelCostAmount(NIGHTS, 0)).toBe(280);
    expect(hotelCostAmount(NIGHTS, 1)).toBe(110);
    // Rounding is real, not decorative: numeric(14,2) would refuse a third decimal.
    expect(hotelCostAmount([{ stayIndex: 0, cur: "USD", single: 33.333, suppl: 0 }], 0)).toBe(33.33);
  });

  it("it never invents a room count and never goes negative", () => {
    expect(hotelCostAmount([], 0), "no nights → nothing, not a guess").toBe(0);
    expect(hotelCostAmount([{ stayIndex: 0, cur: "USD", single: -50, suppl: 0 }], 0),
      "amount >= 0 is a DB CHECK (0035) — a negative would be a hard refusal").toBe(0);
    expect(nightsOfStay(NIGHTS, 0)).toHaveLength(2);
    expect(nightsOfStay(NIGHTS, 9), "an index with no nights is empty, never the whole list").toHaveLength(0);
  });

  it("the currency is the stay's own, frozen, and never undefined", () => {
    expect(hotelCostCurrency(NIGHTS, 0)).toBe("AZN");
    expect(hotelCostCurrency(NIGHTS, 1)).toBe("USD");
    expect(hotelCostCurrency([], 0), "no nights → the documented default, never empty").toBe("USD");
    expect(hotelCostCurrency([{ stayIndex: 0, cur: "  ", single: 1, suppl: 0 }], 0)).toBe("USD");
  });

  it("the description says what the row IS — a draft, not an agreement", () => {
    const d = hotelCostDescription("Fairmont Baku", 2);
    expect(d).toContain("Fairmont Baku");
    expect(d).toContain("2 nts");
    expect(d, "the one-room amount is only honest while it says so").toContain("set rooms");
    expect(d, "and the row must not read as confirmed").toContain("DRAFT, not confirmed");
    expect(hotelCostDescription("", 0), "a nameless hotel still gets a usable line").toContain("Hotel");
    expect(hotelCostDescription("X", -3), "a nonsense night count cannot render as negative").toContain("0 nts");
  });

  it("the note names the four things a human must check before money moves", () => {
    for (const w of ["supplier", "amount", "currency", "dates"]) expect(HOTEL_DRAFT_NOTE).toContain(w);
    expect(HOTEL_DRAFT_NOTE).toContain("Nothing here is agreed with the hotel");
  });

  it("the service date comes from checkIns, aligned by index, or not at all", () => {
    const checkIns = ["2026-09-10", "2026-09-12"];
    expect(hotelCostDate(checkIns, 0)).toBe("2026-09-10");
    expect(hotelCostDate(checkIns, 1)).toBe("2026-09-12");
    // A wrong service date is worse than none, so everything doubtful is null.
    expect(hotelCostDate(checkIns, 2), "out of range").toBe(null);
    expect(hotelCostDate(checkIns, -1)).toBe(null);
    expect(hotelCostDate(["", "2026-09-12"], 0), "the quote had no check-in for this stay").toBe(null);
    expect(hotelCostDate(["10/09/2026"], 0), "not ISO").toBe(null);
    expect(hotelCostDate(["2026-02-30"], 0), "not a real calendar day").toBe(null);
    expect(hotelCostDate(undefined, 0), "legacy snapshot with no checkIns at all").toBe(null);
    expect(hotelCostDate("2026-09-10", 0), "not even an array").toBe(null);
  });

  it("BOTH date defences are present, and the second cannot be dropped for the first", () => {
    // FOUND BY A SURVIVING MUTANT, and recorded rather than papered over. Deleting the ISO_DATE
    // regex changes NO observable behaviour: the round-trip below compares `raw` against
    // `toISOString().slice(0, 10)`, which can only ever produce YYYY-MM-DD, so equality already
    // implies the regex matched. The two checks are provably equivalent in outcome — an equivalent
    // mutant, not a gap in the executed tests above, which is why no input can kill it.
    //
    // They both stay. The regex is the readable statement of intent and keeps arbitrary snapshot
    // text away from the Date constructor; the round-trip is what actually rejects 2026-02-30.
    // Since behaviour cannot distinguish them, the guard has to be a source pin: drop either and
    // this fails, so a later edit cannot quietly leave a service date on a money row unchecked.
    const rows = code(RAW("lib/reservation/draftCostRows.ts"));
    expect(rows, "the shape check").toContain("if (!ISO_DATE.test(raw)) return null;");
    expect(rows, "the real-calendar-day check")
      .toContain('return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== raw ? null : raw;');
    expect(rows, "and the pattern itself is anchored").toContain("const ISO_DATE = /^\\d{4}-\\d{2}-\\d{2}$/;");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   1b · THE ROWS THEMSELVES — REVISOR MINOR-1
   ────────────────────────────────────────────────────────────────────────────
   Four realistic edits to the drafter used to survive every test in this file: skipping the hotel
   loop when the scope is "hotel", wrapping the hotel loop inside the `scope === "all"` branch,
   reading the stays from the wrong snapshot key, and running the loop without pushing a row. All
   four ship a converted booking with NO cost lines and no error, and all four were guarded only by
   source pins. The construction moved into `buildCostCandidates`, so each of them now changes an
   answer this section CALLS FOR.
   ────────────────────────────────────────────────────────────────────────── */
describe("§1b the candidate rows are built by a function tests can call", () => {
  const OWNER: DraftCostOwner = { tenantId: "T-1", officeId: "O-1", reservationId: "R-1", userId: "U-1" };
  const HOTEL_ID = "3f2504e0-4f89-11d3-9a0c-0305e82c3301";
  /** A real-shaped frozen quotation: two stays, three nights, two service lines. */
  const SNAP = {
    stays: [
      { hotelId: HOTEL_ID, hotelName: "Fairmont Baku", nights: 2 },
      { hotelId: "or similar", hotelName: "Qafqaz Tufandag", nights: 1 },
    ],
    nights: [
      { stayIndex: 0, cur: "AZN", single: 100, suppl: 40 },
      { stayIndex: 0, cur: "AZN", single: 100, suppl: 40 },
      { stayIndex: 1, cur: "USD", single: 80, suppl: 30 },
    ],
    lines: [
      { name: "Lunch at Sehrli Tendir", cat: "meal", scope: "pp", units: 12, price: 15, cur: "AZN" },
      { name: "Gobustan entrance", cat: "museum", scope: "grp", units: 1, price: 40, cur: "" },
    ],
    checkIns: ["2026-09-10", "2026-09-12"],
  };

  it("HOTEL SCOPE STILL PRODUCES HOTEL ROWS — one per quoted stay", () => {
    const rows = buildCostCandidates(SNAP, OWNER, "hotel");
    expect(rows, "a converted booking must get a row for every stay").toHaveLength(2);
    expect(rows.every((r) => r.category === "hotel")).toBe(true);
    expect(rows.map((r) => r.amount), "2×(100+40) and 1×(80+30)").toEqual([280, 110]);
    expect(rows.map((r) => r.currency)).toEqual(["AZN", "USD"]);
    expect(rows.map((r) => r.cost_date)).toEqual(["2026-09-10", "2026-09-12"]);
  });

  it("hotel scope adds NO service rows — that is the whole owner decision", () => {
    const rows = buildCostCandidates(SNAP, OWNER, "hotel");
    for (const cat of ["restaurant", "entrance", "transport", "guide", "other"])
      expect(rows.map((r) => r.category), `no ${cat} row on conversion`).not.toContain(cat);
  });

  it("the FULL scope is hotel rows PLUS the service rows, in that order", () => {
    const all = buildCostCandidates(SNAP, OWNER, "all");
    expect(all).toHaveLength(4);
    expect(all.map((r) => r.category)).toEqual(["hotel", "hotel", "restaurant", "entrance"]);
    // …and the hotel half is byte-identical to what the hotel scope produced: one builder, one
    // answer, so the manual button and conversion can never drift apart.
    expect(all.slice(0, 2)).toEqual(buildCostCandidates(SNAP, OWNER, "hotel"));
  });

  it("a missing, renamed or junk snapshot yields NOTHING — honestly, not a fabricated row", () => {
    for (const junk of [null, undefined, {}, { stays: null }, { stays: "two" }, { stay: SNAP.stays }]) {
      expect(buildCostCandidates(junk as never, OWNER, "hotel"), JSON.stringify(junk)).toHaveLength(0);
    }
    // A stay with no nights still gets its row — the hotel is real, the amount is simply 0 and the
    // operator fills it. Dropping it would hide a hotel the booking has to pay for.
    const noNights = buildHotelCostCandidates({ stays: [{ hotelName: "X", nights: 1 }] }, OWNER);
    expect(noNights).toHaveLength(1);
    expect(noNights[0]?.amount).toBe(0);
    expect(noNights[0]?.currency).toBe("USD");
    expect(noNights[0]?.cost_date, "no checkIns → no invented service date").toBeNull();
  });

  it("every drafted hotel row carries the reservation's ids, the draft marks and pending status", () => {
    const [first] = buildCostCandidates(SNAP, OWNER, "hotel");
    expect(first).toMatchObject({
      tenant_id: "T-1", office_id: "O-1", reservation_id: "R-1", created_by: "U-1",
      category: "hotel", status: "pending", supplier_id: HOTEL_ID,
      amount: 280, expected_amount: 280, note: HOTEL_DRAFT_NOTE,
    });
    expect(first?.description).toContain("DRAFT, not confirmed");
    expect(first?.amount, "a fresh draft has zero variance by construction").toBe(first?.expected_amount);
  });

  it("only a real catalogue uuid becomes a payable identity", () => {
    const rows = buildCostCandidates(SNAP, OWNER, "hotel");
    expect(rows[0]?.supplier_id, "a catalogue hotel keeps its id").toBe(HOTEL_ID);
    expect(rows[1]?.supplier_id, '"or similar" is not a supplier').toBeNull();
    for (const junk of [undefined, null, "", "Fairmont", 42, {}])
      expect(draftSupplierId(junk), String(junk)).toBeNull();
    expect(draftSupplierId(HOTEL_ID.toUpperCase())).toBe(HOTEL_ID.toUpperCase());
  });

  it("a service row is priced units × price, never given a supplier, and says when it is per pax", () => {
    const [meal, entrance] = buildServiceCostCandidates(SNAP, OWNER);
    expect(meal).toMatchObject({ category: "restaurant", amount: 180, expected_amount: 180, currency: "AZN", supplier_id: null });
    expect(meal?.description, "a per-pax price in a total column must say so").toContain("(per pax — set total)");
    expect(entrance).toMatchObject({ category: "entrance", amount: 40, currency: "USD", supplier_id: null });
    expect(entrance?.description, "a group line is named plainly").toBe("Gobustan entrance");
    expect(serviceCostAmount(1, 33.333), "rounded to cents — numeric(14,2) refuses a third").toBe(33.33);
    expect(serviceCostAmount(undefined, 10), "a missing quantity is 0, never a guess").toBe(0);
    expect(serviceCostCategory("no-such-kind"), "an unknown kind is filed, never dropped").toBe("other");
    expect(serviceCostDescription("Ferry", "grp")).toBe("Ferry");
  });

  it("COST-DRAFT-01 RESTATED — a service row STATES cost_date, status and note, and stores the same values", () => {
    // THIS PIN WAS THE DEFECT, WRITTEN DOWN AND CALLED INTENTIONAL. It read "a service row
    // carries no cost_date, status or note — the column defaults still own those", and it was
    // true of the row and wrong about the request: the service rows and the hotel rows are sent
    // to the database in ONE PostgREST bulk insert, and PostgREST refuses an array whose objects
    // do not share one key set — 400 PGRST102, "All object keys must match", before any SQL runs.
    // So `Draft from quotation` could not draft anything on a quotation that had both a stay and
    // a service line. The three columns are now stated, each set to exactly what its default
    // would have produced, so what is STORED is unchanged and what is SENT is uniform.
    for (const r of buildServiceCostCandidates(SNAP, OWNER)) {
      expect(Object.keys(r).sort()).toEqual([
        "amount", "category", "cost_date", "created_by", "currency", "description",
        "expected_amount", "note", "office_id", "reservation_id", "status", "supplier_id", "tenant_id",
      ]);
      // …and the values are the defaults, so no quotation in the system stores anything new.
      expect(r.cost_date, "the column has no default").toBeNull();
      expect(r.status, "the column default is 'pending'").toBe("pending");
      expect(r.note, "only the hotel half authors a warning").toBeNull();
    }
  });

  it("the skipped count is the difference, and never negative", () => {
    expect(skippedCandidateCount(7, 3)).toBe(4);
    expect(skippedCandidateCount(3, 3)).toBe(0);
    for (const [c, r] of [[3, 9], [0, 0], [NaN, 2], [2, NaN]] as const)
      expect(skippedCandidateCount(c, r), `${c}/${r}`).toBeGreaterThanOrEqual(0);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE TOP-UP RULE — executed, because it is what stops a duplicate cost row
   ────────────────────────────────────────────────────────────────────────── */
describe("§2 a candidate whose category is already on the reservation is dropped", () => {
  const CANDIDATES = [
    { category: "hotel", n: 1 }, { category: "hotel", n: 2 },
    { category: "restaurant", n: 3 }, { category: "entrance", n: 4 },
  ];

  it("a fresh reservation keeps every candidate", () => {
    expect(withoutFilledCategories(CANDIDATES, [])).toHaveLength(4);
  });

  it("after the conversion drafted the hotels, the button adds only the rest", () => {
    const left = withoutFilledCategories(CANDIDATES, ["hotel"]);
    expect(left.map((r) => r.category)).toEqual(["restaurant", "entrance"]);
    expect(left, "a hotel line can never be written twice").not.toContainEqual({ category: "hotel", n: 1 });
  });

  it("a fully drafted sheet leaves nothing, and that is not the same as an empty snapshot", () => {
    expect(withoutFilledCategories(CANDIDATES, ["hotel", "restaurant", "entrance"])).toHaveLength(0);
    expect(draftDecisionKind(4, 0)).toBe("already_has_cost_lines");
    expect(draftDecisionKind(0, 0), "the snapshot built nothing — a different fact").toBe("no_cost_lines_to_draft");
    expect(draftDecisionKind(4, 2)).toBe("seeded");
  });

  it("A-008 COST-01 RESTATED — the DRAFT rule still reaches exactly three of the four kinds", () => {
    // This compared the pure rule's reachable set against the whole union, which held while the
    // union was three. It is four now: `refused` joined it when the drafter's marked throws became
    // returned decisions. `draftDecisionKind` cannot produce that one and must not — it answers
    // "what did the snapshot and the top-up rule decide", never "did the server refuse" — so the
    // claim is stated as the difference, which is sharper than the equality it replaces.
    const reached = new Set([draftDecisionKind(0, 0), draftDecisionKind(4, 0), draftDecisionKind(4, 2)]);
    expect([...reached].sort()).toEqual(["already_has_cost_lines", "no_cost_lines_to_draft", "seeded"]);
    expect([...DRAFT_COST_LINES_KINDS].filter((k) => !reached.has(k as never)),
      "the one kind only the SERVER can reach").toEqual(["refused"]);
    for (const k of reached) expect(DRAFT_COST_LINES_KINDS, `${k} is a shared kind`).toContain(k);
  });

  it("it is defensive about junk, because it stands between an operator and a duplicate", () => {
    expect(withoutFilledCategories([], ["hotel"])).toHaveLength(0);
    expect(withoutFilledCategories(CANDIDATES, ["", "  "]), "an empty category matches nothing real").toHaveLength(4);
    expect(draftDecisionKind(NaN, NaN)).toBe("no_cost_lines_to_draft");
    expect(draftDecisionKind(-1, -1)).toBe("no_cost_lines_to_draft");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE SEEDING CALL — once, last, hotel-only, fail-safe
   ────────────────────────────────────────────────────────────────────────── */
describe("§3 conversion seeds the hotel cost lines exactly once, and only on success", () => {
  it("the call is the SHARED drafter with an explicit hotel scope", () => {
    const b = convert();
    expect(b).toContain('await createDefaultCostLines(res.id as string, "hotel")');
    expect(Q()).toContain('import { createDefaultCostLines } from "../reservations/costActions";');
    expect([...b.matchAll(/createDefaultCostLines\(/g)], "exactly one seeding call").toHaveLength(1);
    expect(b, "conversion never writes a cost row itself").not.toContain('from("reservation_cost")');
    expect(b, "no second copy of the amount rule").not.toContain("hotelCostAmount");
  });

  it("it runs AFTER the reservation and the Won status have committed", () => {
    const b = convert();
    const seed = b.indexOf('await createDefaultCostLines(res.id as string, "hotel")');
    expect(b.indexOf('from("reservation").insert'), "after the reservation insert").toBeLessThan(seed);
    expect(b.indexOf('.eq("id", q.id).neq("status", "won");'), "after the Won update").toBeLessThan(seed);
    expect(seed, "and before the success return").toBeLessThan(b.indexOf('return { kind: "converted", reservationId'));
  });

  it("it is FAIL-SAFE — a seeding failure can never fail a committed conversion", () => {
    // REVISOR MINOR-2 RESTATED. The wrapper is unchanged in what it PREVENTS: nothing thrown by the
    // drafter can turn a committed conversion into a reported failure. What changed is that the
    // outcome is no longer discarded — the answer is read so the screen can stop promising rows
    // that a refused or failed step never wrote.
    const b = convert();
    expect(b).toContain('costLinesDrafted = (await createDefaultCostLines(res.id as string, "hotel")).kind === "seeded";');
    // The catch body is EMPTY once comments are stripped — it swallows and does nothing, exactly
    // as the hold seeder's does. Anything else there would be a failure path on a committed row.
    expect(b, "the failure is still swallowed whole")
      .toMatch(/createDefaultCostLines\(res\.id as string, "hotel"\)\)\.kind === "seeded";\s*\} catch \{\s*\}/);
    expect(b, "the flag starts false, so an unreached or thrown step can never read as drafted")
      .toContain("let costLinesDrafted = false;");
    // The one shape that would reintroduce the defect: reporting drafted BEFORE the drafter answers.
    expect(b.indexOf("let costLinesDrafted = false;"), "declared before the attempt")
      .toBeLessThan(b.indexOf('createDefaultCostLines(res.id as string, "hotel")'));
    expect(b, "and only `seeded` may set it — the other two answers wrote nothing")
      .not.toMatch(/costLinesDrafted\s*=\s*true/);
  });

  it("PR #137's hold seeding still runs, once, and still comes first", () => {
    const b = convert();
    expect(b).toContain("try { await createDefaultHolds(res.id as string); } catch {");
    expect([...b.matchAll(/createDefaultHolds\(/g)], "still exactly one hold seeding call").toHaveLength(1);
    expect(b.indexOf("await createDefaultHolds(res.id as string)"))
      .toBeLessThan(b.indexOf('await createDefaultCostLines(res.id as string, "hotel")'));
  });

  it("NO refusal or failure path reaches either seeder", () => {
    const b = convert();
    const seed = b.indexOf('await createDefaultCostLines(res.id as string, "hotel")');
    // Every early answer the action can give is returned before the seeding line. Positions, not
    // prose: this is the property that keeps a stop-sale or a duplicate from writing money rows.
    for (const early of [
      'return { kind: "quotation_unreadable" }',
      'return { kind: "not_convertible"',
      'return { kind: "stop_sale" }',
      'return { kind: "already_converted"',
      // PR #139 shape: the insert failure answers not_created OR creation_unconfirmed from the one
      // expression, because only the presence of a database CODE proves the row was not written.
      'return databaseAnswered(er.code) ? { kind: "not_created" } : { kind: "creation_unconfirmed" };',
      'return { kind: "converted_not_marked_won"',
    ]) {
      const at = b.indexOf(early);
      expect(at, `the ${early} answer must exist`).toBeGreaterThan(-1);
      expect(at, `${early} must return BEFORE any seeding`).toBeLessThan(seed);
    }
  });

  it("the Won-failure block seeds nothing at all", () => {
    const b = convert();
    const at = b.indexOf("if (eu) {");
    const block = b.slice(at, b.indexOf("}", b.indexOf('return { kind: "converted_not_marked_won", code };')));
    expect(block).not.toContain("createDefaultHolds");
    expect(block).not.toContain("createDefaultCostLines");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · WHAT THE DRAFTER WRITES, AND WHAT IT REFUSES TO WRITE
   ────────────────────────────────────────────────────────────────────────── */
describe("§4 the drafted hotel row", () => {
  it("carries the scope, and the default still drafts everything for the manual button", () => {
    expect(A()).toContain('export async function createDefaultCostLines(reservationId: string, scope: DraftCostScope = "all"): Promise<DraftCostLinesResult> {');
    // REVISOR MINOR-1 RESTATED — the scope branch moved into the pure builder, where the claim it
    // used to stand for ("service lines only for the full scope") is EXECUTED in §1b instead of
    // matched here. The action's job is to pass the scope through, unaltered, and that is pinned.
    expect(drafter(), "the action decides nothing about scope — it hands it to the builder")
      .toContain("scope,\n  );");
    expect(drafter(), "and it no longer contains a scope branch of its own").not.toContain('if (scope === "all")');
  });

  it("is pending, expected equals amount, and the supplier id is validated", () => {
    // REVISOR MINOR-1 RESTATED — the row shape moved to the pure builder with it, so these are
    // pinned where they now live AND executed in §1b. The claims are word-for-word the same.
    const s = code(RAW("lib/reservation/draftCostRows.ts"));
    expect(s, "status is explicit, not left to the column default").toContain('status: "pending"');
    expect(s, "a fresh draft has zero variance by construction").toContain("amount, expected_amount: amount");
    expect(s, "only a real catalogue uuid may become a payable identity")
      .toContain("supplier_id: draftSupplierId(st?.hotelId)");
    expect(s).toContain("return /^[0-9a-f-]{36}$/i.test(s) ? s : null;");
    expect(s).toContain('category: "hotel"');
    expect(s).toContain("note: HOTEL_DRAFT_NOTE");
    expect(s).toContain("cost_date: hotelCostDate(snapshot?.checkIns, i)");
    expect(s).toContain("currency: hotelCostCurrency(nights, i)");
  });

  it("never reads the SALE side — that would invert the P&L", () => {
    // Checked on BOTH halves now: the action, and the pure module the row construction moved to.
    for (const [where, src] of [["the action", drafter()], ["the builder", code(RAW("lib/reservation/draftCostRows.ts"))]] as const) {
      for (const forbidden of ["results", "sellLocal", "quotedRevenue", "saleRanges"])
        expect(src, `${where} must not read ${forbidden}`).not.toContain(forbidden);
    }
  });

  it("still fails closed on the probe, and still inserts exactly once", () => {
    const s = drafter();
    // A-008 COST-01 RESTATED — the probe's failure is RETURNED now rather than thrown through a
    // marked-Error factory. Failing closed is unchanged and is the whole of what this pin owns:
    // the error is judged before anything is read from the probe, so a transient failure can never
    // be mistaken for "no cost lines yet" and re-seed the sheet.
    const FAILS_CLOSED = 'if (ec) return { kind: "refused", message: classifyPreCheckError(ec).message };';
    expect(s).toContain('const { data: have, error: ec } = await supabase.from("reservation_cost").select("category")');
    expect(s).toContain(FAILS_CLOSED);
    expect(s, "the factory is gone").not.toContain("preCheckFailure(ec)");
    expect(s.indexOf(FAILS_CLOSED)).toBeLessThan(s.indexOf("const filled ="));
    expect([...s.matchAll(/\.insert\(/g)], "one insert, never two").toHaveLength(1);
  });

  it("writes to no other table — no invoice, payment, guide cash, document or assignment", () => {
    const s = drafter();
    for (const t of ["invoice", "payment", "guide_cash", "reservation_supplier_assignment",
      "reservation_service_line", "reservation_hold", "optional_tour"]) {
      expect(s, `the cost drafter must not touch ${t}`).not.toContain(`from("${t}")`);
    }
    const b = convert();
    for (const t of ["invoice", "guide_cash", "reservation_cost", "optional_tour"]) {
      expect(b, `conversion must not write ${t} directly`).not.toContain(`from("${t}").insert`);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · THE BUTTON THAT WOULD OTHERWISE HAVE DISAPPEARED
   ────────────────────────────────────────────────────────────────────────── */
describe("§5 Draft from quotation survives the auto-seed", () => {
  it("its empty-table gate is gone — otherwise conversion would hide it forever", () => {
    const u = UI();
    expect(u, "the button no longer waits for an empty cost table")
      .toContain('{!props.directServices && <button onClick={generate}');
    expect(u, "the old gate must not survive anywhere on this control")
      .not.toContain("{lines.length === 0 && !props.directServices && <button onClick={generate}");
    expect(u, "direct reservations still have no quotation to draft from")
      .toContain("!props.directServices");
  });

  it("it still calls the shared drafter with the default scope, through the money wrapper", () => {
    // A-008 COST-01 RESTATED — the call is a statement of its own now, because a returned refusal
    // has to be guarded and re-thrown before a message is built. The two facts this pin owns are
    // unchanged: the SHARED drafter, and the DEFAULT scope (`r.id` alone — conversion passes
    // "hotel", the button must not).
    const u = UI();
    expect(u).toContain("const res = await createDefaultCostLines(r.id);");
    expect(u).toContain("setMsg(draftCostLinesMessage(res, COST_TABLE_VERIFY));");
    expect(u, "the button never narrows the scope").not.toContain('createDefaultCostLines(r.id, "hotel")');
    expect(u).toContain("wrapMoney(");
  });

  it("the screen does not re-implement the top-up decision", () => {
    const u = UI();
    for (const leak of ["withoutFilledCategories", "draftDecisionKind", "hotelCostAmount"])
      expect(u, `the client must not copy ${leak} — the server decides`).not.toContain(leak);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · WHAT THE OPERATOR IS TOLD
   ────────────────────────────────────────────────────────────────────────── */
describe("§6 the conversion sentence promises nothing it cannot keep", () => {
  // REVISOR MINOR-2 — REWRITTEN, AND THE REASON IS WORTH KEEPING. The first version of this slice
  // argued that one sentence could always be safe if it only ever said "go and look". It could
  // not. Money RLS (0055/0074) lets a Supervisor create the HOLDS on a tour that has already
  // started and refuses the COST LINES on the same conversion; the fail-safe wrapper swallows that
  // refusal by design; the operator was then sent to check draft cost lines that do not exist. An
  // instruction to look for something absent is a claim that it is there.
  //
  // So there are two sentences and the server chooses. The claim is now earned in one branch and
  // withheld in the other, which is a stronger property than the vagueness it replaces.
  const msgs = () => {
    const all = [...LIST().matchAll(/"(Converted → reservation created \(Won\)\.[^"]*)"/g)].map((m) => m[1]);
    expect(all.length, "both convert success sentences must be here").toBe(2);
    return all;
  };

  it("only the earned sentence names the cost lines; the other names the recovery", () => {
    const [withCost, withoutCost] = msgs();
    expect(withCost, "printed only when the drafter answered `seeded`").toContain("cost lines were drafted");
    expect(withoutCost, "and this one must say the opposite, plainly").toContain("were not drafted");
    expect(withoutCost, "it names the control that fixes it").toContain("Draft from quotation");
    expect(withoutCost, "…and the roles who can, when the refusal was a permission one")
      .toContain("ask Finance, Master or Admin");
    expect(withoutCost.toLowerCase(), "it must never suggest the rows are there")
      .not.toMatch(/check (them|its (draft )?cost lines)/);
  });

  it("both still point at the holds as an instruction — that seeder did not gain an answer", () => {
    for (const m of msgs()) {
      expect(m).toContain("hotel holds");
      expect(m, "never a count of anything").not.toMatch(/\d+\s*(cost lines?|holds?)|cost line\(s\)/i);
      expect(m.toLowerCase(), "and no claim about the holds")
        .not.toMatch(/holds (were|are) (drafted|created|prepared|seeded)/);
    }
  });

  it("no raw technical text is authored on either screen", () => {
    for (const src of [LIST(), UI(), Q(), A()]) {
      const low = src.toLowerCase();
      for (const bad of ["digest", "application error", "pgrst", "42501", "row-level security", "permission denied for"])
        expect(low, `must not author "${bad}"`).not.toContain(bad);
    }
  });

  it("the draft state is visible on the row itself, without new UI", () => {
    // The cost table has no note column, so the description is the carrier — and it says so.
    expect(hotelCostDescription("Any Hotel", 1)).toContain("DRAFT, not confirmed");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   7 · THE SLICES THIS ONE STANDS ON
   ────────────────────────────────────────────────────────────────────────── */
describe("§7 PR #137–#140 are still standing", () => {
  it("PR #137 — holds still auto-seed through the shared seeder, at 0 rooms", () => {
    const h = code(RAW("app/reservations/holdActions.ts"));
    const seeder = body(h, "export async function createDefaultHolds(");
    expect(seeder).toContain("rooms: 0");
    expect(seeder).toContain("already_has_holds");
    expect(Q()).toContain('import { createDefaultHolds } from "../reservations/holdActions";');
  });

  it("PR #138/#139 — conversion still answers instead of throwing, over the same union", () => {
    const c = code(RAW("lib/quote/convertOutcome.ts"));
    expect(c).toContain("export function databaseAnswered(code: unknown): boolean {");
    expect(c).toContain("already_converted");
    expect(c).toContain("converted_not_marked_won");
    expect(convert(), "no decided path went back to throwing").not.toContain("throw new Error(er.message)");
  });

  it("PR #140 — a hold row still answers its refusals as data", () => {
    const o = code(RAW("lib/reservation/holdOutcome.ts"));
    expect(o).toContain('| { readonly kind: "refused"; readonly message: string };');
    expect(code(RAW("app/reservations/holdActions.ts")), "updateHold still returns them")
      .toContain("return holdRefused(HOLD_CHANGED);");
  });

  it("no migration, and no schema or config change rode along", () => {
    for (const f of ["app/quote/actions.ts", "app/reservations/costActions.ts", "lib/reservation/draftCostRows.ts"])
      expect(code(RAW(f)), `${f} must carry no DDL`).not.toMatch(/alter table|create table|create policy|drop column/i);
  });
});
