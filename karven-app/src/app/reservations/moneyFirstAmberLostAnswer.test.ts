// A-008 SLICE 1 — THREE NON-IDEMPOTENT ADDS STOP SHOWING A LOST ANSWER AS A FAILURE.
//
// The A-008 scout established that every write BUTTON on this screen already carries
// `disabled={busy}`, so an in-flight double-click is not the hazard. The hazard is what the screen
// says AFTERWARDS. `wrap` paints every failure red except the hold-specific SAVED_BUT prefix, so a
// dropped socket produced "it failed" beside a form that still held every typed value — and the
// operator's next move is to press again.
//
// That matters here because none of these three tables can catch the second row:
//   payment     — no unique constraint  -> a supplier payment recorded twice
//   guide_cash  — no unique constraint  -> a guide's float overstated
//   reservation_hold — no unique constraint, and holdActions says so in its own words:
//                      "A hold has no unique constraint and addHold has no idempotent probe"
//
// Two mechanisms, chosen per action rather than uniformly, and the difference is the interesting
// part. `addSupplierPayment` and `addGuideCash` moved to `wrapMoney`, which is amber-by-default and
// red only for a MARKED refusal. `addHold` could NOT: after a COMMITTED insert it calls
// recomputeOptionRelease, which throws the SAVED_BUT sentence, and `wrapMoney` knows nothing about
// that prefix — routing it there would have replaced the specific "the hold was saved, but the
// option-release deadline could not be updated" message that PRs #110/#111 exist to deliver. So
// addHold RETURNS its lost-answer sentence and the caller renders amber itself.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { REFUSAL_MARKER, asRefusal, classifySaveError, refusalMessage } from "../../lib/ui/saveOutcome";
import { refused, saved, type SaveResult } from "../../lib/ui/saveResult";
import { assertPaymentInsertAllowed } from "../../lib/reservation/moneyGuards";
// NOT imported from ReservationDetailClient: that module reaches for "@/..." and this repo's vitest
// config defines no such alias, so loading it fails outright. Every sentence below is therefore
// extracted from source — the same approach dayActionsStartDateRefusal and the hold guards use.

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
/** Comments stripped — each of these modules explains the defect it removed, naming the very
 *  shapes the scans below forbid. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const PAY = () => RAW("app/reservations/paymentActions.ts");
const CASH = () => RAW("app/reservations/guideCashActions.ts");
const HOLD = () => RAW("app/reservations/holdActions.ts");
const UI = () => RAW("app/reservations/[id]/ReservationDetailClient.tsx");
const P = () => code(PAY()); const C = () => code(CASH()); const H = () => code(HOLD()); const U = () => code(UI());

/** Pull a declared sentence out of a source file, joining every string literal in the declaration
 *  so a two-part concatenation cannot be half-read — a mistake this repo has made before. */
const sentence = (src: string, name: string): string => {
  const decl = (src.match(new RegExp(`const ${name} =[\\s\\S]*?;`)) ?? [""])[0];
  return (decl.match(/"([^"]*)"/g) ?? []).map((q) => q.slice(1, -1)).join("");
};
const UNCONFIRMED_SUPPLIER_PAYMENT = sentence(RAW("app/reservations/[id]/ReservationDetailClient.tsx"), "UNCONFIRMED_SUPPLIER_PAYMENT");
const UNCONFIRMED_GUIDE_CASH = sentence(RAW("app/reservations/[id]/ReservationDetailClient.tsx"), "UNCONFIRMED_GUIDE_CASH");
const HOLD_ADD_UNCONFIRMED = sentence(RAW("app/reservations/holdActions.ts"), "HOLD_ADD_UNCONFIRMED");

const ALL_THREE: ReadonlyArray<readonly [string, string]> = [
  ["supplier payment", UNCONFIRMED_SUPPLIER_PAYMENT],
  ["guide cash", UNCONFIRMED_GUIDE_CASH],
  ["hold", HOLD_ADD_UNCONFIRMED],
];

describe("the scans are not vacuous", () => {
  it("all four files are found and are what this test means", () => {
    for (const s of [PAY(), CASH(), HOLD()]) expect(s).toMatch(/^\s*["']use server["']/);
    expect(UI()).toMatch(/^\s*["']use client["']/);
    expect(P()).toContain("export async function addSupplierPayment(");
    expect(C()).toContain("export async function addGuideCash(");
    expect(H()).toContain("export async function addHold(");
    // Non-vacuity for the extractor: every sentence must really have come out, whole. Without this
    // an empty match would let the wording rules below pass while asserting nothing at all.
    for (const [name, s] of ALL_THREE) {
      expect(s.length, `${name} sentence extracted`).toBeGreaterThan(60);
      expect(s.toLowerCase(), `${name} is the unconfirmed one`).toMatch(/may already|cannot confirm/);
    }
  });

  it("the stripper removes prose but keeps live code", () => {
    expect(P()).toContain('.from("payment").insert(');
    const sample = ['// throw new Error(ei.message)', '/* wrap(async () => { await addHold( */', 'const live = keep();'].join("\n");
    expect(code(sample)).not.toContain("ei.message");
    expect(code(sample)).toContain("const live = keep();");
  });
});

/* ─────────── 1. the lost answer is AMBER, on all three ─────────── */

describe("a lost answer no longer reads as a failure", () => {
  it("supplier payment: the unmarked throw classifies as UNCONFIRMED, so wrapMoney paints amber", () => {
    // The server throws this when no SQLSTATE came back. Unmarked is what makes it amber.
    expect(classifySaveError(new Error("SUPPLIER_PAYMENT_LOST_ANSWER"))).toBe("unconfirmed");
    expect(P()).toContain('throw new Error("SUPPLIER_PAYMENT_LOST_ANSWER");');
    expect(P(), "and it is NOT marked, or it would come back red")
      .not.toMatch(/refuse\(\s*["']SUPPLIER_PAYMENT_LOST_ANSWER/);
  });

  it("guide cash: same shape", () => {
    expect(classifySaveError(new Error("GUIDE_CASH_LOST_ANSWER"))).toBe("unconfirmed");
    expect(C()).toContain('throw new Error("GUIDE_CASH_LOST_ANSWER");');
    expect(C()).not.toMatch(/refuse\(\s*["']GUIDE_CASH_LOST_ANSWER/);
  });

  it("hold: the lost answer is RETURNED, not thrown, and the caller paints it amber", () => {
    // A throw would land in wrap's RED branch, which is the whole defect. It also would not
    // survive Next's production masking.
    expect(H()).toContain("return holdUnconfirmed(HOLD_ADD_UNCONFIRMED);");
    // Scoped to addHold's BODY. `createDefaultHolds` still throws the same constant and must keep
    // doing so — it is idempotent, so a red lost answer there cannot produce a duplicate. A
    // file-wide scan would have failed on that legitimate sibling.
    const h = H();
    const body = h.slice(h.indexOf("export async function addHold("), h.indexOf("export async function updateHold("));
    expect(body, "the addHold body really was located").toContain('.from("reservation_hold").insert({');
    expect(body, "addHold no longer THROWS the lost answer").not.toMatch(/:\s*HOLD_ADD_UNCONFIRMED\)/);
    expect(body).toContain("return holdUnconfirmed(HOLD_ADD_UNCONFIRMED);");
    // UPDATED BY THE HOLD TRANSPORT SLICE: the bare string became a typed three-way outcome, and
    // the amber is rendered centrally from it instead of at this one call site. What this test
    // protects — the lost answer is RETURNED, never thrown, and reaches the operator amber — is
    // unchanged and is asserted on both halves below.
    expect(H()).toContain("Promise<HoldWriteOutcome>");
    expect(U()).toContain("setMsg(out.message); setMsgErr(false); setMsgWarn(true);");
  });

  it("the two money adds are on the money wrapper, with their OWN sentence", () => {
    const u = U();
    expect(u).toContain("}, UNCONFIRMED_SUPPLIER_PAYMENT);");
    expect(u).toContain("}, UNCONFIRMED_GUIDE_CASH);");
    // …and no longer on the plain red wrapper.
    expect(u, "supplier payment left `wrap`").not.toContain("const recordSupPay = () => wrap(async () => {");
    expect(u, "guide cash left `wrap`").not.toContain("const addGc = () => wrap(async () => {");
    expect(u).toContain("const recordSupPay = () => wrapMoney(async () => {");
    expect(u).toContain("const addGc = () => wrapMoney(async () => {");
  });

  it("amber is set with msgErr FALSE / msgWarn TRUE on the hold path - the tone the box reads", () => {
    const u = U();
    expect(u).toContain('msgErr ? "border-red-300 bg-red-50 font-semibold text-red-800" : msgWarn ? "border-amber-300 bg-amber-50');
    expect(u).toContain('{msgErr ? "Refused. " : msgWarn ? "Not confirmed. " : ""}');
  });
});

/* ─────────── 2. the amber wording obeys the three rules ─────────── */

describe("the amber sentences claim neither success nor failure", () => {
  it("none says the row was created", () => {
    // The bare phrase is NOT the test. "cannot confirm WHETHER this hold was saved" is the exact
    // hedge these sentences are supposed to use, and a naive ban on "was saved" fails on the one
    // sentence that is most correct. What must be absent is an ASSERTION — the phrase reached
    // without a hedge in front of it. (The same mistake was made and fixed once in PR #113.)
    for (const [name, s] of ALL_THREE) {
      const low = s.toLowerCase();
      for (const m of low.matchAll(/\b(?:was|has been) (?:created|added|recorded|saved)\b/g)) {
        const before = low.slice(0, m.index);
        expect(before, `${name} asserts the row exists: "…${low.slice(Math.max(0, m.index - 40), m.index + 20)}…"`)
          .toMatch(/\b(whether|may|might)\b[^.]*$/);
      }
      expect(low, `${name}: no bare success claim`).not.toMatch(/^(the )?(payment|cash entry|hold) (was|has been) /);
    }
  });

  it("none says nothing was written - the claim that makes an operator redo real work", () => {
    for (const [name, s] of ALL_THREE) {
      expect(s.toLowerCase(), name).not.toMatch(/nothing (was|has been) (written|saved|added|recorded|created)/);
      expect(s.toLowerCase(), `${name}: no "no payment was recorded" either`).not.toMatch(/^no \w+ was /);
    }
  });

  it("none invites a blind retry", () => {
    for (const [name, s] of ALL_THREE) {
      expect(s.toLowerCase(), name).not.toMatch(/\btry again\b/);
    }
  });

  it("each says what to reload and what to check BEFORE acting again", () => {
    for (const [name, s] of ALL_THREE) {
      const low = s.toLowerCase();
      expect(low, `${name} names the remedy`).toMatch(/reload/);
      expect(low, `${name} says to check first`).toMatch(/check|look at/);
      expect(low, `${name} names the consequence of pressing again`).toMatch(/again/);
    }
  });

  it("each names the LIST to look at, because 'go and check' is useless without a where", () => {
    expect(UNCONFIRMED_SUPPLIER_PAYMENT).toContain("Supplier payments");
    expect(UNCONFIRMED_GUIDE_CASH).toContain("Guide cash");
    expect(ALL_THREE[2][1].toLowerCase()).toContain("holds");
  });

  it("the three are distinct - a shared sentence would hide which action fired", () => {
    const all = ALL_THREE.map(([, s]) => s);
    expect(new Set(all).size).toBe(3);
  });
});

/* ─────────── 3. a CONFIDENT refusal is still RED ─────────── */

describe("decided refusals keep their red", () => {
  // ── UPDATED BY A-008 TRANSPORT FIX 1 ──────────────────────────────────────────────────────
  // These two pins used to read `throw new Error(refuse(...))`, and that was an exact description
  // of the code at the time. It was never an exact description of what the OPERATOR saw. In a
  // production build Next replaces a thrown server-action message with a generic sentence plus a
  // digest, so the marker these pins guarded never arrived, `classifySaveError` found nothing,
  // and the branch they call "red" actually rendered AMBER — "this payment may already be
  // recorded" over an insert the database had refused. The decision is now RETURNED and the
  // caller re-throws it in the browser, where no framework boundary can rewrite it. Same tone
  // intended as before; this time the transport delivers it.
  it("supplier payment: the coded branch is RETURNED as a refusal, and the round trip lands red", () => {
    expect(P()).toContain('if (String(ei.code ?? "")) return refused("WRITE_REFUSED", PAYMENT_WRITE_REFUSED);');
    // Executed, not described: the exact two-step the caller performs on that returned value.
    const returned = refused("WRITE_REFUSED", sentence(PAY(), "PAYMENT_WRITE_REFUSED"));
    expect(returned.ok, "the sentence really came out of the shipped source").toBe(false);
    if (returned.ok) throw new Error("unreachable");
    expect(returned.message.length, "…and came out whole").toBeGreaterThan(40);
    const thrown = asRefusal(returned.message);
    expect(classifySaveError(thrown)).toBe("refused");
    expect(refusalMessage(thrown)).toContain("could not be recorded");
    expect(refusalMessage(thrown), "the marker is never shown").not.toContain(REFUSAL_MARKER);
  });

  it("guide cash: same", () => {
    expect(C()).toContain('if (String(ei.code ?? "")) return refused("WRITE_REFUSED", CASH_WRITE_REFUSED);');
    const thrown = asRefusal(sentence(CASH(), "CASH_WRITE_REFUSED"));
    expect(classifySaveError(thrown)).toBe("refused");
    expect(refusalMessage(thrown)).toContain("could not be added");
  });

  it("hold: the decided branches still THROW, so wrap still paints them red", () => {
    const h = H();
    expect(h).toContain("if (isMissingReservationForHold(ei)) throw new Error(NOT_FOUND);");
    expect(h).toContain("if (wasRefusedByDatabase(ei)) throw new Error(HOLD_WRITE_FAILED);");
  });

  it("the SQLSTATE is what decides, on both money paths", () => {
    for (const [name, src] of [["payment", P()], ["cash", C()]] as const) {
      expect(src, `${name} keys on the code`).toMatch(/if \(String\(e[a-z]*\.code \?\? ""\)\)/);
    }
  });

  it("the amount guard is still a refusal and still red", () => {
    // Same update, same reason as the two pins above: returned now, not thrown.
    expect(P()).toContain('if (!(Number(input.amount) > 0)) return refused("INVALID_INPUT", "Payment amount must be greater than 0.");');
    expect(classifySaveError(asRefusal("Payment amount must be greater than 0.")), "and it lands red").toBe("refused");
  });
});

/* ─────────── 4. success is untouched, and the form is not cleared on amber ─────────── */

describe("success still succeeds, and an unconfirmed save keeps the operator's typing", () => {
  it("the two money adds clear the form INSIDE the callback, so a throw never reaches it", () => {
    const u = U();
    // The clear and the success line both sit after the `await`, so an unconfirmed save (which
    // throws) skips both — the typed amount stays on screen, which is what the amber asks for.
    // The refusal throw sits BETWEEN the await and the reset, so a decided refusal skips the
    // reset exactly as an unconfirmed save already did. Neither may wipe the typed amount.
    expect(u).toMatch(/const res = await addSupplierPayment\(r\.id, \{[^}]*\}\);\s*\r?\n\s*if \(!res\.ok\) throw asRefusal\(res\.message\);\s*\r?\n\s*setSp\(\{/);
    expect(u).toContain('setMsg("Supplier payment recorded.");');
    expect(u).toMatch(/const res = await addGuideCash\(r\.id, \{[^}]*\}\); if \(!res\.ok\) throw asRefusal\(res\.message\); setGc\(\{/);
    expect(u).toContain('setMsg("Cash movement recorded.");');
  });

  it("the hold form is NOT cleared on an unconfirmed add", () => {
    const u = U();
    // UPDATED: the amber sentence is no longer set at this call site — `wrap` renders it from the
    // RETURNED outcome — so this pins the FORM decision, which is what the test was always about.
    const guard = u.indexOf('if (kind === "unconfirmed") {');
    const clear = u.indexOf('setHd({ hotelName: "", rooms: "", roomType: String(HOLD_DEFAULT_ROOM_TYPE), releaseDate: "", checkIn: "", checkOut: "" });');
    expect(guard, "the unconfirmed arm exists").toBeGreaterThan(-1);
    expect(clear, "the clear exists").toBeGreaterThan(-1);
    expect(clear, "the clear is in the else arm, not on the unconfirmed path").toBeGreaterThan(guard);
    expect(u).toContain("} else {");
    // …and the amber really is rendered, centrally, from the returned outcome.
    // HHR-01 RESTATED — the renderer reports landing now (a `refused` outcome did not land), so
    // its early exit returns true. The add form's reset rule, which this test is about, is
    // unchanged: it branches on the outcome's KIND, never on the wrapper's boolean.
    expect(u).toContain('if (!isHoldWriteOutcome(out) || out.kind === "saved") return true;');
  });

  it("'Hold added.' is armed ONLY by a confirmed write", () => {
    const u = U();
    expect(u).toContain(".then((o) => { outcome = o; return o; })");
    expect(u).toContain('if (kind === "saved") setMsg("Hold added.");');
    // A saved-but-incomplete write must NOT print it — that would paint over the warning.
    expect(u, "the success line is keyed on the clean kind alone").not.toContain('if (kind) setMsg("Hold added.");');
    // The old shape armed `clean` on any resolve — which, now that a lost answer RESOLVES, would
    // have printed "Hold added." over a hold nobody confirmed. That is the regression this pins.
    expect(u).not.toContain(".then(() => { clean = true; })");
  });

  it("addHold returns its outcome AFTER the recompute, so a saved-but cannot read as clean", () => {
    const h = H();
    const body = h.slice(h.indexOf("export async function addHold("), h.indexOf("export async function updateHold("));
    expect(body, "the addHold body was located").toContain(".from(\"reservation_hold\").insert({");
    expect(body, "it no longer returns a bare null").not.toContain("return null;");
    expect(body).toContain("return outcome;");
    // The outcome is seeded clean and only downgraded by the recompute, so the return must come
    // AFTER it — returning earlier would report every saved-but-incomplete write as clean.
    expect(body.indexOf("return outcome;"), "…and it is AFTER the recompute, not before it")
      .toBeGreaterThan(body.indexOf("await recomputeOptionRelease(supabase, reservationId);"));
    expect(body).toContain("let outcome: HoldWriteOutcome = holdSaved();");
  });
});

/* ─────────── 5. SAVED_BUT and the rest of the screen are untouched ─────────── */

describe("nothing else on the screen moved", () => {
  it("the SAVED_BUT amber path is byte-for-byte what it was", () => {
    const u = U();
    expect(u).toContain('const SAVED_BUT = "The hold was saved, but";');
    expect(u).toContain("landed = m.startsWith(SAVED_BUT); setMsg(m); setMsgErr(!landed); setMsgWarn(landed);");
    // addHold still reaches the recompute. RECOMPUTE_FAILED still throws OUT OF the helper, but it
    // is now caught at the call site and RETURNED — `wrap`'s prefix match could never have seen it
    // in production, which is the defect the hold-transport slice removed. The catch line below is
    // retained deliberately: `wrap` is shared, and it stays the right reading of any message that
    // does still carry the prefix.
    expect(H()).toContain("try { await recomputeOptionRelease(supabase, reservationId); }");
    expect(H()).toContain("catch (e) { outcome = savedButFrom(e); }");
    expect(H(), "the hold lost answer must not borrow the amber prefix")
      .not.toMatch(/HOLD_ADD_UNCONFIRMED =\s*\r?\n?\s*"The hold was saved/);
  });

  it("route / arrival / departure inputs are untouched, and still not disabled", () => {
    const hdr = code(RAW("app/reservations/[id]/ReservationHeader.tsx"));
    expect(hdr, "PR #113's focus fix stands").not.toMatch(/disabled\s*=/);
    expect(hdr).toContain("chain.current = chain.current.then(() => runSave(field, patch));");
    for (const f of ["route", "flightsArrival", "flightsDeparture"]) expect(hdr).toContain(`save("${f}", {`);
  });

  it("row-field update paths are untouched - none was disabled and none changed wrapper", () => {
    const u = U();
    expect(u).toContain('const gcField = (id: string, patch: Record<string, unknown>) => wrap(() => updateGuideCash(id, r.id, patch));');
    expect(u).toContain('const dayField = (id: string, field: string, val: string) => wrap(() => updateDay(id, r.id, { [field]: val || null }));');
    expect(u).toContain("const optField = (id: string, patch: Record<string, unknown>) => wrapMoney(() => updateOptional(id, r.id, patch), UNCONFIRMED_OPTIONAL_EDIT, true);");
  });

  it("the other adds were deliberately NOT broadened into this slice", () => {
    const u = U();
    for (const still of ["const addTrav = () => wrap(async () => {", "const addSg = () => wrap(async () => {", "const draftHolds = () => wrap(async () => {"]) {
      expect(u, "out of scope for slice 1, by instruction").toContain(still);
    }
  });

  it("existing wrapMoney users keep their own sentences", () => {
    const u = U();
    expect(u).toContain("}, UNCONFIRMED_COMMISSION_ADD);");
    expect(u).toContain("UNCONFIRMED_OPTIONAL_EDIT, true);");
  });

  it("no idempotency probe or DB constraint was introduced - explicitly out of scope", () => {
    for (const [name, src] of [["payment", P()], ["cash", C()]] as const) {
      expect(src, `${name}: no probe`).not.toMatch(/count:\s*"exact"/);
      expect(src, `${name}: no upsert`).not.toContain(".upsert(");
      expect(src, `${name}: no conflict target`).not.toContain("onConflict");
    }
  });
});

/* ─────────── 6. no raw driver text survives in either money module ─────────── */

describe("the raw Postgres echoes are gone from both money modules", () => {
  it("neither module reads a driver message any more", () => {
    // UPDATED TWICE, and both earlier versions described their own code honestly. Originally
    // nothing in either module read a `.message` at all, so banning the substring outright cost
    // nothing. The A-008 addendum introduced ONE legitimate read — the AUTHORIZATION guard's own
    // authored sentence, arriving as an Error — so `e.message` there reads OUR text, not the
    // driver's, and exactly that shape was subtracted. TRANSPORT FIX 1 keeps the read and changes
    // only how it travels: `refused("NOT_PERMITTED", ...)` instead of `throw refuse(...)`.
    // Every other `.message` still fails, including a re-introduced `error.message` or
    // `ei.message`. The subtraction is deliberately the WHOLE expression INCLUDING the
    // `refused("NOT_PERMITTED",` wrapper, so reverting that one site to a throw — or dropping the
    // code — stops it matching and fails this test too.
    const ALLOWED = 'refused("NOT_PERMITTED", e instanceof Error ? e.message : String(e))';
    for (const [name, src] of [["paymentActions", P()], ["guideCashActions", C()]] as const) {
      expect(src.split(ALLOWED).length - 1, `${name}: at most the one guard hand-off`).toBeLessThanOrEqual(1);
      expect(src.split(ALLOWED).join(""), `${name} still echoes .message`).not.toMatch(/\.message/);
      expect(src, `${name}: the old raw throw`).not.toContain("throw new Error(error.message)");
      expect(src).not.toContain("throw new Error(ei.message)");
    }
    // Non-vacuity: the one exception really is present, and really is the only one needed.
    expect(P(), "the allowed shape exists in paymentActions").toContain(ALLOWED);
    expect(C(), "guideCashActions needs no exception at all").not.toContain(".message");
  });

  it("the authored sentences expose nothing internal", () => {
    const sentences = [
      ...(PAY().match(/const PAYMENT_[A-Z_]+ =[\s\S]*?;/g) ?? []),
      ...(CASH().match(/const CASH_[A-Z_]+ =[\s\S]*?;/g) ?? []),
    ].map((d) => (d.match(/"([^"]*)"/g) ?? []).map((q) => q.slice(1, -1)).join(""));
    expect(sentences.length, "the sentences exist").toBeGreaterThanOrEqual(6);
    for (const s of sentences) {
      for (const leak of ["timeout", "connection", "postgres", "pgrst", "sqlstate", "policy", "constraint", "relation", "supabase", "null", "undefined"]) {
        expect(s.toLowerCase(), `"${s.slice(0, 40)}…" leaks "${leak}"`).not.toContain(leak);
      }
      expect(s.trim().endsWith("."), `"${s.slice(0, 40)}…" ends as a sentence`).toBe(true);
    }
  });

  it("safeDatabaseMessage is deliberately NOT used - it is a heuristic, not a guarantee", () => {
    // The Revisor's PR #113 MAJOR: it masks a fixed list and passes everything else through, and on
    // realistic operational failures most of them pass. These sentences are authored outright.
    for (const [name, src] of [["paymentActions", P()], ["guideCashActions", C()]] as const) {
      expect(src, name).not.toContain("safeDatabaseMessage");
    }
  });
});

// ================================================================================================
// ADDENDUM (Revisor MAJOR) — A PRE-WRITE AUTHORIZATION REFUSAL IS RED, NOT AMBER.
//
// Moving addSupplierPayment onto `wrapMoney` fixed the lost answer and broke something next to it.
// `assertPaymentInsertAllowed` runs BEFORE the insert and refuses deterministically — "The tour has
// started - only Admin/Master/Finance can record payments now." — but it threw UNMARKED, and
// wrapMoney treats anything unmarked as a lost answer. So a plain permission refusal told the
// operator their payment "may already be recorded on this reservation".
//
// That is not merely the wrong colour. It is a FALSE STATEMENT about money: no INSERT was
// attempted, so no payment can exist, and the sentence sends someone to hunt a payments table for
// a row that cannot be there. Amber-by-default is the safe direction for an UNKNOWN outcome; it is
// the wrong direction for a KNOWN one.
//
// The guard is marked at the CALL SITE, never in moneyGuards.ts: that module is shared with screens
// whose wrapper prints e.message verbatim and decodes no marker, so marking it at the definition
// would show them a literal "KARVEN_REFUSED:" prefix.
// ================================================================================================

describe("ADDENDUM — the payment authorization refusal is RED", () => {
  /** The exact guard call the action makes, with the hand-off the action wraps around it.
   *  Rebuilt from the SHIPPED source rather than re-typed, so a future edit that changes the
   *  transport back cannot leave this test passing against a private copy of the old shape.
   *
   *  UPDATED BY TRANSPORT FIX 1. The addendum version of this helper threw
   *  `new Error(refuse(...))` and asserted the throw classified as "refused". That was a true
   *  statement about the two functions it executed and a false statement about production: the
   *  throw it modelled happened on the SERVER, where Next replaces the message, so the marker
   *  never reached `classifySaveError` and the refusal rendered amber. The guard now RETURNS its
   *  decision and the CALLER re-throws it in the browser — so this helper models both halves. */
  const shippedGuardCall = (): ((role: string, status: string, startDate: string | null, today: string) => SaveResult) => {
    // paymentActions.ts is "use server" and imports through "@/...", which this repo's vitest
    // config cannot resolve, so the module itself cannot be loaded here. The proof is therefore
    // in two halves that must BOTH hold: the shipped call site is read out of source and pinned,
    // and the shape it pins is then EXECUTED against the real guard and the real helpers.
    const src = PAY();
    const anchor = src.indexOf("A-008 SLICE 1 ADDENDUM");
    expect(anchor, "the addendum call site is present in the shipped source").toBeGreaterThan(-1);
    const start = src.indexOf("try {", anchor);
    expect(start, "...and it opens a try block").toBeGreaterThan(anchor);
    const end = src.indexOf("const { error: ei }", start);
    expect(end, "...which closes before the insert").toBeGreaterThan(start);
    // Bounded at the insert deliberately: a wider slice would swallow the LATER refusal returns
    // in this file, and the mutant this test exists to kill - reverting this one site to a
    // throw, or dropping its code - would then still find one and pass.
    const body = src.slice(start, end);
    expect(body, "the guard is called inside the try").toContain("assertPaymentInsertAllowed(");
    expect(body, "...and its catch RETURNS a coded refusal, never throws")
      .toMatch(/catch \(e\) \{[\s\S]*return refused\("NOT_PERMITTED",/);
    expect(body, "...and nothing in that block throws any more").not.toMatch(/throw /);
    // Execute that shape against the real guard and the real helpers.
    return (role, status, startDate, today) => {
      try {
        assertPaymentInsertAllowed(role, status, startDate, today);
      } catch (e) {
        return refused("NOT_PERMITTED", e instanceof Error ? e.message : String(e));
      }
      return saved(undefined);
    };
  };

  it("EXECUTED: a tour-started refusal RETURNS ok:false with NOT_PERMITTED", () => {
    const guard = shippedGuardCall();
    // `regular` on a tour that has already started is the reachable refusal this guard exists for.
    const res = guard("regular", "in_operation", "2026-01-01", "2026-06-01");
    expect(res.ok, "the guard really did refuse — otherwise this test proves nothing").toBe(false);
    if (res.ok) throw new Error("unreachable");
    expect(res.code).toBe("NOT_PERMITTED");
    expect(res.message).toMatch(/only Admin\/Master\/Finance can record payments/);
  });

  it("EXECUTED: the caller re-throws it in the BROWSER, and it lands RED", () => {
    const guard = shippedGuardCall();
    const res = guard("regular", "in_operation", "2026-01-01", "2026-06-01");
    if (res.ok) throw new Error("unreachable");
    // This is the caller's half, verbatim: `if (!res.ok) throw asRefusal(res.message)`. Thrown
    // here, in the browser, the marker crosses no framework boundary and survives.
    const thrown = asRefusal(res.message);
    expect(classifySaveError(thrown), "a decided refusal must be RED").toBe("refused");
    expect(classifySaveError(thrown)).not.toBe("unconfirmed");
    const shown = refusalMessage(thrown);
    expect(shown, "the authored business refusal survives").toMatch(/only Admin\/Master\/Finance can record payments/);
    expect(shown, "the marker itself is never shown").not.toContain(REFUSAL_MARKER);
    // …and it must NOT be the amber sentence, which is the defect in one line.
    expect(shown).not.toBe(UNCONFIRMED_SUPPLIER_PAYMENT);
    expect(shown.toLowerCase(), "no false claim that a payment may exist").not.toMatch(/may already be recorded/);
  });

  it("EXECUTED: a permitted role passes through untouched — the RULE did not change", () => {
    const guard = shippedGuardCall();
    // Same guard, same arguments, same order. Admin on a started tour is still allowed.
    expect(guard("admin", "in_operation", "2026-01-01", "2026-06-01").ok).toBe(true);
    // …and a role that was allowed before the tour started still is.
    expect(guard("regular", "confirmed", "2026-12-01", "2026-06-01").ok).toBe(true);
  });

  it("the decision is RETURNED at the call site, in the shipped source", () => {
    const p = P();
    expect(p).toContain("try {");
    expect(p).toContain("assertPaymentInsertAllowed(role, r.status as string, r.start_date as string | null, operationalToday());");
    expect(p).toContain('return refused("NOT_PERMITTED", e instanceof Error ? e.message : String(e));');
    // The guard call is INSIDE the try, and the return is in its catch — not merely both present.
    const t = p.indexOf("try {", p.indexOf('if (error) return refused("READ_FAILED", PAYMENT_READ_FAILED);'));
    const g = p.indexOf("assertPaymentInsertAllowed(", t);
    const c = p.indexOf("catch (e)", t);
    const m = p.indexOf('return refused("NOT_PERMITTED"', t);
    expect(t, "the try exists after the read guard").toBeGreaterThan(-1);
    expect(g, "the guard is inside it").toBeGreaterThan(t);
    expect(c, "…followed by a catch").toBeGreaterThan(g);
    expect(m, "…whose body returns the refusal").toBeGreaterThan(c);
  });

  it("moneyGuards is NOT marked - it is shared with wrappers that would print the marker", () => {
    const guards = RAW("lib/reservation/moneyGuards.ts");
    expect(guards, "no marker at the definition").not.toContain("KARVEN_REFUSED");
    expect(guards, "and no import of the marker helpers").not.toContain("saveOutcome");
    // Non-vacuity: the guard really does live there and really does throw the sentence.
    expect(guards).toContain("export function assertPaymentInsertAllowed(");
    expect(guards).toContain("only Admin/Master/Finance can record payments now.");
  });

  it("the PERMISSION RULE itself was not touched", () => {
    const guards = RAW("lib/reservation/moneyGuards.ts");
    expect(guards).toContain("if (!canEditMoney(role, status, startDate, today))");
    // The action still passes the same four arguments in the same order, on the Baku day.
    expect(P()).toContain("assertPaymentInsertAllowed(role, r.status as string, r.start_date as string | null, operationalToday());");
  });

  it("the lost-answer path is STILL amber - the fix must not have reddened everything", () => {
    // The whole point of the parent commit. A marked authorization refusal and an unmarked lost
    // answer have to keep landing on different sides.
    expect(classifySaveError(new Error("SUPPLIER_PAYMENT_LOST_ANSWER"))).toBe("unconfirmed");
    expect(P()).toContain('throw new Error("SUPPLIER_PAYMENT_LOST_ANSWER");');
    expect(P(), "the lost answer must never be marked").not.toMatch(/refuse\([^)]*SUPPLIER_PAYMENT_LOST_ANSWER/);
    expect(UI()).toContain("}, UNCONFIRMED_SUPPLIER_PAYMENT);");
  });

  it("the insert payload, dates and status behaviour are unchanged", () => {
    const p = P();
    expect(p).toContain("amount: Number(input.amount), currency: input.currency || \"USD\",");
    expect(p).toContain("paid_on: input.paidOn || operationalToday(),");
    expect(p).toContain('kind: "supplier", supplier_id: input.supplierId || null,');
    expect((p.match(/\.insert\(/g) ?? []).length, "still one insert, no probe").toBe(1);
  });

  it("addHold and the SAVED_BUT semantics were not touched by this addendum", () => {
    expect(H()).toContain("return holdUnconfirmed(HOLD_ADD_UNCONFIRMED);");
    expect(H()).toContain("try { await recomputeOptionRelease(supabase, reservationId); }");
    expect(UI()).toContain('const SAVED_BUT = "The hold was saved, but";');
  });

  it("guideCashActions was not changed by this addendum", () => {
    // It has no pre-write authorization guard on the ADD path (guide cash is operational and open
    // to every role in the office), so the MAJOR has no sibling there to fix.
    const c = C();
    expect(c, "no phase/authorization gate on the add path").not.toContain("assertPaymentInsertAllowed");
    const add = c.slice(c.indexOf("export async function addGuideCash("), c.indexOf("export async function updateGuideCash("));
    expect(add, "the add path asserts no role gate at all").not.toContain("assertMoneyPrivileged");
    expect(add).toContain('throw new Error("GUIDE_CASH_LOST_ANSWER");');
  });
});
