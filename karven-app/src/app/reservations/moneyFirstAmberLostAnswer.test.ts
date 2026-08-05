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
import { REFUSAL_MARKER, classifySaveError, refusalMessage } from "../../lib/ui/saveOutcome";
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
    expect(H()).toContain("return HOLD_ADD_UNCONFIRMED;");
    // Scoped to addHold's BODY. `createDefaultHolds` still throws the same constant and must keep
    // doing so — it is idempotent, so a red lost answer there cannot produce a duplicate. A
    // file-wide scan would have failed on that legitimate sibling.
    const h = H();
    const body = h.slice(h.indexOf("export async function addHold("), h.indexOf("export async function updateHold("));
    expect(body, "the addHold body really was located").toContain('.from("reservation_hold").insert({');
    expect(body, "addHold no longer THROWS the lost answer").not.toMatch(/:\s*HOLD_ADD_UNCONFIRMED\)/);
    expect(body).toContain("return HOLD_ADD_UNCONFIRMED;");
    expect(H()).toContain("Promise<string | null>");
    expect(U()).toContain("setMsg(unconfirmed); setMsgErr(false); setMsgWarn(true);");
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
  it("supplier payment: the coded branch is MARKED, so wrapMoney reports 'refused'", () => {
    expect(P()).toContain('if (String(ei.code ?? "")) throw new Error(refuse(PAYMENT_WRITE_REFUSED));');
    const marked = new Error(`${REFUSAL_MARKER} This payment could not be recorded. No payment was recorded.`);
    expect(classifySaveError(marked)).toBe("refused");
    expect(refusalMessage(marked)).toContain("could not be recorded");
  });

  it("guide cash: same", () => {
    expect(C()).toContain('if (String(ei.code ?? "")) throw new Error(refuse(CASH_WRITE_REFUSED));');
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
    expect(P()).toContain('if (!(Number(input.amount) > 0)) throw new Error(refuse("Payment amount must be greater than 0."));');
  });
});

/* ─────────── 4. success is untouched, and the form is not cleared on amber ─────────── */

describe("success still succeeds, and an unconfirmed save keeps the operator's typing", () => {
  it("the two money adds clear the form INSIDE the callback, so a throw never reaches it", () => {
    const u = U();
    // The clear and the success line both sit after the `await`, so an unconfirmed save (which
    // throws) skips both — the typed amount stays on screen, which is what the amber asks for.
    expect(u).toMatch(/await addSupplierPayment\(r\.id, \{[^}]*\}\);\s*\r?\n\s*setSp\(\{/);
    expect(u).toContain('setMsg("Supplier payment recorded.");');
    expect(u).toMatch(/await addGuideCash\(r\.id, \{[^}]*\}\); setGc\(\{/);
    expect(u).toContain('setMsg("Cash movement recorded.");');
  });

  it("the hold form is NOT cleared on an unconfirmed add", () => {
    const u = U();
    const amber = u.indexOf("setMsg(unconfirmed); setMsgErr(false); setMsgWarn(true);");
    const clear = u.indexOf('setHd({ hotelName: "", rooms: "", roomType: String(HOLD_DEFAULT_ROOM_TYPE), releaseDate: "" });');
    expect(amber, "the amber branch exists").toBeGreaterThan(-1);
    expect(clear, "the clear exists").toBeGreaterThan(-1);
    // They are the two arms of one if/else — the clear must sit in the ELSE, after the amber.
    expect(clear, "the clear is in the else arm, not on the amber path").toBeGreaterThan(amber);
    expect(u).toContain("if (unconfirmed) {");
    expect(u).toContain("} else {");
  });

  it("'Hold added.' is armed ONLY by a confirmed write", () => {
    const u = U();
    expect(u).toContain(".then((u) => { unconfirmed = u; clean = u === null; })");
    expect(u).toContain('if (clean) setMsg("Hold added.");');
    // The old shape armed `clean` on any resolve — which, now that a lost answer RESOLVES, would
    // have printed "Hold added." over a hold nobody confirmed. That is the regression this pins.
    expect(u).not.toContain(".then(() => { clean = true; })");
  });

  it("addHold returns null on the confirmed path, so `clean` can be true at all", () => {
    const h = H();
    expect(h).toContain("return null;");
    const ret = h.lastIndexOf("return null;");
    expect(ret, "…and it is AFTER the recompute, not before it")
      .toBeGreaterThan(h.indexOf("await recomputeOptionRelease(supabase, reservationId);"));
  });
});

/* ─────────── 5. SAVED_BUT and the rest of the screen are untouched ─────────── */

describe("nothing else on the screen moved", () => {
  it("the SAVED_BUT amber path is byte-for-byte what it was", () => {
    const u = U();
    expect(u).toContain('const SAVED_BUT = "The hold was saved, but";');
    expect(u).toContain("landed = m.startsWith(SAVED_BUT); setMsg(m); setMsgErr(!landed); setMsgWarn(landed);");
    // addHold still reaches the recompute, so RECOMPUTE_FAILED still throws and still lands amber.
    expect(H()).toContain("try { await recomputeOptionRelease(supabase, reservationId); }");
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
    for (const [name, src] of [["paymentActions", P()], ["guideCashActions", C()]] as const) {
      expect(src, `${name} still echoes .message`).not.toMatch(/\.message/);
      expect(src, `${name}: the old raw throw`).not.toContain("throw new Error(error.message)");
      expect(src).not.toContain("throw new Error(ei.message)");
    }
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
