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

  it("the three decisions are exactly the three shared kinds — no fourth answer appeared", () => {
    const reached = new Set([draftDecisionKind(0, 0), draftDecisionKind(4, 0), draftDecisionKind(4, 2)]);
    expect([...reached].sort()).toEqual([...DRAFT_COST_LINES_KINDS].sort());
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
    expect(convert()).toContain('try { await createDefaultCostLines(res.id as string, "hotel"); } catch {');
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
    expect(drafter(), "service lines are built only for the full scope").toContain('if (scope === "all") {');
  });

  it("is pending, expected equals amount, and the supplier id is validated", () => {
    const s = drafter();
    expect(s, "status is explicit, not left to the column default").toContain('status: "pending"');
    expect(s, "a fresh draft has zero variance by construction").toContain("amount, expected_amount: amount");
    expect(s, "only a real catalogue uuid may become a payable identity")
      .toContain("supplier_id: isUuid(st.hotelId) ? st.hotelId : null");
    expect(s).toContain('category: "hotel"');
    expect(s).toContain("note: HOTEL_DRAFT_NOTE");
    expect(s).toContain("cost_date: hotelCostDate(s.checkIns, i)");
    expect(s).toContain("currency: hotelCostCurrency(nights, i)");
  });

  it("never reads the SALE side — that would invert the P&L", () => {
    const s = drafter();
    for (const forbidden of ["results", "sellLocal", "quotedRevenue", "saleRanges"])
      expect(s, `the cost drafter must not read ${forbidden}`).not.toContain(forbidden);
  });

  it("still fails closed on the probe, and still inserts exactly once", () => {
    const s = drafter();
    expect(s).toContain('const { data: have, error: ec } = await supabase.from("reservation_cost").select("category")');
    expect(s).toContain("if (ec) throw preCheckFailure(ec);");
    expect(s.indexOf("if (ec) throw preCheckFailure(ec);")).toBeLessThan(s.indexOf("const filled ="));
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
    expect(UI()).toContain("setMsg(draftCostLinesMessage(await createDefaultCostLines(r.id), COST_TABLE_VERIFY));");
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
  const msg = () => {
    const m = LIST().match(/"(Converted → reservation created \(Won\)\.[^"]*)"/);
    expect(m, "the convert success sentence must still be here").toBeTruthy();
    return m![1];
  };

  it("it points at both sets of rows, as an instruction rather than a claim", () => {
    expect(msg()).toContain("hotel holds");
    expect(msg()).toContain("draft cost lines");
    expect(msg(), "never a count — seeding is fail-safe and conditional")
      .not.toMatch(/prepared|seeded|created \d|\d+ cost line/i);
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
