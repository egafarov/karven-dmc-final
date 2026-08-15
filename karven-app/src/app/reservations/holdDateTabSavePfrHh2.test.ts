// PFR-HH2 — A DATE CELL THAT TAB COULD NOT SAVE.
//
// THE DEFECT, from a manual foreground repro on R-260814-B2F4 (supervisor, real mouse and real
// keyboard): edit a Hotel Holds date, press Tab, and nothing happens at all — no request, no
// message, no cell mark — while the typed date sits in the box looking committed. The same edit
// saves correctly when the operator clicks away instead. Text, number and select cells in the same
// row save on Tab.
//
// THE CAUSE, from the source: the three date cells commit from `onBlur` only (plus Enter, which
// commits BY blurring). A browser `<input type="date">` is not one field — it is a composite of
// day / month / year segments, and Tab walks BETWEEN those segments before it leaves the control.
// So the first Tab fires no blur, and the only save path never runs. Text and number inputs have
// no segments, which is exactly why they were unaffected.
//
// THE FIX: each date cell's commit is now a NAMED function reached from both doors — the same
// `onBlur` as before, and a new Tab path in `commitOnKey`. Tab commits IN PLACE and never blurs,
// because blurring inside a Tab keydown drops focus to the body and the browser then tabs from the
// top of the page.
//
// TWO SAFETY RULES THAT ARE NOT DECORATION:
//   · `tabMayCommit` — a half-typed date reads as the EMPTY STRING and Tab fires mid-typing, so a
//     Tab commit may never turn a stored date into NULL. That would be data loss worse than the
//     dropped save. Clearing a date still works by mouse click-away and by Enter.
//   · `alreadyCommitted` — the Tab commit runs while focus is still inside the box, so the real
//     blur arrives later and would send the identical value again.
//
// The helpers are EXECUTED here. The screen is a "use client" file no runner can import, so its
// wiring is pinned as source.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  isSaveKey, isTabCommitKey, tabMayCommit, cellKey,
  rememberCommitted, alreadyCommitted, forgetCommitted, type CommittedMap,
} from "../../lib/reservation/rowSaveState";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
/** REC-1 (PR #147) — normalised at the source: a Windows working tree is CRLF while the repository
 *  stores LF, so a needle spanning a line break would pass in CI and fail on the owner's machine. */
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8").split(/\r?\n/).join("\n");
const code = (s: string) =>
  s.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const UI = () => code(RAW("app/reservations/[id]/ReservationDetailClient.tsx"));

/** One named date commit's body, bounded by its own closing `};`, so an assertion about ONE
 *  commit cannot be satisfied by the next one along. */
const commitBody = (src: string, name: string): string => {
  const i = src.indexOf(`const ${name} = (`);
  expect(i, `${name} must exist`).toBeGreaterThan(0);
  const end = src.indexOf("\n                      };", i);
  expect(end, `${name} must be bounded`).toBeGreaterThan(i);
  return src.slice(i, end);
};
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
    expect(RAW("app/reservations/[id]/ReservationDetailClient.tsx")).toMatch(/^\s*["']use client["']/);
    for (const d of DATES) {
      expect(commitBody(UI(), d.fn).length, `${d.fn} body is not empty`).toBeGreaterThan(300);
      expect(inputTag(UI(), d.label)).toContain('type="date"');
    }
    // Each commit really is its own: none of them mentions another's column.
    expect(commitBody(UI(), "commitRelease")).not.toContain("check_in");
    expect(commitBody(UI(), "commitCheckIn")).not.toContain("release_date");
    // The comment stripper must really strip, or every "does not say X" below is a lie.
    expect(RAW("app/reservations/[id]/ReservationDetailClient.tsx")).toContain("day / month / year");
    expect(UI(), "…only inside a comment").not.toContain("day / month / year");
  });
});

describe("§1 the pure key rules, EXECUTED", () => {
  it("Enter is still the only key that commits by blurring, and Tab is the only one that does not", () => {
    expect(isSaveKey("Enter")).toBe(true);
    expect(isTabCommitKey("Tab")).toBe(true);
    // The two are disjoint: a key must never take both doors, or Enter would commit twice.
    expect(isSaveKey("Tab")).toBe(false);
    expect(isTabCommitKey("Enter")).toBe(false);
    // A keyboard walk that is not leaving the field still writes nothing.
    for (const k of ["a", " ", "ArrowRight", "ArrowDown", "Escape", "Shift", "Home", "PageDown",
      "Backspace", "Delete", "F2", "", null, undefined, 9, "tab", "TAB"]) {
      expect(isSaveKey(k), `${String(k)} must not commit`).toBe(false);
      expect(isTabCommitKey(k), `${String(k)} must not commit`).toBe(false);
    }
  });

  it("TAB MUST NEVER TURN A STORED DATE INTO NOTHING — the data-loss rule", () => {
    // A complete date always goes.
    expect(tabMayCommit("2027-03-10", "2027-03-02")).toBe(true);
    expect(tabMayCommit("2027-03-10", null)).toBe(true);
    expect(tabMayCommit("2027-03-10", "")).toBe(true);
    // An EMPTY box over a stored date does NOT: mid-typing and deliberate clearing are the same
    // string, and only one of them may be believed on a key that fires halfway through a year.
    expect(tabMayCommit("", "2027-03-02")).toBe(false);
    expect(tabMayCommit("   ", "2027-03-02")).toBe(false);
    expect(tabMayCommit(null, "2027-03-02")).toBe(false);
    expect(tabMayCommit(undefined, "2027-03-02")).toBe(false);
    // An empty box over an ALREADY empty date is harmless — nothing can be lost.
    for (const stored of ["", null, undefined, "  "])
      expect(tabMayCommit("", stored), String(stored)).toBe(true);
  });
});

describe("§2 the double-submit guard, EXECUTED", () => {
  const KEY = cellKey("hold-1", "release_date");

  it("the same value is sent once; a DIFFERENT value always goes", () => {
    let m: CommittedMap = {};
    expect(alreadyCommitted(m, KEY, "2027-03-10"), "nothing sent yet").toBe(false);
    m = rememberCommitted(m, KEY, "2027-03-10");
    expect(alreadyCommitted(m, KEY, "2027-03-10"), "the blur after the Tab must not resend").toBe(true);
    expect(alreadyCommitted(m, KEY, "2027-03-11"), "a corrected date must still go").toBe(false);
  });

  it("it is keyed by hold id AND field — never by row position", () => {
    let m: CommittedMap = {};
    m = rememberCommitted(m, cellKey("hold-1", "release_date"), "2027-03-10");
    // Same value, same field, DIFFERENT hold: must not be swallowed.
    expect(alreadyCommitted(m, cellKey("hold-2", "release_date"), "2027-03-10")).toBe(false);
    // Same value, same hold, DIFFERENT field: must not be swallowed either.
    expect(alreadyCommitted(m, cellKey("hold-1", "check_in"), "2027-03-10")).toBe(false);
    // And a positional key is a different key, which is the whole point of using ids.
    expect(alreadyCommitted(m, cellKey(0, "release_date"), "2027-03-10")).toBe(false);
  });

  it("returning to the cell forgets it, so a refusal can be retried with the SAME value", () => {
    let m: CommittedMap = {};
    m = rememberCommitted(m, KEY, "2027-03-10");
    expect(alreadyCommitted(m, KEY, "2027-03-10")).toBe(true);
    m = forgetCommitted(m, KEY);
    expect(alreadyCommitted(m, KEY, "2027-03-10"), "the retry must not be swallowed").toBe(false);
    // Forgetting a key nobody remembered is a no-op that returns the SAME map, so React state and
    // refs are not churned by every focus on an untouched cell.
    const same: CommittedMap = { [KEY]: "x" };
    expect(forgetCommitted(same, cellKey("other", "f"))).toBe(same);
  });

  it("nothing is mutated — every helper returns a new map", () => {
    const before: CommittedMap = Object.freeze({ [KEY]: "2027-03-10" });
    const after = rememberCommitted(before, KEY, "2027-03-11");
    expect(before[KEY], "the original is untouched").toBe("2027-03-10");
    expect(after[KEY]).toBe("2027-03-11");
    expect(forgetCommitted(before, KEY)).not.toBe(before);
    expect(before[KEY]).toBe("2027-03-10");
  });
});

describe("§3 all three date cells commit on Tab — and still on blur and Enter", () => {
  it("EVERY editable date box reaches its commit through BOTH doors", () => {
    for (const d of DATES) {
      const tag = inputTag(UI(), d.label);
      expect(tag, `${d.label} still commits on blur`).toContain(`onBlur={(e) => ${d.fn}(e)}`);
      expect(tag, `${d.label} now commits on Tab`)
        .toContain(`onKeyDown={(e) => commitOnKey(e, () => ${d.fn}({ target: e.currentTarget }, "tab"))}`);
      expect(tag, `${d.label} must not save on every keystroke`).not.toContain("onChange=");
      expect(tag, `${d.label} stays uncontrolled`).toContain("defaultValue=");
      expect(tag, `${d.label} must not become controlled`).not.toMatch(/\svalue=\{/);
    }
  });

  it("Tab commits IN PLACE and never blurs — focus order is left alone", () => {
    const at = UI().indexOf("const commitOnKey = (");
    expect(at, "commitOnKey must exist").toBeGreaterThan(0);
    const body = UI().slice(at, at + 320);
    expect(body).toMatch(/if \(isSaveKey\(ev\.key\)\) \{ ev\.currentTarget\.blur\(\); return; \}/);
    expect(body).toMatch(/if \(isTabCommitKey\(ev\.key\)\) commitViaTab\(\);/);
    // The whole reason Tab does not blur: `blur()` inside a Tab keydown moves focus to the body,
    // and the browser's sequential navigation then walks from the top of the page.
    expect(body.slice(body.indexOf("isTabCommitKey")), "the Tab branch must not blur")
      .not.toContain("blur()");
  });

  it("the Tab door carries the safety rule and the blur door does not need it", () => {
    for (const d of DATES) {
      const b = commitBody(UI(), d.fn);
      expect(b, `${d.fn} must guard the Tab path against wiping a stored date`)
        .toContain(`if (via === "tab" && !tabMayCommit(e.target.value, h.${d.field})) return;`);
      // Blur is the DEFAULT, so a mouse click-away and Enter keep the old behaviour exactly —
      // including clearing a date, which is the capability the Tab rule deliberately withholds.
      expect(b, `${d.fn} must default to the blur behaviour`).toContain(`via: "blur" | "tab" = "blur"`);
    }
  });

  it("no commit can send the same value twice, and each remembers under its own key", () => {
    for (const d of DATES) {
      const b = commitBody(UI(), d.fn);
      expect(b, `${d.fn} must not resend`).toContain(`if (sentAlready(hKey("${d.field}"), e.target.value)) return;`);
      expect(b, `${d.fn} must remember what it sent`).toContain(`rememberSent(hKey("${d.field}"), e.target.value);`);
      // Remembered BEFORE the write leaves, so the blur that follows the Tab cannot race it.
      expect(b.indexOf(`rememberSent(hKey("${d.field}")`), `${d.fn} remembers before it writes`)
        .toBeLessThan(b.indexOf(`holdCell(hKey("${d.field}")`));
      // …and the identity is the hold's id and the field, never a row position.
      expect(b, `${d.fn} keys by hold id and field`).toContain(`hKey("${d.field}")`);
      expect(b, `${d.fn} must not index rows`).not.toMatch(/holds\[\s*\w+\s*\]|\bidx\b|\bindex\b/);
    }
    expect(UI(), "returning to a cell forgets what it sent, so a refusal can be retried")
      .toContain("committed.current = forgetCommitted(committed.current, key);");
  });

  it("an untouched cell still costs nothing, on either door", () => {
    for (const d of DATES)
      expect(commitBody(UI(), d.fn), `${d.fn} must return early when nothing changed`)
        .toMatch(new RegExp(`if \\(v === \\(h\\.${d.field} \\?\\? null\\)\\) return;`));
  });

  it("the write itself is untouched — same action, same column, same cell wrapper", () => {
    for (const d of DATES) {
      const b = commitBody(UI(), d.fn);
      expect(b).toContain(`holdCell(hKey("${d.field}"), e.target, h.${d.field} ?? "", () => updateHold(h.id, r.id, { ${d.field}: v }))`);
      expect(b, "and no commit writes to the database itself").not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
    }
  });
});

describe("§4 nothing else on this row moved", () => {
  it("the stay-date inversion guard survives on both stay cells, in the right order", () => {
    expect(commitBody(UI(), "commitCheckIn")).toContain("if (stayDatesInverted(v, liveStayOut(h))) {");
    expect(commitBody(UI(), "commitCheckOut")).toContain("if (stayDatesInverted(liveStayIn(h), v)) {");
    for (const fn of ["commitCheckIn", "commitCheckOut"]) {
      const b = commitBody(UI(), fn);
      expect(b, `${fn} refuses out loud`).toContain("return refuse(STAY_DATES_INVERTED_HINT);");
      expect(b, `${fn} puts the stored value back`).toMatch(/e\.target\.value = h\.check_(in|out) \?\? "";/);
      expect(b, `${fn} marks the cell Not saved`).toContain('"refused"');
      // The guard runs BEFORE anything is remembered or sent, so a refused pair leaves no trace
      // that would swallow the operator's corrected retry.
      expect(b.indexOf("stayDatesInverted"), `${fn} guards before it remembers`)
        .toBeLessThan(b.indexOf("rememberSent("));
    }
  });

  it("release date is not a stay date, and the deadline derivation is untouched", () => {
    expect(commitBody(UI(), "commitRelease"), "the release cell has no stay guard")
      .not.toContain("stayDatesInverted");
    expect(inputTag(UI(), "Hold release date")).not.toContain('title="Check-out"');
    expect(UI(), "the derivation still comes from the pure module").toContain("deriveOptionRelease(");
  });

  it("the non-date cells still commit exactly as they did — Tab already blurred them", () => {
    for (const label of ["Hotel name", "Rooms held"]) {
      const tag = inputTag(UI(), label);
      expect(tag, `${label} keeps the shared Enter handler`).toContain("onKeyDown={saveOnEnter}");
      expect(tag, `${label} keeps its inline blur commit`).toContain("onBlur={(e) => {");
      expect(tag, `${label} must not have grown a Tab path it does not need`).not.toContain("commitOnKey");
    }
    expect(UI(), "the room-type select still commits on change").toContain('aria-label="Hold room type"');
  });

  it("no raw technical text can reach the operator from any of this", () => {
    const u = UI();
    // Screen-wide: tokens that are never legitimate anywhere on this page.
    for (const bad of ["digest", "Application error", "PGRST", "42501", "permission denied",
      "row-level", "violates", "constraint", "foreign key", "TypeError", "Failed to fetch"])
      expect(u, `the screen must not be able to render "${bad}"`).not.toContain(bad);
    // `.message` is scoped to what THIS slice owns rather than banned screen-wide. The money
    // paths on this page read a sanitised sentence deliberately and under their own audited rule
    // (see the invoice helper in lib/reservation/reservationWriteOutcome); a blanket ban here
    // would either fail on their legitimate code or, worse, be quietly weakened later to let it
    // pass. The three date commits may not read an error at all, and that is what is asserted.
    for (const d of DATES) {
      const b = commitBody(u, d.fn);
      expect(b, `${d.fn} must not bind a caught error`).not.toMatch(/catch\s*\(/);
      expect(b, `${d.fn} must not read a message off anything`).not.toContain(".message");
      expect(b, `${d.fn} must not stringify an error`).not.toContain("String(e)");
    }
    // …and the key handler that reaches them cannot either.
    const at = u.indexOf("const commitOnKey = (");
    expect(u.slice(at, at + 320)).not.toMatch(/\.message|String\(e\)|catch\s*\(/);
  });
});
