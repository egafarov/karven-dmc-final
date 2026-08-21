// PARTNER-WRITE-01 — the partner detail screen's write outcomes.
//
// WHAT THIS FILE PROVES. Eight write handlers are reachable from /partners/[id]. Before this
// slice every one of them ended in `catch (e) { setMsg(e.message) }` — except the contact
// deactivation, which had no catch at all and failed in total silence. Two of the cards then
// chose the COLOUR by reading the sentence, so a refusal could render green.
//
// The claims below are in the order the brief asks for them:
//   §1 inventory — every handler is listed, and no raw path is unaccounted for
//   §2 raw-text ban — no rendered sentence can carry framework or driver text
//   §3 result mapping — saved is green, every refusal is red, every lost answer is amber
//   §4 input preservation — only a CONFIRMED save may clear, close or refresh
//   §5 the default-brand path, which is the debt PR #159's review named by name
//   §6 the server action contracts, including the one that is deliberately NOT changed
//   §7 scope — settings and reservations behave exactly as they did
//
// Client components use hooks, so — like the other partner guards in this folder — the screens
// are pinned as SOURCE and the pure module is EXECUTED. Imports are relative: `@/` does not
// resolve under vitest.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  type PartnerWriteResult, type PartnerWriteSubject,
  PARTNER_WRITE_KINDS, PARTNER_WRITE_SUBJECTS, PARTNER_WRITE_PATHS, PARTNER_NOT_FOUND_TEXT,
  PARTNER_INVALID_MESSAGES, PARTNER_NOTED_MESSAGES,
  partnerWriteTone, partnerWriteMessage, partnerSavedMessage, partnerUnconfirmedMessage,
  isPartnerWriteResult, partnerWriteScreenMessage,
  // A-008 PARTNER-01 — the office-tree reason, now that a `not_permitted` can carry one.
  PARTNER_PAX_TIERS_OTHER_OFFICE,
} from "../../lib/partner/writeOutcome";
import {
  DB_REFUSAL_TEXT, isDatabaseInternalMessage, refuse, classifySaveError, refusalMessage,
} from "../../lib/ui/saveOutcome";
import { validatePaymentPolicy } from "../../lib/partner/payment";
import { canUsePartnerCatalogue, PARTNER_CATALOGUE_ROLES } from "../../lib/partner/catalogueAccess";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
/** Comment-stripped: a claim about shipped code must never be satisfied by prose about it. A line
 *  comment must OPEN at the start of a line or after whitespace or one of `;{(=,` — otherwise a
 *  regex literal's closing delimiter after an escaped slash (`\/\//i`) reads as `//` and the
 *  stripper eats the rest of a real line. */
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const code = (...p: string[]): string => strip(raw(...p));
const count = (h: string, n: string): number => h.split(n).length - 1;

const CLIENT = ["app", "partners", "[id]", "PartnerDetailClient.tsx"] as const;
const GEO = ["app", "partners", "GeographyCard.tsx"] as const;
const PAY = ["app", "partners", "PaymentCard.tsx"] as const;
const ACTIONS = ["app", "partners", "actions.ts"] as const;
const BRANDS = ["app", "settings", "brandActions.ts"] as const;
/** The three files that make up the partner detail SCREEN. */
const SCREEN = [CLIENT, GEO, PAY] as const;

/** Index of the bracket closing the one at `open`, string-aware. -1 if unbalanced. */
const closerOf = (s: string, open: number): number => {
  let d = 0;
  let q = "";
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = ""; continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; continue; }
    if (c === "(" || c === "[" || c === "{") d++;
    else if (c === ")" || c === "]" || c === "}") { d--; if (d === 0) return i; }
  }
  return -1;
};

/** Every exported async function in a server-action file, mapped to its DECLARED return type.
 *  Depth-aware so a destructured object parameter (`input: { countryCode: string; … }`) cannot
 *  be mistaken for the start of the body. */
const declaredReturns = (src: string): Record<string, string> => {
  const out: Record<string, string> = {};
  const re = /export async function ([A-Za-z_$][\w$]*)\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const open = m.index + m[0].length - 1;
    const close = closerOf(src, open);
    if (close === -1) continue;
    const brace = src.indexOf("{", close);
    out[m[1]] = src.slice(close + 1, brace).replace(/^\s*:\s*/, "").trim();
  }
  return out;
};

/** The body of one exported async function, bounded by the next export. */
const actionBody = (src: string, name: string): string => {
  const at = src.indexOf(`export async function ${name}(`);
  expect(at, `${name} exists`).toBeGreaterThan(-1);
  const next = src.indexOf("\nexport ", at + 10);
  return src.slice(at, next === -1 ? src.length : next);
};

/** Every kind, built as a real value, so a mapping test can iterate the whole union. */
const SAMPLES: Readonly<Record<string, PartnerWriteResult>> = {
  saved: { kind: "saved" },
  noted: { kind: "noted", message: PARTNER_NOTED_MESSAGES[0] },
  not_permitted: { kind: "not_permitted" },
  invalid: { kind: "invalid", message: PARTNER_INVALID_MESSAGES[0] },
  not_found: { kind: "not_found" },
  not_saved: { kind: "not_saved" },
};
const ALL_SUBJECTS: readonly PartnerWriteSubject[] =
  PARTNER_WRITE_PATHS.map((p) => PARTNER_WRITE_SUBJECTS[p]);

/* ─────────── §1 INVENTORY ─────────── */

/** Every write ACTION reachable from the partner detail screen, and the handler that presses it.
 *  This map IS the inventory: the tests below prove that the screen calls exactly these and that
 *  each one has an authored subject, so a ninth handler cannot ship with a raw catch. */
const REACHABLE: Readonly<Record<string, { path: keyof typeof PARTNER_WRITE_SUBJECTS; where: readonly string[] }>> = {
  "updatePartner(p.id, patch)": { path: "saveProfile", where: CLIENT },
  "updatePartner(props.partnerId, {": { path: "savePaymentPolicy", where: PAY },
  "savePartnerGeography(props.partnerId,": { path: "saveGeography", where: GEO },
  "requestCity({ countryCode: country0,": { path: "requestCity", where: GEO },
  "addContact({ partnerId: p.id,": { path: "addContact", where: CLIENT },
  "setContactActive(c.id, p.id, false)": { path: "deactivateContact", where: CLIENT },
  "setPartnerDefaultBrand(p.id, next || null)": { path: "setDefaultBrand", where: CLIENT },
  "savePartnerPaxTiers(props.partnerId, next)": { path: "savePaxTiers", where: CLIENT },
};

describe("§1 — the inventory of partner-detail writes is complete, and nothing is unaccounted for", () => {
  it("non-vacuity: all eight call sites are really in the shipped screen", () => {
    for (const [needle, { where }] of Object.entries(REACHABLE))
      expect(code(...where), needle).toContain(needle);
    expect(Object.keys(REACHABLE)).toHaveLength(8);
  });

  it("every handler in the inventory has an authored subject, and there are no spare subjects", () => {
    const used = Object.values(REACHABLE).map((r) => r.path).sort();
    expect(used).toEqual([...PARTNER_WRITE_PATHS].sort());
    for (const p of PARTNER_WRITE_PATHS) {
      const s = PARTNER_WRITE_SUBJECTS[p];
      expect(s.what.length, `${p}.what`).toBeGreaterThan(8);
      expect(s.who.length, `${p}.who`).toBeGreaterThan(8);
      expect(s.saved.length, `${p}.saved`).toBeGreaterThan(12);
      expect(s.saved, `${p} must say what the operator GAINED`).not.toMatch(/^(ok|done|saved)$/i);
    }
  });

  it("the two duplicate-capable writes are the two that can really put a second row on the record", () => {
    // Pressing "Add contact" twice creates two contacts; pressing "Save profile" twice does not.
    // The amber sentence says so only where it is true, which is the whole point of the flag.
    const dup = PARTNER_WRITE_PATHS.filter((p) => PARTNER_WRITE_SUBJECTS[p].duplicates === true);
    expect(dup).toEqual(["addContact"]);
  });

  it("NO raw catch path remains anywhere on the screen", () => {
    for (const f of SCREEN) {
      const s = code(...f);
      for (const banned of ["e.message", "err.message", "error.message", "String(e)", "String(err)"])
        expect(`${f.join("/")} contains ${banned}: ${s.includes(banned)}`).toBe(`${f.join("/")} contains ${banned}: false`);
      // …and no `catch` binds an error it then renders. Every catch on this screen is either
      // bare (`catch {`) or classifies through the shared vocabulary.
      for (const m of s.match(/catch\s*\(([^)]*)\)/g) ?? [])
        expect(`${f.join("/")} binds ${m}`).toBe(`${f.join("/")} binds catch (e)`);
    }
  });

  it("…and now there is not even ONE bound catch — A-008 PARTNER-01 removed the last one", () => {
    // HISTORICAL PIN, INVERTED. PARTNER-WRITE-01 left exactly one bound catch on this screen: the
    // pax-tier card held its error and asked `classifySaveError` whether the server had MARKED a
    // refusal. That question has no answer in a production build — Next replaces a thrown
    // server-action sentence with generic page text plus a digest, marker and all — so the card
    // classified every refusal as "unconfirmed" and painted it amber, including a role gate that
    // ran before any database call. The action RETURNS its decision now, and the card reads the
    // union instead of the throw.
    const c = code(...CLIENT);
    expect(count(c, "catch (e)"), "no handler on this screen binds an error any more").toBe(0);
    for (const gone of ["classifySaveError", "refusalMessage", "REFUSAL_MARKER"])
      expect(`${gone} still on the screen: ${c.includes(gone)}`).toBe(`${gone} still on the screen: false`);
    // What replaced it: a bare catch that says the one honest thing about a rejection.
    expect(c).toContain("} catch {");
    expect(c).toContain("setMsg(partnerUnconfirmedMessage(SUBJECT_PAX_TIERS));");
    // …and the RESOLVED path goes through the same total guard as every other write here.
    expect(c).toContain("partnerWriteScreenMessage(await savePartnerPaxTiers(props.partnerId, next), SUBJECT_PAX_TIERS)");
  });

  it("the silent path is gone: deactivating a contact now reports its outcome", () => {
    const c = code(...CLIENT);
    // Before this slice: `setContactActive(...).then(() => router.refresh())` — no catch at all,
    // so a refusal or a lost answer became an unhandled rejection and the operator saw nothing.
    expect(c, "the fire-and-forget call is gone")
      .not.toContain("setContactActive(c.id, p.id, false).then(() => router.refresh())");
    expect(c).toContain("void run(PARTNER_WRITE_SUBJECTS.deactivateContact, () => setContactActive(c.id, p.id, false))");
  });

  it("every message the screen renders comes from the shared three-tone box", () => {
    for (const f of SCREEN) {
      const s = code(...f);
      expect(s, `${f.join("/")} must render the shared box`).toContain("<ScreenMessageBox message={msg}");
      // The colour must never be chosen by reading the sentence again.
      for (const sniff of ['msg.includes("✓")', 'msg.startsWith("Failed")', 'msg.includes("pending")'])
        expect(`${f.join("/")}: ${s.includes(sniff)}`).toBe(`${f.join("/")}: false`);
    }
    expect(count(code(...CLIENT), "<ScreenMessageBox message={msg}"), "the page box and the pax-tier box").toBe(2);
  });
});

/* ─────────── §2 RAW-TEXT BAN ─────────── */

/** Fragments an operator can do nothing with. The eleven named in the brief, plus the two shapes
 *  a broken mapper produces instead of a sentence. */
const BANNED = [
  "digest", "Application error", "PGRST", "42501", "permission denied", "row-level security",
  "violates", "constraint", "foreign key", "TypeError", "Failed to fetch",
  "[object Object]", "undefined",
] as const;

const assertClean = (text: string, why: string): void => {
  const low = text.toLowerCase();
  for (const b of BANNED) expect(`${why} contains ${b}: ${low.includes(b.toLowerCase())}`).toBe(`${why} contains ${b}: false`);
};

describe("§2 — nothing an operator cannot act on can reach the screen", () => {
  it("EXECUTED: every kind × every subject renders a clean sentence", () => {
    let checked = 0;
    for (const subject of ALL_SUBJECTS) {
      for (const kind of PARTNER_WRITE_KINDS) {
        assertClean(partnerWriteMessage(SAMPLES[kind], subject).text, `${subject.what} / ${kind}`);
        checked++;
      }
      assertClean(partnerUnconfirmedMessage(subject).text, `${subject.what} / unconfirmed`);
      assertClean(partnerSavedMessage(subject).text, `${subject.what} / saved`);
    }
    expect(checked, "8 subjects × 6 kinds").toBe(48);
  });

  it("EXECUTED: every authored sentence in the module is itself clean", () => {
    for (const m of [...PARTNER_INVALID_MESSAGES, ...PARTNER_NOTED_MESSAGES, PARTNER_NOT_FOUND_TEXT])
      assertClean(m, m.slice(0, 30));
    for (const p of PARTNER_WRITE_PATHS) assertClean(PARTNER_WRITE_SUBJECTS[p].saved, p);
  });

  it("EXECUTED: a driver's sentence smuggled into a result is REPLACED, not printed", () => {
    // The last line of defence. Even if a future action relayed `error.message`, the translator
    // refuses it — this is what makes the ban a property of the code rather than of a habit.
    const POISON = [
      'new row violates row-level security policy for table "partner"',
      "permission denied for table partner_contact",
      'duplicate key value violates unique constraint "partner_code_key"',
      "Could not find the function public.request_city in the schema cache",
      "PGRST116: JSON object requested, multiple (or no) rows returned",
    ];
    const subject = PARTNER_WRITE_SUBJECTS.saveProfile;
    for (const p of POISON) {
      expect(isDatabaseInternalMessage(p), `recognised: ${p.slice(0, 24)}`).toBe(true);
      const asInvalid = partnerWriteMessage({ kind: "invalid", message: p }, subject);
      const asNoted = partnerWriteMessage({ kind: "noted", message: p }, subject);
      const asNote = partnerWriteMessage({ kind: "saved", note: p }, subject);
      assertClean(asInvalid.text, "invalid");
      assertClean(asNoted.text, "noted");
      assertClean(asNote.text, "saved note");
      expect(asInvalid.text).toBe(`${DB_REFUSAL_TEXT} Nothing was changed.`);
      expect(asNoted.text).toBe(DB_REFUSAL_TEXT);
      expect(asNote.text, "a poisoned note falls back to the subject's own sentence").toBe(subject.saved);
    }
    // …and non-vacuity in the other direction: an AUTHORED sentence still comes through verbatim.
    expect(partnerWriteMessage({ kind: "noted", message: PARTNER_NOTED_MESSAGES[0] }, subject).text)
      .toBe(PARTNER_NOTED_MESSAGES[0]);
    expect(partnerWriteMessage({ kind: "saved", note: "Custom setup removed." }, subject).text)
      .toBe("Custom setup removed.");
  });

  it("no partner-detail action relays a driver's sentence into a result", () => {
    for (const [file, names] of [
      [code(...ACTIONS), ["updatePartner", "savePartnerGeography", "requestCity", "addContact", "setContactActive"]],
      [code(...BRANDS), ["setPartnerDefaultBrand"]],
    ] as const) {
      for (const n of names) {
        const body = actionBody(file as string, n);
        expect(body, `${n} still throws its outcome`).not.toContain("throw new Error");
        for (const leak of ["message: error.message", "message: e.message", "message: `${error"])
          expect(`${n} leaks via ${leak}: ${body.includes(leak)}`).toBe(`${n} leaks via ${leak}: false`);
        expect(body, `${n} must be able to say the database refused`).toContain('return { kind: "not_saved" };');
      }
    }
  });

  it("EXECUTED: the payment validator's own sentences are authored, and are relayed on purpose", () => {
    // `validatePaymentPolicy` throws OUR sentences (a mirror of the 0070 CHECKs) and is the one
    // place `updatePartner` relays a caught message. That relay is safe only because those
    // sentences are authored — so they are executed here rather than trusted.
    const CONTRADICTIONS = [
      { termCode: "credit", method: "Bank transfer", prepaymentDays: null, creditDays: null },
      { termCode: "upon_arrival", method: "Cash", prepaymentDays: 10, creditDays: null },
      { termCode: null, method: null, prepaymentDays: null, creditDays: 30 },
      { termCode: "not_a_term", method: null, prepaymentDays: null, creditDays: null },
    ];
    let thrown = 0;
    for (const c of CONTRADICTIONS) {
      try { validatePaymentPolicy(c as never); } catch (e) {
        thrown++;
        const m = e instanceof Error ? e.message : String(e);
        assertClean(m, JSON.stringify(c));
        expect(isDatabaseInternalMessage(m), `authored, not a driver's: ${m}`).toBe(false);
        expect(m.length, "and it says something").toBeGreaterThan(12);
      }
    }
    expect(thrown, "non-vacuity: every contradiction really was refused").toBe(CONTRADICTIONS.length);
    // The relay itself is guarded, so a future driver error caught here cannot slip through.
    expect(code(...ACTIONS)).toContain("m && !isDatabaseInternalMessage(m) ? m : PARTNER_PAYMENT_ONE_UNIT");
  });
});

/* ─────────── §3 RESULT MAPPING ─────────── */

describe("§3 — the tone follows the KIND, and never the words", () => {
  it("EXECUTED: saved is the ONLY green, refusals are red, a decided no-op is amber", () => {
    expect(partnerWriteTone({ kind: "saved" })).toBe("ok");
    expect(partnerWriteTone({ kind: "saved", note: "anything" })).toBe("ok");
    expect(partnerWriteTone({ kind: "noted", message: "x" })).toBe("warn");
    for (const kind of ["not_permitted", "invalid", "not_found", "not_saved"] as const)
      expect(partnerWriteTone(SAMPLES[kind]), kind).toBe("err");
    // Total: every kind in the union has a tone, and green is reachable from exactly one.
    const greens = PARTNER_WRITE_KINDS.filter((k) => partnerWriteTone(SAMPLES[k]) === "ok");
    expect(greens).toEqual(["saved"]);
  });

  it("EXECUTED: a lost answer is AMBER and never claims either outcome", () => {
    for (const subject of ALL_SUBJECTS) {
      const m = partnerUnconfirmedMessage(subject);
      expect(m.tone, subject.what).toBe("warn");
      expect(m.text).toContain("could not confirm");
      expect(m.text, "it must send the operator to LOOK").toMatch(/Reload this page and check/);
      expect(m.text, "it must never claim the write happened").not.toMatch(/\bSaved\b/);
      expect(m.text, "…nor that it did not").not.toMatch(/Nothing was changed/);
    }
    // …and where a second press could create a second row, it says so.
    expect(partnerUnconfirmedMessage(PARTNER_WRITE_SUBJECTS.addContact).text)
      .toContain("pressing it twice can create a second entry");
    expect(partnerUnconfirmedMessage(PARTNER_WRITE_SUBJECTS.saveProfile).text)
      .not.toContain("second entry");
  });

  it("EXECUTED: junk, silence and a wrong shape all read as 'we do not know'", () => {
    const subject = PARTNER_WRITE_SUBJECTS.saveProfile;
    const JUNK: unknown[] = [
      undefined, null, "", "saved", 0, 1, true, false, [], [{ kind: "saved" }], {},
      { kind: "ok" }, { kind: "SAVED" }, { kind: "invalid" }, { kind: "invalid", message: "" },
      { kind: "invalid", message: "   " }, { kind: "noted" }, { kind: "noted", message: 7 },
      { kind: "saved", note: "" }, { ok: true }, new Error("boom"), () => "saved",
    ];
    for (const j of JUNK) {
      expect(isPartnerWriteResult(j), JSON.stringify(j) ?? String(j)).toBe(false);
      const m = partnerWriteScreenMessage(j, subject);
      expect(m.tone, `${String(j)} must not be read as a decision`).toBe("warn");
      expect(m).toEqual(partnerUnconfirmedMessage(subject));
    }
    // Non-vacuity: the six real shapes ARE recognised, and a note is optional.
    for (const kind of PARTNER_WRITE_KINDS) expect(isPartnerWriteResult(SAMPLES[kind]), kind).toBe(true);
    expect(isPartnerWriteResult({ kind: "saved", note: "Custom setup removed." })).toBe(true);
  });

  it("EXECUTED: each refusal says WHAT was not done, and the permission one names WHO may", () => {
    for (const subject of ALL_SUBJECTS) {
      const denied = partnerWriteMessage({ kind: "not_permitted" }, subject);
      expect(denied.tone).toBe("err");
      expect(denied.text).toBe(`Only ${subject.who} may change ${subject.what}. Nothing was changed.`);
      expect(partnerWriteMessage({ kind: "invalid", message: "Country is required." }, subject).text)
        .toBe("Country is required. Nothing was changed.");
      expect(partnerWriteMessage({ kind: "not_found" }, subject).text).toBe(PARTNER_NOT_FOUND_TEXT);
      expect(partnerWriteMessage({ kind: "not_saved" }, subject).text).toBe(DB_REFUSAL_TEXT);
    }
    // The not-found sentence must not leak whose rows exist — it covers both cases at once.
    expect(PARTNER_NOT_FOUND_TEXT).toMatch(/or it is not yours to change/);
    expect(PARTNER_NOT_FOUND_TEXT).toMatch(/Nothing was changed/);
  });

  it("EXECUTED: the pax-tier card's two different successes both come through green", () => {
    const s = PARTNER_WRITE_SUBJECTS.savePaxTiers;
    const a = partnerSavedMessage(s, "Partner default setup saved ✓");
    const b = partnerSavedMessage(s, "Custom setup removed — partner inherits global defaults ✓");
    expect(a).toEqual({ text: "Partner default setup saved ✓", tone: "ok" });
    expect(b.tone).toBe("ok");
    expect(a.text).not.toBe(b.text);
    expect(partnerSavedMessage(s).text, "and with no note it falls back to the subject").toBe(s.saved);
  });
});

/* ─────────── §4 INPUT PRESERVATION ─────────── */

/** The shipped rule, in one expression: `if (shown.tone === "ok") { after?.(); router.refresh(); }`
 *  §4 proves it twice — the EXPRESSION is executed over every outcome, and the SOURCE is pinned so
 *  the expression under test is the one that ships. */
const GATE = 'if (shown.tone === "ok") { after?.(); router.refresh(); }';

/** A faithful stand-in for the shipped handler: same translator, same guard, same ordering —
 *  including the MINOR-1 rollback, which runs on every outcome that is NOT a confirmed save. */
async function runLike(
  answer: () => Promise<unknown>, subject: PartnerWriteSubject,
): Promise<{ tone: string; cleared: boolean; refreshed: boolean; rolledBack: boolean; text: string }> {
  let cleared = false;
  let refreshed = false;
  let rolledBack = false;
  let shown;
  try {
    shown = partnerWriteScreenMessage(await answer(), subject);
    if (shown.tone === "ok") { cleared = true; refreshed = true; }
    else rolledBack = true;
  } catch {
    shown = partnerUnconfirmedMessage(subject);
    rolledBack = true;
  }
  return { tone: shown.tone, cleared, refreshed, rolledBack, text: shown.text };
}

/** The default-brand picker, modelled end to end: the optimistic write, the call, and the undo.
 *  What the operator SEES is `shown`. */
async function brandPickLike(
  answer: () => Promise<unknown>, previous: string, next: string,
): Promise<{ shown: string; tone: string }> {
  let shown = previous;
  shown = next;                                   // optimistic: the select repaints immediately
  const r = await runLike(answer, PARTNER_WRITE_SUBJECTS.setDefaultBrand);
  if (r.rolledBack) shown = previous;
  return { shown, tone: r.tone };
}

describe("§4 — only a CONFIRMED save may clear a form, close a box, or refresh the page", () => {
  it("the shipped guard is that exact expression, in both screens that own one", () => {
    for (const f of [CLIENT, GEO] as const) expect(code(...f), f.join("/")).toContain(GATE);
    // The payment card has no form to clear, so it gates only the refresh.
    expect(code(...PAY)).toContain('if (shown.tone === "ok") router.refresh();');
    // Nothing may run BEFORE the answer is read — the old contact handler cleared first.
    const c = code(...CLIENT);
    expect(c.indexOf("const shown = partnerWriteScreenMessage(await call(), subject);"))
      .toBeLessThan(c.indexOf(GATE));
  });

  it("the catch clears NOTHING — a lost answer is the case the old code got most wrong", () => {
    // RESTATED by the MINOR-1 addendum: the catch now also ROLLS BACK. That is the opposite of
    // clearing — it puts a displayed stored fact back to what the server last said — and it is
    // the only thing the catch is allowed to do besides showing the amber sentence.
    const CATCH = "} catch {\n      setMsg(partnerUnconfirmedMessage(subject));\n      rollback?.();\n    } finally { setBusy(false); }";
    for (const f of [CLIENT, GEO] as const) {
      const s = code(...f);
      expect(s, `${f.join("/")} catch body`).toContain(CATCH);
      expect(count(s, "rollback?.()"), `${f.join("/")} rolls back on exactly two paths`).toBe(2);
      // `after` may be reached from exactly ONE place: inside the confirmed-save gate.
      expect(count(s, "after?.()"), `${f.join("/")} calls after() once`).toBe(1);
      expect(s.indexOf("after?.()"), "…and that place is the gate").toBe(s.indexOf(GATE) + GATE.indexOf("after?.()"));
    }
    expect(code(...PAY), "the payment card has no form-clearing path at all").not.toContain("after");
  });

  it("EXECUTED: a refusal clears nothing and refreshes nothing", () => {
    const subject = PARTNER_WRITE_SUBJECTS.addContact;
    return Promise.all((["not_permitted", "invalid", "not_found", "not_saved"] as const).map(async (kind) => {
      const r = await runLike(async () => SAMPLES[kind], subject);
      expect(r.tone, kind).toBe("err");
      expect(r.cleared, `${kind} must not clear the typed contact`).toBe(false);
      expect(r.refreshed, `${kind} must not pretend a write happened`).toBe(false);
    }));
  });

  it("EXECUTED: a lost answer clears nothing either, and does not discard the operator's context", async () => {
    const subject = PARTNER_WRITE_SUBJECTS.addContact;
    const r = await runLike(async () => { throw new Error("Application error: a server-side exception has occurred (digest: 1873321)"); }, subject);
    expect(r.tone).toBe("warn");
    expect(r.cleared).toBe(false);
    expect(r.refreshed).toBe(false);
    assertClean(r.text, "lost answer");
  });

  it("EXECUTED: a junk answer clears nothing", async () => {
    const subject = PARTNER_WRITE_SUBJECTS.requestCity;
    for (const junk of [undefined, null, "saved", { kind: "ok" }, { ok: true }]) {
      const r = await runLike(async () => junk, subject);
      expect(r.tone, String(junk)).toBe("warn");
      expect(r.cleared).toBe(false);
    }
  });

  it("EXECUTED: a confirmed save DOES clear and refresh — otherwise the rule would be vacuous", async () => {
    const r = await runLike(async () => ({ kind: "saved" }), PARTNER_WRITE_SUBJECTS.addContact);
    expect(r.tone).toBe("ok");
    expect(r.cleared).toBe(true);
    expect(r.refreshed).toBe(true);
  });

  it("EXECUTED: 'that city already exists' is amber and does NOT close the request box", async () => {
    // `noted` is the whole reason the union has a sixth kind: the server decided, nothing was
    // written, and the operator's next move is to pick the city from the list — not to retype it.
    const r = await runLike(async () => SAMPLES.noted, PARTNER_WRITE_SUBJECTS.requestCity);
    expect(r.tone).toBe("warn");
    expect(r.cleared, "the typed city name survives").toBe(false);
  });

  it("the contact form is cleared ONLY as the `after` of a confirmed save", () => {
    const c = code(...CLIENT);
    const empty = '() => setContact({ name: "", role: "reservations", email: "", phone: "", channel: "", language: "", isDecisionMaker: false, isEmergency: false }),';
    expect(c, "the reset is the third argument of run(), not a statement before the call").toContain(empty);
    expect(count(c, 'setContact({ name: "", role: "reservations"'), "one reset, on one path").toBe(1);
    const handler = c.slice(c.indexOf("const submitContact = () => run("), c.indexOf(GATE) === -1 ? c.length : c.length);
    expect(handler.indexOf("addContact({ partnerId: p.id,"), "the write is named before the reset")
      .toBeLessThan(handler.indexOf(empty));
  });

  it("the city-request box is closed ONLY as the `after` of a confirmed save", () => {
    const g = code(...GEO);
    expect(g).toContain("() => { setReqOpen(false); setReqName(\"\"); });");
    // The only other place that closes it is the operator's own Cancel button.
    expect(count(g, "setReqOpen(false)"), "the save path and the Cancel button").toBe(2);
  });

  it("the profile form and the payment card are never cleared at all", () => {
    // They show the partner's CURRENT values, not a draft — clearing them would destroy data the
    // operator can see. `save` therefore passes no `after`, and the payment card has none.
    const c = code(...CLIENT);
    const profile = c.slice(c.indexOf("const save = () => run("), c.indexOf("const submitContact"));
    expect(profile).toContain("return updatePartner(p.id, patch);");
    expect(profile, "no reset is threaded into the profile save").not.toContain("setForm(");
    const p = code(...PAY);
    for (const reset of ["setTerm(", "setMethod(", "setPrepay(", "setCredit("]) {
      const after = p.slice(p.indexOf("async function save()"));
      expect(`payment save resets ${reset}: ${after.slice(0, after.indexOf("}\n")).includes(reset)}`)
        .toBe(`payment save resets ${reset}: false`);
    }
  });

  it("the pax-tier draft and its confirm chips survive anything but a confirmed save", () => {
    const c = code(...CLIENT);
    const body = c.slice(c.indexOf("async function persist("), c.indexOf("return (", c.indexOf("async function persist(")));
    // HISTORICAL PIN, RESTATED — A-008 PARTNER-01. The needle used to be the bare
    // `await savePartnerPaxTiers(props.partnerId, next);`. The call is now the ARGUMENT to the
    // shared translator, so the statement terminator moved; the RULE it protects did not.
    const ok = body.indexOf("await savePartnerPaxTiers(props.partnerId, next)");
    expect(ok, "non-vacuity: the write was located").toBeGreaterThan(-1);
    for (const clear of ["setConfirmReplace(false)", "setConfirmRemove(false)", "setRows(null)", "props.onSaved()"])
      expect(body.indexOf(clear), `${clear} runs only after the write resolved`).toBeGreaterThan(ok);
    // The new early return is the sharper half of the same rule: anything that is not a CONFIRMED
    // save leaves the draft, the chips and the page exactly as they were.
    const guard = body.indexOf('if (answer.tone !== "ok") { setMsg(answer); return; }');
    expect(guard, "a non-ok answer returns before anything is cleared").toBeGreaterThan(ok);
    for (const clear of ["setConfirmReplace(false)", "setConfirmRemove(false)", "setRows(null)", "props.onSaved()"])
      expect(body.indexOf(clear), `${clear} is behind the non-ok early return`).toBeGreaterThan(guard);
    // …and the catch clears nothing. It is bare now, so the slice is taken from the keyword.
    const tail = body.slice(body.indexOf("} catch {"));
    expect(tail.length, "non-vacuity: the catch was located").toBeGreaterThan(0);
    for (const clear of ["setConfirmReplace", "setConfirmRemove", "setRows", "onSaved"])
      expect(`catch clears ${clear}: ${tail.includes(clear)}`).toBe(`catch clears ${clear}: false`);
  });

  it("the brand picker is CONTROLLED, and a pick that did not land is ROLLED BACK", () => {
    // HISTORICAL PIN, INVERTED — MINOR-1. The first version of this slice kept a refused pick on
    // screen and called it "preserved input". The owner refused that reading, and rightly: this
    // select is not a draft, it reports which brand the partner's documents actually carry. A box
    // still showing a refused brand is a false statement about stored data, and because a select
    // fires no `change` when the same option is re-picked, it is not even retryable.
    const c = code(...CLIENT);
    expect(c, "uncontrolled defaultValue is what made a refused pick look chosen")
      .not.toContain('defaultValue={(p.default_brand_id as string) ?? ""}');
    expect(c).toContain('const [brandId, setBrandId] = useState<string>((p.default_brand_id as string) ?? "");');
    expect(c).toContain("<select value={brandId} disabled={busy}");
    const handler = c.slice(c.indexOf("onChange={(e) => {"), c.indexOf("className={inp + \" w-60\"}"));
    expect(handler, "the rollback target is the SERVER-backed value, read before the optimistic write")
      .toContain('const previous = (p.default_brand_id as string) ?? "";');
    expect(handler.indexOf("const previous"), "…read BEFORE the pick is applied")
      .toBeLessThan(handler.indexOf("setBrandId(next);"));
    expect(handler).toContain("setBrandId(next);");
    expect(handler, "…and handed to run() as the rollback")
      .toContain("void run(PARTNER_WRITE_SUBJECTS.setDefaultBrand, () => setPartnerDefaultBrand(p.id, next || null), undefined, () => setBrandId(previous));");
    expect(handler, "the brand pick has no `after` — a confirmed save simply keeps what is shown")
      .toContain(", undefined, ");
  });

  it("it is the ONLY control that rolls back — every other field still keeps what was typed", () => {
    const c = code(...CLIENT);
    // Exactly one optimistic write and exactly one undo of it, both inside the same handler.
    expect(count(c, "setBrandId("), "the optimistic write and its single undo").toBe(2);
    expect(count(c, "setBrandId(next);")).toBe(1);
    expect(count(c, "() => setBrandId(previous))"), "one rollback on the whole screen").toBe(1);
    // No OTHER handler passes a fourth argument, so nothing else can be reverted behind the
    // operator's back — the profile, contact, pax-tier, geography and payment fields all keep
    // whatever was typed, exactly as §4 proves.
    expect(count(c, ", undefined, "), "only the brand pick passes a rollback").toBe(1);
    expect(code(...GEO), "the geography card passes no rollback at all").not.toContain(", undefined,");
    expect(code(...PAY), "the payment card does not even use the wrapper").not.toContain("run(");
  });
});

/* ─────────── §5 THE DEFAULT-BRAND PATH ─────────── */

describe("§5 — setPartnerDefaultBrand, the debt PR #159's review named", () => {
  it("the raw catch is gone from the select handler", () => {
    const c = code(...CLIENT);
    expect(c).not.toContain('.catch((err) => setMsg(err instanceof Error ? err.message : "Error"))');
    expect(c).not.toContain('setMsg("Brand updated ✓")');
    expect(c).toContain("void run(PARTNER_WRITE_SUBJECTS.setDefaultBrand, () => setPartnerDefaultBrand(p.id, next || null), undefined, () => setBrandId(previous));");
  });

  it("the action ANSWERS, and its role gate still runs before the write", () => {
    const body = actionBody(code(...BRANDS), "setPartnerDefaultBrand");
    expect(declaredReturns(code(...BRANDS)).setPartnerDefaultBrand).toBe("Promise<PartnerWriteResult>");
    expect(body).not.toContain("throw");
    expect(body).not.toContain("error.message");
    // PCL-01 RESTATED — the gate is byte-identical in position; only its answer changed.
    expect(body.indexOf("canUsePartnerCatalogue(role)"))
      .toBeLessThan(body.indexOf('from("partner").update('));
    expect(body).toContain('if (!canUsePartnerCatalogue(role)) return { kind: "not_permitted" };');
    expect(body).toContain('if (error) return { kind: "not_saved" };');
    expect(body).toContain('if (!data?.length) return { kind: "not_found" };');
    expect(count(body, 'return { kind: "saved" };'), "it confirms once").toBe(1);
    expect(count(body, ".update("), "still ONE write, no second path").toBe(1);
    expect(body).toContain("revalidatePath(`/partners/${partnerId}`);");
  });

  it("EXECUTED: not permitted and a failed write both give authored red sentences", () => {
    const s = PARTNER_WRITE_SUBJECTS.setDefaultBrand;
    const denied = partnerWriteMessage({ kind: "not_permitted" }, s);
    expect(denied.tone).toBe("err");
    expect(denied.text).toContain("an Admin or the office-tree Master");
    expect(denied.text).toContain("default document brand");
    expect(denied.text).toContain("Nothing was changed.");
    const failed = partnerWriteMessage({ kind: "not_saved" }, s);
    expect(failed.tone).toBe("err");
    expect(failed.text).toBe(DB_REFUSAL_TEXT);
    assertClean(denied.text, "brand not_permitted");
    assertClean(failed.text, "brand not_saved");
    // …and a confirmed change says what the operator gained.
    expect(partnerWriteMessage({ kind: "saved" }, s)).toEqual({ text: s.saved, tone: "ok" });
    expect(s.saved).toContain("unless a reservation overrides it");
  });

  it("a lost answer on the brand pick is amber, and never claims the brand changed", () => {
    const m = partnerUnconfirmedMessage(PARTNER_WRITE_SUBJECTS.setDefaultBrand);
    expect(m.tone).toBe("warn");
    expect(m.text).toContain("could not confirm");
    expect(m.text).not.toContain("Default brand changed");
    assertClean(m.text, "brand unconfirmed");
  });
});

/* ─────────── §6 SERVER ACTION CONTRACTS ─────────── */

describe("§6 — the contracts that changed, and the one that deliberately did not", () => {
  it("every partner-detail action answers with a PartnerWriteResult", () => {
    const r = declaredReturns(code(...ACTIONS));
    for (const n of ["updatePartner", "savePartnerGeography", "requestCity", "addContact", "setContactActive"])
      expect(r[n], n).toBe("Promise<PartnerWriteResult>");
    expect(declaredReturns(code(...BRANDS)).setPartnerDefaultBrand).toBe("Promise<PartnerWriteResult>");
  });

  it("the three actions that belong to the /partners LIST screen are untouched", () => {
    // Out of scope by the brief. Changing them would alter a screen no test here covers.
    const r = declaredReturns(code(...ACTIONS));
    expect(r.createPartner, "already answers, with its own older SaveResult").toBe("Promise<SaveResult<string>>");
    expect(r.approveCityRequest).toBe("Promise<string>");
    expect(r.rejectCityRequest).toBe("Promise<void>");
    const panel = code("app", "partners", "CityRequestsPanel.tsx");
    expect(panel, "the review panel is not part of this slice").not.toContain("PartnerWriteResult");
  });

  it("the SHARED action answers too now — and BOTH of its screens were converted together", () => {
    // HISTORICAL PIN, INVERTED — A-008 PARTNER-01. This test used to assert the opposite, and
    // the reason it gave was sound at the time: `savePartnerPaxTiers` is pressed from BOTH the
    // partner screen and the quotation builder, PARTNER-WRITE-01 owned only the first, and making
    // the action return while the builder still awaited a throw would have turned a refusal into
    // a silent success there.
    //
    // What that compromise could not fix is the production transport. The marker it relied on is
    // destroyed by Next's server-action masking, so the builder classified every refusal as
    // "unconfirmed" and painted it amber — over a role gate that ran before any database call.
    // This slice owns both screens, so the action returns and both callers read the union. There
    // are exactly TWO callers; the test below proves nothing else calls it.
    expect(declaredReturns(code(...ACTIONS)).savePartnerPaxTiers).toBe("Promise<PartnerWriteResult>");
    const q = code("app", "quote", "QuoteClient.tsx");
    expect(q, "the builder no longer DISCARDS the answer — the call is no longer a bare statement")
      .not.toMatch(/^\s*await savePartnerPaxTiers\(/m);
    expect(q).toContain("const res = await savePartnerPaxTiers(partnerId, structuredClone(tiers));");
    expect(q, "…and it guards the shape TOTALLY before reading it")
      .toContain("if (!isPartnerWriteResult(res)) {");
    expect(q, "a saved answer is the only one that reports success")
      .toContain("} else if (res.kind === \"saved\") {");
    // Scoped to THIS handler: the quotation and template handlers beside it still classify their
    // own throws, and must — those are browser-side re-throws that cross no boundary.
    const handler = q.slice(
      q.indexOf("async function saveTiersAsPartnerDefault()"),
      q.indexOf("const onPartnerPicked ="),
    );
    expect(handler.length, "non-vacuity: the handler was located").toBeGreaterThan(200);
    expect(handler, "no rejection is classified for a marker any more").not.toContain("classifySaveError");
    expect(handler, "…and no thrown sentence is read").not.toContain("refusalMessage");
    // The builder DOES speak the partner vocabulary now — for this one handler, and only for it.
    expect(handler).toContain("partnerWriteMessage(res, PARTNER_WRITE_SUBJECTS.savePaxTiers)");
    expect(q, "it still does not borrow the partner SCREEN's translator")
      .not.toContain("partnerWriteScreenMessage");
    expect(q, "…nor its screen-specific amber, which names the wrong page from here")
      .not.toContain("partnerUnconfirmedMessage");
    // And no boundary adapter is left on the partner screen at all.
    const c = code(...CLIENT);
    expect(count(c, "classifySaveError("), "no marker is classified anywhere on this screen").toBe(0);
  });

  it("every caller of every changed action is on the partner detail screen", () => {
    // The claim that makes the contract changes safe. Anything outside these three files that
    // called one of them would now be reading a result object as if it were `void`.
    const CHANGED = ["updatePartner(", "savePartnerGeography(", "requestCity(", "addContact(",
      "setContactActive(", "setPartnerDefaultBrand("] as const;
    const OWN = SCREEN.map((f) => f.join("/"));
    for (const f of [
      ["app", "partners", "PartnersClient.tsx"], ["app", "partners", "CityRequestsPanel.tsx"],
      ["app", "quote", "QuoteClient.tsx"], ["app", "quote", "actions.ts"],
      ["app", "settings", "SettingsClient.tsx"], ["app", "settings", "BrandsManager.tsx"],
      ["app", "reservations", "[id]", "ReservationDetailClient.tsx"],
    ]) {
      const s = code(...f);
      for (const call of CHANGED)
        expect(`${f.join("/")} calls ${call}: ${s.includes(call)}`).toBe(`${f.join("/")} calls ${call}: false`);
    }
    expect(OWN, "non-vacuity: the three screen files are the ones that do call them").toHaveLength(3);
    expect(code(...CLIENT)).toContain("updatePartner(p.id, patch)");
  });

  it("the one NAME collision elsewhere in the app is a different function entirely", () => {
    // RestaurantsClient calls something spelled `setContactActive` too. It is the restaurants'
    // own action on their own table — a text search for the name would have said this slice
    // broke a caller, and it does not. Proved by where each one is imported FROM.
    const r = code("app", "restaurants", "RestaurantsClient.tsx");
    expect(r, "the restaurants screen imports its own").toContain('} from "./actions";');
    expect(r, "and never reaches into the partner actions").not.toContain("partners/actions");
    const ra = code("app", "restaurants", "actions.ts");
    expect(ra, "which really does declare its own").toContain("export async function setContactActive(");
    expect(ra, "on its own table").toContain('from("restaurant_contact")');
    expect(declaredReturns(ra).setContactActive, "and this slice did not touch it").toBe("Promise<void>");
    // …and the partner one is the one that changed.
    expect(declaredReturns(code(...ACTIONS)).setContactActive).toBe("Promise<PartnerWriteResult>");
  });

  it("the role gates themselves are unchanged — this slice moved answers, not permissions", () => {
    const a = code(...ACTIONS);
    // Every gate is still the shared predicate, in the same position, on the same set of actions.
    expect(count(a, "canUsePartnerCatalogue(role)"), "nine gated actions, as before").toBe(9);
    expect(a, "the payment gate is still the tighter one").toContain("if (!canSeePartnerPaymentTerms(role)) return { kind: \"not_permitted\" };");
    expect(a).toContain('if ("credit_limit" in clean && !canSeePartnerPaymentTerms(role)) delete clean.credit_limit;');
    const access = code("lib", "partner", "catalogueAccess.ts");
    expect(access, "the catalogue role set itself is untouched").toMatch(/admin|master/);
    for (const widened of ["supervisor", "finance", "regular"])
      expect(`catalogueAccess mentions ${widened}: ${access.toLowerCase().includes(widened)}`)
        .toBe(`catalogueAccess mentions ${widened}: false`);
  });
});

/* ─────────── §7 SCOPE ─────────── */

describe("§7 — nothing outside the partner detail screen moved", () => {
  it("the settings screen still speaks its own vocabulary, unchanged", () => {
    for (const f of ["SettingsClient.tsx", "FxDefaultsManager.tsx", "QuoteDocDefaultsManager.tsx",
      "CommercialDefaultsManager.tsx", "NumberingManager.tsx", "BlackoutManager.tsx", "BrandsManager.tsx"]) {
      const s = code("app", "settings", f);
      expect(s, `${f} still uses the settings translator`).toContain("settingsWriteScreenMessage(");
      expect(`${f} borrowed the partner union: ${s.includes("PartnerWriteResult")}`).toBe(`${f} borrowed the partner union: false`);
      expect(`${f} borrowed the partner translator: ${s.includes("partnerWriteScreenMessage")}`)
        .toBe(`${f} borrowed the partner translator: false`);
    }
    // The four BRAND settings writes still answer with the settings union.
    const r = declaredReturns(code(...BRANDS));
    for (const n of ["createBrand", "updateBrand", "setDefaultBrand", "deleteBrand"])
      expect(r[n], n).toBe("Promise<SettingsWriteResult>");
  });

  it("the reservation screen's write transport is untouched", () => {
    const d = code("app", "reservations", "[id]", "ReservationDetailClient.tsx");
    expect(d).toContain("async function wrap(fn: () => Promise<unknown>): Promise<boolean> {");
    expect(d).toContain("wrap(() => setReservationBrand(r.id, e.target.value || null))");
    expect(`reservation screen borrowed the partner union: ${d.includes("PartnerWriteResult")}`)
      .toBe("reservation screen borrowed the partner union: false");
    expect(declaredReturns(code(...BRANDS)).setReservationBrand).toBe("Promise<void>");
    expect(actionBody(code(...BRANDS), "setReservationBrand")).toContain("throw new Error");
  });

  it("no migration, no schema, no RLS, no permission change", () => {
    // 0082 is still the latest, and no partner file carries DDL.
    const m82 = readFileSync(join(SRC, "..", "supabase", "migrations", "0082_old_write_rpcs_anon_revoke.sql"), "utf8");
    expect(m82.length, "0082 is present and non-trivial").toBeGreaterThan(100);
    for (const f of [ACTIONS, BRANDS, ["lib", "partner", "writeOutcome.ts"]] as const)
      expect(code(...f), `${f.join("/")} must not carry DDL`)
        .not.toMatch(/alter table|create table|create policy|drop column|grant |revoke /i);
    // The RPCs the partner actions call are the same three, called the same way.
    const a = code(...ACTIONS);
    for (const rpc of ['supabase.rpc("set_partner_languages"', 'supabase.rpc("request_city"',
      'supabase.rpc("approve_city_request"', 'supabase.rpc("reject_city_request"'])
      expect(a, rpc).toContain(rpc);
    expect(a, "no service-role client appears anywhere").not.toMatch(/service_role|serviceRole|createAdminClient/);
  });

  it("the pure module is PURE — no React, no DB, no server runtime, no clock", () => {
    const w = raw("lib", "partner", "writeOutcome.ts");
    for (const banned of ["use server", "use client", "supabase", "createClient", "useState",
      "revalidatePath", "fetch(", "new Date(", "Math.random", "localStorage"])
      expect(`writeOutcome contains ${banned}: ${w.includes(banned)}`).toBe(`writeOutcome contains ${banned}: false`);
    // It imports exactly TWO things, and both are shared rules with one definition each.
    // HISTORICAL PIN, WIDENED — A-008 PARTNER-01. This was "exactly one import: the app-wide tone
    // vocabulary". The slice added the second: `databaseAnswered`, the answered-versus-lost rule
    // that lib/reservation and lib/template already reach across for. It is IMPORTED rather than
    // restated on purpose — a second copy is how two screens come to disagree about what a
    // dropped socket means. The count is still pinned, so a third import needs a reason.
    const imports = (w.match(/^import [\s\S]*?from "([^"]+)";/gm) ?? []).join("\n");
    expect(imports).toContain('from "../ui/saveOutcome"');
    expect(imports).toContain('from "../quote/convertOutcome"');
    expect(count(imports, "from \""), "two imports, both shared rules").toBe(2);
    expect(w, "and the rule itself is not restated here").not.toMatch(/function databaseAnswered/);
  });

  it("the partner union did not become a second copy of the settings one", () => {
    // The brief allows duplication and forbids over-abstraction. What it must NOT become is a
    // silent fork of the SAME thing: the two unions differ, on purpose, by the `noted` kind, and
    // the TONES are shared rather than re-declared.
    const w = code("lib", "partner", "writeOutcome.ts");
    expect(w).toContain('| { kind: "noted"; message: string }');
    expect(w, "the tones are imported, not re-declared").toContain('type ScreenTone, DB_REFUSAL_TEXT');
    expect(w, "and it does not import the settings union").not.toContain("settings/writeOutcome");
    const s = code("lib", "settings", "writeOutcome.ts");
    expect(s, "the settings union gained nothing from this slice").not.toContain('"noted"');
    expect(s, "…and knows nothing about partners").not.toContain("PartnerWrite");
  });

  it("the partner data model, the loader and the field gates are exactly as they were", () => {
    const a = code(...ACTIONS);
    const allowed = a.slice(a.indexOf("const allowed"), a.indexOf("];", a.indexOf("const allowed")));
    for (const col of ["name", "country_code", "city_id", "tier", "status", "currency",
      "segment_focus", "credit_limit", "default_commission_pct", "notes", "active",
      "payment_term_code", "payment_method", "prepayment_days_before_arrival", "credit_days"])
      expect(allowed, col).toContain(`"${col}"`);
    expect(allowed, "nothing was added to the allowlist").not.toContain('"default_brand_id"');
    const page = code("app", "partners", "[id]", "page.tsx");
    expect(page, "the loader is not part of this slice").not.toContain("PartnerWriteResult");
  });
});

/* ═══════════ ADDENDUM — the three MINORs the review raised on PR #161 ═══════════ */

/* ─────────── MINOR-1 — a default-brand pick that did not land reverts visually ─────────── */

const BRAND_OLD = "3f8a1c2e-1111-4b6d-8a1e-0c2d4e6f8a90";
const BRAND_NEW = "9c1d2e3f-2222-4a5b-9c8d-1e2f3a4b5c6d";

describe("MINOR-1 — the brand select reports a STORED FACT, so a refused pick must revert", () => {
  it("EXECUTED: a known refusal reverts the select to the previous default", async () => {
    for (const kind of ["not_permitted", "not_found", "not_saved", "invalid"] as const) {
      const r = await brandPickLike(async () => SAMPLES[kind], BRAND_OLD, BRAND_NEW);
      expect(r.tone, kind).toBe("err");
      expect(r.shown, `${kind} must not leave the refused brand on screen`).toBe(BRAND_OLD);
    }
  });

  it("EXECUTED: a lost answer reverts the select to the previous default", async () => {
    const r = await brandPickLike(
      async () => { throw new Error("Application error: a server-side exception has occurred (digest: 4410238)"); },
      BRAND_OLD, BRAND_NEW,
    );
    expect(r.tone, "amber — we do not know").toBe("warn");
    expect(r.shown, "…and the box must not claim the new brand is stored").toBe(BRAND_OLD);
  });

  it("EXECUTED: a junk answer reverts the select to the previous default", async () => {
    for (const junk of [undefined, null, "saved", 0, { kind: "ok" }, { ok: true }, []]) {
      const r = await brandPickLike(async () => junk, BRAND_OLD, BRAND_NEW);
      expect(r.tone, String(junk)).toBe("warn");
      expect(r.shown, `junk ${String(junk)} must revert`).toBe(BRAND_OLD);
    }
  });

  it("EXECUTED: a confirmed save KEEPS the new brand — otherwise the rule would be vacuous", async () => {
    const r = await brandPickLike(async () => ({ kind: "saved" }), BRAND_OLD, BRAND_NEW);
    expect(r.tone).toBe("ok");
    expect(r.shown).toBe(BRAND_NEW);
    // …and clearing to the tenant default is a real save too, not a rollback.
    const cleared = await brandPickLike(async () => ({ kind: "saved" }), BRAND_OLD, "");
    expect(cleared.shown).toBe("");
  });

  it("EXECUTED: no optimistic state survives a refusal — the pair always cancels out", async () => {
    // The property, stated once over every non-ok outcome the union can produce: whatever the
    // operator picked, what remains on screen is what the SERVER last said.
    const nonOk: unknown[] = [
      SAMPLES.not_permitted, SAMPLES.invalid, SAMPLES.not_found, SAMPLES.not_saved,
      SAMPLES.noted, undefined, null, "saved", { kind: "ok" },
    ];
    for (const a of nonOk) {
      const r = await brandPickLike(async () => a, BRAND_OLD, BRAND_NEW);
      expect(r.tone, JSON.stringify(a) ?? String(a)).not.toBe("ok");
      expect(r.shown).toBe(BRAND_OLD);
    }
  });

  it("the shipped wrapper really has the rollback leg, on both non-ok paths", () => {
    for (const f of [CLIENT, GEO] as const) {
      const s = code(...f);
      expect(s, `${f.join("/")} rolls back when the answer is a refusal`).toContain("else rollback?.();");
      expect(s, `${f.join("/")} rolls back when there is no answer`)
        .toContain("setMsg(partnerUnconfirmedMessage(subject));\n      rollback?.();");
      // The rollback must NOT be reachable from the confirmed-save branch.
      expect(s.indexOf("else rollback?.();"), "it is the ELSE of the gate")
        .toBeGreaterThan(s.indexOf(GATE));
    }
  });

  // The claim this file made before the review — that a refused pick was "preserved input" and
  // therefore fine to leave on screen — is inverted in §4 above, with the reason written next to
  // it, rather than quietly deleted. It is not re-asserted here: a test that greps its own source
  // for a forbidden phrase can never pass, because the phrase is in the assertion.
});

/* ─────────── MINOR-2 — the permission gates are pinned by EXPRESSION ─────────── */

/** The exact gate every partner-detail write must run, character for character. A count of
 *  `canUsePartnerCatalogue(role)` calls was not enough: the review proved that
 *  `if (!canUsePartnerCatalogue(role) && role !== "supervisor") return { kind: "not_permitted" };`
 *  keeps the count identical while handing Supervisor the whole catalogue. */
const BARE_GATE = 'if (!canUsePartnerCatalogue(role)) return { kind: "not_permitted" };';

/** Every write reachable from the detail screen that answers with the union, and the file it
 *  lives in.
 *
 *  HISTORICAL PIN, WIDENED — A-008 PARTNER-01. This list had SIX entries and a note saying
 *  `savePartnerPaxTiers` "is gated too but still throws — pinned separately below". It returns
 *  now, so it joins the list and is held to the same three rules as its siblings: the gate is the
 *  bare shared predicate, it is the first thing after the context, and nothing is read or written
 *  before it. */
const GATED_RETURNING: readonly (readonly [string, readonly string[]])[] = [
  ["updatePartner", ACTIONS], ["savePartnerGeography", ACTIONS], ["requestCity", ACTIONS],
  ["addContact", ACTIONS], ["setContactActive", ACTIONS], ["setPartnerDefaultBrand", BRANDS],
  ["savePartnerPaxTiers", ACTIONS],
];

describe("MINOR-2 — the gate EXPRESSION is pinned, not merely counted", () => {
  it("every returning partner-detail write runs the bare gate, verbatim", () => {
    for (const [name, file] of GATED_RETURNING) {
      const body = actionBody(code(...file), name);
      expect(body, `${name} must run the bare catalogue gate`).toContain(BARE_GATE);
      expect(count(body, BARE_GATE), `${name} runs it exactly once`).toBe(1);
    }
  });

  it("…and it is the FIRST thing each of them does after reading the context", () => {
    for (const [name, file] of GATED_RETURNING) {
      const body = actionBody(code(...file), name);
      const ctx = Math.max(body.indexOf("await context();"), body.indexOf("await actionContext();"));
      expect(ctx, `${name} reads a context`).toBeGreaterThan(-1);
      const gate = body.indexOf(BARE_GATE);
      expect(gate, `${name} gates after the context`).toBeGreaterThan(ctx);
      // Nothing may be read or written between the context and the gate.
      const between = body.slice(ctx, gate);
      for (const io of [".from(", ".rpc(", ".insert(", ".update(", ".delete("])
        expect(`${name} does ${io} before its gate: ${between.includes(io)}`)
          .toBe(`${name} does ${io} before its gate: false`);
    }
  });

  it("no partner write gate compares a role STRING — the predicate is the only authority", () => {
    // This is the assertion the review's mutant defeats. A `role !==` or `role ===` anywhere in
    // the partner action file is either a second role rule (which can drift from the predicate)
    // or an escape hatch bolted onto the gate.
    for (const file of [ACTIONS, BRANDS] as const) {
      const s = code(...file);
      for (const cmp of ["role !==", "role ===", "role !=", "role =="])
        expect(`${file.join("/")} contains ${cmp}: ${s.includes(cmp)}`)
          .toBe(`${file.join("/")} contains ${cmp}: false`);
    }
    // …and no partner gate is widened by an extra term either. (Deliberately NOT a ban on the
    // role WORDS: `"regular"` is also a partner TIER and `"other"` a contact role in this file,
    // and brandActions' own settings gate legitimately names admin/master. The shape is what
    // must not drift, and the shape is `if (!predicate(role)) return …` with nothing appended.)
    for (const [name, file] of GATED_RETURNING) {
      const body = actionBody(code(...file), name);
      expect(body, `${name} gate has an extra AND`).not.toMatch(/canUsePartnerCatalogue\(role\)\s*&&/);
      expect(body, `${name} gate has an escape hatch`).not.toMatch(/canUsePartnerCatalogue\(role\)\s*\|\|/);
    }
  });

  it("the tighter payment gate is bare too, and is the only OTHER gate in the file", () => {
    const a = code(...ACTIONS);
    expect(a).toContain('if (!canSeePartnerPaymentTerms(role)) return { kind: "not_permitted" };');
    // Three uses, and each is a different question: may this role EDIT the policy, may it keep a
    // credit_limit it patched, and may a CREATED partner carry the one it was given.
    expect(count(a, "canSeePartnerPaymentTerms(role)"), "the policy gate, the patch drop and the create drop").toBe(3);
    expect(a).toContain('if ("credit_limit" in clean && !canSeePartnerPaymentTerms(role)) delete clean.credit_limit;');
    expect(a).toContain("credit_limit: canSeePartnerPaymentTerms(role) ? (input.creditLimit ?? null) : null,");
  });

  it("the pax-tier gate asks the same question, and now ANSWERS it the same way too", () => {
    // HISTORICAL PIN, INVERTED — A-008 PARTNER-01. This was "it throws, but it asks the same
    // question". It no longer throws, so it is in GATED_RETURNING above and covered by all three
    // rules there. What stays here is the claim that matters most about a permission change:
    // the QUESTION did not move. Same predicate, same roles, same position.
    const body = actionBody(code(...ACTIONS), "savePartnerPaxTiers");
    expect(body).toContain(BARE_GATE);
    expect(body, "no second condition may be bolted onto it").not.toMatch(/canUsePartnerCatalogue\(role\)\s*&&/);
    expect(body, "…nor an alternative").not.toMatch(/canUsePartnerCatalogue\(role\)\s*\|\|/);
    // The 0067 guard is the DATABASE's half of the same rule, and this slice did not touch it.
    // Its condition is still matched by NAME, never inferred from a SQLSTATE.
    expect(code("lib", "partner", "writeOutcome.ts"))
      .toContain('export const PARTNER_PAX_TIERS_FORBIDDEN_TOKEN = "PARTNER_PAX_TIERS_FORBIDDEN";');
  });

  it("EXECUTED: the predicate itself still admits exactly two roles", () => {
    for (const r of ["admin", "master"]) expect(canUsePartnerCatalogue(r), r).toBe(true);
    for (const r of ["supervisor", "finance", "regular", "Admin", "MASTER", "", null, undefined, 7])
      expect(canUsePartnerCatalogue(r as unknown), String(r)).toBe(false);
    expect([...PARTNER_CATALOGUE_ROLES]).toEqual(["admin", "master"]);
  });
});

/* ─────────── MINOR-3, SUPERSEDED BY A-008 PARTNER-01 ─────────────────────────────────────────
 *
 * MINOR-3's diagnosis was right and its transport was not. It marked the two pax-tier refusals
 * with `refuse()` so the card's red branch would stop being dead code — but a marker rides inside
 * a THROWN message, and a production build replaces that message with generic page text plus a
 * digest. The marker never arrived in production, so both decisions still classified as
 * "unconfirmed" and were painted amber: "this may already be saved, go and check", said over a
 * role gate that runs before any database call.
 *
 * PARTNER-01 replaced the throw with a returned decision. The two RULES survive unchanged and are
 * re-aimed here at where their sentences live now. */

/** The refusal the APPLICATION gate authors. Derived from the shared subject rather than written
 *  out, so the partner card and the quotation builder cannot spell one rule two ways. */
const PAX_ROLE_REFUSAL =
  `Only ${PARTNER_WRITE_SUBJECTS.savePaxTiers.who} may change ${PARTNER_WRITE_SUBJECTS.savePaxTiers.what}. Nothing was changed.`;
/** The refusal the 0067 COLUMN GUARD authors, carried as a `reason` — because the sentence above
 *  would tell a Master that only a Master may do the thing they were just refused. */
const PAX_OFFICE_REFUSAL = PARTNER_PAX_TIERS_OTHER_OFFICE;
/** The sentence PARTNER-WRITE-01 threw for a zero-row answer. Gone from the action — the shape it
 *  described is still amber, but it no longer travels as words. */
const PAX_NOT_FOUND = "Partner not found or not permitted.";

/** The partner card's pax-tier path, modelled: whatever came back in, one message out. */
const paxOutcome = (v: unknown): ReturnType<typeof partnerWriteScreenMessage> =>
  partnerWriteScreenMessage(v, PARTNER_WRITE_SUBJECTS.savePaxTiers);

describe("A-008 PARTNER-01 — an authored pax-tier refusal renders RED, and actually arrives", () => {
  it("HISTORICAL, INVERTED — neither refusal is thrown or marked any more; both are RETURNED", () => {
    // A-008 PARTNER-01. MINOR-3's marking was correct about WHICH two sentences are decisions and
    // wrong about how they travel. `refuse()` writes a marker into a THROWN message, and a
    // production build replaces that whole message with generic page text plus a digest — so the
    // marker never reached either browser and both decisions classified as "unconfirmed". The
    // sentences are the same rules; the transport is not.
    const a = code(...ACTIONS);
    const body = actionBody(a, "savePartnerPaxTiers");
    expect(body, "the role gate returns its decision").toContain('if (!canUsePartnerCatalogue(role)) return { kind: "not_permitted" };');
    expect(body, "…and so does the 0067 office-tree condition")
      .toContain("const decided = classifyPaxTiersWriteError(error);");
    expect(body).toContain("if (decided) return decided;");
    expect(count(body, "refuse("), "no marker is constructed on this path any more").toBe(0);
    // The driver's own sentence never travelled and still does not.
    expect(body, "a driver message is never rethrown").not.toContain("throw new Error(error.message);");
    expect(a, "…and the whole file has stopped importing the marker")
      .not.toContain('import { isDatabaseInternalMessage, refuse } from "@/lib/ui/saveOutcome";');
    expect(a).toContain('import { isDatabaseInternalMessage } from "@/lib/ui/saveOutcome";');
    expect(a, "no partner action constructs a marker at all").not.toContain("KARVEN_REFUSED");
    // …and the zero-row answer is still amber, still a throw, still unmarked. PRESERVED on
    // purpose: PARTNER-WRITE-01 chose "we do not know" over "not found" for this shape, and a
    // transport slice does not get to change what an operator is told.
    expect(body).toContain("if (!data?.length) throw new Error(PAX_TIERS_LOST_ANSWER);");
    expect(a, "the sentence nobody reads is authored once, not inline twice")
      .toContain("const PAX_TIERS_LOST_ANSWER =");
    expect(count(body, "throw new Error(PAX_TIERS_LOST_ANSWER);"), "the lost answer and the zero-row answer").toBe(2);
  });

  it("HISTORICAL, INVERTED — the signature CHANGED, and the quotation builder changed with it", () => {
    // A-008 PARTNER-01. MINOR-3 pinned `Promise<void>` precisely because the builder could not be
    // touched. It is touched now, in the same commit, which is the only safe way to move a shared
    // contract.
    expect(declaredReturns(code(...ACTIONS)).savePartnerPaxTiers).toBe("Promise<PartnerWriteResult>");
    const q = code("app", "quote", "QuoteClient.tsx");
    expect(q, "the answer is no longer discarded").not.toMatch(/^\s*await savePartnerPaxTiers\(/m);
    expect(q).toContain("const res = await savePartnerPaxTiers(partnerId, structuredClone(tiers));");
    expect(q, "the marker classification is gone from this handler")
      .not.toContain("setPartnerTiersMsg(refused ? refusalMessage(e) : UNCONFIRMED_PARTNER_TIERS);");
    expect(q, "…and so is the tone that followed it").not.toContain('setPartnerTiersTone(refused ? "err" : "warn");');
    // The builder still owns its OWN amber sentence — the partner screen's would send the reader
    // to reload the wrong page.
    expect(q).toContain("setPartnerTiersMsg(UNCONFIRMED_PARTNER_TIERS);");
    expect(count(q, "setPartnerTiersMsg(UNCONFIRMED_PARTNER_TIERS);"), "the unrecognised shape and the rejection").toBe(2);
    // …and the two save handlers it sits beside still classify THEIR throws, because those are
    // browser-side re-throws that cross no boundary. Untouched by this slice.
    expect(q).toContain('const refused = classifySaveError(e) === "refused";');
    expect(count(q, 'const refused = classifySaveError(e) === "refused";'), "quotation save and template save").toBe(2);
  });

  it("EXECUTED: both authored refusals render RED, each in its own words", () => {
    const role = paxOutcome({ kind: "not_permitted" });
    expect(role.tone).toBe("err");
    expect(role.text).toBe(PAX_ROLE_REFUSAL);
    assertClean(role.text, "pax role refusal");
    const office = paxOutcome({ kind: "not_permitted", reason: PARTNER_PAX_TIERS_OTHER_OFFICE });
    expect(office.tone).toBe("err");
    expect(office.text).toBe(PAX_OFFICE_REFUSAL);
    expect(office.text, "the office-tree reason is NOT the generic role sentence").not.toBe(role.text);
    expect(office.text, "…and it does not tell a Master that only a Master may do this")
      .not.toContain(PARTNER_WRITE_SUBJECTS.savePaxTiers.who);
    assertClean(office.text, "pax office refusal");
    // Both say the thing an operator most needs to hear about a refusal.
    for (const m of [role.text, office.text]) expect(m).toContain("Nothing was changed.");
  });

  it("EXECUTED: and unlike the MARKED THROW, a returned decision survives the boundary", () => {
    // NON-VACUITY, and the whole argument of A-008 in six lines. Marking worked in development
    // and only there: production replaces the thrown sentence with something like this, and the
    // marker goes with it.
    const masked = new Error("An error occurred in the Server Components render. (digest: 3391002)");
    expect(classifySaveError(masked), "the marker did not survive the trip").toBe("unconfirmed");
    for (const sentence of [PAX_ROLE_REFUSAL, PAX_OFFICE_REFUSAL]) {
      expect(classifySaveError(new Error(refuse(sentence))), "…it only ever survived in dev").toBe("refused");
      expect(refusalMessage(new Error(refuse(sentence)))).toBe(sentence);
      expect(classifySaveError(new Error(sentence)), "unmarked was never a refusal").toBe("unconfirmed");
    }
    // A RETURNED value is ordinary serialized data. Next does not rewrite it, so the decision
    // arrives whole — which is why the two above are now reached by kind, not by string.
    expect(paxOutcome({ kind: "not_permitted" }).tone).toBe("err");
    expect(paxOutcome({ kind: "not_permitted", reason: PARTNER_PAX_TIERS_OTHER_OFFICE }).tone).toBe("err");
  });

  it("EXECUTED: everything that is NOT a decision is still amber, and says nothing technical", () => {
    for (const unrecognised of [
      undefined, null, "boom", 7, {}, [], [{ kind: "saved" }],
      { kind: "nope" }, { kind: "invalid" }, { kind: "noted" },
      { kind: "not_permitted", reason: "   " }, { kind: "saved", note: "" },
      // What a REJECTION used to carry, now that nothing reads a thrown message at all.
      new Error(PAX_NOT_FOUND),
      new Error('new row violates row-level security policy for table "partner"'),
      new Error("Application error: a server-side exception has occurred (digest: 9911002)"),
    ]) {
      const shown = paxOutcome(unrecognised);
      expect(shown.tone, String(unrecognised)).toBe("warn");
      expect(shown).toEqual(partnerUnconfirmedMessage(PARTNER_WRITE_SUBJECTS.savePaxTiers));
      assertClean(shown.text, "pax amber");
    }
  });

  it("EXECUTED: a decision whose sentence is secretly driver text still cannot be printed", () => {
    // The union carries authored sentences by contract. `authoredOnly` is the last line of
    // defence for the day a future action relays `error.message` into one of them.
    const poisonedReason = paxOutcome({ kind: "not_permitted", reason: 'permission denied for table "partner"' });
    expect(poisonedReason.tone).toBe("err");
    expect(poisonedReason.text, "the reason falls back to the subject sentence").toBe(PAX_ROLE_REFUSAL);
    assertClean(poisonedReason.text, "poisoned reason");
    const poisonedInvalid = paxOutcome({
      kind: "invalid", message: 'new row violates row-level security policy for table "partner"',
    });
    expect(poisonedInvalid.tone).toBe("err");
    expect(poisonedInvalid.text).toBe(`${DB_REFUSAL_TEXT} Nothing was changed.`);
    assertClean(poisonedInvalid.text, "poisoned invalid");
  });

  it("the card's branches are the ones modelled here, character for character", () => {
    const c = code(...CLIENT);
    expect(c).toContain("const answer = partnerWriteScreenMessage(await savePartnerPaxTiers(props.partnerId, next), SUBJECT_PAX_TIERS);");
    expect(c).toContain('if (answer.tone !== "ok") { setMsg(answer); return; }');
    expect(c).toContain("setMsg(partnerSavedMessage(SUBJECT_PAX_TIERS, done));");
    expect(c).toContain("setMsg(partnerUnconfirmedMessage(SUBJECT_PAX_TIERS));");
  });
});
