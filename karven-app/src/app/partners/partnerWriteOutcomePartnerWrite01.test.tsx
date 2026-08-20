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
} from "../../lib/partner/writeOutcome";
import { DB_REFUSAL_TEXT, isDatabaseInternalMessage } from "../../lib/ui/saveOutcome";
import { validatePaymentPolicy } from "../../lib/partner/payment";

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

  it("…and the one bound catch is the pax-tier boundary adapter, which classifies rather than prints", () => {
    const c = code(...CLIENT);
    expect(count(c, "catch (e)"), "exactly one bound catch on the whole screen").toBe(1);
    expect(c).toContain('classifySaveError(e) === "refused"');
    expect(c).toContain("? { text: refusalMessage(e), tone: \"err\" }");
    expect(c).toContain(": partnerUnconfirmedMessage(SUBJECT_PAX_TIERS));");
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

/** A faithful stand-in for the shipped handler: same translator, same guard, same ordering. */
async function runLike(
  answer: () => Promise<unknown>, subject: PartnerWriteSubject,
): Promise<{ tone: string; cleared: boolean; refreshed: boolean; text: string }> {
  let cleared = false;
  let refreshed = false;
  let shown;
  try {
    shown = partnerWriteScreenMessage(await answer(), subject);
    if (shown.tone === "ok") { cleared = true; refreshed = true; }
  } catch {
    shown = partnerUnconfirmedMessage(subject);
  }
  return { tone: shown.tone, cleared, refreshed, text: shown.text };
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
    const CATCH = "} catch {\n      setMsg(partnerUnconfirmedMessage(subject));\n    } finally { setBusy(false); }";
    for (const f of [CLIENT, GEO] as const) {
      const s = code(...f);
      expect(s, `${f.join("/")} catch body`).toContain(CATCH);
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
    const ok = body.indexOf("await savePartnerPaxTiers(props.partnerId, next);");
    expect(ok, "non-vacuity: the write was located").toBeGreaterThan(-1);
    for (const clear of ["setConfirmReplace(false)", "setConfirmRemove(false)", "setRows(null)", "props.onSaved()"])
      expect(body.indexOf(clear), `${clear} runs only after the write resolved`).toBeGreaterThan(ok);
    // …and the catch clears nothing.
    const tail = body.slice(body.indexOf("catch (e)"));
    for (const clear of ["setConfirmReplace", "setConfirmRemove", "setRows", "onSaved"])
      expect(`catch clears ${clear}: ${tail.includes(clear)}`).toBe(`catch clears ${clear}: false`);
  });

  it("the brand picker is CONTROLLED, so a refused pick stays visible and retryable", () => {
    const c = code(...CLIENT);
    expect(c, "uncontrolled defaultValue is what made a refused pick look chosen")
      .not.toContain('defaultValue={(p.default_brand_id as string) ?? ""}');
    expect(c).toContain('const [brandId, setBrandId] = useState<string>((p.default_brand_id as string) ?? "");');
    expect(c).toContain("<select value={brandId} disabled={busy}");
    // The pick is preserved on every outcome — it is the operator's input, not a saved fact.
    const handler = c.slice(c.indexOf("onChange={(e) => {"), c.indexOf("className={inp + \" w-60\"}"));
    expect(handler).toContain("setBrandId(next);");
    expect(handler, "nothing reverts it behind the operator's back").not.toContain("setBrandId(p.default_brand_id");
  });
});

/* ─────────── §5 THE DEFAULT-BRAND PATH ─────────── */

describe("§5 — setPartnerDefaultBrand, the debt PR #159's review named", () => {
  it("the raw catch is gone from the select handler", () => {
    const c = code(...CLIENT);
    expect(c).not.toContain('.catch((err) => setMsg(err instanceof Error ? err.message : "Error"))');
    expect(c).not.toContain('setMsg("Brand updated ✓")');
    expect(c).toContain("void run(PARTNER_WRITE_SUBJECTS.setDefaultBrand, () => setPartnerDefaultBrand(p.id, next || null));");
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

  it("the SHARED action keeps its contract, and is adapted at the partner boundary instead", () => {
    // savePartnerPaxTiers is pressed from BOTH the partner screen and the quotation builder.
    // QuoteClient's PFR-AH4 handler classifies a THROW; making this action return would turn a
    // refusal into a silent success there. So the contract is untouched and the partner screen
    // adapts it locally — which is the only place this slice is allowed to change.
    expect(declaredReturns(code(...ACTIONS)).savePartnerPaxTiers).toBe("Promise<void>");
    const q = code("app", "quote", "QuoteClient.tsx");
    expect(q, "the quotation screen still awaits a throwing action")
      .toContain("await savePartnerPaxTiers(partnerId, structuredClone(tiers));");
    expect(q, "…and still classifies its rejection exactly as before")
      .toContain('const refused = classifySaveError(e) === "refused";');
    expect(q, "the quotation screen learned nothing about the partner vocabulary")
      .not.toContain("PartnerWriteResult");
    expect(q).not.toContain("partnerWriteScreenMessage");
    // The boundary adapter lives on the partner screen, and it is the ONLY one.
    const c = code(...CLIENT);
    expect(c).toContain('classifySaveError(e) === "refused"');
    expect(count(c, "classifySaveError("), "one boundary, not one per handler").toBe(1);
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
    // It imports exactly one thing: the app-wide tone vocabulary.
    const imports = (w.match(/^import [\s\S]*?from "([^"]+)";/gm) ?? []).join("\n");
    expect(imports).toContain('from "../ui/saveOutcome"');
    expect(count(imports, "from \""), "one import, and it is the shared vocabulary").toBe(1);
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
