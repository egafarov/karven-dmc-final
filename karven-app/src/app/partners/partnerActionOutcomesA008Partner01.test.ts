// A-008 PARTNER-01 — the last two MARKED THROWS in the partner actions.
//
// THE DEFECT. `refuse()` writes `KARVEN_REFUSED:` into a thrown message so the browser can tell
// "the server decided no" apart from "the answer was lost". In a PRODUCTION build Next replaces a
// THROWN server-action message with generic page text plus a digest — the marker goes with the
// words. `classifySaveError` therefore found no marker, every refusal classified `unconfirmed`,
// and both screens that press `savePartnerPaxTiers` painted AMBER: "this may already be saved,
// open the partner and check". Said over the Admin/Master gate, which runs before any database
// call, that is a false statement about the record — and it is the same sentence an operator is
// taught to trust when a row really might exist.
//
// THE CURE, and why it took three slices. A returned value is ordinary serialized data; Next does
// not rewrite it. PARTNER-WRITE-01 converted six partner writes but could not convert this one:
// it is SHARED with the quotation builder, and returning while the builder still awaited a throw
// would have turned a refusal into a silent success there. This slice owns both screens, so the
// action and BOTH of its callers move together. There are exactly two callers; §2 proves it.
//
// WHAT THIS FILE PROVES:
//   §1 the action's boundary — every exit, and which of them is deliberately still a throw
//   §2 the two callers, and that there are only two
//   §3 the allow-list, RE-DERIVED for this exact statement and EXECUTED
//   §4 role and office-tree permissions are unchanged — this slice moved answers, not authority
//   §5 nothing technical can reach either screen
//   §6 what is still owed
//
// Client components use hooks, so the screens are pinned as SOURCE and the pure module is
// EXECUTED. Imports are relative: `@/` does not resolve under vitest.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type PartnerWriteResult,
  PARTNER_WRITE_SUBJECTS, PARTNER_NOT_PERMITTED_REASONS, PARTNER_INVALID_MESSAGES,
  PARTNER_PAX_TIERS_OTHER_OFFICE, PARTNER_PAX_TIERS_INVALID, PARTNER_PAX_TIERS_FORBIDDEN_TOKEN,
  partnerWriteMessage, partnerWriteScreenMessage, partnerUnconfirmedMessage,
  isPartnerWriteResult, classifyPaxTiersWriteError,
} from "../../lib/partner/writeOutcome";
import { DB_REFUSAL_TEXT, isDatabaseInternalMessage } from "../../lib/ui/saveOutcome";
import { canUsePartnerCatalogue } from "../../lib/partner/catalogueAccess";
import { validatePartnerPaxTiersInput, PAX_TIERS_MAX } from "../../lib/pricing/paxTiers";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const APP = resolve(SRC, "..");
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
/** Comment-stripped: a claim about shipped code must never be satisfied by prose about it. */
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const code = (...p: string[]): string => strip(raw(...p));
const count = (h: string, n: string): number => h.split(n).length - 1;

const ACTIONS = ["app", "partners", "actions.ts"] as const;
const CARD = ["app", "partners", "[id]", "PartnerDetailClient.tsx"] as const;
const BUILDER = ["app", "quote", "QuoteClient.tsx"] as const;
const OUTCOME = ["lib", "partner", "writeOutcome.ts"] as const;

const MIGRATIONS = join(APP, "supabase", "migrations");
const MIGRATION_FILES = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
const migration = (f: string): string =>
  readFileSync(join(MIGRATIONS, f), "utf8").replace(/\r\n/g, "\n");

/** The body of one exported action, brace-balanced from its declaration. */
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

/** The quotation builder's pax-tier handler, sliced out. The two save handlers beside it keep
 *  their own browser-side re-throw idiom, so a file-wide claim here would be about them too. */
const paxHandler = (): string => {
  const q = code(...BUILDER);
  const at = q.indexOf("async function saveTiersAsPartnerDefault()");
  const end = q.indexOf("const onPartnerPicked =", at);
  return at < 0 || end < 0 ? "" : q.slice(at, end);
};

/** Every fragment that must never reach an operator, from the brief's own list. */
const BANNED: readonly string[] = [
  "digest", "Application error", "PGRST", "42501", "permission denied", "row-level",
  "constraint", "foreign key", "TypeError", "Failed to fetch",
  "server-side exception", "Server Components render",
];
const assertClean = (text: string, label: string): void => {
  for (const b of BANNED)
    expect(`${label} leaks "${b}": ${text.toLowerCase().includes(b.toLowerCase())}`)
      .toBe(`${label} leaks "${b}": false`);
  expect(isDatabaseInternalMessage(text), `${label} reads like a driver`).toBe(false);
};

/* ─────────── §1 THE ACTION'S BOUNDARY ─────────── */

describe("§1 — savePartnerPaxTiers answers, and every exit is accounted for", () => {
  it("the signature RETURNS the partner union", () => {
    const a = code(...ACTIONS);
    expect(a).toContain(
      "export async function savePartnerPaxTiers(partnerId: string, tiers: PaxTier[] | null): Promise<PartnerWriteResult> {",
    );
  });

  it("no marked throw is left anywhere in the partner actions", () => {
    // The mission, stated as one assertion. PR #165's Revisor inventory said two remained; both
    // were in this action, and both are returns now.
    const a = code(...ACTIONS);
    expect(count(a, "refuse("), "the marker builder is not called at all").toBe(0);
    expect(a, "…nor is the marker written by hand").not.toContain("KARVEN_REFUSED");
    expect(a, "…nor imported").not.toContain(", refuse }");
    expect(a).toContain('import { isDatabaseInternalMessage } from "@/lib/ui/saveOutcome";');
    // …and the rule that replaced it lives in the PURE module, where a test can execute it
    // instead of reading a transcript of it.
    expect(a, "the action imports the classifier rather than restating it")
      .toContain("PARTNER_PAX_TIERS_INVALID, classifyPaxTiersWriteError,");
    expect(code(...OUTCOME))
      .toContain("export function classifyPaxTiersWriteError(err?: PartnerDriverError | null): PartnerWriteResult | null {");
    expect(code(...OUTCOME), "the answered/lost rule is imported, not restated")
      .toContain("databaseAnswered(err?.code)");
  });

  it("the four decided exits RETURN, in the order they were always evaluated in", () => {
    const b = actionBody(code(...ACTIONS), "savePartnerPaxTiers");
    const at = (needle: string): number => {
      const i = b.indexOf(needle);
      expect(i, `non-vacuity: ${needle}`).toBeGreaterThan(-1);
      return i;
    };
    const gate = at('if (!canUsePartnerCatalogue(role)) return { kind: "not_permitted" };');
    const validate = at("clean = validatePartnerPaxTiersInput(tiers);");
    const write = at('.update({ default_pax_tiers: clean, updated_at: new Date().toISOString() })');
    const decided = at("const decided = classifyPaxTiersWriteError(error);");
    expect(gate, "the role gate is still FIRST").toBeLessThan(validate);
    expect(validate, "validation still runs before the write").toBeLessThan(write);
    expect(write, "and the driver error is classified after it").toBeLessThan(decided);
    expect(b).toContain("if (decided) return decided;");
    expect(b).toContain('return { kind: "invalid", message: m && !isDatabaseInternalMessage(m) ? m : PARTNER_PAX_TIERS_INVALID };');
    expect(b).toContain('return { kind: "saved" };');
    // Position is not enough: a conditional in front of the validator leaves every index where it
    // was and skips the check entirely. The mutation gate found exactly that, so the whole
    // statement is pinned — the validator is UNGUARDED and runs on every call.
    expect(b, "validation is not standing behind any condition").toContain(
      "let clean: ReturnType<typeof validatePartnerPaxTiersInput>;\n  try {\n    clean = validatePartnerPaxTiersInput(tiers);\n  } catch (e) {",
    );
    expect(count(b, "validatePartnerPaxTiersInput(tiers)"), "called exactly once").toBe(1);
    expect(b, "…and no branch is wrapped around it").not.toMatch(/if\s*\([^)]*\)\s*try\s*\{/);
  });
});

describe("§1b — the two exits that are deliberately still THROWS", () => {
  it("a lost answer is not a decision, and is not returned as one", () => {
    const b = actionBody(code(...ACTIONS), "savePartnerPaxTiers");
    expect(count(b, "throw new Error(PAX_TIERS_LOST_ANSWER);"), "the lost answer and the zero-row answer").toBe(2);
    // It is UNMARKED. Marking it would make "we do not know" classify as "the server refused",
    // which is the expensive mistake: it tells an operator nothing was written when a row may
    // exist. Amber is the cheap one, and amber is what a bare rejection already means.
    const a = code(...ACTIONS);
    expect(a).toContain("const PAX_TIERS_LOST_ANSWER =");
    expect(a, "the sentence itself carries no marker").not.toContain("KARVEN_REFUSED");
  });

  it("the zero-row answer keeps PARTNER-WRITE-01's amber — this slice changed transport, not verdicts", () => {
    // PRESERVED, and worth saying out loud because it is a real divergence: the six sibling
    // actions answer `not_found` for exactly this shape, and this one says "we do not know".
    // PARTNER-WRITE-01 chose that deliberately. Converging them changes what an operator is told
    // and belongs to its own slice.
    const b = actionBody(code(...ACTIONS), "savePartnerPaxTiers");
    expect(b).toContain("if (!data?.length) throw new Error(PAX_TIERS_LOST_ANSWER);");
    expect(b, "it did NOT quietly become a red not_found").not.toContain('return { kind: "not_found" };');
    // …and the siblings still say not_found, so the divergence is visible rather than lost.
    for (const sibling of ["updatePartner", "setContactActive"])
      expect(actionBody(code(...ACTIONS), sibling), sibling).toContain('if (!data?.length) return { kind: "not_found" };');
  });

  it("nothing reads the thrown sentence — not on the card, not in the builder's handler", () => {
    const READERS = ["e.message", "err.message", "String(e)", "refusalMessage(", "classifySaveError("];
    // The whole partner card: it has no marker reader left at all.
    const c = code(...CARD);
    for (const r of READERS)
      expect(`the card reads ${r}: ${c.includes(r)}`).toBe(`the card reads ${r}: false`);
    // The builder, scoped to THIS handler. Its quotation and template handlers still classify
    // their own throws, and must: those are re-thrown in the BROWSER, where nothing masks them.
    const h = paxHandler();
    expect(h.length, "non-vacuity: the builder handler was located").toBeGreaterThan(200);
    for (const r of READERS)
      expect(`the builder's tiers handler reads ${r}: ${h.includes(r)}`)
        .toBe(`the builder's tiers handler reads ${r}: false`);
  });
});

/* ─────────── §2 THE CALLERS — AND THERE ARE ONLY TWO ─────────── */

describe("§2 — both consumers were converted, and nothing else calls this action", () => {
  it("EXHAUSTIVE: exactly two files in src/ call savePartnerPaxTiers", () => {
    // The claim that makes a shared contract change safe. A third caller would now be reading a
    // result object as if it were `void` — which is to say, treating every refusal as a success.
    const walk = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
        d.isDirectory() ? walk(join(dir, d.name))
          : /\.tsx?$/.test(d.name) ? [join(dir, d.name)] : []);
    const callers = walk(SRC)
      .filter((f) => !/\.test\.tsx?$/.test(f))
      .filter((f) => readFileSync(f, "utf8").includes("savePartnerPaxTiers("))
      .map((f) => f.slice(SRC.length + 1).replace(/\\/g, "/"))
      .sort();
    expect(callers).toEqual([
      "app/partners/[id]/PartnerDetailClient.tsx",
      "app/partners/actions.ts",
      "app/quote/QuoteClient.tsx",
    ]);
  });

  it("the partner card reads the union through the same total guard as its seven siblings", () => {
    const c = code(...CARD);
    expect(c).toContain("const answer = partnerWriteScreenMessage(await savePartnerPaxTiers(props.partnerId, next), SUBJECT_PAX_TIERS);");
    expect(c, "anything that is not a confirmed save returns before touching state")
      .toContain('if (answer.tone !== "ok") { setMsg(answer); return; }');
    expect(c, "a rejection is the honest amber, and nothing else").toContain("setMsg(partnerUnconfirmedMessage(SUBJECT_PAX_TIERS));");
  });
});

describe("§2b — the builder's handler, and what it deliberately does NOT borrow", () => {
  it("it guards the shape first, and only a saved answer reports success", () => {
    const h = paxHandler();
    expect(h).toContain("const res = await savePartnerPaxTiers(partnerId, structuredClone(tiers));");
    expect(h).toContain("if (!isPartnerWriteResult(res)) {");
    expect(h).toContain('} else if (res.kind === "saved") {');
    expect(h, "the refusal's own words, from the shared vocabulary")
      .toContain("partnerWriteMessage(res, PARTNER_WRITE_SUBJECTS.savePaxTiers)");
    expect(h, "text and tone are set together, so they cannot drift").toContain("setPartnerTiersTone(shown.tone);");
  });

  it("the success sentence is UNCHANGED — it says what this quotation is not", () => {
    // The one thing the shared subject cannot say from here: that the open quotation and its
    // saved versions were not rewritten. LEG-009 lives in this sentence.
    const h = paxHandler();
    expect(h).toContain(
      'setPartnerTiersMsg("Partner default replaced ✓ (future/new quotations inherit it; this quotation and saved versions are unchanged)");',
    );
  });

  it("it keeps its OWN amber, because the partner card's would name the wrong page", () => {
    const h = paxHandler();
    expect(count(h, "setPartnerTiersMsg(UNCONFIRMED_PARTNER_TIERS);"), "unrecognised shape, and rejection").toBe(2);
    expect(h, "the partner screen's sentence says 'reload this page' — wrong advice from here")
      .not.toContain("partnerUnconfirmedMessage");
    expect(h, "…and the screen translator would substitute it silently").not.toContain("partnerWriteScreenMessage");
  });

  it("the operator's tier rows are never touched by a refusal", () => {
    const h = paxHandler();
    for (const mutate of ["setTiers(", "setOverrides(", "setTiersOrigin("])
      expect(`the handler calls ${mutate}: ${h.includes(mutate)}`).toBe(`the handler calls ${mutate}: false`);
  });
});

/* ─────────── §3 THE ALLOW-LIST, RE-DERIVED FOR THIS EXACT STATEMENT ─────────── */

describe("§3 — which errors this UPDATE can actually raise, read off the migrations", () => {
  it("only ONE before-trigger on public.partner watches default_pax_tiers", () => {
    // The statement is `update partner set default_pax_tiers, updated_at where id = ?`. A trigger
    // that watches other columns cannot fire on it, so it cannot be a source of refusal here.
    const corpus = MIGRATION_FILES.map(migration).join("\n");
    const created = [...corpus.matchAll(/create trigger\s+(\w+)\s+([^;]*?)\s+on public\.partner\s/gi)]
      .map((m) => ({ name: m[1], when: m[2].replace(/\s+/g, " ").trim().toLowerCase() }));
    expect(created.length, "non-vacuity: partner triggers were found").toBeGreaterThan(3);
    const before = created.filter((t) => t.when.startsWith("before"));
    const watchesTiers = before.filter((t) => t.when.includes("default_pax_tiers"));
    expect(watchesTiers.map((t) => t.name)).toEqual(["partner_pax_tiers_guard"]);
    // …and the other before-triggers watch columns this statement does not set. Pinned as a SET,
    // so widening one of their column lists — or adding a third guard — fails here and forces the
    // allow-list above to be re-derived rather than inherited.
    const others = [...new Set(
      before.filter((t) => !t.when.includes("default_pax_tiers")).map((t) => `${t.name}: ${t.when}`),
    )].sort();
    expect(others).toEqual([
      "partner_geography_guard: before insert or update of country_code, city_id",
      "partner_payment_policy_guard: before insert or update of payment_term_code, payment_method, prepayment_days_before_arrival, credit_days",
    ]);
  });

  it("that guard raises a TOKEN under 42501 — the SAME code a plain RLS denial carries", () => {
    // This is why no bare SQLSTATE allow-list works on this path, and why PR #166's {P0001,23514}
    // and PR #167's shape gate were both re-derived rather than copied.
    const m = migration("0067_partner_pax_tiers.sql");
    expect(m).toContain("raise exception 'PARTNER_PAX_TIERS_FORBIDDEN' using errcode = 'insufficient_privilege';");
    expect(m).toContain("before insert or update of default_pax_tiers on public.partner");
    // It is a bare SCREAMING_SNAKE token, not a sentence — nothing an operator could read.
    expect(PARTNER_PAX_TIERS_FORBIDDEN_TOKEN).toMatch(/^[A-Z_]+$/);
    expect(PARTNER_PAX_TIERS_FORBIDDEN_TOKEN, "no spaces, so it is not prose").not.toContain(" ");
  });
});

describe("§3b — EXECUTED: the classifier, over every error this path can produce", () => {
  it("the named 0067 condition becomes KARVEN's own office-tree sentence", () => {
    for (const code of ["42501", "P0001", null, undefined])
      expect(classifyPaxTiersWriteError({ message: "PARTNER_PAX_TIERS_FORBIDDEN", code }), String(code))
        .toEqual({ kind: "not_permitted", reason: PARTNER_PAX_TIERS_OTHER_OFFICE });
    // Matched by NAME, so it survives the guard being re-raised with a different errcode. The
    // token itself is never rendered.
    const shown = partnerWriteMessage(
      { kind: "not_permitted", reason: PARTNER_PAX_TIERS_OTHER_OFFICE }, PARTNER_WRITE_SUBJECTS.savePaxTiers,
    );
    expect(shown.text).not.toContain(PARTNER_PAX_TIERS_FORBIDDEN_TOKEN);
    assertClean(shown.text, "office-tree refusal");
  });

  it("a plain RLS denial carries the SAME 42501 and is NOT admitted as authored prose", () => {
    const rls = classifyPaxTiersWriteError({
      message: 'new row violates row-level security policy for table "partner"', code: "42501",
    });
    expect(rls, "it is a decision — but a neutral one").toEqual({ kind: "not_saved" });
    const shown = partnerWriteMessage(rls as PartnerWriteResult, PARTNER_WRITE_SUBJECTS.savePaxTiers);
    expect(shown.text).toBe(DB_REFUSAL_TEXT);
    assertClean(shown.text, "rls denial");
  });

  it("the 0067 CHECK is a decision too, and equally wordless", () => {
    expect(migration("0067_partner_pax_tiers.sql")).toContain("add constraint partner_default_pax_tiers_shape check (");
    const chk = classifyPaxTiersWriteError({
      message: 'new row for relation "partner" violates check constraint "partner_default_pax_tiers_shape"',
      code: "23514",
    });
    expect(chk).toEqual({ kind: "not_saved" });
    assertClean(partnerWriteMessage(chk as PartnerWriteResult, PARTNER_WRITE_SUBJECTS.savePaxTiers).text, "check violation");
  });
});

describe("§3c — EXECUTED: a LOST answer is not a decision, and the classifier says so", () => {
  it("no SQLSTATE means no verdict — null, every time", () => {
    // CC-26: postgrest-js does NOT throw on transport failure. A dropped socket, an aborted
    // request and a non-JSON 5xx all arrive in the SAME `error` field a constraint violation
    // arrives in, and the write is never auto-retried. The CODE is the only discriminator.
    for (const lost of [
      undefined, null, {}, { message: "TypeError: Failed to fetch" },
      { message: "fetch failed", code: null }, { message: "socket hang up", code: undefined },
      { message: "<html>502 Bad Gateway</html>", code: "" }, { message: "aborted", code: "   " },
    ]) expect(classifyPaxTiersWriteError(lost), JSON.stringify(lost) ?? "nullish").toBeNull();
  });

  it("…and a lost answer becomes amber on BOTH screens, never a refusal", () => {
    const card = partnerUnconfirmedMessage(PARTNER_WRITE_SUBJECTS.savePaxTiers);
    expect(card.tone).toBe("warn");
    expect(card.text, "it says we do not know").toContain("could not confirm");
    expect(card.text, "…and where to look").toContain("check");
    assertClean(card.text, "card amber");
    // The builder's own sentence, read off the shared module rather than restated here.
    const ui = raw("lib", "ui", "saveOutcome.ts");
    const at = ui.indexOf("export const UNCONFIRMED_PARTNER_TIERS =");
    expect(at, "non-vacuity: the builder's amber sentence exists").toBeGreaterThan(-1);
    const sentence = ui.slice(at, ui.indexOf(";", at));
    expect(sentence, "it names the OTHER screen, which is the whole point").toContain("Open the partner");
    expect(sentence, "…and it names the role rule, the commonest cause").toContain("office-tree");
  });

  it("a classifier that answered for every input would not be a classifier", () => {
    // NON-VACUITY for the rule above: the function must distinguish, not default.
    expect(classifyPaxTiersWriteError({ code: "23505", message: "duplicate key value violates" })).not.toBeNull();
    expect(classifyPaxTiersWriteError({ message: "duplicate key value violates" })).toBeNull();
  });
});

/* ─────────── §4 PERMISSIONS — MOVED ANSWERS, NOT AUTHORITY ─────────── */

describe("§4 — the role and office-tree rules are exactly what they were", () => {
  it("EXECUTED: the application gate still admits exactly Admin and Master", () => {
    for (const r of ["admin", "master"]) expect(canUsePartnerCatalogue(r), r).toBe(true);
    for (const r of ["supervisor", "finance", "regular", "Admin", "MASTER", "", " admin", null, undefined, 0, {}])
      expect(canUsePartnerCatalogue(r as unknown), String(r)).toBe(false);
  });

  it("the gate is the bare shared predicate, and it is the FIRST thing after the context", () => {
    const b = actionBody(code(...ACTIONS), "savePartnerPaxTiers");
    const ctx = b.indexOf("await context();");
    const gate = b.indexOf('if (!canUsePartnerCatalogue(role)) return { kind: "not_permitted" };');
    expect(ctx, "non-vacuity: the context is read").toBeGreaterThan(-1);
    expect(gate).toBeGreaterThan(ctx);
    for (const io of [".from(", ".rpc(", ".insert(", ".update(", ".delete("])
      expect(`something ${io} runs before the gate: ${b.slice(ctx, gate).includes(io)}`)
        .toBe(`something ${io} runs before the gate: false`);
    expect(b, "no extra term is bolted on").not.toMatch(/canUsePartnerCatalogue\(role\)\s*(&&|\|\|)/);
    expect(b, "and no role STRING is compared here").not.toMatch(/role\s*[!=]==?\s*["']/);
  });

  it("the 0067 guard is untouched, and its two roles still match the application's", () => {
    const m = migration("0067_partner_pax_tiers.sql");
    expect(m).toContain("if private.auth_role() = 'admin'");
    expect(m).toContain("or (private.auth_role() = 'master' and private.auth_can_see_office(new.office_id)) then");
    for (const widened of ["'supervisor'", "'finance'", "'regular'"])
      expect(`0067 admits ${widened}: ${m.includes(widened)}`).toBe(`0067 admits ${widened}: false`);
  });

  it("no migration was added or changed by this slice", () => {
    // HOTEL-RLS-01 took 0083. The absolute count and the fixed head are replaced by the REGISTER
    // this repo already prefers (staySnapshotHotelIdGuard NIT-2): name every file above 0082 with
    // its owning slice. A migration from THIS slice would still be unnamed here and still fail.
    expect(MIGRATION_FILES.length, "the migrations directory was really read").toBeGreaterThan(50);
    expect(MIGRATION_FILES.filter((f) => Number(f.slice(0, 4)) > 82).sort(), "this slice adds no migration").toEqual([
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT this slice.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT this slice.
    ]);
  });
});

/* ─────────── §5 NOTHING TECHNICAL REACHES EITHER SCREEN ─────────── */

describe("§5 — every sentence this path can render, checked one by one", () => {
  it("EXECUTED: every outcome of the pax-tier subject renders clean", () => {
    const s = PARTNER_WRITE_SUBJECTS.savePaxTiers;
    const outcomes: readonly PartnerWriteResult[] = [
      { kind: "saved" }, { kind: "saved", note: "Partner default removed — this partner inherits the global ladder again." },
      { kind: "not_permitted" }, { kind: "not_permitted", reason: PARTNER_PAX_TIERS_OTHER_OFFICE },
      { kind: "invalid", message: PARTNER_PAX_TIERS_INVALID },
      { kind: "not_found" }, { kind: "not_saved" },
    ];
    for (const o of outcomes) {
      const shown = partnerWriteMessage(o, s);
      assertClean(shown.text, o.kind);
      expect(shown.text.length, o.kind).toBeGreaterThan(12);
      expect(["ok", "warn", "err"]).toContain(shown.tone);
    }
    expect(partnerWriteMessage({ kind: "saved" }, s).tone).toBe("ok");
    for (const o of outcomes.slice(2)) expect(partnerWriteMessage(o, s).tone, o.kind).toBe("err");
  });

  it("EXECUTED: the two NEW authored sentences are clean and are in their catalogues", () => {
    for (const [label, sentence] of [
      ["office-tree reason", PARTNER_PAX_TIERS_OTHER_OFFICE],
      ["invalid fallback", PARTNER_PAX_TIERS_INVALID],
    ] as const) assertClean(sentence, label);
    expect(PARTNER_NOT_PERMITTED_REASONS).toContain(PARTNER_PAX_TIERS_OTHER_OFFICE);
    expect(PARTNER_INVALID_MESSAGES).toContain(PARTNER_PAX_TIERS_INVALID);
    // They name no table, column, policy, trigger or role-check location. ("partner" itself is a
    // business word an operator uses daily — it is the COMPANY, not the table, and banning it
    // would ban the vocabulary the whole screen is written in.)
    for (const sentence of [PARTNER_PAX_TIERS_OTHER_OFFICE, PARTNER_PAX_TIERS_INVALID])
      for (const internal of ["public.", "pg_", "trigger", "policy", "default_pax_tiers",
        "0067", "SQLSTATE", "errcode", "auth_role"])
        expect(`"${sentence.slice(0, 16)}" names ${internal}: ${sentence.toLowerCase().includes(internal.toLowerCase())}`)
          .toBe(`"${sentence.slice(0, 16)}" names ${internal}: false`);
  });
});

describe("§5b — the validator's own sentences are relayed, and only if they are OURS", () => {
  it("EXECUTED: every sentence the shared row validator throws is authored and clean", () => {
    const thrown: string[] = [];
    const grab = (input: unknown): void => {
      try { validatePartnerPaxTiersInput(input as never); }
      catch (e) { thrown.push(e instanceof Error ? e.message : String(e)); }
    };
    grab("not a list");
    grab([]);
    grab(Array.from({ length: PAX_TIERS_MAX + 1 }, () => ({ pax: 2, veh: "sedan", pct: 0, pp: 0 })));
    grab([{ pax: 0, veh: "sedan", pct: 0, pp: 0 }]);
    expect(thrown.length, "non-vacuity: the validator really refuses these").toBe(4);
    for (const m of thrown) {
      assertClean(m, "validator sentence");
      // Each one is relayed verbatim into `invalid` — which is exactly what the action does.
      expect(isDatabaseInternalMessage(m), m.slice(0, 24)).toBe(false);
      const shown = partnerWriteMessage({ kind: "invalid", message: m }, PARTNER_WRITE_SUBJECTS.savePaxTiers);
      expect(shown.text).toBe(`${m} Nothing was changed.`);
      expect(shown.tone).toBe("err");
    }
  });

  it("EXECUTED: …and a sentence that reads like a driver is replaced, not relayed", () => {
    // The floor. If a future edit ever let driver text into that catch, `authoredOnly` swaps it.
    const poisoned = partnerWriteMessage(
      { kind: "invalid", message: 'permission denied for table "partner"' }, PARTNER_WRITE_SUBJECTS.savePaxTiers,
    );
    expect(poisoned.text).toBe(`${DB_REFUSAL_TEXT} Nothing was changed.`);
    assertClean(poisoned.text, "poisoned validator sentence");
    // …and the action asks the same question before it relays, so the swap is not the only guard.
    expect(actionBody(code(...ACTIONS), "savePartnerPaxTiers"))
      .toContain("m && !isDatabaseInternalMessage(m) ? m : PARTNER_PAX_TIERS_INVALID");
  });
});

/* ─────────── §5c THE TOTAL GUARD ─────────── */

describe("§5c — a malformed answer degrades to amber, and never to a confident refusal", () => {
  it("EXECUTED: isPartnerWriteResult accepts the new shape and rejects its near misses", () => {
    expect(isPartnerWriteResult({ kind: "not_permitted" }), "the plain gate refusal").toBe(true);
    expect(isPartnerWriteResult({ kind: "not_permitted", reason: PARTNER_PAX_TIERS_OTHER_OFFICE })).toBe(true);
    for (const bad of [
      { kind: "not_permitted", reason: "" }, { kind: "not_permitted", reason: "   " },
      { kind: "not_permitted", reason: null }, { kind: "not_permitted", reason: 7 },
    ]) expect(isPartnerWriteResult(bad), JSON.stringify(bad)).toBe(false);
  });

  it("EXECUTED: and anything unrecognised is the same amber a rejection produces", () => {
    const amber = partnerUnconfirmedMessage(PARTNER_WRITE_SUBJECTS.savePaxTiers);
    for (const junk of [
      undefined, null, "", "saved", 0, 1, true, [], {}, { ok: true }, { kind: "" },
      { kind: "not_permitted", reason: "" }, { kind: "invalid" }, { kind: "noted", message: " " },
      Promise.resolve({ kind: "saved" }),
    ]) expect(partnerWriteScreenMessage(junk, PARTNER_WRITE_SUBJECTS.savePaxTiers), String(junk)).toEqual(amber);
    expect(amber.tone).toBe("warn");
  });

  it("EXECUTED: an unrecognised answer is never read as SUCCESS by either screen", () => {
    // The card decides by TONE, the builder by `res.kind === "saved"` behind a total guard.
    // Both reject `{ ok: true }`, which is the shape a careless refactor to SaveResult would give.
    expect(partnerWriteScreenMessage({ ok: true }, PARTNER_WRITE_SUBJECTS.savePaxTiers).tone).toBe("warn");
    expect(isPartnerWriteResult({ ok: true })).toBe(false);
    const h = paxHandler();
    expect(h.indexOf("if (!isPartnerWriteResult(res)) {"), "the guard runs BEFORE the kind is read")
      .toBeLessThan(h.indexOf('res.kind === "saved"'));
  });
});

/* ─────────── §6 WHAT IS STILL OWED ─────────── */

describe("§6 — the remaining A-008 inventory in this file, named rather than implied", () => {
  it("the three /partners LIST actions still throw, and are still out of scope", () => {
    // They are pressed on the list screen's review panel, which this slice does not own. None of
    // them MARKS anything, so none of them is an A-008 marked-throw defect — what they have is a
    // different one: `throw new Error(error.message)` relays driver text across the boundary,
    // where production masks it into a digest. That is its own slice.
    const a = code(...ACTIONS);
    expect(a).toContain("export async function approveCityRequest(requestId: string, partnerId?: string | null): Promise<string> {");
    expect(a).toContain("export async function rejectCityRequest(requestId: string, reason: string, partnerId?: string | null): Promise<void> {");
    expect(a).toContain("export async function createPartner(input: CreatePartnerInput): Promise<SaveResult<string>> {");
    for (const fn of ["approveCityRequest", "rejectCityRequest"])
      expect(actionBody(a, fn), `${fn} still relays the driver's sentence`).toContain("throw new Error(error.message);");
    // …and none of them is marked, so this slice's claim — no marked throw remains — holds.
    expect(count(a, "refuse("), "no marker anywhere in the file").toBe(0);
  });

  it("createPartner's own lost-answer throw is untouched, and still unmarked", () => {
    const b = actionBody(code(...ACTIONS), "createPartner");
    expect(b).toContain("throw new Error(PARTNER_CREATE_UNCONFIRMED);");
    expect(b, "its three DECIDED outcomes still return").toContain('return refused("WRITE_REFUSED", PARTNER_CREATE_REFUSED);');
  });

  it("the seven detail-screen writes now ALL answer with the union", () => {
    const a = code(...ACTIONS);
    const brands = code("app", "settings", "brandActions.ts");
    for (const fn of ["updatePartner", "savePartnerGeography", "requestCity", "addContact",
      "setContactActive", "savePartnerPaxTiers"])
      expect(a, fn).toContain(`): Promise<PartnerWriteResult> {`);
    expect(a.match(/\): Promise<PartnerWriteResult> \{/g)?.length, "six here, plus setPartnerDefaultBrand").toBe(6);
    expect(brands).toContain("PartnerWriteResult");
  });
});
