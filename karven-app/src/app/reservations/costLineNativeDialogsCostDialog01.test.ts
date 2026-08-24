//
// COST-DIALOG-01 — THE SUPPLIER COST LINES MONEY FLOW STOPS ASKING THE BROWSER.
//
// Two questions on the cost sheet were asked by native dialogs:
//
//     window.confirm("Delete the cost line \"…\"?")                       ← the ✕ on a saved row
//     window.prompt("The tour has started. Enter a reason …")             ← the correction reason
//
// Both are replaced by in-page dialogs. The reasons are operational, not decorative:
//
//   · A NATIVE MODAL FREEZES THE RENDERER, and therefore also freezes browser automation. The one
//     money flow that most needs a reproducible production smoke was the flow that could not have
//     one — a smoke run that touches ✕ loses its control channel until a human dismisses the box.
//   · A BROWSER MAY REFUSE TO SHOW IT AT ALL. Chrome's "prevent this page from creating additional
//     dialogs" makes `confirm()` return false and `prompt()` return null for the rest of the
//     session, silently. Delete then does nothing, forever, with no way for the operator to know.
//   · `prompt()` CANNOT VALIDATE. It cannot say "that reason is empty" and stay open, which is why
//     the old code discarded an empty answer and sent NO reason — and the server then refused the
//     whole edit with a sentence about a reason the operator believed they had given.
//   · IT IS NOT THIS PRODUCT'S VOICE. Every other question and refusal on this screen is authored.
//
// WHAT DID NOT CHANGE, and §6 is what proves it: the server rules. deleteCostLine, updateCostLine,
// assertCanEditMoney, RLS and CORRECTION_REASON_REQUIRED are untouched. So are COST-EMPTY-01
// (Add writes nothing until Save), COST-ZWSP-01/COST-CTRL-01 (an invisible-only description is
// refused), and COST-OFFICE-01 (an office change preserves unsaved typing and says so).
//
// SCOPE, STATED SO IT CANNOT DRIFT. This slice owns the cost-line delete and the correction
// reason. Every OTHER native dialog in the application is inventoried in §2 and deliberately left
// alone — widening quietly is the failure mode this file exists to make loud.
//
// TESTS AND UI ONLY. No migration, no schema, no policy, no grant — pinned in §7.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DELETE_COST_LINE_TITLE, DELETE_COST_LINE_BODY, DELETE_COST_LINE_CONFIRM, DELETE_COST_LINE_CANCEL,
  CORRECTION_REASON_TITLE, CORRECTION_REASON_HINT, CORRECTION_REASON_EMPTY,
  CORRECTION_REASON_SUBMIT, CORRECTION_REASON_CANCEL, COST_LINE_DIALOG_MESSAGES,
  deleteCostLineQuestion, correctionReasonQuestion, correctionReasonRefusal, correctionReasonValue,
} from "../../lib/reservation/costLineDialogs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
/** Comment-stripped. A claim about SHIPPED CODE must never be satisfied by prose about it — and
 *  this file is the worst case for that, because the screen's own comments quote both deleted
 *  dialogs verbatim to explain why they are gone. An un-stripped search would find the disease and
 *  report it as the cure. */
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const code = (...p: string[]): string => strip(raw(...p));

const ui = code("app", "reservations", "[id]", "ReservationDetailClient.tsx");
const dialogs = code("lib", "reservation", "costLineDialogs.ts");
const count = (hay: string, needle: string): number => hay.split(needle).length - 1;
/** One statement, opener to the depth-zero semicolon. Not a bracket-matcher: `const f = () => …`
 *  closes its parameter list before the body starts, so a matcher would return fourteen empty
 *  characters and make every "must not contain" below pass vacuously. */
const bodyFrom = (src: string, opener: string): string => {
  const at = src.indexOf(opener);
  if (at < 0) return "";
  let depth = 0, quote = "";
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

/* ═══════════ §1 — THE WORDS, AND THE ONE RULE, EXECUTED ═══════════ */

describe("COST-DIALOG-01 §1 — the authored sentences live in one pure module", () => {
  it("every sentence the dialogs say is exported, and the screen says no others", () => {
    expect(COST_LINE_DIALOG_MESSAGES.length, "non-vacuity: the list is populated").toBe(9);
    for (const s of COST_LINE_DIALOG_MESSAGES) {
      // A floor, not a style rule: an EMPTY string would satisfy every `toContain` in this file.
      // "Keep it" is deliberately seven characters — a button label, not a sentence.
      expect(s.trim().length, `an empty sentence would satisfy every toContain below: ${s}`).toBeGreaterThan(4);
      expect(s, "no raw technical text may reach an operator").not.toMatch(
        /digest|PGRST|42501|row-level|constraint|foreign key|TypeError|undefined|null/i,
      );
    }
    // Each exported sentence must actually BE in the list. Without this the inventory could go
    // stale while a dialog kept saying something no guard had ever looked at — and the emptiness
    // and raw-text checks above would sail past it, because they only walk the list.
    for (const s of [
      DELETE_COST_LINE_TITLE, DELETE_COST_LINE_BODY, DELETE_COST_LINE_CONFIRM, DELETE_COST_LINE_CANCEL,
      CORRECTION_REASON_TITLE, CORRECTION_REASON_HINT, CORRECTION_REASON_EMPTY,
      CORRECTION_REASON_SUBMIT, CORRECTION_REASON_CANCEL,
    ]) expect(COST_LINE_DIALOG_MESSAGES, `exported but not inventoried: ${s}`).toContain(s);
    // The screen must READ them, never restate them: a second copy is how a reworded dialog keeps
    // passing a test that still asserts the old words.
    for (const token of [
      "DELETE_COST_LINE_TITLE", "DELETE_COST_LINE_BODY", "DELETE_COST_LINE_CONFIRM",
      "DELETE_COST_LINE_CANCEL", "CORRECTION_REASON_TITLE", "CORRECTION_REASON_HINT",
      "CORRECTION_REASON_SUBMIT", "CORRECTION_REASON_CANCEL",
    ]) expect(ui, `the screen must render ${token} rather than a literal`).toContain(`{${token}}`);
  });

  it("EXECUTED: the delete question names the row, and a blank one is still nameable", () => {
    expect(deleteCostLineQuestion("Baku transfer")).toBe('Delete the cost line "Baku transfer"?');
    expect(deleteCostLineQuestion(""), "a blank description reads as the screen's own word for it")
      .toBe('Delete the cost line "Cost"?');
    const long = "x".repeat(200);
    expect(deleteCostLineQuestion(long).length, "a pasted supplier note cannot stretch the dialog")
      .toBeLessThan(90);
  });

  it("EXECUTED: the reason question names what is being changed", () => {
    expect(correctionReasonQuestion('the cost line "Baku transfer"'))
      .toBe('Why is the cost line "Baku transfer" being changed after the tour started?');
    expect(CORRECTION_REASON_HINT, "it must say the reason is kept").toMatch(/audit log/i);
    expect(CORRECTION_REASON_HINT, "…and that it is asked once").toMatch(/session/i);
  });

  it("EXECUTED: an empty or whitespace-only reason is refused, a real one is not", () => {
    for (const empty of ["", "   ", "\t", "\n", null, undefined])
      expect(correctionReasonRefusal(empty), `blank must refuse: ${JSON.stringify(empty)}`)
        .toBe(CORRECTION_REASON_EMPTY);
    expect(correctionReasonRefusal("supplier re-issued the invoice"), "a real reason passes").toBeNull();
    expect(correctionReasonRefusal("  x  "), "one visible character is a reason").toBeNull();
    // The value SENT is trimmed, so the audit log never receives the operator's stray spaces.
    expect(correctionReasonValue("  supplier re-issued  ")).toBe("supplier re-issued");
    expect(correctionReasonValue(null)).toBe("");
  });

  it("the reason rule is DELIBERATELY not the invisible-character rule", () => {
    // COST-CTRL-01's reviewer asked us to stop widening that class. A description is read off a
    // cost sheet by someone reconciling a supplier invoice; a reason is read out of the audit log
    // beside the row, the timestamp and the actor. Different readers, different rule.
    expect(dialogs, "no second copy of the invisible-character regex").not.toContain("\\u200B");
    expect(dialogs, "…and no import of the description rule").not.toContain("costWriteOutcome");
    expect(bodyFrom(dialogs, "export function correctionReasonRefusal("), "plain trim, and it is stated")
      .toContain(".trim()");
  });

  it("the module is PURE — no React, no state, no side effects", () => {
    for (const forbidden of ["useState", "useRef", "import React", "window.", "document."])
      expect(dialogs, `the words module must stay pure: ${forbidden}`).not.toContain(forbidden);
  });
});

/* ═══════════ §2 — THE SOURCE GUARD, AND THE EXPLICIT INVENTORY ═══════════ */

describe("COST-DIALOG-01 §2 — no native dialog is reachable from the cost-line money flow", () => {
  it("window.prompt is GONE from the reservation screen entirely", () => {
    expect(ui, "the correction reason no longer asks the browser").not.toContain("window.prompt");
    expect(ui, "…nor by any other spelling").not.toContain("prompt(");
  });

  it("window.alert appears nowhere in the application", () => {
    for (const f of walk(join(SRC)))
      if (!/\.test\.tsx?$/.test(f))
        expect(code(...rel(f)), `${f} must not alert`).not.toContain("window.alert");
  });

  it("the cost-line DELETE no longer reaches a native confirm", () => {
    expect(ui).toContain("const del = (id: string, what: string) => setDeleteDialog({ id, what });");
    const del = bodyFrom(ui, "const del = (id: string, what: string) =>");
    expect(del.length, "non-vacuity: located").toBeGreaterThan(40);
    for (const forbidden of ["window.confirm", "confirmWrap", "deleteCostLine", "await"])
      expect(del, `✕ must only open the dialog: ${forbidden}`).not.toContain(forbidden);
  });

  it("no cost-line handler reaches confirmWrap or confirmWrapMoney any more", () => {
    for (const opener of [
      "const del = (id: string, what: string) =>",
      "const runDeleteCostLine = (id: string, what: string) =>",
      "const saveLine = (l: Cost) =>",
      "const saveDraft = () =>",
      "const cancelDraft = () =>",
      "const add = () => setCostDraft(",
    ]) {
      const body = bodyFrom(ui, opener);
      expect(body.length, `non-vacuity: ${opener} located`).toBeGreaterThan(30);
      for (const forbidden of ["window.confirm", "window.prompt", "confirmWrapMoney(", "confirmWrap("])
        expect(body, `${opener} must not reach ${forbidden}`).not.toContain(forbidden);
    }
  });

  it("the two surviving confirm helpers exist ONLY for the panels this slice does not own", () => {
    // They are still here on purpose. Commissions, optionals, holds, days, payments, guide cash,
    // segments and travellers all still use them, and converting those is a different slice with a
    // different blast radius. What must not happen is a cost-line control quietly rejoining them.
    expect(count(ui, "window.confirm("), "exactly the two helpers, and nothing else").toBe(2);
    expect(ui).toContain("const confirmWrap = (message: string, fn: () => Promise<unknown>) => { if (typeof window === \"undefined\" || window.confirm(message)) wrap(fn); };");
    expect(ui).toContain("const confirmWrapMoney = (message: string, fn: () => Promise<unknown>, unconfirmed = UNCONFIRMED_COST_LINE) => { if (typeof window === \"undefined\" || window.confirm(message)) wrapMoney(fn, unconfirmed); };");
    // …and its remaining MONEY callers are exactly two, both outside the cost table.
    expect(count(ui, "confirmWrapMoney(`Delete the commission"), "commission delete").toBe(1);
    expect(count(ui, "confirmWrapMoney(`Remove the optional"), "optional remove").toBe(1);
    // Exactly two CALLERS. The declaration reads `const confirmWrapMoney = (…`, so it does not
    // match this needle — which is what makes the number mean "call sites" and nothing else.
    expect(count(ui, "confirmWrapMoney("), "exactly those two callers, and no third").toBe(2);
  });

  it("THE INVENTORY — every other native dialog in the app is named, so widening is loud", () => {
    const owners = new Set<string>();
    for (const f of walk(SRC)) {
      if (/\.test\.tsx?$/.test(f)) continue;
      const src = code(...rel(f));
      if (src.includes("window.confirm") || src.includes("window.prompt")) owners.add(rel(f).join("/"));
    }
    expect([...owners].sort()).toEqual([
      "app/invoices/[id]/InvoiceClient.tsx",                 // void a payment; cancel an invoice
      "app/reservations/[id]/DirectDraftBar.tsx",            // discard / delete / cancel a reservation
      "app/reservations/[id]/DirectServicesPanel.tsx",       // cancel a service line
      "app/reservations/[id]/ReservationDetailClient.tsx",   // the two helpers pinned above
      "app/reservations/[id]/SupplierAssignmentPanel.tsx",   // supplier assignment
      "app/reservations/new/NewDirectReservationForm.tsx",   // dates in the past
      "app/suppliers/PayableSuppliersClient.tsx",            // registration second step
      "app/templates/TemplatesClient.tsx",                   // delete a template
      "app/users/UsersClient.tsx",                           // deactivate / reactivate a user
    ]);
  });
});

/* ═══════════ §3 — THE DELETE CONFIRMATION ═══════════ */

describe("COST-DIALOG-01 §3 — deleting a cost line asks in the page", () => {
  it("the dialog names the row and offers exactly two ways out", () => {
    expect(ui).toContain("{deleteCostLineQuestion(deleteDialog.what)}");
    expect(ui).toContain("{DELETE_COST_LINE_CONFIRM}");
    expect(ui).toContain("{DELETE_COST_LINE_CANCEL}");
    expect(DELETE_COST_LINE_CONFIRM, "the primary action repeats the verb, never \"OK\"")
      .toMatch(/delete/i);
    expect(DELETE_COST_LINE_BODY, "it says the loss is permanent").toMatch(/cannot be brought back/i);
  });

  it("CANCEL writes nothing — it is a setState and there is no action in it", () => {
    expect(ui).toContain('<button type="button" autoFocus onClick={() => setDeleteDialog(null)}');
    const cancelBtn = ui.slice(ui.indexOf('autoFocus onClick={() => setDeleteDialog(null)}'), ui.indexOf("{DELETE_COST_LINE_CANCEL}"));
    expect(cancelBtn.length, "non-vacuity: located").toBeGreaterThan(20);
    for (const forbidden of ["deleteCostLine", "wrapMoney", "await"])
      expect(cancelBtn, `Cancel must not ${forbidden}`).not.toContain(forbidden);
  });

  it("CONFIRM calls the delete path exactly once, and closes first", () => {
    expect(ui).toContain("onClick={() => { const d = deleteDialog; setDeleteDialog(null); runDeleteCostLine(d.id, d.what); }}");
    // One CALLER. The declaration is `const runDeleteCostLine = (…`, so it does not match — the
    // number therefore says "the write is reachable from exactly one place", which is the claim.
    expect(count(ui, "runDeleteCostLine("), "exactly one caller: the dialog's Delete button").toBe(1);
    expect(count(ui, "deleteCostLine(id, r.id)"), "one delete call site in the whole screen").toBe(1);
    const runner = bodyFrom(ui, "const runDeleteCostLine = (id: string, what: string) =>");
    expect(runner.length, "non-vacuity: located").toBeGreaterThan(120);
    expect(runner, "the write still goes through the money wrapper").toContain("wrapMoney(");
    expect(runner, "…and still carries the delete-specific amber sentence").toContain("UNCONFIRMED_COST_LINE_DELETE");
    expect(runner, "…and still refuses in red on a returned refusal").toContain("throw asRefusal(res.message)");
  });

  it("a service-line-owned row still cannot be deleted here", () => {
    expect(ui).toContain('<button onClick={() => del(l.id, l.description)} disabled={busy || lock || linkedCost.has(l.id)}');
    expect(ui, "…and it says why").toContain('Owned by a service line — cancel the service line in the panel above instead.');
    // The DIALOG must not become a way around the disabled button: it is only ever opened by ✕.
    expect(count(ui, "setDeleteDialog({ id, what })"), "one opener, and it is the ✕").toBe(1);
  });

  it("the dialog's own Delete button obeys the same lock as the row", () => {
    const confirmBtn = ui.slice(ui.indexOf("runDeleteCostLine(d.id, d.what)"), ui.indexOf("{DELETE_COST_LINE_CONFIRM}"));
    expect(confirmBtn, "a locked money screen must not delete from the dialog either")
      .toContain("disabled={busy || lock}");
  });
});

/* ═══════════ §4 — THE CORRECTION REASON ═══════════ */

describe("COST-DIALOG-01 §4 — the correction reason is asked in the page", () => {
  it("correctionReason() only READS the cache now — the asking moved in front of the write", () => {
    const fn = bodyFrom(ui, "function correctionReason(): string | undefined {");
    expect(ui, "the reader is unchanged in shape").toContain("return correctionReasonRef.current ?? undefined;");
    expect(fn, "it must not ask").not.toContain("prompt");
    expect(ui).toContain("function needsCorrectionReason(): boolean {");
    expect(ui).toContain("return started && !correctionReasonRef.current;");
  });

  it("EVERY caller that passes correctionReason() is gated — all five, counted", () => {
    // If one were left ungated it would send `undefined` after the tour starts and the server
    // would refuse the whole edit with a sentence about a reason the operator was never asked for.
    expect(count(ui, "correctionReason())"), "the five action call sites").toBe(5);
    // Five CALLERS. The declaration is `const withCorrectionReason = (…` and does not match, so
    // this number is exactly "how many writes are gated" — one per correctionReason() call site.
    expect(count(ui, "withCorrectionReason("), "five gated callers, one per call site").toBe(5);
    for (const site of [
      "const saveLine = (l: Cost) => withCorrectionReason(",
      "const sgField = (id: string, patch: Record<string, unknown>) => withCorrectionReason(",
    ]) expect(ui, `ungated call site: ${site}`).toContain(site);
    // the two selects and the commission status, gated inline
    expect(count(ui, 'withCorrectionReason(`the cost line "${(l.description || "Cost").slice(0, 60)}"`'), "save + office + variance").toBe(3);
    expect(count(ui, 'withCorrectionReason(`the commission "${(c.description || "Commission").slice(0, 60)}"`'), "commission status").toBe(1);
  });

  it("the gate runs the intended change UNCHANGED when no reason is needed", () => {
    const gate = bodyFrom(ui, "const withCorrectionReason = (what: string, run: () => void, revert: () => void = () => {}) => {");
    expect(gate.length, "non-vacuity: located").toBeGreaterThan(120);
    expect(gate, "no reason needed ⇒ the original closure runs immediately")
      .toContain("if (!needsCorrectionReason()) { run(); return; }");
    expect(gate, "…and otherwise NOTHING runs until the dialog is answered").toContain("setReasonDialog({ what, run, revert })");
    expect(gate, "the gate must not invent its own write").not.toContain("updateCostLine");
  });

  it("CANCEL writes nothing and puts the attempted control back", () => {
    const cancel = bodyFrom(ui, "const cancelReasonDialog = () => {");
    expect(cancel.length, "non-vacuity: located").toBeGreaterThan(80);
    // A REGEX, not a literal. The mutation run caught this: `.not.toContain("d.run()")` let a
    // mutant that wrote `d?.run()` straight through, and that mutant is precisely "Cancel writes".
    // Anything that INVOKES the stashed change, under any spelling, must fail here.
    expect(cancel, "the stashed change is dropped, never run").not.toMatch(/\brun\s*\(/);
    expect(cancel, "…and the touched control is reverted").toContain("d?.revert()");
    for (const forbidden of ["updateCostLine", "updateCommission", "updateSegment", "wrapMoney", "await"])
      expect(cancel, `Cancel must not ${forbidden}`).not.toContain(forbidden);
    // the two selects supply a revert; the free-text rows deliberately do not
    expect(count(ui, "() => setField(i, { office_id: prev }));"), "office reverts on cancel").toBe(1);
    expect(count(ui, "() => setField(i, { variance_reason: prev }));"), "variance reverts on cancel").toBe(1);
  });

  it("an EMPTY reason refuses locally, stays open, and sends nothing", () => {
    const submit = bodyFrom(ui, "const submitReasonDialog = () => {");
    expect(submit.length, "non-vacuity: located").toBeGreaterThan(150);
    expect(submit).toContain("const bad = correctionReasonRefusal(reasonText);");
    expect(submit, "refusing must RETURN before anything is cached or run")
      .toContain("if (bad) { setReasonError(bad); return; }");
    expect(submit.indexOf("if (bad)"), "the refusal is judged before the cache is written")
      .toBeLessThan(submit.indexOf("correctionReasonRef.current ="));
    expect(submit.indexOf("if (bad)"), "…and long before the change is run")
      .toBeLessThan(submit.indexOf("d.run()"));
    expect(ui, "the refusal is shown in the dialog, in the authored red tone")
      .toContain('<p role="alert" className="mt-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{reasonError}</p>');
  });

  it("a VALID reason is cached, then the original change runs — once", () => {
    const submit = bodyFrom(ui, "const submitReasonDialog = () => {");
    expect(submit).toContain("correctionReasonRef.current = correctionReasonValue(reasonText);");
    expect(count(submit, "d.run()"), "the stashed change runs exactly once").toBe(1);
    expect(submit.indexOf("setReasonDialog(null)"), "the dialog closes before the write starts, so it cannot be submitted twice")
      .toBeLessThan(submit.indexOf("d.run()"));
  });
});

/* ═══════════ §5 — KEYBOARD AND SCREEN-READER OPERATION ═══════════ */

describe("COST-DIALOG-01 §5 — both dialogs are operable without a mouse", () => {
  it("each is a labelled modal dialog", () => {
    expect(count(ui, 'role="dialog"'), "two dialogs, both announced as such").toBe(2);
    expect(count(ui, 'aria-modal="true"'), "…and both modal").toBe(2);
    for (const id of ["cost-line-delete-title", "cost-correction-reason-title"]) {
      expect(ui, `${id} must label its dialog`).toContain(`aria-labelledby="${id}"`);
      expect(ui, `${id} must exist as an element`).toContain(`id="${id}"`);
    }
  });

  it("Escape closes each one without writing", () => {
    expect(ui).toContain('onKeyDown={(e) => { if (e.key === "Escape") setDeleteDialog(null); }}');
    expect(ui).toContain('onKeyDown={(e) => { if (e.key === "Escape") cancelReasonDialog(); }}');
  });

  it("focus enters the dialog, and the safe action holds it on the destructive one", () => {
    expect(ui, "the delete dialog focuses KEEP, so Enter cannot delete by reflex")
      .toContain('autoFocus onClick={() => setDeleteDialog(null)}');
    expect(ui, "the reason dialog focuses the box the operator has to fill").toContain("autoFocus\n              rows={3}");
  });

  it("Enter submits the reason when it is valid; Shift+Enter still writes a newline", () => {
    expect(ui).toContain('onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submitReasonDialog(); } }}');
  });

  it("the reason box is named and marks itself invalid", () => {
    expect(ui).toContain('aria-label="Reason for this correction"');
    expect(ui).toContain("aria-invalid={reasonError ? true : undefined}");
  });

  it("nothing decorative was added to a money control", () => {
    for (const forbidden of ["animate-", "<img", "emoji", "🎉", "gradient"])
      expect(bodyFrom(ui, "{deleteDialog && ("), `an operational dialog has no ${forbidden}`).not.toContain(forbidden);
  });
});

/* ═══════════ §6 — THE FOUR SLICES BEFORE THIS ONE DID NOT REGRESS ═══════════ */

describe("COST-DIALOG-01 §6 — #179 / #180 / #181 / #182 are untouched", () => {
  it("COST-EMPTY-01 — Add still writes nothing until Save, and discard writes nothing at all", () => {
    expect(ui).toContain('const add = () => setCostDraft({ category: "other", office_id: r.office_id, description: "", amount: "", currency: "USD", status: "pending" });');
    expect(ui).toContain("const cancelDraft = () => setCostDraft(null);");
    const cancel = bodyFrom(ui, "const cancelDraft = () =>");
    for (const forbidden of ["addCostLine", "deleteCostLine", "wrapMoney", "await"])
      expect(cancel, `discard must not ${forbidden}`).not.toContain(forbidden);
    expect(count(ui, "addCostLine(r.id,"), "one add call site, inside saveDraft").toBe(1);
  });

  it("COST-ZWSP-01 / COST-CTRL-01 — an invisible-only description is still refused", () => {
    const save = bodyFrom(ui, "const saveDraft = () =>");
    expect(save.length, "non-vacuity: located").toBeGreaterThan(200);
    expect(save).toContain("const bad = costLineShapeRefusal(d.description, d.amount);");
    expect(save, "…and it refuses before the action is called").toContain("if (bad) throw asRefusal(bad);");
    expect(save.indexOf("costLineShapeRefusal"), "the rule is run BEFORE the write")
      .toBeLessThan(save.indexOf("addCostLine(r.id,"));
  });

  it("COST-EMPTY-01 — a zero amount with a visible description is still legal", () => {
    // The screen sends what was typed; the rule that lets 0 through lives in costWriteOutcome and
    // is tested there. What this file owns is that the dialogs did not sneak a second rule in.
    expect(bodyFrom(ui, "const saveDraft = () =>"), "no amount rule was added on the screen")
      .not.toContain("amount > 0");
  });

  it("COST-OFFICE-01 — an office change still preserves unsaved typing and still says so", () => {
    expect(ui).toContain("const otherEdits = seedRow ? costRowDirtyFields(seedRow, l).filter((f) => f !== \"office_id\") : [];");
    expect(ui).toContain('${otherEdits.length ? " " + COST_LINE_OTHER_EDITS_UNSAVED : ""}');
    expect(count(ui, "COST_LINE_OTHER_EDITS_UNSAVED : \"\"}"), "office and variance both warn").toBe(2);
    expect(ui, "the field-level merge is untouched").toContain("mergeCostLines");
    // A CLEAN office change must still say nothing extra: the warning is conditional, not constant.
    expect(ui, "the sentence is appended only when something else is dirty")
      .not.toContain('.` + " " + COST_LINE_OTHER_EDITS_UNSAVED');
  });

  it("the gate cannot re-derive an edit — it forwards the closure whole", () => {
    // The mutation that matters: a gate that rebuilt the call from the dialog's own state would
    // send a DIFFERENT change from the one the operator made, and every other test here would pass.
    const gate = bodyFrom(ui, "const withCorrectionReason = (what: string, run: () => void, revert: () => void = () => {}) => {");
    for (const forbidden of ["updateCostLine", "updateCommission", "updateSegment", "addCostLine", "deleteCostLine"])
      expect(gate, `the gate must not call ${forbidden} itself`).not.toContain(forbidden);
    const submit = bodyFrom(ui, "const submitReasonDialog = () => {");
    for (const forbidden of ["updateCostLine", "updateCommission", "updateSegment"])
      expect(submit, `submit must not call ${forbidden} itself`).not.toContain(forbidden);
  });
});

/* ═══════════ §7 — NOTHING BUT UI AND TESTS ═══════════ */

describe("COST-DIALOG-01 §7 — no migration, no schema, no policy, no grant", () => {
  it("the new module and the screen contain no SQL and no policy vocabulary", () => {
    for (const src of [dialogs, ui])
      for (const forbidden of ["create policy", "alter table", "grant ", "revoke ", "create or replace function"])
        expect(src.toLowerCase(), `no ${forbidden} may appear in a UI slice`).not.toContain(forbidden);
  });

  it("the migrations directory is untouched by this slice — 82 files, no 0083", () => {
    const migrations = readdirSync(resolve(SRC, "..", "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    expect(migrations.length, "the count production reports").toBe(82);
    expect(migrations.some((f) => f.startsWith("0083")), "no new migration").toBe(false);
  });
});

/* ── the walker, kept at the bottom because it is plumbing ─────────────────────────────────── */

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (/\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}
function rel(abs: string): string[] {
  return abs.slice(SRC.length + 1).split(/[\\/]/);
}
