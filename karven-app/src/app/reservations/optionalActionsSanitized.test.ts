// OPTIONAL ACTIONS — operator-safe failure text.
//
// The one rule: no Postgres, PostgREST or Supabase text may leave optionalActions.ts, in any
// Error, on any path. Not because it is on screen today — all three actions go through
// `wrapMoney`, which substitutes its own amber sentence — but because the raw text was sitting
// INSIDE the thrown Error, one re-wire to the plain `wrap` (which prints `e.message`) away from
// being on screen with table and column names in it.
//
// DENY BY DEFAULT is exact here rather than a judgement call: migrations 0027 and 0047 define
// optional_tour and the optional catalogues and neither contains a single `raise`, so there are no
// authored database sentences to preserve. Anything in a Supabase `error` is machine text. It goes.
// This test reads the migrations rather than trusting that sentence.
//
// WHAT THIS SLICE DELIBERATELY DOES NOT DO: mark these as refusals. `d1aOptionalsLandmarks.test.ts`
// pins `not.toContain("KARVEN_REFUSED")` twice, recording the owner's 2026-07-30 addendum that the
// production smoke could not get a thrown-Error marker through to a browser. Amber-by-construction
// is the safe state; this slice keeps it and the assertions below hold it in place.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// Relative, not "@/…": vitest.config.ts sets no path alias, and this file is a test, not app code.
import { classifySaveError, isDatabaseInternalMessage } from "../../lib/ui/saveOutcome";

const SRC = join(process.cwd(), "src");
const actions = readFileSync(join(SRC, "app", "reservations", "optionalActions.ts"), "utf8");
const mig = (f: string) => readFileSync(join(process.cwd(), "supabase", "migrations", f), "utf8");

/** optionalActions.ts with its comments removed.
 *
 *  The forbidden-shape scans below must read CODE, not prose. The first draft failed on the
 *  module's own documentation: the comment recording what this slice replaced necessarily contains
 *  the string `error.message`. A guard that punishes a file for writing down the rule it follows
 *  teaches people to delete the explanation, which is the opposite of what it is for.
 *  (The separate D1-A marker guard is a plain whole-source scan that this test cannot relax — so
 *  optionalActions.ts keeps the marker's spelling out of its comments instead.) */
const code = actions
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .split(/\r?\n/)
  .filter((l) => !l.trim().startsWith("//"))
  .join("\n");

/** The exported-free string constants this module throws, read out of the source. */
function constant(name: string): string {
  const m = actions.match(new RegExp(`const ${name} =\\s*\\n?\\s*"([^"]+)";`));
  expect(m, `${name} must exist as a literal in optionalActions.ts`).toBeTruthy();
  return m![1];
}
const SAVE_FAILED = constant("OPTIONAL_SAVE_FAILED");
const NOT_FOUND = constant("NOT_FOUND_OR_NOT_PERMITTED");

describe("optional actions — a database error never leaves the module", () => {
  it("no throw carries a Supabase error message any more", () => {
    // The exact shape that used to be here, four times over.
    for (const raw of ["error.message", "ei.message", "new Error(error", "new Error(ei"])
      expect(code, `optionalActions.ts must not throw ${raw}`).not.toContain(raw);
    // every `if (error)` / `if (ei)` branch goes through the one sanitiser
    const branches = code.match(/if \((?:error|ei)\) throw [^;]+;/g) ?? [];
    expect(branches.length, "expected the four database-error branches").toBe(4);
    for (const b of branches) expect(b, `unsanitised branch: ${b}`).toContain("dbFailure()");
  });

  it("the sanitiser drops the error object entirely — nothing to sniff, nothing to leak", () => {
    // Deny by default. A message allow-list can only ever name the leaks somebody thought of.
    expect(actions).toContain("const dbFailure = (): Error => new Error(OPTIONAL_SAVE_FAILED);");
    expect(dbFailureTakesNoArgument()).toBe(true);
  });
  function dbFailureTakesNoArgument(): boolean {
    return /const dbFailure = \(\)/.test(actions);
  }

  it("deny-by-default is justified: the optional migrations raise NOTHING", () => {
    // If a future migration DOES author a sentence for optional_tour, this fails and the rule
    // above has to be revisited on purpose rather than silently swallowing a real instruction.
    for (const f of ["0027_optional_tour.sql", "0047_optionals_extra_catalogues.sql"])
      expect(mig(f).toLowerCase(), `${f} now raises — re-read the deny-by-default rule`).not.toContain("raise");
  });
});

describe("optional actions — the sentences an operator can end up reading", () => {
  it("neither sentence contains database internals", () => {
    for (const s of [SAVE_FAILED, NOT_FOUND]) {
      expect(isDatabaseInternalMessage(s), `internal-looking sentence: ${s}`).toBe(false);
      for (const leak of ["optional_tour", "reservation_cost", "tenant_id", "office_id", "policy", "constraint", "relation", "PGRST", "pgrst", "SQLSTATE", "supabase"])
        expect(s, `${leak} must not appear in an operator sentence`).not.toContain(leak);
    }
  });

  it("neither sentence claims that nothing was written", () => {
    // This block is amber-by-construction and cannot go red, so an Error asserting certainty would
    // sit under an amber banner saying the opposite. Same discipline as the CC-26 lost-answer text.
    for (const s of [SAVE_FAILED, NOT_FOUND]) {
      const low = s.toLowerCase();
      for (const lie of ["nothing was written", "nothing was saved", "no data was", "was not saved", "safe to retry", "try again safely"])
        expect(low, `must not promise "${lie}": ${s}`).not.toContain(lie);
    }
  });

  it("the amber sentence says it could not CONFIRM the change, never that it failed to complete it", () => {
    // Review's wording fix, pinned as the rule rather than the phrase. "Could not complete" tells
    // the operator the change did not happen — which is exactly what this path cannot know. Every
    // failure here is amber precisely because the write MAY ALREADY HAVE LANDED, so the sentence
    // has to leave that open and send them to look. Anything in the first list closes it.
    const low = SAVE_FAILED.toLowerCase();
    for (const closed of [
      "could not complete",
      "could not save",
      "did not save",
      "was not completed",
      "failed to save",
      "failed to complete",
    ]) expect(low, `"${closed}" reports a failure this path cannot prove: ${SAVE_FAILED}`).not.toContain(closed);
    expect(low, "it must say what it actually knows — that it could not confirm").toContain("could not confirm");
    // …and the uncertainty is only useful with the instruction that follows it.
    expect(low).toContain("before trying again");
  });

  it("both sentences tell the operator to go and look before repeating the action", () => {
    for (const s of [SAVE_FAILED, NOT_FOUND]) expect(s.toLowerCase()).toContain("reload the page");
    expect(SAVE_FAILED.toLowerCase(), "the save sentence names where to look").toContain("optional tours list");
  });

  it("the not-found sentence stays short and names BOTH actions it is thrown for", () => {
    expect(NOT_FOUND.length, "a last-chance sentence nobody reads is not actionable").toBeLessThan(160);
    expect(NOT_FOUND.toLowerCase()).toContain("role");
    // Thrown by updateOptional AND deleteOptional. "may not change it" reads as editing only, so an
    // operator who pressed ✕ would not recognise their own action in it.
    expect(NOT_FOUND.toLowerCase(), "it must cover the delete path too").toContain("edit or remove");
  });
});

describe("optional actions — every failure still classifies as UNCONFIRMED (amber)", () => {
  it("the sanitised database sentence is unmarked, so the screen stays amber", () => {
    expect(classifySaveError(new Error(SAVE_FAILED))).toBe("unconfirmed");
  });

  it("the authored not-found sentence is unmarked too — amber by construction", () => {
    expect(classifySaveError(new Error(NOT_FOUND))).toBe("unconfirmed");
  });

  it("an unknown / masked exception is still amber", () => {
    // What Next hands the browser in production: a generic sentence plus a digest.
    const masked = Object.assign(new Error("An error occurred in the Server Components render."), { digest: "1234567890" });
    expect(classifySaveError(masked)).toBe("unconfirmed");
    expect(classifySaveError(new Error(""))).toBe("unconfirmed");
    expect(classifySaveError(undefined)).toBe("unconfirmed");
  });

  it("the refusal marker is still absent — the owner addendum this slice must not overturn", () => {
    // Whole source, not just code: this mirrors the D1-A guard, which scans the file verbatim, so
    // the marker must not appear even in a comment explaining why it is absent.
    expect(actions, "marking these would promise a red the app has never delivered").not.toContain("KARVEN_REFUSED");
    // Code only: the module documents WHY it avoids the shared sentence, and may name it in prose.
    expect(code, "that shared sentence opens 'Nothing was written.' and must not be used here")
      .not.toContain("DB_REFUSAL_TEXT");
  });
});

describe("optional actions — the UI path shows none of this", () => {
  const ui = readFileSync(join(SRC, "app", "reservations", "[id]", "ReservationDetailClient.tsx"), "utf8");

  it("all three optional calls stay on the money wrapper, which substitutes its own wording", () => {
    // If one of these moved to plain `wrap`, the sentences above would print verbatim — safe now,
    // but it would also print any FUTURE unsanitised throw added to the module.
    expect(ui).toContain("}, UNCONFIRMED_OPTIONAL_ADD); };");
    expect(ui).toContain("wrapMoney(() => updateOptional(id, r.id, patch), UNCONFIRMED_OPTIONAL_EDIT, true);");
    expect(ui).toContain("() => deleteOptional(o.id, r.id), UNCONFIRMED_OPTIONAL_DELETE)");
    for (const regression of ["wrap(() => updateOptional", "wrap(() => deleteOptional", "wrap(async () => { await addOptional"])
      expect(ui, `${regression} would print the server sentence raw`).not.toContain(regression);
  });

  it("no optional sentence from the server is duplicated into the client", () => {
    // The screen must keep its own amber wording rather than mirroring server text that can drift.
    expect(ui).not.toContain(SAVE_FAILED);
    expect(ui).not.toContain(NOT_FOUND);
  });
});
