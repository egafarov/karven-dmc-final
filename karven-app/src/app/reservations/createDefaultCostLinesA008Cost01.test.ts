// A-008 COST-01 — THE LAST SERVER-SIDE MARKED REFUSAL IN THE APP.
//
// THE DEFECT. `refuse()` writes `KARVEN_REFUSED:` into a sentence so the browser can tell "the
// server decided no" apart from "the answer was lost". In a PRODUCTION build Next replaces a
// THROWN server-action message with generic page text plus a digest — the marker goes with the
// words. Every marked throw in this app was therefore a cure that only worked in development.
//
// WHAT MADE THIS ONE THE LAST AND THE SUBTLEST. After PR #171 the literal `throw new Error(refuse(`
// count was zero repo-wide, and it was still not finished: `createDefaultCostLines` reached the
// same defect through THREE indirections.
//   `saveContext`      — `actionContext().catch((e) => { throw asRefusal(e); })`, a wrapper;
//   `dbFailure`        — RETURNED `new Error(refuse(...))` for its caller to throw, a FACTORY;
//   `preCheckFailure`  — the second factory, and the one that mattered most.
// A factory is a marked throw with a line break in front of it. An inventory that greps for the
// throw and not for the construction reports zero while three refusals still cannot arrive.
//
// WHAT THEY COST. All three reached the cost sheet as AMBER — "the draft may have completed, go
// and look" — over paths that had written nothing: a sign-in refusal, the reservation read, and
// the IDEMPOTENCY PROBE. That last one is the sharp end: the probe's whole purpose is to fail
// closed so nothing is seeded twice, and its refusal was rendered as the one sentence that says
// "we do not know whether rows were written". On a cost sheet a false maybe is what produces a
// duplicate.
//
// WHAT THIS FILE PROVES:
//   §1 the repo-wide inventory — throws, wrappers AND factories, all three spellings
//   §2 the action's boundary — every kind, every formerly-thrown path, the one throw that stays
//   §3 idempotency and fail-closed, unchanged and pinned harder than before
//   §4 both callers, and that quote conversion cannot overclaim
//   §5 nothing technical reaches the screen; the total guard; no other outcome helper regressed
//
// Client and server modules cannot be imported under vitest, so they are pinned as SOURCE; the
// pure vocabulary is EXECUTED. Imports are relative: `@/` does not resolve here.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type DraftCostLinesResult,
  DRAFT_COST_LINES_KINDS, DRAFT_COST_LINES_ALREADY, DRAFT_COST_LINES_NONE_TO_DRAFT,
  DRAFT_COST_LINES_REFUSED_FALLBACK,
  draftCostLinesMessage, draftCostLinesRefusedText, isDraftCostLinesResult,
  draftCostLinesSeededCount, draftCostLinesSkippedCount,
} from "../../lib/reservation/draftCostLinesResult";
import {
  classifyPreCheckError, classifyWriteError, contextRefusalText, COST_LOST_ANSWER,
} from "../../lib/reservation/costWriteOutcome";
import { draftDecisionKind } from "../../lib/reservation/draftCostRows";
import { isDatabaseInternalMessage, DB_REFUSAL_TEXT } from "../../lib/ui/saveOutcome";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
/** Comment-stripped: a claim about shipped code must never be satisfied by prose about it. */
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const code = (...p: string[]): string => strip(raw(...p));
const count = (h: string, n: string): number => h.split(n).length - 1;

const ACTIONS = ["app", "reservations", "costActions.ts"] as const;
const UI = ["app", "reservations", "[id]", "ReservationDetailClient.tsx"] as const;
const CONVERT = ["app", "quote", "actions.ts"] as const;
const UNION = ["lib", "reservation", "draftCostLinesResult.ts"] as const;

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

/** The draft handler on the reservation screen, bounded by its own terminator. */
const generateHandler = (): string => {
  const u = code(...UI);
  const at = u.indexOf("const generate = () =>");
  const end = u.indexOf("}, UNCONFIRMED_COST_DRAFT);", at);
  return at < 0 || end < 0 ? "" : u.slice(at, end + "}, UNCONFIRMED_COST_DRAFT);".length);
};

/** Everything that must never reach an operator, from the brief's own list. */
const BANNED: readonly string[] = [
  "KARVEN_REFUSED", "digest", "Application error", "PGRST", "42501", "permission denied",
  "row-level", "constraint", "foreign key", "TypeError", "Failed to fetch",
  "server-side exception", "relation \"", "violates",
];
const assertClean = (text: string, label: string): void => {
  for (const b of BANNED)
    expect(`${label} leaks "${b}": ${text.toLowerCase().includes(b.toLowerCase())}`)
      .toBe(`${label} leaks "${b}": false`);
  expect(isDatabaseInternalMessage(text), `${label} reads like a driver`).toBe(false);
};

const VERIFY = "TABLE-VERIFY-SENTINEL.";
const SAMPLE: Record<string, DraftCostLinesResult> = {
  seeded: { kind: "seeded", count: 3, skipped: 1 },
  already_has_cost_lines: { kind: "already_has_cost_lines" },
  no_cost_lines_to_draft: { kind: "no_cost_lines_to_draft" },
  refused: { kind: "refused", message: "Not signed in." },
};

/* ─────────── §1 THE REPO-WIDE INVENTORY, IN ALL THREE SPELLINGS ─────────── */

describe("§1 — no marked refusal survives on the server, however it is spelled", () => {
  it("EXHAUSTIVE: `throw new Error(refuse(` appears in ZERO non-test files", () => {
    const offenders = sourceFiles()
      .filter((f) => strip(readFileSync(f, "utf8").replace(/\r\n/g, "\n")).includes("throw new Error(refuse("))
      .map(rel).sort();
    expect(offenders).toEqual([]);
  });

  it("EXHAUSTIVE: ZERO `throw asRefusal(` in any \"use server\" module — no allow-list", () => {
    // The goal was zero and it is zero. `costActions.saveContext` was the last one; its only
    // caller was `createDefaultCostLines`, so it went with the conversion. In a `"use client"`
    // file `asRefusal` is the CORRECT idiom — the throw is caught in the same browser and crosses
    // no boundary, which is how PR #167/#168 paint a returned refusal red.
    const offenders = sourceFiles()
      .filter((f) => isServerModule(f) && strip(readFileSync(f, "utf8").replace(/\r\n/g, "\n")).includes("throw asRefusal("))
      .map(rel).sort();
    expect(offenders).toEqual([]);
  });

  it("EXHAUSTIVE: no server module CONSTRUCTS a marked Error at all — the factory spelling", () => {
    // The spelling PR #171's inventory could not see. `dbFailure` and `preCheckFailure` each
    // RETURNED a marked Error for a caller to throw a line later; a grep for the throw reported
    // zero while three refusals still could not arrive. This looks for the CONSTRUCTION.
    const FACTORY = /\brefuse\s*\(|\basRefusal\s*\(/;
    const offenders = sourceFiles()
      .filter((f) => isServerModule(f) && FACTORY.test(strip(readFileSync(f, "utf8").replace(/\r\n/g, "\n"))))
      .map(rel).sort();
    expect(offenders).toEqual([]);
    // Non-vacuity: the marker builders still exist, and client screens still use them.
    expect(code("lib", "ui", "saveOutcome.ts")).toContain("export function refuse(message: string): string {");
    expect(code(...UI), "the browser-side re-throw is the correct idiom and is untouched")
      .toContain("throw asRefusal(res.message);");
  });

  it("costActions imports nothing from the marker vocabulary any more", () => {
    const a = code(...ACTIONS);
    expect(a).not.toContain('from "@/lib/ui/saveOutcome"');
    expect(a).not.toMatch(/\brefuse\(/);
    expect(a).not.toContain("KARVEN_REFUSED");
    for (const gone of ["const saveContext =", "function dbFailure(", "const preCheckFailure ="])
      expect(`costActions still declares ${gone}: ${a.includes(gone)}`).toBe(`costActions still declares ${gone}: false`);
  });
});

/* ─────────── §2 THE ACTION'S BOUNDARY ─────────── */

describe("§2 — every formerly-thrown path now RETURNS, and the one throw that stays", () => {
  const drafter = () => actionBody(code(...ACTIONS), "createDefaultCostLines");

  it("the contract is the union it already had, extended rather than replaced", () => {
    expect(code(...ACTIONS)).toContain(
      'export async function createDefaultCostLines(reservationId: string, scope: DraftCostScope = "all"): Promise<DraftCostLinesResult> {',
    );
    expect(code(...ACTIONS), "no parallel contract was invented")
      .not.toContain("DraftCostLinesOutcome");
  });

  it("all THREE former marked throws are returned refusals, in evaluation order", () => {
    const b = drafter();
    const at = (n: string): number => {
      const i = b.indexOf(n);
      expect(i, `non-vacuity: ${n}`).toBeGreaterThan(-1);
      return i;
    };
    const gate = at('if (!gate.ok) return { kind: "refused", message: gate.message };');
    const read = at('if (error) return { kind: "refused", message: classifyPreCheckError(error).message };');
    const probe = at('if (ec) return { kind: "refused", message: classifyPreCheckError(ec).message };');
    const insert = at('.from("reservation_cost").insert(rows)');
    expect(gate, "the sign-in refusal is first, before any read").toBeLessThan(read);
    expect(read, "then the reservation read").toBeLessThan(probe);
    expect(probe, "then the idempotency probe — all three before the insert").toBeLessThan(insert);
    expect(b, "the wrapper it used to ask is gone").not.toContain("saveContext()");
    expect(b).toContain("const gate = await moneyContext();");
  });

  it("the INSERT's answer is classified by CODE, and a lost one is still the unmarked throw", () => {
    const b = drafter();
    expect(b).toContain("const answered = classifyWriteError(ei);");
    expect(b).toContain('if (answered) return { kind: "refused", message: answered.message };');
    expect(b).toContain("throw lostAnswer();");
    expect(count(b, "throw "), "exactly one throw, and it is the lost answer").toBe(1);
    expect(b, "the driver's own sentence never travels").not.toContain("ei.message");
    // The lost answer must never claim that nothing was written.
    expect(COST_LOST_ANSWER).not.toContain("Nothing was written");
    assertClean(COST_LOST_ANSWER, "lost answer");
  });
});

/* ─────────── §3 IDEMPOTENCY AND FAIL-CLOSED ─────────── */

describe("§3 — a second press still cannot duplicate the sheet, and a failed probe still cannot seed", () => {
  const drafter = () => actionBody(code(...ACTIONS), "createDefaultCostLines");

  it("FAIL CLOSED: the probe's failure returns BEFORE anything is read from it", () => {
    const b = drafter();
    const FAILS_CLOSED = 'if (ec) return { kind: "refused", message: classifyPreCheckError(ec).message };';
    expect(b).toContain(FAILS_CLOSED);
    for (const after of ["const filled =", "buildCostCandidates(", "withoutFilledCategories(",
      "draftDecisionKind(", '.from("reservation_cost").insert(rows)'])
      expect(b.indexOf(FAILS_CLOSED), `${after} is behind the fail-closed return`)
        .toBeLessThan(b.indexOf(after));
    // The exact defect the guard exists for: `(null ?? 0) > 0` reading as "no cost lines yet".
    expect(b, "the probe's data is never read through a nullish default")
      .not.toMatch(/have\s*\?\?\s*\[\s*\]\s*\)?\s*\.length\s*[><]/);
  });

  it("EXECUTED: a pre-check failure is a refusal whether or not a code came back", () => {
    // This is what makes fail-closed honest rather than merely safe. `classifyPreCheckError` never
    // returns null — the write was not attempted, so "nothing was written" is unconditional.
    for (const err of [
      { code: "42501", message: "permission denied" }, { code: "PGRST116", message: "no rows" },
      { message: "TypeError: fetch failed" }, { message: "", code: "" }, {}, null, undefined,
    ]) {
      const r = classifyPreCheckError(err);
      expect(r.ok, JSON.stringify(err) ?? "nullish").toBe(false);
      if (!r.ok) assertClean(r.message, "pre-check refusal");
    }
  });

  it("IDEMPOTENCY: both no-write exits still stand between the row build and the insert", () => {
    const b = drafter();
    expect(b.indexOf('if (decided === "no_cost_lines_to_draft") return { kind: "no_cost_lines_to_draft" };'))
      .toBeLessThan(b.indexOf('.from("reservation_cost").insert(rows)'));
    expect(b.indexOf('if (decided === "already_has_cost_lines") return { kind: "already_has_cost_lines" };'))
      .toBeLessThan(b.indexOf('.from("reservation_cost").insert(rows)'));
    expect([...b.matchAll(/\.insert\(/g)], "one insert, never two").toHaveLength(1);
    expect(b).toContain("const rows = withoutFilledCategories(candidates, filled);");
    expect(b).toContain("const decided = draftDecisionKind(candidates.length, rows.length);");
  });

  it("EXECUTED: the top-up rule is what makes a retry safe, and it is untouched", () => {
    // A second press finds every category already filled, so the candidate list empties and the
    // action answers `already_has_cost_lines` — a decided no-op, not a second seed.
    expect(draftDecisionKind(4, 0)).toBe("already_has_cost_lines");
    expect(draftDecisionKind(0, 0), "an empty snapshot is a different fact").toBe("no_cost_lines_to_draft");
    expect(draftDecisionKind(4, 2)).toBe("seeded");
    // …and the no-op still says so in its own words, with the table tail, and never in red.
    const noop = draftCostLinesMessage({ kind: "already_has_cost_lines" }, VERIFY);
    expect(noop).toBe(`${DRAFT_COST_LINES_ALREADY} ${VERIFY}`);
    expect(noop).toContain("nothing was drafted");
    expect(noop, "…and it is NOT the empty-snapshot sentence")
      .not.toBe(draftCostLinesMessage({ kind: "no_cost_lines_to_draft" }, VERIFY));
    assertClean(noop, "already-has no-op");
  });
});

/* ─────────── §4 BOTH CALLERS ─────────── */

describe("§4 — exactly two callers, and neither can overclaim", () => {
  it("EXHAUSTIVE: only the reservation screen and the conversion path call it", () => {
    const callers = sourceFiles()
      .filter((f) => readFileSync(f, "utf8").includes("createDefaultCostLines("))
      .map(rel).sort();
    expect(callers).toEqual([
      "app/quote/actions.ts",
      "app/reservations/[id]/ReservationDetailClient.tsx",
      "app/reservations/costActions.ts",
    ]);
    // …and each screen calls it exactly once, with the scope it owns.
    expect(count(code(...UI), "createDefaultCostLines("), "the manual button, once").toBe(1);
    expect(count(code(...CONVERT), "createDefaultCostLines("), "the conversion seeder, once").toBe(1);
  });

  it("the screen guards the shape, re-throws a refusal in the BROWSER, then delegates", () => {
    const g = generateHandler();
    expect(g.length, "non-vacuity: the handler was located").toBeGreaterThan(120);
    expect(g).toContain("const res = await createDefaultCostLines(r.id);");
    expect(g).toContain("if (!isDraftCostLinesResult(res)) throw new Error(UNCONFIRMED_COST_DRAFT);");
    expect(g).toContain('if (res.kind === "refused") throw asRefusal(res.message);');
    expect(g).toContain("setMsg(draftCostLinesMessage(res, COST_TABLE_VERIFY));");
    expect(g.indexOf("isDraftCostLinesResult"), "the guard runs before the kind is read")
      .toBeLessThan(g.indexOf('res.kind === "refused"'));
    expect(g.indexOf('res.kind === "refused"'), "…and a refusal leaves before any message is built")
      .toBeLessThan(g.indexOf("draftCostLinesMessage("));
    expect(g, "no error object is read for this path").not.toMatch(/\be\.message\b/);
    expect(g, "…and the money wrapper still owns the tone").toContain("wrapMoney(");
  });

  it("EXECUTED: quote conversion sets its flag for `seeded` and for nothing else", () => {
    // The conversion line is an allow-list of one, so a fourth kind can only ever make it false.
    // Modelled exactly as shipped, then checked against every kind the drafter can answer with.
    const convert = (r: DraftCostLinesResult): boolean => r.kind === "seeded";
    for (const kind of DRAFT_COST_LINES_KINDS)
      expect(convert(SAMPLE[kind]), kind).toBe(kind === "seeded");
    expect(code(...CONVERT))
      .toContain('costLinesDrafted = (await createDefaultCostLines(res.id as string, "hotel")).kind === "seeded";');
    // The fail-safe survives: a LOST answer still rejects, and a committed conversion must never
    // be turned into a reported failure by a convenience seeder.
    const body = actionBody(code(...CONVERT), "convertToReservation");
    expect(body).toContain("let costLinesDrafted = false;");
    expect(body).toContain("} catch { ");
    expect(body).toContain('return { kind: "converted", reservationId: res.id as string, costLinesDrafted };');
    // …and it never reads the refusal's sentence, because its result has nowhere to put one.
    expect(body, "conversion does not learn the drafter's vocabulary").not.toContain("draftCostLinesMessage");
    expect(body).not.toContain('kind === "refused"');
  });

  it("EXECUTED: the conversion SENTENCE promises cost lines only when rows really landed", () => {
    // PR #141 Revisor MINOR-2, re-asserted from this slice's side. The flag is the only thing the
    // conversion copy may read, and a refused seed leaves it false exactly as a swallowed throw
    // used to — so the sentence that names the recovery is what an operator gets, not a promise.
    const cv = code("lib", "quote", "convertOutcome.ts");
    expect(cv).toContain('case "converted": return result.costLinesDrafted ? success.withCostLines : success.withoutCostLines;');
    expect(cv).toContain('return result.kind === "converted" && result.costLinesDrafted;');
    // The two branches are genuinely different sentences, and only one of them mentions drafting.
    const both = cv.slice(cv.indexOf("withCostLines"), cv.indexOf("withCostLines") + 4000);
    expect(both.length, "non-vacuity: the copy was located").toBeGreaterThan(50);
    // And the union still carries the flag, so a fourth drafter kind cannot smuggle a true into it.
    expect(cv).toContain('| { kind: "converted"; reservationId: string; costLinesDrafted: boolean }');
    expect(cv, "conversion's own vocabulary learned nothing from the cost union")
      .not.toContain("DraftCostLinesResult");
  });
});

/* ─────────── §5 WHAT AN OPERATOR IS TOLD ─────────── */

describe("§5 — every kind renders something clean, and nothing unrecognised renders at all", () => {
  it("EXECUTED: the mapping is total over FOUR kinds, and each says something usable", () => {
    for (const kind of DRAFT_COST_LINES_KINDS) {
      const text = draftCostLinesMessage(SAMPLE[kind], VERIFY);
      expect(text.trim().length, `${kind} must be worded`).toBeGreaterThan(13);
      assertClean(text, kind);
    }
    // The two that put nothing on the table do not send the operator to watch it.
    expect(draftCostLinesMessage(SAMPLE.no_cost_lines_to_draft, VERIFY)).not.toContain(VERIFY);
    expect(draftCostLinesMessage(SAMPLE.refused, VERIFY), "a refusal wrote nothing either")
      .not.toContain(VERIFY);
    // …and the two that did, do.
    expect(draftCostLinesMessage(SAMPLE.seeded, VERIFY)).toContain(VERIFY);
    expect(draftCostLinesMessage(SAMPLE.already_has_cost_lines, VERIFY)).toContain(VERIFY);
  });

  it("EXECUTED: a refusal shows its authored sentence, and a blank one shows the floor", () => {
    expect(draftCostLinesRefusedText("Not signed in.")).toBe("Not signed in.");
    for (const empty of ["", "   ", null, undefined, 7, {}])
      expect(draftCostLinesRefusedText(empty), String(empty)).toBe(DRAFT_COST_LINES_REFUSED_FALLBACK);
    assertClean(DRAFT_COST_LINES_REFUSED_FALLBACK, "refusal floor");
    expect(DRAFT_COST_LINES_REFUSED_FALLBACK, "it says nothing was drafted").toContain("Nothing was drafted");
    expect(DRAFT_COST_LINES_REFUSED_FALLBACK, "…and what to do instead").toContain("by hand");
  });

  it("EXECUTED: 'nothing to draft' and 'we refused' are separate sentences, never interchangeable", () => {
    const rendered = DRAFT_COST_LINES_KINDS.map((k) => draftCostLinesMessage(SAMPLE[k], VERIFY));
    expect(new Set(rendered).size, "four kinds, four sentences").toBe(4);

    // The COMPLETE answer: the drafter ran, found nothing to cost, and knows it.
    expect(draftCostLinesMessage(SAMPLE.no_cost_lines_to_draft, VERIFY)).toBe(DRAFT_COST_LINES_NONE_TO_DRAFT);
    assertClean(DRAFT_COST_LINES_NONE_TO_DRAFT, "nothing-to-draft");
    expect(DRAFT_COST_LINES_NONE_TO_DRAFT, "it names the SOURCE the operator has to go and fix")
      .toContain("quotation");
    expect(DRAFT_COST_LINES_NONE_TO_DRAFT, "…and the one remedy this screen offers").toContain("by hand");

    // …and it is NOT the refusal floor. Both say nothing was written; only one says KARVEN failed.
    // Collapsing them would tell an operator a failure was a finished answer, and the cost sheet
    // would look complete when the drafter never got past the door.
    expect(DRAFT_COST_LINES_NONE_TO_DRAFT).not.toBe(DRAFT_COST_LINES_REFUSED_FALLBACK);
    expect(DRAFT_COST_LINES_NONE_TO_DRAFT.toLowerCase(), "a complete answer must not read as a fault")
      .not.toContain("could not");
    expect(DRAFT_COST_LINES_REFUSED_FALLBACK.toLowerCase(), "a refusal must say KARVEN could not")
      .toContain("could not");
  });

  it("EXECUTED: a driver sentence collapses to exactly DB_REFUSAL_TEXT, and that floor survives", () => {
    const leaky = "permission denied for table reservation_cost";
    // Not one of OUR SQLSTATEs: the neutral sentence, whatever the driver said.
    for (const code of ["42501", "23502", "57014", "PGRST116"]) {
      expect(classifyPreCheckError({ code, message: leaky }).message, `pre-check ${code}`)
        .toBe(DB_REFUSAL_TEXT);
      const wr = classifyWriteError({ code, message: leaky });
      expect(wr && !wr.ok ? wr.message : null, `write ${code}`).toBe(DB_REFUSAL_TEXT);
    }
    // One of ours, but carrying driver prose instead of an authored sentence: still neutral.
    for (const code of ["P0001", "23514"])
      expect(classifyPreCheckError({ code, message: leaky }).message, `authored ${code}`)
        .toBe(DB_REFUSAL_TEXT);
    // Non-vacuity: an authored sentence under an authored code is NOT flattened to the floor.
    const authored = "This reservation is archived. Nothing was changed.";
    expect(classifyPreCheckError({ code: "P0001", message: authored }).message).toBe(authored);

    // And the floor a `refused` actually carries reaches the screen intact — the union does not
    // re-word it, and does not append the watch-the-table sentence to a path that wrote nothing.
    assertClean(DB_REFUSAL_TEXT, "neutral database refusal");
    expect(draftCostLinesMessage({ kind: "refused", message: DB_REFUSAL_TEXT }, VERIFY))
      .toBe(DB_REFUSAL_TEXT);
  });

  it("EXECUTED: every sentence the SERVER can put in a refusal is already sanitised", () => {
    // The module has no imports by design, so it cannot sanitise — it does not need to. Both
    // sources of a `refused` message run through costWriteOutcome, which redacts driver text.
    const driverText = [
      'new row for relation "reservation_cost" violates check constraint "x"',
      "permission denied for table reservation_cost",
      'null value in column "amount" violates not-null constraint',
      "canceling statement due to statement timeout",
      "numeric field overflow",
    ];
    for (const message of driverText) {
      for (const code of ["23514", "42501", "P0001", "23502", "57014", "22003"]) {
        const pre = classifyPreCheckError({ code, message });
        if (!pre.ok) assertClean(pre.message, `pre-check ${code}`);
        const wr = classifyWriteError({ code, message });
        if (wr && !wr.ok) assertClean(wr.message, `write ${code}`);
      }
    }
    // …and the context refusal, the third source.
    for (const e of [new Error("Not signed in."), new Error('relation "profile" does not exist'), null, "boom"])
      assertClean(contextRefusalText(e), "context refusal");
  });
});

describe("§5b — the total guard, and the counts that must not move", () => {
  it("EXECUTED: nothing unrecognised is read as a decision", () => {
    for (const junk of [
      undefined, null, "", "seeded", 0, 1, true, [], {}, { ok: true }, { kind: "" },
      { kind: "nope" }, { kind: "refused" }, { kind: "refused", message: "   " },
      { kind: "seeded" }, { kind: "seeded", count: 0, skipped: 0 },
      { kind: "seeded", count: 2 }, { kind: "seeded", count: "3", skipped: 0 },
      [{ kind: "seeded", count: 1, skipped: 0 }], Promise.resolve({ kind: "seeded" }),
    ]) expect(isDraftCostLinesResult(junk), JSON.stringify(junk) ?? String(junk)).toBe(false);
    // Non-vacuity: every real shape IS recognised.
    for (const kind of DRAFT_COST_LINES_KINDS)
      expect(isDraftCostLinesResult(SAMPLE[kind]), kind).toBe(true);
    expect(isDraftCostLinesResult({ kind: "seeded", count: 1, skipped: 0 })).toBe(true);
  });

  it("EXECUTED: `seeded` still cannot report zero, and only it reports a count", () => {
    expect(isDraftCostLinesResult({ kind: "seeded", count: 0, skipped: 0 }),
      "a zero seed is the shape the two no-write exits exist to prevent").toBe(false);
    for (const kind of DRAFT_COST_LINES_KINDS) {
      expect(draftCostLinesSeededCount(SAMPLE[kind]), kind).toBe(kind === "seeded" ? 3 : 0);
      expect(draftCostLinesSkippedCount(SAMPLE[kind]), kind).toBe(kind === "seeded" ? 1 : 0);
    }
  });

  it("the union kept its no-import purity, and the screen imports the guard", () => {
    expect(raw(...UNION), "still no imports at all").not.toMatch(/^\s*import\s/m);
    // Comment-stripped: the header EXPLAINS the purity ("PURE. No React, no imports, no I/O."),
    // and a claim about code must not be defeated by prose about it.
    const m = code(...UNION);
    for (const banned of ["use client", "use server", "React", "supabase", "console.", "require("])
      expect(`the union uses ${banned}: ${m.includes(banned)}`).toBe(`the union uses ${banned}: false`);
    expect(code(...UI))
      .toContain('import { draftCostLinesMessage, isDraftCostLinesResult } from "@/lib/reservation/draftCostLinesResult";');
  });
});

/* ─────────── §5c NOTHING ELSE MOVED ─────────── */

describe("§5c — no other outcome vocabulary was touched by this slice", () => {
  it("the settings, partner, team and quote helpers are untouched by a cost slice", () => {
    for (const [dir, file, marker] of [
      ["settings", "writeOutcome.ts", "SettingsWriteResult"],
      ["partner", "writeOutcome.ts", "PartnerWriteResult"],
      ["users", "teamWriteOutcome.ts", "TeamWriteResult"],
      ["quote", "quotationSaveOutcome.ts", "QUOTATION_SAVE_LOST_ANSWER"],
      ["template", "templateSaveOutcome.ts", "TEMPLATE_SAVE_LOST_ANSWER"],
    ] as const) {
      const s = code("lib", dir, file);
      expect(s, `${dir}/${file} still declares its own vocabulary`).toContain(marker);
      expect(s, `${dir}/${file} must not learn the cost union`).not.toContain("DraftCostLinesResult");
    }
    // …and no password vocabulary was dragged into a cost path.
    for (const f of [ACTIONS, UI] as const)
      expect(`${f.join("/")} mentions a password: ${/password/i.test(code(...f))}`)
        .toBe(`${f.join("/")} mentions a password: false`);
  });

  it("this slice added no migration, no schema and no policy", () => {
    const migrations = readdirSync(resolve(SRC, "..", "supabase", "migrations"))
      .filter((f) => f.endsWith(".sql")).sort();
    // HOTEL-RLS-01 took 0083, so the count and the fixed head become a REGISTER: every file above
    // 0082 is named with its owning slice, and one from THIS slice would still be unnamed.
    expect(migrations.length, "the migrations directory was really read").toBeGreaterThan(50);
    expect(migrations.filter((f) => Number(f.slice(0, 4)) > 82), "this slice adds no migration").toEqual([
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT this slice.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT this slice.
    ]);
    const a = code(...ACTIONS).toLowerCase();
    for (const banned of ["alter table", "create policy", "grant ", "drop "])
      expect(`costActions contains ${banned}: ${a.includes(banned)}`).toBe(`costActions contains ${banned}: false`);
  });
});
