// A-008 QUOTE-01 — the quotation builder's two SAVE paths, EXECUTED.
//
// THE DEFECT. `saveQuotation` and `saveQuotationVersion` reported every refusal by THROWING a
// `refuse()`-marked sentence. In a production build Next replaces a thrown server-action message
// with generic page text plus a `digest`, so the marker never survived, `classifySaveError` found
// nothing, and the builder painted AMBER — "the quotation may already be saved, check Quotations
// before pressing Save again" — over a Finance role refused before anything was read, over a
// partner in another office, over a locked-out role attaching a partner id. Every one of those
// wrote nothing and could say so.
//
// THE SECOND DEFECT, and the one that costs a duplicate. Both actions treated ANY insert error as
// proof of rollback. postgrest-js returns a dropped socket in the same `error` field a constraint
// violation arrives in and never retries, so the row may already exist — and `quotation` has no
// unique constraint of any kind. W3-002 watched exactly this produce duplicate v2/v3 rows in
// production: the operator was told it failed, so they pressed Save again.
//
// THE THIRD, found during discovery and fixed here. `safeDatabaseMessage` passes anything it does
// not recognise as internals. Every message a trigger on `quotation` can raise is a
// SCREAMING_SNAKE token, and one of them — "PARTNER_BINDING_NOT_VISIBLE: …" — is not in that list,
// so it could reach an operator verbatim as the reason their quotation would not save.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  QUOTATION_FINANCE_READ_ONLY, QUOTATION_PARTNER_NOT_FOUND, QUOTATION_PARTNER_OTHER_OFFICE,
  QUOTATION_SOURCE_UNREADABLE, QUOTATION_SAVE_REFUSED, QUOTATION_SAVE_LOST_ANSWER,
  QUOTATION_CONTEXT_REFUSED_FALLBACK, QUOTATION_SAVE_MESSAGES,
  checkQuotationAuthor, quotationContextRefusalText, quotationDatabaseText,
  classifyQuotationSaveError,
} from "../../lib/quote/quotationSaveOutcome";
import { databaseAnswered } from "../../lib/quote/convertOutcome";
import {
  DB_REFUSAL_TEXT, classifySaveError, refusalMessage, asRefusal, safeDatabaseMessage,
  isDatabaseInternalMessage, UNCONFIRMED_QUOTATION_SAVE,
} from "../../lib/ui/saveOutcome";
import { isSaveResult, saved, deny } from "../../lib/ui/saveResult";
import { PARTNER_LINK_DENIED } from "../../lib/partner/catalogueAccess";

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
/** Guards must read CODE, never the prose that explains it — a comment quoting a rule keeps every
 *  scan green after the rule itself is gone. */
const code = (s: string) =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));

const actions = code(RAW("./actions.ts"));
const builder = code(RAW("./QuoteClient.tsx"));
const multi = code(RAW("./multi/MultiQuoteClient.tsx"));
const outcome = code(RAW("../../lib/quote/quotationSaveOutcome.ts"));
const mig0068 = RAW("../../../supabase/migrations/0068_finance_tier_guard_audit_redaction.sql");
const mig0080 = RAW("../../../supabase/migrations/0080_partner_binding_visibility.sql");

/** The body of one exported action, from its declaration to the next one. `body()` in the sibling
 *  AH4 file stops at the first `\n}`, which is wrong for a signature containing a brace. */
const actionBody = (fn: string): string => {
  const from = actions.indexOf(`export async function ${fn}(`);
  expect(from, `${fn} exists`).toBeGreaterThan(-1);
  const next = actions.indexOf("\nexport async function ", from + 1);
  return actions.slice(from, next < 0 ? actions.length : next);
};

/** Every message the two triggers on `quotation` can raise, pulled OUT OF THE MIGRATIONS rather
 *  than retyped — a hand-copied list keeps passing after the migration's wording changes. */
const raised = (sql: string): string[] =>
  [...sql.matchAll(/raise\s+exception\s+'((?:[^']|'')*)'/gi)].map((m) => m[1].replace(/''/g, "'"));

describe("the instruments are not vacuous", () => {
  it("every source is found and is what it claims to be", () => {
    expect(RAW("./actions.ts")).toMatch(/^\s*["']use server["']/);
    expect(RAW("./QuoteClient.tsx")).toMatch(/^\s*["']use client["']/);
    expect(RAW("./multi/MultiQuoteClient.tsx")).toMatch(/^\s*["']use client["']/);
    expect(actionBody("saveQuotation").length).toBeGreaterThan(1500);
    expect(actionBody("saveQuotationVersion").length).toBeGreaterThan(1500);
    expect(outcome.length).toBeGreaterThan(1200);
    expect(RAW("./actions.ts").length, "comment stripping really ran")
      .toBeGreaterThan(actions.length + 2000);
  });

  it("the two migrations really do raise what this file reasons about", () => {
    expect(raised(mig0068).length, "0068 raises the two Finance guards").toBeGreaterThanOrEqual(2);
    expect(raised(mig0080).length, "0080 raises the partner-binding guard").toBeGreaterThanOrEqual(1);
    expect(mig0068).toContain("quotation_tiers_guard");
    expect(mig0080).toContain("assert_partner_binding_visible");
  });
});

describe("EXECUTED — the database has nothing sayable on this path, and that is DERIVED", () => {
  it("every sentence the triggers on `quotation` can raise is a TOKEN, not operator prose", () => {
    // This is the finding that shaped the module. PR #167 re-derived a {P0001, 23514} allow-list
    // for service lines. Re-derived HERE, there is nothing to allow: both trigger functions raise
    // under `insufficient_privilege` (42501), which is ALSO the code for a plain RLS denial, and
    // every message is SCREAMING_SNAKE.
    const all = [...raised(mig0068), ...raised(mig0080)];
    expect(all.length).toBeGreaterThanOrEqual(3);
    for (const m of all) {
      expect(m, `${m} is a token`).toMatch(/^[A-Z][A-Z0-9_]{2,}(:|$)/);
      expect(m, "no lowercase sentence opener").not.toMatch(/^[A-Z][a-z]/);
    }
    expect(all).toContain("FINANCE_QUOTATION_AUTHORING_FORBIDDEN");
    expect(all.some((m) => m.startsWith("PARTNER_BINDING_NOT_VISIBLE")), "0080's token").toBe(true);
    // …and both functions raise under 42501, so the CODE separates nothing here
    for (const sql of [mig0068, mig0080]) expect(sql).toContain("insufficient_privilege");
  });

  it("…and `safeDatabaseMessage` would have let one of them through — the defect this closes", () => {
    // Not theoretical. This is why the sanitizer on this path had to become total rather than
    // list-based: the app-wide redaction list is a deny-list, and this token is not on it.
    const leak = raised(mig0080).find((m) => m.startsWith("PARTNER_BINDING_NOT_VISIBLE"))!;
    expect(isDatabaseInternalMessage(leak), "not recognised as internals").toBe(false);
    expect(safeDatabaseMessage(leak), "so the old sanitizer passed it verbatim").toBe(leak);
    expect(quotationDatabaseText({ code: "42501", message: leak }), "the new one does not")
      .toBe(QUOTATION_SAVE_REFUSED);
  });

  it("nothing the database can say reaches an operator — for ANY code and ANY message", () => {
    const hostile = [
      ...raised(mig0068), ...raised(mig0080),
      'new row violates row-level security policy for table "quotation"',
      'insert or update on table "quotation" violates foreign key constraint "quotation_partner_id_fkey"',
      "canceling statement due to statement timeout",
      "PGRST116: JSON object requested, multiple (or no) rows returned",
      "", "   ", null, undefined,
    ];
    for (const code of ["42501", "23503", "23505", "P0001", "23514", "PGRST116", "", undefined, null]) {
      for (const message of hostile) {
        expect(quotationDatabaseText({ code: code as string, message: message as string }),
          `${String(code)} / ${String(message).slice(0, 30)}`).toBe(QUOTATION_SAVE_REFUSED);
      }
    }
    expect(quotationDatabaseText(null)).toBe(QUOTATION_SAVE_REFUSED);
    expect(quotationDatabaseText()).toBe(QUOTATION_SAVE_REFUSED);
    // and the sentence it always gives is the app-wide neutral one, which is itself clean
    expect(QUOTATION_SAVE_REFUSED).toBe(DB_REFUSAL_TEXT);
    expect(isDatabaseInternalMessage(QUOTATION_SAVE_REFUSED)).toBe(false);
  });
});

describe("EXECUTED — decision vs lost answer: the rule that stops a duplicate quotation", () => {
  it("a CODED error is a decision — nothing was written, and saying so is safe", () => {
    for (const c of ["42501", "23505", "23503", "P0001", "PGRST116"]) {
      expect(classifyQuotationSaveError({ code: c, message: "anything at all" }))
        .toEqual({ ok: false, code: "WRITE_REFUSED", message: QUOTATION_SAVE_REFUSED });
    }
  });

  it("a CODELESS error is NOT a decision — the classifier declines to answer", () => {
    // What a dropped socket, an aborted request and a non-JSON 5xx look like out of postgrest-js:
    // a message, no SQLSTATE. The row MAY already be in the list.
    for (const err of [
      { message: "TypeError: fetch failed" },
      { message: "The operation was aborted." },
      { message: "<html>504 Gateway Time-out</html>", code: "" },
      { message: "socket hang up", code: "   " },
      { message: null, code: null }, {},
    ]) expect(classifyQuotationSaveError(err), JSON.stringify(err)).toBeNull();
    expect(classifyQuotationSaveError(null)).toBeNull();
    expect(classifyQuotationSaveError(undefined)).toBeNull();
  });

  it("the rule is the SHARED one, not a second copy that could drift", () => {
    // `databaseAnswered` already lives in convertOutcome, is already pure, and is already executed
    // by that module's tests — and conversion, in this same file, reads it. Two copies of "is there
    // a SQLSTATE" would eventually disagree on the screen where the difference costs a duplicate.
    expect(outcome).toContain('from "./convertOutcome"');
    expect(outcome).toContain("databaseAnswered(err?.code)");
    expect(outcome, "and it is not restated here").not.toMatch(/function databaseAnswered/);
    for (const [c, answered] of [["23505", true], ["", false], ["   ", false]] as const)
      expect(databaseAnswered(c), String(c)).toBe(answered);
  });

  it("the lost-answer sentence never claims a rollback — the one claim that is false there", () => {
    expect(QUOTATION_SAVE_LOST_ANSWER).not.toContain("Nothing was written");
    expect(DB_REFUSAL_TEXT, "…which is exactly what the refusal text does say").toContain("Nothing was written");
    expect(QUOTATION_SAVE_LOST_ANSWER).toContain("may or may not");
    expect(QUOTATION_SAVE_LOST_ANSWER, "and it names where to look").toContain("Quotations");
    expect(QUOTATION_SAVE_LOST_ANSWER, "and why pressing again is not free").toContain("two rows");
    // thrown unmarked, it reads AMBER — the whole reason it is not marked
    expect(classifySaveError(new Error(QUOTATION_SAVE_LOST_ANSWER))).toBe("unconfirmed");
  });
});

describe("EXECUTED — the guards, out of `use server` and into a place a test can run them", () => {
  const ROLES = ["admin", "master", "supervisor", "regular", "finance"] as const;

  it("LEG-010: finance, and ONLY finance, is refused quotation authoring", () => {
    expect(checkQuotationAuthor("finance"))
      .toEqual({ ok: false, code: "NOT_PERMITTED", message: QUOTATION_FINANCE_READ_ONLY });
    for (const r of ROLES.filter((r) => r !== "finance"))
      expect(checkQuotationAuthor(r), `${r} may author`).toBeNull();
    // total: a role nobody anticipated is NOT silently refused, and NOT silently admitted either —
    // it is admitted, because RLS is the authority on scope and this gate is only about Finance.
    for (const junk of [undefined, null, "", "FINANCE", "Finance", 0, {}])
      expect(checkQuotationAuthor(junk as unknown), String(junk)).toBeNull();
  });

  it("the context refusal is authored, sanitised, and never a stringified anything", () => {
    for (const s of ["Not signed in.", "Your account has no office assigned.",
      "Only an owner-office Admin or Master can approve and save commercial date ranges."])
      expect(quotationContextRefusalText(new Error(s))).toBe(s);
    for (const junk of [0, "", null, undefined, {}, [], "Not signed in."])
      expect(quotationContextRefusalText(junk as unknown), String(junk))
        .toBe(QUOTATION_CONTEXT_REFUSED_FALLBACK);
    expect(quotationContextRefusalText(new Error("   "))).toBe(QUOTATION_CONTEXT_REFUSED_FALLBACK);
    expect(quotationContextRefusalText(new Error('relation "quotation" does not exist')))
      .toBe(QUOTATION_CONTEXT_REFUSED_FALLBACK);
    expect(quotationContextRefusalText(new Error("JWT expired"))).toBe(QUOTATION_CONTEXT_REFUSED_FALLBACK);
  });

  it("every sentence this module can show is clean, and none carries the marker", () => {
    for (const m of [...QUOTATION_SAVE_MESSAGES, QUOTATION_SAVE_LOST_ANSWER]) {
      expect(m.trim(), "not empty").not.toBe("");
      expect(isDatabaseInternalMessage(m), `${m.slice(0, 30)}`).toBe(false);
      expect(m, "no marker leaks into a returned message").not.toContain("KARVEN_REFUSED");
      for (const banned of ["digest", "Application error", "PGRST", "42501", "permission denied",
        "row-level", "constraint", "foreign key", "TypeError", "Failed to fetch"])
        expect(m, `${banned} must never appear in an operator sentence`).not.toContain(banned);
    }
    expect(QUOTATION_SOURCE_UNREADABLE, "says nothing was saved").toContain("nothing was saved");
    expect(QUOTATION_SOURCE_UNREADABLE, "and names the recovery").toContain("Reload");
    expect(QUOTATION_CONTEXT_REFUSED_FALLBACK).toContain("Sign in again");
  });

  it("the four carried-over sentences are unchanged, word for word", () => {
    expect(QUOTATION_FINANCE_READ_ONLY).toBe("Finance is read-only for quotation authoring.");
    expect(QUOTATION_PARTNER_NOT_FOUND).toBe("Partner not found or not visible.");
    expect(QUOTATION_PARTNER_OTHER_OFFICE).toBe("That partner belongs to another office.");
    expect(PARTNER_LINK_DENIED.length, "PCL-01's sentence is still the shared one").toBeGreaterThan(10);
  });
});

/* ── THE BUILDER, SIMULATED ──────────────────────────────────────────────────────────────────
 * `builderSaveLike` is QuoteClient.onSave's own sequence — total guard, local re-throw, the
 * three-state catch — written out so it can be RUN against every answer the action can give. It is
 * a fiction unless the builder really contains those lines, so the test below pins each one. */
interface Shown { text: string; tone: "ok" | "warn" | "err"; navigated: boolean; savedId: string | null }
function builderSaveLike(action: () => unknown): Shown {
  let navigated = false;
  let savedId: string | null = null;
  try {
    const res = action();
    if (!isSaveResult(res)) throw new Error(UNCONFIRMED_QUOTATION_SAVE);
    if (!res.ok) throw asRefusal(res.message);
    savedId = res.data as string;
    navigated = true;
    return { text: "Quotation saved ✓", tone: "ok", navigated, savedId };
  } catch (e) {
    const refused = classifySaveError(e) === "refused";
    return {
      text: refused ? `Save failed: ${refusalMessage(e)}` : UNCONFIRMED_QUOTATION_SAVE,
      tone: refused ? "err" : "warn",
      navigated, savedId,
    };
  }
}

describe("the simulation is faithful — every line of it is really in both callers", () => {
  it("both callers carry the total guard, the local re-throw, and the unwrap", () => {
    // A-008 QUOTE-02 — counted per CALL SITE and per AMBER SENTENCE rather than as one total.
    // The builder now has four converted calls: two quotation saves guarded with the QUOTATION
    // amber, and two template saves guarded with the TEMPLATE one. Which amber a call site
    // substitutes is not cosmetic — a template does not appear in the quotations list, so pointing
    // an operator there to "go and check" is worse than saying nothing.
    for (const [name, src, quotationCalls] of [
      ["quote builder", builder, 2], ["multi-quote", multi, 1],
    ] as const) {
      expect((src.match(/if \(!isSaveResult\(res\)\) throw new Error\(UNCONFIRMED_QUOTATION_SAVE\);/g) ?? []).length,
        `${name}: one guard per quotation save call`).toBe(quotationCalls);
      expect(src, `${name} imports the guard`).toContain('from "@/lib/ui/saveResult"');
      expect(src, `${name} imports the local re-throw`).toMatch(/import \{[^}]*asRefusal[^}]*\} from "@\/lib\/ui\/saveOutcome"/);
    }
    // the TEMPLATE call sites, with the TEMPLATE amber
    expect((builder.match(/if \(!isSaveResult\(res\)\) throw new Error\(UNCONFIRMED_TEMPLATE_SAVE\);/g) ?? []).length,
      "one guard per template save call").toBe(2);
    // every converted call site in either file re-throws the refusal locally — four plus one
    expect((builder.match(/if \(!res\.ok\) throw asRefusal\(res\.message\);/g) ?? []).length).toBe(4);
    expect((multi.match(/if \(!res\.ok\) throw asRefusal\(res\.message\);/g) ?? []).length).toBe(1);
    // and the payload is unwrapped only where the caller actually uses it
    expect((builder.match(/const id = res\.data;/g) ?? []).length, "both quotation saves").toBe(2);
    expect((builder.match(/const ver = res\.data;/g) ?? []).length, "the recalculated version").toBe(1);
    expect((multi.match(/const id = res\.data;/g) ?? []).length).toBe(1);
    expect(builder).toContain("const res = await saveQuotationVersion(loaded.id, payload);");
    expect(builder).toContain("const res = await saveQuotation(payload);");
    expect(multi).toContain("const res = await saveQuotation({ title: title || \"Multi-country quote\", market: \"group\", snapshot });");
  });

  it("the three-state catch that consumes it is UNCHANGED by this slice", () => {
    for (const [name, src] of [["quote builder", builder], ["multi-quote", multi]] as const) {
      expect(src, `${name} classifies`).toContain('classifySaveError(e) === "refused"');
      expect(src, `${name} never prints e.message`).not.toMatch(/setMsg\(e\.message\)|setSavedMsg\(e\.message\)/);
    }
    expect(builder).toContain('setSavedTone(refused ? "err" : "warn");');
    expect(builder).toContain("setSavedMsg(refused ? `Save failed: ${refusalMessage(e)}` : UNCONFIRMED_QUOTATION_SAVE);");
    expect(multi).toContain("setMsg(refused ? refusalMessage(e) : UNCONFIRMED_QUOTATION_SAVE);");
  });
});

describe("EXECUTED — what the operator sees, for every answer the save can give", () => {
  it("a RETURNED refusal reads RED, in the authored words — the point of the slice", () => {
    for (const message of [QUOTATION_FINANCE_READ_ONLY, PARTNER_LINK_DENIED,
      QUOTATION_PARTNER_NOT_FOUND, QUOTATION_PARTNER_OTHER_OFFICE, QUOTATION_SOURCE_UNREADABLE,
      QUOTATION_SAVE_REFUSED, QUOTATION_CONTEXT_REFUSED_FALLBACK]) {
      const shown = builderSaveLike(() => deny("NOT_PERMITTED", message));
      expect(shown.tone, message.slice(0, 35)).toBe("err");
      expect(shown.text, "verbatim, not a digest and not amber").toBe(`Save failed: ${message}`);
      expect(shown.navigated, "a refusal must NOT navigate away from unsaved work").toBe(false);
      expect(shown.savedId, "and must not enable the itinerary button").toBeNull();
    }
  });

  it("a LOST ANSWER reads AMBER and does not navigate — the quotation may already be there", () => {
    const shown = builderSaveLike(() => { throw new Error(QUOTATION_SAVE_LOST_ANSWER); });
    expect(shown.tone).toBe("warn");
    expect(shown.text).toBe(UNCONFIRMED_QUOTATION_SAVE);
    expect(shown.text, "and it names the cost of pressing again").toContain("two rows in the list");
    expect(shown.navigated, "W3-002: an unconfirmed save must never push").toBe(false);
  });

  it("a MALFORMED answer is amber, never a green save over a row that may not exist", () => {
    // `if (res.ok === false)` alone would read each of these as SUCCESS — and on the multi screen
    // that means navigating to a sales itinerary for a quotation id that is `undefined`.
    for (const junk of [undefined, null, "ok", 0, {}, { ok: false }, { ok: false, code: "" },
      { ok: false, code: "X", message: "  " }, [{ ok: true }], { data: "id-1" }]) {
      const shown = builderSaveLike(() => junk);
      expect(shown.tone, JSON.stringify(junk)).toBe("warn");
      expect(shown.navigated, "nothing is navigated on an answer we do not understand").toBe(false);
      expect(shown.savedId).toBeNull();
    }
  });

  it("re-throwing WITHOUT the marker would turn every refusal amber again, silently", () => {
    // Why `asRefusal` and not `new Error` at the call site. Both compile; the difference is only
    // visible when an operator is told to go and check a list for a row that was never written.
    expect(classifySaveError(asRefusal(QUOTATION_FINANCE_READ_ONLY))).toBe("refused");
    expect(classifySaveError(new Error(QUOTATION_FINANCE_READ_ONLY)), "the mutant this pins")
      .toBe("unconfirmed");
    expect(refusalMessage(asRefusal(QUOTATION_FINANCE_READ_ONLY))).toBe(QUOTATION_FINANCE_READ_ONLY);
  });

  it("a SUCCESS is the only thing that navigates and the only thing that yields an id", () => {
    const shown = builderSaveLike(() => saved("quotation-id-1"));
    expect(shown.tone).toBe("ok");
    expect(shown.navigated).toBe(true);
    expect(shown.savedId).toBe("quotation-id-1");
  });
});

describe("the two converted actions — boundary, order, and one lost-answer exit each", () => {
  it("both answer over the shared result, and neither throws a decision", () => {
    expect(actions).toContain("export async function saveQuotation(input: SaveQuotationInput): Promise<SaveResult<string>> {");
    expect(actions).toContain("export async function saveQuotationVersion(parentId: string, input: SaveQuotationInput): Promise<SaveResult<string>> {");
    for (const fn of ["saveQuotation", "saveQuotationVersion"]) {
      const b = actionBody(fn);
      expect(b, `${fn} marks nothing`).not.toMatch(/\brefuse\(/);
      expect(b, `${fn} shows no driver text`).not.toContain("safeDatabaseMessage(");
      expect(b, `${fn} never echoes a message`).not.toMatch(/throw new Error\(\s*\w+\.message\s*\)/);
      expect((b.match(/throw /g) ?? []).length, `${fn} has exactly one throw, the lost answer`).toBe(1);
      expect(b).toContain("throw quotationLostAnswer();");
      expect(b, `${fn} returns its success`).toContain("return saved(");
    }
  });

  it("the validation ORDER is the contract, and it is unchanged", () => {
    const seq = (fn: string, needles: string[]) => {
      const b = actionBody(fn);
      let last = -1;
      for (const n of needles) {
        const i = b.indexOf(n);
        expect(i, `${fn}: ${n}`).toBeGreaterThan(last);
        last = i;
      }
    };
    seq("saveQuotation", [
      "const pre = await quotationSaveContext(input.snapshot);",
      'if (input.partnerId && !canLinkPartner(role)) return deny("NOT_PERMITTED", PARTNER_LINK_DENIED);',
      'if (!p) return deny("READ_FAILED", QUOTATION_PARTNER_NOT_FOUND);',
      'if (p.office_id !== officeId) return deny("NOT_PERMITTED", QUOTATION_PARTNER_OTHER_OFFICE);',
      '.from("quotation").insert(',
    ]);
    seq("saveQuotationVersion", [
      "const pre = await quotationSaveContext(input.snapshot);",
      'if (input.partnerId && !canLinkPartner(role)) return deny("NOT_PERMITTED", PARTNER_LINK_DENIED);',
      'if (e0) return deny("READ_FAILED", QUOTATION_SOURCE_UNREADABLE);',
      'if (!p) return deny("READ_FAILED", QUOTATION_PARTNER_NOT_FOUND);',
      'if (p.office_id !== orig.office_id) return deny("NOT_PERMITTED", QUOTATION_PARTNER_OTHER_OFFICE);',
      '.from("quotation").insert(',
    ]);
  });

  it("every refusal happens BEFORE the insert, which is what makes 'nothing was saved' true", () => {
    for (const fn of ["saveQuotation", "saveQuotationVersion"]) {
      const b = actionBody(fn);
      const insert = b.indexOf('.from("quotation").insert(');
      expect(insert, `${fn} still inserts`).toBeGreaterThan(-1);
      // every `return deny(` except the write judgement sits above the insert
      const preInsert = b.slice(0, insert);
      expect((preInsert.match(/return deny\(/g) ?? []).length, `${fn}: guards precede the write`)
        .toBeGreaterThanOrEqual(3);
      expect(b.slice(insert), `${fn}: the only decision after the write is the classified one`)
        .toContain("const decided = classifyQuotationSaveError(error);");
    }
  });
});

describe("nothing else moved — this is a transport slice, not a behaviour slice", () => {
  it("the writes, the payload keys and the numbering are untouched", () => {
    for (const fn of ["saveQuotation", "saveQuotationVersion"]) {
      const b = actionBody(fn);
      expect(b).toContain("tenant_id:");
      expect(b).toContain("sent_at: (input.status ?? \"draft\") === \"sent\" ? operationalToday() : null,");
      expect(b).toContain("created_by: userId,");
      expect(b, "still exactly one insert").toHaveLength(b.length);
      expect((b.match(/\.insert\(/g) ?? []).length, `${fn}: one insert`).toBe(1);
      expect(b, "no retry loop was introduced").not.toMatch(/\bwhile \(|\bretry/i);
    }
    expect(actionBody("saveQuotation")).toContain("template_id: origins.templateId,");
    expect(actionBody("saveQuotationVersion")).toContain("parent_quotation_id: rootId, version,");
  });

  it("W3-002's deliberate revalidate decision is preserved on both paths", () => {
    for (const fn of ["saveQuotation", "saveQuotationVersion"])
      expect(actionBody(fn), `${fn} keeps its bare revalidate`).toContain('revalidatePath("/quotations");');
    expect(actionBody("saveQuotation"), "and the partner page one").toContain('revalidatePath(`/partners/${input.partnerId}`);');
  });

  it("the SEVEN actions this slice did not touch are byte-for-byte in their old transport", () => {
    // Named individually so widening the PR is a decision someone makes here — and it was made:
    // A-008 QUOTE-02 INVERTED these two. QUOTE-01 left them marked and said so; QUOTE-02 converted
    // them, so the claim is replaced by its opposite rather than deleted.
    for (const fn of ["saveTemplate", "recalcTemplate"]) {
      const b = actionBody(fn);
      expect(b, `${fn} was QUOTE-02's, and answers now`).not.toMatch(/\brefuse\(/);
      expect(b, `${fn} shows no driver text`).not.toContain("safeDatabaseMessage(");
      expect(b, `${fn} returns its context refusal`).toContain("if (!pre.ok) return pre;");
    }
    // Asserted per action rather than by one shared needle: `saveTemplate`'s own refusal comes back
    // through `checkTemplateName`, `recalcTemplate`'s through `deny` — a single pattern loose
    // enough to match both would have matched neither precisely.
    expect(actionBody("saveTemplate")).toContain("if (named) return named;");
    expect(actionBody("saveTemplate")).toContain("return saved(data.id as string);");
    expect(actionBody("recalcTemplate")).toContain('return deny("NOT_PERMITTED", TEMPLATE_NOT_FOUND_OR_PERMITTED);');
    expect(actionBody("recalcTemplate")).toContain("return saved(nextVer);");
    for (const fn of ["setQuotationStatus", "setQuotationDates", "deleteTemplate", "setReservationStatus"])
      expect(actionBody(fn), `${fn} already answered and still does`).not.toMatch(/\bthrow /);
    expect(actionBody("convertToReservation"), "conversion is untouched")
      .toContain('costLinesDrafted = (await createDefaultCostLines(res.id as string, "hotel")).kind === "seeded";');
  });

  it("createDefaultCostLines is EXCLUDED, and the exclusion is provable", () => {
    // Its A-008 exposure through this path is zero: conversion swallows every throw and reads only
    // the kind, so no marked sentence of its can ever reach an operator here. Its debt belongs to
    // the reservation cost-sheet button, not to a quote slice.
    const b = actionBody("convertToReservation");
    expect(b).toMatch(/createDefaultCostLines\(res\.id as string, "hotel"\)\)\.kind === "seeded";\s*\} catch \{/);
    expect(b).toMatch(/try \{ await createDefaultHolds\(res\.id as string\); \} catch \{/);
  });

  it("no migration and no DDL rode along", () => {
    for (const f of ["./actions.ts", "../../lib/quote/quotationSaveOutcome.ts"])
      expect(code(RAW(f)), `${f} must carry no DDL`).not.toMatch(/alter table|create table|create policy|drop column/i);
  });

  it("the outcome module is PURE — no server runtime, no React, no driver", () => {
    for (const forbidden of ["use server", "use client", "react", "next/", "supabase", "actionContext"])
      expect(outcome.toLowerCase(), `${forbidden} has no business in a pure module`)
        .not.toContain(forbidden.toLowerCase());
    expect(RAW("../../lib/quote/quotationSaveOutcome.ts"), "relative imports, so vitest can load it")
      .not.toContain('from "@/');
  });
});

describe("the guards run BEFORE any success side effect, on every call site", () => {
  it("builder: guard → unwrap → savedId → navigate, in that order and never rearranged", () => {
    // The order is the guarantee. Unwrapping first and guarding afterwards still throws, but it
    // sets `savedId` and pushes the router on the way — so a refusal would enable the Sales
    // Itinerary button for a quotation that does not exist, and leave the builder navigating away
    // from work that was never saved.
    const version = builder.slice(builder.indexOf("const res = await saveQuotationVersion("));
    const fresh = builder.slice(builder.indexOf("const res = await saveQuotation(payload);"));
    for (const [name, block] of [["version", version], ["fresh", fresh]] as const) {
      const guard = block.indexOf("if (!isSaveResult(res))");
      const rethrow = block.indexOf("if (!res.ok) throw asRefusal(res.message);");
      const unwrap = block.indexOf("const id = res.data;");
      expect(guard, `${name}: the total guard exists`).toBeGreaterThan(-1);
      expect(guard, `${name}: total guard before the re-throw`).toBeLessThan(rethrow);
      expect(rethrow, `${name}: re-throw before the unwrap`).toBeLessThan(unwrap);
    }
    // and the two success side effects come after the unwrap, never before it
    expect(fresh.indexOf("const id = res.data;")).toBeLessThan(fresh.indexOf("setSavedId(id);"));
    expect(version.indexOf("const id = res.data;")).toBeLessThan(version.indexOf('router.push("/quotations");'));
  });

  it("multi-quote: the same order, and the push comes last", () => {
    const block = multi.slice(multi.indexOf("const res = await saveQuotation({"));
    const guard = block.indexOf("if (!isSaveResult(res))");
    const rethrow = block.indexOf("if (!res.ok) throw asRefusal(res.message);");
    const unwrap = block.indexOf("const id = res.data;");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(rethrow);
    expect(rethrow).toBeLessThan(unwrap);
    expect(unwrap, "and only then is a sales itinerary opened")
      .toBeLessThan(block.indexOf("router.push(`/quotations/${id}/sales-itinerary`);"));
  });
});
