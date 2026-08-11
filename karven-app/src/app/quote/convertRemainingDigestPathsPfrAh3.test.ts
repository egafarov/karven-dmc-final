/**
 * PFR-AH3 — the four remaining throw/digest paths in `convertToReservation`.
 *
 * PR #138 converted the two EXPECTED business refusals. Revisor accepted four older throws as
 * debt, and each could still put a Next.js failure page in front of an operator:
 *   1. `if (eq) throw new Error(eq.message);`          — the quotation read (RAW PostgREST text)
 *   2. the stop-sale sentence, authored but THROWN
 *   3. the non-23505 insert error, `er.message`        — RAW
 *   4. the "mark the quotation Won" update, `eu.message` — RAW, and the most dangerous of the four
 *
 * (4) is the one worth naming: by that line the reservation IS on the record, so reporting a
 * failure sent the operator to convert again. It is not a failed conversion at all.
 *
 * The decisions and copy are EXECUTED in lib/quote/convertOutcomeAh3.test.ts. This file pins the
 * action, which cannot be imported under the node environment.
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

/** The conversion action's body alone. */
const convert = () => {
  const q = Q();
  const at = q.indexOf("export async function convertToReservation");
  const end = q.indexOf("export interface SaveTemplateInput");
  expect(at, "the action is still exported under this name").toBeGreaterThan(-1);
  expect(end, "…and is still followed by SaveTemplateInput").toBeGreaterThan(at);
  return q.slice(at, end);
};

/* ─────────────────────────────────────────────────────────────────────────────
   1 · ALL FOUR THROWS ARE GONE, AND NO RAW DB TEXT REMAINS
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH3 §1 — the handled conversion path throws nothing", () => {
  it("the quotation read answers instead of throwing raw PostgREST text", () => {
    const b = convert();
    expect(b, "the old throw is gone").not.toContain("throw new Error(eq.message)");
    expect(b).toContain('if (eq) return { kind: "quotation_unreadable" };');
  });

  it("stop-sale answers instead of throwing its authored sentence", () => {
    const b = convert();
    expect(b).not.toContain('throw new Error("This quotation has a stop-sale night');
    expect(b).toContain('if (snapshotHasStopSale(q.snapshot)) return { kind: "stop_sale" };');
  });

  it("a non-23505 insert error answers, and is CLASSIFIED rather than guessed", () => {
    const b = convert();
    expect(b).not.toContain("throw new Error(er.message)");
    expect(b).toContain('return databaseAnswered(er.code) ? { kind: "not_created" } : { kind: "creation_unconfirmed" };');
  });

  it("the Won-update failure answers, and reports the reservation it already created", () => {
    const b = convert();
    expect(b).not.toContain("throw new Error(eu.message)");
    // PFR-AH4 RESTATED — the reservation number is now read off the `prep` object, because every
    // line that builds it moved inside the guard that turns a preparation failure into an answer
    // instead of a digest. The claim is unchanged: this path names the booking it already created.
    expect(b).toContain('return { kind: "converted_not_marked_won", code: prep.code };');
  });

  it("NO raw error message survives anywhere in the action", () => {
    const b = convert();
    for (const raw of ["throw new Error(eq.message)", "throw new Error(er.message)",
      "throw new Error(eu.message)", "throw new Error(error.message)"]) {
      expect(b, `${raw} must not survive`).not.toContain(raw);
    }
    expect(b, "and no bare .message reaches a throw")
      .not.toMatch(/throw new Error\(\s*\w+\.message\s*\)/);
  });

  it("every kind the module declares is actually reachable from the action", () => {
    const kinds = [...new Set([...convert().matchAll(/kind:\s*"([a-z_]+)"/g)].map((m) => m[1]))];
    expect(kinds.sort()).toEqual([...CONVERT_QUOTATION_KINDS].sort());
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · SEEDING ONLY ON THE REAL SUCCESS PATH
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH3 §2 — no refusal or failure reaches the hold seeder", () => {
  it("exactly ONE seeding call exists in the whole action", () => {
    expect([...convert().matchAll(/createDefaultHolds\(/g)]).toHaveLength(1);
  });

  it("every non-success answer returns BEFORE it", () => {
    const b = convert();
    const seed = b.indexOf("await createDefaultHolds(res.id as string)");
    expect(seed).toBeGreaterThan(-1);
    for (const early of [
      '{ kind: "quotation_unreadable" }', '{ kind: "stop_sale" }',
      '{ kind: "already_converted"', '{ kind: "not_convertible"',
      '{ kind: "not_created" }', '{ kind: "creation_unconfirmed" }',
      '{ kind: "converted_not_marked_won", code: prep.code }',
    ]) {
      const at = b.indexOf(early);
      expect(at, `${early} must exist`).toBeGreaterThan(-1);
      expect(at, `${early} must return before any hold is seeded`).toBeLessThan(seed);
    }
  });

  it("NIT-2 — the Won-failure path revalidates the same three routes as success", () => {
    // The reservation EXISTS on this path, so the partner page is as stale as the other two.
    const b = convert();
    const at = b.indexOf("if (eu) {");
    expect(at).toBeGreaterThan(-1);
    const block = b.slice(at, b.indexOf('return { kind: "converted_not_marked_won", code: prep.code };'));
    expect(block).toContain('revalidatePath("/quotations");');
    expect(block).toContain('revalidatePath("/reservations");');
    expect(block).toContain("if (q.partner_id) revalidatePath(`/partners/${q.partner_id}`);");
  });

  it("the Won failure returns without seeding — the success path was not reached", () => {
    const b = convert();
    const at = b.indexOf("if (eu) {");
    expect(at).toBeGreaterThan(-1);
    const block = b.slice(at, b.indexOf("}", b.indexOf('return { kind: "converted_not_marked_won", code: prep.code };')));
    expect(block, "the Won-failure block seeds nothing").not.toContain("createDefaultHolds");
    // PFR-AC2 — the same must be true of the cost drafter, and for the sharper reason: this path
    // means the reservation EXISTS but the quotation did not move to Won. Writing money rows onto
    // a booking whose own status is in doubt is exactly the ambiguity this branch reports.
    expect(block, "…and no cost lines either").not.toContain("createDefaultCostLines");
  });

  it("still exactly ONE reservation insert, and the cost drafter is called exactly once", () => {
    // PFR-AC2 INVERTED the cost half, with the owner's decision named, and kept everything this
    // test is actually for: one insert, one seeding call per seeder, and no refusal path reaching
    // either of them (proved by the position pins in the sibling tests above).
    const b = convert();
    expect([...b.matchAll(/from\("reservation"\)\.insert/g)]).toHaveLength(1);
    expect(`seeds cost lines: ${Q().includes("createDefaultCostLines")}`).toBe("seeds cost lines: true");
    expect([...b.matchAll(/createDefaultCostLines\(/g)], "exactly one cost seeding call").toHaveLength(1);
    expect(b).toContain('await createDefaultCostLines(res.id as string, "hotel")');
    expect(Q(), "conversion still writes no cost row itself").not.toContain('from("reservation_cost")');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · PR #137 AND PR #138 BEHAVIOUR IS PRESERVED
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH3 §3 — nothing earlier was traded away", () => {
  it("PR #137: normal conversion still auto-seeds holds through the SHARED seeder", () => {
    const b = convert();
    expect(b).toContain("try { await createDefaultHolds(res.id as string); } catch {");
    expect(Q()).toContain('import { createDefaultHolds } from "../reservations/holdActions";');
    expect(Q(), "no second copy of the stay-date derivation").not.toContain("seedStayDates");
    expect(Q(), "no second copy of the release-date anchor").not.toContain("resolveCreateReleaseDate");
    expect(Q(), "conversion never writes a hold row itself").not.toContain('from("reservation_hold")');
  });

  it("PR #137: success still reports the created reservation", () => {
    // REVISOR MINOR-2 RESTATED — `costLinesDrafted` joined the same answer. The reservation id is
    // still reported from the insert, which is what this pin owns.
    expect(convert()).toContain('return { kind: "converted", reservationId: res.id as string, costLinesDrafted };');
  });

  it("PR #138: the stale-tab duplicate still answers already_converted, before the insert", () => {
    const b = convert();
    expect(b).toContain('if ((q.status as QuotationStatus) === "won") {');
    expect(b).toContain('return { kind: "already_converted", code: (existing?.code as string | null) ?? null };');
    expect(b.indexOf('return { kind: "already_converted"'))
      .toBeLessThan(b.indexOf('from("reservation").insert'));
  });

  it("PR #138: the 23505 race still answers already_converted, and the index still guards it", () => {
    const b = convert();
    expect(b).toContain('if (er.code === "23505") {');
    const at = b.indexOf('if (er.code === "23505") {');
    expect(b.slice(at, at + 400)).toContain('return { kind: "already_converted"');
  });

  it("PR #138: the Lost refusal is unchanged", () => {
    expect(convert()).toContain('return { kind: "not_convertible", status: String(q.status) };');
  });

  it("the quotation is still marked Won by the same guarded update", () => {
    expect(convert()).toContain('.eq("id", q.id).neq("status", "won");');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · THE MAPPING STAYS EXHAUSTIVE BY CONSTRUCTION
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-AH3 §4 — a new kind must fail to compile, not be swallowed", () => {
  const M = () => code(RAW("lib/quote/convertOutcome.ts"));

  it("the mapping switches on kind and has NO default branch", () => {
    const m = M();
    const at = m.indexOf("export function convertQuotationMessage(");
    expect(at).toBeGreaterThan(-1);
    const body = m.slice(at, m.indexOf("\n}", at));
    expect(body).toContain("switch (result.kind) {");
    expect(body, "a default branch would swallow a future case at runtime").not.toMatch(/\bdefault\s*:/);
  });

  it("every kind has its own case", () => {
    const body = M().slice(M().indexOf("export function convertQuotationMessage("));
    for (const k of CONVERT_QUOTATION_KINDS) expect(body).toContain(`case "${k}":`);
  });

  it("the module is still PURE — nothing can be mocked away from it", () => {
    const m = M();
    // PFR-AH4 RESTATED, and the claim is stronger than the old wording, not weaker. "No imports"
    // was a proxy for what this pin actually guards: nothing in this module can be stubbed, mocked
    // or made to reach a database, so the sentences an operator reads cannot be swapped at runtime.
    // The single import added here is TYPE-ONLY (`import { type … }`) and is erased at compile
    // time — it emits no require, no binding and no runtime edge. So the pin now asserts exactly
    // that: no VALUE import may appear, in any form.
    expect(m, "no value imports").not.toMatch(/^\s*import\s+(?!\{\s*type\s)/m);
    expect(m, "…and the one type-only import is the shared tone vocabulary")
      .toContain('import { type ScreenMessage, type ScreenTone } from "../ui/saveOutcome";');
    expect([...m.matchAll(/^\s*import\s/gm)], "exactly one import line, and it is that one").toHaveLength(1);
    expect(m, "no React").not.toContain("react");
    expect(m, "no I/O").not.toMatch(/fetch\(|supabase|readFileSync/);
    expect(m).toContain("export function convertQuotationMessage(");
  });

  it("nothing invisible in the files this slice touched or added", () => {
    for (const f of ["lib/quote/convertOutcome.ts", "lib/quote/convertOutcomeAh3.test.ts",
      "app/quote/convertRemainingDigestPathsPfrAh3.test.ts"]) {
      const offenders = [...RAW(f)].filter((ch) =>
        /[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(ch) && ch !== "\n" && ch !== "\r" && ch !== "\t");
      expect(offenders.map((c) => c.codePointAt(0)?.toString(16)).join(","), f).toBe("");
    }
  });
});
