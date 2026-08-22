// PFR-AH4 — THE QUOTATION SCREENS' REMAINING RAW / DIGEST PATHS.
//
// PR #137–#141 fixed conversion and everything downstream of it. This slice went looking for what
// was left on the two screens that own quotations, and the answer split cleanly in two.
//
// ALREADY SAFE, AND PINNED RATHER THAN TOUCHED (§6). The quote BUILDER's saves were fine.
// `saveQuotation`, `saveQuotationVersion`, `saveTemplate` and `recalcTemplate` raise MARKED
// refusals, and both callers run them through `classifySaveError` / `refusalMessage`. Neither ever
// printed `e.message`: a decided refusal is red with its own sentence, anything else is the
// authored amber "it may already be saved — go and look". Nothing here needed changing, so nothing
// here changed.
//
// CONFIRMED UNSAFE, AND FIXED (§2–§5). Everything else on the LIST screen.
//   · `QuotationsClient.run` ended `catch (e) { setMsg(e.message) }` — RAW — into a single neutral
//     white box with NO TONE, so a refusal and a success were indistinguishable at a glance.
//   · `setQuotationStatus` reported all four of its outcomes by throwing. Two were bare
//     `error.message` (PostgREST text) and one was `Invalid quotation transition ${from} → ${to}`,
//     developer prose carrying the DATABASE spelling of two statuses.
//   · `setQuotationDates` did the same with two.
//   · `convertToReservation` still had three throw sources PR #139 did not reach: `actionContext`,
//     `applyPicksToSnapshot`, and the preparation helpers between the stop-sale guard and the
//     insert.
//   · and on the BUILDER, one catch printed `e.message` raw for the partner-default-tiers save.
// In a production build none of that text arrives anyway: a sentence thrown from a server action
// is replaced by Next with its own generic page text plus a `digest` (the A-008 lesson, re-learned
// in production by PFR-AH2). Framework text is what an operator actually read.
//
// WHAT IS DELIBERATELY NOT IN SCOPE, stated so the inventory below does not lie: `deleteTemplate`
// and `setReservationStatus` live in the same file and have the identical defect, but they belong
// to the Templates and Reservations screens. §1 lists them BY NAME as known, unfixed debt.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { QUOTATION_STATUSES, isValidQuotationTransition } from "../../lib/quote/status";
import { CONVERT_QUOTATION_KINDS } from "../../lib/quote/convertOutcome";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
/** Comments are prose about the code, never the code. Every "the file does / does not say X"
 *  assertion below reads THIS — a pin that matches its own explanatory comment proves nothing. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

const A = () => code(RAW("app/quote/actions.ts"));
const LIST = () => code(RAW("app/quotations/QuotationsClient.tsx"));
const BUILDER = () => code(RAW("app/quote/QuoteClient.tsx"));
const MULTI = () => code(RAW("app/quote/multi/MultiQuoteClient.tsx"));

/** One exported action's body by brace matching, validated at every call site.
 *
 *  It walks to the end of the PARAMETER LIST before looking for the opening brace. Two actions in
 *  this file — `setQuotationDates` and `recalcTemplate` — declare an inline object type in their
 *  parameters, and a naive "first `{` after the name" would extract that type instead of the body
 *  and then pass every "does not contain" assertion vacuously. */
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

/** REVISOR MINOR-1 (PR #143). A `const foo = (…) => expr;` declaration, from its name to the
 *  semicolon that ends it.
 *
 *  `body()` above CANNOT be used for these: `quotationWriteFailure` and its reservation sibling are
 *  EXPRESSION-bodied arrows, so there is no block brace to match and `body()` would run past them
 *  into the next function it found. That is not a hypothetical — it is why this pin was written
 *  file-wide in the first place, and why PFR-RS1's new helper could then satisfy it on the
 *  quotation helper's behalf. */
const constDecl = (src: string, declaration: string): string => {
  const at = src.indexOf(declaration);
  expect(at, `declaration present: ${declaration}`).toBeGreaterThan(-1);
  const arrow = src.indexOf("=>", at);
  expect(arrow, `${declaration} is an arrow function`).toBeGreaterThan(at);
  const end = src.indexOf(";", arrow);
  expect(end, `${declaration} ends in a semicolon`).toBeGreaterThan(arrow);
  return src.slice(at, end + 1);
};

const status = () => body(A(), "export async function setQuotationStatus(");
const dates = () => body(A(), "export async function setQuotationDates(");
const convert = () => body(A(), "export async function convertToReservation(");

describe("§0 the scans are not vacuous", () => {
  it("every file loads, and each extracted region really is its function", () => {
    expect(RAW("app/quote/actions.ts")).toMatch(/^\s*["']use server["']/);
    expect(RAW("app/quotations/QuotationsClient.tsx")).toMatch(/^\s*["']use client["']/);
    expect(RAW("app/quote/QuoteClient.tsx")).toMatch(/^\s*["']use client["']/);
    expect(status()).toContain("isValidQuotationTransition");
    expect(dates()).toContain("follow_up_date");
    expect(convert().length).toBeGreaterThan(2000);
    expect(code(convert()), "comment stripping really ran").not.toContain("PFR-AH4");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE INVENTORY — every mutation the quotation screens can trigger, classified
   ────────────────────────────────────────────────────────────────────────── */

/** The actions the QUOTATION screens call. Everything here must be safe, and the third column is
 *  how: `returns` = answers over a union, `marked` = throws a refuse()-MARKED sentence that the
 *  caller classifies with classifySaveError. Nothing else is allowed. */
const QUOTATION_ACTIONS = [
  // A-008 QUOTE-01 — the two quotation SAVE paths moved from `marked` to `returns`. `marked` was
  // never actually safe: the marker does not survive Next's production masking, which is why every
  // slice since PFR-AH2 has been converting these one screen at a time. The two TEMPLATE paths
  // below still carry it, deliberately — they are QUOTE-02's, not this slice's.
  { fn: "saveQuotation", screen: "/quote", transport: "returns" },
  { fn: "saveQuotationVersion", screen: "/quote", transport: "returns" },
  // A-008 QUOTE-02 — and now the templates too, which empties the `marked` column entirely.
  { fn: "saveTemplate", screen: "/quote", transport: "returns" },
  { fn: "recalcTemplate", screen: "/quote", transport: "returns" },
  { fn: "setQuotationStatus", screen: "/quotations", transport: "returns" },
  { fn: "setQuotationDates", screen: "/quotations", transport: "returns" },
  { fn: "convertToReservation", screen: "/quotations", transport: "returns" },
] as const;

/** Same file, NOT the quotation screens, and NOT fixed by this slice. Recorded by name so the
 *  inventory above cannot be read as "app/quote/actions.ts is clean" — it is not.
 *
 *  PFR-RS1 — this list is one shorter than it was. `setReservationStatus` was the other entry, and
 *  the Reservations slice took it; `deleteTemplate` and its Templates screen are what remain.
 *
 *  PFR-TPL1 — and now it is EMPTY. The Templates slice took `deleteTemplate`, so both of the debts
 *  PR #142 recorded here have been paid. The list stays, rather than being deleted along with its
 *  last row, because an empty debt list and no debt list are different claims: this one says the
 *  question was asked. */
const OUT_OF_SCOPE = [] as const;

/** PFR-RS1 — actions in this file that belong to ANOTHER screen but have since been fixed by that
 *  screen's own slice. They are listed so §1's completeness check stays total, and so nobody reads
 *  their absence from OUT_OF_SCOPE as "PFR-AH4 covered them". */
const FIXED_ELSEWHERE = [
  { fn: "setReservationStatus", screen: "/reservations", slice: "PFR-RS1", transport: "returns" },
  { fn: "deleteTemplate", screen: "/templates", slice: "PFR-TPL1", transport: "returns" },
] as const;

describe("§1 the inventory is complete, and it is honest about what it does not cover", () => {
  it("every exported action in the file is either in scope or listed as known debt", () => {
    const exported = [...A().matchAll(/export async function (\w+)\(/g)].map((m) => m[1]);
    const covered = [...QUOTATION_ACTIONS.map((a) => a.fn), ...OUT_OF_SCOPE, ...FIXED_ELSEWHERE.map((a) => a.fn)];
    expect(exported.length, "the file still exports the nine actions this slice inventoried").toBe(9);
    for (const fn of exported) {
      expect(covered, `${fn} is not classified — classify it or fix it`).toContain(fn);
    }
  });

  it("NO quotation-screen action throws a raw driver message, in any spelling", () => {
    for (const { fn } of QUOTATION_ACTIONS) {
      const b = body(A(), `export async function ${fn}(`);
      expect(b, `${fn} must not throw a bare .message`).not.toMatch(/throw new Error\(\s*\w+\.message\s*\)/);
      expect(b, `${fn} must not throw a template string`).not.toMatch(/throw new Error\(`/);
    }
  });

  it("the three sentences that used to reach an operator are gone from the whole file", () => {
    const a = A();
    expect(a, "the developer transition sentence").not.toContain("Invalid quotation transition");
    // PFR-RS1 INVERTED, with the reason named. This line used to assert the reservation twin was
    // STILL THERE, because PFR-AH4 deliberately did not own that screen. PFR-RS1 owns it now, and
    // the sentence is gone from the file entirely — which is a strictly better fact than the one
    // this pin was recording, so it is inverted rather than deleted.
    expect(a, "…and its reservation twin is gone too, since PFR-RS1")
      .not.toContain("Invalid reservation transition");
    // `Not found or not permitted.` used to survive in setReservationStatus and deleteTemplate,
    // neither of which this slice owns. PFR-RS1 and PFR-TPL1 removed both, so the bare sentence is
    // now gone from the file entirely — but the loop below is kept as written, because what it
    // guards is that no QUOTATION-screen action reintroduces it.
    for (const { fn } of QUOTATION_ACTIONS) {
      const b = body(a, `export async function ${fn}(`);
      expect(b, `${fn} must not throw the bare not-found sentence`).not.toContain('throw new Error("Not found or not permitted.")');
    }
  });

  it("the two returning list actions answer over the shared union, not with void", () => {
    expect(A()).toContain("export async function setQuotationStatus(id: string, to: QuotationStatus): Promise<QuotationWriteOutcome> {");
    expect(A()).toContain("export async function setQuotationDates(id: string, dates: { followUpDate?: string | null; validUntil?: string | null }): Promise<QuotationWriteOutcome> {");
    expect(A()).toContain('} from "@/lib/quote/quotationWriteOutcome";');
  });

  it("the out-of-scope debt list is EMPTY, and still guarded if it ever refills", () => {
    // PFR-TPL1 ADDENDUM / MINOR-2. This test used to be titled "the out-of-scope action still
    // throws raw" and consisted of nothing but the loop below. Once PFR-TPL1 emptied
    // OUT_OF_SCOPE the loop ran ZERO times, so the test asserted nothing at all while still
    // reading, in the run output, like a guarantee that the debt was being checked. A vacuous
    // test is worse than no test: it occupies the place where a real one would go, and it goes
    // green for the rest of the project's life.
    //
    // The empty list is asserted DIRECTLY now — that is the fact worth recording, and it fails
    // the moment somebody adds an entry without also fixing it. The loop is KEPT beneath it,
    // unchanged, so a future entry is really checked rather than merely counted.
    expect(OUT_OF_SCOPE, "both debts PR #142 named are paid — PFR-RS1 and PFR-TPL1")
      .toHaveLength(0);
    for (const fn of OUT_OF_SCOPE) {
      const b = body(A(), `export async function ${fn}(`);
      expect(b, `${fn} is still unfixed debt on another screen`).toMatch(/throw new Error\(\s*\w+\.message\s*\)/);
    }
  });

  it("…and the one another slice DID fix no longer throws at all", () => {
    for (const { fn, transport } of FIXED_ELSEWHERE) {
      const b = body(A(), `export async function ${fn}(`);
      expect(transport, `${fn} is classified as returning`).toBe("returns");
      expect(b, `${fn} must not throw any more`).not.toContain("throw ");
      expect(b, `${fn} must not echo a driver message`).not.toMatch(/\w+\.message/);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · setQuotationStatus — four throws became four answers
   ────────────────────────────────────────────────────────────────────────── */
describe("§2 the status change answers instead of throwing", () => {
  it("an unusable session is a DECISION, and it writes nothing", () => {
    const s = status();
    // PFR-RS1 RESTATED — the helper was renamed from `quotationListContext` to `safeActionContext`
    // when the reservations list became its second caller. It was never quotation-specific, and a
    // name that says "quotation" in front of a reservation action is a small lie that survives for
    // years. The claim is unchanged: the session refusal is a DECISION and writes nothing.
    expect(s).toContain("const ctx = await safeActionContext();");
    expect(s).toContain("if (!ctx) return quotationRefused(QUOTATION_NOT_PERMITTED);");
    // The helper swallows the throw WITHOUT reading it — the door the digest came through.
    expect(A()).toContain("try { return await actionContext(); } catch { return null; }");
    expect(A(), "and it never inspects the error it caught").not.toMatch(/catch \(\w+\) \{ return null/);
  });

  it("the pre-check READ failure may promise nothing changed, because a read cannot write", () => {
    expect(status()).toContain("if (e1 || !cur) return quotationRefused(QUOTATION_READ_FAILED);");
    expect(status(), "and the driver's own sentence is never echoed").not.toContain("e1.message");
  });

  it("a no-op stays a success — re-selecting the current status is not a failure", () => {
    expect(status()).toContain("if (from === to) return quotationSaved();");
  });

  it("THE STATE GUARD IS UNTOUCHED; only its refusal travels differently", () => {
    const s = status();
    expect(s).toContain("if (!isValidQuotationTransition(from, to)) return quotationRefused(quotationTransitionRefusedText(from, to));");
    expect(s.indexOf("isValidQuotationTransition"), "still above the update")
      .toBeLessThan(s.indexOf('.update(patch)'));
  });

  it("the write failure is CLASSIFIED, not guessed — and zero rows is its own answer", () => {
    const s = status();
    expect(s).toContain("if (error) return quotationWriteFailure(error);");
    expect(s).toContain("if (!data?.length) return quotationRefused(QUOTATION_NOT_FOUND);");
  });

  it("REVISOR MINOR-1 — the classifier is pinned IN ITS OWN BODY, both branches", () => {
    // This assertion used to be a file-wide `toContain("databaseAnswered(err?.code)")`. PFR-RS1
    // then added a reservation helper containing the identical line, and the pin started passing
    // on that helper's behalf: mutating THIS one survived. Scope is the fix, and both branches are
    // named, because the classifier's whole value is which of the two it picks.
    const qf = constDecl(A(), "const quotationWriteFailure =");
    expect(qf, "a database CODE means it decided").toContain("databaseAnswered(err?.code)");
    expect(qf, "…so nothing was written, and it is a refusal").toContain("? quotationRefused(QUOTATION_WRITE_REFUSED)");
    expect(qf, "…and no code means we never heard back").toContain(": quotationUnconfirmed(QUOTATION_WRITE_UNCONFIRMED)");
    // The sibling cannot satisfy this pin, and this pin cannot satisfy the sibling's.
    expect(qf, "the quotation helper never answers in the reservation's words").not.toMatch(/reservation/i);
    expect(qf.length, "the extract is the declaration, not half the file").toBeLessThan(400);
  });

  it("the sent_at stamp and the update itself are byte-for-byte what they were", () => {
    const s = status();
    expect(s).toContain('if (to === "sent") patch.sent_at = operationalToday();');
    expect(s).toContain('const patch: Record<string, unknown> = { status: to, updated_at: new Date().toISOString() };');
    expect(s).toContain('await supabase.from("quotation").update(patch).eq("id", id).select("id");');
  });

  it("nothing in it can throw any more", () => {
    expect(status(), "no throw survives").not.toContain("throw ");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · setQuotationDates — the same cure, and the same guarantee
   ────────────────────────────────────────────────────────────────────────── */
describe("§3 the pipeline date edits answer instead of throwing", () => {
  it("every outcome is returned, and none of them is a driver sentence", () => {
    const d = dates();
    expect(d).toContain("if (!ctx) return quotationRefused(QUOTATION_NOT_PERMITTED);");
    expect(d).toContain("if (error) return quotationWriteFailure(error);");
    expect(d).toContain("if (!data?.length) return quotationRefused(QUOTATION_NOT_FOUND);");
    expect(d).toContain("return quotationSaved();");
    expect(d, "no throw survives").not.toContain("throw ");
    expect(d, "and no raw message").not.toContain("error.message");
  });

  it("WHAT it writes is unchanged — this slice reports, it does not edit", () => {
    const d = dates();
    expect(d).toContain('if ("followUpDate" in dates) patch.follow_up_date = dates.followUpDate || null;');
    expect(d).toContain('if ("validUntil" in dates) patch.valid_until = dates.validUntil || null;');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · A COMMITTED WRITE IS NEVER REPORTED AS A FAILURE
   ────────────────────────────────────────────────────────────────────────── */
describe("§4 the revalidate cannot turn a saved change into a failed one", () => {
  it("both list actions revalidate through the guard, after the write", () => {
    for (const b of [status(), dates()]) {
      expect(b).toContain('safeRevalidate("/quotations");');
      expect(b, "the bare call is gone from these two").not.toContain('revalidatePath("/quotations");');
      expect(b.indexOf('safeRevalidate("/quotations");'), "after the update")
        .toBeGreaterThan(b.indexOf(".update(patch)"));
      expect(b.indexOf('safeRevalidate("/quotations");'), "and before the success answer")
        .toBeLessThan(b.lastIndexOf("return quotationSaved();"));
    }
  });

  it("the guard swallows, and swallows only the refresh", () => {
    const helper = body(A(), "function safeRevalidate(");
    expect(helper).toContain("try { revalidatePath(p); } catch {");
    expect(helper, "it revalidates every path it is given").toContain("for (const p of paths)");
    expect(helper, "and it does nothing else").not.toContain("supabase");
  });

  it("W3-002's deliberate decision on the SAVE paths is preserved, not quietly reversed", () => {
    // saveQuotation/saveQuotationVersion keep the bare revalidate on purpose — see the comment at
    // the top of the action file. This slice did not reopen that question.
    for (const fn of ["saveQuotation", "saveQuotationVersion"]) {
      expect(body(A(), `export async function ${fn}(`), `${fn} keeps its bare revalidate`)
        .toContain('revalidatePath("/quotations");');
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · CONVERSION — the three throw sources PR #139 could not reach
   ────────────────────────────────────────────────────────────────────────── */
describe("§5 conversion's last three throws became answers", () => {
  it("the session guard is the FIRST thing it does, and it answers", () => {
    const b = convert();
    expect(b).toContain("const ctx = await safeActionContext();"); // PFR-RS1 rename — see §2
    expect(b).toContain('if (!ctx) return { kind: "not_permitted" };');
    expect(b, "the unwrapped call is gone").not.toContain("const { supabase, userId } = await actionContext();");
    expect(b.indexOf('return { kind: "not_permitted" };'), "before anything is read")
      .toBeLessThan(b.indexOf('from("quotation").select'));
  });

  it("an invalid hotel pick is its OWN answer, caught without sniffing a message", () => {
    const b = convert();
    expect(b).toContain('} catch { return { kind: "picks_invalid" }; }');
    expect(b, "the pick call is still the shared validator").toContain("applyPicksToSnapshot(q.snapshot, picks)");
    expect(b, "and it is never classified by its text").not.toContain("Invalid hotel pick");
    expect(b, "…nor by any message read").not.toMatch(/catch\s*\(\s*\w+\s*\)\s*\{[^}]*message/);
  });

  it("every other preparation failure answers too, and all of them precede the insert", () => {
    const b = convert();
    expect(b).toContain('} catch { return { kind: "not_prepared" }; }');
    for (const k of ["not_permitted", "picks_invalid", "not_prepared"]) {
      const at = b.indexOf(`{ kind: "${k}" }`);
      expect(at, `${k} must exist`).toBeGreaterThan(-1);
      expect(at, `${k} must answer before the reservation insert`).toBeLessThan(b.indexOf('from("reservation").insert'));
    }
  });

  it("…which is what makes 'nothing was created' provable for all three", () => {
    // The sentences are asserted in lib/quote/convertOutcomeAh4.test.ts; what this pin owns is the
    // POSITION that makes them true.
    const b = convert();
    const insert = b.indexOf('from("reservation").insert');
    for (const k of ["not_permitted", "picks_invalid", "not_prepared"]) {
      expect(b.indexOf(`{ kind: "${k}" }`)).toBeLessThan(insert);
    }
  });

  it("NO refusal or failure path reaches either seeder — including the three new ones", () => {
    const b = convert();
    const holds = b.indexOf("await createDefaultHolds(res.id as string)");
    const cost = b.indexOf('await createDefaultCostLines(res.id as string, "hotel")');
    expect(holds).toBeGreaterThan(-1);
    expect(cost).toBeGreaterThan(-1);
    for (const early of [
      '{ kind: "not_permitted" }', '{ kind: "picks_invalid" }', '{ kind: "not_prepared" }',
      '{ kind: "quotation_unreadable" }', '{ kind: "stop_sale" }',
      '{ kind: "already_converted"', '{ kind: "not_convertible"',
    ]) {
      expect(b.indexOf(early), `${early} must return before both seeders`).toBeLessThan(Math.min(holds, cost));
    }
  });

  it("PR #137–#141 are still standing, unchanged", () => {
    const b = convert();
    // #137 — holds still auto-seed, once, first.
    expect(b).toContain("try { await createDefaultHolds(res.id as string); } catch {");
    expect([...b.matchAll(/createDefaultHolds\(/g)]).toHaveLength(1);
    expect(b.indexOf("await createDefaultHolds(res.id as string)")).toBeLessThan(b.indexOf('await createDefaultCostLines(res.id as string, "hotel")'));
    // #138 — the duplicate refusal, both routes.
    expect(b).toContain('return { kind: "already_converted", code: (existing?.code as string | null) ?? null };');
    expect(b).toContain('if (er.code === "23505") {');
    // #139 — the classification rule and the Won-failure answer.
    expect(b).toContain('return databaseAnswered(er.code) ? { kind: "not_created" } : { kind: "creation_unconfirmed" };');
    expect(b).toContain('return { kind: "converted_not_marked_won", code: prep.code };');
    // #141 — hotel-only cost lines, and the flag that keeps the success sentence honest.
    expect(b).toContain('costLinesDrafted = (await createDefaultCostLines(res.id as string, "hotel")).kind === "seeded";');
    expect(b).toContain('return { kind: "converted", reservationId: res.id as string, costLinesDrafted };');
    // …and conversion still writes no hold, cost or money row of its own.
    for (const t of ["reservation_hold", "reservation_cost", "invoice", "guide_cash"]) {
      expect(b, `conversion must not write ${t}`).not.toContain(`from("${t}")`);
    }
  });

  it("the money and identity rules the preparation carries are unchanged", () => {
    const b = convert();
    expect(b).toContain("const truth = buildTruthOnConvert(q.snapshot, tierIndex ?? null);");
    expect(b).toContain("paymentSnapshot = normalizePaymentSnapshot(pp);");
    expect(b).toContain("start_date: q.start_date, end_date: q.end_date");
    expect(b, "office and tenant still inherit from the quotation").toContain("tenant_id: q.tenant_id, office_id: q.office_id");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · THE SCREENS — the door the raw text came through is closed, on both of them
   ────────────────────────────────────────────────────────────────────────── */
describe("§6 no quotation screen reads a message off an error", () => {
  it("the list's catch prints an AUTHORED sentence and never touches the error", () => {
    const u = LIST();
    expect(u).toContain("const shown = quotationActionScreenMessage(await fn(), okMsg);");
    expect(u).toContain('setMsg(QUOTATION_ACTION_UNCONFIRMED); setMsgTone("warn");');
    expect(u, "no error is bound at all").not.toMatch(/catch\s*\(/);
  });

  it("NOTHING on either screen prints e.message any more", () => {
    for (const [name, src] of [["quotations list", LIST()], ["quote builder", BUILDER()], ["multi-quote", MULTI()]] as const) {
      expect(src, `${name} must not print a raw error message`)
        .not.toMatch(/e instanceof Error \? e\.message/);
      expect(src, `${name} must not print String(e) either`).not.toMatch(/:\s*String\(e\)/);
    }
  });

  it("no screen authors technical text of its own", () => {
    for (const [name, src] of [["quotations list", LIST()], ["quote builder", BUILDER()], ["multi-quote", MULTI()]] as const) {
      const low = src.toLowerCase();
      for (const bad of ["digest", "application error", "pgrst", "42501", "row-level security", "permission denied", "invalid quotation transition"])
        expect(low, `${name} must not author "${bad}"`).not.toContain(bad);
    }
  });

  it("the list box has a TONE, and it is the same three the rest of the app uses", () => {
    const u = LIST();
    expect(u).toContain('const [msgTone, setMsgTone] = useState<ScreenTone>("ok");');
    expect(u).toContain('import { type ScreenTone } from "@/lib/ui/saveOutcome";');
    expect(u).toContain("setMsg(shown.text); setMsgTone(shown.tone);");
    expect(u, "red for a refusal").toContain('msgTone === "err"');
    expect(u, "amber for a lost answer").toContain('msgTone === "warn"');
    expect(u, "and it is announced, not only coloured").toContain('role="alert"');
    expect(u, "the untoned white box is gone")
      .not.toContain('className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"');
  });

  it("A-008 PARTNER-01 INVERTED — the builder's partner-tiers save READS AN ANSWER, and is toned by STATE", () => {
    // HISTORICAL PIN, INVERTED. PFR-AH4 stopped this handler printing `e.message` raw and made it
    // classify the throw instead: red when the server had MARKED a refusal, amber otherwise. That
    // was the best available cure while the partner action could not be changed — and it could not
    // work in production, because Next replaces a thrown server-action sentence with generic page
    // text plus a digest and the marker goes with it. Every refusal here classified "unconfirmed"
    // and rendered amber, including the Admin/Master gate, which writes nothing.
    //
    // PARTNER-01 converted the action and BOTH of its callers together. The two claims PFR-AH4
    // actually cared about are unchanged and re-asserted below: no raw message reaches the screen,
    // and the tone is STATE rather than a guess about the words.
    const b = BUILDER();
    expect(b, "the marker classification is gone from this handler")
      .not.toContain("setPartnerTiersMsg(refused ? refusalMessage(e) : UNCONFIRMED_PARTNER_TIERS);");
    expect(b).not.toContain('setPartnerTiersTone(refused ? "err" : "warn");');
    expect(b, "it reads the partner union, through a total guard")
      .toContain("if (!isPartnerWriteResult(res)) {");
    expect(b).toContain("partnerWriteMessage(res, PARTNER_WRITE_SUBJECTS.savePaxTiers)");
    expect(b, "…and an unrecognised answer is still the honest amber, in this screen's words")
      .toContain("setPartnerTiersMsg(UNCONFIRMED_PARTNER_TIERS);");
    expect(b, "PFR-AH4's own claim, unchanged: no raw message reaches the screen")
      .not.toMatch(/setPartnerTiersMsg\([^)]*\be\.message\b/);
    expect(b).toContain('const [partnerTiersTone, setPartnerTiersTone] = useState<ScreenTone>("ok");');
    expect(b, "the tone is no longer guessed from the text")
      .not.toContain('partnerTiersMsg.startsWith("Failed")');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   7 · ALREADY SAFE — PINNED, NOT TOUCHED
   ────────────────────────────────────────────────────────────────────────── */
describe("§7 the quote builder's saves were already safe, and this slice left them alone", () => {
  it("A-008 QUOTE-01 INVERTED — the two QUOTATION saves answer now; the TEMPLATE saves still mark", () => {
    // This test used to read "all four save paths still raise MARKED refusals", and it was the
    // right pin for PFR-AH4, whose scope was the quotations LIST. It is false now, on purpose.
    // Marking never worked on a thrown server-action message: Next replaces it in a production
    // build with generic page text plus a digest, so `classifySaveError` found no marker and the
    // builder painted amber — "it may already be saved" — over a Finance role refused before
    // anything was read. The old claim is replaced by its opposite rather than quietly dropped.
    const a = A();
    for (const fn of ["saveQuotation", "saveQuotationVersion"]) {
      const b = body(a, `export async function ${fn}(`);
      expect(b, `${fn} no longer marks anything`).not.toMatch(/\brefuse\(/);
      expect(b, `${fn} no longer sanitises driver text — it never shows any`).not.toContain("safeDatabaseMessage(");
      expect(b, `${fn} answers`).toContain("return deny(");
      expect(b, `${fn} keeps ONE unmarked exit, the lost answer`).toContain("throw quotationLostAnswer();");
    }
    // A-008 QUOTE-02 INVERTED — this block asserted the two TEMPLATE paths still marked, "so that
    // converting them without updating this file is a decision somebody has to make here". That is
    // the decision, made here. They answer now, and with them the marked-refusal vocabulary has
    // left the file entirely — which is a strictly stronger fact than the one being replaced.
    for (const fn of ["saveTemplate", "recalcTemplate"]) {
      const b = body(a, `export async function ${fn}(`);
      expect(b, `${fn} marks nothing`).not.toMatch(/\brefuse\(/);
      expect(b, `${fn} shows no driver text`).not.toContain("safeDatabaseMessage(");
      expect(b, `${fn} returns its context refusal`).toContain("if (!pre.ok) return pre;");
      expect(b, `${fn} returns its success`).toContain("return saved(");
    }
    expect(a, "no marked refusal survives anywhere in the file")
      .not.toMatch(/\brefuse\(|asRefusal|safeDatabaseMessage/);
    // The only throws left are LOST ANSWERS — two per quotation save, one lost answer plus one
    // after-write case on the template paths — and every one of them is unmarked on purpose.
    expect(a).toContain("throw quotationLostAnswer();");
    expect(a).toContain("throw templateLostAnswer();");
    expect(a).toContain("throw templateHistoryUnconfirmed();");
  });

  it("A-008 QUOTE-01 — the save preamble RETURNS its two decisions, in the same order", () => {
    // Sliced by hand rather than through `body()`: the preamble's return type now contains a `}`
    // on the declaration line (`{ ok: true; ctx: QuoteCtx } | QuotationSaveRefusal`), and `body()`
    // ends at the first `\n}` it finds, which would hand this test the type instead of the code.
    const a = A();
    const from = a.indexOf("async function quotationSaveContext(");
    const pre = a.slice(from, a.indexOf("\n\n", from));
    expect(from, "the preamble exists").toBeGreaterThan(-1);
    expect(pre.length, "and the slice really contains its body").toBeGreaterThan(300);
    expect(pre).toContain('return deny("NOT_PERMITTED", quotationContextRefusalText(e));');
    expect(pre, "the Finance gate is still first, and still asked").toContain("const author = checkQuotationAuthor(ctx.role);");
    expect(pre.indexOf("checkQuotationAuthor("), "…before the sale-range approval, as it always was")
      .toBeLessThan(pre.indexOf("assertCanApproveSaleRanges("));
    expect(pre, "and it never throws a decision").not.toMatch(/throw /);
  });

  it("and both callers still classify rather than print", () => {
    for (const [name, src] of [["quote builder", BUILDER()], ["multi-quote", MULTI()]] as const) {
      expect(src, `${name} classifies`).toContain('classifySaveError(e) === "refused"');
      expect(src, `${name} shows the authored refusal`).toContain("refusalMessage(e)");
      expect(src, `${name} has an authored amber`).toContain("UNCONFIRMED_QUOTATION_SAVE");
    }
    expect(BUILDER(), "and templates get their own amber, pointing at Templates")
      .toContain("UNCONFIRMED_TEMPLATE_SAVE");
  });

  it("the builder's three tones are unchanged", () => {
    expect(BUILDER()).toContain('const [savedTone, setSavedTone] = useState<"ok" | "warn" | "err">("ok");');
    expect(BUILDER()).toContain('setSavedTone(refused ? "err" : "warn");');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   8 · THE IMPOSSIBLE INSTRUCTION, REFUSED EVERYWHERE
   ────────────────────────────────────────────────────────────────────────── */
describe("§8 nothing on a quotation screen tells anyone to set Won by hand", () => {
  it("the state machine still forbids it, from every source status", () => {
    for (const from of QUOTATION_STATUSES) {
      expect(isValidQuotationTransition(from, "won"), `${from} → won must stay impossible`).toBe(false);
    }
    expect(code(RAW("lib/quote/status.ts"))).toContain("won: [],   // terminal");
  });

  it("and no screen or action authors the instruction, in any wording", () => {
    for (const [name, src] of [
      ["actions", A()], ["quotations list", LIST()], ["quote builder", BUILDER()],
      ["convert outcomes", code(RAW("lib/quote/convertOutcome.ts"))],
      ["write outcomes", code(RAW("lib/quote/quotationWriteOutcome.ts"))],
    ] as const) {
      const low = src.toLowerCase();
      for (const impossible of [
        "set it to won", "set the status to won", "change the status to won",
        "mark it as won yourself", "mark the quotation won", "by hand",
      ]) {
        expect(low, `${name} must not say "${impossible}"`).not.toContain(impossible);
      }
    }
  });

  it("the union still covers every conversion answer, so none can fall through untold", () => {
    const m = code(RAW("lib/quote/convertOutcome.ts"));
    for (const k of CONVERT_QUOTATION_KINDS) {
      expect(m, `${k} needs a sentence`).toContain(`case "${k}": return`);
    }
    const tone = m.slice(m.indexOf("export function convertQuotationTone("));
    for (const k of CONVERT_QUOTATION_KINDS) expect(tone, `${k} needs a tone`).toContain(`case "${k}":`);
    expect(tone.slice(0, tone.indexOf("\n}")), "no default branch may swallow a future kind")
      .not.toMatch(/\bdefault\s*:/);
  });

  it("nothing invisible was smuggled into the files this slice added", () => {
    for (const f of ["lib/quote/quotationWriteOutcome.ts", "lib/quote/quotationWriteOutcome.test.ts",
      "lib/quote/convertOutcomeAh4.test.ts", "app/quote/quoteScreenRawDigestPathsPfrAh4.test.ts"]) {
      const offenders = [...RAW(f)].filter((ch) =>
        /[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(ch) && ch !== "\n" && ch !== "\r" && ch !== "\t");
      expect(offenders.map((c) => c.codePointAt(0)?.toString(16)).join(","), f).toBe("");
    }
  });

  it("no migration and no DDL rode along", () => {
    for (const f of ["app/quote/actions.ts", "lib/quote/quotationWriteOutcome.ts", "lib/quote/convertOutcome.ts"]) {
      expect(code(RAW(f)), `${f} must carry no DDL`).not.toMatch(/alter table|create table|create policy|drop column/i);
    }
  });
});
