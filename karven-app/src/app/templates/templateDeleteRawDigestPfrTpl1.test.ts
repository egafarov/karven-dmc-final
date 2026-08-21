// PFR-TPL1 — THE LAST RAW PATH PR #142 NAMED, PINNED.
//
// PR #142 fixed the quotation screens and recorded two same-class debts it deliberately left
// behind. PR #143 took `setReservationStatus`. This takes `deleteTemplate`, and with it the last
// entry on that list.
//
// WHAT MADE THIS ONE THE WORST OF THE FAMILY, stated plainly so the fix is not oversold anywhere
// else. Its two neighbours in the same file — `saveTemplate` and `recalcTemplate` — already threw
// through `refuse()` and `safeDatabaseMessage()`, so their text was both MARKED as a decision and
// stripped of database internals before it left the server. `deleteTemplate` did neither: it threw
// `error.message` verbatim. And 0049 gives it a refusal the others never meet — `quotation
// .template_id` references `program_template(id)` with NO `on delete cascade`, so deleting a
// template that has been used raises SQLSTATE 23503 and a sentence naming the constraint. The
// template an operator uses most was the one that refused to go away, in Postgres's own words.
//
// Behaviour is EXECUTED in lib/template/deleteTemplateOutcome.test.ts. This file pins the two
// files no test can import: a "use server" module and a "use client" component.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  TEMPLATE_NOT_PERMITTED, TEMPLATE_ALREADY_GONE, DELETE_TEMPLATE_SENTENCES,
} from "../../lib/template/deleteTemplateOutcome";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
/** REC-1 (PR #147) — normalised at the source. A Windows working tree is CRLF even though the
 *  repository stores LF, so a needle spanning a line break would pass in CI and fail on the
 *  owner's machine if these files were read raw. */
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8").split(/\r?\n/).join("\n");
const code = (s: string) =>
  s.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

const ACT = () => code(RAW("app/quote/actions.ts"));
const CLIENT = () => code(RAW("app/templates/TemplatesClient.tsx"));
const PAGE = () => code(RAW("app/templates/page.tsx"));

/** One function's body, entered past its PARAMETER LIST so an inline object type in the parameters
 *  cannot be mistaken for the body, and closed by brace matching so an assertion about THIS
 *  function cannot be satisfied by the next one. */
const body = (src: string, signature: string): string => {
  const at = src.indexOf(signature);
  expect(at, `signature present: ${signature}`).toBeGreaterThan(-1);
  let i = src.indexOf("(", at);
  let paren = 0;
  for (; i < src.length; i++) {
    if (src[i] === "(") paren++;
    else if (src[i] === ")") { paren--; if (paren === 0) { i++; break; } }
  }
  const open = src.indexOf("{", i);
  expect(open, `body brace found for ${signature}`).toBeGreaterThan(-1);
  let depth = 0;
  for (let k = open; k < src.length; k++) {
    if (src[k] === "{") depth++;
    else if (src[k] === "}") { depth--; if (depth === 0) return src.slice(open, k + 1); }
  }
  throw new Error(`unbalanced braces after ${signature}`);
};

const del = () => body(ACT(), "export async function deleteTemplate(");
const handler = () => body(CLIENT(), "async function del(");

describe("§0 the scans are not vacuous", () => {
  it("every file loads and every extracted region really is what it claims", () => {
    expect(RAW("app/quote/actions.ts")).toContain("export async function deleteTemplate(");
    expect(RAW("app/templates/TemplatesClient.tsx")).toMatch(/^\s*["']use client["']/);
    expect(del().length, "the action body is not empty").toBeGreaterThan(200);
    expect(handler().length, "the handler body is not empty").toBeGreaterThan(200);
    // The comment stripper must really strip, or every "this file does not say X" below is a lie:
    // the header above literally contains the words it goes on to ban.
    expect(RAW("app/templates/TemplatesClient.tsx")).toContain("e.message");
    expect(CLIENT(), "…only inside a comment").not.toContain("e.message");
  });

  it("the body extractor stops at THIS function and does not run into the next one", () => {
    expect(del()).not.toContain("export async function setReservationStatus(");
    expect(del()).not.toContain("export async function recalcTemplate(");
  });
});

describe("§1 the action ANSWERS — no throw, no echoed driver text", () => {
  it("its signature returns the union, and the union is imported", () => {
    expect(ACT()).toContain("export async function deleteTemplate(id: string): Promise<DeleteTemplateOutcome> {");
    expect(ACT()).toContain('} from "@/lib/template/deleteTemplateOutcome";');
  });

  it("NOTHING in it throws, and nothing in it reads a message", () => {
    // The whole defect in three assertions. `throw` is the transport a production build erases;
    // `.message` is the door the constraint name walked through.
    expect(del(), "the transport that does not survive a production build").not.toContain("throw");
    expect(del(), "no driver sentence is read").not.toMatch(/\w+\.message/);
    expect(del(), "and none is echoed either").not.toContain("safeDatabaseMessage");
  });

  it("all four exits are returned outcomes, and the success is the LAST thing it does", () => {
    const b = del();
    expect(b).toContain("return templateDeleteRefused(TEMPLATE_NOT_PERMITTED);");
    expect(b).toContain("return deleteTemplateFailure(error);");
    expect(b).toContain("return templateDeleteRefused(TEMPLATE_ALREADY_GONE);");
    // Anchored to the end of the body: a success returned anywhere earlier would be a success
    // claimed before the delete had happened. `[\s\S]` and not `.` because the body spans lines.
    expect(b).toMatch(/safeRevalidate\("\/templates"\);\s*return templateDeleted\(\);\s*\}$/);
    // Exactly one success exit, so a mutant cannot hide behind a second copy of it.
    expect(b.match(/templateDeleted\(\)/g) ?? [], "one success exit only").toHaveLength(1);
    expect((b.match(/\breturn\b/g) ?? []).length, "four exits, no more").toBe(4);
  });

  it("NO FALSE SUCCESS: zero rows deleted is a refusal, checked before any success", () => {
    const b = del();
    expect(b).toContain('.select("id")');
    expect(b).toMatch(/if \(!data\?\.length\) return templateDeleteRefused\(TEMPLATE_ALREADY_GONE\);/);
    expect(b.indexOf("!data?.length"), "the row check precedes the success")
      .toBeLessThan(b.indexOf("return templateDeleted()"));
  });

  it("ONE sentence answers both zero-row causes — the action cannot become a probe", () => {
    // ADDENDUM / MINOR-1, the server half. The sentence itself is guarded in the module's test;
    // what is guarded here is that the ACTION never learns to tell the two causes apart. A
    // zero-row delete means either the row is gone or RLS hides another office's row, and there
    // is exactly ONE branch and ONE sentence for both. A separate existence probe — a `select`
    // before the delete, a `count`, a `maybeSingle` — would let the screen answer "it exists but
    // is not yours", which is the leak this sentence exists to prevent.
    const b = del();
    expect((b.match(/TEMPLATE_ALREADY_GONE/g) ?? []).length, "one zero-row sentence only").toBe(1);
    expect(b, "and the not-permitted sentence is NOT reused for a hidden row")
      .not.toMatch(/!data\?\.length\)[^\n]*TEMPLATE_NOT_PERMITTED/);
    expect(b, "no existence probe before the delete").not.toMatch(/\.(maybeSingle|single|count)\(/);
    // The one read it does perform is the delete's own RETURNING clause, not a lookup.
    expect((b.match(/\.select\(/g) ?? []).length, "one select, and it is the delete's own").toBe(1);
    expect(b).toMatch(/\.delete\(\)[^\n]*\.select\("id"\)/);
  });

  it("WHAT IT DELETES IS UNCHANGED — same table, same single filter, no new scope", () => {
    // This slice owns the REPORT. If it also changed the reach of the statement it would be a
    // security change wearing a bug fix's clothes, so the statement is pinned verbatim.
    expect(del()).toContain('await supabase.from("program_template").delete().eq("id", id).select("id");');
    expect(del(), "no second filter, no widened scope").not.toMatch(/\.(neq|in|or|not|gte|lte|is)\(/);
    expect(del(), "and it still revalidates exactly one path").toContain('safeRevalidate("/templates");');
    expect((del().match(/safeRevalidate\(/g) ?? []).length).toBe(1);
  });

  it("a session it cannot establish is a DECISION, not an exception", () => {
    expect(del()).toContain("const ctx = await safeActionContext();");
    expect(del()).toContain("if (!ctx) return templateDeleteRefused(TEMPLATE_NOT_PERMITTED);");
    // The bare `actionContext()` — which throws — must be gone from THIS action. It stays in the
    // rest of the file, which this slice does not own.
    expect(del(), "the throwing form is gone").not.toMatch(/await actionContext\(\)/);
  });
});

describe("§2 the screen renders the ANSWER, and never the error", () => {
  it("it reads a typed answer and reacts to it", () => {
    expect(handler()).toContain("const r = deleteTemplateReaction(await deleteTemplate(id));");
    expect(CLIENT()).toContain('from "@/lib/template/deleteTemplateOutcome"');
  });

  it("the catch does not BIND the error, let alone print it", () => {
    // Not binding it is the strongest available form of "this cannot leak": there is no name in
    // scope to print. `String(e)` was the other half of the original line.
    expect(handler(), "no error is bound").not.toMatch(/catch\s*\(/);
    expect(handler()).toContain("} catch {");
    expect(CLIENT(), "the raw read is gone from the whole component").not.toContain("e.message");
    expect(CLIENT()).not.toContain("String(e)");
    expect(CLIENT()).not.toMatch(/instanceof Error/);
  });

  it("a lost answer from the browser's own side is AMBER, never a red refusal", () => {
    expect(handler()).toContain('setMsg(TEMPLATE_DELETE_ACTION_UNCONFIRMED); setMsgTone("warn");');
  });

  it("the row disappears ONLY on a real deletion — one refresh, inside the done branch", () => {
    expect(handler()).toContain("if (r.done) { router.refresh(); return; }");
    expect((handler().match(/router\.refresh\(\)/g) ?? []).length, "exactly one refresh").toBe(1);
    // …and everything else sets the sentence and its tone TOGETHER. A refusal painted green is the
    // defect the three-tone vocabulary exists to prevent.
    expect(handler()).toContain("setMsg(r.message); setMsgTone(r.tone);");
  });

  it("the box is toned, announced, and defaults to a tone that is not green", () => {
    const c = CLIENT();
    expect(c).toContain('const [msgTone, setMsgTone] = useState<ScreenTone>("err");');
    expect(c).toContain('role={msgTone === "ok" ? "status" : "alert"}');
    expect(c).toContain('aria-live={msgTone === "ok" ? "polite" : "assertive"}');
    expect(c).toContain('border-red-300 bg-red-50 text-red-800');
    expect(c).toContain('border-amber-300 bg-amber-50 text-amber-800');
    // The neutral box every outcome used to share is gone.
    expect(c).not.toContain('className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"');
  });

  it("the native confirmation is UNCHANGED — this slice is not a dialog redesign", () => {
    expect(handler()).toContain('if (typeof window !== "undefined" && !window.confirm("Delete this template? This cannot be undone.")) return;');
  });

  it("NO raw technical text can reach this screen, in any spelling", () => {
    const c = CLIENT();
    for (const bad of ["digest", "Application error", "Server Components", "PGRST", "42501",
      "23503", "permission denied", "row-level security", "program_template",
      "quotation_template_id_fkey", "violates", "safeDatabaseMessage", "REFUSAL_MARKER"])
      expect(c, `the screen must not be able to render "${bad}"`).not.toContain(bad);
    // Every sentence it CAN show comes from the module, and the module's own test bans database
    // and framework text across all six of them.
    expect(DELETE_TEMPLATE_SENTENCES).toContain(TEMPLATE_NOT_PERMITTED);
    expect(DELETE_TEMPLATE_SENTENCES).toContain(TEMPLATE_ALREADY_GONE);
  });
});

describe("§3 the neighbours are untouched, and named rather than quietly left", () => {
  it("A-008 QUOTE-02 INVERTED — saveTemplate and recalcTemplate ANSWER now, as this pin asked", () => {
    // This pin was written POSITIVELY so that converting them later would break it instead of
    // leaving a stale claim behind. That is exactly what happened, so it is inverted rather than
    // deleted. PFR-TPL1's reasoning — "they already mark and sanitise, so they are not the same
    // debt" — was half right: marking made their text a decision on the SERVER, and A-008 then
    // proved the marker never survives the trip. They answer now.
    const save = body(ACT(), "export async function saveTemplate(");
    const recalc = body(ACT(), "export async function recalcTemplate(");
    // `body()` here starts at the opening brace, so the RETURN TYPE is asserted on the whole file.
    expect(ACT()).toContain("export async function saveTemplate(input: SaveTemplateInput): Promise<SaveResult<string>> {");
    expect(ACT()).toContain("): Promise<SaveResult<number>> {");
    for (const [name, b] of [["saveTemplate", save], ["recalcTemplate", recalc]] as const) {
      expect(b, `${name} marks nothing`).not.toMatch(/\brefuse\(/);
      expect(b, `${name} shows no driver text`).not.toContain("safeDatabaseMessage(");
      expect(b, `${name} returns its context refusal`).toContain("if (!pre.ok) return pre;");
      expect(b, `${name} returns its success`).toContain("return saved(");
      expect(b, "no bare .message throw").not.toMatch(/throw new Error\(\s*\w+\.message\s*\)/);
    }
    // THE ONE THING THAT MUST NOT HAVE BECOME A DECISION. `recalcTemplate`'s history insert runs
    // AFTER the template row is updated, so a refusal there would be a lie in the expensive
    // direction. It is still an unmarked throw, and it is still the ONLY one on that path besides
    // the lost answer.
    expect(recalc, "the after-write case stays amber").toContain("throw templateHistoryUnconfirmed();");
    expect((recalc.match(/throw /g) ?? []).length, "exactly two unmarked throws: lost answer + after-write").toBe(2);
  });

  it("the templates LIST itself is unchanged — same query, same order, same navigation", () => {
    const p = PAGE();
    expect(p).toContain('.from("program_template")');
    expect(p).toContain('.select("id, name, market, notes, countries, halal_friendly, version, snapshot, created_at")');
    expect(p).toContain('.order("name")');
    expect(p, "the snapshot still never ships to the client").toContain("const { snapshot: _omit, ...rest } = t;");
    const c = CLIENT();
    expect(c).toContain('href={`/quote?template=${t.id}`}');
    expect(c).toContain('href={`/templates/${t.id}`}');
    expect(c).toContain("No templates yet.");
    expect(c, "the delete control is still one button per row").toContain("onClick={() => del(t.id)}");
    expect(c).toContain("disabled={busy === t.id}");
  });
});

describe("§4 PR #142's debt list is now empty", () => {
  it("the action file exports the same nine actions — this slice added none", () => {
    const exported = [...ACT().matchAll(/export async function (\w+)\(/g)].map((m) => m[1]);
    expect(exported).toHaveLength(9);
    expect(exported).toContain("deleteTemplate");
  });

  it("the bare not-found sentence is gone from the whole file", () => {
    // It survived PFR-RS1 in exactly one place: this action. `recalcTemplate` raises its own
    // "Template not found or not permitted.", which is a different, marked, sanitised sentence and
    // is deliberately left alone.
    expect(ACT()).not.toContain('throw new Error("Not found or not permitted.")');
    // A-008 QUOTE-02 RESTATED — `recalcTemplate`'s own sentence is unchanged word for word; it
    // moved to lib/template/templateSaveOutcome and is RETURNED rather than thrown marked.
    expect(ACT(), "recalcTemplate's own sentence stays, as a returned decision")
      .toContain('return deny("NOT_PERMITTED", TEMPLATE_NOT_FOUND_OR_PERMITTED);');
    expect(RAW("lib/template/templateSaveOutcome.ts"), "…and it still says exactly what it said")
      .toContain('export const TEMPLATE_NOT_FOUND_OR_PERMITTED = "Template not found or not permitted.";');
  });

  it("and no action in the file still throws a bare driver message", () => {
    // The end of a five-slice line: PR #142 (quotations), #143 (reservations list), #144 (discard),
    // #145 (finalize), #146 (create), and this one. `saveTemplate`/`recalcTemplate` throw only
    // SANITISED text, which this pattern does not match.
    for (const fn of [...ACT().matchAll(/export async function (\w+)\(/g)].map((m) => m[1])) {
      const b = body(ACT(), `export async function ${fn}(`);
      expect(b, `${fn} must not throw a bare .message`).not.toMatch(/throw new Error\(\s*\w+\.message\s*\)/);
    }
  });
});
