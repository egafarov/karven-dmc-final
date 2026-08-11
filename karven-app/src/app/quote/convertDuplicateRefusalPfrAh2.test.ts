/**
 * PFR-AH2 — the duplicate-conversion refusal reaches the operator as a sentence, not a digest.
 *
 * PRODUCTION SMOKE, 2026-08-10. Converting an already-converted quotation from a stale tab did the
 * right thing to the DATA — no second reservation, no duplicate holds — and then reported it with a
 * raw Next.js error page carrying a `digest`. The write was safe; the REPORT was framework text.
 *
 * ROOT CAUSE, verified in source rather than assumed. Two guards can reach this state and BOTH used
 * to throw. The stale tab hits the FIRST one — `canConvert(q.status)` is false once the quotation is
 * Won — and never reaches the 23505 branch at all; 23505 is the genuine two-tabs-at-once race. A
 * sentence thrown from a server action is replaced by Next in a production build, which is why
 * `refuse()` cannot fix this: the marker never arrives. holdActions recorded the same lesson in
 * A-008, and PFR-E1-C/D applied the cure to the two seeders — RETURN the outcome.
 *
 * The decision and the copy are EXECUTED in lib/quote/convertOutcome.test.ts. This file pins the
 * two ends that cannot be imported: the server action and the quotations screen.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONVERT_QUOTATION_KINDS } from "../../lib/quote/convertOutcome";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, ...p.split("/")), "utf8");
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*")
    && !l.trim().startsWith("/*") && !l.trim().startsWith("{/*")).join("\n");
const Q = () => code(RAW("app/quote/actions.ts"));
const UI = () => code(RAW("app/quotations/QuotationsClient.tsx"));

/** The conversion action's body alone, so a pin cannot be satisfied by a neighbouring action. */
const convert = () => {
  const q = Q();
  const at = q.indexOf("export async function convertToReservation");
  const end = q.indexOf("export interface SaveTemplateInput");
  expect(at, "the action is still exported under this name").toBeGreaterThan(-1);
  expect(end, "…and is still followed by SaveTemplateInput").toBeGreaterThan(at);
  return q.slice(at, end);
};

/* ─────────────────────────────────────────────────────────────────────────────
   1 · EXPECTED REFUSALS ARE RETURNED, NEVER THROWN
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH2 §1 — the action answers instead of throwing", () => {
  it("the signature carries the discriminated result, not a bare id", () => {
    expect(Q()).toContain("export async function convertToReservation(quotationId: string, picks?: Record<number, number>, tierIndex?: number | null): Promise<ConvertQuotationResult> {");
    // PFR-AH3 added the VALUE `databaseAnswered` to this import when it widened the union; the
    // half this pin owns — that the TYPE comes from the shared module — is unchanged.
    expect(Q(), "and the type comes from the shared module")
      .toMatch(/import \{ type ConvertQuotationResult[^}]*\} from "@\/lib\/quote\/convertOutcome";/);
  });

  it("the STALE-TAB guard returns already_converted — this is the branch production hit", () => {
    const b = convert();
    expect(b).toContain('if ((q.status as QuotationStatus) === "won") {');
    expect(b).toContain('return { kind: "already_converted", code: (existing?.code as string | null) ?? null };');
  });

  it("the old thrown sentence is gone from the action", () => {
    const b = convert();
    expect(b, "the status guard no longer throws").not.toContain("throw new Error(`Cannot convert a '${q.status}' quotation.`)");
    expect(b, "and neither does the duplicate branch")
      .not.toContain('throw new Error("This quotation has already been converted to a reservation.");');
  });

  it("a non-convertible quotation is its own answer, not the duplicate one", () => {
    expect(convert()).toContain('return { kind: "not_convertible", status: String(q.status) };');
  });

  it("the 23505 race answers the SAME way — one decision, one sentence", () => {
    const b = convert();
    expect(b).toContain('if (er.code === "23505") {');
    const at = b.indexOf('if (er.code === "23505") {');
    expect(b.slice(at, at + 400)).toContain('return { kind: "already_converted"');
  });

  it("the three answers are exactly the three kinds, and no fourth crept in", () => {
    const kinds = [...convert().matchAll(/kind:\s*"([a-z_]+)"/g)].map((m) => m[1]);
    expect([...new Set(kinds)].sort()).toEqual([...CONVERT_QUOTATION_KINDS].sort());
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE DATA BEHAVIOUR IS EXACTLY WHAT IT WAS
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH2 §2 — nothing about what is WRITTEN changed", () => {
  it("a refusal returns BEFORE the reservation insert — no second reservation", () => {
    const b = convert();
    const statusGuard = b.indexOf('return { kind: "already_converted"');
    const insert = b.indexOf('from("reservation").insert');
    expect(statusGuard).toBeGreaterThan(-1);
    expect(insert).toBeGreaterThan(-1);
    expect(statusGuard, "the stale-tab exit is above the insert").toBeLessThan(insert);
  });

  it("the unique index is still the thing that makes a second insert impossible", () => {
    expect(convert(), "the 23505 branch is still handled").toContain('er.code === "23505"');
  });

  it("a refusal returns BEFORE the hold seeder — no duplicate holds", () => {
    const b = convert();
    // The ordering pin alone was NOT enough, and the mutation gate proved it: a mutant that added a
    // SECOND seeding call on the refusal path survived, because this indexOf names the success
    // call's exact argument and simply looked past the new one. Counting is what closes it — the
    // action may seed exactly once, and only after the refusals have already returned.
    expect([...b.matchAll(/createDefaultHolds\(/g)], "exactly one seeding call in the whole action")
      .toHaveLength(1);
    expect(b.indexOf('return { kind: "already_converted"'))
      .toBeLessThan(b.indexOf("await createDefaultHolds(res.id as string)"));
  });

  it("exactly ONE reservation insert exists in the action", () => {
    expect([...convert().matchAll(/from\("reservation"\)\.insert/g)]).toHaveLength(1);
  });

  it("the two refusal reads are reads — they select a code and write nothing", () => {
    const b = convert();
    const reads = [...b.matchAll(/from\("reservation"\)\s*\n?\s*\.select\("code"\)/g)];
    expect(reads.length, "one for the status guard, one for the 23505 race").toBe(2);
    expect(b, "and they use maybeSingle so hidden rows do not error").toContain('.eq("quotation_id", quotationId).maybeSingle();');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE FIRST CONVERSION AND PR #137 ARE UNTOUCHED
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH2 §3 — normal conversion still does everything it did", () => {
  it("it still creates the reservation and still returns it", () => {
    // REVISOR MINOR-2 RESTATED — the answer gained `costLinesDrafted` so the screen can stop
    // promising rows a fail-safe, RLS-gated step may not have written. The reservation id this
    // pin is actually about is unchanged, and still comes from the insert.
    expect(convert()).toContain('return { kind: "converted", reservationId: res.id as string, costLinesDrafted };');
  });
  it("PR #137 auto-hold seeding still runs, still through the shared seeder", () => {
    const b = convert();
    expect(b).toContain("try { await createDefaultHolds(res.id as string); } catch {");
    expect(Q()).toContain('import { createDefaultHolds } from "../reservations/holdActions";');
  });
  it("the quotation still becomes Won, and the race guard on that update stands", () => {
    expect(convert()).toContain('.eq("id", q.id).neq("status", "won");');
  });
  it("PR #137 guards hold: no direct hold write, no second copy of the date rules", () => {
    const q = Q();
    expect(q, "conversion never writes a hold row itself").not.toContain('from("reservation_hold")');
    expect(q, "no second copy of the stay-date derivation").not.toContain("seedStayDates");
    expect(q, "no second copy of the release-date anchor").not.toContain("resolveCreateReleaseDate");
  });
  it("cost lines are drafted now — hotel only, through the shared drafter", () => {
    // INVERTED BY PFR-AC2 (owner decision, 2026-08-11). "That remains a later slice" was a scope
    // fence for PFR-AH2, not a permanent rule, and the later slice has shipped. What this test
    // still guards is unchanged: conversion delegates and never grows money logic of its own.
    const q = Q();
    expect(`quote seeds cost lines: ${q.includes("createDefaultCostLines")}`).toBe("quote seeds cost lines: true");
    expect(q).toContain('await createDefaultCostLines(res.id as string, "hotel")');
    expect(q, "conversion still writes no cost row itself").not.toContain('from("reservation_cost")');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · THE SCREEN RENDERS THE AUTHORED SENTENCE
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH2 §4 — the quotations list shows the refusal in its message area", () => {
  it("the convert button maps the answer through the total mapping", () => {
    // PFR-AH4 RESTATED — the mapping is still total and still the only thing between the action's
    // answer and the operator, but it now hands back the TONE with the sentence. Before this, all
    // eleven answers rendered in one neutral box: "already converted, nothing new was created"
    // looked exactly like a successful conversion.
    expect(UI()).toContain("convertQuotationScreenMessage(await convertToReservation(r.id, asRecord, tierIndex), CONVERT_SUCCESS)");
    expect(UI()).toContain("import { convertQuotationScreenMessage,");
  });
  it("`run` prints what the action decided, and never reads the error object", () => {
    const u = UI();
    // PFR-AH4 RESTATED, and this is the pin that changed the most, because the line it guarded was
    // the defect. `run` used to end `catch (e) { setMsg(e.message) }` — the one door through which
    // PostgREST text, the developer transition sentence and Next's production digest all reached
    // this screen. The catch no longer touches the error at all, and the success/refusal split is
    // decided by a pure function that tests execute rather than by a truthiness check on a string.
    expect(u).toContain("const shown = quotationActionScreenMessage(await fn(), okMsg);");
    expect(u).toContain("setMsg(shown.text); setMsgTone(shown.tone);");
    expect(u, "the catch prints an AUTHORED sentence, not the error")
      .toContain("setMsg(QUOTATION_ACTION_UNCONFIRMED); setMsgTone(\"warn\");");
    expect(u, "and nothing on this screen reads a message off an error again")
      .not.toMatch(/e instanceof Error \? e\.message/);
    expect(u, "…in any spelling").not.toMatch(/catch\s*\(\s*e\s*\)/);
    expect(u, "the message area is the same one every other button uses").toContain("const [msg, setMsg] = useState<string | null>(null);");
  });
  it("the success wording is still owned by this screen, in one place", () => {
    // PFR-AC2 RESTATED — the sentence gained the cost lines the same conversion now drafts.
    // REVISOR MINOR-2 RESTATED — and became a PAIR, because one sentence could not be true in both
    // branches: money RLS can refuse the cost lines on a booking whose holds were created fine.
    // What this test owns is unchanged: the wording lives on THIS screen, in one place, and is
    // passed into the outcome mapping rather than copied into lib.
    const u = UI();
    expect(u).toContain("const CONVERT_SUCCESS: ConvertSuccessText = {");
    expect(u).toContain('withCostLines: "Converted → reservation created (Won). Its hotel cost lines were drafted from the quotation — open the reservation to check them, and its hotel holds.",');
    expect(u).toContain('withoutCostLines: "Converted → reservation created (Won). Its cost lines were not drafted — open the reservation, check its hotel holds, then use the Draft from quotation button on the cost table. If it will not draft them, ask Finance, Master or Admin.",');
    expect(u, "the type comes from the shared module — lib still owns the shape, the screen the words")
      .toContain('import { convertQuotationScreenMessage, type ConvertSuccessText } from "@/lib/quote/convertOutcome";');
  });
  it("no forbidden technical text is authored anywhere on this screen", () => {
    const u = UI().toLowerCase();
    for (const bad of ["digest", "application error", "pgrst", "42501", "row-level security", "permission denied"])
      expect(u, `the quotations screen must not author "${bad}"`).not.toContain(bad);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · NOTHING INVISIBLE IN THE FILES THIS SLICE ADDED
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH2 §5 — the new files are clean text", () => {
  // Caught for real: a stray NUL byte reached convertOutcome.test.ts on the first write of this
  // slice — vitest parsed it happily and git quietly marked the file BINARY, which is how an
  // unreviewable diff gets committed. Bytes, not characters, because that is the level it hid at.
  it.each([
    "lib/quote/convertOutcome.ts",
    "lib/quote/convertOutcome.test.ts",
    "app/quote/convertDuplicateRefusalPfrAh2.test.ts",
  ])("%s carries no control or invisible characters", (f) => {
    const offenders = [...RAW(f)].filter((ch) =>
      /[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(ch) && ch !== "\n" && ch !== "\r" && ch !== "\t");
    expect(offenders.map((c) => c.codePointAt(0)?.toString(16)).join(",")).toBe("");
  });
});
