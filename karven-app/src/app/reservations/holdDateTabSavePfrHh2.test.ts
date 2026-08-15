// PFR-HH2 — A DATE CELL THAT TAB COULD NOT SAVE. Option B, after review.
//
// THE DEFECT, from a manual foreground repro on R-260814-B2F4 (supervisor, real mouse and real
// keyboard): edit a Hotel Holds date, press Tab, and nothing happens at all — no request, no
// message, no cell mark — while the typed date sits in the box looking committed. The same edit
// saves correctly when the operator clicks away instead. Text, number and select cells in the same
// row save on Tab.
//
// THE CAUSE, from the source: the three date cells commit from `onBlur` only (plus Enter, which
// commits BY blurring). A browser `<input type="date">` is not one field — it is a composite of
// day, month and year segments, and Tab walks BETWEEN those segments before it leaves the control.
// So the first Tab fires no blur, and the only save path never runs. Text and number inputs have
// no segments, which is exactly why they were unaffected.
//
// THE FIRST FIX WAS WRONG, AND THE REVIEW CAUGHT IT. PR #150 as first pushed committed on the Tab
// KEY, guarded only against an empty box. Chromium exposes the WHOLE value of a segmented box the
// moment one segment changes: over a stored `2026-09-10`, editing the month makes a complete and
// perfectly valid `2026-10-10` readable at once. A key-time write therefore records a date the
// operator never chose — and can fire a stay-inversion refusal, and put the old value back, while
// they are still typing. No emptiness guard can see that, because nothing about the value is
// empty. That finding is accepted in full; the key-time write is gone, and so are the two helpers
// that existed only to prop it up (`tabMayCommit`, and the committed-value map).
//
// THE FIX THAT SHIPPED — the owner's decision, option B. In KARVEN grid editing Tab means "I am
// done with this cell, take me to the next FIELD", not "move my caret one date segment right". So
// the date cells take Tab back from the browser and MOVE FOCUS. Nothing writes from a key event.
// Focus leaves the box, the box blurs for real, and the one commit that already existed runs once
// — with the value that stood in the field when the operator left it, which is their answer.
//
// WHAT THIS BUYS BACK. Clearing a date works again on every door (option A had to forbid it on
// Tab). There is no second write path, so there is nothing to de-duplicate. And no guard has to
// try to tell a finished date from an unfinished one — focus answers that, and focus is the only
// thing that actually knows.
//
// HOW IT IS TESTED HERE. The pure decisions are EXECUTED (`isSaveKey`, `isTabKey`, `nextTabStop`
// — the last one more fully in lib/ui/tabStop.test.ts). The screen is a "use client" file no
// runner can import, so its wiring is pinned as source. Between the two sits §4: a replay of the
// Chromium keystroke traces the review named, driven by the real predicates.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isSaveKey, isTabKey } from "../../lib/reservation/rowSaveState";
import { nextTabStop } from "../../lib/ui/tabStop";
import { stayDatesInverted, STAY_DATES_INVERTED_HINT } from "../../lib/reservation/holdGuards";
import { currentStayValue } from "../../lib/reservation/holdStay";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
/** REC-1 (PR #147) — normalised at the source: a Windows working tree is CRLF while the repository
 *  stores LF, so a needle spanning a line break would pass in CI and fail on the owner's machine. */
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8").split(/\r?\n/).join("\n");
const code = (s: string) =>
  s.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const SCREEN = "app/reservations/[id]/ReservationDetailClient.tsx";
const UI = () => code(RAW(SCREEN));

/** One arrow function's body, bounded by its OWN closing brace at a known indent, so an assertion
 *  about one function can never be satisfied by the next one along. */
const arrowBody = (src: string, name: string, closer: string): string => {
  const i = src.indexOf(`const ${name} = (`);
  expect(i, `${name} must exist`).toBeGreaterThan(0);
  const end = src.indexOf(`\n${closer}};`, i);
  expect(end, `${name} must be bounded`).toBeGreaterThan(i);
  return src.slice(i, end);
};
/** The three date commits live inside the hold row's `.map`, at 22 spaces. */
const commitBody = (src: string, name: string) => arrowBody(src, name, " ".repeat(22));
/** The two component-level handlers live at 2 spaces. */
const handlerBody = (src: string, name: string) => arrowBody(src, name, "  ");
/** The whole `<input …/>` tag carrying a given aria-label. */
const inputTag = (src: string, label: string): string => {
  const i = src.indexOf(`aria-label="${label}"`);
  expect(i, `${label} must exist`).toBeGreaterThan(0);
  return src.slice(src.lastIndexOf("<input", i), src.indexOf("/>", i) + 2);
};

const DATES = [
  { label: "Hold release date", fn: "commitRelease", field: "release_date" },
  { label: "Hold check-in", fn: "commitCheckIn", field: "check_in" },
  { label: "Hold check-out", fn: "commitCheckOut", field: "check_out" },
] as const;

describe("§0 the scans are not vacuous", () => {
  it("the component loads and every region really is what it claims", () => {
    expect(RAW(SCREEN)).toMatch(/^\s*["']use client["']/);
    for (const d of DATES) {
      expect(commitBody(UI(), d.fn).length, `${d.fn} body is not empty`).toBeGreaterThan(200);
      expect(inputTag(UI(), d.label)).toContain('type="date"');
    }
    expect(handlerBody(UI(), "commitOnKey").length, "the key handler is not empty").toBeGreaterThan(120);
    expect(handlerBody(UI(), "dateTabTarget").length, "the stop finder is not empty").toBeGreaterThan(120);
    // Each commit really is its own: none of them mentions another's column.
    expect(commitBody(UI(), "commitRelease")).not.toContain("check_in");
    expect(commitBody(UI(), "commitCheckIn")).not.toContain("release_date");
  });

  it("the comment stripper really strips, or every 'does not say X' below is a lie", () => {
    // A `/** … */` doc comment…
    expect(RAW(SCREEN)).toContain("IT MUST NOT COMMIT HERE, and this is the whole review finding.");
    expect(UI(), "…survives only in the raw file").not.toContain("IT MUST NOT COMMIT HERE");
    // …and a `{/* … */}` JSX comment, which is a different branch of the stripper.
    expect(RAW(SCREEN)).toContain("HHR-01 — A DEAD BOX IS NOT A REFUSAL.");
    expect(UI(), "…and so does the JSX one").not.toContain("A DEAD BOX IS NOT A REFUSAL");
  });

  it("the helpers option A needed are GONE from the product, not merely unused", () => {
    // They were invented to make a key-time write survivable. There is no key-time write, so
    // leaving them behind would leave a loaded gun in a shared module.
    const rowState = RAW("lib/reservation/rowSaveState.ts");
    for (const dead of ["tabMayCommit", "isTabCommitKey", "CommittedMap",
      "rememberCommitted", "alreadyCommitted", "forgetCommitted"])
      expect(rowState, `${dead} must not survive anywhere in the shared module`).not.toContain(dead);
    for (const dead of ["tabMayCommit", "isTabCommitKey", "rememberSent", "sentAlready", "committed.current"])
      expect(RAW(SCREEN), `${dead} must not survive on the screen`).not.toContain(dead);
  });
});

describe("§1 the two key rules, EXECUTED", () => {
  it("Enter commits by blurring; Tab moves focus; and the two can never be the same key", () => {
    expect(isSaveKey("Enter")).toBe(true);
    expect(isTabKey("Tab")).toBe(true);
    // Disjoint by construction: if one key took both doors, Enter would move focus AND commit,
    // and the operator would land two cells away from where they were typing.
    expect(isSaveKey("Tab")).toBe(false);
    expect(isTabKey("Enter")).toBe(false);
  });

  it("every other key is ignored by both — a walk across a row still writes nothing", () => {
    for (const k of ["a", "1", " ", "ArrowRight", "ArrowUp", "ArrowDown", "Escape", "Shift",
      "Home", "End", "PageDown", "Backspace", "Delete", "F2", "Enter ", "", null, undefined,
      9, 13, "tab", "TAB", "enter"]) {
      expect(isSaveKey(k), `${String(k)} must not commit`).toBe(false);
      expect(isTabKey(k), `${String(k)} must not take Tab's path`).toBe(false);
    }
  });

  it("Shift+Tab is the SAME key, so the predicate must not try to tell them apart", () => {
    // The modifier lives on the event, not in the key name. `isTabKey` seeing only the name is
    // what makes backwards navigation work through the one path instead of a forgotten branch.
    expect(isTabKey("Tab")).toBe(true);
    expect(isTabKey("ShiftTab"), "there is no such key name").toBe(false);
  });
});

describe("§2 the three date cells have exactly ONE door, and it is the real blur", () => {
  it("each box calls its named commit from onBlur, and nowhere else on the screen", () => {
    const u = UI();
    for (const d of DATES) {
      const tag = inputTag(u, d.label);
      expect(tag, `${d.label} commits on blur`).toContain(`onBlur={(e) => ${d.fn}(e)}`);
      expect(tag, `${d.label} hands its keys to the shared date handler`).toContain("onKeyDown={commitOnKey}");
      // THE ONE-DOOR PIN. `const ${fn} = (` has a space before its parenthesis, so this counts
      // CALLS only. Exactly one means the blur is the only way in — no key path, no timer, no
      // second wiring that could drift from this one.
      const calls = (u.match(new RegExp(`\\b${d.fn}\\(`, "g")) ?? []).length;
      expect(calls, `${d.fn} must be called from exactly one place`).toBe(1);
      expect(tag, `${d.label} must not save on every keystroke`).not.toContain("onChange=");
      expect(tag, `${d.label} stays uncontrolled`).toContain("defaultValue=");
      expect(tag, `${d.label} must not become controlled`).not.toMatch(/\svalue=\{/);
    }
  });

  it("each commit takes a plain blur event and nothing else — option A's `via` flag is gone", () => {
    const u = UI();
    for (const d of DATES) {
      expect(u, `${d.fn} takes one parameter, the event`)
        .toContain(`const ${d.fn} = (e: { target: HTMLInputElement }) => {`);
      const b = commitBody(u, d.fn);
      expect(b, "no door flag, because there is only one door").not.toContain("via");
      expect(b, "and nothing may try to judge whether a date is finished").not.toContain("tabMayCommit");
    }
  });

  it("an untouched cell still costs nothing, and the write itself is unchanged", () => {
    for (const d of DATES) {
      const b = commitBody(UI(), d.fn);
      expect(b, `${d.fn} returns early when nothing changed`)
        .toMatch(new RegExp(`if \\(v === \\(h\\.${d.field} \\?\\? null\\)\\) return;`));
      expect(b, `${d.fn} keys by hold id and field, never by row position`).toContain(`hKey("${d.field}")`);
      expect(b, `${d.fn} must not index rows`).not.toMatch(/holds\[\s*\w+\s*\]|\bidx\b|\bindex\b/);
      expect(b).toContain(`holdCell(hKey("${d.field}"), e.target, h.${d.field} ?? "", () => updateHold(h.id, r.id, { ${d.field}: v }))`);
      expect(b, "and no commit talks to the database itself").not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
    }
  });
});

describe("§3 the key handler MOVES FOCUS and cannot write, by construction", () => {
  const K = () => handlerBody(UI(), "commitOnKey");

  it("Enter is untouched: it still commits by BLURRING, so there is no second write path", () => {
    expect(K()).toMatch(/if \(isSaveKey\(ev\.key\)\) \{ ev\.currentTarget\.blur\(\); return; \}/);
  });

  it("Tab asks where to go, and goes there", () => {
    const k = K();
    expect(k, "every other key is left to the browser").toMatch(/if \(!isTabKey\(ev\.key\)\) return;/);
    expect(k, "Shift+Tab travels the same path").toMatch(/const to = dateTabTarget\(ev\.currentTarget, ev\.shiftKey\);/);
    expect(k).toMatch(/ev\.preventDefault\(\);/);
    expect(k).toMatch(/to\.focus\(\);/);
    // Tab must NOT blur: blur() inside a Tab keydown drops focus to the body, and the browser's
    // sequential navigation then restarts from the top of the page.
    expect(k.slice(k.indexOf("isTabKey")), "the Tab branch must not blur").not.toContain("blur()");
  });

  it("IT NEVER PREVENTS THE DEFAULT WITHOUT A DESTINATION — the accessibility rule", () => {
    const k = K();
    expect(k, "no destination, no interference").toMatch(/if \(!to\) return;/);
    expect(k.indexOf("if (!to) return;"), "the refusal is checked BEFORE anything is prevented")
      .toBeLessThan(k.indexOf("ev.preventDefault()"));
    expect(k.indexOf("ev.preventDefault()"), "and focus moves only after the default is stopped")
      .toBeLessThan(k.indexOf("to.focus()"));
  });

  it("NOTHING IN IT CAN WRITE — it does not even read the value", () => {
    const k = K();
    for (const forbidden of ["commitCheckIn", "commitCheckOut", "commitRelease", "holdCell(",
      "optCell(", "updateHold(", "cellSettle(", "refuse(", "cellSaving("])
      expect(k, `commitOnKey must not reach ${forbidden}`).not.toContain(forbidden);
    // The strongest form of the review's finding: a handler that never reads a date cannot record
    // an intermediate one. `2026-10-10` is unreachable from here because no value is.
    expect(k, "it must not read the box's value at all").not.toMatch(/\.value\b/);
  });
});

describe("§3b where the next stop comes from", () => {
  const T = () => handlerBody(UI(), "dateTabTarget");

  it("the decision is delegated to the pure module, and the selector is not re-invented here", () => {
    expect(UI(), "imported, so one list serves the screen and its test")
      .toContain('import { TAB_STOP_SELECTOR, nextTabStop } from "@/lib/ui/tabStop";');
    const t = T();
    expect(t).toContain("document.querySelectorAll<HTMLElement>(TAB_STOP_SELECTOR)");
    expect(t, "the ordering question is answered by the pure function")
      .toMatch(/return nextTabStop\(stops, from, backwards\);/);
    expect(t, "no hand-rolled wrap-around may creep in here").not.toMatch(/%|\.length - 1|\[0\]/);
  });

  it("it only ever offers a stop a keyboard user could really have reached", () => {
    const t = T();
    expect(t, "a disabled control is not a stop").toContain('!n.hasAttribute("disabled")');
    expect(t, "and neither is one taken out of the order").toContain("n.tabIndex >= 0");
    // `offsetParent === null` is the cheap read for "not rendered": a collapsed row, a hidden
    // panel. Sending focus into one is the classic keyboard trap — focus disappears and the
    // operator cannot see where they are.
    expect(t, "and neither is one nobody can see").toContain("n.offsetParent !== null");
  });

  it("it is safe on the server, where there is no document to query", () => {
    const t = T();
    expect(t).toContain('if (typeof document === "undefined") return null;');
    expect(t.indexOf('typeof document === "undefined"'), "the guard comes first")
      .toBeLessThan(t.indexOf("document.querySelectorAll"));
  });

  it("finding the next stop is a READ — it writes nothing and changes nothing", () => {
    const t = T();
    for (const forbidden of ["holdCell(", "updateHold(", "cellSettle(", "refuse(", ".focus(", "preventDefault"])
      expect(t, `dateTabTarget must not ${forbidden}`).not.toContain(forbidden);
  });
});

/* ============================================================================================
   §4 THE KEYSTROKE TRACES, REPLAYED.
   ============================================================================================
   The screen cannot be imported, but its BEHAVIOUR can be replayed, and that is what the review
   asked for: not "does the code contain the right words" but "what does Chromium end up writing".
   So the model below is the browser plus React's wiring for one hold row, and everything that
   makes a decision inside it is the REAL exported function — `isSaveKey`, `isTabKey`,
   `nextTabStop`, `stayDatesInverted`, `currentStayValue`. Only the plumbing is modelled:
     · a segmented date box exposes its WHOLE value the instant one segment changes (this is the
       Chromium behaviour the review found, and the reason option A was wrong);
     · moving focus fires the old box's blur, after activeElement has already moved;
     · `commitOnKey` is transcribed from the source, whose exact shape §3 pins line by line;
     · the three commits are transcribed from the source, whose exact shape §2 pins.
   The transcription is the model's one weak joint, which is precisely why §2 and §3 read the real
   file: if the screen ever stops matching what is replayed here, those pins fail first.
   ============================================================================================ */

type Field = "check_in" | "check_out" | "release_date";
type Stored = Record<Field, string | null>;

const ROW: readonly string[] = ["btn-before", "check_in", "check_out", "release_date", "btn-after"];

function replay(stored: Stored, order: readonly string[] = ROW) {
  const box: Record<Field, { value: string }> = {
    check_in: { value: stored.check_in ?? "" },
    check_out: { value: stored.check_out ?? "" },
    release_date: { value: stored.release_date ?? "" },
  };
  const isDate = (id: string | null): id is Field =>
    id === "check_in" || id === "check_out" || id === "release_date";
  const writes: { field: Field; value: string | null }[] = [];
  const refusals: string[] = [];
  let focused: string | null = null;
  let prevented = 0;

  /** `liveStayIn` / `liveStayOut` — the guard reads the SIBLING BOX, not the last server render. */
  const liveIn = () => currentStayValue(box.check_in.value, stored.check_in);
  const liveOut = () => currentStayValue(box.check_out.value, stored.check_out);

  /** The three named commits, transcribed. Reached only from a real blur. */
  const commit = (f: Field) => {
    const el = box[f];
    const v = el.value || null;
    if (v === (stored[f] ?? null)) return;
    if (f === "check_in" && stayDatesInverted(v, liveOut())) {
      el.value = stored.check_in ?? "";
      refusals.push(STAY_DATES_INVERTED_HINT);
      return;
    }
    if (f === "check_out" && stayDatesInverted(liveIn(), v)) {
      el.value = stored.check_out ?? "";
      refusals.push(STAY_DATES_INVERTED_HINT);
      return;
    }
    writes.push({ field: f, value: v });
  };

  /** Focus moves. activeElement changes first, THEN the old box blurs — which is what runs its
   *  onBlur commit. `null` is "focus left the row entirely" (a click elsewhere, or `blur()`). */
  const focus = (id: string | null) => {
    if (id === focused) return;
    const leaving = focused;
    focused = id;
    if (isDate(leaving)) commit(leaving);
  };

  /** The operator edits one segment. Chromium exposes the whole value at once; nothing reacts. */
  const type = (f: Field, value: string) => { box[f].value = value; };

  /** `commitOnKey`, transcribed. */
  const key = (k: string, shift = false) => {
    if (isSaveKey(k)) { focus(null); return; }
    if (!isTabKey(k)) return;
    const to = nextTabStop(order, focused as string, shift);
    if (!to) return;
    prevented += 1;
    focus(to);
  };

  return {
    writes, refusals, type, key, focus,
    at: () => focused,
    value: (f: Field) => box[f].value,
    prevented: () => prevented,
    values: () => writes.map((w) => w.value),
  };
}

describe("§4a the Chromium trace the review named — the intermediate date", () => {
  it("editing the month of a stored 2026-09-10 records NOTHING until focus leaves", () => {
    // Check-out sits in December so that every value in this trace is a VALID pair — the point
    // here is what gets written, not what gets refused. The inversion trace is §4b.
    const s = replay({ check_in: "2026-09-10", check_out: "2026-12-20", release_date: null });
    s.focus("check_in");
    // One segment edited. Chromium now reads back a complete, valid `2026-10-10` — the exact
    // value PR #150 as first pushed would have written on the very next Tab.
    s.type("check_in", "2026-10-10");
    expect(s.writes, "typing must never write").toHaveLength(0);
    expect(s.refusals, "and must never refuse").toHaveLength(0);
    // The operator carries on to the day segment they were actually heading for.
    s.type("check_in", "2026-10-25");
    s.key("Tab");
    expect(s.values(), "2026-10-10 was never the operator's answer and must never be stored")
      .not.toContain("2026-10-10");
    expect(s.writes, "one write, and it is the date they chose")
      .toEqual([{ field: "check_in", value: "2026-10-25" }]);
    expect(s.at(), "and Tab took them to the next FIELD, not the next segment").toBe("check_out");
    expect(s.prevented(), "which means the native segment walk was suppressed exactly once").toBe(1);
  });

  it("THE KEY DOES NOT WRITE — proved where Tab has nowhere to go", () => {
    // Release date is the last stop here. `nextTabStop` has no answer, so nothing is prevented and
    // focus does not move. If the Tab KEY still committed, this box would save anyway. It must not:
    // the only thing that commits is the box actually losing focus.
    const s = replay({ check_in: null, check_out: null, release_date: "2027-03-02" },
      ["btn-before", "check_in", "check_out", "release_date"]);
    s.focus("release_date");
    s.type("release_date", "2027-03-10");
    s.key("Tab");
    expect(s.prevented(), "no destination, so the browser is left entirely alone").toBe(0);
    expect(s.at(), "focus has not moved").toBe("release_date");
    expect(s.writes, "AND NOTHING WAS WRITTEN").toHaveLength(0);
    // …and the moment the operator really does leave, the one commit runs.
    s.focus(null);
    expect(s.writes).toEqual([{ field: "release_date", value: "2027-03-10" }]);
  });

  it("Tab pressed straight after one segment writes what stood in the box, ONCE", () => {
    // This is the boundary case, stated honestly. The operator pressed Tab, which in this grid
    // means "I am done with this cell", so `2026-10-10` is now their answer rather than a value
    // caught in passing — and it is written once, by the blur. Under option A the same keystroke
    // wrote at key time AND again later, because native Tab left them inside the box still typing.
    const s = replay({ check_in: "2026-09-10", check_out: "2026-12-20", release_date: null });
    s.focus("check_in");
    s.type("check_in", "2026-10-10");
    s.key("Tab");
    expect(s.writes).toEqual([{ field: "check_in", value: "2026-10-10" }]);
  });
});

describe("§4b the inversion trace — no refusal is fired at a half-finished edit", () => {
  it("a stay that reads backwards MID-EDIT says nothing and takes nothing back", () => {
    const s = replay({ check_in: "2026-09-10", check_out: "2026-09-12", release_date: null });
    s.focus("check_in");
    // Editing the month alone makes check-in land AFTER check-out. Option A would have run the
    // guard on this keystroke: a refusal on screen, and the operator's box reset under their
    // fingers, while they were still typing the date they meant.
    s.type("check_in", "2026-10-10");
    expect(s.refusals, "no refusal while the operator is still in the field").toHaveLength(0);
    expect(s.value("check_in"), "and their box is not snatched back to the stored date").toBe("2026-10-10");
    expect(s.writes).toHaveLength(0);
    // They finish the edit they intended.
    s.type("check_in", "2026-09-11");
    s.key("Tab");
    expect(s.refusals, "the finished pair is valid, so nothing is refused").toHaveLength(0);
    expect(s.writes).toEqual([{ field: "check_in", value: "2026-09-11" }]);
  });

  it("an inverted pair the operator actually LEAVES is still refused out loud, and put back", () => {
    const s = replay({ check_in: "2026-09-10", check_out: "2026-09-12", release_date: null });
    s.focus("check_in");
    s.type("check_in", "2026-10-10");
    s.key("Tab");
    expect(s.refusals, "the project's own sentence, not a digest").toEqual([STAY_DATES_INVERTED_HINT]);
    expect(s.writes, "and no write leaves the screen").toHaveLength(0);
    expect(s.value("check_in"), "the box shows what is actually stored").toBe("2026-09-10");
    // Focus still moved. The refusal is a message plus a restored box, not a trap: an operator
    // who has said "I am done with this cell" is not held in it.
    expect(s.at()).toBe("check_out");
  });

  it("the guard reads the sibling BOX, so a stay retyped in one pass is judged on screen", () => {
    // HHR-01's rule, unchanged. Move the whole stay later, far end first — this is the order the
    // refusal sentence tells the operator to use, and it must go through cleanly on Tab.
    const s = replay({ check_in: "2026-09-10", check_out: "2026-09-20", release_date: null });
    s.focus("check_out"); s.type("check_out", "2026-10-20"); s.key("Tab");
    s.focus("check_in"); s.type("check_in", "2026-10-10"); s.key("Tab");
    expect(s.refusals, "judged against the box, which already holds October").toHaveLength(0);
    expect(s.writes).toEqual([
      { field: "check_out", value: "2026-10-20" },
      { field: "check_in", value: "2026-10-10" },
    ]);
  });
});

describe("§4c every other door still behaves exactly as it did", () => {
  const STAY = { check_in: "2026-09-10", check_out: "2026-09-20", release_date: "2027-03-02" } as const;

  it("the mouse user is untouched: click away, one commit", () => {
    const s = replay({ ...STAY });
    s.focus("release_date");
    s.type("release_date", "2027-03-10");
    s.focus("btn-after");
    expect(s.writes).toEqual([{ field: "release_date", value: "2027-03-10" }]);
    expect(s.prevented(), "no key was pressed, so nothing was prevented").toBe(0);
  });

  it("Enter still commits by blurring, and exactly once", () => {
    const s = replay({ ...STAY });
    s.focus("check_out");
    s.type("check_out", "2026-09-22");
    s.key("Enter");
    expect(s.writes).toEqual([{ field: "check_out", value: "2026-09-22" }]);
    expect(s.at(), "Enter leaves the field, as it always has").toBeNull();
    expect(s.prevented(), "Enter does not steal the default").toBe(0);
  });

  it("Shift+Tab goes BACKWARDS and commits the same single time", () => {
    const s = replay({ ...STAY });
    s.focus("check_out");
    s.type("check_out", "2026-09-22");
    s.key("Tab", true);
    expect(s.at(), "the operator is in the field before this one").toBe("check_in");
    expect(s.writes).toEqual([{ field: "check_out", value: "2026-09-22" }]);
  });

  it("no key other than Enter and Tab does anything at all", () => {
    const s = replay({ ...STAY });
    s.focus("check_in");
    s.type("check_in", "2026-09-11");
    for (const k of ["ArrowRight", "ArrowUp", "Escape", "Home", "1", "Backspace", "Shift", "F2"]) s.key(k);
    expect(s.writes, "a walk inside the box writes nothing").toHaveLength(0);
    expect(s.at(), "and moves nothing").toBe("check_in");
    expect(s.prevented()).toBe(0);
  });
});

describe("§4d the capabilities option A had to withhold, and the one it had to invent", () => {
  it("clearing a date works on Tab again — it is an edit like any other", () => {
    // Option A could not allow this: with a key-time write it could not tell "the operator emptied
    // the field" from "the operator is halfway through typing a year", so it forbade the whole
    // case and clearing worked only by mouse. Focus knows the difference; the guard is not needed.
    const s = replay({ check_in: null, check_out: null, release_date: "2027-03-02" });
    s.focus("release_date");
    s.type("release_date", "");
    s.key("Tab");
    expect(s.writes, "an emptied date is written as NULL, deliberately")
      .toEqual([{ field: "release_date", value: null }]);
  });

  it("there is nothing to de-duplicate: one Tab is one blur is one write", () => {
    // Option A needed a committed-value map because its key-time write was followed by the real
    // blur sending the identical value again. With a single door that map has nothing to guard.
    const s = replay({ check_in: "2026-09-10", check_out: "2026-09-20", release_date: null });
    s.focus("check_in");
    s.type("check_in", "2026-09-11");
    s.key("Tab");
    s.focus("check_out");   // the browser's own focus bookkeeping, arriving where Tab already put it
    s.focus("check_out");   // and again — a no-op must stay a no-op
    expect(s.writes).toHaveLength(1);
  });

  it("tabbing THROUGH a cell nobody edited costs nothing", () => {
    const s = replay({ check_in: "2026-09-10", check_out: "2026-09-20", release_date: "2027-03-02" });
    s.focus("check_in"); s.key("Tab");
    s.key("Tab");
    s.key("Tab");
    expect(s.at(), "three cells crossed").toBe("btn-after");
    expect(s.writes, "and not one request").toHaveLength(0);
    expect(s.refusals).toHaveLength(0);
  });

  it("a refused edit can be retried with the SAME value, because nothing remembers it", () => {
    const s = replay({ check_in: "2026-09-10", check_out: "2026-09-12", release_date: null });
    s.focus("check_in"); s.type("check_in", "2026-10-10"); s.key("Tab");
    expect(s.refusals).toHaveLength(1);
    // The operator fixes the far end first, exactly as the sentence told them to, then retypes
    // the very same check-in. Option A's map made this the awkward case; here it is ordinary.
    s.focus("check_out"); s.type("check_out", "2026-10-20"); s.key("Tab");
    s.focus("check_in"); s.type("check_in", "2026-10-10"); s.key("Tab");
    expect(s.refusals, "no second refusal").toHaveLength(1);
    expect(s.writes).toEqual([
      { field: "check_out", value: "2026-10-20" },
      { field: "check_in", value: "2026-10-10" },
    ]);
  });
});

describe("§5 nothing else on this row moved", () => {
  it("the stay-date inversion guard survives on both stay cells, in the right order", () => {
    expect(commitBody(UI(), "commitCheckIn")).toContain("if (stayDatesInverted(v, liveStayOut(h))) {");
    expect(commitBody(UI(), "commitCheckOut")).toContain("if (stayDatesInverted(liveStayIn(h), v)) {");
    for (const fn of ["commitCheckIn", "commitCheckOut"]) {
      const b = commitBody(UI(), fn);
      expect(b, `${fn} refuses out loud`).toContain("return refuse(STAY_DATES_INVERTED_HINT);");
      expect(b, `${fn} puts the stored value back`).toMatch(/e\.target\.value = h\.check_(in|out) \?\? "";/);
      expect(b, `${fn} marks the cell Not saved`).toContain('"refused"');
      // The guard runs BEFORE the write, so an inverted pair never reaches the action.
      expect(b.indexOf("stayDatesInverted"), `${fn} guards before it writes`)
        .toBeLessThan(b.indexOf("holdCell("));
    }
  });

  it("release date is not a stay date, and the deadline derivation is untouched", () => {
    expect(commitBody(UI(), "commitRelease"), "the release cell has no stay guard")
      .not.toContain("stayDatesInverted");
    expect(inputTag(UI(), "Hold release date")).not.toContain('title="Check-out"');
    expect(UI(), "the derivation still comes from the pure module").toContain("deriveOptionRelease(");
  });

  it("the non-date cells still commit exactly as they did — Tab already blurred them", () => {
    const u = UI();
    for (const label of ["Hotel name", "Rooms held"]) {
      const tag = inputTag(u, label);
      expect(tag, `${label} keeps the shared Enter handler`).toContain("onKeyDown={saveOnEnter}");
      expect(tag, `${label} keeps its inline blur commit`).toContain("onBlur={(e) => {");
      expect(tag, `${label} must not have grown a Tab path it does not need`).not.toContain("commitOnKey");
    }
    // A segmentless box already blurs on Tab, so taking Tab back from it would be a change with
    // no defect behind it — and one that could only make its focus order worse.
    expect((u.match(/onKeyDown=\{commitOnKey\}/g) ?? []).length,
      "exactly the three date boxes take Tab back").toBe(3);
    expect(u, "the room-type select still commits on change").toContain('aria-label="Hold room type"');
  });
});

describe("§6 no raw technical text can reach the operator from any of this", () => {
  it("the screen cannot render a database or framework word", () => {
    const u = UI();
    for (const bad of ["digest", "Application error", "PGRST", "42501", "permission denied",
      "row-level", "violates", "constraint", "foreign key", "TypeError", "Failed to fetch"])
      expect(u, `the screen must not be able to render "${bad}"`).not.toContain(bad);
  });

  it("and this slice's own code reads no error at all", () => {
    // `.message` is scoped to what THIS slice owns rather than banned screen-wide. The money paths
    // on this page read a sanitised sentence deliberately and under their own audited rule (see
    // lib/reservation/reservationWriteOutcome); a blanket ban here would either fail on their
    // legitimate code or, worse, be quietly weakened later to let it pass.
    const u = UI();
    const mine = [...DATES.map((d) => commitBody(u, d.fn)),
      handlerBody(u, "commitOnKey"), handlerBody(u, "dateTabTarget")];
    for (const b of mine) {
      expect(b, "must not bind a caught error").not.toMatch(/catch\s*\(/);
      expect(b, "must not read a message off anything").not.toContain(".message");
      expect(b, "must not stringify an error").not.toContain("String(e)");
    }
  });
});
