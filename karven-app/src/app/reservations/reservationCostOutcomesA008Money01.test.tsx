// A-008 MONEY-01 — the cost sheet's decided refusals are RETURNED, so they survive production.
//
// THE DEFECT. A sentence thrown from a server action is replaced by Next in a production build
// with a generic message plus a digest. That destroys the `KARVEN_REFUSED:` marker along with the
// words, so `classifySaveError` sees no marker, `wrapMoney` classifies `unconfirmed`, and every
// decided refusal on the cost sheet painted AMBER. Amber says "this MAY already be on the record —
// go and check". Said over a phase gate that ran before any insert, that is a false statement
// about money: it sends an operator hunting for a row that cannot exist, and it is the same
// sentence they are taught to trust when a row really might.
//
// WHAT THIS FILE PROVES:
//   §1 the discriminator, EXECUTED — a SQLSTATE is a decision, no SQLSTATE is a lost answer
//   §2 the authored sentences, and that no driver text can reach an operator through them
//   §3 every converted action ANSWERS, and only the unnameable is still thrown
//   §4 the screen re-throws the returned refusal in the BROWSER, and clears nothing on one
//   §5 what this slice did NOT touch: permissions, writes, revalidation, the unconverted action
//
// The rules live in a pure module and are CALLED here. The action and the screen are pinned as
// SOURCE. Imports are relative: `@/` does not resolve under vitest.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  AUTHORED_DB_CODES, authoredOrNeutral, classifyWriteError, classifyPreCheckError,
  contextRefusalText, deny, COST_REFUSAL_MESSAGES,
  COST_NOT_FOUND, TOUR_STARTED_MONEY, ARCHIVED_ADJUSTMENT, CORRECTION_REASON_REQUIRED,
  LINKED_SERVICE_LINE, COST_LOST_ANSWER, CONTEXT_REFUSED_FALLBACK,
} from "../../lib/reservation/costWriteOutcome";
import {
  DB_REFUSAL_TEXT, classifySaveError, refusalMessage, refuse, isDatabaseInternalMessage,
} from "../../lib/ui/saveOutcome";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const actions = read("app", "reservations", "costActions.ts");
const outcome = read("lib", "reservation", "costWriteOutcome.ts");
const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
const count = (h: string, n: string): number => h.split(n).length - 1;

/** The six mutations this slice converted. `createDefaultCostLines` is deliberately NOT here. */
const CONVERTED = [
  "addCostLine", "updateCostLine", "deleteCostLine",
  "addCommission", "updateCommission", "deleteCommission",
] as const;

const body = (src: string, fn: string): string => {
  const at = src.indexOf(`export async function ${fn}(`);
  expect(at, `${fn} exists`).toBeGreaterThan(-1);
  const next = src.indexOf("\nexport ", at + 10);
  return src.slice(at, next === -1 ? src.length : next);
};

/** Raw text an operator must never see, whatever route it takes. */
const BANNED = [
  "digest", "Application error", "PGRST", "42501", "23505", "permission denied",
  "row-level", "violates", "constraint", "relation \"", "foreign key", "TypeError",
  "Failed to fetch", "[object Object]", "undefined", "supabase", "postgres", "syntax",
] as const;
const assertClean = (text: string, why: string): void => {
  const low = text.toLowerCase();
  for (const b of BANNED)
    expect(`${why} contains ${b}: ${low.includes(b.toLowerCase())}`).toBe(`${why} contains ${b}: false`);
};

/* ─────────── §1 THE DISCRIMINATOR, EXECUTED ─────────── */

describe("§1 — a SQLSTATE is a decision; no SQLSTATE is a lost answer", () => {
  it("EXECUTED: coded driver errors become refusals, codeless ones become null", () => {
    // A code means Postgres/PostgREST DECIDED and rolled back: "nothing was written" is true.
    for (const code of ["23505", "42501", "P0001", "23514", "PGRST116", "22003"]) {
      const r = classifyWriteError({ code, message: "anything at all" });
      expect(r, code).not.toBe(null);
      expect(r!.ok).toBe(false);
      expect(r!.code, "a decided write refusal").toBe("WRITE_REFUSED");
    }
    // No code = supabase-js handed back a dropped socket / aborted request / non-JSON 5xx in the
    // SAME field. Writes are never auto-retried, so it MAY have committed. Null → the caller
    // throws → amber. Answering here would invite a second cost line.
    for (const lost of [
      { message: "TypeError: fetch failed" },
      { message: "canceling statement due to statement timeout" },
      { message: "", code: "" },
      { message: "something", code: null },
      {}, null, undefined,
    ]) expect(classifyWriteError(lost), JSON.stringify(lost)).toBe(null);
  });

  it("EXECUTED: a PRE-CHECK read is ALWAYS a refusal — code or no code", () => {
    // Its failure aborts before the write is attempted, so "nothing was written" is unconditional.
    // Routing these through the code test told an operator a delete "may already be gone" when the
    // DELETE had never been issued.
    for (const err of [{ code: "42501", message: "x" }, { message: "fetch failed" }, {}, null]) {
      const r = classifyPreCheckError(err);
      expect(r.ok).toBe(false);
      expect(r.code, JSON.stringify(err)).toBe("READ_FAILED");
      assertClean(r.message, "pre-check");
    }
    // The two are genuinely different judgements on the same input — that is the whole point.
    expect(classifyWriteError({ message: "fetch failed" })).toBe(null);
    expect(classifyPreCheckError({ message: "fetch failed" }).ok).toBe(false);
  });

  it("EXECUTED: only the codes KARVEN itself raises under let a sentence through", () => {
    expect([...AUTHORED_DB_CODES].sort(), "read out of the migrations, not assumed")
      .toEqual(["23514", "P0001"]);
    // 0039 raises bare P0001; 0037's archived lock and 0073's guards raise check_violation → 23514.
    expect(authoredOrNeutral({ code: "P0001", message: "A correction reason is required." }))
      .toBe("A correction reason is required.");
    expect(authoredOrNeutral({ code: "23514", message: "Reservation is archived — add an adjustment." }))
      .toBe("Reservation is archived — add an adjustment.");
    // Everything else is neutralised, including codes an operator can do nothing with.
    for (const code of ["42501", "23505", "PGRST116", "22003", "", undefined])
      expect(authoredOrNeutral({ code: code as string, message: "permission denied for table reservation_cost" }))
        .toBe(DB_REFUSAL_TEXT);
    // …and the TEXT is deny-by-default underneath: an allowed code cannot smuggle Postgres prose.
    expect(authoredOrNeutral({ code: "23514", message: 'new row for relation "reservation_cost" violates check constraint "x"' }))
      .toBe(DB_REFUSAL_TEXT);
    expect(authoredOrNeutral({ code: "P0001", message: "" })).toBe(DB_REFUSAL_TEXT);
    expect(authoredOrNeutral(null)).toBe(DB_REFUSAL_TEXT);
  });

  it("EXECUTED: the context refusal keeps authored words and drops driver text", () => {
    expect(contextRefusalText(new Error("Not signed in."))).toBe("Not signed in.");
    expect(contextRefusalText(new Error("Your account has no office assigned."))).toBe("Your account has no office assigned.");
    for (const leaky of [new Error(""), new Error("   "), new Error('relation "profile" does not exist'),
      new Error("JWT expired"), null, undefined, 0])
      expect(contextRefusalText(leaky), String(leaky)).toBe(CONTEXT_REFUSED_FALLBACK);
  });
});

/* ─────────── §2 THE SENTENCES ─────────── */

describe("§2 — what an operator reads, and what can never reach them", () => {
  it("every refusal sentence is authored, specific, and free of driver vocabulary", () => {
    for (const m of COST_REFUSAL_MESSAGES) {
      assertClean(m, m.slice(0, 30));
      expect(m.trim(), "not empty").not.toBe("");
      expect(isDatabaseInternalMessage(m), `${m.slice(0, 30)} is not database internals`).toBe(false);
    }
    // Each one says what happened AND what to do next — the ergonomics rule of this slice.
    expect(TOUR_STARTED_MONEY).toContain("Ask one of them");
    expect(ARCHIVED_ADJUSTMENT).toContain("ask your Master or Admin");
    expect(CORRECTION_REASON_REQUIRED).toContain("audit log");
    expect(LINKED_SERVICE_LINE).toContain("Services panel");
    expect(CONTEXT_REFUSED_FALLBACK).toContain("Sign in again");
    // The phase gate names the same three roles the on-screen lock banner names.
    for (const role of ["Finance", "Master", "Admin"]) expect(TOUR_STARTED_MONEY).toContain(role);
    expect(ui).toContain("Only <b>Finance</b>, <b>Master</b> or <b>Admin</b> can edit them now.");
  });

  it("EXECUTED: no returned refusal can carry driver text, whatever the driver said", () => {
    // Postgres prose the SIGN LIST redacts. It is deliberately not the whole universe of driver
    // text: the sign list can only name leaks somebody thought of, and `numeric field overflow`
    // is reachable from this screen and is not in it. The real protection is the CODE gate — a
    // message only survives at all under P0001/23514, the two codes KARVEN itself raises under,
    // and KARVEN does not raise "numeric field overflow". That second half is asserted below.
    const noisy = [
      'duplicate key value violates unique constraint "reservation_cost_pkey"',
      "permission denied for table reservation_cost",
      'new row for relation "reservation_cost" violates row-level security policy',
      "insert or update on table violates foreign key constraint",
    ];
    let checked = 0;
    for (const message of noisy) {
      for (const code of ["23505", "42501", "P0001", "23514", "", undefined]) {
        const w = classifyWriteError({ code: code as string, message });
        if (w) { expect(w.message.includes(message), `write leaked: ${message.slice(0, 30)}`).toBe(false); assertClean(w.message, "write"); }
        const p = classifyPreCheckError({ code: code as string, message });
        expect(p.message.includes(message), `pre-check leaked: ${message.slice(0, 30)}`).toBe(false);
        assertClean(p.message, "pre-check");
        checked++;
      }
    }
    expect(checked, "every noisy message against every code").toBe(noisy.length * 6);
    // THE CODE GATE, stated as its own claim: a message an operator could not act on survives only
    // if it arrives under one of the two codes KARVEN raises with. Under every other code —
    // including a driver failure carrying no code at all — the words never travel.
    for (const message of ["numeric field overflow", "canceling statement due to statement timeout"]) {
      for (const code of ["23505", "42501", "PGRST116", "22003", "", undefined])
        expect(authoredOrNeutral({ code: code as string, message }), `${code} must neutralise`).toBe(DB_REFUSAL_TEXT);
      // …and under an allowed code it does pass, which is the deliberate trade CC-26 documented:
      // those codes exist only where KARVEN itself wrote the sentence.
      expect(authoredOrNeutral({ code: "P0001", message }), "the allowed code is the whole guard").toBe(message);
    }
  });

  it("EXECUTED: the LOST-ANSWER sentence never claims that nothing was written", () => {
    expect(COST_LOST_ANSWER).not.toContain("Nothing was written");
    expect(COST_LOST_ANSWER.toLowerCase()).toContain("may or may not");
    expect(COST_LOST_ANSWER.toLowerCase()).toContain("reload");
    // …while DB_REFUSAL_TEXT is still the one that DOES promise it, for the refusals that can.
    expect(DB_REFUSAL_TEXT).toContain("Nothing was written.");
    // Unmarked, so the browser reads it as unconfirmed — never as a refusal.
    expect(classifySaveError(new Error(COST_LOST_ANSWER))).toBe("unconfirmed");
    // …and a MARKED authored sentence still reads as a refusal, for the one action still throwing.
    expect(classifySaveError(new Error(refuse(COST_NOT_FOUND)))).toBe("refused");
    expect(refusalMessage(new Error(refuse(COST_NOT_FOUND)))).toBe(COST_NOT_FOUND);
  });

  it("EXECUTED: a returned refusal carries NO marker — it is data, not a thrown sentence", () => {
    // Putting one here would print literally on any screen that renders `message` directly.
    for (const m of COST_REFUSAL_MESSAGES)
      expect(deny("WRITE_REFUSED", m).message.startsWith("KARVEN_REFUSED:"), m.slice(0, 24)).toBe(false);
    expect(deny("NOT_PERMITTED", COST_NOT_FOUND))
      .toEqual({ ok: false, code: "NOT_PERMITTED", message: COST_NOT_FOUND });
  });
});

/* ─────────── §3 THE ACTION BOUNDARIES ─────────── */

describe("§3 — every converted action answers; only the unnameable is thrown", () => {
  it("all six declare the shared result type", () => {
    for (const fn of CONVERTED) {
      const decl = actions.indexOf(`export async function ${fn}(`);
      expect(decl, `${fn} exists`).toBeGreaterThan(-1);
      expect(actions.slice(decl, actions.indexOf("{", decl) + 1), `${fn} answers`)
        .toContain("): Promise<SaveResult> {");
    }
    expect(actions).toContain('import { type SaveResult, saved } from "@/lib/ui/saveResult";');
  });

  it("each one gates, propagates, and confirms exactly once", () => {
    for (const fn of CONVERTED) {
      const b = body(actions, fn);
      expect(b, `${fn} gates`).toContain("const gate = await moneyContext();\n  if (!gate.ok) return gate;");
      expect(b, `${fn} checks the money phase`).toContain("const money = await checkCanEditMoney(supabase, role, reservationId);\n  if (!money.ok) return money;");
      expect(count(b, "return saved(undefined);"), `${fn} confirms once`).toBe(1);
      // The gate runs before any client, read or write.
      const gateAt = b.indexOf("const gate = await moneyContext();");
      for (const io of ["createAdminClient", ".from(", ".rpc(", "revalidatePath"]) {
        const at = b.indexOf(io);
        if (at > -1) expect(at, `${fn} does ${io} before its gate`).toBeGreaterThan(gateAt);
      }
    }
  });

  it("the write judgement is the same three lines everywhere, and the throw is the lost answer", () => {
    const JUDGE = "if (error) { const decided = classifyWriteError(error); if (decided) return decided; throw lostAnswer(); }";
    const JUDGE_I = "if (ei) { const decided = classifyWriteError(ei); if (decided) return decided; throw lostAnswer(); }";
    expect(count(actions, JUDGE) + count(actions, JUDGE_I), "one per write, six writes plus two RPCs").toBe(8);
    expect(actions).toContain("const lostAnswer = (): Error => new Error(COST_LOST_ANSWER);");
    // No converted action throws anything else.
    for (const fn of CONVERTED) {
      const b = body(actions, fn);
      for (const t of b.match(/throw [^;]+;/g) ?? [])
        expect(t, `${fn} throws something that is not the lost answer: ${t}`).toBe("throw lostAnswer();");
    }
  });

  it("a decided refusal is never a throw, and a lost answer is never a return", () => {
    for (const fn of CONVERTED) {
      const b = body(actions, fn);
      expect(b, `${fn} must not throw a marked sentence`).not.toContain("throw new Error(refuse(");
      expect(b, `${fn} must not return the lost answer as a decision`).not.toContain("COST_LOST_ANSWER");
      expect(b, `${fn} must not surface a raw driver message`).not.toMatch(/\w+\.message/);
    }
  });

  it("the RLS zero-row case is a decision, said the same way at every site", () => {
    expect(count(actions, 'if (!data?.length) return deny("NOT_PERMITTED", COST_NOT_FOUND);'),
      "updateCostLine, deleteCostLine, updateCommission, deleteCommission").toBe(4);
  });

  it("the linked-service-line rule still refuses, and still only for direct reservations", () => {
    const b = body(actions, "deleteCostLine");
    expect(b).toContain("if (direct) {");
    expect(b).toContain('return deny("NOT_PERMITTED", LINKED_SERVICE_LINE);');
    expect(b.indexOf("if (direct) {"), "the probe runs before the delete")
      .toBeLessThan(b.indexOf('.from("reservation_cost").delete()'));
    expect(b).toContain("if (el) return classifyPreCheckError(el);");
  });
});

/* ─────────── §4 THE SCREEN ─────────── */

/** The shipped consumption idiom, executed: `wrapMoney` runs the callback, the callback re-throws
 *  a returned refusal in the BROWSER (where no boundary masks it), and only a clean run resets. */
function wrapMoneyLike(answer: () => unknown): { tone: string; text: string; cleared: boolean } {
  let cleared = false;
  try {
    const res = answer() as { ok: boolean; message: string };
    if (!res.ok) throw new Error(refuse(res.message));   // === `throw asRefusal(res.message)`
    cleared = true;
    return { tone: "ok", text: "Cost line added.", cleared };
  } catch (e) {
    return classifySaveError(e) === "refused"
      ? { tone: "err", text: refusalMessage(e), cleared }
      : { tone: "warn", text: "KARVEN could not confirm…", cleared };
  }
}

describe("§4 — the browser re-throws the decision, and a refusal clears nothing", () => {
  it("all eight cost and commission call sites re-throw with the marker helper", () => {
    expect(count(ui, "if (!res.ok) throw asRefusal(res.message);"),
      "MONEY-01's eight, plus transport fix 1's two").toBe(10);
    for (const fn of CONVERTED)
      expect(ui, `${fn} is consumed as a result`).toMatch(new RegExp(`const res = await ${fn}\\(`));
    expect(ui, "imported, not hand-rolled")
      .toContain('import { asRefusal, classifySaveError, refusalMessage, type SaveOutcome } from "@/lib/ui/saveOutcome";');
  });

  it("the throw sits BETWEEN the await and the reset at every converted site", () => {
    // If it sat after, a refusal would clear the operator's typed row before they could correct it.
    for (const m of ui.match(/const res = await (?:addCostLine|updateCostLine|deleteCostLine|addCommission|updateCommission|deleteCommission)\([\s\S]{0,400}?;/g) ?? []) {
      const tail = ui.slice(ui.indexOf(m) + m.length, ui.indexOf(m) + m.length + 120);
      expect(tail.trimStart().startsWith("if (!res.ok) throw asRefusal(res.message);"),
        `the guard must be the very next statement: ${m.slice(0, 60)}`).toBe(true);
    }
  });

  it("EXECUTED: a returned refusal reads RED with the authored words — the whole point", () => {
    for (const message of [COST_NOT_FOUND, TOUR_STARTED_MONEY, ARCHIVED_ADJUSTMENT,
      CORRECTION_REASON_REQUIRED, LINKED_SERVICE_LINE, DB_REFUSAL_TEXT]) {
      const shown = wrapMoneyLike(() => ({ ok: false, message }));
      expect(shown.tone, message.slice(0, 30)).toBe("err");
      expect(shown.text, "verbatim, not a digest").toBe(message);
      expect(shown.cleared, "a refusal clears nothing").toBe(false);
      assertClean(shown.text, "rendered refusal");
    }
  });

  it("EXECUTED: a lost answer still reads AMBER, and success still clears", () => {
    const lost = wrapMoneyLike(() => { throw new Error(COST_LOST_ANSWER); });
    expect(lost.tone, "we do not know is not a refusal").toBe("warn");
    expect(lost.cleared).toBe(false);
    // A production-masked throw is the case that started all of this: still amber, never red.
    const masked = wrapMoneyLike(() => { throw new Error("An error occurred in the Server Components render. (digest: 3961079827)"); });
    expect(masked.tone).toBe("warn");
    assertClean(masked.text, "masked throw");
    const ok = wrapMoneyLike(() => ({ ok: true, message: "" }));
    expect(ok.tone).toBe("ok");
    expect(ok.cleared, "non-vacuity: a confirmed save does clear").toBe(true);
  });

  it("the two rollback sites still roll back on a refusal", () => {
    // The office and variance-reason selects show a STORED FACT, so a refused pick must revert.
    // They read `wrapMoney`'s own outcome, which is unchanged by this slice.
    expect(count(ui, 'if (res === "refused") setField(i, { office_id: prev });'), "office").toBe(1);
    expect(count(ui, 'if (res === "refused") setField(i, { variance_reason: prev });'), "variance").toBe(1);
  });
});

/* ─────────── §5 WHAT THIS SLICE DID NOT TOUCH ─────────── */

describe("§5 — transport moved; behaviour did not", () => {
  it("the permission rule is the same rule, asked the same way", () => {
    const g = actions.slice(actions.indexOf("async function checkCanEditMoney("));
    const g1 = g.slice(0, g.indexOf("\n}") + 2);
    expect(g1).toContain('.select("start_date, status, quotation_id").eq("id", reservationId).single();');
    expect(g1).toContain("const today = operationalToday();");
    expect(g1).toContain("canEditMoney(role, r.status as string, r.start_date as string | null, today)");
    expect(g1).toContain("tourStarted(r.status as string, r.start_date as string | null, today)");
    expect(g1).toContain("isDirectReservation(r)");
    // One day, asked once — PACK-D's rule, unchanged.
    expect(count(actions, "const today = operationalToday();"), "one definition").toBe(1);
    // No copy of the money gate was left behind to be edited by mistake.
    expect(actions, "the throwing twin is gone").not.toContain("async function assertCanEditMoney(");
    expect(actions).not.toContain("function assertAdjustmentReason(");
  });

  it("the writes and their payloads are untouched", () => {
    expect(actions).toContain('.from("reservation_cost").insert({');
    expect(actions).toContain('.from("reservation_commission").insert({');
    expect(actions).toContain('.rpc("correct_reservation_cost", { p_id: id, p_patch: clean, p_reason: reason.trim().slice(0, 500) })');
    expect(actions).toContain('.rpc("correct_reservation_commission", { p_id: id, p_patch: clean, p_reason: reason.trim().slice(0, 500) })');
    expect(actions).toContain("needsCorrectionReason(started, status)");
    expect(actions).toContain("expected_amount: nonNeg(input.amount)");
    expect(count(actions, "auth.admin"), "no admin client on this screen, still").toBe(0);
  });

  it("revalidation is exactly where CC-26 left it — absent from the cost and commission writes", () => {
    // CC-26 removed it deliberately: it does not fix the 503s, and it coupled a fragile render to
    // a committed write. The client already refreshes in a `finally`. This slice changed none of
    // that, and the two calls that DO exist still belong to setOptionReleaseDate.
    for (const fn of CONVERTED)
      expect(body(actions, fn), `${fn} must not revalidate`).not.toContain("revalidatePath");
    expect(count(actions, "revalidatePath("), "setOptionReleaseDate's two, and nothing else").toBe(2);
    expect(body(actions, "setOptionReleaseDate")).toContain('revalidatePath(`/reservations/${reservationId}`);');
    expect(body(actions, "setOptionReleaseDate")).toContain('revalidatePath("/reservations");');
  });

  it("A-008 COST-01 INVERTED: createDefaultCostLines IS converted; setOptionReleaseDate still is not", () => {
    // MONEY-01 named both as deliberate omissions, and gave a reason for each. The first reason is
    // spent: `createDefaultCostLines` kept its own `DraftCostLinesResult` contract and had a second
    // caller in app/quote/actions.ts, so converting it was its own slice — and this is that slice.
    // It EXTENDED the union it already had rather than growing a parallel one, and the conversion
    // caller needed no change at all: it reads `.kind === "seeded"`, an allow-list of one, so a new
    // answer can only make its flag false.
    //
    // The second reason still stands. setOptionReleaseDate belongs to the hold slice and is pinned
    // by s3e2StructuralGuard; its throws are UNMARKED, so it was never in the A-008 marked
    // inventory to begin with. It is named here so widening stays a decision, not a quiet diff.
    const drafter = body(actions, "createDefaultCostLines");
    expect(drafter).toContain("Promise<DraftCostLinesResult>");
    expect(drafter, "the marked wrapper is gone").not.toContain("await saveContext();");
    expect(drafter, "…and it asks the answering gate instead").toContain("const gate = await moneyContext();");
    expect(drafter).toContain('if (!gate.ok) return { kind: "refused", message: gate.message };');
    expect(drafter, "the marked-Error factories are gone").not.toContain("preCheckFailure(");
    expect(drafter).not.toContain("dbFailure(");
    expect(body(actions, "setOptionReleaseDate")).toContain("Promise<void>");
    expect(read("app", "quote", "actions.ts"), "the second caller still awaits the bare union")
      .toContain("createDefaultCostLines");
    // Both factories are gone with their one caller. One copy of the discriminator, still.
    expect(actions).not.toContain("function dbFailure(err: DriverError | null | undefined): Error {");
    expect(actions).not.toContain("const preCheckFailure = (err: DriverError | null | undefined): Error =>");
    expect(actions, "no marker is constructed anywhere in the file").not.toMatch(/\brefuse\(/);
    expect(actions, "the rule is not restated here").not.toContain("AUTHORED_DB_CODES.has(");
  });

  it("no migration, no schema, no policy — this slice is transport only", () => {
    for (const banned of ["supabase.rpc(\"create_", "alter table", "create policy", "grant ", "drop "])
      expect(`costActions contains ${banned}: ${actions.toLowerCase().includes(banned)}`)
        .toBe(`costActions contains ${banned}: false`);
    // Comment-stripped: the module's header EXPLAINS why a rule must not live inside a
    // `"use server"` file, and a claim about code must not be defeated by prose about it.
    const outcomeCode = outcome.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\//gm, (m, lead) => (lead ?? ""));
    expect(outcomeCode, "the pure module touches no runtime at all")
      .not.toMatch(/use server|use client|createClient|revalidatePath|process\.env|console\./);
  });
});
