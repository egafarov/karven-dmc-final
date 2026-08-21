// A-008 QUOTE-02 — the quote builder's TEMPLATE save and recalculate, EXECUTED.
//
// THE LAST TWO A-008 THROWS IN THE APP. PR #168 converted the quotation saves and named these as
// QUOTE-02's; this file is that slice's proof, and with it `app/quote/actions.ts` has no thrown
// decision left anywhere.
//
// THREE THINGS ARE PROVEN HERE, and the third is the one this slice was held back for:
//
//   1. TRANSPORT. Both actions RETURN their decisions. Thrown, they were replaced by Next in a
//      production build with generic page text plus a `digest`, so a blank template name, a
//      template that is not yours, and an expired session all reached the operator as AMBER —
//      "it may already exist, go and check" — over paths that wrote nothing at all.
//
//   2. THE DATABASE SAYS NOTHING. Re-derived per path, as PR #167 requires. Neither
//      `program_template` nor `program_template_version` has a single trigger, so no
//      KARVEN-authored sentence can arrive here — only PostgreSQL's own constraint and
//      row-level-security text. Nothing is admitted.
//
//   3. THE AFTER-WRITE CASE STAYS AMBER. `recalcTemplate` writes twice. By the time the history
//      insert can fail, the recalculation IS on the record — so calling it a refusal would be a
//      lie in the expensive direction, and the operator would recalculate again and get a THIRD
//      version. It is still an unmarked throw, and this file proves it reads amber and that no
//      code path can turn it into a red "nothing was written".
//
// It also carries the PR #168 Revisor's MINOR: the version-chain ROOT derivation, which was
// correct in the code and pinned nowhere, so mutating it stayed green.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  TEMPLATE_NAME_REQUIRED, TEMPLATE_NOT_FOUND_OR_PERMITTED, TEMPLATE_SOURCE_UNREADABLE,
  TEMPLATE_SAVE_REFUSED, TEMPLATE_SAVE_LOST_ANSWER, TEMPLATE_HISTORY_UNCONFIRMED,
  TEMPLATE_CONTEXT_REFUSED_FALLBACK, TEMPLATE_SAVE_MESSAGES,
  checkTemplateName, templateContextRefusalText, templateDatabaseText, classifyTemplateSaveError,
} from "../../lib/template/templateSaveOutcome";
import {
  DB_REFUSAL_TEXT, classifySaveError, refusalMessage, asRefusal, safeDatabaseMessage,
  isDatabaseInternalMessage, UNCONFIRMED_TEMPLATE_SAVE, UNCONFIRMED_QUOTATION_SAVE,
} from "../../lib/ui/saveOutcome";
import { isSaveResult, saved, deny } from "../../lib/ui/saveResult";

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW = (rel: string) => readFileSync(resolve(HERE, rel), "utf8").split(/\r?\n/).join("\n");
/** Guards must read CODE, never the prose that explains it. */
const code = (s: string) =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));

const actions = code(RAW("./actions.ts"));
const builder = code(RAW("./QuoteClient.tsx"));
const outcome = code(RAW("../../lib/template/templateSaveOutcome.ts"));
const mig0023 = RAW("../../../supabase/migrations/0023_program_template.sql");
const mig0049 = RAW("../../../supabase/migrations/0049_tour_library_capture.sql");

/** One exported action's source, declaration included, up to the next one. */
const actionBody = (fn: string): string => {
  const from = actions.indexOf(`export async function ${fn}(`);
  expect(from, `${fn} exists`).toBeGreaterThan(-1);
  const next = actions.indexOf("\nexport async function ", from + 1);
  return actions.slice(from, next < 0 ? actions.length : next);
};

describe("the instruments are not vacuous", () => {
  it("every source is found and is what it claims to be", () => {
    expect(RAW("./actions.ts")).toMatch(/^\s*["']use server["']/);
    expect(RAW("./QuoteClient.tsx")).toMatch(/^\s*["']use client["']/);
    expect(actionBody("saveTemplate").length).toBeGreaterThan(700);
    expect(actionBody("recalcTemplate").length).toBeGreaterThan(900);
    expect(outcome.length).toBeGreaterThan(1200);
    expect(RAW("./actions.ts").length, "comment stripping really ran")
      .toBeGreaterThan(actions.length + 2000);
  });

  it("the two migrations this file reasons about are the ones that declare the tables", () => {
    expect(mig0023).toContain("create table if not exists public.program_template (");
    expect(mig0049).toContain("create table if not exists public.program_template_version (");
  });
});

describe("EXECUTED — the database has nothing to say here, and it is DERIVED not assumed", () => {
  it("NEITHER template table has a trigger, in any migration", () => {
    // The whole derivation in one assertion. A trigger is the only way KARVEN-authored prose can
    // reach a caller from a table, so no trigger means no authored prose — nothing to allow-list.
    // Read across every migration rather than the two that declare the tables, because a trigger
    // added in a later one would be just as reachable.
    const dir = resolve(HERE, "../../../supabase/migrations");
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql"));
    expect(files.length, "every migration is scanned").toBeGreaterThanOrEqual(82);
    for (const f of files) {
      const sql = readFileSync(resolve(dir, f), "utf8");
      for (const m of sql.match(/create\s+trigger[\s\S]{0,400}?;/gi) ?? []) {
        const one = m.replace(/\s+/g, " ");
        expect(one, `${f} adds a trigger on a template table — the derivation must be redone`)
          .not.toMatch(/\bon\s+public\.program_template(_version)?\b/i);
      }
    }
  });

  it("the only CHECK either table carries is PostgreSQL's own, and its text is not authored", () => {
    expect(mig0023).toContain("check (market in ('group','individual'))");
    // A violation of it reads like this, and it is neither KARVEN's nor sayable:
    const real = 'new row for relation "program_template" violates check constraint "program_template_market_check"';
    expect(isDatabaseInternalMessage(real), "the app-wide redaction list catches this one").toBe(true);
    expect(templateDatabaseText({ code: "23514", message: real })).toBe(TEMPLATE_SAVE_REFUSED);
  });

  it("nothing the database can say reaches an operator — for ANY code and ANY message", () => {
    const hostile = [
      'new row violates row-level security policy for table "program_template"',
      'insert or update on table "program_template_version" violates foreign key constraint "program_template_version_template_id_fkey"',
      'null value in column "snapshot" of relation "program_template" violates not-null constraint',
      "canceling statement due to statement timeout",
      "PGRST116: JSON object requested, multiple (or no) rows returned",
      "FINANCE_QUOTATION_AUTHORING_FORBIDDEN", "", "   ", null, undefined,
    ];
    for (const c of ["42501", "23514", "23503", "23502", "P0001", "PGRST116", "", undefined, null]) {
      for (const message of hostile) {
        expect(templateDatabaseText({ code: c as string, message: message as string }),
          `${String(c)} / ${String(message).slice(0, 30)}`).toBe(TEMPLATE_SAVE_REFUSED);
      }
    }
    expect(templateDatabaseText(null)).toBe(TEMPLATE_SAVE_REFUSED);
    expect(templateDatabaseText()).toBe(TEMPLATE_SAVE_REFUSED);
    expect(TEMPLATE_SAVE_REFUSED).toBe(DB_REFUSAL_TEXT);
    expect(isDatabaseInternalMessage(TEMPLATE_SAVE_REFUSED)).toBe(false);
  });
});

describe("EXECUTED — decision vs lost answer on the two template writes", () => {
  it("a CODED error is a decision — nothing was written, and saying so is safe", () => {
    for (const c of ["42501", "23514", "23503", "23502", "P0001", "PGRST116"])
      expect(classifyTemplateSaveError({ code: c, message: "anything at all" }))
        .toEqual({ ok: false, code: "WRITE_REFUSED", message: TEMPLATE_SAVE_REFUSED });
  });

  it("a CODELESS error is NOT a decision — the classifier declines to answer", () => {
    for (const err of [
      { message: "TypeError: fetch failed" }, { message: "The operation was aborted." },
      { message: "<html>504 Gateway Time-out</html>", code: "" },
      { message: "socket hang up", code: "   " }, { message: null, code: null }, {},
    ]) expect(classifyTemplateSaveError(err), JSON.stringify(err)).toBeNull();
    expect(classifyTemplateSaveError(null)).toBeNull();
    expect(classifyTemplateSaveError(undefined)).toBeNull();
  });

  it("the rule is the SHARED one, not a second copy that could drift", () => {
    expect(outcome).toContain('from "../quote/convertOutcome"');
    expect(outcome).toContain("databaseAnswered(err?.code)");
    expect(outcome, "and it is not restated here").not.toMatch(/function databaseAnswered/);
  });

  it("the lost-answer sentence never claims a rollback, and names Templates not Quotations", () => {
    expect(TEMPLATE_SAVE_LOST_ANSWER).not.toContain("Nothing was written");
    expect(DB_REFUSAL_TEXT, "…which is what the refusal text does say").toContain("Nothing was written");
    expect(TEMPLATE_SAVE_LOST_ANSWER).toContain("may or may not");
    expect(TEMPLATE_SAVE_LOST_ANSWER, "the right screen").toContain("Templates");
    expect(TEMPLATE_SAVE_LOST_ANSWER, "never the wrong one").not.toContain("Quotations");
    expect(TEMPLATE_SAVE_LOST_ANSWER, "and why pressing again is not free").toContain("two");
    // thrown unmarked, it reads AMBER — the whole reason it is not marked
    expect(classifySaveError(new Error(TEMPLATE_SAVE_LOST_ANSWER))).toBe("unconfirmed");
  });
});

describe("EXECUTED — THE AFTER-WRITE CASE, which is why this slice was held back", () => {
  it("its sentence says the template WAS recalculated — it never claims nothing happened", () => {
    expect(TEMPLATE_HISTORY_UNCONFIRMED).toContain("was recalculated");
    expect(TEMPLATE_HISTORY_UNCONFIRMED, "the one claim that would be false here")
      .not.toContain("Nothing was written");
    expect(TEMPLATE_HISTORY_UNCONFIRMED).not.toContain("nothing was saved");
    expect(TEMPLATE_HISTORY_UNCONFIRMED, "and it names the cost of pressing again")
      .toContain("adds another version");
  });

  it("thrown, it reads AMBER — never red, in any spelling", () => {
    const e = new Error(TEMPLATE_HISTORY_UNCONFIRMED);
    expect(classifySaveError(e), "unmarked, so it cannot be read as a decision").toBe("unconfirmed");
    // and marking it — the mutation this pins — would make it red over a write that DID land
    expect(classifySaveError(asRefusal(TEMPLATE_HISTORY_UNCONFIRMED)), "the mutant this pins")
      .toBe("refused");
  });

  it("it is unreachable through the classifier: no code can turn it into a refusal", () => {
    // The structural half. `classifyTemplateSaveError` is never applied to `e2`, so there is no
    // code path at all — coded or codeless — by which the after-write case becomes `ok: false`.
    const recalc = actionBody("recalcTemplate");
    expect(recalc).toContain("if (e2) throw templateHistoryUnconfirmed();");
    expect(recalc, "e2 never reaches the classifier").not.toMatch(/classifyTemplateSaveError\(e2\)/);
    expect(recalc, "and it is never returned as a decision").not.toMatch(/return deny\([^)]*e2/);
    // it also runs strictly AFTER the update that makes the claim true
    const update = recalc.indexOf('.from("program_template").update(');
    const history = recalc.indexOf("if (e2) throw templateHistoryUnconfirmed();");
    expect(update).toBeGreaterThan(-1);
    expect(update, "the template row moves first — that is what makes the sentence honest")
      .toBeLessThan(history);
  });

  it("the earlier write on the same action IS classified — the two are not confused", () => {
    const recalc = actionBody("recalcTemplate");
    expect(recalc).toContain("const decided = classifyTemplateSaveError(e1);");
    expect(recalc).toContain("throw templateLostAnswer();");
    // e1 (the update) is judged; e2 (the history row) is not. Both throws are unmarked.
    expect((recalc.match(/throw templateLostAnswer\(\);/g) ?? []).length).toBe(1);
    expect((recalc.match(/throw templateHistoryUnconfirmed\(\);/g) ?? []).length).toBe(1);
    expect((recalc.match(/throw /g) ?? []).length, "and there are no others").toBe(2);
  });
});

describe("EXECUTED — the guards and the sentences", () => {
  it("a blank template name is refused, and only a blank one", () => {
    for (const bad of ["", "   ", "\t", undefined, null, 0, {}])
      expect(checkTemplateName(bad as unknown), String(bad))
        .toEqual({ ok: false, code: "INVALID_INPUT", message: TEMPLATE_NAME_REQUIRED });
    expect(checkTemplateName("Baku 5D/4N shell")).toBeNull();
    expect(checkTemplateName(" x ")).toBeNull();
  });

  it("the context refusal is authored, sanitised, and never a stringified anything", () => {
    for (const s of ["Not signed in.", "Your account has no office assigned."])
      expect(templateContextRefusalText(new Error(s))).toBe(s);
    for (const junk of [0, "", null, undefined, {}, [], "Not signed in."])
      expect(templateContextRefusalText(junk as unknown), String(junk))
        .toBe(TEMPLATE_CONTEXT_REFUSED_FALLBACK);
    expect(templateContextRefusalText(new Error("   "))).toBe(TEMPLATE_CONTEXT_REFUSED_FALLBACK);
    expect(templateContextRefusalText(new Error('relation "program_template" does not exist')))
      .toBe(TEMPLATE_CONTEXT_REFUSED_FALLBACK);
  });

  it("every sentence is clean, carries no marker, and names the right screen", () => {
    for (const m of TEMPLATE_SAVE_MESSAGES) {
      expect(m.trim(), "not empty").not.toBe("");
      expect(isDatabaseInternalMessage(m), m.slice(0, 30)).toBe(false);
      expect(m, "no marker leaks into a returned message").not.toContain("KARVEN_REFUSED");
      for (const banned of ["digest", "Application error", "PGRST", "42501", "permission denied",
        "row-level", "constraint", "foreign key", "TypeError", "Failed to fetch", "program_template"])
        expect(m, `${banned} must never appear in an operator sentence`).not.toContain(banned);
    }
    expect(TEMPLATE_SOURCE_UNREADABLE).toContain("nothing was changed");
    expect(TEMPLATE_CONTEXT_REFUSED_FALLBACK).toContain("Sign in again");
  });

  it("the two carried-over sentences are unchanged, word for word", () => {
    expect(TEMPLATE_NAME_REQUIRED).toBe("Template name is required.");
    expect(TEMPLATE_NOT_FOUND_OR_PERMITTED).toBe("Template not found or not permitted.");
  });

  it("…and `safeDatabaseMessage` was NOT enough on its own — which is why this is total", () => {
    // The old `recalcTemplate` reported e0 and e2 through the deny-list sanitiser. It catches
    // PostgreSQL's own phrasings, but a deny-list only ever names what somebody thought of: a
    // statement timeout is real on this path and passes straight through it.
    const slips = "canceling statement due to statement timeout";
    expect(isDatabaseInternalMessage(slips), "not recognised as internals").toBe(false);
    expect(safeDatabaseMessage(slips), "so the old sanitiser passed it verbatim").toBe(slips);
    expect(templateDatabaseText({ code: "57014", message: slips }), "the new one does not")
      .toBe(TEMPLATE_SAVE_REFUSED);
  });
});

/* ── THE BUILDER'S TEMPLATE HANDLER, SIMULATED ───────────────────────────────────────────────
 * `templateSaveLike` is `onSaveTemplate`'s own sequence — total guard, local re-throw, the
 * three-state catch — so it can be RUN against every answer the two actions can give. It is a
 * fiction unless the handler really contains those lines, so the test below pins each one. */
interface Shown { text: string; tone: "ok" | "warn" | "err"; navigated: boolean }
function templateSaveLike(action: () => unknown, navigateOnSuccess: boolean): Shown {
  let navigated = false;
  try {
    const res = action();
    if (!isSaveResult(res)) throw new Error(UNCONFIRMED_TEMPLATE_SAVE);
    if (!res.ok) throw asRefusal(res.message);
    if (navigateOnSuccess) navigated = true;
    return { text: "Template saved ✓", tone: "ok", navigated };
  } catch (e) {
    const refused = classifySaveError(e) === "refused";
    return {
      text: refused ? `Template save failed: ${refusalMessage(e)}` : UNCONFIRMED_TEMPLATE_SAVE,
      tone: refused ? "err" : "warn",
      navigated,
    };
  }
}

describe("the simulation is faithful — every line of it is really in the handler", () => {
  it("both template call sites carry the guard, the re-throw, and the TEMPLATE amber", () => {
    const handler = builder.slice(builder.indexOf("async function onSaveTemplate("));
    expect((handler.match(/if \(!isSaveResult\(res\)\) throw new Error\(UNCONFIRMED_TEMPLATE_SAVE\);/g) ?? []).length,
      "one per branch — recalculate and save-as-new").toBe(2);
    expect((handler.match(/if \(!res\.ok\) throw asRefusal\(res\.message\);/g) ?? []).length).toBe(2);
    expect(handler).toContain("const res = await recalcTemplate(templateId, { snapshot, market, countries, halalFriendly });");
    expect(handler).toContain("const res = await saveTemplate({ name, market, snapshot, countries, halalFriendly });");
    expect(handler).toContain("const ver = res.data;");
    // the amber it substitutes is the TEMPLATE one — pointing at Quotations would be worse than
    // saying nothing, because a template never appears there
    expect(handler, "the quotation amber has no business in this handler")
      .not.toContain("UNCONFIRMED_QUOTATION_SAVE");
    expect(UNCONFIRMED_TEMPLATE_SAVE).toContain("Open Templates in another tab");
    expect(UNCONFIRMED_QUOTATION_SAVE, "…and they really are different sentences")
      .not.toBe(UNCONFIRMED_TEMPLATE_SAVE);
  });

  it("the three-state catch that consumes it is UNCHANGED by this slice", () => {
    expect(builder).toContain("setSavedMsg(refused ? `Template save failed: ${refusalMessage(e)}` : UNCONFIRMED_TEMPLATE_SAVE);");
    expect(builder).toContain('setSavedTone(refused ? "err" : "warn");');
    expect(builder, "never prints e.message").not.toMatch(/setSavedMsg\(e\.message\)/);
  });
});

describe("EXECUTED — what the operator sees, for every answer the template saves can give", () => {
  it("a RETURNED refusal reads RED, in the authored words, and does not navigate", () => {
    for (const message of [TEMPLATE_NAME_REQUIRED, TEMPLATE_NOT_FOUND_OR_PERMITTED,
      TEMPLATE_SOURCE_UNREADABLE, TEMPLATE_SAVE_REFUSED, TEMPLATE_CONTEXT_REFUSED_FALLBACK]) {
      const shown = templateSaveLike(() => deny("NOT_PERMITTED", message), true);
      expect(shown.tone, message.slice(0, 35)).toBe("err");
      expect(shown.text, "verbatim, not a digest and not amber").toBe(`Template save failed: ${message}`);
      expect(shown.navigated, "a refusal must not open a template that was not written").toBe(false);
    }
  });

  it("a LOST ANSWER reads AMBER and does not navigate", () => {
    const shown = templateSaveLike(() => { throw new Error(TEMPLATE_SAVE_LOST_ANSWER); }, true);
    expect(shown.tone).toBe("warn");
    expect(shown.text).toBe(UNCONFIRMED_TEMPLATE_SAVE);
    expect(shown.navigated).toBe(false);
  });

  it("the AFTER-WRITE case reads AMBER too — the template moved, so red would be a lie", () => {
    const shown = templateSaveLike(() => { throw new Error(TEMPLATE_HISTORY_UNCONFIRMED); }, true);
    expect(shown.tone, "amber, never red").toBe("warn");
    expect(shown.text).toBe(UNCONFIRMED_TEMPLATE_SAVE);
    expect(shown.text, "and the amber it shows sends them to the right list").toContain("Templates");
    expect(shown.navigated, "and it does not navigate on a half-finished write").toBe(false);
  });

  it("a MALFORMED answer is amber, never a green save over a template that may not exist", () => {
    for (const junk of [undefined, null, "ok", 0, {}, { ok: false }, { ok: false, code: "" },
      { ok: false, code: "X", message: "  " }, [{ ok: true }], { data: 2 }]) {
      const shown = templateSaveLike(() => junk, true);
      expect(shown.tone, JSON.stringify(junk)).toBe("warn");
      expect(shown.navigated).toBe(false);
    }
  });

  it("a SUCCESS is the only thing that navigates to the template", () => {
    const shown = templateSaveLike(() => saved(3), true);
    expect(shown.tone).toBe("ok");
    expect(shown.navigated).toBe(true);
    // save-as-new does not navigate at all, and never did
    expect(templateSaveLike(() => saved("template-id-1"), false).navigated).toBe(false);
  });

  it("re-throwing WITHOUT the marker would turn every refusal amber again, silently", () => {
    expect(classifySaveError(asRefusal(TEMPLATE_NAME_REQUIRED))).toBe("refused");
    expect(classifySaveError(new Error(TEMPLATE_NAME_REQUIRED)), "the mutant this pins")
      .toBe("unconfirmed");
    expect(refusalMessage(asRefusal(TEMPLATE_NAME_REQUIRED))).toBe(TEMPLATE_NAME_REQUIRED);
  });
});

describe("the two converted actions — boundary, order, and the writes underneath", () => {
  it("both answer over the shared result, and neither throws a decision", () => {
    expect(actions).toContain("export async function saveTemplate(input: SaveTemplateInput): Promise<SaveResult<string>> {");
    expect(actions).toContain("): Promise<SaveResult<number>> {");
    for (const fn of ["saveTemplate", "recalcTemplate"]) {
      const b = actionBody(fn);
      expect(b, `${fn} marks nothing`).not.toMatch(/\brefuse\(/);
      expect(b, `${fn} shows no driver text`).not.toContain("safeDatabaseMessage(");
      expect(b, `${fn} never echoes a message`).not.toMatch(/throw new Error\(\s*\w+\.message\s*\)/);
      expect(b, `${fn} returns its context refusal`).toContain("if (!pre.ok) return pre;");
    }
    expect((actionBody("saveTemplate").match(/throw /g) ?? []).length, "one exit: the lost answer").toBe(1);
    expect((actionBody("recalcTemplate").match(/throw /g) ?? []).length, "two: lost answer + after-write").toBe(2);
  });

  it("the validation ORDER is unchanged on both", () => {
    const seq = (fn: string, needles: string[]) => {
      const b = actionBody(fn);
      let last = -1;
      for (const n of needles) {
        const i = b.indexOf(n);
        expect(i, `${fn}: ${n}`).toBeGreaterThan(last);
        last = i;
      }
    };
    seq("saveTemplate", [
      "const pre = await templateSaveContext();",
      "const named = checkTemplateName(input.name);",
      '.from("program_template").insert(',
      '.from("program_template_version").insert(',
      'revalidatePath("/templates");',
    ]);
    seq("recalcTemplate", [
      "const pre = await templateSaveContext();",
      'if (e0) return deny("READ_FAILED", TEMPLATE_SOURCE_UNREADABLE);',
      '.from("program_template").update(',
      'if (!upd?.length) return deny("NOT_PERMITTED", TEMPLATE_NOT_FOUND_OR_PERMITTED);',
      '.from("program_template_version").insert(',
      "if (e2) throw templateHistoryUnconfirmed();",
      'revalidatePath("/templates");',
    ]);
  });

  it("the writes, the payloads and the version arithmetic are untouched", () => {
    const save = actionBody("saveTemplate");
    expect(save).toContain("version: 1, created_by: userId,");
    expect(save).toContain('note: "initial", created_by: userId,');
    expect(save).toContain("name: input.name.trim(),");
    const recalc = actionBody("recalcTemplate");
    expect(recalc).toContain("const nextVer = (Number(tpl.version) || 1) + 1;");
    expect(recalc).toContain("market: input.market ?? tpl.market,");
    expect(recalc).toContain('note: (input.note || "recalculated — current rates").slice(0, 300), created_by: userId,');
    expect(recalc).toContain('revalidatePath(`/templates/${templateId}`);');
    // Counted per action, and the numbers are the point: `saveTemplate` writes TWICE (the template
    // and its v1 lineage row) and `recalcTemplate` writes twice too (the update, then the history
    // row) — which is exactly why the after-write case above exists on one and not the other.
    expect((save.match(/\.insert\(/g) ?? []).length, "the template and its v1 history row").toBe(2);
    expect((save.match(/\.update\(/g) ?? []).length, "saveTemplate updates nothing").toBe(0);
    expect((recalc.match(/\.insert\(/g) ?? []).length, "the history row").toBe(1);
    expect((recalc.match(/\.update\(/g) ?? []).length, "the template row").toBe(1);
    for (const b of [save, recalc])
      expect(b, "no retry loop was introduced").not.toMatch(/\bwhile \(|\bretry/i);
  });

  it("saveTemplate's v1 history insert is UNCHANGED, error and all — reported, not fixed here", () => {
    // A real gap found in discovery and deliberately left: the v1 lineage insert's error is never
    // read, so a template can exist with no history row and nothing says so. Closing it changes
    // what a currently-SUCCEEDING path reports, which is behaviour rather than transport. Pinned
    // as it stands so the next slice changes it on purpose.
    const save = actionBody("saveTemplate");
    expect(save).toContain('await supabase.from("program_template_version").insert({');
    expect(save, "its error is still not captured").not.toMatch(/const \{ error[^}]*\} = await supabase\.from\("program_template_version"\)/);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   PR #168 REVISOR MINOR — the version-chain ROOT derivation, pinned at last.
   ────────────────────────────────────────────────────────────────────────── */
describe("saveQuotationVersion's chain ROOT — correct in the code, and now guarded", () => {
  it("the derivation reads the SOURCE row's parent, falling back to the source row itself", () => {
    // WHY IT MATTERS, since the line looks like plumbing. `parentId` is whatever the builder was
    // recalculating — which on the second recalculation is V2, not the original. Deriving the root
    // from `parentId` would hang V3 off V2 instead of off Q1, and the chain query below reads
    // `id.eq.<root> OR parent_quotation_id.eq.<root>`, so it would then see only V2: `nextVersion`
    // would restart the numbering and the lineage would fork. The code has always been right; the
    // Revisor's point was that mutating it stayed green, and that is what this pins.
    const b = actionBody("saveQuotationVersion");
    expect(b).toContain("const rootId = (orig.parent_quotation_id as string | null) ?? (orig.id as string);");
    // …and the root, not the argument, is what the chain query and the new row use.
    expect(b).toContain(".or(`id.eq.${rootId},parent_quotation_id.eq.${rootId}`)");
    expect(b).toContain("parent_quotation_id: rootId, version,");
  });

  it("`parentId` is used ONCE, and only to read the source row", () => {
    // The structural half, and the one that actually kills the mutant: swapping the derivation to
    // `parentId` — or threading it into the chain query or the insert — raises this count.
    const b = actionBody("saveQuotationVersion");
    const uses = [...b.matchAll(/\bparentId\b/g)];
    expect(uses.length, "the parameter and the read, and nothing else").toBe(2);
    expect(b).toContain("export async function saveQuotationVersion(parentId: string,");
    expect(b).toContain('.eq("id", parentId).single();');
    expect(b, "the chain is never queried by the argument").not.toContain("id.eq.${parentId}");
    expect(b, "and the new row never parents itself to the argument").not.toContain("parent_quotation_id: parentId");
  });

  it("`rootId` is used exactly where the lineage needs it — three places, no more", () => {
    const b = actionBody("saveQuotationVersion");
    expect([...b.matchAll(/\brootId\b/g)].length, "declaration, chain query, new row").toBe(4);
    // (four occurrences: one declaration + two in the .or() template + one in the insert)
  });

  it("and the numbering helper it feeds is unchanged", () => {
    expect(actionBody("saveQuotationVersion"))
      .toContain("const version = nextVersion((chain ?? []).map((r) => Number(r.version)));");
  });
});

describe("nothing else moved — and the file's A-008 debt is now zero", () => {
  it("the marked-refusal vocabulary has left app/quote/actions.ts entirely", () => {
    expect(actions, "no refuse, no asRefusal, no safeDatabaseMessage")
      .not.toMatch(/\brefuse\(|asRefusal|safeDatabaseMessage/);
    expect(actions).not.toContain('from "@/lib/ui/saveOutcome"');
    // every throw that remains is a LOST ANSWER or the after-write case, and all are unmarked
    for (const t of ["throw quotationLostAnswer();", "throw templateLostAnswer();",
      "throw templateHistoryUnconfirmed();"]) expect(actions).toContain(t);
    // …and the marker cannot be reintroduced by hand either. `refuse()` is the obvious way to mark
    // a sentence and it is banned above; writing the literal is the other way, and it is banned
    // here. Without this, marking the AFTER-WRITE case by string concatenation would turn a
    // committed recalculation red and survive every other pin in this file.
    expect(actions, "no marker is constructed by hand").not.toContain("KARVEN_REFUSED");
    expect(actions).toContain("const templateLostAnswer = (): Error => new Error(TEMPLATE_SAVE_LOST_ANSWER);");
    expect(actions).toContain("const templateHistoryUnconfirmed = (): Error => new Error(TEMPLATE_HISTORY_UNCONFIRMED);");
  });

  it("the five actions that already answered are untouched", () => {
    for (const fn of ["setQuotationStatus", "setQuotationDates", "convertToReservation",
      "deleteTemplate", "setReservationStatus"])
      expect(actionBody(fn), `${fn} still answers and still throws nothing`).not.toMatch(/\bthrow /);
    expect(actionBody("convertToReservation"), "conversion is untouched")
      .toContain('costLinesDrafted = (await createDefaultCostLines(res.id as string, "hotel")).kind === "seeded";');
  });

  it("the quotation saves shipped by PR #168 are exactly as they shipped", () => {
    for (const fn of ["saveQuotation", "saveQuotationVersion"]) {
      const b = actionBody(fn);
      expect(b).toContain("const pre = await quotationSaveContext(input.snapshot);");
      expect(b).toContain("const decided = classifyQuotationSaveError(error);");
      expect(b).toContain("throw quotationLostAnswer();");
      expect(b, "and W3-002's revalidate is still there").toContain('revalidatePath("/quotations");');
    }
    expect(actionBody("saveQuotation")).toContain('if (input.partnerId && !canLinkPartner(role)) return deny("NOT_PERMITTED", PARTNER_LINK_DENIED);');
  });

  it("no migration and no DDL rode along", () => {
    for (const f of ["./actions.ts", "../../lib/template/templateSaveOutcome.ts"])
      expect(code(RAW(f)), `${f} must carry no DDL`).not.toMatch(/alter table|create table|create policy|drop column/i);
  });

  it("the outcome module is PURE — no server runtime, no React, no driver", () => {
    for (const forbidden of ["use server", "use client", "react", "next/", "supabase", "actionContext"])
      expect(outcome.toLowerCase(), `${forbidden} has no business in a pure module`)
        .not.toContain(forbidden.toLowerCase());
    expect(RAW("../../lib/template/templateSaveOutcome.ts"), "relative imports, so vitest can load it")
      .not.toContain('from "@/');
  });

  it("it is a SIBLING of deleteTemplateOutcome, not a fusion with it", () => {
    // Both live in lib/template and both read `databaseAnswered`; neither imports the other, and
    // the delete screen's `{ kind }` union is untouched by this slice.
    const del = code(RAW("../../lib/template/deleteTemplateOutcome.ts"));
    expect(outcome, "the save module does not reach into the delete one").not.toContain("deleteTemplateOutcome");
    expect(del, "…and the delete module was not edited to accommodate it").not.toContain("templateSaveOutcome");
    expect(del).toContain("export type DeleteTemplateOutcome =");
  });
});
