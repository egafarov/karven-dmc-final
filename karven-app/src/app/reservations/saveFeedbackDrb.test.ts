// DR-B — LIVE SAVE FEEDBACK FOR SUPPLIER COST LINES AND THE HOTEL HOLD "CONFIRMED" BOX.
//
// PATTERN 5, from the overnight alpha: an action succeeds on the server and the screen says
// nothing, so the operator concludes it did not work. Two confirmed symptoms, two different
// causes, and neither of them was the server — both writes were landing the whole time.
//
// 1 · SUPPLIER COST LINES. `ReservationDetailClient` held the table in a `useState` INITIALIZER:
//
//        const [lines, setLines] = useState<Cost[]>(props.costs.map(...));
//
//    An initializer runs ONCE, at mount. Every money action already ended with `router.refresh()`,
//    the server really re-rendered, fresh `props.costs` really arrived — and `lines` never looked
//    at them again. `+ Add cost line` and `Draft from quotation` therefore changed NOTHING on
//    screen until a full page load. CC-26 could only be honest about that by telling the operator
//    to reload, and its own comment named the fix as a separate slice: "Re-seeding `lines` from
//    props would be the better fix." This is that slice. It is also the same defect class as
//    DR-A's frozen programme — a mount-once initializer reading props that later move.
//
//    The freeze was ALSO load-bearing, which is why this is a MERGE and not a plain re-seed: the
//    refresh in `wrap`'s `finally` runs after every action on the screen, including ones from
//    other panels, and a naive re-seed would wipe an amount the operator had typed and not saved.
//    `mergeCostLines` keeps the local copy of any row the SERVER has not moved.
//
// 2 · HOTEL HOLD "CONFIRMED". Nothing was frozen here — `holds` is derived from props on every
//    render, so the box always shows the record. The defect was that a CLEAN SUCCESS said
//    nothing at all: `wrap` clears the message box, `renderHoldOutcome` returns immediately for
//    `saved` because "the call sites own their own success wording", and `tickConfirmed` owned
//    none. Meanwhile the controlled checkbox snapped back to the server's old value for the beat
//    before the refresh landed. Nothing said saved; something looked un-saved; the box was ticked
//    again. So this half is a SENTENCE plus a pending state, not a state-management change.
//
// 3 · BOTH. `busy` cleared the instant the action resolved, beside a `router.refresh()` that
//    returns void and was never waited for — so every control re-enabled while the refreshed
//    screen was still in flight. `startRefresh` puts the refresh in a transition and `busy` now
//    includes it, which closes the double-click window without touching ~30 `disabled={busy}`.
//
// WHAT THIS SLICE DOES NOT TOUCH, pinned negatively below: the three-tone amber discipline and
// every UNCONFIRMED_* sentence; the hold SAVED_BUT path; release-deadline recomputation; money
// semantics; the P&L; supplier assignment readiness. No migration, no new column.
//
// Relative imports throughout: the vitest config resolves no "@/" alias.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { costRowsSignature, mergeCostLines, COST_COMPARE_FIELDS } from "../../lib/reservation/costLineSync";
import { classifySaveError, refusalMessage, isDatabaseInternalMessage, REFUSAL_MARKER, DB_REFUSAL_TEXT } from "../../lib/ui/saveOutcome";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
const sync = read("lib", "reservation", "costLineSync.ts");
// PFR-E1-D — the draft button's three sentences moved out of the component and into their own pure
// module, so the copy pin below reads them from where they now live.
const draftCopy = read("lib", "reservation", "draftCostLinesResult.ts");

/** Same extractor CC-26 uses: the client module is `"use client"` and pulls in server actions, so
 *  the constants are read out of the source instead of imported. Reword one and the pin fails. */
function uiConst(name: string): string {
  const m = ui.match(new RegExp(`export const ${name}\\s*=\\s*\\n?\\s*"([^"]+)";`));
  expect(m, `${name} must be exported from ReservationDetailClient`).toBeTruthy();
  return m![1];
}

type Row = {
  id: string; supplier_id: string | null; office_id: string; category: string; description: string;
  amount: number; expected_amount: number; currency: string; status: string;
  cost_date: string | null; variance_reason: string | null;
};
const row = (id: string, patch: Partial<Row> = {}): Row => ({
  id, supplier_id: null, office_id: "off-1", category: "hotel", description: `Cost ${id}`,
  amount: 100, expected_amount: 100, currency: "USD", status: "planned",
  cost_date: null, variance_reason: null, ...patch,
});

/* ─────────────────────────────────────────────────────────────────────────────
   1 · ADD — a cost line the server created now reaches the screen
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-B · + Add cost line lands on the visible table", () => {
  it("the row the server added appears, without a page reload", () => {
    const seed = [row("a"), row("b")];
    const local = [row("a"), row("b")];                       // nothing typed
    const next = [row("a"), row("b"), row("new", { description: "New cost", amount: 0 })];

    expect(costRowsSignature(seed)).not.toBe(costRowsSignature(next)); // the screen can SEE the change
    const merged = mergeCostLines(seed, local, next);
    expect(merged.map((l) => l.id)).toEqual(["a", "b", "new"]);
    expect(merged[2].description).toBe("New cost");
  });

  it("an amount typed into another row survives the row appearing", () => {
    // This is why it is a merge. The refresh runs after EVERY action on this screen, so a plain
    // re-seed would throw away work the operator has not saved yet — trading a silent no-op for
    // silent data loss, which is the worse of the two.
    const seed = [row("a"), row("b")];
    const local = [row("a", { amount: 777 }), row("b")];      // typed, not saved
    const next = [row("a"), row("b"), row("new")];

    const merged = mergeCostLines(seed, local, next);
    expect(merged.find((l) => l.id === "a")!.amount).toBe(777);
    expect(merged.map((l) => l.id)).toContain("new");
  });

  it("the screen state is not frozen at mount any more", () => {
    // The exact shape the defect had, and the exact shape that replaces it.
    expect(ui).not.toContain("useState<Cost[]>(props.costs.map(");
    expect(ui).toContain("costRowsSignature(costSeed) !== costRowsSignature(incomingCosts)");
    expect(ui).toContain("setLines((current) => mergeCostLines(costSeed, current, incomingCosts));");
    // …and it is done WITHOUT an effect: an effect paints one frame of the stale table first,
    // which on a money screen is the false picture this slice exists to remove.
    expect(ui).not.toContain("useEffect");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · DRAFT FROM QUOTATION — several rows at once
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-B · Draft from quotation lands on the visible table", () => {
  it("every drafted row appears in one refresh", () => {
    const seed: Row[] = [];
    const next = [row("d1"), row("d2"), row("d3"), row("d4")];
    expect(mergeCostLines(seed, [], next).map((l) => l.id)).toEqual(["d1", "d2", "d3", "d4"]);
  });

  it("rows are matched by id, never by position", () => {
    // The draft INSERTS rows. An index-matched merge would paste one row's typed amount onto a
    // different row's line — a wrong number on a supplier's cost, which is worse than no update.
    const seed = [row("z")];
    const local = [row("z", { amount: 999 })];
    const next = [row("new-1"), row("z"), row("new-2")];      // "z" is no longer first

    const merged = mergeCostLines(seed, local, next);
    expect(merged.map((l) => l.id)).toEqual(["new-1", "z", "new-2"]);
    expect(merged.find((l) => l.id === "z")!.amount).toBe(999);
    expect(merged.find((l) => l.id === "new-1")!.amount).toBe(100); // untouched by z's typed value
  });

  it("the idempotent second draft changes nothing on screen", () => {
    // createDefaultCostLines is idempotent, so the second press returns the same rows. The
    // signature is therefore equal, the screen does not re-seed, and nothing is discarded.
    const seed = [row("d1"), row("d2")];
    const local = [row("d1", { amount: 55 }), row("d2")];
    expect(costRowsSignature(seed)).toBe(costRowsSignature([row("d1"), row("d2")]));
    expect(mergeCostLines(seed, local, [row("d1"), row("d2")]).find((l) => l.id === "d1")!.amount).toBe(55);
  });

  it("the draft button reports its own outcome, and its own count", () => {
    // PFR-E1-D moved the WORDS out of this component and into lib/reservation/draftCostLinesResult,
    // because the old pair of sentences was reachable from the wrong branch: a count of 0 printed
    // "Cost lines already exist on this reservation." at an operator whose snapshot simply had
    // nothing to cost. What DR-B needs from this line is unchanged — the draft button reports its
    // own outcome, carries its own count, and keeps its own unconfirmed sentence — so the pin now
    // follows the copy to where it lives instead of asserting a sentence that must no longer exist.
    expect(draftCopy).toContain("cost line(s) from the quotation");
    expect(draftCopy, "the already-exists sentence must no longer be reachable for an empty snapshot")
      .toContain("This reservation already has cost lines, so nothing was drafted.");
    // A-008 COST-01 RESTATED — the call left the argument list when the drafter gained a returned
    // `refused` kind, because the answer must be guarded and judged before a message is built from
    // it. The delegation is what this pin owns and it is unchanged: the screen still words none of
    // the drafter's answers, and still keeps its own unconfirmed sentence.
    expect(ui, "the screen delegates rather than re-wording").toContain("draftCostLinesMessage(res, COST_TABLE_VERIFY)");
    expect(ui).toContain("const res = await createDefaultCostLines(r.id);");
    expect(ui).toContain("}, UNCONFIRMED_COST_DRAFT);");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · PENDING — the button cannot be pressed twice into the same gap
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-B · a save stays pending until the screen actually shows it", () => {
  it("busy covers the refresh, not just the action", () => {
    // router.refresh() returns void and cannot be awaited, so `setSaving(false)` alone re-enabled
    // + Add cost line while the refreshed table was still in flight. The transition closes it.
    expect(ui).toContain("const [saving, setSaving] = useState(false);");
    expect(ui).toContain("const [refreshing, startRefresh] = useTransition();");
    expect(ui).toContain("const busy = saving || refreshing;");
    expect(ui).not.toContain("setBusy(");
  });

  it("both wrappers refresh INSIDE the transition and only then clear saving", () => {
    // Matched exactly, not with a lazy `[^}]*` — the transition callback contains braces of its
    // own, and a regex that stops at the first `}` would "pass" on a shape it never read.
    const TRANSITIONED = "finally { startRefresh(() => { router.refresh(); }); setSaving(false); }";
    const occurrences = ui.split(TRANSITIONED).length - 1;
    expect(occurrences, "wrap and wrapMoney must both refresh inside the transition").toBe(2);
    // …and neither may go back to the bare form that re-enabled the controls too early.
    expect(ui).not.toContain("finally { router.refresh();");
    expect(ui).not.toContain("setBusy(false)");
  });

  it("the buttons that create money rows are disabled while busy", () => {
    for (const [label, control] of [
      ["+ Add cost line", "onClick={add}"],
      ["Draft from quotation", "onClick={generate}"],
    ] as [string, string][]) {
      const at = ui.indexOf(control);
      expect(at, `${label} must still be wired to its handler`).toBeGreaterThan(-1);
      expect(ui.slice(at, at + 200), `${label} must be disabled while busy`).toContain("disabled={busy");
    }
    // the Confirmed checkbox too — DR-B's other half
    const box = ui.indexOf('aria-label="Hotel hold confirmed"');
    expect(box).toBeGreaterThan(-1);
    expect(ui.slice(box, box + 240)).toContain("disabled={busy");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · FAILURE — authored words, never a claim of success
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-B · a refusal is red, authored, and says nothing was written", () => {
  it("a marked refusal keeps its sentence and is classified as refused", () => {
    const err = new Error(`${REFUSAL_MARKER} Finance may not change supplier cost lines.`);
    expect(classifySaveError(err)).toBe("refused");
    expect(refusalMessage(err)).toBe("Finance may not change supplier cost lines.");
  });

  it("the refusal branch paints red and the unconfirmed branch does not", () => {
    const at = ui.indexOf('if (outcome === "refused")');
    expect(at).toBeGreaterThan(-1);
    const branch = ui.slice(at, at + 420);
    expect(branch).toContain("setMsgErr(true); setMsgWarn(false);");
    expect(branch).toContain("setMsg(unconfirmed); setMsgErr(false); setMsgWarn(true);");
  });

  it("a failed save never leaves a success sentence on screen", () => {
    // Both wrappers clear the box before they call the action, so the previous green line cannot
    // survive into a failure. The success sentences are set INSIDE the action, which only runs
    // when it did not throw.
    for (const opener of ["async function wrap(", "async function wrapMoney("]) {
      const at = ui.indexOf(opener);
      expect(at, opener).toBeGreaterThan(-1);
      expect(ui.slice(at, at + 260)).toContain("setMsg(null); setMsgErr(false); setMsgWarn(false);");
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · LOST ANSWER — amber, and still amber
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-B · a lost answer stays amber and never turns green", () => {
  it("anything without the marker is unconfirmed, including an unknown error", () => {
    for (const e of [new Error("fetch failed"), new Error(""), "boom", undefined, null, new Error("503")])
      expect(classifySaveError(e)).toBe("unconfirmed");
  });

  it("the amber sentences are untouched by DR-B, and still say what to check", () => {
    // DR-B unfroze the table, so the SUCCESS wording had to change. Amber did not: these are for
    // the case where no answer came back at all, which means the refresh riding in the same
    // `finally` may equally have died. "Reload" is still the only instruction that settles it.
    const AMBER_ADD = uiConst("UNCONFIRMED_COST_LINE_ADD");
    const AMBER_DRAFT = uiConst("UNCONFIRMED_COST_DRAFT");
    const AMBER_EDIT = uiConst("UNCONFIRMED_COST_LINE");
    for (const [name, s] of [["add", AMBER_ADD], ["draft", AMBER_DRAFT], ["edit", AMBER_EDIT]] as [string, string][]) {
      expect(s.toLowerCase(), `${name}: amber must still ask for a real page load`).toContain("reload the page");
      expect(s.toLowerCase(), `${name}: amber must say it MAY have completed`).toMatch(/may have completed/);
      // …and must never borrow the SUCCESS guarantee. A blunt "must not contain the word saved"
      // would be wrong prose-policing, not a property: the edit sentence correctly opens "anything
      // you typed but did not save" and correctly says "the screen may not show what was saved".
      // The property that matters is that amber promises nothing the screen cannot deliver.
      expect(s, `${name}: amber must not promise the table already shows it`).not.toContain("updates by itself");
      expect(s, `${name}: amber is not the success sentence`).not.toBe(uiConst("COST_TABLE_VERIFY"));
    }
    // The property behind all of it: an amber sentence is only ever printed in the amber tone.
    expect(ui).toContain("else { setMsg(unconfirmed); setMsgErr(false); setMsgWarn(true); }");
    // COST-EMPTY-01 — the amber sentence names the control that WRITES, and `+ Add cost line` is
    // no longer that control: it opens a draft row in the browser and reaches nothing. The write
    // is the Save on that row, so that is what an uncertain operator must be sent back to.
    expect(AMBER_ADD).toContain("Save on the new line");
    expect(AMBER_DRAFT).toContain("Draft from quotation");
  });

  it("the new success sentences are not reused as amber, and vice versa", () => {
    const verify = uiConst("COST_TABLE_VERIFY");
    expect(verify).toContain("updates by itself");
    expect(verify).toContain("reload the page rather than pressing the button again");
    // a green line must never be printed by the amber branch
    const at = ui.indexOf("setMsg(unconfirmed);");
    expect(ui.slice(Math.max(0, at - 300), at + 120)).not.toContain("COST_TABLE_VERIFY");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · NO RAW DATABASE OR FRAMEWORK TEXT
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-B · nothing raw reaches the operator", () => {
  it("database internals are recognised and replaced", () => {
    for (const raw of [
      'new row violates row-level security policy for table "reservation_cost"',
      'duplicate key value violates unique constraint "reservation_cost_pkey"',
      "Could not find the function public.rpc_add_cost in the schema cache",
      "JWT expired",
    ]) {
      expect(isDatabaseInternalMessage(raw), raw).toBe(true);
      expect(refusalMessage(new Error(`${REFUSAL_MARKER} ${raw}`))).toBe(DB_REFUSAL_TEXT);
    }
  });

  it("an unmarked error is never echoed — the operator sees the neutral sentence", () => {
    expect(refusalMessage(new Error("TypeError: Failed to fetch"))).toBe(DB_REFUSAL_TEXT);
  });

  it("the cost path never prints e.message", () => {
    // `wrap` still does (it is shared with panels whose server sends authored sentences through
    // SAVED_BUT), but the MONEY wrapper must not: costActions marks refusals or answers nothing.
    const at = ui.indexOf("async function wrapMoney(");
    const body = ui.slice(at, ui.indexOf("return outcome;", at));
    expect(body).not.toContain("e.message");
    expect(body).not.toContain("String(e)");
    expect(body).toContain("refusalMessage(e)");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   7 · NO DUPLICATE ROWS FROM A RETRY
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-B · a retry cannot duplicate a row in the client contract", () => {
  it("the merge is keyed on id, so the same row cannot appear twice", () => {
    const seed = [row("a")];
    const next = [row("a"), row("a")];                        // a server that somehow echoed it twice
    const merged = mergeCostLines(seed, [row("a", { amount: 42 })], next);
    expect(merged).toHaveLength(2);                            // the screen reports what the server sent…
    expect(new Set(merged.map((l) => l.id)).size).toBe(1);     // …and never invents a third
  });

  it("the merge adds nothing the server did not send", () => {
    const seed = [row("a"), row("b")];
    const local = [row("a"), row("b"), row("ghost")];          // a row only the screen believes in
    expect(mergeCostLines(seed, local, [row("a"), row("b")]).map((l) => l.id)).toEqual(["a", "b"]);
  });

  it("a row the server deleted disappears instead of lingering", () => {
    expect(mergeCostLines([row("a"), row("b")], [row("a"), row("b")], [row("a")]).map((l) => l.id)).toEqual(["a"]);
  });

  it("the signature is stable across renders, so the table does not re-seed for nothing", () => {
    const a = [row("a", { cost_date: null }), row("b", { variance_reason: null })];
    const b = [row("a", { cost_date: undefined as unknown as null }), row("b", {})];
    expect(costRowsSignature(a)).toBe(costRowsSignature(b));
    expect(costRowsSignature([])).toBe("");
    expect(costRowsSignature(null)).toBe("");
    expect(costRowsSignature(undefined)).toBe("");
  });

  it("every field the operator can edit is compared, or an edit would look like no change", () => {
    for (const f of ["id", "amount", "expected_amount", "description", "currency", "status", "category", "office_id", "cost_date", "variance_reason"])
      expect(COST_COMPARE_FIELDS as readonly string[], `${f} must be compared`).toContain(f);
  });

  it("a CHANGED field changes the signature, not merely a changed row count", () => {
    // The gap a survived mutant exposed. Every earlier signature test varied the number of rows,
    // so a signature that encoded only the row COUNT passed all of them — and a table refreshed
    // after an EDIT (same rows, new amount) would never have re-seeded. One row, one field.
    const base = [row("a", { amount: 100 })];
    for (const patch of [
      { amount: 101 }, { expected_amount: 5 }, { description: "Other" }, { currency: "EUR" },
      { status: "cancelled" }, { category: "guide" }, { office_id: "off-2" },
      { cost_date: "2026-08-08" }, { variance_reason: "supplier_increase" }, { supplier_id: "sup-1" },
    ] as Partial<Row>[]) {
      expect(costRowsSignature(base), JSON.stringify(patch)).not.toBe(costRowsSignature([row("a", { amount: 100, ...patch })]));
    }
  });

  it("fields cannot bleed into each other across the delimiter", () => {
    // Joining on nothing makes {description:"ab", currency:""} and {description:"a", currency:"b"}
    // the same string - two different rows the screen would then refuse to re-seed.
    expect(costRowsSignature([row("x", { description: "ab", currency: "" })]))
      .not.toBe(costRowsSignature([row("x", { description: "a", currency: "b" })]));
    // ...and the same between ROWS: one row's tail must not run into the next row's head.
    const same = { description: "same" };
    expect(costRowsSignature([row("ab", same), row("c", same)]))
      .not.toBe(costRowsSignature([row("a", same), row("bc", same)]));
  });

  it("the module contains no invisible characters", () => {
    // Written after the tooling silently put a raw 0x1F and 0x1E inside two `.join("")` literals:
    // the source READ as "join on nothing" and BEHAVED as "join on a separator". A reviewer could
    // not have seen it. The delimiters are built with String.fromCharCode for exactly that reason.
    //
    // Checked by CODE POINT, never by a character class: writing the forbidden characters into
    // this file in order to search for them is the very mistake being pinned.
    const ALLOWED = [9, 10, 13]; // tab, LF, CR
    const offenders: string[] = [];
    for (let i = 0; i < sync.length; i++) {
      const c = sync.charCodeAt(i);
      const invisible = (c < 32 && !ALLOWED.includes(c)) || c === 127 || c === 0x00a0
        || c === 0x200b || c === 0x200e || c === 0x200f || c === 0xfeff;
      if (invisible) offenders.push("U+" + c.toString(16).toUpperCase().padStart(4, "0") + " at " + i);
    }
    expect(offenders, "costLineSync.ts must contain no invisible characters").toEqual([]);
    expect(sync).toContain("String.fromCharCode(31)");
    expect(sync).toContain("String.fromCharCode(30)");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   8 · HOLD CONFIRMED — a success now says so
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-B · the Confirmed box reports what happened", () => {
  it("a clean success prints a sentence naming the hotel and the direction", () => {
    const at = ui.indexOf("const tickConfirmed");
    expect(at).toBeGreaterThan(-1);
    const body = ui.slice(at, ui.indexOf("const saveOptDate", at));
    expect(body).toContain('isHoldWriteOutcome(out) && out.kind === "saved"');
    expect(body).toContain("Hold confirmed with ${h.hotel_name}.");
    expect(body).toContain("Hold set back to waiting with ${h.hotel_name}.");
    expect(uiConst("HOLD_ROW_VERIFY")).toContain("reload the page rather than ticking the box again");
  });

  it("the box itself is drawn from the SERVER's value, never from a local guess", () => {
    const at = ui.indexOf('aria-label="Hotel hold confirmed"');
    expect(ui.slice(at - 120, at + 240)).toContain("checked={h.confirmed}");
    // there is no optimistic hold state to leave behind
    expect(ui).not.toContain("setHolds(");
    expect(ui).toContain("const holds = sortHoldsByStay(props.holds ?? []);");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   9 · HOLD CONFIRMED — a failure or a lost answer must not look saved
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-B · a hold save that did not land cannot look like one that did", () => {
  it("the success sentence is set INSIDE the action, so it never runs on a throw", () => {
    const at = ui.indexOf("const tickConfirmed");
    const body = ui.slice(at, ui.indexOf("const saveOptDate", at));
    // set after the await, inside the guarded branch — a rejected updateHold skips it entirely
    expect(body.indexOf("await updateHold(")).toBeLessThan(body.indexOf("setMsg(next"));
    expect(body).toContain("return out;");   // …and the outcome still reaches renderHoldOutcome
  });

  it("both amber kinds are painted AFTER the action, so they overwrite the green line", () => {
    // HHR-01 RESTATED — the renderer reports landing and gained a RED `refused` kind, so the
    // window widened and its early exit returns true. DR-B's property is untouched: both amber
    // kinds are still painted after the action, so they still overwrite the green line. The red
    // kind overwrites it too, which is the point — a refused Confirmed tick must not be left
    // sitting under "Hold confirmed with …".
    const at = ui.indexOf("const renderHoldOutcome");
    const body = ui.slice(at, at + 520);
    expect(body).toContain('if (!isHoldWriteOutcome(out) || out.kind === "saved") return true;');
    expect(body).toContain("setMsg(out.message); setMsgErr(false); setMsgWarn(true);");
    expect(body, "and the refusal is red, not amber")
      .toContain('if (out.kind === "refused") { setMsg(out.message); setMsgErr(true); setMsgWarn(false); return false; }');
    // wrap calls it with the RESOLVED value, i.e. after the success sentence was set
    expect(ui).toContain("try { landed = renderHoldOutcome(await fn()); }");
  });

  it("SAVED_BUT is still recognised, still amber, and still pinned to the server's prefix", () => {
    expect(ui).toContain('const SAVED_BUT = "The hold was saved, but";');
    expect(ui).toContain("landed = m.startsWith(SAVED_BUT); setMsg(m); setMsgErr(!landed); setMsgWarn(landed);");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   10 · WHAT DR-B DID NOT TOUCH
   ────────────────────────────────────────────────────────────────────────── */

describe("DR-B · release-deadline and money semantics are untouched", () => {
  it("the deadline recompute prediction and its confirm dialog are unchanged", () => {
    expect(ui).toContain("const after = deriveOptionRelease(holds.map((x) => (x.id === h.id");
    expect(ui).toContain('? { ...x, confirmed: next, status: next ? "held" : (x.status === "held" ? "requested" : x.status) }');
    expect(ui).toContain("if (standing === \"\" || after === standing) return wrap(save);");
    expect(ui).toContain("moves the ${deadlineWord} for this reservation from ${standing} to ${after}. Continue?");
  });

  it("the sync module is pure — no React, no router, no database, no money arithmetic", () => {
    // Comments are stripped first: the module explains the React defect it exists to fix, at
    // length, and a pin that fired on prose would only teach the next author to delete the
    // explanation. The stripper is itself pinned so a broken regex cannot make this vacuous.
    const code = sync.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(sync, "the prose names useState — that is the point of the module").toContain("useState");
    expect(code, "the stripper must have run").not.toContain("useState");
    expect(code, "…and must not have eaten the code with it").toContain("export function mergeCostLines");

    for (const forbidden of ["react", "useState", "router", "supabase", "createClient", ".insert(", ".update(", "Number("])
      expect(code, `costLineSync.ts must not contain "${forbidden}"`).not.toContain(forbidden);
    expect(sync.match(/^import .*$/gm) ?? [], "costLineSync.ts imports nothing").toEqual([]);
  });

  it("no migration, no new column, no persisted state was added", () => {
    for (const forbidden of ["ALTER TABLE", "CREATE TABLE", "migrations/", "alter table", "create policy"])
      expect(ui + sync, forbidden).not.toContain(forbidden);
  });

  it("P&L, supplier assignment readiness and the money wrappers' own rules are as they were", () => {
    // MONEYCURR-04 — RESTATED, and the old line is quoted rather than deleted. It read
    //     expect(ui).toContain("const costUSD = sumCostUSD(activeLines, props.fx);");
    // DR-B owns a claim about SAVE FEEDBACK, not about money: it pinned this line to prove the
    // save-outcome work had not disturbed the P&L. That claim is intact — the cost total is still
    // computed from the same active lines and the same FX, in the same place. What changed is that
    // `sumCostUSD` now answers with the whole total instead of a bare number, because a cost total
    // that silently absorbed an unconvertible amount was the defect MONEYCURR-04 removes. Pinning
    // the old spelling would have failed on a change DR-B never had an opinion about.
    expect(ui).toContain("const costTotal = sumCostUSD(activeLines, props.fx);");
    expect(ui).toContain("const costUSD = costTotal.usd;");
    expect(ui).toContain("const recon = reconcileBySupplier(lines, props.fx);");
    expect(ui).toContain("const activeLines = lines.filter((l) => l.status !== \"cancelled\");");
    // no automatic cost creation was wired to supplier assignment
    expect(ui).not.toContain("addCostLine(r.id, { description: \"Supplier assignment");
  });
});
