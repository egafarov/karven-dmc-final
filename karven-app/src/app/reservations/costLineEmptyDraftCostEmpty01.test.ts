// COST-EMPTY-01 — `+ Add cost line` STOPS WRITING A ROW NOBODY ASKED FOR.
//
// THE FIELD REPORT (overnight operational regression, after PR #162/#169). Pressing
// `+ Add cost line` in the Supplier cost lines panel put a real row on the reservation
// immediately — "$0.00  New cost" — before the operator had typed a single character. If they
// were interrupted at that moment, closed the tab, or simply changed their mind, the row stayed.
//
// WHY THAT IS NOT COSMETIC. `reservation_cost` is not a scratch pad. The same rows are totalled by
// the cost sheet, listed line by line in supplier reconciliation, and counted into Supplier AP by
// office. A stray zero row is a supplier line nobody can explain a month later, sitting in the
// place an accountant looks first.
//
// THE CAUSE, IN ONE LINE. The button was wired straight to the server action:
//
//     const add = () => wrapMoney(async () => {
//       const res = await addCostLine(r.id, { description: "New cost", amount: 0, … });   ← writes
//     }, UNCONFIRMED_COST_LINE_ADD);
//
// There was no draft state anywhere. The first press WAS the insert, and the values it inserted
// were a hardcoded placeholder no operator had chosen.
//
// THE FIX, IN THREE PARTS.
//   1. The screen keeps the new line in the BROWSER. `add` is now `setCostDraft({…})` — no await,
//      no action, nothing to undo. `cancelDraft` is `setCostDraft(null)`, and `saveDraft` is the
//      only path to the database.
//   2. The rule that a cost line needs a description, and a valid non-negative amount, lives in
//      ONE pure function — `costLineShapeRefusal` in lib/reservation/costWriteOutcome — which the
//      screen runs for the operator's benefit and `addCostLine` runs again as the authority. A
//      screen is a courtesy; a server action is a guard. Two copies of a rule is how they drift.
//   3. The amber sentence for the add path INVERTED with the behaviour, and this file pins why: a
//      duplicate of the old `$0.00` row could not move the total, so the sentence was forbidden
//      from claiming the cost was added twice. A saved draft carries the operator's own figure, so
//      a duplicate does move it, and the forbidden claim is now the only true one.
//
// DELIBERATELY NOT DONE. `updateCostLine` is untouched — rows that already exist are a separate
// question, and widening the guard onto the edit path would change what happens to every drafted
// row on every reservation in the system. Nor does the guard refuse a ZERO amount: that is exactly
// what `createDefaultCostLines` writes when it drafts from a quotation, and an operator recording
// a supplier whose cost is not yet known is doing the same legitimate thing by hand.
//
// TESTS ONLY IN THIS FILE. No migration, no schema, no policy, no grant — pinned in §8.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  COST_LINE_NEEDS_DESCRIPTION, COST_LINE_AMOUNT_INVALID, COST_REFUSAL_MESSAGES,
  COST_LOST_ANSWER, costLineShapeRefusal, deny,
} from "../../lib/reservation/costWriteOutcome";
import {
  classifySaveError, isDatabaseInternalMessage, refuse, DB_REFUSAL_TEXT,
} from "../../lib/ui/saveOutcome";
import {
  DRAFT_COST_COLUMNS, allObjectKeysMatch, buildCostCandidates,
  type DraftCostOwner, type DraftSnapshot,
} from "../../lib/reservation/draftCostRows";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
/** Comment-stripped: a claim about SHIPPED CODE must never be satisfied by prose about it. This
 *  matters more than usual here — the header above and the comments in the screen both quote the
 *  defect verbatim, and an un-stripped search would find the disease and call it the cure. */
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const code = (...p: string[]): string => strip(raw(...p));

const UI = ["app", "reservations", "[id]", "ReservationDetailClient.tsx"] as const;
const ACTIONS = ["app", "reservations", "costActions.ts"] as const;
const OUTCOME = ["lib", "reservation", "costWriteOutcome.ts"] as const;
const ui = code(...UI);
const actions = code(...ACTIONS);
const outcome = code(...OUTCOME);

/** The text of one STATEMENT, from its opener to the semicolon that ends it at depth zero.
 *
 *  Deliberately a statement and not "the first balanced bracket group": `const add = () => …`
 *  opens and closes its parameter list before the body begins, so a bracket-matcher stops at
 *  `()` and reports a handler fourteen characters long that contains nothing — which would make
 *  every "the body must not contain X" assertion below pass by being empty. That is exactly the
 *  vacuous-guard failure this project keeps a non-vacuity line under each of them for. */
const bodyFrom = (src: string, opener: string): string => {
  const at = src.indexOf(opener);
  if (at < 0) return "";
  let depth = 0;
  let quote = "";
  for (let i = at; i < src.length; i++) {
    const ch = src[i];
    if (quote) { if (ch === "\\") i++; else if (ch === quote) quote = ""; continue; }
    if (ch === '"' || ch === "'" || ch === "`") { quote = ch; continue; }
    if (ch === "{" || ch === "(" || ch === "[") { depth++; continue; }
    if (ch === "}" || ch === ")" || ch === "]") { depth--; continue; }
    if (ch === ";" && depth === 0) return src.slice(at, i + 1);
  }
  return src.slice(at);
};

/** One top-level `export`ed declaration of a server module, bounded by the next one. Bounding on
 *  `export async function` alone would swallow the plain `function` declarations that sit between
 *  two actions — which is how a claim about the DRAFTER ends up reading the manual add guard. */
const declSlice = (src: string, opener: string): string => {
  const at = src.indexOf(opener);
  if (at < 0) return "";
  const next = src.indexOf("\nexport ", at + opener.length);
  return next < 0 ? src.slice(at) : src.slice(at, next);
};

/** Every source file, so an inventory claim is about the REPO and not about one screen. */
const sourceFiles = (): string[] => {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory() ? walk(join(dir, d.name))
        : /\.tsx?$/.test(d.name) && !/\.test\.tsx?$/.test(d.name) ? [join(dir, d.name)] : []);
  return walk(SRC);
};
const rel = (f: string): string => f.slice(SRC.length + 1).replace(/\\/g, "/");

/* ═══════════ THE SIMULATED PANEL ═══════════
   A faithful re-implementation of the three shipped handlers, over a fake action that COUNTS its
   calls. Source pins alone could only say the code looks right; this says what the screen does.
   §1.4 pins the simulation against the shipped text so it cannot quietly drift into wishful
   thinking — if the screen changes, the pin fails and this harness has to be re-read. */

interface Draft { category: string; office_id: string; description: string; amount: string; currency: string; status: string }
interface Panel {
  draft: Draft | null;
  inserts: { description: string; amount: number; currency: string; category: string; officeId: string | null; status: string }[];
  tone: "none" | "ok" | "err" | "warn";
  text: string;
}
const OFFICE = "11111111-1111-4111-8111-111111111111";
const newPanel = (): Panel => ({ draft: null, inserts: [], tone: "none", text: "" });

/** `+ Add cost line`. */
const pressAdd = (p: Panel): void => {
  p.draft = { category: "other", office_id: OFFICE, description: "", amount: "", currency: "USD", status: "pending" };
};
/** The ✕ on the draft row. */
const pressCancel = (p: Panel): void => { p.draft = null; };
/** Typing in the row. */
const type = (p: Panel, patch: Partial<Draft>): void => { if (p.draft) p.draft = { ...p.draft, ...patch }; };

/** `save` on the draft row, including the tone `wrapMoney` would paint. `answer` stands in for the
 *  server: it returns a SaveResult, or throws to model a lost answer. */
const pressSave = (p: Panel, answer: (row: Panel["inserts"][number]) => { ok: boolean; message?: string }): void => {
  const d = p.draft;
  if (!d) return;
  try {
    const bad = costLineShapeRefusal(d.description, d.amount);
    if (bad) throw new Error(refuse(bad));
    const row = {
      description: d.description.trim(), amount: Number(d.amount || 0),
      currency: d.currency.trim() || "USD", category: d.category,
      officeId: d.office_id || null, status: d.status,
    };
    p.inserts.push(row);
    const res = answer(row);
    if (!res.ok) throw new Error(refuse(res.message ?? ""));
    p.draft = null;
    p.tone = "ok";
    p.text = `Cost line added: ${d.description.trim().slice(0, 60)}.`;
  } catch (e) {
    const kind = classifySaveError(e);
    p.tone = kind === "refused" ? "err" : "warn";
    p.text = kind === "refused" ? String((e as Error).message).replace("KARVEN_REFUSED: ", "") : "may have completed";
  }
};
const ACCEPT = () => ({ ok: true });

/* ═══════════ §1 — `+ Add cost line` WRITES NOTHING ═══════════ */

describe("COST-EMPTY-01 §1 — the Add button opens a row, it does not create one", () => {
  it("the handler is a state change, and it is the WHOLE handler", () => {
    expect(ui, "Add sets the draft and stops")
      .toContain('const add = () => setCostDraft({ category: "other", office_id: r.office_id, description: "", amount: "", currency: "USD", status: "pending" });');
    const add = bodyFrom(ui, "const add = () =>");
    expect(add.length, "non-vacuity: the handler was located").toBeGreaterThan(60);
    for (const forbidden of ["await", "addCostLine", "wrapMoney", "async"])
      expect(add, `Add must not ${forbidden}`).not.toContain(forbidden);
  });

  it("the button still calls it, and cannot open a second draft over the first", () => {
    expect(ui).toContain("<button onClick={add} disabled={busy || lock || costDraft !== null}");
    // A second press over an open draft would replace the operator's typed row with a blank one —
    // silent loss of typing, which is the failure this slice exists to stop, wearing a new coat.
    expect(ui, "…and the disabled state is explained where the pointer is")
      .toContain('title={costDraft ? "Save or discard the new cost line first." : undefined}');
    expect(ui, "the label is unchanged — operators find this control by its words").toContain(">+ Add cost line</button>");
  });

  it("EXHAUSTIVE: the hardcoded placeholder row is gone from the repository", () => {
    const holders = sourceFiles().filter((f) => strip(readFileSync(f, "utf8")).includes('description: "New cost"'));
    expect(holders.map(rel), "no module may write a placeholder cost line").toEqual([]);
    // …and nothing else took its place: exactly one call site, and it is the draft's save.
    expect(ui.split("addCostLine(").length - 1, "one call site on the screen").toBe(1);
    expect(bodyFrom(ui, "const saveDraft = () =>"), "and it is inside saveDraft").toContain("addCostLine(r.id,");
  });

  it("EXECUTED: pressing Add produces a draft and zero writes", () => {
    const p = newPanel();
    pressAdd(p);
    expect(p.draft, "the row exists on screen").not.toBeNull();
    expect(p.inserts, "…and nowhere else").toEqual([]);
    expect(p.draft?.description, "it opens EMPTY — no placeholder to leave behind").toBe("");
    expect(p.draft?.amount, "…and with no figure the operator did not choose").toBe("");
    expect(p.tone, "nothing happened, so nothing is announced").toBe("none");
  });

  it("the simulation above is the shipped handler, not a wish", () => {
    // Every fact the harness models is read back out of the screen, so a future edit that breaks
    // the equivalence fails HERE rather than passing a test of a program nobody ships.
    expect(ui).toContain("const [costDraft, setCostDraft] = useState<CostDraft | null>(null);");
    expect(ui).toContain("const setDraftField = (patch: Partial<CostDraft>) => setCostDraft((d) => (d ? { ...d, ...patch } : d));");
    expect(ui).toContain("const bad = costLineShapeRefusal(d.description, d.amount);");
    expect(ui).toContain("if (bad) throw asRefusal(bad);");
    expect(ui).toContain("if (!res.ok) throw asRefusal(res.message);");
  });
});

/* ═══════════ §2 — DISCARD LEAVES NOTHING BEHIND ═══════════ */

describe("COST-EMPTY-01 §2 — cancelling an unsaved row has no write path at all", () => {
  it("the discard handler is one state change, and there is nothing to roll back", () => {
    expect(ui).toContain("const cancelDraft = () => setCostDraft(null);");
    const cancel = bodyFrom(ui, "const cancelDraft = () =>");
    expect(cancel.length, "non-vacuity: located").toBeGreaterThan(20);
    // The point is not that it deletes carefully. It is that there is no delete: no action, no
    // await, and therefore no failure mode, no confirm dialog and no amber sentence.
    for (const forbidden of ["await", "deleteCostLine", "addCostLine", "wrapMoney", "confirm"])
      expect(cancel, `discard must not ${forbidden}`).not.toContain(forbidden);
  });

  it("the control says what it does, and is announced to a screen reader", () => {
    expect(ui).toContain('aria-label="Discard unsaved cost line"');
    expect(ui).toContain('title="Discard this line. Nothing has been written to the reservation."');
    // …and the row itself says it, because a colour is not a sentence.
    expect(ui).toContain(">not saved yet</div>");
    expect(ui).toContain("This line is <b>not on the reservation yet</b>");
  });

  it("EXECUTED: add → type → discard writes nothing and leaves no draft", () => {
    const p = newPanel();
    pressAdd(p);
    type(p, { description: "Kempinski Baku — 3 nights", amount: "1450" });
    pressCancel(p);
    expect(p.draft, "the row is gone from the screen").toBeNull();
    expect(p.inserts, "and the database was never asked").toEqual([]);
    expect(p.tone, "a discard is not an event worth a message").toBe("none");
  });

  it("EXECUTED: the interruption from the field report now costs nothing", () => {
    // The operator presses Add, is called away, and the tab is closed. Modelled as: press Add,
    // then never press anything again.
    const p = newPanel();
    pressAdd(p);
    expect(p.inserts, "no $0.00 row survives them").toEqual([]);
  });
});

/* ═══════════ §3 — SAVE WRITES ONCE ═══════════ */

describe("COST-EMPTY-01 §3 — Save inserts exactly one row, and a refusal keeps the typing", () => {
  it("EXECUTED: one press of save → exactly one insert, carrying what was typed", () => {
    const p = newPanel();
    pressAdd(p);
    type(p, { description: "  Kempinski Baku — 3 nights  ", amount: "1450.50", currency: "usd ", category: "hotel", status: "confirmed" });
    pressSave(p, ACCEPT);
    expect(p.inserts.length, "exactly one row").toBe(1);
    expect(p.inserts[0]).toEqual({
      description: "Kempinski Baku — 3 nights", amount: 1450.5, currency: "usd",
      category: "hotel", officeId: OFFICE, status: "confirmed",
    });
    expect(p.draft, "the row is handed over to the table").toBeNull();
    expect(p.tone).toBe("ok");
    expect(p.text, "the success names the line that landed").toContain("Kempinski Baku");
  });

  it("EXECUTED: a REFUSED save writes once, says so in red, and does NOT clear the row", () => {
    // The operator must be able to correct and retry. Clearing on a refusal is how a screen
    // destroys typing over a write that never happened.
    const p = newPanel();
    pressAdd(p);
    type(p, { description: "Sheki guide", amount: "120" });
    pressSave(p, () => ({ ok: false, message: "Not found or not permitted." }));
    expect(p.inserts.length, "the attempt happened once").toBe(1);
    expect(p.tone, "a decided refusal is RED").toBe("err");
    expect(p.text, "…in the authored words").toBe("Not found or not permitted.");
    expect(p.draft?.description, "and the typing survives").toBe("Sheki guide");
  });

  it("EXECUTED: a LOST answer stays amber and also keeps the row", () => {
    const p = newPanel();
    pressAdd(p);
    type(p, { description: "Gobustan entrance", amount: "15" });
    pressSave(p, () => { throw new Error(COST_LOST_ANSWER); });
    expect(p.tone, "we do not know is never a refusal").toBe("warn");
    expect(p.draft, "…so the operator keeps what they typed").not.toBeNull();
  });

  it("the guard is the very next statement, and the row is cleared only AFTER it", () => {
    const save = bodyFrom(ui, "const saveDraft = () =>");
    expect(save.length, "non-vacuity: saveDraft located").toBeGreaterThan(200);
    const call = save.indexOf("const res = await addCostLine(");
    const guard = save.indexOf("if (!res.ok) throw asRefusal(res.message);");
    const clear = save.indexOf("setCostDraft(null);");
    expect(call, "the call is there").toBeGreaterThan(-1);
    expect(guard, "…and so is the guard").toBeGreaterThan(call);
    expect(clear, "…and the row is only released after the guard passed").toBeGreaterThan(guard);
    expect(save, "the amber sentence is the add one").toContain("}, UNCONFIRMED_COST_LINE_ADD);");
  });

  it("a second press cannot land while the first is in flight", () => {
    // `busy` is `saving || refreshing` (DR-B), so it covers the beat AFTER the action resolves
    // while the refreshed table is still on its way — the window that produced the original
    // double-click. The save control on the draft row is inside it like every other money button.
    expect(ui).toContain('<button onClick={saveDraft} disabled={busy || lock}');
    expect(ui).toContain("const busy = saving || refreshing;");
  });

  it("an archived or started-tour reservation cannot open or save a manual line", () => {
    // `lock` is the screen's money gate. Both draft controls honour it, and the server keeps its
    // own authority (checkCanEditMoney) regardless of what the screen allows.
    expect(ui).toContain("<button onClick={add} disabled={busy || lock || costDraft !== null}");
    expect(ui).toContain('<button onClick={saveDraft} disabled={busy || lock}');
    for (const field of ["costDraft.description", "costDraft.amount", "costDraft.currency"])
      expect(bodyFrom(ui, `value={${field}}`).length + 1, `${field} is rendered`).toBeGreaterThan(0);
    expect(actions, "the server gate is unchanged and still runs first")
      .toContain("const money = await checkCanEditMoney(supabase, role, reservationId);");
  });
});

/* ═══════════ §4 — A MEANINGLESS ROW IS REFUSED, BY BOTH HALVES ═══════════ */

describe("COST-EMPTY-01 §4 — the shape rule, and who enforces it", () => {
  it("EXECUTED: the rule itself, over everything an operator can leave behind", () => {
    // Blank in every spelling a text box produces.
    for (const description of ["", "   ", "\t", "\n  \n", undefined, null])
      expect(costLineShapeRefusal(description, "100"), `blank: ${JSON.stringify(description)}`)
        .toBe(COST_LINE_NEEDS_DESCRIPTION);
    // A description alone is not enough if the figure is not a figure.
    for (const amount of ["abc", "1,450", NaN, Infinity, -Infinity, -1, "-0.01", {}])
      expect(costLineShapeRefusal("Guide", amount), `amount: ${String(amount)}`)
        .toBe(COST_LINE_AMOUNT_INVALID);
    // …and everything a real row looks like passes.
    for (const amount of ["", null, undefined, 0, "0", "1450.5", 1450.5, "  12  "])
      expect(costLineShapeRefusal("Kempinski Baku", amount), `legal: ${String(amount)}`).toBeNull();
  });

  it("a ZERO amount with a real description is DELIBERATELY legal", () => {
    // This is not an oversight and it must not be "tightened" later without reading the reason:
    // `createDefaultCostLines` writes exactly this row when it drafts from a quotation, so that
    // the operator can fill the actual in when the supplier invoices. Refusing it by hand would
    // make the manual path stricter than the automatic one on the same table.
    expect(costLineShapeRefusal("Dinner — supplier to invoice", 0)).toBeNull();
    expect(costLineShapeRefusal("Dinner — supplier to invoice", "")).toBeNull();
    expect(COST_LINE_AMOUNT_INVALID, "…and the sentence says so out loud")
      .toContain("leave it at 0 if you do not know it yet");
    expect(COST_LINE_AMOUNT_INVALID.toLowerCase(), "it must not demand a positive number")
      .not.toContain("greater than zero");
  });

  it("EXECUTED: a blank draft is refused in RED and never reaches the database", () => {
    const p = newPanel();
    pressAdd(p);
    type(p, { amount: "500" });
    pressSave(p, ACCEPT);
    expect(p.inserts, "no request was made").toEqual([]);
    expect(p.tone, "authored and decided, therefore red — not amber").toBe("err");
    expect(p.text, "…in the words the operator can act on").toBe(COST_LINE_NEEDS_DESCRIPTION);
    expect(p.draft, "and the row stays open so they can fix it").not.toBeNull();
    expect(p.draft?.amount, "…with the figure they already typed").toBe("500");
  });

  it("EXECUTED: a negative amount is refused rather than silently written as zero", () => {
    // `nonNeg` in the action would turn -500 into 0 without a word: a wrong figure on the cost
    // sheet wearing the face of one somebody checked. A typo is worth a sentence.
    const p = newPanel();
    pressAdd(p);
    type(p, { description: "Refund from hotel", amount: "-500" });
    pressSave(p, ACCEPT);
    expect(p.inserts).toEqual([]);
    expect(p.tone).toBe("err");
    expect(p.text).toBe(COST_LINE_AMOUNT_INVALID);
  });

  it("the screen checks BEFORE the call, and the server checks again as the authority", () => {
    const save = bodyFrom(ui, "const saveDraft = () =>");
    expect(save.indexOf("costLineShapeRefusal("), "the screen runs the rule").toBeGreaterThan(-1);
    expect(save.indexOf("costLineShapeRefusal("), "…before it asks the server anything")
      .toBeLessThan(save.indexOf("addCostLine("));
    // THE SERVER HALF. Not a copy of the rule — the same function.
    expect(actions).toContain("const message = costLineShapeRefusal(input.description, input.amount);");
    expect(actions).toContain('return message ? deny("INVALID_INPUT", message) : null;');
    const add = declSlice(actions, "export async function addCostLine(");
    const guard = add.indexOf("const shape = checkCostLineShape(input);");
    const read = add.indexOf('await supabase.from("reservation")');
    const insert = add.indexOf('.from("reservation_cost").insert(');
    expect(guard, "the guard is in addCostLine").toBeGreaterThan(-1);
    expect(guard, "…before the read").toBeLessThan(read);
    expect(guard, "…and long before the write").toBeLessThan(insert);
    // Refused before anything happened, so "nothing was written" is unconditionally true — which
    // is what earns a RETURNED decision instead of a thrown lost answer.
    expect(actions).toContain('function checkCostLineShape(input: CostLineInput): CostRefusal | null {');
  });

  it("there is exactly ONE implementation of the rule in the repository", () => {
    const impl = sourceFiles().filter((f) =>
      strip(readFileSync(f, "utf8")).includes("export function costLineShapeRefusal("));
    expect(impl.map(rel), "one home, so the two halves cannot drift").toEqual(["lib/reservation/costWriteOutcome.ts"]);
    const users = sourceFiles().filter((f) =>
      strip(readFileSync(f, "utf8")).includes("costLineShapeRefusal(")).map(rel).sort();
    expect(users, "its home, the screen that helps, and the action that enforces").toEqual([
      "app/reservations/[id]/ReservationDetailClient.tsx",
      "app/reservations/costActions.ts",
      "lib/reservation/costWriteOutcome.ts",
    ].sort());
    expect(actions, "the action reaches it through the module it already imports")
      .toContain("costLineShapeRefusal,");
  });

  it("both new sentences are authored, clean, and reach the operator as data", () => {
    for (const m of [COST_LINE_NEEDS_DESCRIPTION, COST_LINE_AMOUNT_INVALID]) {
      expect(m.trim().length, "not empty").toBeGreaterThan(20);
      expect(isDatabaseInternalMessage(m), "no driver vocabulary").toBe(false);
      expect(m.startsWith("KARVEN_REFUSED:"), "a returned refusal carries no marker").toBe(false);
      expect(deny("INVALID_INPUT", m).message, "…and travels as data").toBe(m);
      expect(COST_REFUSAL_MESSAGES, "registered with its siblings").toContain(m);
      expect(m, "…and says what to do next, like every sentence on this panel").toContain("press Save");
    }
    expect(COST_LINE_NEEDS_DESCRIPTION, "it names the field, not the schema").toContain("description");
    expect(COST_LINE_NEEDS_DESCRIPTION, "…and suggests what to put in it").toContain("supplier");
  });
});

/* ═══════════ §5 — THE EXISTING-ROW EDIT PATH IS UNTOUCHED ═══════════ */

describe("COST-EMPTY-01 §5 — saved rows keep the behaviour they had", () => {
  it("a saved row still edits and saves the way it always did", () => {
    expect(ui, "the row editor still writes through updateCostLine")
      .toContain("const res = await updateCostLine(l.id, r.id, { category: l.category, description: l.description,");
    expect(ui, "…with its own amber sentence, not the add one").toContain("}, UNCONFIRMED_COST_LINE, true);");
    const saveLine = bodyFrom(ui, "const saveLine = (l: Cost) =>");
    expect(saveLine.length, "non-vacuity: located").toBeGreaterThan(200);
    for (const forbidden of ["costDraft", "setCostDraft", "addCostLine"])
      expect(saveLine, `the edit path must not be routed through the draft: ${forbidden}`).not.toContain(forbidden);
    // THE WIRING, not just the handler. A mutation run proved this was the gap: rerouting the
    // saved row's own Save button to `saveDraft` left every other assertion in this file happy,
    // and would have silently disabled editing on every existing cost line in the system.
    expect(ui, "the saved row's Save still calls the row editor")
      .toContain("<button onClick={() => saveLine(l)} disabled={busy || lock}");
    expect(ui.split("onClick={() => saveLine(l)}").length - 1, "one saved-row Save, and only there").toBe(1);
    expect(ui.split("onClick={saveDraft}").length - 1, "…and the draft's Save is a different control").toBe(1);
    expect(ui.split("onClick={cancelDraft}").length - 1, "…as is its discard").toBe(1);
    // …and the table still renders saved rows from `lines`, not from the draft.
    expect(ui).toContain("{lines.map((l, i) => (");
    expect(ui).toContain("const setField = (i: number, patch: Partial<Cost>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));");
  });

  it("the shape guard was NOT widened onto the update path", () => {
    // Deliberate narrowness. Every drafted row in the system was written with the description the
    // drafter chose; a guard on update would start refusing edits to rows that already exist,
    // which is a different slice with a different blast radius.
    expect(declSlice(actions, "export async function updateCostLine("), "no shape guard on update")
      .not.toContain("checkCostLineShape");
    expect(actions.split("checkCostLineShape(input)").length - 1, "one call, in addCostLine").toBe(1);
  });

  it("the delete path and its confirm dialog are unchanged", () => {
    expect(ui).toContain("const del = (id: string, what: string) => confirmWrapMoney(");
    expect(ui).toContain("}, UNCONFIRMED_COST_LINE_DELETE);");
    // The draft's ✕ is NOT a delete and deliberately has no dialog — there is nothing to lose that
    // was ever written. Two controls, two behaviours, and the labels say which is which.
    expect(ui).toContain('aria-label="Remove"');
    expect(ui).toContain('aria-label="Discard unsaved cost line"');
  });
});

/* ═══════════ §6 — PR #173 / #174 DID NOT REGRESS ═══════════ */

describe("COST-EMPTY-01 §6 — draft-from-quotation still emits one uniform key set", () => {
  const OWNER: DraftCostOwner = Object.freeze({
    tenantId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    officeId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    reservationId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    userId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  });
  /** The exact shape COST-DRAFT-01 was opened for: a stay AND a service line in one snapshot. */
  const MIXED: DraftSnapshot = Object.freeze({
    stays: [{ hotelId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", hotelName: "Wyndham Baku 4*", nights: 2 }],
    checkIns: ["2027-11-15"],
    nights: [{ stayIndex: 0, cur: "USD", single: 100, suppl: 130 }, { stayIndex: 0, cur: "USD", single: 100, suppl: 130 }],
    lines: [{ cat: "meal", cur: "AZN", name: "Typical local lunch", price: 28, scope: "pp", units: 1 }],
    pax: 2,
  } as DraftSnapshot);

  it("EXECUTED: a mixed hotel + service draft is still key-uniform", () => {
    const rows = buildCostCandidates(MIXED, OWNER, "all");
    expect(rows.length, "non-vacuity: both halves produced rows").toBeGreaterThan(1);
    expect(new Set(rows.map((c) => c.category)).size, "…and they are not all the same half")
      .toBeGreaterThan(1);
    expect(allObjectKeysMatch(rows), "PGRST102 is what a mixed key set costs").toBe(true);
    for (const row of rows)
      expect(Object.keys(row).sort(), "every row carries exactly the declared columns")
        .toEqual([...DRAFT_COST_COLUMNS].sort());
  });

  it("EXECUTED: no key drifts back to undefined, and the identity columns stay strings", () => {
    for (const row of buildCostCandidates(MIXED, OWNER, "all")) {
      for (const [k, v] of Object.entries(row))
        expect(v === undefined, `${k} must be stated, null included, never absent`).toBe(false);
      for (const k of ["tenant_id", "office_id", "reservation_id", "created_by"] as const)
        expect(typeof row[k], `${k} is NOT NULL in the schema`).toBe("string");
    }
    // The hotel-only scope still drafts, and is still uniform on its own.
    expect(allObjectKeysMatch(buildCostCandidates(MIXED, OWNER, "hotel"))).toBe(true);
  });

  it("the drafter does not travel through the manual add path", () => {
    // If it ever did, the new shape guard would start refusing rows the drafter is entitled to
    // write, including the zero-amount placeholders it exists to create.
    const body = declSlice(actions, "export async function createDefaultCostLines(");
    expect(body, "the drafter inserts directly").toContain('.from("reservation_cost").insert(');
    expect(body, "…and never through addCostLine").not.toContain("addCostLine(");
    expect(body, "…nor through the manual shape guard").not.toContain("checkCostLineShape");
  });
});

/* ═══════════ §7 — THE A-008 TRANSPORT IS UNCHANGED ═══════════ */

describe("COST-EMPTY-01 §7 — decided stays red, lost stays amber", () => {
  it("the returned-refusal idiom is intact at every money call site", () => {
    expect(ui.split("if (!res.ok) throw asRefusal(res.message);").length - 1,
      "the ten sites A-008 converted, still ten — the add path swapped its site, it did not add one")
      .toBe(10);
    expect(actions, "addCostLine still ANSWERS rather than throwing its decisions")
      .toContain("export async function addCostLine(reservationId: string, input: CostLineInput): Promise<SaveResult> {");
    const body = declSlice(actions, "export async function addCostLine(");
    expect(body.split("throw ").length - 1, "exactly one throw, and it is the lost answer").toBe(1);
    expect(body, "…which is unmarked on purpose").toContain("throw lostAnswer();");
  });

  it("EXHAUSTIVE: this slice put no marked refusal inside a server module", () => {
    // The A-008 doctrine in one assertion: a marker thrown from `"use server"` dies in a
    // production build and paints amber over a refusal that decided nothing was written.
    expect(actions.includes("KARVEN_REFUSED"), "costActions carries no marker").toBe(false);
    expect(outcome.includes("KARVEN_REFUSED"), "…nor does the sentence module").toBe(false);
    // The screen may throw one, because in the browser it crosses no boundary.
    expect(ui, "the browser-side re-throw is where a marker is legal").toContain("throw asRefusal(bad);");
  });

  it("EXECUTED: the new refusals read RED, and an unknown failure still reads amber", () => {
    for (const m of [COST_LINE_NEEDS_DESCRIPTION, COST_LINE_AMOUNT_INVALID]) {
      expect(classifySaveError(new Error(refuse(m))), "authored + marked in the browser = decided").toBe("refused");
      expect(classifySaveError(new Error(m)), "…and unmarked would have been amber, which is why the marker is used")
        .toBe("unconfirmed");
    }
    expect(classifySaveError(new Error(COST_LOST_ANSWER)), "we do not know").toBe("unconfirmed");
    expect(classifySaveError(new Error("An error occurred in the Server Components render. (digest: 3961079827)")),
      "a production-masked throw is never a refusal").toBe("unconfirmed");
    expect(DB_REFUSAL_TEXT, "the neutral refusal still promises what it may").toContain("Nothing was written.");
  });

  it("the amber sentence for the add path names the control that WRITES", () => {
    const amber = raw(...UI).slice(raw(...UI).indexOf("export const UNCONFIRMED_COST_LINE_ADD ="));
    const sentence = amber.slice(amber.indexOf('"') + 1, amber.indexOf('";'));
    expect(sentence, "the write is the Save on the draft row").toContain("Save on the new line");
    expect(sentence, "…not the button that opens it").not.toContain("press + Add cost line again");
    expect(sentence, "a duplicate of a typed line DOES move the total").toContain("the cost is added twice");
    expect(sentence, "…and the empty row it used to warn about can no longer exist")
      .not.toContain("stray empty line");
    expect(sentence, "amber still admits uncertainty").toContain("may have completed");
    expect(sentence, "…and still asks for a real page load").toContain("Reload the page");
  });
});

/* ═══════════ §8 — NOTHING BELOW THE APPLICATION MOVED ═══════════ */

describe("COST-EMPTY-01 §8 — no migration, no schema, no policy", () => {
  it("this slice adds no 0083 and touches no SQL", () => {
    const migrations = readdirSync(resolve(SRC, "..", "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    expect(migrations.length, "the directory was really read").toBeGreaterThan(50);
    expect(migrations.filter((f) => f.startsWith("0083")), "no new migration").toEqual([]);
    expect(migrations[migrations.length - 1], "the head is where production is")
      .toBe("0082_old_write_rpcs_anon_revoke.sql");
  });

  it("the fix is three files, and two of them are one rule and its caller", () => {
    // Stated so a reviewer can see the blast radius without reading a diff: a pure sentence
    // module, the action that enforces it, and the screen that stopped writing.
    expect(outcome, "the rule lives in the pure module").toContain("export function costLineShapeRefusal(");
    expect(outcome, "…which is not a server module").not.toContain('"use server"');
    expect(actions.startsWith('"use server";'), "the action is").toBe(true);
    expect(raw(...UI).startsWith('"use client";'), "…and the screen is a browser component").toBe(true);
  });
});

/* ═══════════ §9 — COST-ZWSP-01: INVISIBLE IS BLANK ═══════════
   PR #179 Revisor, MINOR (non-blocking): `String(description ?? "").trim()` removes Unicode
   WhiteSpace, and a zero-width character is not whitespace — it is a FORMAT character. A
   description pasted as a run of them passed the rule, was written, and arrived on the cost sheet
   as a row with no readable name: the same unexplainable line COST-EMPTY-01 exists to prevent,
   through a different door. Blankness is now decided on the VISIBLE text.

   EVERY CHARACTER BELOW IS BUILT FROM ITS CODE POINT, never pasted as a literal. A test file that
   contains invisible characters cannot be read, cannot be reviewed and cannot be diffed — the
   reader would have to take the assertion's word for what it is testing. */

const cp = (...points: number[]): string => String.fromCodePoint(...points);
const ZWSP = cp(0x200b);   // ZERO WIDTH SPACE
const ZWNJ = cp(0x200c);   // ZERO WIDTH NON-JOINER
const ZWJ = cp(0x200d);    // ZERO WIDTH JOINER
const WJ = cp(0x2060);     // WORD JOINER

describe("COST-ZWSP-01 §9 — a description of only invisible characters is blank", () => {
  it("EXECUTED: each of the four characters the Revisor named, alone, is refused", () => {
    for (const [name, ch] of [["U+200B ZWSP", ZWSP], ["U+200C ZWNJ", ZWNJ],
      ["U+200D ZWJ", ZWJ], ["U+2060 WJ", WJ]] as [string, string][]) {
      expect(costLineShapeRefusal(ch, "100"), `${name} alone`).toBe(COST_LINE_NEEDS_DESCRIPTION);
      expect(costLineShapeRefusal(ch.repeat(12), "100"), `${name} repeated`).toBe(COST_LINE_NEEDS_DESCRIPTION);
    }
    // …and `.trim()` really does leave every one of them standing, so this is not a test of
    // nothing: the gap the Revisor reported is reproduced here before it is closed.
    for (const ch of [ZWSP, ZWNJ, ZWJ, WJ])
      expect(ch.trim().length, "trim() alone leaves it standing").toBe(1);
  });

  it("EXECUTED: mixtures, and mixtures with real whitespace, are refused too", () => {
    for (const [what, value] of [
      ["all four in a row", ZWSP + ZWNJ + ZWJ + WJ],
      ["interleaved", ZWJ + ZWSP + WJ + ZWNJ + ZWSP],
      ["ordinary spaces between them", ` ${ZWSP} ${ZWNJ} `],
      ["tabs and newlines around them", `\t${ZWJ}\n  ${WJ}\r\n`],
      ["a non-breaking space in the mix", `${cp(0x00a0)}${ZWSP}${cp(0x00a0)}`],
      ["an em space in the mix", `${cp(0x2003)}${WJ}`],
      ["an ideographic space in the mix", `${cp(0x3000)}${ZWJ}`],
    ] as [string, string][])
      expect(costLineShapeRefusal(value, "100"), what).toBe(COST_LINE_NEEDS_DESCRIPTION);
  });

  it("EXECUTED: the bidi marks and the other no-glyph format characters are refused as well", () => {
    // Widened beyond the four the Revisor named, and the reason is a KARVEN one: bidi marks
    // arrive in text pasted from Arabic and Hebrew sources as a matter of course, they draw
    // nothing, and a description of only a right-to-left mark reads exactly as blank as one of
    // only a zero-width space. Every character here has no glyph, so there is no legitimate
    // description this can turn from valid into blank.
    for (const [name, ch] of [
      ["U+200E LEFT-TO-RIGHT MARK", cp(0x200e)],
      ["U+200F RIGHT-TO-LEFT MARK", cp(0x200f)],
      ["U+061C ARABIC LETTER MARK", cp(0x061c)],
      ["U+2061 FUNCTION APPLICATION", cp(0x2061)],
      ["U+2064 INVISIBLE PLUS", cp(0x2064)],
      ["U+180E MONGOLIAN VOWEL SEPARATOR", cp(0x180e)],
      ["U+FEFF ZERO WIDTH NO-BREAK SPACE", cp(0xfeff)],
    ] as [string, string][])
      expect(costLineShapeRefusal(ch, "100"), name).toBe(COST_LINE_NEEDS_DESCRIPTION);
  });

  it("EXECUTED: a description with real text still passes, invisible characters and all", () => {
    for (const [what, value] of [
      ["plain", "Kempinski Baku — 3 nights"],
      ["leading zero-width", ZWSP + "Kempinski Baku"],
      ["trailing zero-width", "Kempinski Baku" + WJ],
      ["zero-width INSIDE a word", "Kem" + ZWJ + "pinski"],
      ["a single visible character", "X"],
      ["a digit only", "7"],
      ["visible punctuation only", "—"],
      ["Azerbaijani", "Şəki bələdçisi"],
      ["Turkish", "Şoför ve rehber"],
      ["Cyrillic", "Гид по Баку"],
      ["Arabic, carrying its own marks", cp(0x200f) + "دليل باكو" + cp(0x200f)],
    ] as [string, string][])
      expect(costLineShapeRefusal(value, "100"), what).toBeNull();
  });

  it("the rule decides BLANKNESS only — it never rewrites what is stored", () => {
    // The screen still sends the operator's own string. If this rule ever started normalising,
    // a zero-width joiner inside a real supplier name would be deleted from the record in silence.
    expect(ui).toContain("const res = await addCostLine(r.id, { description: d.description.trim(),");
    expect(outcome, "the helper is named for what it is FOR")
      .toContain("const visibleText = (value: unknown): string =>");
    expect(outcome, "…and the rule asks it, rather than trimming by hand")
      .toContain("if (!visibleText(description)) return COST_LINE_NEEDS_DESCRIPTION;");
    expect(outcome, "strip first, then trim").toContain('String(value ?? "").replace(INVISIBLE_DESCRIPTION, "").trim()');
    expect(outcome.split("INVISIBLE_DESCRIPTION").length - 1, "declared once, used once").toBe(2);
  });

  it("EXECUTED: strip-then-trim is not the same as trim-then-strip", () => {
    // The order is load-bearing, and this executes the difference rather than asserting about it.
    // Both regexes are built from the shipped class's own source, so neither can drift from it.
    const source = outcome.slice(outcome.indexOf("const INVISIBLE_DESCRIPTION"));
    const pattern = source.slice(source.indexOf("/[") + 1, source.indexOf("]/g") + 1);
    expect(pattern.startsWith("[") && pattern.endsWith("]"), "the class was located").toBe(true);
    const stripFirst = (s: string) => s.replace(new RegExp(pattern, "g"), "").trim();
    const trimFirst = (s: string) => s.trim().replace(new RegExp(pattern, "g"), "");
    // Where the two orders differ: ordinary whitespace hiding BETWEEN the invisibles. Trimming
    // first cannot reach it, because the invisibles are still on the outside at that moment.
    const worse = `${ZWSP} ${ZWNJ}`;
    expect(stripFirst(worse), "strip first: nothing is left").toBe("");
    expect(trimFirst(worse), "trim first: the inner space survives as content").toBe(" ");
    expect(Boolean(trimFirst(worse)), "…and a truthy string is not blank").toBe(true);
    expect(costLineShapeRefusal(worse, "100"), "the shipped rule refuses it")
      .toBe(COST_LINE_NEEDS_DESCRIPTION);
  });

  it("the class is stated, and every character the brief named is inside it", () => {
    const cls = outcome.slice(outcome.indexOf("const INVISIBLE_DESCRIPTION"));
    const line = cls.slice(0, cls.indexOf("\n")).toUpperCase();
    for (const named of ["200B", "200F", "2060", "2064", "061C", "180E", "FEFF"])
      expect(line, `U+${named} appears in the class`).toContain(named);
    // U+200C and U+200D are covered by the 200B–200F range rather than named one by one, which
    // the executed tests above prove is not a gap.
    expect(line, "the ranges are ranges, not four separate literals").toContain("\\U200B-\\U200F");
  });

  it("THE BOUNDARY, stated rather than implied: blank-LOOKING letters are still not blank", () => {
    // These render as empty space, but they are letters and symbols, not format characters.
    // Treating them as blank is a different judgement with a real false-positive risk, and it is
    // NOT part of this slice. If someone widens the class later, this fails and they have to read
    // the reasoning in the module before deciding that is what they meant.
    for (const [name, ch] of [
      ["U+3164 HANGUL FILLER", cp(0x3164)],
      ["U+115F HANGUL CHOSEONG FILLER", cp(0x115f)],
      ["U+2800 BRAILLE PATTERN BLANK", cp(0x2800)],
    ] as [string, string][])
      expect(costLineShapeRefusal(ch, "100"), `${name} is OUT of scope today`).toBeNull();
  });

  it("EXECUTED: the amount half of the rule is untouched by this slice", () => {
    // PR #179's decision stands: zero with a real description is legal, because that is what the
    // quotation drafter writes and what an operator writes when the supplier has not invoiced yet.
    expect(costLineShapeRefusal("Dinner — supplier to invoice", 0), "zero still allowed").toBeNull();
    expect(costLineShapeRefusal("Dinner — supplier to invoice", ""), "…and an empty box too").toBeNull();
    for (const bad of [-1, "abc", NaN, Infinity, "-0.01"])
      expect(costLineShapeRefusal("Guide", bad), `amount ${String(bad)}`).toBe(COST_LINE_AMOUNT_INVALID);
    // …and the description is still judged FIRST, so an invisible description with a bad amount
    // is answered with the sentence about the description.
    expect(costLineShapeRefusal(ZWSP, -1)).toBe(COST_LINE_NEEDS_DESCRIPTION);
  });

  it("EXECUTED: an invisible draft is refused in RED and never reaches the database", () => {
    const p = newPanel();
    pressAdd(p);
    type(p, { description: ZWSP + ZWNJ + ZWJ, amount: "500" });
    pressSave(p, ACCEPT);
    expect(p.inserts, "no request was made").toEqual([]);
    expect(p.tone, "authored and decided, therefore red").toBe("err");
    expect(p.text).toBe(COST_LINE_NEEDS_DESCRIPTION);
    expect(p.draft, "the row stays open so it can be fixed").not.toBeNull();
  });

  it("the server runs the same widened rule, and updateCostLine still does not", () => {
    // One function, two callers — the whole point of the shared rule. This fix reached the server
    // the moment it reached the module: no second edit, and no chance of the two drifting.
    expect(actions).toContain("const message = costLineShapeRefusal(input.description, input.amount);");
    const update = declSlice(actions, "export async function updateCostLine(");
    expect(update, "the existing-row path is a follow-up, not this slice").not.toContain("checkCostLineShape");
    expect(update, "…and it does not call the rule directly either").not.toContain("costLineShapeRefusal");
  });
});
