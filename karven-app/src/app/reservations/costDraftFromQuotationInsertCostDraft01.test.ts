// COST-DRAFT-01 — WHY `Draft from quotation` COULD NOT DRAFT ANYTHING.
//
// THE FIELD REPORT. Two independent quotation-based TEST reservations, both well-formed — intact
// quotation, correct tenant and office, three array stays, hotel ids present in `public.supplier`,
// zero cost lines — answered the button in RED:
//     "KARVEN could not save this. Nothing was written."
// The database confirmed no rows and no residue.
//
// THE SENTENCE WAS TRUE. PR #172 had just made the drafter's refusals arrive honestly, and this
// one was honest: nothing HAD been written. The refusal was correct and the feature was broken.
//
// THE ROOT CAUSE, MEASURED, NOT GUESSED. The action sends every candidate row to ONE
// `.insert(rows)` call. A PostgREST bulk insert requires every object in the array to carry THE
// SAME KEYS. The hotel half set `cost_date`, `status` and `note`; the service half left all three
// to the column defaults. A quotation with a stay AND a service line therefore produced a mixed
// array, and PostgREST refused the whole request before any SQL ran:
//
//     POST /rest/v1/reservation_cost   [hotel-shaped, service-shaped]
//     400  {"code":"PGRST102","message":"All object keys must match"}
//     POST /rest/v1/reservation_cost   [service-shaped, service-shaped]   → reached the database
//     POST /rest/v1/reservation_cost   [hotel-shaped,  hotel-shaped ]     → reached the database
//
// (Measured against a staging PostgREST with all-zero uuids, so no row could be written either
// way. The homogeneous controls got as far as the row-level security check; only the mixed one
// was rejected by the parser.)
//
// `PGRST102` is not one of KARVEN's own SQLSTATEs, so `classifyWriteError` correctly called it a
// decision and `authoredOrNeutral` correctly refused to echo it — which is exactly the neutral
// sentence the operator saw.
//
// WHY IT SURVIVED SO LONG. The two paths that DO work are the two that send a uniform array:
// quote conversion (scope "hotel", hotels only) and a top-up press after conversion (the hotel
// category is filled, so only services remain). The broken case is the one an operator meets
// first — a fresh quotation-based booking with an empty cost sheet.
//
// THE FIX IS THE TYPE. `DraftCostCandidate` has no optional fields any more and both halves emit
// through `costCandidate`, so one key set is impossible to drift from. The service half states
// the three columns with exactly the values their defaults produced, so what is STORED is
// unchanged; only what is SENT is now uniform. No migration, no policy, no grant.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type DraftCostCandidate, type DraftCostOwner, type DraftSnapshot,
  DRAFT_COST_COLUMNS, HOTEL_DRAFT_NOTE,
  allObjectKeysMatch, costCandidate, buildCostCandidates, buildHotelCostCandidates,
  buildServiceCostCandidates, withoutFilledCategories, draftDecisionKind, skippedCandidateCount,
  draftSupplierId,
} from "../../lib/reservation/draftCostRows";
import {
  classifyWriteError, classifyPreCheckError, contextRefusalText, COST_LOST_ANSWER,
} from "../../lib/reservation/costWriteOutcome";
import {
  DRAFT_COST_LINES_ALREADY, DRAFT_COST_LINES_NONE_TO_DRAFT,
  draftCostLinesMessage, isDraftCostLinesResult,
} from "../../lib/reservation/draftCostLinesResult";
import { isDatabaseInternalMessage, DB_REFUSAL_TEXT } from "../../lib/ui/saveOutcome";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
/** Comment-stripped: a claim about shipped code must never be satisfied by prose about it. */
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const code = (...p: string[]): string => strip(raw(...p));

const ACTIONS = ["app", "reservations", "costActions.ts"] as const;
const ROWS = ["lib", "reservation", "draftCostRows.ts"] as const;
const CONVERT = ["app", "quote", "actions.ts"] as const;
const UI = ["app", "reservations", "[id]", "ReservationDetailClient.tsx"] as const;

/** Every non-test source file under src/, so an inventory claim is about the REPO. */
const sourceFiles = (): string[] => {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? walk(join(dir, d.name))
        : /\.tsx?$/.test(d.name) && !/\.test\.tsx?$/.test(d.name) ? [join(dir, d.name)] : []);
  return walk(SRC);
};
const rel = (f: string): string => f.slice(SRC.length + 1).replace(/\\/g, "/");
const isServerModule = (f: string): boolean =>
  readFileSync(f, "utf8").replace(/\r\n/g, "\n").trimStart().startsWith('"use server"');

/** One exported function's body, brace-balanced from its declaration. */
const actionBody = (src: string, name: string): string => {
  const at = src.indexOf(`export async function ${name}(`);
  if (at < 0) return "";
  const open = src.indexOf("{", src.indexOf(")", at));
  let depth = 0;
  let quote = "";
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (quote) { if (ch === "\\") i++; else if (ch === quote) quote = ""; continue; }
    if (ch === '"' || ch === "'" || ch === "`") { quote = ch; continue; }
    if (ch === "{") depth++;
    else if (ch === "}" && --depth === 0) return src.slice(open, i + 1);
  }
  return "";
};

/** Everything that must never reach an operator. */
const BANNED: readonly string[] = [
  "KARVEN_REFUSED", "digest", "Application error", "PGRST", "42501", "permission denied",
  "row-level", "constraint", "foreign key", "All object keys must match", "TypeError",
  "Failed to fetch", "server-side exception", "relation \"", "violates",
];
const assertClean = (text: string, label: string): void => {
  for (const b of BANNED)
    expect(`${label} leaks "${b}": ${text.toLowerCase().includes(b.toLowerCase())}`)
      .toBe(`${label} leaks "${b}": false`);
  expect(isDatabaseInternalMessage(text), `${label} reads like a driver`).toBe(false);
};

/* ─────────── THE FIXTURE — the shape of a reservation that could not be drafted ───────────
 * Modelled on the two TEST bookings from the smoke run: three stays across TWO offices
 * (a Georgian hotel on an Azerbaijani booking), six quoted nights, twelve service lines, and an
 * empty cost sheet. The numbers are the ones the snapshots actually carry, including the two
 * stays quoted at zero. */
/** COST-DRAFT-02 — SYNTHETIC IDS ONLY. The first version of this fixture carried the real
 *  production tenant, office, reservation, user and supplier uuids copied out of the smoke run.
 *  Nothing here needs them: every claim in this file is about SHAPE and ARITHMETIC, and a real id
 *  in a test is a live identifier sitting in a public repository, waiting to be pasted into a
 *  query by someone who assumes a test fixture is safe to run. Each of these is unmistakably
 *  invented — one repeated hex digit per group — and the audit at the end of §7 proves that no
 *  other uuid literal has crept back into the file. */
const SYNTHETIC = Object.freeze({
  tenant: "11111111-1111-4111-8111-111111111111",
  office: "22222222-2222-4222-8222-222222222222",   // the RESERVATION's office
  reservation: "33333333-3333-4333-8333-333333333333",
  user: "44444444-4444-4444-8444-444444444444",
  hotelOtherOffice: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  hotelSecond: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  hotelThird: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
});
const OWNER: DraftCostOwner = Object.freeze({
  tenantId: SYNTHETIC.tenant,
  officeId: SYNTHETIC.office,
  reservationId: SYNTHETIC.reservation,
  userId: SYNTHETIC.user,
});
/** A hotel whose catalogue office is NOT the booking's office — the mixed-country case. */
const GEORGIAN_HOTEL = SYNTHETIC.hotelOtherOffice;
const SNAP: DraftSnapshot = Object.freeze({
  stays: [
    { hotelId: GEORGIAN_HOTEL, hotelName: "Episode Tbilisi 4*", nights: 2 },
    { hotelId: SYNTHETIC.hotelSecond, hotelName: "Macara Sheki 4*", nights: 1 },
    { hotelId: SYNTHETIC.hotelThird, hotelName: "Wyndham Baku 4*", nights: 3 },
  ],
  checkIns: ["2027-11-15", "2027-11-17", "2027-11-18"],
  nights: [
    { stayIndex: 0, cur: "USD", single: 0, suppl: 0 }, { stayIndex: 0, cur: "USD", single: 0, suppl: 0 },
    { stayIndex: 1, cur: "USD", single: 0, suppl: 0 },
    { stayIndex: 2, cur: "USD", single: 100, suppl: 130 },
    { stayIndex: 2, cur: "USD", single: 100, suppl: 130 },
    { stayIndex: 2, cur: "USD", single: 100, suppl: 130 },
  ],
  lines: [
    { cat: "meal", cur: "AZN", name: "Typical local lunch", price: 28, scope: "pp", units: 1 },
    { cat: "meal", cur: "AZN", name: "Typical asian lunch", price: 35, scope: "pp", units: 1 },
    { cat: "meal", cur: "AZN", name: "Typical open buffet lunch", price: 40, scope: "pp", units: 1 },
    { cat: "meal", cur: "AZN", name: "Typical local dinner", price: 30, scope: "pp", units: 2 },
    { cat: "museum", cur: "AZN", name: "Gobustan", price: 15, scope: "pp", units: 1 },
    { cat: "museum", cur: "AZN", name: "Ateshgah", price: 15, scope: "pp", units: 1 },
    { cat: "museum", cur: "AZN", name: "Yanardag", price: 15, scope: "pp", units: 1 },
    { cat: "water", cur: "AZN", name: "Water", price: 1, scope: "pp", units: 6 },
    { cat: "guide", cur: "USD", name: "Full-day guide (5d)", price: 120, scope: "grp", units: 5 },
    { cat: "guide", cur: "USD", name: "Guide airport transfer", price: 50, scope: "grp", units: 1 },
    { cat: "exp", cur: "USD", name: "Guide&driver accommodation", price: 80, scope: "grp", units: 1 },
    { cat: "exp", cur: "USD", name: "Guide&driver mealing", price: 80, scope: "grp", units: 1 },
  ],
});

/** The seven values `reservation_cost.category` may hold (CHECK, migration 0015/0024). */
const DB_CATEGORIES = ["hotel", "transport", "restaurant", "guide", "entrance", "penalty", "other"];
/** What the shipped payload becomes on the wire — the only thing PostgREST ever sees. */
const onTheWire = (rows: readonly object[]): object[] => JSON.parse(JSON.stringify(rows));

/* ─────────── §1 THE REPRODUCTION ─────────── */

describe("§1 — the defect, reproduced against the real builder", () => {
  /** A service row exactly as the builder emitted it BEFORE this slice: the three trailing
   *  columns left off for the database defaults to fill. */
  const legacyServiceRow = (): Record<string, unknown> => {
    const r = { ...(buildServiceCostCandidates(SNAP, OWNER)[0] as unknown as Record<string, unknown>) };
    delete r.cost_date; delete r.status; delete r.note;
    return r;
  };

  it("EXECUTED: the OLD payload violates PostgREST's bulk-insert precondition", () => {
    const hotel = buildHotelCostCandidates(SNAP, OWNER)[0] as unknown as object;
    const legacy = legacyServiceRow();
    expect(Object.keys(legacy), "the legacy service row is three columns short").toHaveLength(10);
    expect(Object.keys(hotel), "…while the hotel row states all thirteen").toHaveLength(13);
    for (const missing of ["cost_date", "status", "note"])
      expect(`legacy row states ${missing}: ${missing in legacy}`).toBe(`legacy row states ${missing}: false`);
    // This single boolean is the whole outage: one array, two shapes, PGRST102, nothing written.
    expect(allObjectKeysMatch([hotel, legacy]),
      "a mixed array is refused before any SQL runs").toBe(false);
    // …and either half ALONE was always fine, which is why conversion and top-up never failed.
    expect(allObjectKeysMatch([hotel, hotel])).toBe(true);
    expect(allObjectKeysMatch([legacy, legacy])).toBe(true);
  });

  it("EXECUTED: the SHIPPED payload is uniform, for both scopes and on the wire", () => {
    for (const scope of ["all", "hotel"] as const) {
      const rows = buildCostCandidates(SNAP, OWNER, scope);
      expect(rows.length, scope).toBeGreaterThan(1);
      expect(allObjectKeysMatch(rows), `${scope} rows share one key set`).toBe(true);
      // JSON.stringify DROPS an undefined value, so uniformity must survive serialisation — this
      // is the check the type system cannot make.
      const wire = onTheWire(rows);
      expect(allObjectKeysMatch(wire), `${scope} rows are still uniform on the wire`).toBe(true);
      for (const r of wire)
        expect(Object.keys(r).slice().sort(), scope).toEqual(DRAFT_COST_COLUMNS.slice().sort());
    }
  });

  it("EXECUTED: `costCandidate` is the reason neither half can drift", () => {
    const base = buildServiceCostCandidates(SNAP, OWNER)[0] as DraftCostCandidate;
    // An explicit `undefined` type-checks and then vanishes from the request body. Normalised.
    const sloppy = costCandidate({
      ...base,
      cost_date: undefined as unknown as string | null,
      note: undefined as unknown as string | null,
      supplier_id: undefined as unknown as string | null,
    });
    expect(Object.keys(onTheWire([sloppy])[0]).slice().sort()).toEqual(DRAFT_COST_COLUMNS.slice().sort());
    expect(sloppy.cost_date).toBeNull();
    expect(sloppy.note).toBeNull();
    expect(sloppy.supplier_id).toBeNull();
    // And it invents nothing: every other value is carried through untouched.
    expect(sloppy.amount).toBe(base.amount);
    expect(sloppy.description).toBe(base.description);
    expect(sloppy.status).toBe(base.status);
  });

  it("the builder states the columns rather than relying on a default it cannot see", () => {
    const r = code(...ROWS);
    expect(r, "the candidate type has no optional field left").not.toMatch(/\b(cost_date|status|note)\?:/);
    expect(r).toContain("cost_date: string | null; status: string; note: string | null;");
    expect(r).toContain("cost_date: null, status: \"pending\", note: null,");
    expect(r, "both halves emit through the one factory")
      .toContain("return costCandidate({");
    expect(r).toContain("out.push(costCandidate({");
  });
});

/* ─────────── §2 THE ANSWER THE BUTTON MUST NOW GIVE ─────────── */

describe("§2 — a well-formed quotation with an empty cost sheet is SEEDED", () => {
  const candidates = (): DraftCostCandidate[] => buildCostCandidates(SNAP, OWNER, "all");

  it("EXECUTED: fifteen rows are built, none dropped, and the verdict is `seeded`", () => {
    const c = candidates();
    expect(c, "three stays and twelve quoted lines").toHaveLength(15);
    const rows = withoutFilledCategories(c, []);           // an empty cost sheet drops nothing
    expect(rows).toHaveLength(15);
    expect(draftDecisionKind(c.length, rows.length)).toBe("seeded");
    expect(skippedCandidateCount(c.length, rows.length), "nothing was skipped").toBe(0);
    expect(allObjectKeysMatch(rows), "…and the insert PostgREST receives is legal").toBe(true);
  });

  it("EXECUTED: the message matches the rows that were actually created", () => {
    const rows = withoutFilledCategories(candidates(), []);
    const text = draftCostLinesMessage(
      { kind: "seeded", count: rows.length, skipped: 0 }, "Check the table above.",
    );
    expect(text, "the count is the row count, not the candidate count").toContain(String(rows.length));
    expect(text).toContain("Check the table above.");
    assertClean(text, "seeded message");
  });

  it("EXECUTED: every row is one the database will accept", () => {
    for (const [i, r] of candidates().entries()) {
      const at = `row ${i} (${r.category})`;
      expect(DB_CATEGORIES, `${at} category is one the CHECK allows`).toContain(r.category);
      expect(["pending"], `${at} status`).toContain(r.status);
      expect(r.amount, `${at} amount >= 0`).toBeGreaterThanOrEqual(0);
      expect(r.expected_amount, `${at} expected_amount >= 0`).toBeGreaterThanOrEqual(0);
      expect(Math.round(r.amount * 100), `${at} amount is whole cents`).toBe(r.amount * 100);
      expect(String(r.description).length, `${at} description is NOT NULL`).toBeGreaterThan(0);
      expect(String(r.currency).length, `${at} currency is never blank`).toBeGreaterThan(0);
      expect(r.reservation_id, `${at} is written on the reservation asked for`).toBe(OWNER.reservationId);
      expect(r.tenant_id, `${at} tenant`).toBe(OWNER.tenantId);
    }
  });

  it("EXECUTED: a stay quoted at zero is still drafted — the hotel is real, the amount is not yet", () => {
    const [tbilisi, sheki, baku] = buildHotelCostCandidates(SNAP, OWNER);
    expect(tbilisi?.amount, "two nights quoted at 0").toBe(0);
    expect(sheki?.amount).toBe(0);
    expect(baku?.amount, "3 × (100 + 130)").toBe(690);
    expect(baku?.expected_amount, "a fresh draft has zero variance by construction").toBe(690);
    expect(tbilisi?.note).toBe(HOTEL_DRAFT_NOTE);
    expect(tbilisi?.cost_date, "the stay's check-in is its service date").toBe("2027-11-15");
    expect(tbilisi?.description).toContain("DRAFT, not confirmed");
  });
});

/* ─────────── §3 A SECOND PRESS ─────────── */

describe("§3 — retry, top-up and the two neutral answers are unchanged", () => {
  const candidates = (): DraftCostCandidate[] => buildCostCandidates(SNAP, OWNER, "all");
  const categoriesOf = (rows: readonly DraftCostCandidate[]): string[] =>
    [...new Set(rows.map((r) => r.category))];

  it("EXECUTED: IDEMPOTENCY — the press after a successful seed writes nothing", () => {
    const c = candidates();
    const filled = categoriesOf(withoutFilledCategories(c, []));   // what the first press wrote
    expect(filled.sort()).toEqual(["entrance", "guide", "hotel", "other", "restaurant"]);
    const again = withoutFilledCategories(c, filled);
    expect(again, "every category is already on the reservation").toHaveLength(0);
    expect(draftDecisionKind(c.length, again.length)).toBe("already_has_cost_lines");
    // …and the no-op says so in its own words, in neutral tone, with the table tail.
    const noop = draftCostLinesMessage({ kind: "already_has_cost_lines" }, "Check the table above.");
    expect(noop).toBe(`${DRAFT_COST_LINES_ALREADY} ${"Check the table above."}`);
    assertClean(noop, "already-has no-op");
  });

  it("EXECUTED: TOP-UP after conversion — the services alone are still a legal insert", () => {
    // The path that always worked, and must keep working: conversion pre-filled the hotels.
    const rows = withoutFilledCategories(candidates(), ["hotel"]);
    expect(rows).toHaveLength(12);
    expect(rows.every((r) => r.category !== "hotel")).toBe(true);
    expect(allObjectKeysMatch(rows)).toBe(true);
    expect(draftDecisionKind(15, rows.length)).toBe("seeded");
    expect(skippedCandidateCount(15, rows.length), "the three hotels were dropped, and it is reported").toBe(3);
  });

  it("EXECUTED: a partial top-up keeps one shape across a mixed survivor set", () => {
    const rows = withoutFilledCategories(candidates(), ["restaurant", "other"]);
    expect(categoriesOf(rows).sort()).toEqual(["entrance", "guide", "hotel"]);
    expect(allObjectKeysMatch(rows), "hotel and service rows still travel together").toBe(true);
  });

  it("EXECUTED: NO COSTABLE SOURCE stays neutral, and is not the already-has sentence", () => {
    for (const empty of [null, undefined, {}, { stays: null, lines: null }, { stays: "3", lines: 7 }]) {
      const c = buildCostCandidates(empty as never, OWNER, "all");
      expect(c, JSON.stringify(empty) ?? "nullish").toHaveLength(0);
      expect(draftDecisionKind(c.length, 0)).toBe("no_cost_lines_to_draft");
    }
    const text = draftCostLinesMessage({ kind: "no_cost_lines_to_draft" }, "Check the table above.");
    expect(text).toBe(DRAFT_COST_LINES_NONE_TO_DRAFT);
    expect(text, "nothing was written, so nothing to watch for").not.toContain("Check the table above.");
    expect(text).not.toBe(DRAFT_COST_LINES_ALREADY);
    assertClean(text, "nothing-to-draft");
  });
});

/* ─────────── §4 THE MONEY GUARDS THIS SLICE MUST NOT HAVE MOVED ─────────── */

describe("§4 — office, tenant, supplier and the fail-closed probe", () => {
  it("EXECUTED: MIXED OFFICES — every row carries the RESERVATION's office, never the hotel's", () => {
    // Stay 0 is a Georgian hotel (office GE in the catalogue) on an Azerbaijani booking. A drafted
    // line that inherited the SUPPLIER's office would land on the wrong office's books and be
    // invisible to the office that owes the money.
    const rows = buildCostCandidates(SNAP, OWNER, "all");
    expect(rows.every((r) => r.office_id === OWNER.officeId), "one office: the reservation's").toBe(true);
    expect(rows.every((r) => r.tenant_id === OWNER.tenantId)).toBe(true);
    expect(rows[0]?.supplier_id, "the Georgian hotel is still the payee on its own line").toBe(GEORGIAN_HOTEL);
    // The ids are read from the reservation row, not from the signed-in user.
    const b = actionBody(code(...ACTIONS), "createDefaultCostLines");
    expect(b).toContain("{ tenantId: r.tenant_id, officeId: r.office_id, reservationId, userId }");
  });

  it("EXECUTED: MANUAL HOTEL STAYS — a free-typed hotel drafts a row with no payee, same shape", () => {
    const manual = buildCostCandidates(
      { ...SNAP, stays: [{ hotelName: "Small guesthouse in Lahij", nights: 2 }, { hotelId: "or-similar", hotelName: "4* or similar", nights: 1 }] } as DraftSnapshot,
      OWNER, "all",
    );
    const hotels = manual.filter((r) => r.category === "hotel");
    expect(hotels, "both manual stays are still drafted").toHaveLength(2);
    expect(hotels.every((r) => r.supplier_id === null), "no invented payee on the AP ledger").toBe(true);
    expect(hotels[0]?.description).toContain("Small guesthouse in Lahij");
    expect(allObjectKeysMatch(manual), "a null supplier keeps the key, so the array stays legal").toBe(true);
    expect(Object.keys(onTheWire([hotels[0] as object])[0])).toContain("supplier_id");
    for (const junk of [undefined, null, "", "Fairmont", 42, {}])
      expect(draftSupplierId(junk), String(junk)).toBeNull();
  });

  it("FAIL CLOSED: the probe's failure still returns before anything is read from it", () => {
    const b = actionBody(code(...ACTIONS), "createDefaultCostLines");
    const FAILS_CLOSED = 'if (ec) return { kind: "refused", message: classifyPreCheckError(ec).message };';
    expect(b).toContain(FAILS_CLOSED);
    for (const after of ["const filled =", "buildCostCandidates(", "withoutFilledCategories(",
      "draftDecisionKind(", '.from("reservation_cost").insert(rows)'])
      expect(b.indexOf(FAILS_CLOSED), `${after} is behind the fail-closed return`)
        .toBeLessThan(b.indexOf(after));
    expect([...b.matchAll(/\.insert\(/g)], "one insert, never two").toHaveLength(1);
    expect(b).toContain('if (decided === "no_cost_lines_to_draft") return { kind: "no_cost_lines_to_draft" };');
    expect(b).toContain('if (decided === "already_has_cost_lines") return { kind: "already_has_cost_lines" };');
    expect(b.indexOf('if (decided === "already_has_cost_lines")'))
      .toBeLessThan(b.indexOf('.from("reservation_cost").insert(rows)'));
  });

  it("EXECUTED: a pre-check failure is a refusal whether or not a code came back", () => {
    for (const err of [
      { code: "42501", message: "permission denied" }, { code: "PGRST116", message: "no rows" },
      { message: "TypeError: fetch failed" }, {}, null, undefined,
    ]) {
      const r = classifyPreCheckError(err);
      expect(r.ok, JSON.stringify(err) ?? "nullish").toBe(false);
      if (!r.ok) assertClean(r.message, "pre-check refusal");
    }
  });
});

/* ─────────── §5 RED, AMBER, AND WHAT THE OPERATOR READS ─────────── */

describe("§5 — the colours PR #172 established are unchanged by the cure", () => {
  it("EXECUTED: PGRST102 was — and still is — an honest RED refusal", () => {
    // The bug is fixed in the builder, not in the classifier. If PostgREST ever refuses a body
    // again, the answer must stay exactly what the operator saw: a decision, nothing written,
    // and not one word of the driver's own sentence.
    const answered = classifyWriteError({ code: "PGRST102", message: "All object keys must match" });
    expect(answered, "a code means the database decided").not.toBeNull();
    expect(answered && answered.ok).toBe(false);
    if (answered && !answered.ok) {
      expect(answered.message, "…and PGRST102 is not one of OUR sentences").toBe(DB_REFUSAL_TEXT);
      assertClean(answered.message, "PGRST102 refusal");
    }
  });

  it("EXECUTED: a LOST answer is still amber — no code, no decision, no claim", () => {
    for (const lost of [
      { message: "TypeError: fetch failed" }, { message: "" }, {}, null, undefined,
      { code: "", message: "socket hang up" },
    ]) expect(classifyWriteError(lost), JSON.stringify(lost) ?? "nullish").toBeNull();
    // Non-vacuity: anything carrying a code IS a decision.
    for (const decided of ["23514", "P0001", "42501", "23503", "PGRST102"])
      expect(classifyWriteError({ code: decided, message: "x" }), decided).not.toBeNull();
    expect(COST_LOST_ANSWER, "amber must never claim nothing was written")
      .not.toContain("Nothing was written");
    assertClean(COST_LOST_ANSWER, "lost answer");
  });

  it("EXECUTED: no driver, policy or PostgREST text can reach the cost sheet", () => {
    // Each sentence is paired with the codes it can actually arrive under. That pairing is the
    // point: `P0001` and `23514` are the two codes KARVEN raises its OWN sentences under, so they
    // are a TRUSTED channel by design and anything else must be redacted. A PostgREST parser
    // error is not a SQLSTATE at all — it arrives as PGRST102 with no Postgres error behind it.
    const driverText: readonly (readonly [string, readonly string[]])[] = [
      ["All object keys must match", ["PGRST102", "PGRST100", "PGRST204"]],
      ['new row violates row-level security policy for table "reservation_cost"', ["42501"]],
      ['insert or update on table "reservation_cost" violates foreign key constraint "reservation_cost_supplier_id_fkey"', ["23503"]],
      ['new row for relation "reservation_cost" violates check constraint "reservation_cost_amount_nonneg"', ["23514", "P0001"]],
      ['null value in column "description" violates not-null constraint', ["23502"]],
      ["permission denied for table reservation_cost", ["42501"]],
      ["canceling statement due to statement timeout", ["57014"]],
    ];
    for (const [message, codes] of driverText)
      for (const c of codes) {
        const pre = classifyPreCheckError({ code: c, message });
        if (!pre.ok) assertClean(pre.message, `pre-check ${c}`);
        const wr = classifyWriteError({ code: c, message });
        if (wr && !wr.ok) assertClean(wr.message, `write ${c}`);
      }
    for (const e of [new Error("Not signed in."), new Error('relation "profile" does not exist'), null, "boom"])
      assertClean(contextRefusalText(e), "context refusal");
  });

  it("the screen still guards the shape, re-throws a refusal in the BROWSER, then delegates", () => {
    const u = code(...UI);
    expect(u).toContain("if (!isDraftCostLinesResult(res)) throw new Error(UNCONFIRMED_COST_DRAFT);");
    expect(u).toContain('if (res.kind === "refused") throw asRefusal(res.message);');
    expect(u).toContain("setMsg(draftCostLinesMessage(res, COST_TABLE_VERIFY));");
    // Non-vacuity: the guard rejects everything that is not one of the four answers.
    for (const junk of [undefined, null, {}, { kind: "nope" }, { kind: "seeded", count: 0, skipped: 0 }])
      expect(isDraftCostLinesResult(junk), JSON.stringify(junk) ?? "nullish").toBe(false);
    expect(isDraftCostLinesResult({ kind: "seeded", count: 15, skipped: 0 })).toBe(true);
  });
});

/* ─────────── §6 CONVERSION, AND THE A-008 ARC BEHIND IT ─────────── */

describe("§6 — quote conversion still tells the truth, and no marked refusal came back", () => {
  it("EXECUTED: conversion drafts hotels only, and claims cost lines only for `seeded`", () => {
    const hotelOnly = buildCostCandidates(SNAP, OWNER, "hotel");
    expect(hotelOnly, "three stays").toHaveLength(3);
    expect(hotelOnly.every((r) => r.category === "hotel"), "no service row on conversion").toBe(true);
    expect(allObjectKeysMatch(hotelOnly)).toBe(true);
    // The flag is an allow-list of one, modelled exactly as shipped.
    const claim = (kind: string): boolean => kind === "seeded";
    for (const kind of ["seeded", "already_has_cost_lines", "no_cost_lines_to_draft", "refused"])
      expect(claim(kind), kind).toBe(kind === "seeded");
    expect(code(...CONVERT))
      .toContain('costLinesDrafted = (await createDefaultCostLines(res.id as string, "hotel")).kind === "seeded";');
    const body = actionBody(code(...CONVERT), "convertToReservation");
    expect(body).toContain("let costLinesDrafted = false;");
    expect(body, "a seeding failure can never fail a committed conversion").toContain("} catch { ");
    expect(code("lib", "quote", "convertOutcome.ts"))
      .toContain('case "converted": return result.costLinesDrafted ? success.withCostLines : success.withoutCostLines;');
  });

  it("EXHAUSTIVE: the A-008 inventory is still zero, in all three spellings", () => {
    const files = sourceFiles();
    const body = (f: string): string => strip(readFileSync(f, "utf8").replace(/\r\n/g, "\n"));
    expect(files.filter((f) => body(f).includes("throw new Error(refuse(")).map(rel).sort()).toEqual([]);
    expect(files.filter((f) => isServerModule(f) && body(f).includes("throw asRefusal(")).map(rel).sort()).toEqual([]);
    const FACTORY = /\brefuse\s*\(|\basRefusal\s*\(/;
    expect(files.filter((f) => isServerModule(f) && FACTORY.test(body(f))).map(rel).sort()).toEqual([]);
    // Non-vacuity: the builders still exist and the browser still uses one.
    expect(code("lib", "ui", "saveOutcome.ts")).toContain("export function refuse(message: string): string {");
    expect(code(...UI)).toContain("throw asRefusal(res.message);");
    // …and the action still RETURNS its refusals, with exactly one throw left.
    const b = actionBody(code(...ACTIONS), "createDefaultCostLines");
    expect(b).toContain('if (!gate.ok) return { kind: "refused", message: gate.message };');
    expect(b).toContain("const answered = classifyWriteError(ei);");
    expect(b).toContain("throw lostAnswer();");
    expect(b.split("throw ").length - 1, "one throw, and it is the lost answer").toBe(1);
  });
});

/* ─────────── §7 NOTHING ELSE MOVED ─────────── */

describe("§7 — a payload-shape cure touched no schema and no other drafter", () => {
  it("this slice added no migration, no policy and no grant", () => {
    const migrations = readdirSync(resolve(SRC, "..", "supabase", "migrations"))
      .filter((f) => f.endsWith(".sql")).sort();
    // HOTEL-RLS-01 took 0083, so the count and the fixed head become a REGISTER: every file above
    // 0082 is named with its owning slice, and one from THIS slice would still be unnamed.
    expect(migrations.length, "the migrations directory was really read").toBeGreaterThan(50);
    expect(migrations.filter((f) => Number(f.slice(0, 4)) > 82), "this slice adds no migration").toEqual([
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT this slice.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT this slice.
    ]);
    for (const f of [ACTIONS, ROWS] as const) {
      const s = code(...f).toLowerCase();
      for (const banned of ["alter table", "create policy", "grant ", "drop ", "service_role"])
        expect(`${f.join("/")} contains ${banned}: ${s.includes(banned)}`)
          .toBe(`${f.join("/")} contains ${banned}: false`);
    }
  });

  it("the pure row builder stayed pure, and the manual add path was not touched", () => {
    const r = raw(...ROWS);
    expect(r, "no imports at all").not.toMatch(/^\s*import\s/m);
    for (const banned of ["use client", "use server", "supabase", "console.", "require("])
      expect(`draftCostRows uses ${banned}: ${code(...ROWS).includes(banned)}`)
        .toBe(`draftCostRows uses ${banned}: false`);
    // The hand-typed cost line has its own action and its own single-object insert.
    const add = actionBody(code(...ACTIONS), "addCostLine");
    expect(add.length, "non-vacuity: addCostLine was located").toBeGreaterThan(120);
    expect(add, "the manual add still builds its own row").toContain('.from("reservation_cost")');
    expect(add, "…and knows nothing about the drafter's candidates").not.toContain("buildCostCandidates");
    expect(add).not.toContain("DRAFT_COST_COLUMNS");
    // A SINGLE object, which is why the manual path never had a uniformity problem to solve —
    // and why nothing about this cure may reach it. Its columns are pinned so a silent edit here
    // shows up as a failure rather than as a wrong number on somebody's cost sheet.
    expect([...add.matchAll(/\.insert\(/g)], "one insert").toHaveLength(1);
    expect(add).toContain(".insert({");
    expect(add).toContain('description: cap(input.description, 300) || "Cost", amount: nonNeg(input.amount), expected_amount: nonNeg(input.amount),');
    expect(add).toContain('supplier_id: input.supplierId || null, category: oneOf(input.category, COST_CATS, "other"),');
    expect(add, "the manual row still inherits the RESERVATION's office unless one is chosen")
      .toContain("tenant_id: r.tenant_id, office_id: input.officeId || r.office_id, reservation_id: reservationId,");
    expect(add, "…and still classifies its own answer by code")
      .toContain("if (ei) { const decided = classifyWriteError(ei); if (decided) return decided; throw lostAnswer(); }");
  });
});

/* ─────────── §8 COST-DRAFT-02 — THE HARDENING ─────────── */

/** True only when the two types are the SAME type, in both directions — so `unknown`, `any`,
 *  `string | undefined` and an optional field all evaluate to `false`. */
type Exact<T, U> = [T] extends [U] ? ([U] extends [T] ? true : false) : false;

/** A COMPILE-TIME proof. Every entry must be assignable to `true`, so widening any of the six
 *  back to `unknown`, or making it optional (`string | undefined`), fails `tsc` and `next build`.
 *  Under vitest, which transpiles without type-checking, this line always passes — that is why
 *  the SOURCE pin below exists as well, and why the two of them are asserted together. */
const STRING_IDENTITY_FIELDS: [
  Exact<DraftCostCandidate["tenant_id"], string>,
  Exact<DraftCostCandidate["office_id"], string>,
  Exact<DraftCostCandidate["created_by"], string>,
  Exact<DraftCostOwner["tenantId"], string>,
  Exact<DraftCostOwner["officeId"], string>,
  Exact<DraftCostOwner["userId"], string>,
] = [true, true, true, true, true, true];

describe("§8 — the three NOT NULL identity columns are `string`, and the ids in this file are invented", () => {
  it("tenant_id, office_id and created_by are `string` — never `unknown`, never optional", () => {
    expect(STRING_IDENTITY_FIELDS, "the compiler judged this; vitest only reports it")
      .toEqual([true, true, true, true, true, true]);
    const r = code(...ROWS);
    expect(r).toContain("tenant_id: string; office_id: string; reservation_id: string;");
    expect(r).toContain("amount: number; expected_amount: number; currency: string; created_by: string;");
    for (const owner of ["tenantId", "officeId", "reservationId", "userId"])
      expect(r, `DraftCostOwner.${owner}`).toContain(`readonly ${owner}: string;`);
    for (const f of ["tenant_id", "office_id", "created_by", "tenantId", "officeId", "userId"]) {
      expect(`${f} is unknown: ${new RegExp(`\\b${f}\\??:\\s*unknown`).test(r)}`).toBe(`${f} is unknown: false`);
      expect(`${f} is optional: ${new RegExp(`\\b${f}\\?:`).test(r)}`).toBe(`${f} is optional: false`);
    }
  });

  it("a NOT NULL column is guarded by the compiler, NOT by `?? null`", () => {
    // Nulling one of these would turn a programming mistake into a 23502 not-null violation at
    // the database — a worse answer than a compile error, and one the operator would have to read
    // as "KARVEN could not save this" all over again.
    const r = code(...ROWS);
    for (const f of ["tenant_id", "office_id", "created_by"]) {
      expect(r).toContain(`${f}: row.${f},`);
      expect(`${f} is null-normalised: ${new RegExp(`${f}: row\\.${f} \\?\\?`).test(r)}`)
        .toBe(`${f} is null-normalised: false`);
    }
    // …while the three NULLABLE ones still are, which is what keeps the key on the wire.
    for (const f of ["supplier_id", "cost_date", "note"])
      expect(r, `${f} keeps its null normalisation`).toContain(`${f}: row.${f} ?? null,`);
  });

  it("the PostgREST client mechanism is recorded where the next reader will look for it", () => {
    // Read from the RAW file on purpose: this is a claim about the explanation, not about code.
    const r = raw(...ROWS);
    for (const fact of [
      "@supabase/postgrest-js 2.108.2",
      "insert(values, { count, defaultToNull = true } = {})",
      "if (!defaultToNull) headers.append(\"Prefer\", `missing=default`);",
      "const columns = values.reduce((acc, x) => acc.concat(Object.keys(x)), []);",
      "url.searchParams.set(\"columns\", uniqueColumns.join(\",\"));",
      "`?columns=`",
      "PGRST102",
      "UNIFORM AT THE",
      "BUILDER, where a missing column is a compile error",
    ]) expect(`the note records ${fact}: ${r.includes(fact)}`).toBe(`the note records ${fact}: true`);
    // And the quoted client code is the one actually installed, not one remembered.
    const client = readFileSync(
      resolve(SRC, "..", "node_modules", "@supabase", "postgrest-js", "dist", "index.mjs"), "utf8",
    ).replace(/\r\n/g, "\n");
    for (const line of [
      "insert(values, { count, defaultToNull = true } = {}) {",
      "if (!defaultToNull) headers.append(\"Prefer\", `missing=default`);",
      "const columns = values.reduce((acc, x) => acc.concat(Object.keys(x)), []);",
      "url.searchParams.set(\"columns\", uniqueColumns.join(\",\"));",
    ]) expect(`the installed client still does ${line}: ${client.includes(line)}`)
      .toBe(`the installed client still does ${line}: true`);
    // We did NOT reach for the transport escape hatch. If this ever appears, the payload is being
    // tolerated instead of built correctly.
    expect(code(...ROWS)).not.toContain("defaultToNull");
    expect(code(...ACTIONS), "…and the action does not pass it either").not.toContain("defaultToNull");
  });

  it("EXHAUSTIVE: every uuid in this fixture is one of the seven invented ones", () => {
    const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
    const found = [...new Set((raw("app", "reservations", "costDraftFromQuotationInsertCostDraft01.test.ts")
      .match(UUID) ?? []).map((u) => u.toLowerCase()))].sort();
    expect(found, "no production id has crept back in")
      .toEqual(Object.values(SYNTHETIC).map((u) => u.toLowerCase()).sort());
    // The equality above compares the file against its own map, so on its own it would follow a
    // real id into the map quite happily. THIS is the check that cannot: every id must be one hex
    // character repeated all the way through, with only the version and variant nibbles differing.
    // No uuid a database ever generated looks like that.
    const INVENTED = /^(.)\1{7}-\1{4}-4\1{3}-8\1{3}-\1{12}$/;
    for (const u of found)
      expect(`${u} is obviously invented: ${INVENTED.test(u)}`).toBe(`${u} is obviously invented: true`);
    // Non-vacuity: the rule rejects the shapes real ids actually have, including the deceptively
    // tidy seeded ones. (These are written as fragments so they are not uuid literals themselves.)
    for (const real of ["0000000" + "0-0000-0000-0000-00000000000" + "1", "f91c0ee" + "8-b435-4601-a325-a410e9b807c" + "0"])
      expect(`${real} would be rejected: ${!INVENTED.test(real)}`).toBe(`${real} would be rejected: true`);
    expect(found.length, "seven ids, and the fixture uses all of them").toBe(7);
  });
});
