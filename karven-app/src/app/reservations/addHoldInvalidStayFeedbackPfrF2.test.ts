/**
 * PFR-F2 — the add-hold row must SAY why it will not add, not just go grey.
 *
 * WHAT THE ALPHA TESTER ACTUALLY MET, read out of the code rather than out of the report:
 * `addHd` did already refuse an inverted pair before calling the action (PR #123, ALPHA FIX A),
 * but that refusal is written for a CLICK and lands in the page-level banner at the top of the
 * screen. Nothing beside the two date boxes said anything, and nothing said it until the operator
 * pressed a button. This slice adds the missing half: the reason is rendered FROM STATE, next to
 * the controls, and `+ Add hold` is unreachable while the pair reads backwards.
 *
 * The click guard is deliberately KEPT. It is pinned by two existing suites, it is the backstop for
 * any path that reaches `addHd` without the button, and removing it would trade one silent hole for
 * another. So this file proves both doors are shut, and that neither replaced the other.
 *
 * Source-pin style, and why: this screen is a "use client" RSC-era component that the node-env
 * vitest setup cannot import (no `@/` alias, no DOM), so there is no render harness for it. Every
 * other guard on this file works the same way. Where a claim can be made about BEHAVIOUR rather
 * than text — the predicate, the message, the disabled expression — it is also executed against a
 * small model of the row, so this suite is not only string-matching.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  stayDatesInverted, STAY_DATES_INVERTED, STAY_DATES_INVERTED_HINT,
} from "../../lib/reservation/holdGuards";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "../..");
const RAW = (rel: string) => readFileSync(join(SRC, ...rel.split("/")), "utf8");

/** Comment lines are PROSE. Every "the screen does / does not do X" assertion runs on CODE, or the
 *  next person to reword a comment silently empties the guard. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*")
    && !l.trim().startsWith("/*") && !l.trim().startsWith("{/*")).join("\n");

const UI = () => RAW("app/reservations/[id]/ReservationDetailClient.tsx");

/** The add-hold block: from the `mayAddHold &&` gate to the deadline explainer that follows it. */
const addBlock = (src: string) => {
  const at = src.indexOf("{mayAddHold && (");
  expect(at, "the add-hold block must still be gated on mayAddHold").toBeGreaterThan(-1);
  const end = src.indexOf("Deadline = earliest release date", at);
  expect(end, "the block must still be followed by the deadline explainer").toBeGreaterThan(at);
  return src.slice(at, end);
};

/** The `+ Add hold` button element, alone. */
const addButton = (src: string) => {
  const at = src.indexOf("<button onClick={addHd}");
  expect(at, "the add button must still be the one wired to addHd").toBeGreaterThan(-1);
  return src.slice(at, src.indexOf("</button>", at));
};

/** A small model of the add row, built from the SAME predicate the screen uses. The two source
 *  pins in §1 and §2 bind this model to the real expressions; this is what lets the suite make
 *  behavioural claims ("the message clears") on a component with no render harness. */
const addRow = (checkIn: string, checkOut: string, hotelName = "Sheki Palace", busy = false) => {
  const addStayInverted = stayDatesInverted(checkIn, checkOut);
  return {
    addStayInverted,
    disabled: busy || !hotelName.trim() || addStayInverted,
    message: addStayInverted ? STAY_DATES_INVERTED_HINT : null,
  };
};

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE OPERATOR IS TOLD WHY — FROM STATE, NOT FROM A CLICK
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-F2 §1 — an inverted add-hold stay explains itself", () => {
  it("the add block renders the authored sentence when the pair reads backwards", () => {
    const block = code(addBlock(UI()));
    expect(block).toContain("{addStayInverted && (");
    expect(block).toContain("{STAY_DATES_INVERTED_HINT}");
  });

  it("the sentence is the authored one, in full, and it names the way out", () => {
    expect(STAY_DATES_INVERTED_HINT).toBe(
      "Check-out cannot be earlier than check-in. Change the other date first — the far end of the stay before the near one.");
    // Reused, never re-typed: a second copy is how two doors into the same mistake start
    // disagreeing. The screen must reference the constant, not the words.
    const block = code(addBlock(UI()));
    expect(block, "the copy must come from the constant, not a literal")
      .not.toContain("Check-out cannot be earlier than check-in");
  });

  it("EXECUTED: the message exists exactly when the pair is inverted", () => {
    expect(addRow("2026-09-12", "2026-09-10").message).toBe(STAY_DATES_INVERTED_HINT);
    expect(addRow("2026-09-10", "2026-09-12").message).toBeNull();
    expect(addRow("2026-09-10", "2026-09-10").message, "same day is a stay, not an inversion").toBeNull();
    // A half-written stay is not yet a wrong one — nagging on the first date typed would be noise.
    for (const [a, b] of [["", "2026-09-10"], ["2026-09-10", ""], ["", ""]] as const) {
      expect(addRow(a, b).message, `${a} / ${b} is not a pair yet`).toBeNull();
    }
  });

  it("it is rendered from DERIVED state, so no code path can forget to clear it", () => {
    const src = code(UI());
    expect(src).toContain("const addStayInverted = stayDatesInverted(hd.checkIn, hd.checkOut);");
    // Not a useState mirror: `addStayInverted` must never be assigned anywhere.
    expect(src).not.toMatch(/setAddStayInverted|useState[^\n]*addStayInverted/);
  });

  it("it is announced, not only coloured — colour alone is not a message", () => {
    const block = addBlock(UI());
    const p = block.slice(block.indexOf("{addStayInverted && ("));
    expect(p).toContain('role="alert"');
    expect(p, "and it reads as a refusal, in this screen's own error tone").toMatch(/text-red-\d00/);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE WRITE IS STILL NOT REACHABLE
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-F2 §2 — nothing can be added while the pair is inverted", () => {
  it("the + Add hold button is disabled on an inverted pair", () => {
    expect(addButton(UI())).toContain("disabled={busy || !hd.hotelName.trim() || addStayInverted}");
  });

  it("EXECUTED: disabled on inverted, enabled on a valid pair with a hotel named", () => {
    expect(addRow("2026-09-12", "2026-09-10").disabled).toBe(true);
    expect(addRow("2026-09-10", "2026-09-12").disabled).toBe(false);
    // the pre-existing reasons to be disabled are untouched
    expect(addRow("2026-09-10", "2026-09-12", "   ").disabled, "no hotel named").toBe(true);
    expect(addRow("2026-09-10", "2026-09-12", "Sheki Palace", true).disabled, "busy").toBe(true);
  });

  it("PR #123's click-time refusal is KEPT, ahead of the action, word for word", () => {
    // Two existing suites pin this exact line. It is the backstop for any caller that reaches
    // addHd without the button, and this slice must add a door, not swap one shut door for another.
    const src = code(UI());
    expect(src).toContain("if (stayDatesInverted(hd.checkIn, hd.checkOut)) return refuse(STAY_DATES_INVERTED);");
    const body = src.slice(src.indexOf("const addHd = async () =>"), src.indexOf("if (await wrap(() => addHold(r.id,"));
    expect(body, "the guard still runs before the action is called").toContain("stayDatesInverted(hd.checkIn, hd.checkOut)");
    expect(STAY_DATES_INVERTED).toBe("Check-out cannot be earlier than check-in.");
  });

  it("the server still has the last word — this slice changed no validation semantics", () => {
    expect(code(RAW("lib/reservation/holdGuards.ts")))
      .toContain("throw new Error(STAY_DATES_INVERTED);");
    expect(code(RAW("app/reservations/holdActions.ts")), "the action still parses the pair server-side")
      .toContain("parseStayDates");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · IT GOES AWAY WHEN THE STAY BECOMES VALID
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-F2 §3 — the refusal is not sticky", () => {
  it("EXECUTED: fixing either end clears the message and re-enables the button", () => {
    // Moving the stay LATER: the operator touches the check-in first and is refused.
    let s = addRow("2026-09-20", "2026-09-12");
    expect(s.message).toBe(STAY_DATES_INVERTED_HINT);
    expect(s.disabled).toBe(true);
    // …they do what the sentence says and move the OTHER end.
    s = addRow("2026-09-20", "2026-09-22");
    expect(s.message, "the reason is gone the moment the reason is gone").toBeNull();
    expect(s.disabled).toBe(false);

    // Moving the stay EARLIER: refused from the other side, cleared from the other side.
    s = addRow("2026-09-20", "2026-09-12");
    expect(s.message).toBe(STAY_DATES_INVERTED_HINT);
    s = addRow("2026-09-10", "2026-09-12");
    expect(s.message, "one sentence, true in both directions").toBeNull();
    expect(s.disabled).toBe(false);
  });

  it("EXECUTED: clearing a date clears the message too — a half stay is not an error", () => {
    expect(addRow("2026-09-20", "2026-09-12").message).toBe(STAY_DATES_INVERTED_HINT);
    expect(addRow("2026-09-20", "").message).toBeNull();
    expect(addRow("", "2026-09-12").message).toBeNull();
  });

  it("the render is conditional on the derived flag, so it cannot outlive it", () => {
    const block = code(addBlock(UI()));
    const at = block.indexOf("{addStayInverted && (");
    const p = block.slice(at, block.indexOf("</p>", at));
    // The sentence lives INSIDE the guard. A `<p>` rendered unconditionally with a conditional
    // className would look identical in a screenshot and never disappear from the DOM.
    expect(p).toContain("{STAY_DATES_INVERTED_HINT}");
    expect(p.startsWith("{addStayInverted && (")).toBe(true);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · A VALID ADD IS EXACTLY WHAT IT WAS
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-F2 §4 — the working path is untouched", () => {
  it("the add call, its arguments and its bare-thunk shape are unchanged", () => {
    const src = code(UI());
    expect(src).toContain("if (await wrap(() => addHold(r.id, { hotelName: hd.hotelName || \"Hotel\", rooms: got.rooms, roomType: hd.roomType, releaseDate: hd.releaseDate || null, checkIn: hd.checkIn || null, checkOut: hd.checkOut || null })");
    expect(src, "the clean-save line is still the only success sentence").toContain('if (kind === "saved") setMsg("Hold added.");');
  });

  it("the rooms refusal and the unconfirmed branch still behave as PR #116-#119 left them", () => {
    const src = code(UI());
    expect(src).toContain("const got = readRoomsInput(hd.rooms);");
    expect(src).toContain("if (got.problem !== null) return refuse(got.problem);");
    expect(src).toContain('if (kind === "unconfirmed") {');
  });

  it("the form still clears only on a landed write, never on a refusal", () => {
    const src = code(UI());
    const addHd = src.slice(src.indexOf("const addHd = async () =>"), src.indexOf("// \"Draft from the booking\""));
    const clears = (addHd.match(/setHd\(\{ hotelName: ""/g) ?? []).length;
    expect(`clears: ${clears}`, "exactly one reset, in the landed branch").toBe("clears: 1");
    expect(addHd.indexOf("setHd({ hotelName: \"\""))
      .toBeGreaterThan(addHd.indexOf("} else {"));
  });

  it("the two date inputs still write straight to state and are not fenced by the other date", () => {
    const block = addBlock(UI());
    for (const field of ["checkIn", "checkOut"] as const) {
      const at = block.indexOf(`aria-label="New hold ${field === "checkIn" ? "check-in" : "check-out"}"`);
      expect(at, `${field} input must still exist`).toBeGreaterThan(-1);
      const el = block.slice(at, block.indexOf("/>", at));
      expect(el).toContain(`setHd({ ...hd, ${field}: e.target.value })`);
      // DR-1 / PR #123: a `min`/`max` fence blocks the edit silently, which is the defect that
      // whole slice removed. It must not creep back in as a "fix" for this one.
      expect(`${field} fenced: ${/\bmin=|\bmax=/.test(el)}`).toBe(`${field} fenced: false`);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · THE TWO FAILURE MODES THIS SLICE EXISTS TO FORBID
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-F2 §5 — no silent grey button, no raw technical text", () => {
  it("the add row is never disabled for an inverted stay WITHOUT saying so", () => {
    // The defect, stated as an invariant: `addStayInverted` may not appear in the button's
    // disabled expression unless the same flag also renders a sentence in the same block.
    const block = code(addBlock(UI()));
    const disablesOnIt = /disabled=\{[^}]*addStayInverted[^}]*\}/.test(block);
    const explainsIt = block.includes("{addStayInverted && (") && block.includes("{STAY_DATES_INVERTED_HINT}");
    expect(`disables=${disablesOnIt} explains=${explainsIt}`).toBe("disables=true explains=true");
  });

  it("EXECUTED: there is no state in which the row refuses and stays silent", () => {
    const pairs: ReadonlyArray<readonly [string, string]> = [
      ["2026-09-12", "2026-09-10"], ["2026-09-10", "2026-09-12"], ["2026-09-10", "2026-09-10"],
      ["", "2026-09-10"], ["2026-09-10", ""], ["", ""], ["not-a-date", "2026-09-10"],
    ];
    for (const [ci, co] of pairs) {
      const s = addRow(ci, co);
      // Disabled BECAUSE of the dates ⇒ a message. (Disabled for the other two reasons — busy, no
      // hotel — is a different question and is not this slice's to answer.)
      const silentRefusal = s.addStayInverted && s.message === null;
      expect(`${ci}/${co} silent: ${silentRefusal}`).toBe(`${ci}/${co} silent: false`);
    }
  });

  it("nothing technical leaks into the add block — no digest, no SQLSTATE, no column names", () => {
    const block = addBlock(UI());
    for (const leak of [
      "digest", "SQLSTATE", "23514", "check_out", "check_in", "reservation_hold",
      "An error occurred in the Server Components render", "PGRST", "constraint",
    ]) {
      expect(`${leak}: ${block.includes(leak)}`).toBe(`${leak}: false`);
    }
  });

  it("nothing invisible was smuggled into the block", () => {
    const offenders = [...addBlock(UI())].filter((ch) =>
      /[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(ch) && ch !== "\n" && ch !== "\r" && ch !== "\t");
    expect(offenders.map((c) => c.codePointAt(0)?.toString(16)).join(",")).toBe("");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · SCOPE — THIS SLICE IS UI FEEDBACK AND NOTHING ELSE
   ────────────────────────────────────────────────────────────────────────── */
describe("PFR-F2 §6 — scope", () => {
  it("the row editor's own refusal is what PR #123 shipped, judged against the live boxes", () => {
    // HHR-01 RESTATED — "byte-for-byte" was the wording; the refusal ITSELF is byte-for-byte
    // (same guard, same authored sentence, same restore of the stored value). What moved is which
    // OTHER date it is judged against: the value the server last sent (`h.check_out` /
    // `h.check_in`) has already gone stale by the time the second half of a stay is blurred, so a
    // pair retyped in one pass slipped through and was refused only by the server — as a digest.
    // It now reads the sibling BOX; see currentStayValue, executed in holdRowActionsHhr01.
    // PFR-HH2 RESTATED — the row editor's refusal is exactly what PR #123 shipped; it simply is
    // no longer written inside the input tag. PFR-HH2 named each date commit so that Tab could
    // reach it (Tab walks between a date input's segments instead of blurring it, so on Tab the
    // guard never ran and neither did the write). This slices the two commit BODIES instead, which
    // is the same code the two tags now call — and asserts that they really do call it.
    //
    // PFR-HH2 ADDENDUM (option B) RESTATED AGAIN, because the second half of that sentence was
    // wrong. The first push had Tab CALL the commit; review showed a segmented date box reads
    // back a complete, unchosen value mid-edit, so a key-time call could refuse a pair the
    // operator was still typing. Tab now MOVES FOCUS, the box blurs for real, and this same
    // guard runs from the same single blur — so the claim below is what it always was: the two
    // tags reach this refusal, and they reach it through `onBlur`. What Tab does to make that
    // blur happen is `commitOnKey`'s business and is pinned in holdDateTabSavePfrHh2.
    const src = code(UI());
    const commit = (name: string) => {
      const i = src.indexOf(`const ${name} = (`);
      expect(i, `${name} must exist`).toBeGreaterThan(0);
      return src.slice(i, src.indexOf("\n                      };", i));
    };
    const ci = commit("commitCheckIn");
    const co = commit("commitCheckOut");
    expect(ci).toContain("if (stayDatesInverted(v, liveStayOut(h))) {");
    expect(co).toContain("if (stayDatesInverted(liveStayIn(h), v)) {");
    for (const tag of [ci, co]) {
      expect(tag).toContain("return refuse(STAY_DATES_INVERTED_HINT);");
    }
    for (const [label, fn] of [["check-in", "commitCheckIn"], ["check-out", "commitCheckOut"]] as const) {
      const at = src.indexOf(`aria-label="Hold ${label}"`);
      const tag = src.slice(at, src.indexOf("/>", at));
      expect(tag, `the ${label} box commits through ${fn} on blur`).toContain(`onBlur={(e) => ${fn}(e)}`);
      expect(tag, `…and Tab reaches it by leaving the box, not by calling it`)
        .toContain("onKeyDown={commitOnKey}");
    }
  });

  it("the release-deadline derivation and its anchor rule are untouched", () => {
    const g = code(RAW("lib/reservation/holdGuards.ts"));
    expect(g).toContain("export function createReleaseAnchor(");
    expect(g).toContain('return canHoldAction(role, "extend") ? (checkIn ?? null) : null;');
    expect(g).toContain("export const HOLD_DEFAULT_RELEASE_LEAD_DAYS = 30;");
  });

  it("no server action, guard module or migration was touched to achieve this", () => {
    // The fix is one derived boolean and one paragraph in the client. If the fix had needed the
    // server, that would be a different slice with a different risk profile — so say it here.
    const g = RAW("lib/reservation/holdGuards.ts");
    expect(g, "the guard module must not learn about the add row").not.toContain("addStayInverted");
    expect(RAW("app/reservations/holdActions.ts")).not.toContain("addStayInverted");
  });

  it("hold seeding, confirm/release/cancel and the option board are not in this diff", () => {
    const src = code(UI());
    for (const untouched of ["createDefaultHolds", "releaseHold", "cancelHold"]) {
      expect(`${untouched} still referenced: ${src.includes(untouched)}`)
        .toBe(`${untouched} still referenced: true`);
    }
    // The deadline recompute lives on the SERVER, not on this screen — asserting it here would
    // have been a pin on a symbol the client never had. It is checked where it actually is.
    expect(code(RAW("app/reservations/holdActions.ts"))).toContain("recomputeOptionRelease");
  });
});
