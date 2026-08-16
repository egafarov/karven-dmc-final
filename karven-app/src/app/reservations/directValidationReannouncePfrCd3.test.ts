// PFR-CD3 — THE SECOND PRESS THAT SAID NOTHING.
//
// WHERE THIS CAME FROM. The overnight alpha reported that submitting a direct reservation with no
// partner was a silent no-op on `/reservations/new`. PFR-CD2's discovery proved that report wrong
// on its own terms: the authored red sentence IS shown, and no request is sent — confirmed on
// live production with an empty network log. But the discovery found the thing underneath it,
// which is real, and this slice is that thing.
//
// THE DEFECT. Press Create with no partner: `setErr` is handed a new string, the alert node is
// INSERTED, and assistive technology reads it out. Press Create again without fixing anything:
// `setErr` is handed the IDENTICAL string, React bails out of the render entirely, and the DOM
// does not change. Nothing is inserted, so `role="alert"` says NOTHING — a screen-reader user
// gets silence on the second press, and a sighted operator gets no flicker either. An operator
// who missed the line the first time presses harder at a form that looks broken and is not.
//
// THE FIX, in two halves.
//   · RE-ANNOUNCE. A counter of ATTEMPTS — not of messages — is the alert's `key`, so every
//     attempt replaces the node rather than updating it, and an inserted alert is exactly what
//     assistive technology is specified to read. It changes even when the words do not, which is
//     the whole point. One function, `announce`, is the only way a message reaches the screen, so
//     no future branch can set one and forget to make it heard.
//   · SAY WHERE. The sentence said WHAT was wrong and never WHERE. The mirror now returns the
//     offending control alongside the sentence — from ONE decision, so the words and the focus
//     can never point at different boxes — and the form focuses it and marks it `aria-invalid`.
//
// WHAT IS DELIBERATELY UNCHANGED: every authored sentence, byte for byte; the order the rules are
// checked in; red for a decision and amber for a lost answer (PFR-CD1); no request for a problem
// the screen can see for itself; and PCL-01's rule that a catalogue role picks a partner while a
// locked-out role types a company — two controls, one field name, because only one is rendered.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  directCreateProblem, validateDirectCreate, emptyDirectCreateDraft,
  PARTNER_REQUIRED_FOR_DIRECT, DIRECT_COMPANY_NAME_REQUIRED, DATES_REQUIRED_FOR_DIRECT,
  DATE_ORDER_FOR_DIRECT, PAX_REQUIRED_FOR_DIRECT, SALE_CURRENCY_FOR_DIRECT,
  type DirectCreateDraft, type DirectCreateField,
} from "../../lib/reservation/directUi";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
/** REC-1 (PR #147) — normalised at the source: a Windows working tree is CRLF while the repository
 *  stores LF, so a needle spanning a line break would pass in CI and fail on the owner's machine. */
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8").split(/\r?\n/).join("\n");
const code = (s: string) =>
  s.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const FORM_PATH = "app/reservations/new/NewDirectReservationForm.tsx";
const FORM = () => code(RAW(FORM_PATH));
const MIRROR = () => code(RAW("lib/reservation/directUi.ts"));

/** One function's body, entered past its PARAMETER LIST and closed by brace matching, so an
 *  assertion about THIS function cannot be satisfied by the next one along. Same helper shape as
 *  createDirectRawDigestPfrCd1, deliberately: two files reading one screen should read it alike. */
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
  let depth = 0;
  for (let k = open; k < src.length; k++) {
    if (src[k] === "{") depth++;
    else if (src[k] === "}") { depth--; if (depth === 0) return src.slice(open, k + 1); }
  }
  throw new Error(`unbalanced braces after ${signature}`);
};
const submitHandler = () => body(FORM(), "async function submit(");

const BASE: DirectCreateDraft = {
  ...emptyDirectCreateDraft(),
  partnerId: "partner-1", partnerName: "Wagon Travel Ltd",
  startDate: "2026-09-10", endDate: "2026-09-20", pax: 4,
};

interface Branch {
  name: string; canPick: boolean; draft: DirectCreateDraft; says: string; box: DirectCreateField;
}
/** Every way this form can refuse itself, each with the box the operator has to go to. */
const BRANCHES: readonly Branch[] = [
  { name: "missing catalogue partner", canPick: true,
    draft: { ...BASE, partnerId: "" }, says: PARTNER_REQUIRED_FOR_DIRECT, box: "partner" },
  { name: "missing free-text company", canPick: false,
    draft: { ...BASE, partnerName: "   " }, says: DIRECT_COMPANY_NAME_REQUIRED, box: "partner" },
  { name: "no dates at all", canPick: true,
    draft: { ...BASE, startDate: "", endDate: "" }, says: DATES_REQUIRED_FOR_DIRECT, box: "startDate" },
  { name: "half a stay", canPick: true,
    draft: { ...BASE, endDate: "" }, says: DATES_REQUIRED_FOR_DIRECT, box: "endDate" },
  { name: "inverted dates", canPick: true,
    draft: { ...BASE, startDate: "2026-09-20", endDate: "2026-09-10" }, says: DATE_ORDER_FOR_DIRECT, box: "endDate" },
  { name: "pax 0", canPick: true,
    draft: { ...BASE, pax: 0 }, says: PAX_REQUIRED_FOR_DIRECT, box: "pax" },
];

describe("§0 the scans are not vacuous", () => {
  it("the screen loads, and every region really is what it claims", () => {
    expect(RAW(FORM_PATH)).toMatch(/^\s*["']use client["']/);
    expect(submitHandler().length, "the submit handler is not empty").toBeGreaterThan(600);
    expect(submitHandler(), "…and it really is the submit handler").toContain("createDirectReservation({");
  });

  it("the comment stripper really strips, or every 'does not say X' below is a lie", () => {
    expect(RAW(FORM_PATH), "a /** … */ comment").toContain("THE ONLY WAY A MESSAGE REACHES THE SCREEN");
    expect(FORM()).not.toContain("THE ONLY WAY A MESSAGE REACHES THE SCREEN");
    expect(RAW(FORM_PATH), "a {/* … */} JSX comment").toContain("is the whole re-announcement");
    expect(FORM()).not.toContain("is the whole re-announcement");
  });

  it("every branch in the table really is the branch it says it is", () => {
    // Without this, a typo'd draft that happens to trip an EARLIER rule would let the whole
    // §1/§4 table pass while testing the wrong thing six times.
    const seen = new Set<string>();
    for (const b of BRANCHES) {
      const p = directCreateProblem(b.draft, b.canPick);
      expect(p, `${b.name} must actually be a problem`).not.toBeNull();
      if (p) seen.add(`${p.message}|${p.field}`);
    }
    expect(seen.size, "and no two rows of the table are the same case").toBe(BRANCHES.length);
    expect(directCreateProblem(BASE, true), "the base draft itself must be VALID").toBeNull();
    expect(directCreateProblem(BASE, false), "…in both modes").toBeNull();
  });
});

describe("§1 the rule answers WHAT and WHERE, from one decision, EXECUTED", () => {
  it("every branch names its authored sentence and its own control", () => {
    for (const b of BRANCHES)
      expect(directCreateProblem(b.draft, b.canPick), b.name)
        .toEqual({ message: b.says, field: b.box });
  });

  it("a good draft is a good draft in both catalogue modes", () => {
    expect(directCreateProblem(BASE, true)).toBeNull();
    expect(directCreateProblem(BASE, false)).toBeNull();
    expect(validateDirectCreate(BASE, true)).toBeNull();
    expect(validateDirectCreate(BASE, false)).toBeNull();
  });

  it("THE TWO READERS CANNOT DRIFT — the sentence one is derived from the other", () => {
    // This is the pin that lets `validateDirectCreate` keep its callers (the server-side mirror in
    // createDirectOutcome among them) while the screen reads the richer answer. If it were ever
    // re-implemented as a second copy, one of these drafts would eventually disagree.
    const drafts: [DirectCreateDraft, boolean][] = [
      ...BRANCHES.map((b) => [b.draft, b.canPick] as [DirectCreateDraft, boolean]),
      [BASE, true], [BASE, false],
      [emptyDirectCreateDraft(), true], [emptyDirectCreateDraft(), false],
      [{ ...BASE, saleCurrency: "GBP" as DirectCreateDraft["saleCurrency"] }, true],
      [{ ...BASE, pax: Number.NaN }, true],
      [{ ...BASE, pax: 1.4 }, true],
      [{ ...BASE, partnerId: "", partnerName: "" }, false],
      [{ ...BASE, startDate: "2026-09-10", endDate: "2026-09-10" }, true],
    ];
    for (const [d, canPick] of drafts)
      expect(validateDirectCreate(d, canPick), JSON.stringify({ d, canPick }))
        .toBe(directCreateProblem(d, canPick)?.message ?? null);
  });

  it("the sentences are byte-for-byte the ones the operator has always read", () => {
    expect(PARTNER_REQUIRED_FOR_DIRECT).toBe("Partner is required for a direct reservation.");
    expect(DIRECT_COMPANY_NAME_REQUIRED).toBe("Company name is required for a direct reservation.");
    expect(DATES_REQUIRED_FOR_DIRECT).toBe("Start and end dates are required.");
    expect(DATE_ORDER_FOR_DIRECT).toBe("End date must not be before the start date.");
    expect(PAX_REQUIRED_FOR_DIRECT).toBe("Pax must be at least 1.");
    expect(SALE_CURRENCY_FOR_DIRECT).toBe("Sale currency must be USD or EUR.");
  });

  it("the ORDER of the checks is unchanged — partner first, currency last", () => {
    // A draft that is wrong in every way must still complain about the partner, because that is
    // the field the operator fills in first and the one the server refuses on first.
    const allWrong: DirectCreateDraft = {
      ...emptyDirectCreateDraft(), pax: 0,
      saleCurrency: "GBP" as DirectCreateDraft["saleCurrency"],
    };
    expect(directCreateProblem(allWrong, true)).toEqual({ message: PARTNER_REQUIRED_FOR_DIRECT, field: "partner" });
    expect(directCreateProblem(allWrong, false)).toEqual({ message: DIRECT_COMPANY_NAME_REQUIRED, field: "partner" });
    expect(directCreateProblem({ ...allWrong, partnerId: "p" }, true))
      .toEqual({ message: DATES_REQUIRED_FOR_DIRECT, field: "startDate" });
    expect(directCreateProblem({ ...BASE, pax: 0, saleCurrency: "GBP" as DirectCreateDraft["saleCurrency"] }, true))
      .toEqual({ message: PAX_REQUIRED_FOR_DIRECT, field: "pax" });
    expect(directCreateProblem({ ...BASE, saleCurrency: "GBP" as DirectCreateDraft["saleCurrency"] }, true))
      .toEqual({ message: SALE_CURRENCY_FOR_DIRECT, field: "saleCurrency" });
  });

  it("PCL-01 is intact: which identity field is required, never whether one is", () => {
    // A catalogue role may not type its way past the picker…
    expect(directCreateProblem({ ...BASE, partnerId: "", partnerName: "Typed Ltd" }, true))
      .toEqual({ message: PARTNER_REQUIRED_FOR_DIRECT, field: "partner" });
    // …and a locked-out role may not be let through by a partner id it could not have chosen.
    expect(directCreateProblem({ ...BASE, partnerId: "smuggled", partnerName: "" }, false))
      .toEqual({ message: DIRECT_COMPANY_NAME_REQUIRED, field: "partner" });
    // Whitespace is not a company name.
    for (const blank of ["", " ", "\t", "\n  "])
      expect(directCreateProblem({ ...BASE, partnerName: blank }, false)?.message, JSON.stringify(blank))
        .toBe(DIRECT_COMPANY_NAME_REQUIRED);
    // Both modes point at the ONE identity control on the screen.
    expect(directCreateProblem({ ...BASE, partnerId: "" }, true)?.field).toBe("partner");
    expect(directCreateProblem({ ...BASE, partnerName: "" }, false)?.field).toBe("partner");
  });
});

describe("§2 the re-announcement, pinned on the screen", () => {
  it("there is a counter of ATTEMPTS, and it is the alert's key", () => {
    const f = FORM();
    expect(f, "the counter exists").toContain("const [errSeq, setErrSeq] = useState(0);");
    expect(f, "and the alert is keyed on it — this is the whole mechanism")
      .toContain('{err && <div key={errSeq} role="alert" aria-atomic="true"');
    // Keyed, not merely re-rendered: React replaces a node whose key changed, and an INSERTED
    // alert is what assistive technology reads. Updating one in place is not reliably announced.
    expect(f, "the alert must not be keyed on the words, which are what stay the same")
      .not.toContain("key={err}");
  });

  it("ONE function puts a message on screen, and it always counts the attempt", () => {
    const f = FORM();
    expect(f).toContain("const announce = (message: string, tone: ScreenTone, field: DirectCreateField | null) => {");
    expect(f).toContain("setErr(message); setErrTone(tone); setBadField(field); setErrSeq((n) => n + 1);");
    // The counter is bumped from the PREVIOUS value, so React can never bail out on it the way it
    // bails out on an unchanged string — which is the bug.
    expect(f, "the bump must not be a constant that could repeat").not.toMatch(/setErrSeq\((?!\(n\) => n \+ 1\))/);
    // Nothing may set the message behind the announcer's back.
    const setErrCalls = f.match(/setErr\(/g) ?? [];
    expect(setErrCalls.length, "setErr is called only inside announce, and to CLEAR on success").toBe(2);
    expect(f, "…and the clearing call really is the success path").toContain("setBusy(true); setErr(null); setBadField(null);");
    expect(f, "no path may set a tone without announcing it")
      .not.toMatch(/setErrTone\((?!tone\))/);
  });

  it("every message the operator can see goes through the announcer", () => {
    const h = submitHandler();
    expect(h, "the mirror's own refusal").toContain('announce(problem.message, "err", problem.field);');
    expect(h, "the server's refusal or lost answer").toContain("announce(r.message, r.tone, null); setBusy(false);");
    expect(h, "and the browser's last resort").toContain('announce(CREATE_ACTION_UNCONFIRMED, "warn", null); setBusy(false);');
    expect((h.match(/announce\(/g) ?? []).length, "exactly three, and no fourth way in").toBe(3);
  });

  it("PFR-CD1's tones are untouched: red decides, amber does not know, nothing is green", () => {
    const f = FORM();
    expect(f).toContain('const [errTone, setErrTone] = useState<ScreenTone>("err");');
    expect(f, "amber only for a lost answer").toContain('errTone === "warn"');
    expect(f).toContain("border-amber-400 bg-amber-50 text-amber-900");
    expect(f, "red is still red for a decision").toContain("border-red-200 bg-red-50 text-red-700");
    expect(f, "there is no success colour on this form").not.toMatch(/bg-(green|emerald)-/);
    expect(f, "and the announcement still interrupts").toContain('role="alert"');
  });
});

describe("§3 the screen says WHERE, not only what", () => {
  it("the offending control is focused, and it is the one the rule named", () => {
    const h = submitHandler();
    expect(h, "focus goes to the box the rule returned, never a hard-coded one")
      .toContain("box.current[problem.field]?.focus();");
    expect(h, "…after the sentence is announced, and before anything else happens")
      .toMatch(/announce\(problem\.message, "err", problem\.field\);[\s\S]{0,400}box\.current\[problem\.field\]\?\.focus\(\);/);
    // `?.` matters: a control that is not rendered in this mode (the picker for a locked-out role)
    // has no node, and the answer to that is to do nothing, not to throw inside a click handler.
    expect(h, "a missing box must be a no-op, not a crash").not.toContain("box.current[problem.field].focus()");
  });

  it("focus is MOVED, never trapped, and no key is taken away from the operator", () => {
    const f = FORM();
    for (const trap of ["preventDefault", "stopPropagation", "onKeyDown", "tabIndex={-1}",
      "inert", "aria-modal", "createPortal", "Dialog", "Modal"])
      expect(f, `this slice must not introduce ${trap}`).not.toContain(trap);
    expect(f, "and nothing may steal focus during render")
      .not.toMatch(/useEffect|autoFocus/);
    expect(f, "the button stays usable after a refusal — only a live request disables it")
      .toContain("<button onClick={submit} disabled={busy}");
  });

  it("every control the rule can name is held by a ref, under that same name", () => {
    const f = FORM();
    expect(f).toContain("const box = useRef<Partial<Record<DirectCreateField, HTMLElement | null>>>({});");
    // A ref, not a querySelector: the screen must focus the node React rendered.
    expect(f, "no DOM lookup may creep in").not.toMatch(/document\.(querySelector|getElementById)/);
    // Written out one control at a time, in an inline ref callback. A factory returning a ref
    // callback reads better and `react-hooks/refs` rejects it — the compiler cannot tell a
    // function built during render from one that only runs at commit, and it is right to refuse.
    for (const field of ["partner", "startDate", "endDate", "pax", "saleCurrency"])
      expect(f, `${field} must be reachable`).toContain(`ref={(el) => { box.current.${field} = el; }}`);
    // "partner" twice — the picker and the free-text box are the same field in two modes, and
    // only one of them is ever rendered (PCL-01).
    expect((f.match(/box\.current\.partner = el;/g) ?? []).length).toBe(2);
    expect((f.match(/ref=\{\(el\) => \{ box\.current\./g) ?? []).length, "six controls, six refs").toBe(6);
  });

  it("the offending control also SAYS it is invalid, and stops saying so when it is not", () => {
    const f = FORM();
    for (const field of ["partner", "startDate", "endDate", "pax", "saleCurrency"])
      expect(f, `${field} carries aria-invalid`).toContain(`aria-invalid={invalidBox("${field}")}`);
    expect((f.match(/aria-invalid=/g) ?? []).length, "one per control, six controls in two modes").toBe(6);
    // `|| undefined` and not `false`: an absent attribute is silence, `aria-invalid="false"` is a
    // claim, and every box on an untouched form would be making it.
    expect(f, "an untouched control must not announce itself as valid").not.toContain('aria-invalid={false}');
    expect(f).toContain("const [badField, setBadField] = useState<DirectCreateField | null>(null);");
    expect(f, "a server refusal marks no box — it is about the booking, not one field")
      .toContain("announce(r.message, r.tone, null)");
    expect(f, "and the marker is cleared the moment the draft is good")
      .toContain("setBusy(true); setErr(null); setBadField(null);");
  });

  it("ADDENDUM (NIT-1) — the marker is DERIVED on every render, from the same one rule", () => {
    const f = FORM();
    // Recomputed from the CURRENT draft, so it cannot outlive the problem it described. Held as
    // state it did exactly that: fix the field and the box went on saying it was invalid until
    // the next submit — a screen reader contradicting what the operator had just done.
    expect(f).toContain("const liveProblemField = directCreateProblem(d, canPickPartner)?.field ?? null;");
    expect(f).toContain('const invalidBox = (f: DirectCreateField) => (badField === f && liveProblemField === f) || undefined;');
    // BOTH halves, and this is the whole of the rule. `badField` alone is stale; `liveProblemField`
    // alone marks boxes the operator has never been told about.
    expect(f, "the told half may not be dropped").toMatch(/invalidBox = \([^)]*\) => \(badField === f &&/);
    expect(f, "the live half may not be dropped").toMatch(/&& liveProblemField === f\) \|\| undefined;/);
    // It is the SAME decision the submit path uses, not a second opinion about what is wrong.
    expect((f.match(/directCreateProblem\(/g) ?? []).length,
      "one call to derive the marker, one in submit — and no third rule anywhere").toBe(2);
    // Derivation, not an effect and not another piece of state: nothing to fall out of step with.
    expect(f, "no effect may be introduced to chase the draft").not.toContain("useEffect");
    // Six `useState` calls — draft, busy, message, tone, attempt counter, told-about — plus the
    // import that names it. Seven mentions, and the addendum added none of them.
    expect((f.match(/useState/g) ?? []).length, "no new state was added for this").toBe(7);
    expect((f.match(/= useState[<(]/g) ?? []).length, "…six of them are actual state").toBe(6);
  });
});

/* ============================================================================================
   §4 THE SECOND PRESS, REPLAYED.
   ============================================================================================
   The screen is a "use client" file no runner can import, so its wiring is pinned above as
   source. What cannot be pinned as source is the thing the slice is about — what happens on the
   SECOND press — so it is replayed here: the component's state, its announcer and its submit
   path, driven by the REAL `directCreateProblem`.

   The alert's identity is `errSeq`, because that is its React `key`. Two announcements with two
   different keys are two DOM nodes, and two inserted `role="alert"` nodes are two announcements.
   Two with the SAME key would be one node updated in place — which is the defect. So "was it
   re-announced?" is answerable here, exactly, as "did the key change?".

   The transcription is this model's one weak joint, which is why §2 and §3 read the real file: if
   the screen ever stops matching what is replayed here, those pins fail first.
   ============================================================================================ */

function screen(canPickPartner: boolean) {
  let draft: DirectCreateDraft = BASE;
  let err: string | null = null;
  let errTone = "err";
  let errSeq = 0;
  let badField: DirectCreateField | null = null;
  const busy = false;
  const nodes: { key: number; text: string; tone: string }[] = [];
  const focused: DirectCreateField[] = [];
  const sent: DirectCreateDraft[] = [];

  const announce = (message: string, tone: string, field: DirectCreateField | null) => {
    err = message; errTone = tone; badField = field; errSeq += 1;
    // React replaces the alert whenever its key changes, so one announcement is one new node.
    nodes.push({ key: errSeq, text: message, tone });
  };

  /** The operator edits a control. Nothing is announced and nothing is marked: a form is not
   *  scolded while it is being filled in. */
  const change = (patch: Partial<DirectCreateDraft>) => { draft = { ...draft, ...patch }; };

  const submit = (d?: DirectCreateDraft) => {
    if (d) draft = d;
    if (busy) return;
    const problem = directCreateProblem(draft, canPickPartner);
    if (problem) {
      announce(problem.message, "err", problem.field);
      focused.push(problem.field);
      return;
    }
    err = null; badField = null;
    sent.push(draft);
  };

  /** PFR-CD3 ADDENDUM — what the screen RENDERS on a control, derived on every render exactly as
   *  the form derives it: told about it AND still named by the rule. Held as state it went stale
   *  the moment the operator fixed the field, which is the whole of NIT-1. */
  const invalid = (f: DirectCreateField) => {
    const live = directCreateProblem(draft, canPickPartner)?.field ?? null;
    return (badField === f && live === f) || undefined;
  };

  return {
    submit, change, nodes, focused, sent, invalid,
    text: () => err, tone: () => errTone, told: () => badField, key: () => errSeq,
  };
}

describe("§4 the second press is heard, on every branch", () => {
  for (const b of BRANCHES) {
    it(`${b.name}: pressed twice with nothing changed, announced twice`, () => {
      const s = screen(b.canPick);
      s.submit(b.draft);
      expect(s.nodes.map((n) => n.text), "the first press says the authored sentence").toEqual([b.says]);
      expect(s.sent, "and sends nothing").toHaveLength(0);

      s.submit(b.draft);   // nothing fixed, nothing typed — the exact case that used to be silent
      expect(s.nodes, "TWO announcements").toHaveLength(2);
      expect(s.nodes[1].text, "…saying the same thing").toBe(b.says);
      expect(s.nodes[1].key, "…in a NEW node, which is what makes it heard").not.toBe(s.nodes[0].key);
      expect(s.sent, "and still nothing is sent").toHaveLength(0);
    });

    it(`${b.name}: red, and pointing at the right box`, () => {
      const s = screen(b.canPick);
      s.submit(b.draft);
      expect(s.tone(), "a client-side refusal is a decision, so it is red").toBe("err");
      expect(s.text()).toBe(b.says);
      expect(s.focused, "the operator is taken to the box they have to fix").toEqual([b.box]);
      expect(s.told(), "and that box is the one they were told about").toBe(b.box);
      expect(s.invalid(b.box), "…and it renders as invalid").toBe(true);
    });
  }

  it("a tenth identical press is the tenth announcement, not the first one still sitting there", () => {
    const s = screen(true);
    for (let i = 0; i < 10; i++) s.submit({ ...BASE, partnerId: "" });
    expect(s.nodes).toHaveLength(10);
    expect(new Set(s.nodes.map((n) => n.key)).size, "ten distinct nodes").toBe(10);
    expect(new Set(s.nodes.map((n) => n.text)).size, "…saying one thing").toBe(1);
    expect(s.sent, "and ten presses sent nothing").toHaveLength(0);
  });

  it("fixing one problem moves the message, the focus and the invalid marker together", () => {
    const s = screen(true);
    s.submit({ ...BASE, partnerId: "", pax: 0 });
    expect(s.text()).toBe(PARTNER_REQUIRED_FOR_DIRECT);
    expect(s.invalid("partner")).toBe(true);
    s.submit({ ...BASE, pax: 0 });                       // partner chosen; pax still wrong
    expect(s.text()).toBe(PAX_REQUIRED_FOR_DIRECT);
    expect(s.invalid("pax")).toBe(true);
    expect(s.invalid("partner"), "and the fixed field is no longer marked").toBeUndefined();
    expect(s.focused).toEqual(["partner", "pax"]);
    expect(s.sent, "still nothing sent").toHaveLength(0);
  });

  it("a good draft sends once, says nothing, and leaves no box marked wrong", () => {
    const s = screen(true);
    s.submit({ ...BASE, partnerId: "" });                // refused, box marked
    expect(s.invalid("partner")).toBe(true);
    s.submit(BASE);                                      // corrected
    expect(s.sent, "the real create flow runs exactly once").toEqual([BASE]);
    expect(s.nodes, "and no new announcement was made over it").toHaveLength(1);
    expect(s.text(), "the old sentence is gone").toBeNull();
    expect(s.told(), "and nothing is still marked invalid").toBeNull();
    for (const f of ["partner", "startDate", "endDate", "pax", "saleCurrency"] as DirectCreateField[])
      expect(s.invalid(f), `${f} renders clean`).toBeUndefined();
  });

  it("the locked-out role's branch behaves identically, on its own control", () => {
    const s = screen(false);
    s.submit({ ...BASE, partnerName: "" });
    s.submit({ ...BASE, partnerName: "" });
    expect(s.nodes.map((n) => n.text)).toEqual([DIRECT_COMPANY_NAME_REQUIRED, DIRECT_COMPANY_NAME_REQUIRED]);
    expect(s.nodes[0].key).not.toBe(s.nodes[1].key);
    expect(s.focused).toEqual(["partner", "partner"]);
    s.submit({ ...BASE, partnerName: "Wagon Travel Ltd" });
    expect(s.sent).toHaveLength(1);
  });
});

describe("§4e ADDENDUM (NIT-1) — the marker goes when the operator fixes the field", () => {
  it("choosing the partner clears the picker's marker BEFORE the next submit", () => {
    const s = screen(true);
    s.submit({ ...BASE, partnerId: "" });
    expect(s.invalid("partner"), "told, and still wrong").toBe(true);
    s.change({ partnerId: "partner-7" });              // they pick one — no submit yet
    expect(s.invalid("partner"), "the contradiction is gone at once").toBeUndefined();
    expect(s.told(), "…without forgetting what they were told, which is a different thing")
      .toBe("partner");
    expect(s.nodes, "and nothing was re-announced merely for typing").toHaveLength(1);
    expect(s.text(), "the sentence stays on screen until they act on it").toBe(PARTNER_REQUIRED_FOR_DIRECT);
  });

  it("typing the company name clears it for a locked-out role too", () => {
    const s = screen(false);
    s.submit({ ...BASE, partnerName: "" });
    expect(s.invalid("partner")).toBe(true);
    s.change({ partnerName: "W" });                    // one character is enough to stop lying
    expect(s.invalid("partner")).toBeUndefined();
    s.change({ partnerName: "   " });                  // …and whitespace is not a name
    expect(s.invalid("partner"), "the marker comes back if the fix is undone").toBe(true);
  });

  it("correcting the date order clears the end-date marker", () => {
    const s = screen(true);
    s.submit({ ...BASE, startDate: "2026-09-20", endDate: "2026-09-10" });
    expect(s.invalid("endDate")).toBe(true);
    s.change({ endDate: "2026-09-25" });
    expect(s.invalid("endDate")).toBeUndefined();
  });

  it("raising pax above zero clears the pax marker", () => {
    const s = screen(true);
    s.submit({ ...BASE, pax: 0 });
    expect(s.invalid("pax")).toBe(true);
    s.change({ pax: 2 });
    expect(s.invalid("pax")).toBeUndefined();
    s.change({ pax: 0 });
    expect(s.invalid("pax"), "and returns if they empty it again").toBe(true);
  });

  it("IT TAKES BOTH HALVES — a box nobody was told about is never marked", () => {
    // The live problem alone would turn an untouched form into a wall of red the moment the
    // operator typed one character into it. Only the box they were TOLD about can be marked.
    const s = screen(true);
    s.change({ partnerId: "", pax: 0 });
    for (const f of ["partner", "startDate", "endDate", "pax", "saleCurrency"] as DirectCreateField[])
      expect(s.invalid(f), `${f} must be silent before any submit`).toBeUndefined();
    s.submit();
    expect(s.invalid("partner"), "after the submit, only the named box").toBe(true);
    expect(s.invalid("pax"), "…and not the one still queued behind it").toBeUndefined();
  });

  it("a correction that only moves the problem ELSEWHERE still clears the old box", () => {
    const s = screen(true);
    s.submit({ ...BASE, partnerId: "", pax: 0 });
    expect(s.invalid("partner")).toBe(true);
    s.change({ partnerId: "partner-7" });              // partner fixed; pax is now the problem
    expect(s.invalid("partner"), "the old marker must not survive on a fixed field").toBeUndefined();
    expect(s.invalid("pax"), "and the new one waits to be announced, not asserted").toBeUndefined();
  });

  it("clearing the marker did NOT weaken the re-announce, the tone or the silence", () => {
    const s = screen(true);
    s.submit({ ...BASE, partnerId: "" });
    s.change({ partnerId: "partner-7" });
    s.change({ partnerId: "" });                       // they undo it
    s.submit();
    s.submit();                                        // and press twice more, unchanged
    expect(s.nodes.map((n) => n.text),
      "three presses, three announcements of the same sentence").toEqual(
        [PARTNER_REQUIRED_FOR_DIRECT, PARTNER_REQUIRED_FOR_DIRECT, PARTNER_REQUIRED_FOR_DIRECT]);
    expect(new Set(s.nodes.map((n) => n.key)).size, "each in its own node").toBe(3);
    expect(s.nodes.every((n) => n.tone === "err"), "all red").toBe(true);
    expect(s.sent, "and no request left the screen at any point").toHaveLength(0);
  });
});

describe("§5 everything this slice was told to preserve", () => {
  it("NO REQUEST is sent for a problem the screen can see for itself", () => {
    const h = submitHandler();
    // Structural, not just modelled: the refusal branch returns, and the only call to the action
    // sits after it.
    expect(h).toMatch(/if \(problem\) \{[\s\S]{0,600}return;\s*\n\s*\}/);
    expect(h.indexOf("if (problem) {"), "the mirror is consulted before the action exists")
      .toBeLessThan(h.indexOf("createDirectReservation({"));
    expect((h.match(/createDirectReservation\(/g) ?? []).length, "one call, one place").toBe(1);
    const refusal = h.slice(h.indexOf("if (problem) {"), h.indexOf("const today = props.today;"));
    for (const forbidden of ["createDirectReservation", "fetch(", "router.push"])
      expect(refusal, `the refusal branch must not ${forbidden}`).not.toContain(forbidden);
  });

  it("the successful creation path is exactly what it was", () => {
    const h = submitHandler();
    expect(h).toContain('if (r.done) { router.push(`/reservations/${r.reservationId}`); return; }');
    expect((h.match(/router\.push/g) ?? []).length, "exactly one navigation").toBe(1);
    expect(h).toContain("...(canPickPartner ? { partnerId: d.partnerId } : { partnerName: d.partnerName }),");
    for (const field of ["title: d.title || undefined, market: d.market,",
      "startDate: d.startDate, endDate: d.endDate,",
      "pax: Math.round(d.pax), foc: Math.round(d.foc) || 0,",
      "saleCurrency: d.saleCurrency, paxNote: d.paxNote || undefined,"])
      expect(h, `the payload still carries: ${field}`).toContain(field);
    expect(h).toContain("if (busy) return; // double-submit guard");
    expect(h).toContain('if (d.startDate < today && !window.confirm("These dates are in the past. Create anyway?")) return;');
    expect(h, "the operational day still comes from the server prop").toContain("const today = props.today;");
  });

  it("PCL-01's two controls survive, and the server still decides which one renders", () => {
    const f = FORM();
    expect(f).toContain("const canPickPartner = props.canPickPartner !== false;");
    expect(f).toContain("{canPickPartner ? (");
    expect(f, "the picker").toContain('<option value="">— select partner —</option>');
    expect(f, "the free-text box").toContain("PARTNER_FREE_TEXT_LABEL");
    expect(f, "and its invoice-numbering note").toContain("PARTNER_FREE_TEXT_NOTE");
    expect(f, "the empty-office hint is still there").toContain("Your office has no partners yet");
  });

  it("no raw database or framework text can reach this screen", () => {
    const low = FORM().toLowerCase();
    for (const bad of ["digest", "application error", "client-side exception", "server components",
      "pgrst", "42501", "23505", "sqlstate", "row-level", "permission denied", "violates",
      "constraint", "foreign key", "typeerror", "failed to fetch"])
      expect(low, `the form must not be able to author "${bad}"`).not.toContain(bad);
    const f = FORM();
    // `.message` is not banned outright — the form legitimately reads `problem.message` and
    // `r.message`, both of which are sentences this project authored. What may never be read is a
    // message off a caught THING, which is where the production digest text arrived.
    expect(f, "no path reads a message off an error").not.toMatch(/\b(e|err|error|ex|cause)\.message\b/);
    expect(f).not.toMatch(/e instanceof Error \? e\.message/);
    expect(f).not.toContain("String(e)");
    expect([...f.matchAll(/catch\s*\(/g)], "no catch binds its error").toHaveLength(0);
    expect((f.match(/catch \{/g) ?? []).length, "…and the one catch is still there").toBe(1);
    // The mirror is where the sentences live, and it authors none of that either.
    const m = MIRROR().toLowerCase();
    for (const bad of ["digest", "pgrst", "sqlstate", "row-level", "permission denied"])
      expect(m, `the mirror must not carry "${bad}"`).not.toContain(bad);
  });
});
