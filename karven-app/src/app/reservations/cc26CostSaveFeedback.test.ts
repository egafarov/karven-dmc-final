/**
 * CC-26 — COST-LINE SAVE FEEDBACK.
 *
 * A money screen must say which of three things happened: it saved, we refused it, or we do not
 * know. Before this slice the cost-line area had two tones and one of them was a lie — every
 * failure, including a lost answer, read as a confident red "failed", and the operator pressed
 * save again. That is how a second cost line lands on a reservation.
 *
 * These tests pin BOTH halves and the ORDER between them, because the order is the safety
 * property: `classifySaveError` treats only MARKED errors as refusals and everything else as
 * unconfirmed. Wire the UI up first and real refusals turn amber "maybe saved" — worse than what
 * we started with. So the server marks first; these tests fail if it ever stops.
 *
 * The sharpest rule here is dbFailure(): a database `error` object is NOT evidence of a decision.
 * supabase-js returns transport failures in the same field as constraint violations, so only the
 * Postgres/PostgREST CODE can tell "we said no" from "we never answered".
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  REFUSAL_MARKER, DB_REFUSAL_TEXT, classifySaveError, refusalMessage, isDatabaseInternalMessage,
} from "../../lib/ui/saveOutcome";

// A-008 MONEY-01 — the discriminator and the sentences moved to a PURE module, so several pins
// below stopped being string matches and became calls. Both are imported: the source, for the
// claims that are genuinely about how the code is written, and the functions, for the rest.
import {
  AUTHORED_DB_CODES, authoredOrNeutral, classifyWriteError, COST_LOST_ANSWER,
} from "../../lib/reservation/costWriteOutcome";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const actions = read("app", "reservations", "costActions.ts");
const outcome = read("lib", "reservation", "costWriteOutcome.ts");
const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");

/** Pull an exported string constant out of the client source rather than importing it.
 *  ReservationDetailClient is a `"use client"` module pulling in server actions and Next runtime
 *  imports; importing it here to reach three strings would make this test depend on that whole
 *  graph loading under vitest. Extracting keeps the pin exact — reword the constant and this fails. */
function uiConst(name: string): string {
  const m = ui.match(new RegExp(`export const ${name}\\s*=\\s*\\n?\\s*"([^"]+)";`));
  expect(m, `${name} must be exported from ReservationDetailClient`).toBeTruthy();
  return m![1];
}
const AMBER_EDIT = uiConst("UNCONFIRMED_COST_LINE");
const AMBER_ADD = uiConst("UNCONFIRMED_COST_LINE_ADD");
const AMBER_DRAFT = uiConst("UNCONFIRMED_COST_DRAFT");
const AMBER_COMMISSION_ADD = uiConst("UNCONFIRMED_COMMISSION_ADD");
const AMBER_DELETE = uiConst("UNCONFIRMED_COST_LINE_DELETE");
const AMBER_COMMISSION_EDIT = uiConst("UNCONFIRMED_COMMISSION_EDIT");
const AMBER_COMMISSION_DELETE = uiConst("UNCONFIRMED_COMMISSION_DELETE");
const STALE_ON_REFUSAL = uiConst("REFUSED_SCREEN_VALUE_STALE");
const ALL_AMBER = {
  edit: AMBER_EDIT, add: AMBER_ADD, draft: AMBER_DRAFT,
  commissionAdd: AMBER_COMMISSION_ADD, commissionEdit: AMBER_COMMISSION_EDIT,
  delete: AMBER_DELETE, commissionDelete: AMBER_COMMISSION_DELETE,
};

/** Every cost/commission mutation CC-26 owns. setOptionReleaseDate is deliberately NOT here. */
const MONEY_ACTIONS = [
  "createDefaultCostLines", "addCostLine", "updateCostLine", "deleteCostLine",
  "addCommission", "updateCommission", "deleteCommission",
] as const;

/** Slice out one exported function's body so a pin cannot be satisfied by a neighbour. */
function body(src: string, name: string): string {
  const start = src.indexOf(`export async function ${name}(`);
  expect(start, `${name} must exist in costActions.ts`).toBeGreaterThan(-1);
  const rest = src.slice(start + 10);
  const next = rest.indexOf("\nexport ");
  return next === -1 ? rest : rest.slice(0, next);
}

/** Every index at which `needle` occurs — the reviewers caught this test checking only the first. */
function allIndexes(hay: string, needle: string): number[] {
  const out: number[] = [];
  for (let i = hay.indexOf(needle); i !== -1; i = hay.indexOf(needle, i + 1)) out.push(i);
  return out;
}

describe("CC-26 · server first — refusals are MARKED, database text is sanitised", () => {
  it("imports the three-tone vocabulary rather than restating it", () => {
    // A-008 MONEY-01 RESTATED — the sanitiser and the neutral sentence are consumed by the PURE
    // module now, so costActions imports only the two marker helpers its remaining throw needs.
    // The claim is unchanged: this file restates no vocabulary of its own.
    // A-008 COST-01 RESTATED — costActions imports NOTHING from the marker vocabulary now. The
    // two helpers it kept fed one wrapper and two marked-Error factories, all three reachable only
    // from `createDefaultCostLines`, and all three depended on a marker surviving the server
    // boundary — which it does not. The claim is the same one, at its end state: this file
    // restates no vocabulary of its own, and now constructs no marker either.
    expect(actions, "the marker vocabulary has left this file")
      .not.toContain('from "@/lib/ui/saveOutcome"');
    expect(outcome, "relative, because the tests import it directly").toContain('} from "../ui/saveOutcome";');
    expect(outcome).toContain("safeDatabaseMessage");
    expect(actions).not.toContain("KARVEN_REFUSED");
    // The pure module NAMES the marker in its header, explaining why a thrown one does not
    // survive production — that is prose about the defect, not a restatement of the vocabulary.
    // What matters is that it never CONSTRUCTS one, so the check is on code, not on text.
    expect(outcome.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, ""), "…and never builds one")
      .not.toContain("KARVEN_REFUSED");
  });

  it("A-008 COST-01 INVERTED — actionContext refusals are RETURNED, and `saveContext` is gone", () => {
    // This asserted `saveContext`'s marked throw. Marking a THROWN sentence was the best available
    // cure when CC-26 was written and it could not work in production: Next replaces a thrown
    // server-action message with generic page text plus a digest, marker and all. So the sentence
    // it protected ("Not signed in.") arrived as amber over a gate that had touched nothing.
    //
    // `moneyContext` reads the SAME sentence on the server, where it is still intact, and hands it
    // back as data. `createDefaultCostLines` was `saveContext`'s only caller — the comment claiming
    // `setOptionReleaseDate` used it too was stale, that action calls `actionContext()` directly —
    // so the wrapper went with it. The claim is unchanged: every money action refuses a missing
    // context, and none of them invents one.
    expect(actions, "the marked wrapper is gone")
      .not.toContain("const saveContext = () => actionContext().catch((e) => { throw asRefusal(e); });");
    expect(actions, "…and so is every use of it").not.toContain("saveContext(");
    expect(actions).toContain("async function moneyContext(): Promise<{ ok: true; ctx: Ctx } | CostRefusal> {");
    expect(actions).toContain('catch (e) { return deny("NOT_PERMITTED", contextRefusalText(e)); }');
    for (const fn of MONEY_ACTIONS)
      expect(body(actions, fn), `${fn} must obtain its context through the answering gate`)
        .toContain("await moneyContext()");
  });

  it("a DATABASE error is only a refusal when it carries a CODE — the whole point of dbFailure", () => {
    // supabase-js returns a dropped socket / aborted request / non-JSON 5xx in the SAME `error`
    // field as a constraint violation, and never retries writes. Marking those as refusals would
    // promise "nothing was written" on the one failure that may well have committed.
    // A-008 MONEY-01 RESTATED — the rule is EXECUTED now, not matched.
    // A-008 COST-01 INVERTED — `dbFailure` is GONE. It was a marked-Error FACTORY: it RETURNED
    // `new Error(refuse(...))` for its one caller to throw a line later, which is the same defect
    // as a marked throw with an indirection in front of it — the marker still had to survive the
    // server boundary, and it does not. Its caller returns the decision now and reads the
    // discriminator directly, so there is still exactly one copy of it in the repo.
    expect(actions, "the marked-Error factory is gone")
      .not.toContain("function dbFailure(err: DriverError | null | undefined): Error {");
    expect(actions).not.toContain("new Error(refuse(");
    expect(actions, "the discriminator is read at the point of decision")
      .toContain("const answered = classifyWriteError(ei);");
    expect(actions).toContain('if (answered) return { kind: "refused", message: answered.message };');
    expect(actions, "…and a codeless answer is still the unmarked, amber throw")
      .toContain("throw lostAnswer();");
    // CALLED: a code is a decision, no code is a lost answer. This is what the string used to say.
    expect(classifyWriteError({ code: "23505", message: "duplicate key" })?.ok).toBe(false);
    expect(classifyWriteError({ code: "P0001", message: "Reservation is archived." }))
      .toEqual({ ok: false, code: "WRITE_REFUSED", message: "Reservation is archived." });
    for (const lost of [{ message: "TypeError: fetch failed" }, { message: "", code: "" }, {}, null, undefined])
      expect(classifyWriteError(lost), JSON.stringify(lost)).toBe(null);
    // and the comment must NOT re-assert the old, false rollback guarantee
    expect(actions).not.toContain("An RPC error means the transaction ROLLED BACK");
  });

  it("the LOST-ANSWER error object does not itself claim that nothing was written", () => {
    // The codeless branch used to throw DB_REFUSAL_TEXT, which opens "Nothing was written." Nobody
    // reads it today (the browser substitutes its own amber sentence), but an Error carrying the
    // one claim this module exists to avoid is a loaded gun: the next log line, error boundary or
    // caller that prints `e.message` reproduces the original duplicate-money bug exactly.
    // A-008 MONEY-01 RESTATED — the constant moved to the pure module and is now IMPORTED here
    // rather than scraped out of the source, which is a stronger form of the same claim.
    const text = COST_LOST_ANSWER;
    expect(outcome, "…and it is still a literal in one place").toContain("export const COST_LOST_ANSWER =");
    expect(text).not.toContain("Nothing was written");
    expect(text.toLowerCase()).toContain("may or may not");
    expect(DB_REFUSAL_TEXT, "…and DB_REFUSAL_TEXT is still the one that DOES promise it")
      .toContain("Nothing was written.");
    // unmarked → the browser reads it as unconfirmed, never as a refusal
    expect(classifySaveError(new Error(text))).toBe("unconfirmed");
    expect(text.startsWith(REFUSAL_MARKER)).toBe(false);
  });

  it("BOTH codes under which KARVEN raises its own sentences are allowed through", () => {
    // Read out of the migrations, not assumed. 0037 (ARCHIVED FINANCIAL LOCK) and 0073 raise with
    // `using errcode = 'check_violation'` → 23514; only 0039 raises bare P0001. An earlier version
    // allowed P0001 alone and so replaced 0037's "add an adjustment/correction entry instead of
    // editing" with "check the values and try again" — a loop no value change can leave.
    // A-008 MONEY-01 RESTATED — asserted where the rule lives, and then EXECUTED.
    expect(outcome).toContain('export const AUTHORED_DB_CODES: ReadonlySet<string> = new Set(["P0001", "23514"]);');
    expect([...AUTHORED_DB_CODES].sort()).toEqual(["23514", "P0001"]);
    expect(authoredOrNeutral({ code: "P0001", message: "Correction reason required." })).toBe("Correction reason required.");
    expect(authoredOrNeutral({ code: "23514", message: "Reservation is archived." })).toBe("Reservation is archived.");
    expect(authoredOrNeutral({ code: "42501", message: "permission denied for table x" })).toBe(DB_REFUSAL_TEXT);
    expect(authoredOrNeutral({ code: "P0001", message: 'relation "reservation_cost" does not exist' })).toBe(DB_REFUSAL_TEXT);
    const m0037 = readFileSync(join(process.cwd(), "supabase", "migrations", "0037_archived_financial_lock.sql"), "utf8");
    expect(m0037, "0037 must still raise as check_violation — if it changes, the allow-list must too")
      .toContain("using errcode = 'check_violation'");
    // a GENUINE check violation is still redacted, because its Postgres text is in the sign list
    expect(isDatabaseInternalMessage('new row for relation "reservation_cost" violates check constraint "x"')).toBe(true);
    // …while 0037's own sentence passes through untouched
    expect(isDatabaseInternalMessage("Reservation is archived — its financial values are locked. Add an adjustment/correction entry instead of editing.")).toBe(false);
  });

  it("PRE-CHECK reads are always refusals — the write was never attempted", () => {
    // Routing these through dbFailure told the operator a delete "may already be gone" when the
    // DELETE had never been issued, and an insert "may already be on the reservation" when nothing
    // had been inserted. A false maybe on a money screen is not a harmless one.
    // A-008 MONEY-01 RESTATED — the rule the wrapper applies moved to the pure module so a test
    // can CALL it.
    // A-008 COST-01 INVERTED — the wrapper is GONE. `preCheckFailure` was the second marked-Error
    // FACTORY, returning `new Error(refuse(...))` for its one caller to throw; the marker still had
    // to cross the server boundary, and it does not. Its two uses return the decision now.
    expect(actions, "the second marked-Error factory is gone")
      .not.toContain("const preCheckFailure = (err: DriverError | null | undefined): Error =>");
    expect(actions).not.toContain("preCheckFailure(");
    // every read that runs before a write on its path
    // FIVE: createDefaultCostLines has two (the reservation read AND the idempotency probe),
    // plus addCostLine, deleteCostLine and addCommission.
    // A-008 MONEY-01 RESTATED — 5 → 2 thrown + 3 returned.
    // A-008 COST-01 RESTATED — 2 thrown + 3 returned → FIVE returned. The count is the point and
    // it is kept: five pre-check reads are judged, every one of them as an unconditional refusal,
    // and there is no longer any difference in transport between them.
    expect(allIndexes(actions, "throw preCheckFailure(").length, "nothing throws one any more").toBe(0);
    expect(allIndexes(actions, "classifyPreCheckError(").length, "five pre-check reads, all returned").toBe(5);
    expect(allIndexes(actions, "return classifyPreCheckError(").length, "the three SaveResult actions").toBe(3);
    expect(allIndexes(actions, 'return { kind: "refused", message: classifyPreCheckError(').length,
      "…and the drafter's two, in its own vocabulary").toBe(2);
    expect(body(actions, "deleteCostLine"), "the linked-service-line probe runs before the delete")
      .toContain("if (el) return classifyPreCheckError(el);");
  });

  it("NO cost/commission path throws a bare or raw-database error any more", () => {
    for (const fn of MONEY_ACTIONS) {
      const b = body(actions, fn);
      // A-008 MONEY-01 RESTATED — every money action must still REFUSE, but the six converted ones
      // now do it by RETURNING. So the claim splits in two, and both halves are stronger than the
      // one they replace: a refusal must exist by one route or the other, and whatever a converted
      // action still throws must be the LOST ANSWER and nothing else. A returned refusal needs no
      // marker at all, which is the whole reason this slice exists.
      const throws = b.match(/throw (?:new Error\([^)]*|dbFailure\([^)]*\)|preCheckFailure\([^)]*\)|lostAnswer\(\))/g) ?? [];
      const returns = b.match(/return (?:deny\([^)]*\)|classifyPreCheckError\([^)]*\)|gate|money|adjustment|decided)\s*;/g) ?? [];
      expect(throws.length + returns.length, `${fn} should still refuse things`).toBeGreaterThan(0);
      for (const t of throws)
        expect(t, `${fn} has an unmarked throw that is not the lost answer: ${t}`)
          .toMatch(/refuse\(|dbFailure\(|preCheckFailure\(|lostAnswer\(\)/);
      // no path hands a driver message straight to the browser, under ANY variable name
      expect(b, `${fn} must not surface a raw driver message`).not.toMatch(/throw new Error\(\s*\w+\.message\s*\)/);
      // …and no path re-wraps a raw driver message either
      expect(b, `${fn} must route database text through dbFailure`).not.toMatch(/refuse\(\s*\w+\.message\s*\)/);
    }
  });

  it("the two SHARED guards are marked too — they are the phase gate and the archive rule", () => {
    // These are module-private, so the per-export scan above cannot see them. Unmark either and the
    // money gate or the archived-adjustment rule silently turns amber "may have completed".
    // A-008 MONEY-01 RESTATED — returned, not thrown, and the sentence is now a named constant so
    // the five sites that say it cannot drift apart. Same words, same condition.
    expect(actions).toContain('return deny("NOT_PERMITTED", COST_NOT_FOUND);');
    expect(actions, "the thrown form is gone from the converted paths")
      .not.toContain('throw new Error(refuse("Not found or not permitted."));');
    // Names the SAME three roles as the on-screen lock banner, and says what to do. The banner
    // listed only Master/Admin while phase.PRIVILEGED has always included finance.
    expect(actions).toContain('return deny("NOT_PERMITTED", TOUR_STARTED_MONEY);');
    expect(ui, "the lock banner must name the same three roles as the refusal")
      .toContain("Only <b>Finance</b>, <b>Master</b> or <b>Admin</b> can edit them now.");
    // The sentence must never name a control the screen does not have: neither Add form carries a
    // note field, so the old "(fill the note)" sent the operator hunting for a box that is not there.
    expect(actions).not.toContain("(fill the note)");
    // …and it must not tell a role to ask ITSELF: the guard fires for every role, Finance included.
    // A-008 MONEY-01 RESTATED — returned, and the sentence itself is asserted in the pure module.
    expect(actions).toContain('? deny("INVALID_INPUT", ARCHIVED_ADJUSTMENT)');
    expect(actions, "and the condition it guards is unchanged")
      .toContain('return status === "archived" && !(reason && reason.trim())');
    expect(outcome).toContain("This reservation is archived. Money can only be changed here with a written reason, and this form cannot record one — ask your Master or Admin to enter the adjustment.");
    expect(actions).toContain('return deny("INVALID_INPUT", CORRECTION_REASON_REQUIRED);');
  });

  it("the idempotency probe on the cost-sheet draft FAILS CLOSED", () => {
    // `count` is null when the probe errors, and (null ?? 0) > 0 is false — so a transient failure
    // used to read as "no cost lines yet" and seeded the whole default sheet twice.
    const b = body(actions, "createDefaultCostLines");
    // PFR-AC2 RESTATED. The probe now reads the CATEGORIES already on the reservation instead of a
    // bare count, because conversion pre-fills the hotel rows and a bare count would refuse the
    // very button that drafts the rest. FAILING CLOSED is unchanged and is what this test owns: the
    // error is judged before any decision is taken from the read, so a transient failure can never
    // be read as "no cost lines yet" and re-seed the sheet.
    //
    // A-008 COST-01 RESTATED — judged and RETURNED, not judged and thrown. Failing closed is
    // untouched and is still what this test owns; what changed is that the refusal now arrives.
    // Thrown with a marker it read AMBER — "the draft may have completed, go and look" — which is
    // the exact sentence a fail-closed guard exists to make unnecessary.
    const FAILS_CLOSED = 'if (ec) return { kind: "refused", message: classifyPreCheckError(ec).message };';
    expect(b).toContain('const { data: have, error: ec } = await supabase.from("reservation_cost").select("category")');
    expect(b).toContain(FAILS_CLOSED);
    expect(b.indexOf(FAILS_CLOSED), "the probe must be judged BEFORE anything reads it")
      .toBeLessThan(b.indexOf("const filled ="));
    expect(b.indexOf(FAILS_CLOSED), "…and long before the insert it protects")
      .toBeLessThan(b.indexOf('.from("reservation_cost").insert(rows)'));
    expect(b, "and the decision is taken from the pure rule, not from a truthiness test")
      .toContain("const decided = draftDecisionKind(candidates.length, rows.length);");
  });

  it("revalidatePath is gone from the money mutations — the client already refreshes", () => {
    for (const fn of MONEY_ACTIONS)
      expect(body(actions, fn), `${fn} must not couple a committed write to a route render`)
        .not.toContain("revalidatePath");
  });

  it("setOptionReleaseDate is UNTOUCHED — it belongs to the hold slice, not to CC-26", () => {
    const b = body(actions, "setOptionReleaseDate");
    expect(b, "still uses the unmarked shared context").toContain("await actionContext()");
    expect(b, "still keeps its Supervisor+ gate").toContain('assertHoldAction(role, "extend")');
    expect(b, "still revalidates the detail route").toContain("revalidatePath(`/reservations/${reservationId}`)");
    expect(b, "…and the list route").toContain('revalidatePath("/reservations")');
    expect(b).toContain('throw new Error("This reservation is read-only (cancelled/archived).");');
  });

  it("BUSINESS RULES are untouched — only the words and the tone changed", () => {
    expect(actions).toContain("if (!canEditMoney(role, r.status as string, r.start_date as string | null, today))");
    // same verb and same WHERE as the tooltip on the disabled ✕ — two wordings for one rule is how
    // an operator concludes they are two different rules
    // A-008 MONEY-01 RESTATED — the sentence moved to the pure module (asserted verbatim there and
    // in the MONEY-01 file); what this test still owns is that deleteCostLine refuses on it.
    expect(actions).toContain('return deny("NOT_PERMITTED", LINKED_SERVICE_LINE);');
    expect(actions).toContain("const { direct } = money;");
    expect(actions).toContain('supabase.rpc("correct_reservation_cost"');
    expect(actions).toContain('supabase.rpc("correct_reservation_commission"');
    expect(actions).toContain("p_reason: reason.trim().slice(0, 500)");
    expect(actions).toContain('return started && status !== "archived";');
    // zero-row (RLS-filtered) checks survive on every non-RPC mutation
    expect(allIndexes(actions, 'if (!data?.length) return deny("NOT_PERMITTED", COST_NOT_FOUND);').length)
      .toBe(4);
    for (const forbidden of ["service_role", "serviceRole", "createAdminClient", "SUPABASE_SERVICE"])
      expect(actions.includes(forbidden), `${forbidden} must never appear here`).toBe(false);
  });
});

describe("CC-26 · UI second — three tones, amber by default on a money row", () => {
  it("the money wrapper classifies, and the shared hold wrapper is left alone", () => {
    // UPDATED BY A-008 TRANSPORT FIX 1 — `asRefusal` joined this import. The old pin was an exact
    // description of the old import line; it is not a claim about CC-26, whose subject is the
    // wrapper below. The two money adds now receive their refusal as a RETURN VALUE and re-throw
    // it in the browser with `asRefusal`, because a sentence thrown on the SERVER is replaced by
    // Next in a production build and the marker never arrived. What CC-26 pins — that wrapMoney
    // classifies, and that the shared hold wrapper is left alone — is unchanged and still below.
    expect(ui).toContain('import { asRefusal, classifySaveError, refusalMessage, type SaveOutcome } from "@/lib/ui/saveOutcome";');
    // returns the OUTCOME, not a boolean: a boolean collapsed "refused" and "unconfirmed" into one
    // false, and the revert callers then rolled the screen back on a write that may have committed
    expect(ui).toContain("async function wrapMoney(fn: () => Promise<unknown>, unconfirmed = UNCONFIRMED_COST_LINE, staleOnRefusal = false): Promise<SaveOutcome> {");
    expect(ui).toContain("outcome = classifySaveError(e);");
    expect(ui).toContain('if (outcome === "refused") { setMsg(staleOnRefusal ? `${refusalMessage(e)} ${REFUSED_SCREEN_VALUE_STALE}` : refusalMessage(e)); setMsgErr(true); setMsgWarn(false); }');
    expect(ui).toContain("else { setMsg(unconfirmed); setMsgErr(false); setMsgWarn(true); }");
    expect(ui).toContain('const SAVED_BUT = "The hold was saved, but";');
    expect(ui).toContain("catch (e) { const m = e instanceof Error ? e.message : String(e); landed = m.startsWith(SAVED_BUT); setMsg(m); setMsgErr(!landed); setMsgWarn(landed); }");
  });

  it("wrapMoney refreshes the screen ITSELF — not merely somewhere in this file", () => {
    const start = ui.indexOf("async function wrapMoney(");
    const end = ui.indexOf("\n  const generate =", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(ui.slice(start, end)).toContain("finally { startRefresh(() => { router.refresh(); }); setSaving(false); }");
  });

  it("a REFUSED edit that cannot be reverted says so — and only where reverting is impossible", () => {
    // A refused inline edit leaves the typed value on screen while the database keeps the old one.
    // Red says "nothing was written", which the operator reads as being about the DATABASE, not
    // about the box in front of them — and an amount nobody saved gets copied into a statement.
    expect(STALE_ON_REFUSAL).toBe("The value on screen was not saved — reload the page to see the saved value.");

    // ON: the cost-line save (free text held in `lines`), the commission status select, and
    // every optional-row field, which all sit behind inputs this screen cannot rewrite (an
    // UNCONTROLLED `defaultValue` — nothing this screen sets can move it back).
    const staleSites = allIndexes(ui, ", true)");
    expect(staleSites.length, "exactly three call sites may claim a stale screen value").toBe(3);
    // COST-DIALOG-01 — both of these now sit one level deeper, inside `withCorrectionReason`'s
    // `run` closure, so the literal gained a closing paren. WHAT IS ASSERTED IS UNCHANGED: this
    // call site still passes `staleOnRefusal`, and the gate cannot swallow it because it forwards
    // the closure whole rather than re-deriving the call.
    expect(ui).toContain("`Cost line saved: ${(l.description || \"Cost\").slice(0, 60)}. ${COST_TABLE_VERIFY}`); }, UNCONFIRMED_COST_LINE, true));");
    expect(ui).toContain("`Commission status saved: ${(c.description || \"Commission\").slice(0, 60)}.`); }, UNCONFIRMED_COMMISSION_EDIT, true)); }}");
    // D1-A added the third: ONE helper behind all nine optional-row inputs. They are
    // uncontrolled too, and although that table re-renders from props after a refresh,
    // React does not reset an uncontrolled input whose key did not change - so a refused
    // price stays in the box, on a row whose Profit column is computed from the props.
    expect(ui).toContain("wrapMoney(() => updateOptional(id, r.id, patch), UNCONFIRMED_OPTIONAL_EDIT, true);");

    // OFF: the two selects that DO revert themselves — saying the screen is stale there is false.
    for (const reverting of ["office_id: prev", "variance_reason: prev"])
      expect(ui, `${reverting} reverts, so it must not also claim a stale screen value`).toContain(reverting);
    const officeCall = ui.slice(ui.indexOf("Office saved for cost line"));
    expect(officeCall.slice(0, 200), "the office select must not pass staleOnRefusal").not.toContain(", true)");

    // and the sentence is APPENDED to the refusal, never shown instead of it
    expect(ui).toContain("staleOnRefusal ? `${refusalMessage(e)} ${REFUSED_SCREEN_VALUE_STALE}` : refusalMessage(e)");
  });

  it("the money confirm helper documents its SSR bypass so nobody copies it server-side", () => {
    // `typeof window === "undefined" ||` SKIPS the dialog. Unreachable here, deletes money silently
    // anywhere a server can call the callback.
    expect(ui).toContain('const confirmWrapMoney = (message: string, fn: () => Promise<unknown>, unconfirmed = UNCONFIRMED_COST_LINE) => { if (typeof window === "undefined" || window.confirm(message)) wrapMoney(fn, unconfirmed); };');
    const doc = ui.slice(Math.max(0, ui.indexOf("const confirmWrapMoney") - 900), ui.indexOf("const confirmWrapMoney"));
    expect(doc, "the bypass must carry a do-not-copy warning").toContain("DO NOT COPY THIS SHAPE");
    expect(doc, "…and must say it is not a guard").toMatch(/assertCanEditMoney|RLS/);
  });

  it("EVERY cost/commission call site goes through the money wrapper — all occurrences", () => {
    // If one were left on plain `wrap`, the operator would read the raw marker on screen. The first
    // version of this test used indexOf and so checked only ONE of the three updateCostLine sites.
    const CALLS: Record<string, number> = {
      "createDefaultCostLines(r.id)": 1,
      "addCostLine(r.id,": 1,
      "updateCostLine(l.id, r.id,": 3,
      "deleteCostLine(id, r.id)": 1,
      "addCommission(r.id,": 1,
      "updateCommission(c.id, r.id,": 1,
      "deleteCommission(c.id, r.id)": 1,
    };
    for (const [call, expected] of Object.entries(CALLS)) {
      const hits = allIndexes(ui, call);
      expect(hits.length, `${call} occurrence count changed — re-check every site`).toBe(expected);
      for (const at of hits) {
        const before = ui.slice(Math.max(0, at - 320), at);
        const lastWrap = Math.max(
          before.lastIndexOf("wrap("), before.lastIndexOf("wrapMoney("),
          before.lastIndexOf("confirmWrap("), before.lastIndexOf("confirmWrapMoney("),
        );
        expect(before.slice(lastWrap), `${call} at ${at} is not wrapped by the money wrapper`)
          .toMatch(/^(wrapMoney|confirmWrapMoney)\(/);
      }
    }
  });

  it("each cost-line action reports SUCCESS in words, and names its object", () => {
    // the echo names what the SERVER stores (blank → "Cost") and is bounded, so a pasted supplier
    // note cannot drag the page down
    expect(ui).toContain('setMsg(`Cost line saved: ${(l.description || "Cost").slice(0, 60)}. ${COST_TABLE_VERIFY}`);');
    // COST-EMPTY-01 — this was the ONE success on the panel that could not name its object, and
    // the reason was the defect: the old add wrote a placeholder called "New cost" that nobody
    // had chosen, so there was no object to name. The operator types the description now, and the
    // success reads it back the same way its three neighbours do.
    expect(ui).toContain('setMsg(`Cost line added: ${d.description.trim().slice(0, 60)}. ${COST_TABLE_VERIFY}`);');
    // COST-OFFICE-01 — the two INLINE single-field saves still name their object, and now also
    // say when the row is left holding other unsaved work. The suffix is conditional: printed on
    // every save it would be a warning operators stop reading, and worth nothing on the day it is
    // true. What this pin protects is unchanged — the success names the cost line it acted on.
    expect(ui).toContain('setMsg(`Office saved for cost line: ${(l.description || "Cost").slice(0, 60)}.${otherEdits.length ? " " + COST_LINE_OTHER_EDITS_UNSAVED : ""}`);');
    expect(ui).toContain('setMsg(`Variance reason saved for cost line: ${(l.description || "Cost").slice(0, 60)}.${otherEdits.length ? " " + COST_LINE_OTHER_EDITS_UNSAVED : ""}`);');
    expect(ui).toContain('setMsg(`Commission status saved: ${(c.description || "Commission").slice(0, 60)}.`);');
    expect(ui).toContain('setMsg(`Commission deleted: ${(c.description || "Commission").slice(0, 60)}.`);');
    expect(ui).toContain('setMsg("Commission added.");');
    // "Commission saved." would overstate a patch that only carried { status }
    expect(ui).not.toContain('setMsg("Commission saved.");');
    // "1 cost lines" — the hold twin two panels up already says "line(s)". PFR-E1-D moved this
    // sentence into lib/reservation/draftCostLinesResult, where the exact wording is now EXECUTED
    // rather than string-matched; what this file still owns is that the screen prints the module's
    // answer instead of re-wording one of its own.
    // A-008 COST-01 RESTATED — the call moved out of the argument list when the drafter gained a
    // returned `refused` kind: the answer has to be guarded and judged before a message is built
    // from it. What this file owns is unchanged — the screen prints the module's answer and words
    // none of its own — so the pin follows the delegation, not the one-liner it used to be on.
    expect(ui).toContain("const res = await createDefaultCostLines(r.id);");
    expect(ui).toContain("setMsg(draftCostLinesMessage(res, COST_TABLE_VERIFY));");
    expect(ui, "no hand-rolled draft sentence survives here").not.toContain("cost line(s) from the quotation");
  });

  it("a SUCCESS on the cost table names the safe move if the table did not move", () => {
    // CC-26 wrote this test when `lines` was seeded once at mount, so its sentence had to say the
    // table CANNOT show the change. DR-B unfroze the table (lib/reservation/costLineSync.ts), so
    // that wording would now be false — but the reason the clause exists survives untouched:
    // `router.refresh()` reports nothing back, so a refresh can fail on its own leg and leave a
    // green line above a table that did not move. That is still the false CONFIRMATION half of
    // W3-004, and the sentence still has to name the safe move. What changed is only which half is
    // true, so the pin follows the sentence rather than the old mechanism.
    //
    // The `useEffect` ban stays: the re-seed is React's "adjust state during render" pattern, and
    // an effect here would paint one frame of the stale table on a money screen.
    expect(ui).not.toContain("useEffect");
    expect(uiConst("COST_TABLE_VERIFY")).toContain("updates by itself");
    expect(uiConst("COST_TABLE_VERIFY")).toContain("reload the page");
    expect(uiConst("COST_TABLE_VERIFY")).toContain("rather than pressing the button again");
    for (const success of [
      // PFR-E1-D: the drafter's success is composed in the shared module now, so the verify
      // sentence reaches it as an ARGUMENT rather than inside a template. Same guarantee — the
      // drafter's success still carries it — read at the new site.
      "setMsg(`Cost line saved:", "setMsg(`Cost line added:", "setMsg(draftCostLinesMessage(",
      "setMsg(`Cost line deleted:",
    ]) expect(ui.slice(ui.indexOf(success), ui.indexOf(success) + 400), `${success} must carry the verify notice`)
      .toContain("COST_TABLE_VERIFY");
    // …and the DELETE no longer says the row stays put, because it no longer does
    expect(ui).not.toContain("It stays on screen until you reload the page.");
  });

  it("each operation gets the sentence that names ITS OWN button", () => {
    // "Press Add again" under a button labelled "Draft from quotation" sends the operator to the
    // OTHER button on the same screen — the one that creates a stray line.
    expect(ui).toContain("}, UNCONFIRMED_COST_LINE_ADD);");
    expect(ui).toContain("}, UNCONFIRMED_COST_DRAFT);");
    expect(ui).toContain("}, UNCONFIRMED_COMMISSION_ADD);");
    expect(ui).toContain("}, UNCONFIRMED_COST_LINE_DELETE)");
    // COST-EMPTY-01 — the sentence must name the control THAT WRITES, and that is no longer the
    // Add button: Add opens a draft row in the browser and writes nothing. Pointing an operator
    // at "+ Add cost line" after an uncertain save would now send them to the one control that
    // cannot possibly have caused it, and pressing it again would open a second draft over the
    // row they were told to go and check.
    expect(AMBER_ADD, "must name the control that writes — Save on the new line")
      .toContain("Save on the new line");
    expect(AMBER_ADD, "…and must NOT send the operator back to the button that writes nothing")
      .not.toContain("press + Add cost line again");
    expect(AMBER_DRAFT, "must name the draft button").toContain("Draft from quotation");
    expect(AMBER_COMMISSION_ADD, "must name the commission Add button").toContain("+ Add commission");
    // "✕" is announced as "Remove button" by a screen reader and is silent at NVDA's default
    // symbol level, so the sentence names the accessible label, not the glyph
    expect(AMBER_DELETE, "must name the delete control as it is announced").toContain("Remove button");
    expect(AMBER_EDIT).toContain("check the cost line in the Supplier cost lines table");
    // a duplicated COMMISSION inflates income, not cost — the cost wording would send the operator
    // to a total that is correctly unchanged, and they would add the duplicate
    expect(AMBER_COMMISSION_ADD).toContain("the income is added twice");
    expect(AMBER_COMMISSION_ADD).not.toContain("total cost");
    // the draft is idempotent AND fails closed, so it must NOT claim a retry costs money
    expect(AMBER_DRAFT.toLowerCase()).not.toContain("twice");
    // COST-EMPTY-01 — THIS PIN IS INVERTED, AND THE INVERSION IS THE FIX.
    //
    // It used to read: "the Add button really does insert an empty line", and it was true. The
    // button called the action immediately with a hardcoded `{ description: "New cost",
    // amount: 0 }`, so a real row appeared before the operator typed anything and stayed there if
    // they were interrupted. Because a duplicate of a $0.00 row cannot move the total, the amber
    // sentence was forbidden from saying the cost was added twice, and had to warn about "a stray
    // empty line" instead. Both halves of that were the DEFECT written down as intent.
    //
    // Add writes nothing now. The write is the Save on a draft row carrying the operator's own
    // figure — so a duplicate DOES move the total, and the claim that was false here is the only
    // true one. What must stay pinned is the ABSENCE of the placeholder.
    expect(ui, "the Add button must not write a placeholder row").not.toContain('{ description: "New cost"');
    expect(ui, "…and must not reach the server at all").toContain("const add = () => setCostDraft({");
    expect(AMBER_ADD, "a duplicate of a typed line DOES move the total, so say so")
      .toContain("the cost is added twice");
    expect(AMBER_ADD, "…and the stray-empty-line warning describes a row that can no longer exist")
      .not.toContain("stray empty line");
    // every table named must be a heading that is actually printed on the screen
    for (const heading of ["Supplier cost lines", "Commissions"])
      expect(ui, `${heading} must be a real on-screen heading`).toContain(heading);
  });

  it("every amber sentence says what to do, and none claims the save failed", () => {
    for (const [name, s] of Object.entries(ALL_AMBER)) {
      expect(s, `${name}: must admit uncertainty`).toMatch(/may have completed/);
      // "Reload the page", never the bare "refresh": the cost table is client state seeded once at
      // mount, so the in-app router.refresh() cannot change a single row.
      expect(s.toLowerCase(), `${name}: must ask for a real page load`).toContain("reload the page");
      // It must never claim the SAVE failed — that false confidence is what makes an operator
      // press the button again. Matched precisely: "anything you have typed and not saved" is a
      // warning about the operator's OWN unsaved work and is exactly what we want them to read.
      expect(s.toLowerCase(), `${name}: must not claim failure`).not.toContain("failed");
      expect(s.toLowerCase(), `${name}: must not claim the save did not happen`)
        .not.toMatch(/(the save|it) (was not|did not|could not|has not)/);
      expect(s.toLowerCase(), `${name}: must not claim nothing was written`).not.toContain("nothing was");
      // "hold" is a block of hotel rooms on this screen — never a verb
      expect(s.toLowerCase(), `${name}: must not reuse the screen's domain noun`).not.toContain("hold");
    }
    // the commission ADD is the one path where a retry really does move money — it must say so
    expect(AMBER_COMMISSION_ADD.toLowerCase()).toContain("twice");
    // the paths that can lose typed work say so FIRST — under time pressure only the first and the
    // last clause get read, and a reload discards every other edited row in the grid
    for (const s of [AMBER_EDIT, AMBER_ADD, AMBER_COMMISSION_ADD])
      expect(s.slice(0, 40), "the warning about unsaved typing must lead").toMatch(/^Write down/);
  });

  it("NO money control can fire a second save over an unread message", () => {
    // Each wrapMoney opens with setMsg(null); a second overlapping save wipes an amber warning
    // before it can be read. The blur-saving reconciliation input was the one that escaped this.
    for (const s of [
      "value={l.office_id} disabled={busy || lock}",
      'value={l.variance_reason ?? "none"} disabled={busy || lock}',
      "defaultValue={c.status} disabled={busy || lock}",
      "value={l.expected_amount} disabled={busy || lock}",
    ]) expect(ui, `money control must be disabled while busy: ${s}`).toContain(s);
    // and no money control may be gated on `lock` alone
    expect(ui, "a money control still ignores `busy`").not.toMatch(/value=\{l\.(office_id|variance_reason|expected_amount)[^}]*\} disabled=\{lock\}/);
  });

  it("a REFUSED inline edit puts the control back — red says nothing was written", () => {
    // Both selectors set the new value optimistically before the save. On a red refusal the row
    // would otherwise keep showing a value the server rejected, directly contradicting the message.
    // ONLY on "refused". Reverting on "unconfirmed" would roll the screen back on a write that may
    // well have committed — and on the co-work office field that decides which office owes the
    // supplier, showing the old value is the opposite of the truth.
    expect(ui).toContain('.then((res) => { if (res === "refused") setField(i, { office_id: prev }); });');
    expect(ui).toContain('.then((res) => { if (res === "refused") setField(i, { variance_reason: prev }); });');
    expect(ui, "a boolean would collapse refused and unconfirmed into one false").not.toContain("if (!ok) setField(");
  });

  it("the HOTEL HOLDS block is untouched — its pinned wiring still reads as before", () => {
    expect(ui).toContain('import { holdsSummary, holdIsActive, deriveOptionRelease } from "@/lib/reservation/holds";');
    expect(ui).toContain("const binds = holdBinds(h);");
    expect(ui).toContain('const afterClose = setsDeadline ? (deriveOptionRelease(holds.filter((x) => x.id !== h.id)) ?? "") : "";');
    expect(ui).toContain('confirmWrap("Re-open this hold?');
    expect(ui).toContain("confirmWrap(`Release — give the rooms back to the hotel.");
    for (const holdCall of ["releaseHold", "cancelHold", "deleteHold", "addHold", "updateHold", "createDefaultHolds"])
      expect(ui, `${holdCall} must not have been moved onto the money wrapper`)
        .not.toMatch(new RegExp(`wrapMoney\\([^;]{0,80}${holdCall}\\(`));
  });
});

describe("CC-26 · what the operator actually reads", () => {
  const marked = (s: string) => new Error(`${REFUSAL_MARKER} ${s}`);

  it("an authored refusal is RED, with the guard's own sentence and no marker", () => {
    const e = marked("Tour has started — only Finance, Master or Admin can edit prices/costs.");
    expect(classifySaveError(e)).toBe("refused");
    expect(refusalMessage(e)).toBe("Tour has started — only Finance, Master or Admin can edit prices/costs.");
    expect(refusalMessage(e)).not.toContain(REFUSAL_MARKER);
  });

  it("a 503-like, transport or unknown failure is AMBER, never red", () => {
    for (const e of [
      new Error("Failed to fetch"),
      new Error("TypeError: fetch failed"),
      new Error("503 Service Unavailable"),
      new Error("An unexpected response was received from the server."),
      new Error(""),
      "a bare string",
      undefined,
      { message: "not an Error at all" },
    ]) {
      expect(classifySaveError(e), JSON.stringify(e)).toBe("unconfirmed");
    }
  });

  it("RAW DATABASE TEXT never reaches the screen, marked or not", () => {
    for (const raw of [
      'new row violates row-level security policy for table "reservation_cost"',
      'duplicate key value violates unique constraint "reservation_cost_pkey"',
      'column "amount" does not exist',
      "Could not find the function public.correct_reservation_cost in the schema cache",
      "permission denied for table reservation_commission",
    ]) {
      expect(isDatabaseInternalMessage(raw), raw).toBe(true);
      expect(refusalMessage(marked(raw)), raw).toBe(DB_REFUSAL_TEXT);
    }
    expect(DB_REFUSAL_TEXT).not.toContain("reservation_cost");
    expect(DB_REFUSAL_TEXT).not.toContain("policy");
  });

  it("…including the sentences no message list happens to name — dbFailure denies by default", () => {
    // These are reachable from THIS screen (an oversized amount, a slow query, a bad date) and none
    // of them is in DB_INTERNAL_SIGNS. dbFailure never shows them because it only ever shows P0001.
    for (const uncatalogued of [
      "numeric field overflow",
      "canceling statement due to statement timeout",
      'date/time field value out of range: "31/02/2026"',
    ]) {
      expect(isDatabaseInternalMessage(uncatalogued), `${uncatalogued} is NOT in the sign list`).toBe(false);
    }
    // …which is exactly why the sanitiser is only consulted for the two AUTHORED codes
    expect(outcome).toContain('AUTHORED_DB_CODES.has(String(err?.code ?? ""))');
  });

  it("our OWN raised sentences survive — they say what to fix", () => {
    for (const ours of [
      "Tour has started — only Finance, Master or Admin can edit prices/costs.",
      "This cost line belongs to a service line — cancel the service line instead.",
      "This reservation is archived — an adjustment entry can only be saved with a reason, and this form cannot take one yet. Ask Finance to record the adjustment.",
      "Reservation is archived — its financial values are locked. Add an adjustment/correction entry instead of editing.",
      "Not found or not permitted.",
    ]) {
      expect(isDatabaseInternalMessage(ours), ours).toBe(false);
      expect(refusalMessage(marked(ours))).toBe(ours);
    }
  });
});

describe("CC-26 · app-only", () => {
  it("adds NO migration — nothing above 0078 exists", () => {
    const files = readdirSync(join(process.cwd(), "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    // A registration pin, not an absolute count: a legitimate future migration must not fail this
    // test, but CC-26 itself must not introduce one. 0079/0080/0081 are reserved elsewhere.
    // PCL-01 took 0079 for the partner catalogue lockdown — registered here by name, exactly as
    // this comment anticipated. Anything else above 0078 still fails.
    const above = files.filter((f) => /^00(79|8\d|9\d)/.test(f)).sort();
    expect(above, "CC-26 is app-only — it must add no migration").toEqual([
      "0079_partner_catalogue_lockdown.sql", // PCL-01 — partner catalogue RLS. NOT CC-26.
      "0080_partner_binding_visibility.sql", // PCL-02 — partner binding visibility. NOT CC-26.
      "0081_itinerary_readview_anon_revoke.sql", // SEC-01 — anon EXECUTE revoke. NOT CC-26.
      "0082_old_write_rpcs_anon_revoke.sql", // SEC-02 — anon revoke, four write RPCs. NOT CC-26.
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT CC-26.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT CC-26.
    ]);
    expect(files).toContain("0078_reservation_hold_lines.sql");
  });

  it("touches no RLS, policy, grant or DDL", () => {
    for (const src of [actions, ui])
      for (const forbidden of ["CREATE POLICY", "ALTER POLICY", "DROP POLICY", "GRANT ", "ALTER TABLE", "CREATE INDEX", "SECURITY DEFINER"])
        expect(src.includes(forbidden), `${forbidden} must not appear in an app-only slice`).toBe(false);
  });

  it("leaves lib/ui/saveOutcome.ts alone — CC-26 consumes the vocabulary, it does not edit it", () => {
    const vocab = read("lib", "ui", "saveOutcome.ts");
    expect(vocab, "the marker contract must be unchanged").toContain('export const REFUSAL_MARKER = "KARVEN_REFUSED:";');
    expect(vocab, "CC-26 must not have added its own sentence here").not.toContain("UNCONFIRMED_COST_LINE");
  });
});
