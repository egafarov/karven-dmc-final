// A-008 TRANSPORT FIX 1 — A DECIDED REFUSAL TRAVELS AS A RETURN VALUE.
//
// THE DEFECT. `saveOutcome.ts` marks a deliberate refusal with `KARVEN_REFUSED:` so the browser can
// tell "the server decided no" (red — nothing was written, correct it and retry) apart from "the
// answer was lost" (amber — it MAY be on the record, go and look). That only works if the sentence
// carrying the marker survives the trip. In a PRODUCTION build it does not: Next replaces a THROWN
// server-action message with a fixed generic sentence plus a digest. `app-page.runtime.prod.js`
// ships only the masking resolver — the dev-only message-revival path is absent from it — so no
// code path in a production build can rebuild the original text.
//
// The consequence is not cosmetic. Every decided refusal on these two money paths reached
// `classifySaveError` unmarked, classified `unconfirmed`, and `wrapMoney` painted it AMBER — telling
// an operator that a payment they were REFUSED "may already be recorded on this reservation". For a
// permission check that runs before the insert, and for a DB refusal that rolled back, that is a
// false statement about money: it sends someone hunting for a row that cannot exist, using the same
// sentence they are taught to trust when a row really might.
//
// THE FIX, and it is the shape this repo already proved. `headerActions`, `dayActions` and `addHold`
// return; `assignmentActions` has carried `{ ok, data } | { ok, code, message }` across nine actions
// since CORE-3A. The two money adds now RETURN their decision, and the CALLER re-throws it in the
// browser (`if (!res.ok) throw asRefusal(res.message)`) where nothing can rewrite it. A LOST ANSWER
// still throws, unmarked, from the server on purpose: masking is harmless there because amber is
// already the correct default for "we do not know".
//
// This file owns the new contract and the regression guard. The tone/wording rules live next door in
// moneyFirstAmberLostAnswer.test.ts and are unchanged by this slice.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { REFUSAL_MARKER, asRefusal, classifySaveError, refusalMessage } from "../../lib/ui/saveOutcome";
import { refused, saved } from "../../lib/ui/saveResult";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
/** Comments stripped — these modules explain the defect they removed, naming the very shapes the
 *  scans below forbid, so an un-stripped scan would match the prose instead of the code. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const PAY = () => RAW("app/reservations/paymentActions.ts");
const CASH = () => RAW("app/reservations/guideCashActions.ts");
const HOLD = () => RAW("app/reservations/holdActions.ts");
const UI = () => RAW("app/reservations/[id]/ReservationDetailClient.tsx");
const P = () => code(PAY()); const C = () => code(CASH()); const H = () => code(HOLD()); const U = () => code(UI());
const MODULES = () => [["paymentActions", P()], ["guideCashActions", C()]] as const;

/** Pull a declared sentence out of source, joining every string literal in the declaration so a
 *  two-part concatenation cannot be half-read. */
const sentence = (src: string, name: string): string => {
  const decl = (src.match(new RegExp(`const ${name} =[\\s\\S]*?;`)) ?? [""])[0];
  return (decl.match(/"([^"]*)"/g) ?? []).map((q) => q.slice(1, -1)).join("");
};

describe("the scans are not vacuous", () => {
  it("all four files load and are what this test means", () => {
    for (const s of [PAY(), CASH(), HOLD()]) expect(s).toMatch(/^\s*["']use server["']/);
    expect(UI()).toMatch(/^\s*["']use client["']/);
    expect(P()).toContain("export async function addSupplierPayment(");
    expect(C()).toContain("export async function addGuideCash(");
  });

  it("the stripper removes prose but keeps live code", () => {
    const sample = ['// throw new Error(refuse("x"))', '/* refuse( */', 'const live = keep();'].join("\n");
    expect(code(sample)).not.toContain("refuse(");
    expect(code(sample)).toContain("const live = keep();");
  });
});

/* ─────────── 1. the result module itself ─────────── */

describe("SaveResult says exactly two things, and marks neither", () => {
  it("saved() carries the data and nothing else", () => {
    const r = saved(undefined);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error("unreachable");
    expect(r.data).toBeUndefined();
  });

  it("refused() carries a stable code and an authored sentence", () => {
    const r = refused("WRITE_REFUSED", "This payment could not be recorded.");
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("unreachable");
    expect(r.code).toBe("WRITE_REFUSED");
    expect(r.message).toBe("This payment could not be recorded.");
  });

  it("refused() does NOT mark the sentence — a marker here would print literally", () => {
    // The marker is a transport detail of the THROWING path. Any screen that renders `message`
    // directly decodes nothing, so a marker baked in at this end would be shown to the operator.
    const r = refused("NOT_PERMITTED", "The tour has started.");
    if (r.ok) throw new Error("unreachable");
    expect(r.message).not.toContain(REFUSAL_MARKER);
    expect(JSON.stringify(r)).not.toContain(REFUSAL_MARKER);
  });

  it("the returned shape is plain serializable data — that is the whole point", () => {
    // A server action's return value crosses the RSC boundary as data. If it were not
    // round-trippable through JSON, the fix would not survive the trip either.
    const r = refused("READ_FAILED", "KARVEN could not open this reservation.");
    expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });
});

/* ─────────── 2. THE REGRESSION GUARD — this is what the PR exists to hold ─────────── */

describe("REGRESSION — neither money module may go back to throwing a marked refusal", () => {
  it("neither module calls refuse(), asRefusal, or even imports the marker helpers", () => {
    for (const [name, src] of MODULES()) {
      expect(src, `${name}: a marked refusal is thrown again`).not.toMatch(/throw new Error\(\s*refuse\(/);
      expect(src, `${name}: refuse( is called again`).not.toMatch(/\brefuse\(/);
      expect(src, `${name}: asRefusal is used again`).not.toContain("asRefusal");
      expect(src, `${name}: the marker module is imported again`).not.toContain("lib/ui/saveOutcome");
      expect(src, `${name}: the marker is inlined by hand`).not.toContain("KARVEN_REFUSED");
    }
  });

  it("…and non-vacuously: both really do use the new transport", () => {
    for (const [name, src] of MODULES()) {
      expect(src, `${name} imports the result type`).toContain('from "@/lib/ui/saveResult"');
      expect(src, `${name} returns at least one refusal`).toMatch(/return refused\("/);
      expect(src, `${name} returns success`).toContain("return saved(undefined);");
    }
  });

  it("every DECIDED refusal in both modules is a return, and they are all accounted for", () => {
    // paymentActions refuses on four grounds, guideCashActions on two. If a new refusal appears it
    // must be RETURNED — and this count makes someone come back here and say so.
    const pay = (P().match(/return refused\("/g) ?? []).length;
    const cash = (C().match(/return refused\("/g) ?? []).length;
    expect(pay, "paymentActions: invalid input, read failed, not permitted, write refused").toBe(4);
    expect(cash, "guideCashActions: read failed, write refused").toBe(2);
  });

  it("the marker never migrates into the shared guards either", () => {
    // moneyGuards is shared with screens whose wrapper prints `e.message` verbatim and decodes no
    // marker, so a marker at the definition would be shown to them as literal text.
    const guards = RAW("lib/reservation/moneyGuards.ts");
    expect(guards, "no marker at the definition").not.toContain("KARVEN_REFUSED");
    expect(guards, "no marker helpers").not.toContain("saveOutcome");
    expect(guards, "and no result type either — it stays a pure throwing guard").not.toContain("saveResult");
    // Non-vacuity: the guard really does live there and really does throw its sentence.
    expect(guards).toContain("export function assertPaymentInsertAllowed(");
    expect(guards).toContain("only Admin/Master/Finance can record payments now.");
  });
});

/* ─────────── 3. every authored refusal survives the round trip, word for word ─────────── */

describe("a DECIDED refusal reaches the operator RED, with its own words", () => {
  /** The six authored sentences these two modules can refuse with, read out of the shipped source
   *  rather than re-typed, paired with the code each is returned under. */
  const AUTHORED = (): ReadonlyArray<readonly [string, string, string]> => [
    ["payment: amount", "INVALID_INPUT", "Payment amount must be greater than 0."],
    ["payment: read", "READ_FAILED", sentence(PAY(), "PAYMENT_READ_FAILED")],
    ["payment: authorization", "NOT_PERMITTED", "The tour has started — only Admin/Master/Finance can record payments now."],
    ["payment: write", "WRITE_REFUSED", sentence(PAY(), "PAYMENT_WRITE_REFUSED")],
    ["cash: read", "READ_FAILED", sentence(CASH(), "CASH_READ_FAILED")],
    ["cash: write", "WRITE_REFUSED", sentence(CASH(), "CASH_WRITE_REFUSED")],
  ];

  it("each sentence really came out of the source, whole", () => {
    for (const [name, , s] of AUTHORED()) {
      expect(s.length, `${name}: extracted`).toBeGreaterThan(30);
      expect(s.trim().endsWith("."), `${name}: ends as a sentence`).toBe(true);
    }
  });

  it("EXECUTED: each returns ok:false, then classifies REFUSED once the caller re-throws it", () => {
    for (const [name, codeName, s] of AUTHORED()) {
      const res = refused(codeName as never, s);
      expect(res.ok, name).toBe(false);
      if (res.ok) throw new Error("unreachable");
      // The caller's half, verbatim.
      const thrown = asRefusal(res.message);
      expect(classifySaveError(thrown), `${name}: must be RED`).toBe("refused");
      expect(classifySaveError(thrown), `${name}: must NOT be amber`).not.toBe("unconfirmed");
    }
  });

  it("EXECUTED: refusalMessage gives the sentence back UNCHANGED and never the fallback", () => {
    // The real hazard this pins: `refusalMessage` runs the body through `isDatabaseInternalMessage`
    // and silently substitutes DB_REFUSAL_TEXT if it trips any banned fragment. An authored
    // sentence that happened to contain "connection", "policy" or "jwt" would be swallowed whole
    // and the operator would lose the one thing telling them what to fix.
    for (const [name, , s] of AUTHORED()) {
      const shown = refusalMessage(asRefusal(s));
      expect(shown, `${name}: returned verbatim`).toBe(s);
      expect(shown, `${name}: marker stripped`).not.toContain(REFUSAL_MARKER);
      expect(shown, `${name}: not the generic fallback`).not.toContain("ask your administrator");
    }
  });

  it("the shipped source returns each of them under the right code", () => {
    expect(P()).toContain('return refused("INVALID_INPUT", "Payment amount must be greater than 0.");');
    expect(P()).toContain('return refused("READ_FAILED", PAYMENT_READ_FAILED);');
    expect(P()).toContain('return refused("NOT_PERMITTED", e instanceof Error ? e.message : String(e));');
    expect(P()).toContain('return refused("WRITE_REFUSED", PAYMENT_WRITE_REFUSED);');
    expect(C()).toContain('return refused("READ_FAILED", CASH_READ_FAILED);');
    expect(C()).toContain('return refused("WRITE_REFUSED", CASH_WRITE_REFUSED);');
  });

  it("the SQLSTATE is still what separates decided from lost, on both paths", () => {
    for (const [name, src] of MODULES()) {
      expect(src, `${name} keys on the code`).toMatch(/if \(String\(e[a-z]*\.code \?\? ""\)\) return refused\("WRITE_REFUSED"/);
    }
  });
});

/* ─────────── 4. a LOST ANSWER is untouched, and still amber ─────────── */

describe("the lost answer still throws unmarked, and still lands amber", () => {
  it("both modules still throw their bare sentinel", () => {
    expect(P()).toContain('throw new Error("SUPPLIER_PAYMENT_LOST_ANSWER");');
    expect(C()).toContain('throw new Error("GUIDE_CASH_LOST_ANSWER");');
  });

  it("neither sentinel is wrapped in a refusal — that would turn amber red", () => {
    expect(P()).not.toMatch(/refused\([^)]*SUPPLIER_PAYMENT_LOST_ANSWER/);
    expect(C()).not.toMatch(/refused\([^)]*GUIDE_CASH_LOST_ANSWER/);
    expect(P()).not.toMatch(/return[^;]*SUPPLIER_PAYMENT_LOST_ANSWER/);
    expect(C()).not.toMatch(/return[^;]*GUIDE_CASH_LOST_ANSWER/);
  });

  it("EXECUTED: both classify as unconfirmed, so wrapMoney paints them amber", () => {
    expect(classifySaveError(new Error("SUPPLIER_PAYMENT_LOST_ANSWER"))).toBe("unconfirmed");
    expect(classifySaveError(new Error("GUIDE_CASH_LOST_ANSWER"))).toBe("unconfirmed");
  });

  it("EXECUTED: and so does the sentence Next actually delivers for a masked throw", () => {
    // The production shape, verbatim. This is the whole reason the decided refusals had to move:
    // whatever the server threw, THIS is what arrived, and it is correctly read as "we do not know".
    const masked = new Error("An error occurred in the Server Components render. The specific " +
      "message is omitted in production builds to avoid leaking sensitive details.");
    expect(classifySaveError(masked)).toBe("unconfirmed");
  });

  it("the amber sentences are still handed to wrapMoney, unchanged by this slice", () => {
    expect(U()).toContain("}, UNCONFIRMED_SUPPLIER_PAYMENT);");
    expect(U()).toContain("}, UNCONFIRMED_GUIDE_CASH);");
  });
});

/* ─────────── 5. the caller: re-throw in the browser, and never clear on a refusal ─────────── */

describe("the two call sites re-throw the decision in the BROWSER", () => {
  it("both do it, and with the marker-applying helper", () => {
    const u = U();
    // A-008 MONEY-01 RESTATED — 2 → 10. Transport fix 1 converted two call sites; MONEY-01 added
    // the eight cost-and-commission ones. The claim this test owns is unchanged and now covers all
    // of them: every returned refusal is re-thrown in the BROWSER, with the marker-applying helper,
    // and nobody hand-rolls the marker. The count is what notices a ninth arriving unreviewed.
    expect((u.match(/if \(!res\.ok\) throw asRefusal\(res\.message\);/g) ?? []).length,
      "transport fix 1's two, plus MONEY-01's eight").toBe(10);
    expect(u, "imported from the marker module, not hand-rolled").toContain("import { asRefusal, classifySaveError, refusalMessage, type SaveOutcome } from \"@/lib/ui/saveOutcome\";");
  });

  it("the throw sits BETWEEN the await and the reset — so a refusal never clears the form", () => {
    const u = U();
    // Supplier payment: await → throw → reset → success line, in that order and no other.
    expect(u).toMatch(/const res = await addSupplierPayment\(r\.id, \{[^}]*\}\);\s*\r?\n\s*if \(!res\.ok\) throw asRefusal\(res\.message\);\s*\r?\n\s*setSp\(\{/);
    // Guide cash: same sequence, on one line.
    expect(u).toMatch(/const res = await addGuideCash\(r\.id, \{[^}]*\}\); if \(!res\.ok\) throw asRefusal\(res\.message\); setGc\(\{/);
  });

  it("the success lines still print, and still only after the throw", () => {
    const u = U();
    for (const [label, marker, success] of [
      ["supplier payment", "addSupplierPayment", 'setMsg("Supplier payment recorded.");'],
      ["guide cash", "addGuideCash", 'setMsg("Cash movement recorded.");'],
    ] as const) {
      const at = u.indexOf(marker + "(r.id");
      expect(at, `${label}: call site found`).toBeGreaterThan(-1);
      const guardAt = u.indexOf("if (!res.ok) throw asRefusal(res.message);", at);
      const successAt = u.indexOf(success, at);
      expect(guardAt, `${label}: guard after the call`).toBeGreaterThan(at);
      expect(successAt, `${label}: success only after the guard`).toBeGreaterThan(guardAt);
    }
  });

  it("wrapMoney itself was NOT touched — its amber-by-default reading is the reason this works", () => {
    const u = U();
    expect(u).toContain("async function wrapMoney(fn: () => Promise<unknown>, unconfirmed = UNCONFIRMED_COST_LINE, staleOnRefusal = false): Promise<SaveOutcome> {");
    expect(u).toContain("outcome = classifySaveError(e);");
    expect(u).toContain('if (outcome === "refused") { setMsg(staleOnRefusal ? `${refusalMessage(e)} ${REFUSED_SCREEN_VALUE_STALE}` : refusalMessage(e)); setMsgErr(true); setMsgWarn(false); }');
    expect(u).toContain("else { setMsg(unconfirmed); setMsgErr(false); setMsgWarn(true); }");
  });

  it("the three tones still render as three tones", () => {
    const u = U();
    expect(u).toContain('msgErr ? "border-red-300 bg-red-50 font-semibold text-red-800" : msgWarn ? "border-amber-300 bg-amber-50');
    expect(u).toContain('{msgErr ? "Refused. " : msgWarn ? "Not confirmed. " : ""}');
  });
});

/* ─────────── 6. everything out of scope really is out of scope ─────────── */

describe("this slice touched nothing it was not asked to", () => {
  it("addHold and SAVED_BUT are untouched", () => {
    // addHold already returns its unconfirmed sentence (A-008 Slice 1) and is not part of this PR.
    // The constant is now carried by the typed outcome (A-008 hold transport slice); the property
    // this pin protects — the lost answer is RETURNED, not thrown — is unchanged.
    expect(H()).toContain("return holdUnconfirmed(HOLD_ADD_UNCONFIRMED);");
    expect(H(), "holdActions did not adopt the new result type in this PR").not.toContain("saveResult");
    expect(U()).toContain('const SAVED_BUT = "The hold was saved, but";');
    expect(U()).toContain("landed = m.startsWith(SAVED_BUT);");
  });

  it("KNOWN AND DELIBERATE: the other thrown-marker modules are NOT converted here", () => {
    // These had the SAME transport defect and each gets its own focused slice. Pinned so that
    // widening a PR is a decision someone has to make on purpose, in this file, rather than a diff
    // that quietly grew. This list said "delete a line only when that module is genuinely
    // converted" — A-008 MONEY-01 did exactly that for costActions and A-008 MONEY-02 for
    // serviceLineActions, so both lines are gone from here and their inverted claims sit in the
    // tests below.
    //
    // A-008 QUOTE-01 — `app/quote/actions.ts` was the last entry, and it is now PARTLY converted:
    // its two quotation SAVE paths answer, its two TEMPLATE paths do not. A file cannot be in a
    // list that means "wholly unconverted" and be half-done, so the list is EMPTY and the residual
    // debt is stated precisely in the test below instead of approximately here.
    const STILL_UNCONVERTED = [] as const;
    expect(STILL_UNCONVERTED, "no module is wholly unconverted any more").toHaveLength(0);
    for (const f of STILL_UNCONVERTED) {
      const src = code(RAW(f));
      expect(src, `${f} was converted without updating this pin`).toMatch(/\brefuse\(|asRefusal/);
      expect(src, `${f} should not have adopted saveResult in this PR`).not.toContain("saveResult");
    }
  });

  it("A-008 QUOTE-02 INVERTED — quote/actions.ts is FULLY converted, and this records it", () => {
    // QUOTE-01 left this pin naming two halves: quotation saves converted, template saves not.
    // QUOTE-02 took the other half, so the claim is replaced by its opposite. The A-008 line that
    // began with PR #142 ends in this file: no action here throws a decision, and the marked
    // vocabulary that carried them is gone with the last of its users.
    const src = code(RAW("app/quote/actions.ts"));
    const bodyOf = (fn: string) => {
      const from = src.indexOf(`export async function ${fn}(`);
      const next = src.indexOf("\nexport async function ", from + 1);
      return src.slice(from, next < 0 ? src.length : next);
    };
    expect(src, "it adopted the shared result type").toContain('from "@/lib/ui/saveResult"');
    for (const fn of ["saveQuotation", "saveQuotationVersion"]) {
      expect(bodyOf(fn), `${fn} answers`).toContain("): Promise<SaveResult<string>> {");
      expect(bodyOf(fn), `${fn} marks nothing`).not.toMatch(/\brefuse\(/);
      expect(bodyOf(fn), `${fn} keeps its lost answer as a throw`).toContain("throw quotationLostAnswer();");
    }
    expect(bodyOf("saveTemplate"), "saveTemplate answers").toContain("): Promise<SaveResult<string>> {");
    expect(bodyOf("recalcTemplate"), "recalcTemplate answers").toContain("): Promise<SaveResult<number>> {");
    for (const fn of ["saveTemplate", "recalcTemplate"])
      expect(bodyOf(fn), `${fn} marks nothing`).not.toMatch(/\brefuse\(/);
    expect(src, "the marked vocabulary has left the file with its last user")
      .not.toMatch(/\brefuse\(|asRefusal|safeDatabaseMessage/);
    // The after-write case is the ONE thing that must not have become a decision.
    expect(bodyOf("recalcTemplate")).toContain("throw templateHistoryUnconfirmed();");
  });

  it("A-008 MONEY-01 INVERTED — costActions HAS been converted, and this records it", () => {
    // The line above used to name costActions.ts. The money slice converted its six cost and
    // commission mutations, so the old claim is false and is replaced by its opposite rather than
    // quietly dropped: the module now carries the result type, and its six exported mutations
    // ANSWER. What it still throws is the lost answer, which must never become a return.
    const src = code(RAW("app/reservations/costActions.ts"));
    expect(src, "it adopted the shared result type").toContain('from "@/lib/ui/saveResult"');
    for (const fn of ["addCostLine", "updateCostLine", "deleteCostLine",
      "addCommission", "updateCommission", "deleteCommission"]) {
      const decl = src.indexOf(`export async function ${fn}(`);
      expect(decl, `${fn} exists`).toBeGreaterThan(-1);
      expect(src.slice(decl, src.indexOf("{", decl) + 1), `${fn} answers`)
        .toContain("): Promise<SaveResult> {");
    }
    // A-008 COST-01 INVERTED — `refuse` survived for the ONE action MONEY-01 did not convert.
    // That action is converted now: `createDefaultCostLines` answers with its own
    // `DraftCostLinesResult` union, which gained a `refused` kind, and the marker vocabulary has
    // left this file entirely along with the wrapper and the two marked-Error FACTORIES it fed.
    // The half of the old claim that still matters is unchanged and is asserted below: what is
    // thrown is the LOST answer, and a lost answer must never become a return.
    expect(src, "no marker is constructed here any more").not.toMatch(/\brefuse\(/);
    expect(src, "…nor imported").not.toContain('from "@/lib/ui/saveOutcome"');
    expect(src, "the drafter answers too").toContain("): Promise<DraftCostLinesResult> {");
    expect(src, "…and the lost answer is still a throw").toContain("throw lostAnswer();");
  });

  it("A-008 MONEY-02 INVERTED — serviceLineActions HAS been converted, and this records it", () => {
    // Same inversion, one slice later. Both write paths ANSWER; the marker is gone from the file
    // entirely, because nothing there throws a decision any more. What it gained that costActions
    // did not have at all is the CODE gate: before this slice every rpc error — a dropped socket
    // included — was reported as a rollback, on a write that creates a service line AND its
    // supplier cost row. That is the sentence an operator acts on by pressing Add a second time.
    const src = code(RAW("app/reservations/serviceLineActions.ts"));
    expect(src, "it adopted the shared result type").toContain('from "@/lib/ui/saveResult"');
    expect(src, "…and the marker is gone with the throws it used to travel on")
      .not.toMatch(/\brefuse\(|asRefusal/);
    expect(src).toContain("): Promise<SaveResult<string>> {");
    expect(src).toContain("export async function cancelServiceLine(reservationId: string, id: string): Promise<SaveResult> {");
    expect(src, "the lost answer is still a throw").toContain("throw lostAnswer();");
    // the judgement itself is pure and testable, not a string inside "use server"
    expect(code(RAW("lib/reservation/serviceLineWriteOutcome.ts")))
      .toContain("export function classifyServiceLineRpcError(");
  });

  it("voidReservationPayment keeps its own tone — it is idempotent and out of scope", () => {
    const p = P();
    expect(p).toContain("export async function voidReservationPayment(");
    expect(p).toContain("throw new Error(PAYMENT_VOID_REFUSED);");
    expect(p, "and it still does not adopt the result shape").not.toMatch(/voidReservationPayment[\s\S]*?return refused\(/);
  });

  it("the permission RULE, the payload, the dates and the status behaviour are unchanged", () => {
    const p = P();
    expect(RAW("lib/reservation/moneyGuards.ts")).toContain("if (!canEditMoney(role, status, startDate, today))");
    expect(p).toContain("assertPaymentInsertAllowed(role, r.status as string, r.start_date as string | null, operationalToday());");
    expect(p).toContain('amount: Number(input.amount), currency: input.currency || "USD",');
    expect(p).toContain("paid_on: input.paidOn || operationalToday(),");
    expect(p).toContain('kind: "supplier", supplier_id: input.supplierId || null,');
    expect((p.match(/\.insert\(/g) ?? []).length, "still one insert, no probe").toBe(1);
    expect(p, "no idempotency probe introduced").not.toMatch(/count:\s*"exact"|\.upsert\(|onConflict/);
    expect(C(), "no idempotency probe introduced").not.toMatch(/count:\s*"exact"|\.upsert\(|onConflict/);
  });
});
