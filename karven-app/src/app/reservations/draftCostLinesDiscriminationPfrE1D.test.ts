/**
 * PFR-E1-D — `createDefaultCostLines` says WHICH decision it reached, and the screen believes it.
 *
 * The count was 0 for two different answers — "this reservation already has cost lines" and "the
 * quotation snapshot has no stays and no service lines" — and the client could only test
 * truthiness, so both printed "Cost lines already exist on this reservation." An operator drafting
 * from an empty snapshot was told the sheet was populated, looked at an empty table, and concluded
 * the screen had lost their money. Nothing was ever written wrongly: the ambiguity is in the
 * report, and only the server can resolve it, because only the server knows which branch ran.
 *
 * The decision and the copy are EXECUTED in lib/reservation/draftCostLinesResult.test.ts. This file
 * pins the two ends that cannot be imported under the node environment: the server action (which is
 * "use server") and the client component (which is "use client" and uses hooks).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DRAFT_COST_LINES_KINDS } from "../../lib/reservation/draftCostLinesResult";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, ...p.split("/")), "utf8");
/** Same comment stripper the E1-C sibling uses — a claim about shipped code must never be
 *  satisfied by prose in a comment. This file's own header names all three kinds. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*")
    && !l.trim().startsWith("/*") && !l.trim().startsWith("{/*")).join("\n");
const A = () => code(RAW("app/reservations/costActions.ts"));
const UI = () => code(RAW("app/reservations/[id]/ReservationDetailClient.tsx"));

/** The drafter's body alone, so a pin cannot be satisfied by a neighbouring cost action. */
const drafter = () => {
  const a = A();
  const at = a.indexOf("export async function createDefaultCostLines");
  const end = a.indexOf("export interface CostLineInput");
  expect(at, "the drafter is still exported under this name").toBeGreaterThan(-1);
  expect(end, "…and is still followed by CostLineInput").toBeGreaterThan(at);
  return a.slice(at, end);
};

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE SERVER RETURNS THREE DISTINGUISHABLE ANSWERS
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-E1-D §1 — three return sites, one per decision", () => {
  it("the signature carries the discriminated result, not a bare count", () => {
    // PFR-AC2 RESTATED — a SCOPE parameter joined the signature so conversion can draft the hotel
    // lines only. The claim this test owns is unchanged: the return type is still the shared
    // discriminated result, not a bare count.
    expect(A()).toContain('export async function createDefaultCostLines(reservationId: string, scope: DraftCostScope = "all"): Promise<DraftCostLinesResult> {');
    expect(A(), "the default keeps the manual button drafting everything").toContain('scope: DraftCostScope = "all"');
    expect(A(), "and the type comes from the shared module")
      .toContain('import { type DraftCostLinesResult } from "@/lib/reservation/draftCostLinesResult";');
  });

  it("already-has-cost-lines is its own answer, returned by the idempotency guard", () => {
    // PFR-AC2 RESTATED — the guard became a category-aware TOP-UP, so the condition moved into the
    // pure `draftDecisionKind` rule (executed in autoHotelCostLinesOnConversionPfrAc2.test.ts).
    // The answer, and the fact that it is returned WITHOUT writing, are unchanged.
    expect(drafter()).toContain('if (decided === "already_has_cost_lines") return { kind: "already_has_cost_lines" };');
  });

  it("no-cost-lines-to-draft is its own answer, returned only when the snapshot built no rows", () => {
    // PFR-AC2 RESTATED — same move, same meaning: this answer is still reserved for "the snapshot
    // built nothing", never for "everything it built is already there". Keeping those two apart is
    // the entire reason PFR-E1-D existed, and `draftDecisionKind` is now what keeps them apart.
    expect(drafter()).toContain('if (decided === "no_cost_lines_to_draft") return { kind: "no_cost_lines_to_draft" };');
    expect(drafter(), "the two answers are decided from CANDIDATES vs REMAINING, never from one number")
      .toContain("draftDecisionKind(candidates.length, rows.length)");
  });

  it("seeded carries the real count, and is the only answer reached after the insert", () => {
    // REVISOR MINOR-3 RESTATED — the answer also carries how many candidates the top-up rule
    // dropped, because a silent skip and a smaller quotation used to read identically. The count
    // this pin owns is unchanged: it is still `rows.length`, still the rows actually inserted.
    const s = drafter();
    expect(s).toContain('return { kind: "seeded", count: rows.length, skipped: skippedCandidateCount(candidates.length, rows.length) };');
    expect(s.indexOf('.from("reservation_cost").insert(rows)'), "the insert comes first")
      .toBeLessThan(s.indexOf('return { kind: "seeded"'));
  });

  it("A-008 COST-01 RESTATED — the answers are exactly the FOUR kinds, and no fifth crept in", () => {
    // This said three. `refused` joined them when the drafter's three marked THROWS became
    // returned decisions — a marker cannot survive a production build, so a sign-in refusal and
    // both fail-closed pre-checks were arriving as amber over paths that had written nothing.
    // The shape of the claim is unchanged: the action's kinds are exactly the shared union's.
    const kinds = [...new Set([...drafter().matchAll(/kind:\s*"([a-z_]+)"/g)].map((m) => m[1]))];
    expect(kinds.sort()).toEqual([...DRAFT_COST_LINES_KINDS].sort());
    expect(drafter(), "no bare count survives as a return").not.toMatch(/return\s+rows\.length\s*;/);
    expect(drafter(), "…and neither does a bare zero").not.toMatch(/return\s+0\s*;/);
  });

  it("a seeded answer can never carry zero — the empty case left before the insert", () => {
    const s = drafter();
    // PFR-AC2 RESTATED — both no-write exits still stand between the row build and the insert, so
    // `seeded` is still incapable of reporting zero. There are two of them now because a top-up
    // run can find nothing left to add, which is a different fact from an empty snapshot.
    expect(s.indexOf('if (decided === "no_cost_lines_to_draft") return { kind: "no_cost_lines_to_draft" };'), "the zero exit is first")
      .toBeLessThan(s.indexOf('return { kind: "seeded"'));
    expect(s.indexOf('if (decided === "already_has_cost_lines") return { kind: "already_has_cost_lines" };'), "…and so is the nothing-left exit")
      .toBeLessThan(s.indexOf('.from("reservation_cost").insert(rows)'));
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · IDEMPOTENCY AND FAIL-CLOSED SURVIVED THE WIDENING
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-E1-D §2 — nothing about WHAT is written changed", () => {
  it("the idempotency probe still runs, and is still judged before the seed decision", () => {
    const s = drafter();
    // PFR-AC2 RESTATED — the probe reads CATEGORIES rather than a count (top-up), and still fails
    // closed in the same place, which is the only thing this assertion was ever about.
    expect(s).toContain('const { data: have, error: ec } = await supabase.from("reservation_cost").select("category")');
    // A-008 COST-01 RESTATED — the probe's failure is RETURNED now instead of thrown through a
    // marked-Error factory. It fails closed in exactly the same place, which is the only thing
    // this assertion was ever about; what changed is that the refusal arrives red instead of the
    // amber "the draft may have completed" that a fail-closed guard exists to make impossible.
    const FAILS_CLOSED = 'if (ec) return { kind: "refused", message: classifyPreCheckError(ec).message };';
    expect(s).toContain(FAILS_CLOSED);
    expect(s, "the marked-Error factory is gone").not.toContain("preCheckFailure(ec)");
    expect(s.indexOf(FAILS_CLOSED)).toBeLessThan(s.indexOf("const filled ="));
    expect(s.indexOf(FAILS_CLOSED), "…and long before anything is inserted")
      .toBeLessThan(s.indexOf('.from("reservation_cost").insert(rows)'));
  });

  it("the guard still returns BEFORE the insert — a second press cannot duplicate the sheet", () => {
    const s = drafter();
    expect(s.indexOf('return { kind: "already_has_cost_lines" };'), "the guard exits first")
      .toBeLessThan(s.indexOf('.from("reservation_cost").insert(rows)'));
    // PFR-AC2 — and the top-up rule itself is what stops a duplicate now: a candidate whose
    // category is already on the reservation is dropped before the insert ever sees it.
    // REVISOR MINOR-1 RESTATED — the casts are gone because the candidates are now built by a
    // typed pure function instead of assembled as `Record<string, unknown>` inline. The rule, and
    // the fact that it runs before the insert, are what this pin owns and both are unchanged.
    expect(s).toContain("withoutFilledCategories(candidates, filled)");
  });

  it("exactly ONE insert, and the inserted row shape is untouched", () => {
    const s = drafter();
    expect([...s.matchAll(/\.insert\(/g)]).toHaveLength(1);
    // PFR-AC2 RESTATED — the hotel row's arithmetic and wording MOVED into the pure
    // lib/reservation/draftCostRows so a money screen's numbers are executed in tests rather than
    // matched as strings.
    //
    // REVISOR MINOR-1 RESTATED — and the ROW CONSTRUCTION followed it, for a sharper reason: four
    // realistic edits to the loop that used to live here (skip it under the hotel scope, wrap it in
    // the all-scope branch, read the wrong snapshot key, never push the row) produced a converted
    // booking with no cost lines and no error, and every one of them survived a source pin. They
    // are behavioural failures and are now caught behaviourally, in
    // app/quote/autoHotelCostLinesOnConversionPfrAc2.test.ts §1b.
    //
    // What this pin still owns is that the ids come from the RESERVATION the action read — not from
    // the signed-in user, which is how a drafted line lands on another office's books. That is
    // asserted here, where the action passes them, and the field names are asserted on the builder.
    expect(s, "the owner ids come from the reservation row, and the user only as author")
      .toContain("{ tenantId: r.tenant_id, officeId: r.office_id, reservationId, userId }");
    const rows = code(RAW("lib/reservation/draftCostRows.ts"));
    for (const field of ["tenant_id: owner.tenantId", "office_id: owner.officeId",
      "reservation_id: owner.reservationId", "amount, expected_amount: amount",
      "created_by: owner.userId", 'category: "hotel"', "category: serviceCostCategory(l?.cat)"]) {
      expect(rows, `${field} must still be written`).toContain(field);
    }
  });

  it("the money arithmetic is unchanged — this slice reports, it does not compute", () => {
    // PFR-AC2 RESTATED. "Byte-for-byte" described where the arithmetic lived, not what it does.
    // It now lives in draftCostRows, unchanged in behaviour and EXECUTED against real inputs in
    // autoHotelCostLinesOnConversionPfrAc2.test.ts — a stronger guarantee than a string match,
    // which is the whole reason it moved.
    // REVISOR MINOR-1 RESTATED — the service-line half made the same move, and is executed there
    // too. Both expressions are still the ones this project has always used.
    const rows = code(RAW("lib/reservation/draftCostRows.ts"));
    expect(rows).toContain("reduce((sum, n) => sum + ((Number(n.single) || 0) + (Number(n.suppl) || 0)), 0)");
    expect(rows).toContain("return Math.round(((Number(units) || 0) * (Number(price) || 0)) * 100) / 100;");
    expect(rows).toContain("const amount = hotelCostAmount(nights, i);");
    expect(drafter(), "and the action computes nothing of its own")
      .not.toMatch(/Math\.round|Number\(/);
  });

  it("no revalidate was smuggled in — the client still owns the refresh", () => {
    expect(drafter()).not.toContain("revalidatePath");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE SCREEN BRANCHES ON `kind`, AND ON NOTHING ELSE
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-E1-D §3 — the client reads the answer instead of guessing", () => {
  /** The draft handler alone. Bounded so a neighbouring cost handler cannot satisfy a pin.
   *
   *  A-008 COST-01 RESTATED — it used to fit on one line, so this sliced to the next newline. The
   *  handler is a block now, because a returned refusal has to be guarded and re-thrown before the
   *  message is built. The bound is the handler's own terminator instead. */
  const generate = () => {
    const ui = UI();
    const at = ui.indexOf("const generate = () =>");
    expect(at, "the draft handler is still named `generate`").toBeGreaterThan(-1);
    const end = ui.indexOf("}, UNCONFIRMED_COST_DRAFT);", at);
    expect(end, "…and still ends with its own unconfirmed sentence").toBeGreaterThan(at);
    return ui.slice(at, end + "}, UNCONFIRMED_COST_DRAFT);".length);
  };

  it("A-008 COST-01 RESTATED — it guards the shape, re-throws a refusal, then delegates", () => {
    // The delegation is unchanged and is still what this test owns: the SCREEN does not word any
    // of the drafter's answers. What is new sits in front of it — a total guard, so an answer this
    // screen does not recognise degrades to amber instead of being read as a decision, and a
    // browser-side re-throw for the one answer that must be RED.
    const g = generate();
    expect(g).toContain("const res = await createDefaultCostLines(r.id);");
    expect(g).toContain("if (!isDraftCostLinesResult(res)) throw new Error(UNCONFIRMED_COST_DRAFT);");
    expect(g).toContain('if (res.kind === "refused") throw asRefusal(res.message);');
    expect(g).toContain("setMsg(draftCostLinesMessage(res, COST_TABLE_VERIFY));");
    expect(g.indexOf("isDraftCostLinesResult"), "the guard runs before the kind is read")
      .toBeLessThan(g.indexOf('res.kind === "refused"'));
    expect(g.indexOf('res.kind === "refused"'), "…and the refusal leaves before any message is built")
      .toBeLessThan(g.indexOf("draftCostLinesMessage("));
    expect(UI()).toContain('import { draftCostLinesMessage, isDraftCostLinesResult } from "@/lib/reservation/draftCostLinesResult";');
  });

  it("NO count-based branching survives on the screen", () => {
    const g = generate();
    // The exact shape of the defect: `const n = await …; setMsg(n ? … : …)`.
    expect(g, "no local count variable").not.toMatch(/const\s+n\s*=/);
    expect(g, "no ternary on the drafter's answer").not.toContain("?");
    expect(g, "and neither of the two old sentences is re-worded here")
      .not.toContain("cost line(s) from the quotation");
  });

  it("the dead sentence is gone from the screen for good", () => {
    expect(UI(), "the false already-exists sentence must not survive anywhere in the component")
      .not.toContain("Cost lines already exist on this reservation.");
  });

  it("the draft still goes through the MONEY wrapper with its own unconfirmed sentence", () => {
    expect(generate()).toContain("wrapMoney(");
    expect(generate()).toContain("}, UNCONFIRMED_COST_DRAFT);");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · THE MAPPING IS EXHAUSTIVE BY CONSTRUCTION, NOT BY A DEFAULT BRANCH
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-E1-D §4 — a fourth kind must fail to compile, not fall through", () => {
  const M = () => code(RAW("lib/reservation/draftCostLinesResult.ts"));

  it("the mapping switches on kind and has NO default branch", () => {
    const m = M();
    const at = m.indexOf("export function draftCostLinesMessage(");
    expect(at).toBeGreaterThan(-1);
    const body = m.slice(at);
    expect(body).toContain("switch (result.kind) {");
    expect(body.slice(0, body.indexOf("\n}")), "a default branch would hide a future kind at runtime")
      .not.toMatch(/\bdefault\s*:/);
  });

  it("every kind has a case, and the count is the only payload", () => {
    const body = M().slice(M().indexOf("export function draftCostLinesMessage("));
    for (const k of DRAFT_COST_LINES_KINDS) expect(body).toContain(`case "${k}":`);
  });

  it("the module is PURE — nothing is imported into it, so nothing can be mocked away", () => {
    const m = M();
    expect(m, "no imports").not.toMatch(/^\s*import\s/m);
    expect(m, "no React").not.toContain("react");
    expect(m, "no I/O").not.toMatch(/fetch\(|supabase|readFileSync/);
    // Non-vacuity: the stripper must not have eaten the live code along with the prose.
    expect(m).toContain("export function draftCostLinesMessage(");
  });

  it("nothing invisible was smuggled into the new module", () => {
    const offenders = [...RAW("lib/reservation/draftCostLinesResult.ts")].filter((ch) =>
      /[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(ch) && ch !== "\n" && ch !== "\r" && ch !== "\t");
    expect(offenders.map((c) => c.codePointAt(0)?.toString(16)).join(",")).toBe("");
  });

  it("the holds twin is untouched by this slice — its contract is not collateral", () => {
    const h = code(RAW("app/reservations/holdActions.ts"));
    expect(h).toContain("export async function createDefaultHolds(reservationId: string): Promise<DraftHoldsResult> {");
    expect(h).toContain('if ((count ?? 0) > 0) return { kind: "already_has_holds" };');
  });
});
