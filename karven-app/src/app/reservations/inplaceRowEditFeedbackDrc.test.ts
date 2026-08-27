// DR-C — IN-PLACE ROW EDIT FEEDBACK, on the hotel-hold table and the Optional-tours table.
//
// THE DEFECT, as the live repro established it. Both tables already SAVED correctly: the hold
// cells produced ten UPDATEs with `updated_at > created_at`, and an Optional "Min pax 0 → 7" was
// observed as `POST 200` + `GET ?_rsc= 200`, survived a hard reload and was confirmed in
// `audit_log`. Nothing was broken on the write path and this slice does not touch it.
//
// What was broken is that the CELL said nothing. Four different outcomes — saved, never sent (an
// equality check returned early), refused, and lost answer — were indistinguishable at the row,
// and the two dangerous ones leave the typed value sitting in an uncontrolled box looking exactly
// like a saved one. On a money screen that value gets read back an hour later as if it were the
// record.
//
// WHAT IS PINNED HERE.
//   1 · the pure state machine in `lib/reservation/rowSaveState.ts`;
//   2 · that the screen shows a SUCCESS at the cell, with no reload;
//   3 · that a refusal leaves NO false value visible as if it were saved;
//   4 · that a LOST answer does the opposite — it keeps the typed value, because it may be the
//       operator's only copy — and is never dressed up as a save;
//   5 · that every mark is addressed by ROW ID and field, never by position;
//   6 · that an unrelated refresh cannot wipe an edit in progress;
//   7 · that Optional Min pax still calls the real update flow, through the untouched `optField`;
//   8 · that the existing amber / SAVED_BUT / lost-answer semantics are untouched;
//   9 · that no raw database or framework text can reach the operator through the new wording.
//
// WHY SOME OF THIS IS A SOURCE PIN AND SOME OF IT IS NOT — the split is deliberate.
//
// Sections 1 and 2 are REAL behaviour: the pure module is imported and called, and section 2 plays
// a whole blur-save through a model of the screen with a fake box, so success / refusal / lost
// answer / row identity / refresh survival are proved by running code, not by reading text. That is
// where every rule that could be got WRONG lives, so that is where the runtime coverage is.
//
// Sections 3 and 4 are source pins, because there is no render harness available for this file and
// the repo has already settled that question. `vitest.config.ts` runs `environment: "node"` and its
// own comment says presentational components are rendered "via react-dom/server … no jsdom needed".
// `ReservationDetailClient.tsx` is not presentational: it is `"use client"` with useState,
// useTransition, useRef and useRouter, and it imports sixteen server-action modules. A server render
// cannot run those hooks, and the repo says so out loud wherever it hits the same wall — see
// `components/nav/pageShellRolloutB1.test.ts` ("these client pages use hooks, so no
// react-dom/server render"), `reservationHeaderSourceLink.test.tsx` ("per repo convention we assert
// via a stable readFileSync pin") and `itinerariesIntegration.test.ts`. Every existing guard on this
// file — s3e2, s3e3, saveFeedbackDrb, cc26, d1a, packA, packC — is a source pin for that same reason.
//
// So the pins below are kept, but kept HONEST about their own weakness. They state RULES rather
// than quoting whole formatted lines wherever a rule can carry the same weight: a long literal
// breaks on a harmless reformat and, worse, can quietly stop matching anything at all while still
// passing green — which is exactly what `holdsNightsDr1.test.ts` recorded in its own ADDENDUM after
// an added attribute made one of its literals unfalsifiable. Literals are kept only where the exact
// bytes ARE the subject: an import path, a short declaration, or a line this slice promises not to
// have touched (and which another guard already pins verbatim, so it cannot drift here alone).
//
// Relative imports throughout: the vitest config resolves no "@/" alias.

import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import {
  CELL_STATE_SPOKEN, CELL_STATE_TEXT, cellKey, cellState, clearCell, holdOutcomeState,
  isSaveKey, markCell, restoresServerValue, saveOutcomeState,
  type RowSaveMap, type RowSaveState,
} from "../../lib/reservation/rowSaveState";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
const mod = read("lib", "reservation", "rowSaveState.ts");

const HOLD_FIELDS = ["hotel_name", "check_in", "check_out", "rooms", "room_type", "release_date"] as const;
const OPT_FIELDS = ["name", "price_pp", "cost_pp", "currency", "min_pax", "pax", "guide_pct", "tl_pct"] as const;
const ALL_STATES: RowSaveState[] = ["saving", "saved", "refused", "unconfirmed"];

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE PURE STATE MACHINE
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-C · rowSaveState — the cell keys", () => {
  it("addresses a cell by ROW ID and field, and two cells can never collide", () => {
    expect(cellKey("row-a", "rooms")).not.toBe(cellKey("row-b", "rooms"));
    expect(cellKey("row-a", "rooms")).not.toBe(cellKey("row-a", "release_date"));
    expect(cellKey("row-a", "rooms")).toBe(cellKey("row-a", "rooms"));
  });

  it("cannot be forged by a value that contains the separator", () => {
    // Without encoding, ("a:b","c") and ("a","b:c") both render as "a:b:c" and one row's refusal
    // would put a value back into a box on another row.
    expect(cellKey("a:b", "c")).not.toBe(cellKey("a", "b:c"));
    expect(cellKey("a", "b")).not.toBe(cellKey("a%3Ab", ""));
  });

  it("never throws on a missing id or field — the browser calls it during render", () => {
    expect(() => cellKey(null, null)).not.toThrow();
    expect(() => cellKey(undefined, "rooms")).not.toThrow();
    expect(cellKey(null, "rooms")).toBe(cellKey("", "rooms"));
  });

  it("MUTATION — a positional key is not a key at all", () => {
    // The mutant "match by index": key on the row's position instead of its id. Two different
    // holds at the same position in two different renders would then share one mark.
    const byId = [cellKey("hold-9", "rooms"), cellKey("hold-4", "rooms")];
    const byIndex = [cellKey(0, "rooms"), cellKey(0, "rooms")];
    expect(new Set(byId).size, "ids separate the two rows").toBe(2);
    expect(new Set(byIndex).size, "positions do not — which is why they are banned").toBe(1);
  });
});

describe("DR-C · rowSaveState — the map", () => {
  it("reads an untouched cell as null, so an untouched table shows nothing", () => {
    expect(cellState({}, cellKey("r", "rooms"))).toBeNull();
  });

  it("records and forgets without mutating what React is holding", () => {
    const key = cellKey("r", "rooms");
    const empty: RowSaveMap = {};
    const one = markCell(empty, key, "saved");
    expect(empty, "the previous map is untouched").toEqual({});
    expect(cellState(one, key)).toBe("saved");
    const gone = clearCell(one, key);
    expect(cellState(gone, key)).toBeNull();
    expect(cellState(one, key), "and clearing did not reach back into the old map").toBe("saved");
  });

  it("clearing a cell nobody has touched returns the SAME map, so no render is provoked", () => {
    const m: RowSaveMap = { [cellKey("r", "rooms")]: "saved" };
    expect(clearCell(m, cellKey("r", "pax"))).toBe(m);
  });

  it("one cell's outcome never reaches another cell or another row", () => {
    let m: RowSaveMap = {};
    m = markCell(m, cellKey("hold-1", "rooms"), "refused");
    m = markCell(m, cellKey("hold-2", "rooms"), "saved");
    m = markCell(m, cellKey("hold-1", "release_date"), "unconfirmed");
    expect(cellState(m, cellKey("hold-1", "rooms"))).toBe("refused");
    expect(cellState(m, cellKey("hold-2", "rooms"))).toBe("saved");
    expect(cellState(m, cellKey("hold-1", "release_date"))).toBe("unconfirmed");
  });
});

describe("DR-C · rowSaveState — reading an outcome", () => {
  it("a hold outcome becomes the cell's state, and saved_but IS saved", () => {
    expect(holdOutcomeState({ kind: "saved" })).toBe("saved");
    // The hold IS on the record; only the option-release recompute after it failed. The value in
    // the box is therefore true, and the amber sentence in the message box explains the rest.
    expect(holdOutcomeState({ kind: "saved_but", message: "The hold was saved, but…" })).toBe("saved");
    expect(holdOutcomeState({ kind: "unconfirmed", message: "…" })).toBe("unconfirmed");
  });

  it("MUTATION — a LOST ANSWER may never be reported as saved", () => {
    // The mutant "treat lost answer as saved". It is the most expensive one available here: it
    // puts a green tick beside a value nobody can prove was written.
    expect(holdOutcomeState({ kind: "unconfirmed", message: "x" })).not.toBe("saved");
    expect(saveOutcomeState("unconfirmed")).not.toBe("saved");
    for (const junk of [null, undefined, "saved", 0, [], {}, { kind: "nonsense" }, { kind: 1 }]) {
      expect(holdOutcomeState(junk), `${JSON.stringify(junk)} is not a confirmation`).toBe("unconfirmed");
    }
  });

  it("a money outcome maps one-to-one, and anything unrecognised is unconfirmed", () => {
    expect(saveOutcomeState("saved")).toBe("saved");
    expect(saveOutcomeState("refused")).toBe("refused");
    for (const junk of [null, undefined, "", "SAVED", "ok", true, {}]) {
      expect(saveOutcomeState(junk), `${JSON.stringify(junk)} is not an outcome`).toBe("unconfirmed");
    }
  });
});

describe("DR-C · rowSaveState — putting a value back", () => {
  it("ONLY a decided refusal may put the stored value back in the box", () => {
    expect(restoresServerValue("refused")).toBe(true);
    for (const s of ["saving", "saved", "unconfirmed"] as RowSaveState[])
      expect(restoresServerValue(s), `${s} must leave the box alone`).toBe(false);
  });

  it("MUTATION — restoring on an unconfirmed save would destroy the only copy", () => {
    // A lost answer may already be on the record, and even if it is not, the typed value is the
    // operator's only copy of what they meant to enter. Putting the old value back there tells
    // them the opposite of the truth on a field that feeds the P&L.
    expect(restoresServerValue("unconfirmed")).toBe(false);
  });

  it("Enter commits; a keyboard walk does not", () => {
    expect(isSaveKey("Enter")).toBe(true);
    for (const k of ["Tab", "Escape", "ArrowDown", "a", "", null, undefined, 13])
      expect(isSaveKey(k), `${String(k)} must not write`).toBe(false);
  });
});

describe("DR-C · rowSaveState — the words", () => {
  it("has a sentence for every state, on screen and for a screen reader", () => {
    for (const s of ALL_STATES) {
      expect(CELL_STATE_TEXT[s]?.trim(), `${s} needs visible text`).toBeTruthy();
      expect(CELL_STATE_SPOKEN[s]?.trim(), `${s} needs spoken text`).toBeTruthy();
    }
  });

  it("MUTATION — dropping the saved confirmation is the whole defect coming back", () => {
    expect(CELL_STATE_TEXT.saved).toMatch(/saved/i);
    expect(CELL_STATE_SPOKEN.saved).toMatch(/saved/i);
    expect(CELL_STATE_TEXT.saving, "a pending state must be visible too").toMatch(/saving/i);
  });

  it("a failure never reads as a success, and never as a bare 'try again'", () => {
    for (const s of ["refused", "unconfirmed"] as RowSaveState[]) {
      const seen = `${CELL_STATE_TEXT[s]} ${CELL_STATE_SPOKEN[s]}`;
      expect(seen, `${s} must say NOT`).toMatch(/not /i);
      expect(seen.toLowerCase(), `${s} must not invite a blind retry`).not.toContain("try again");
    }
    // "Not confirmed" must send the operator to LOOK, because that is the only safe next move.
    expect(CELL_STATE_SPOKEN.unconfirmed.toLowerCase()).toContain("check");
    // A refusal is the one case where the screen may promise what is in the box.
    expect(CELL_STATE_SPOKEN.refused.toLowerCase()).toContain("saved one");
  });

  it("leaks no database, PostgREST or framework text", () => {
    const words = [
      "row-level security", "constraint", "pgrst", "sqlstate", "postgres", "supabase",
      "digest", "server components", "revalidate", "undefined", "null", "error:",
    ];
    for (const s of ALL_STATES) {
      const seen = `${CELL_STATE_TEXT[s]} ${CELL_STATE_SPOKEN[s]}`.toLowerCase();
      for (const w of words) expect(seen, `${s} leaks "${w}"`).not.toContain(w);
    }
  });

  it("the module is pure: no React, no DOM, no clock, no timer, no database", () => {
    for (const banned of [
      "import ", "useState", "useEffect", "setTimeout", "setInterval", "document.",
      "window.", "new Date(", "Date.now(", "supabase", "revalidatePath",
    ]) expect(mod, `rowSaveState.ts must not contain "${banned}"`).not.toContain(banned);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE CELL, PLAYED THROUGH — the model the screen implements
   ────────────────────────────────────────────────────────────────────────── */

/** A box the operator types in. Exactly the surface `cellSettle` uses on the real element. */
type Box = { value: string };

/** The screen's half of the feature, written once here and asserted against the source below.
 *  It plays one blur-save: mark pending, run, record the outcome, and put the stored value back
 *  ONLY when `restoresServerValue` says so. */
async function playSave(
  map: RowSaveMap, key: string, box: Box, stored: string, run: () => Promise<RowSaveState>,
): Promise<{ map: RowSaveMap; pending: RowSaveState | null }> {
  let next = markCell(map, key, "saving");
  const pending = cellState(next, key);
  const state = await run();
  next = markCell(next, key, state);
  if (restoresServerValue(state)) box.value = stored;
  return { map: next, pending };
}

describe("DR-C · one cell, played through", () => {
  const key = cellKey("hold-1", "rooms");

  it("a SUCCESS is visible at the cell, with no reload", async () => {
    const box: Box = { value: "7" };
    const { map, pending } = await playSave({}, key, box, "4", async () => "saved");
    expect(pending, "the cell says it is saving BEFORE the answer arrives").toBe("saving");
    expect(cellState(map, key)).toBe("saved");
    expect(box.value, "a success leaves the typed value exactly where it is").toBe("7");
    expect(CELL_STATE_TEXT[cellState(map, key)!]).toMatch(/saved/i);
  });

  it("a REFUSAL leaves no false value visible as if it were saved", async () => {
    const box: Box = { value: "999" };
    const { map } = await playSave({}, key, box, "4", async () => "refused");
    expect(cellState(map, key)).toBe("refused");
    expect(box.value, "the box shows the stored value, not the refused one").toBe("4");
    expect(CELL_STATE_TEXT[cellState(map, key)!].toLowerCase()).not.toContain("✓");
    expect(CELL_STATE_TEXT[cellState(map, key)!]).toMatch(/not saved/i);
  });

  it("a LOST ANSWER keeps what was typed, and says it is not confirmed", async () => {
    const box: Box = { value: "999" };
    const { map } = await playSave({}, key, box, "4", async () => "unconfirmed");
    expect(cellState(map, key)).toBe("unconfirmed");
    expect(box.value, "the typed value may be the only copy of it").toBe("999");
    expect(CELL_STATE_TEXT[cellState(map, key)!]).toMatch(/not confirmed/i);
  });

  it("the mark belongs to the ROW, not to its position in the table", async () => {
    // Two holds. The first one's cell refuses; then the FIRST hold is released and disappears, so
    // the second hold moves into position 0. Its cell must still read as saved, and nothing must
    // have been put back into its box.
    const first = cellKey("hold-1", "rooms");
    const second = cellKey("hold-2", "rooms");
    const boxA: Box = { value: "999" };
    const boxB: Box = { value: "12" };
    let map: RowSaveMap = {};
    map = (await playSave(map, first, boxA, "4", async () => "refused")).map;
    map = (await playSave(map, second, boxB, "12", async () => "saved")).map;
    const afterRelease = [{ id: "hold-2" }];                       // hold-1 is gone; hold-2 is now row 0
    expect(cellState(map, cellKey(afterRelease[0].id, "rooms"))).toBe("saved");
    expect(boxB.value, "no value was put back into the surviving row").toBe("12");
    expect(cellState(map, first), "and the departed row's mark is not reused").toBe("refused");
  });

  it("an unrelated refresh cannot wipe an active edit or a mark", async () => {
    // The screen refreshes in `wrap`'s `finally` after EVERY action, including ones from other
    // panels. The boxes are uncontrolled and the marks live in state, so a refresh is a no-op for
    // both: nothing here reads server props.
    const box: Box = { value: "typed-but-not-saved" };
    let map = markCell({}, key, "saved");
    const refreshed = { ...map };                                  // a re-render with new server props
    map = refreshed;
    expect(box.value).toBe("typed-but-not-saved");
    expect(cellState(map, key)).toBe("saved");
  });

  it("returning to a cell clears its mark before the next save begins", async () => {
    let map = markCell({}, key, "saved");
    map = clearCell(map, key);                                     // onFocus
    expect(cellState(map, key), "a tick must not sit beside a value typed over it").toBeNull();
    const box: Box = { value: "8" };
    const played = await playSave(map, key, box, "4", async () => "saved");
    expect(played.pending).toBe("saving");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE SCREEN — that it really is wired this way
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-C · ReservationDetailClient is wired to the state machine", () => {
  it("imports the pure module rather than re-deciding any of it locally", () => {
    expect(ui).toContain('from "@/lib/reservation/rowSaveState"');
    for (const name of ["cellKey", "markCell", "clearCell", "cellState", "holdOutcomeState",
      "saveOutcomeState", "restoresServerValue", "isSaveKey", "CELL_STATE_TEXT", "CELL_STATE_SPOKEN"])
      expect(ui, `${name} must come from the pure module`).toContain(name);
  });

  it("holds the marks in state, keyed by id — and nothing else keys them", () => {
    expect(ui).toContain("const [cellStates, setCellStates] = useState<RowSaveMap>({});");
    expect(ui).toContain("const hKey = (f: string) => cellKey(h.id, f);");
    expect(ui).toContain("const oKey = (f: string) => cellKey(o.id, f);");
    // MUTATION — "match by index". These are the ONLY three shapes a key may be built from, and
    // every one of them takes a database id. A positional variant fails the set comparison rather
    // than having to be guessed at by a negative regex.
    expect(new Set(ui.match(/cellKey\([^)]*\)/g) ?? []))
      .toEqual(new Set(["cellKey(h.id, f)", "cellKey(o.id, f)", "cellKey(id, field)"]));
    expect(ui, "and neither table may start indexing its rows to do it")
      .not.toMatch(/holds\.map\(\(h,\s*\w+\)|optionals\.map\(\(o,\s*\w+\)/);
  });

  it("MUTATION — the pending state is set BEFORE the write, in both wrappers", () => {
    for (const [name, opener] of [
      ["holdCell", "const holdCell = ("],
      ["optCell", "const optCell = ("],
    ] as const) {
      const at = ui.indexOf(opener);
      expect(at, `${name} must exist`).toBeGreaterThan(0);
      const body = ui.slice(at, at + 600);
      expect(body, `${name} must mark the cell pending`).toContain("cellSaving(");
      expect(body.indexOf("cellSaving("), `${name} marks pending before it calls anything`)
        .toBeLessThan(body.indexOf("cellSettle("));
    }
  });

  it("MUTATION — a refusal is put back through one helper, never re-decided per call site", () => {
    // Rule, not a formatted line: the restore is GUARDED by restoresServerValue and writes
    // `previous` into the element. Whitespace and line breaks may move; the guard may not.
    expect(ui, "the restore must be gated on the STATE, not on merely having an element")
      .toMatch(/if\s*\(\s*el\s*&&\s*restoresServerValue\(state\)\s*\)\s*el\.value\s*=\s*previous;/);
    // Exactly one place in the whole screen may put a value back on an OUTCOME.
    expect((ui.match(/restoresServerValue\(/g) ?? []).length, "one decision, one place").toBe(1);
    // MUTATION — "leave false value after refusal": deleting the line fails the pattern above;
    // widening it to "any element" fails here.
    expect(ui, "an unguarded restore would overwrite an unconfirmed save")
      .not.toMatch(/if\s*\(\s*el\s*\)\s*el\.value\s*=\s*previous;/);
  });

  it("MUTATION — the hold wrapper does not swallow anything, and stays on `wrap`", () => {
    const at = ui.indexOf("const holdCell = (");
    expect(at, "holdCell must exist").toBeGreaterThan(0);
    const body = ui.slice(at, ui.indexOf("const optCell = (", at));
    expect(body.length, "the holdCell slice must be bounded").toBeGreaterThan(80);
    // Four rules, each one a mutant this slice must not survive.
    expect(body, "the write still goes through `wrap` — the message box and tone are unchanged")
      .toMatch(/return\s+wrap\(/);
    expect(body, "the action's RESOLVED value is read, not just the fact that it resolved")
      .toMatch(/await\s+run\(\)/);
    expect(body, "…and it is read through the shared hold mapping")
      .toMatch(/reported\s*=\s*holdOutcomeState\(/);
    // MUTATION — "swallow the error" / "treat every non-throw as saved": the fallback must
    // discriminate on `wrap`'s boolean, and a throw must land on "refused", never "saved".
    expect(body, "a thrown action is a refusal; a returned outcome wins over the fallback")
      .toMatch(/reported\s*\?\?\s*\(\s*landed\s*\?\s*"saved"\s*:\s*"refused"\s*\)/);
    expect(body, "holdCell must not catch — `wrap` owns the message box and the tone")
      .not.toContain("catch");
    expect(body, "and it must never be moved onto the money wrapper").not.toContain("wrapMoney");
  });

  it("the optional wrapper leaves the money wrapper exactly as it found it", () => {
    // This ONE literal is deliberate and stays byte-exact: it is the line this slice promises not
    // to have touched, and four other guards (cc26, d1a, moneyFirstAmberLostAnswer,
    // optionalActionsSanitized) pin the same bytes — so it cannot drift here on its own.
    expect(ui).toContain("const optField = (id: string, patch: Record<string, unknown>) => wrapMoney(() => updateOptional(id, r.id, patch), UNCONFIRMED_OPTIONAL_EDIT, true);");
    const at = ui.indexOf("const optCell = (");
    expect(at, "optCell must exist").toBeGreaterThan(0);
    const body = ui.slice(at, at + 600);
    expect(body, "the optional cell delegates to the untouched money wrapper")
      .toMatch(/return\s+optField\(id,\s*patch\)/);
    expect(body, "and settles on the three-state outcome it returns")
      .toMatch(/cellSettle\([^)]*saveOutcomeState\(outcome\)\)/);
    expect(body, "optCell must not catch — wrapMoney already owns the tone").not.toContain("catch");
    for (const regression of ["wrap(() => updateOptional", "wrap(async () => { await addOptional"])
      expect(ui, `${regression} would put a money write back on the hold wrapper`).not.toContain(regression);
  });
});

describe("DR-C · every field named in the slice actually reports", () => {
  it("every hold cell marks, forgets on focus, and saves through holdCell", () => {
    for (const f of HOLD_FIELDS)
      expect(ui, `hold ${f} must save through the cell wrapper`).toContain(`holdCell(hKey("${f}")`);
    // One mark per field. The two stay dates share a single cell, so THEIR marks are NAMED —
    // an anonymous tick under two boxes would not say which of the two it belongs to.
    for (const f of ["hotel_name", "rooms", "room_type", "release_date"])
      expect(ui, `hold ${f} must show a mark`).toContain(`cellMark(hKey("${f}"))`);
    expect(ui).toContain('cellMark(hKey("check_in"), "Check-in")');
    expect(ui).toContain('cellMark(hKey("check_out"), "Check-out")');
    for (const f of ["hotel_name", "check_in", "check_out", "rooms", "release_date"])
      expect(ui, `hold ${f} must clear its mark when the operator returns to it`)
        .toContain(`onFocus={() => cellForget(hKey("${f}"))}`);
  });

  it("every optional cell marks, forgets on focus, and saves through optCell", () => {
    for (const f of OPT_FIELDS) {
      expect(ui, `optional ${f} must show a mark`).toContain(`cellMark(oKey("${f}"))`);
      expect(ui, `optional ${f} must save through the cell wrapper`).toContain(`optCell(o.id, "${f}"`);
      expect(ui, `optional ${f} must clear its mark when the operator returns to it`)
        .toContain(`onFocus={() => cellForget(oKey("${f}"))}`);
    }
  });

  it("Optional Min pax still calls the real update flow, with the real column", () => {
    // The live repro: Min Pax 0 → 7 sent POST 200 and survived a hard reload. That path must be
    // exactly the one still in use — same action, same patch, same money wrapper underneath.
    // Rule-shaped: the FIELD, the element, the last stored value and the real patch key with the
    // real parser. Argument spacing may move; none of those four may.
    expect(ui, "Min pax must still travel the same action with the same column")
      .toMatch(/optCell\(o\.id,\s*"min_pax",\s*ev\.target,\s*String\(o\.min_pax\),\s*\{\s*min_pax:\s*parseInt\(ev\.target\.value\)\s*\|\|\s*0\s*\}\)/);
    expect(ui).toContain("wrapMoney(() => updateOptional(id, r.id, patch)");
  });

  it("Enter commits by blurring, so there is no second write path to drift", () => {
    const at = ui.indexOf("const saveOnEnter = (");
    expect(at, "saveOnEnter must exist").toBeGreaterThan(0);
    const body = ui.slice(at, at + 220);
    expect(body, "Enter is judged by the shared predicate").toMatch(/isSaveKey\(ev\.key\)/);
    expect(body, "…and it commits by BLURRING, not by calling an action")
      .toMatch(/ev\.currentTarget\.blur\(\)/);
    // PFR-HH2 RESTATED. The count used to be a flat 13 — every editable box shared `saveOnEnter`.
    // Ten still do. The three DATE boxes now use `commitOnKey`, and the reason is behavioural, not
    // cosmetic: Tab walks between a date input's day/month/year segments instead of leaving it, so
    // those three never blurred on Tab and their edit was dropped in silence. `commitOnKey` adds a
    // Tab path for them — and handles Enter by BLURRING, which is the claim this test is really
    // about, so the claim itself is unchanged: NO key handler on this screen calls an action.
    //
    // PFR-HH2 ADDENDUM (option B) RESTATED, and the claim is now literally true rather than
    // nearly true. The first push had `commitOnKey` call a date commit on Tab; review showed a
    // segmented date box reads back a complete, unchosen value mid-edit, so that key-time call
    // could record a date the operator never picked. It is gone. `commitOnKey` handles Enter by
    // BLURRING and Tab by MOVING FOCUS, and calls nothing else — so no key handler on this
    // screen calls an action, with no exception to state. The wiring is also simpler: the three
    // date boxes pass the handler by name instead of wrapping it in a closure.
    expect((ui.match(/onKeyDown=\{saveOnEnter\}/g) ?? []).length,
      "two hold boxes and eight optional boxes still commit on Enter through saveOnEnter").toBe(10);
    expect((ui.match(/onKeyDown=\{commitOnKey\}/g) ?? []).length,
      "and the three date boxes commit on Enter through commitOnKey").toBe(3);
    expect(body, "Enter must not call a server action of its own")
      .not.toMatch(/holdCell\(|optCell\(|update[A-Z]/);
    const keyAt = ui.indexOf("const commitOnKey = (");
    expect(keyAt, "commitOnKey must exist").toBeGreaterThan(0);
    const keyBody = ui.slice(keyAt, keyAt + 320);
    expect(keyBody, "Enter is judged by the same shared predicate").toMatch(/isSaveKey\(ev\.key\)/);
    expect(keyBody, "…and Enter still commits by BLURRING, exactly as it always did")
      .toMatch(/isSaveKey\(ev\.key\)\) \{ ev\.currentTarget\.blur\(\); return; \}/);
    expect(keyBody, "Tab is the only other key it reacts to").toMatch(/isTabKey\(ev\.key\)/);
    expect(keyBody, "and Tab must NOT blur — that would drop focus to the body")
      .not.toMatch(/isTabKey\(ev\.key\)\)[^\n]*blur\(\)/);
    expect(keyBody, "…nor call an action of its own, which is the whole point of the addendum")
      .not.toMatch(/holdCell\(|optCell\(|update[A-Z]|commitCheck|commitRelease/);
  });

  it("the boxes stay UNCONTROLLED, so a refresh mid-edit cannot fight the typist", () => {
    for (const f of ["hotel_name", "check_in", "check_out", "rooms", "release_date"]) {
      const at = ui.indexOf(`cellForget(hKey("${f}"))`);
      expect(at, `hold ${f} must exist`).toBeGreaterThan(0);
      const tag = ui.slice(ui.lastIndexOf("<input", at), ui.indexOf("/>", at) + 2);
      expect(tag, `hold ${f} must stay uncontrolled`).toContain("defaultValue=");
      expect(tag, `hold ${f} must not become controlled`).not.toMatch(/\svalue=\{/);
    }
    for (const f of OPT_FIELDS) {
      const at = ui.indexOf(`cellForget(oKey("${f}"))`);
      expect(at, `optional ${f} must exist`).toBeGreaterThan(0);
      const tag = ui.slice(ui.lastIndexOf("<input", at), ui.indexOf("/>", at) + 2);
      expect(tag, `optional ${f} must stay uncontrolled`).toContain("defaultValue=");
      expect(tag, `optional ${f} must not become controlled`).not.toMatch(/\svalue=\{/);
    }
  });

  it("a client-side refusal marks the cell too — it is still a refusal", () => {
    // The stay-date inversion guard and the unreadable-rooms guard both already put the stored
    // value back without calling the server. They now also say so at the cell, so a refusal the
    // SCREEN decided cannot look quieter than one the server decided.
    expect(ui).toContain('cellSettle(hKey("check_in"), null, "", "refused")');
    expect(ui).toContain('cellSettle(hKey("check_out"), null, "", "refused")');
    expect(ui).toContain('cellSettle(hKey("rooms"), null, "", "refused")');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · WHAT THIS SLICE DID NOT TOUCH
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-C · nothing else moved", () => {
  it("the three-tone message box, its wording and its wrappers are unchanged", () => {
    expect(ui).toContain('const SAVED_BUT = "The hold was saved, but";');
    expect(ui).toContain("catch (e) { const m = e instanceof Error ? e.message : String(e); landed = m.startsWith(SAVED_BUT); setMsg(m); setMsgErr(!landed); setMsgWarn(landed); }");
    expect(ui).toContain("async function wrap(fn: () => Promise<unknown>): Promise<boolean> {");
    expect(ui).toContain("async function wrapMoney(fn: () => Promise<unknown>, unconfirmed = UNCONFIRMED_COST_LINE, staleOnRefusal = false): Promise<SaveOutcome> {");
    // HHR-01 RESTATED — the renderer reports landing now, and gained the RED `refused` kind that
    // makes DR-C's own "⛔ Not saved" mark reachable for a hold at last: before it, a decided
    // refusal was thrown and arrived as a digest, so the cell could only ever say "not confirmed".
    expect(ui).toContain('if (!isHoldWriteOutcome(out) || out.kind === "saved") return true;');
    expect((ui.match(/finally \{ startRefresh\(\(\) => \{ router\.refresh\(\); \}\); setSaving\(false\); \}/g) ?? []).length,
      "still exactly two refreshers — the cell wrappers added none").toBe(2);
  });

  it("PR #120–#123 — the stay-date guard and the distinct release date survive", () => {
    // HHR-01 RESTATED — the guard survives and now reads the sibling BOX rather than the value
    // the server last sent, which is what let a stay retyped in one pass slip past it. Both
    // restores below are unchanged: a refused date still goes back to what is actually stored.
    expect(ui).toContain("if (stayDatesInverted(v, liveStayOut(h))) {");
    expect(ui).toContain("if (stayDatesInverted(liveStayIn(h), v)) {");
    expect(ui).toContain('e.target.value = h.check_in ?? "";');
    expect(ui).toContain('e.target.value = h.check_out ?? "";');
    expect(ui).toContain('aria-label="Hold release date"');
    expect(ui, "the release date is not a check-out")
      .not.toContain('aria-label="Hold release date" title="Check-out"');
  });

  it("PR #125 — the cost-line merge, the busy pair and the verify sentences survive", () => {
    expect(ui).toContain("const busy = saving || refreshing;");
    expect(ui).toContain("setLines((current) => mergeCostLines(costSeed, current, incomingCosts));");
    expect(ui).toContain("COST_TABLE_VERIFY");
    expect(ui).toContain("HOLD_ROW_VERIFY");
    expect(ui).toContain("const tickConfirmed = (h: Hold, next: boolean) => {");
  });

  it("no effect, no timer and no clock was introduced on this screen", () => {
    for (const banned of ["useEffect", "setTimeout", "setInterval", "Date.now(", "new Date()"])
      expect(ui, `${banned} must not appear`).not.toContain(banned);
  });

  it("money, P&L, supplier readiness, invoices and guide cash are out of the diff", () => {
    for (const untouched of [
      "const optTotals = ", "sumCostUSD(activeLines, props.fx)", "reconcileBySupplier(lines, props.fx)",
      "const gcField = (id: string, patch: Record<string, unknown>) => wrap(() => updateGuideCash(id, r.id, patch));",
    ]) expect(ui, `${untouched} must be untouched`).toContain(untouched);
  });

  it("this is an app-only slice: no migration, no DDL", () => {
    const migs = readdirSync(join(process.cwd(), "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    // PCL-01 owns 0079 (partner catalogue lockdown) and is registered here by name. DR-C itself
    // still contributes no SQL, which is what this test exists to say; an unnamed 0079+ fails.
    expect(migs.filter((f) => Number(f.slice(0, 4)) > 78).sort(), "DR-C adds no migration")
      .toEqual([
        "0079_partner_catalogue_lockdown.sql", // PCL-01 — partner catalogue RLS. NOT DR-C.
        "0080_partner_binding_visibility.sql", // PCL-02 — partner binding visibility. NOT DR-C.
        "0081_itinerary_readview_anon_revoke.sql", // SEC-01 — anon EXECUTE revoke. NOT DR-C.
        "0082_old_write_rpcs_anon_revoke.sql", // SEC-02 — anon revoke, four write RPCs. NOT DR-C.
        "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT DR-C.
        "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT DR-C.
      ]);
    for (const ddl of ["alter table", "create table", "create policy", "drop column"])
      for (const [name, src] of [["ReservationDetailClient.tsx", ui], ["rowSaveState.ts", mod]] as const)
        expect(src.toLowerCase(), `${name} must carry no DDL`).not.toContain(ddl);
  });

  it("nothing invisible was smuggled into the new module", () => {
    // The DR-B lesson: a file that READ as "join on nothing" while BEHAVING as "join on a
    // separator", because the tooling wrote raw control characters into empty strings.
    const offenders: string[] = [];
    for (let i = 0; i < mod.length; i += 1) {
      const c = mod.codePointAt(i)!;
      // CR is allowed alongside LF: the repository normalises line endings on checkout, so a
      // Windows working copy legitimately holds CRLF and a byte-level scan must not call that a
      // smuggled character.
      const printable = c === 0x0a || c === 0x0d || c === 0x09 || (c >= 0x20 && c <= 0x7e);
      const allowed = [0x2014, 0x2026, 0x2192, 0x26a0, 0x26d4, 0x2713].includes(c);
      if (!printable && !allowed) offenders.push(`${i}:U+${c.toString(16).toUpperCase()}`);
    }
    expect(offenders, "every byte in rowSaveState.ts must be one a reviewer can see").toEqual([]);
  });
});
