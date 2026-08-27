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
  CORRECTION_REASON_SUBMIT, CORRECTION_REASON_CANCEL, CORRECTION_REASON_CANCELLED,
  COST_LINE_DIALOG_MESSAGES,
  deleteCostLineQuestion, correctionReasonQuestion, correctionReasonRefusal, correctionReasonValue,
} from "../../lib/reservation/costLineDialogs";
// REFUSED_SCREEN_VALUE_STALE is deliberately NOT imported: it lives in the "use client" screen and
// its wording is already owned by cc26CostSaveFeedback. What this file asserts is that the cancel
// path REACHES it by name — reusing the existing sentence instead of inventing a second one.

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
/** COST-ESC-01 — every backdrop's OPENING TAG, whole, `<div` to the `>` that closes it.
 *
 *  It exists because two pins in §5 used to freeze attribute ORDER — one matched
 *  `<div role="presentation" onKeyDown={…}` as a single literal, the other split on
 *  `<div role="presentation" onKeyDown=` and then read 220 characters as a guess at where a tag
 *  ends. Neither was ever the claim; both died the moment `tabIndex` and `onMouseDown` were added
 *  to the same element. A tag read whole can be asked what it CONTAINS, which is what the claims
 *  were always about, and it cannot be broken again by adding an attribute.
 *
 *  A naive `/<div role="presentation"[\s\S]*?>/` would stop at the first `>` — which is the one in
 *  `(e) =>`, inside a handler. So depth is tracked the way `bodyFrom` above tracks it, and the tag
 *  ends at the first `>` seen at depth zero, outside any string. */
const backdropTags = (src: string): string[] => {
  const OPEN = '<div role="presentation"';
  const out: string[] = [];
  let at = src.indexOf(OPEN);
  while (at >= 0) {
    let depth = 0, quote = "";
    for (let i = at; i < src.length; i++) {
      const ch = src[i];
      if (quote) { if (ch === "\\") i++; else if (ch === quote) quote = ""; continue; }
      if (ch === '"' || ch === "'" || ch === "`") { quote = ch; continue; }
      if (ch === "{") { depth++; continue; }
      if (ch === "}") { depth--; continue; }
      if (ch === ">" && depth === 0) { out.push(src.slice(at, i + 1)); break; }
    }
    at = src.indexOf(OPEN, at + OPEN.length);
  }
  return out;
};

/* ═══════════ §1 — THE WORDS, AND THE ONE RULE, EXECUTED ═══════════ */

describe("COST-DIALOG-01 §1 — the authored sentences live in one pure module", () => {
  it("every sentence the dialogs say is exported, and the screen says no others", () => {
    expect(COST_LINE_DIALOG_MESSAGES.length, "non-vacuity: the list is populated").toBe(10);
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
      CORRECTION_REASON_SUBMIT, CORRECTION_REASON_CANCEL, CORRECTION_REASON_CANCELLED,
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
    expect(ui).toContain("const del = (id: string, what: string) => { rememberOpener(); setDeleteDialog({ id, what }); };");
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
      // WIDENED by NATIVE-CATALOGUE-DIALOGS-01: the three /hotels dialogs called bare
      // `confirm(...)`, with no `window.` prefix, and were therefore invisible to this
      // inventory for as long as they existed. A bare call is the same native dialog.
      // WIDENED AGAIN by the NATIVE-CATALOGUE-DIALOGS-01 addendum (NIT-3): `alert` is the third
      // native dialog and was the one form this inventory never looked for. A bare alert( is as
      // page-freezing as a bare confirm(, and `setAlert(` is safely excluded by the word-char
      // guard because this regex is case-sensitive.
      if (src.includes("window.confirm") || src.includes("window.prompt") || src.includes("window.alert")
          || /(^|[^.\w])(confirm|prompt|alert)\s*\(/.test(src)) owners.add(rel(f).join("/"));
    }
    expect([...owners].sort()).toEqual([
      "app/constructor/ConstructorClient.tsx",               // discard the constructor draft
      "app/extra-services/ExtraServicesClient.tsx",          // deactivate an extra service
      "app/guides/GuidesClient.tsx",                         // delete a guide rate
      "app/invoices/[id]/InvoiceClient.tsx",                 // void a payment; cancel an invoice
      "app/offices/OfficesClient.tsx",                       // deactivate an office
      "app/optionals/OptionalsClient.tsx",                   // delete an optional
      "app/reservations/[id]/DirectDraftBar.tsx",            // discard / delete / cancel a reservation
      "app/reservations/[id]/DirectServicesPanel.tsx",       // cancel a service line
      "app/reservations/[id]/ReservationDetailClient.tsx",   // the two helpers pinned above
      "app/reservations/[id]/SupplierAssignmentPanel.tsx",   // supplier assignment
      "app/reservations/new/NewDirectReservationForm.tsx",   // dates in the past
      "app/templates/TemplatesClient.tsx",                   // delete a template
      "app/transport/TransportClient.tsx",                   // delete a contact; delete a route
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
    expect(ui).toContain('<button type="button" autoFocus onClick={closeDeleteDialog}');
    const closer = bodyFrom(ui, "const closeDeleteDialog = () =>");
    expect(closer.length, "non-vacuity: located").toBeGreaterThan(30);
    expect(closer, "…and it hands focus back to the ✕ that opened it").toContain("restoreOpenerFocus()");
    for (const forbidden of ["deleteCostLine", "wrapMoney", "await", "runDeleteCostLine"])
      expect(closer, `Cancel must not ${forbidden}`).not.toContain(forbidden);
  });

  it("CONFIRM calls the delete path exactly once, and closes first", () => {
    expect(ui).toContain("onClick={() => { const d = deleteDialog; setDeleteDialog(null); focusAfterDelete(); runDeleteCostLine(d.id, d.what); }}");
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
    const gate = bodyFrom(ui, "const withCorrectionReason = (what: string, run: () => void, revert?: () => void) => {");
    expect(gate.length, "non-vacuity: located").toBeGreaterThan(120);
    expect(gate, "no reason needed ⇒ the original closure runs immediately")
      .toContain("if (!needsCorrectionReason()) { run(); return; }");
    expect(gate, "…and otherwise NOTHING runs until the dialog is answered").toContain("setReasonDialog({ what, run, revert })");
    expect(gate, "the gate must not invent its own write").not.toContain("updateCostLine");
  });

  it("CANCEL writes nothing and puts the attempted control back", () => {
    const cancel = bodyFrom(ui, "const cancelReasonDialog = () => {");
    expect(cancel.length, "non-vacuity: located").toBeGreaterThan(80);
    // ADDENDUM MINOR-2 — NOT a literal and not even a call-shaped regex. `.not.toContain("d.run()")`
    // let `d?.run()` through in the first mutation round, and tightening it to /\brun\s*\(/ would
    // still let `d?.["run"]()` and `const g = d?.run; g?.call(d)` through. Those are the same bug
    // in four spellings, so the guard is now: this function does not contain the word at all.
    expect(cancel, "the stashed change is dropped — not invoked, aliased, extracted or bracketed")
      .not.toMatch(/run/i);
    expect(cancel, "…and the touched control is reverted when it can be").toContain("d.revert()");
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
      .toContain('<p id="cost-correction-reason-error" role="alert" className="mt-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{reasonError}</p>');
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

  it("Escape closes each one without writing, and it lives on the BACKDROP", () => {
    // ADDENDUM MINOR-3 — on the backdrop, not the card. A handler that lived only on the card
    // stops hearing Escape the moment focus leaves the card.
    //
    // COST-ESC-01 — RESTATED. This pin was one frozen literal:
    //   '<div role="presentation" onKeyDown={(e) => { if (e.key === "Escape") closeDeleteDialog(); }}'
    // which asserted the claim — "the backdrop closes on Escape" — and, by accident, also asserted
    // that onKeyDown is the first attribute after role and the last thing in that handler. Adding
    // `tabIndex` and `onMouseDown` to that element, which is the entire point of this slice, broke
    // the literal without weakening the claim by one letter. So the claim is restated as what it
    // always meant: for each dialog, ONE `role="presentation"` element, carrying an Escape handler
    // that calls that dialog's closer. Ordering is asserted nowhere, because it was never the point.
    const backdrops = backdropTags(ui);
    expect(backdrops.length, "non-vacuity: two backdrops located").toBe(2);
    expect(count(ui, 'role="presentation"'), "…and no third one appeared").toBe(2);
    expect(backdrops.filter((b) => b.includes('if (e.key === "Escape") closeDeleteDialog();')).length,
      "exactly one backdrop closes the DELETE dialog on Escape").toBe(1);
    expect(backdrops.filter((b) => b.includes('if (e.key === "Escape") cancelReasonDialog();')).length,
      "exactly one backdrop cancels the REASON dialog on Escape").toBe(1);
    for (const b of backdrops)
      expect(b, "Escape is handled on the backdrop element itself, not on the card").toContain("onKeyDown=");
  });

  it("the backdrop does NOT dismiss on click — a stray click must not cancel a money dialog", () => {
    // COST-ESC-01 — RESTATED. This pin used to `split` on the literal
    //   '<div role="presentation" onKeyDown='
    // and read the first 220 characters of each piece — a guess at where an opening tag ends. Both
    // halves of the guess died when `tabIndex` and `onMouseDown` pushed onKeyDown along and made
    // the tag longer. The claim is unchanged and now measured exactly, against the whole tag; and
    // it is STRONGER than before, because a backdrop can be made to dismiss by four spellings and
    // the old form only forbade one of them.
    const backdrops = backdropTags(ui);
    expect(backdrops.length, "non-vacuity: two backdrops located").toBe(2);
    for (const b of backdrops)
      for (const forbidden of ["onClick", "onDoubleClick", "onMouseUp", "onPointerUp"])
        expect(b, `a backdrop must not dismiss on ${forbidden}`).not.toContain(forbidden);
  });

  it("focus enters the dialog, and the safe action holds it on the destructive one", () => {
    expect(ui, "the delete dialog focuses KEEP, so Enter cannot delete by reflex")
      .toContain('autoFocus onClick={closeDeleteDialog}');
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
    const gate = bodyFrom(ui, "const withCorrectionReason = (what: string, run: () => void, revert?: () => void) => {");
    expect(gate.length, "non-vacuity: located").toBeGreaterThan(120);
    for (const forbidden of ["updateCostLine", "updateCommission", "updateSegment", "addCostLine", "deleteCostLine"])
      expect(gate, `the gate must not call ${forbidden} itself`).not.toContain(forbidden);
    const submit = bodyFrom(ui, "const submitReasonDialog = () => {");
    for (const forbidden of ["updateCostLine", "updateCommission", "updateSegment"])
      expect(submit, `submit must not call ${forbidden} itself`).not.toContain(forbidden);
  });
});

/* ═══════════ §8 — THE ADDENDUM: CANCEL SPEAKS, ORDERING IS PINNED, FOCUS IS TRAPPED ═══════════ */

describe("COST-DIALOG-01 §8 MAJOR-1 — cancelling the reason dialog is never silent", () => {
  it("cancelling always says the change was cancelled and nothing was written", () => {
    expect(CORRECTION_REASON_CANCELLED, "it must name the outcome").toMatch(/cancelled/i);
    expect(CORRECTION_REASON_CANCELLED, "…and the fact an operator actually needs").toMatch(/nothing was written/i);
    const cancel = bodyFrom(ui, "const cancelReasonDialog = () => {");
    expect(cancel, "the message is set, not left to silence").toContain("setMsg(CORRECTION_REASON_CANCELLED)");
  });

  it("a call site that CAN revert gets the plain sentence — the control snapped back in front of them", () => {
    const cancel = bodyFrom(ui, "const cancelReasonDialog = () => {");
    // COST-TONE-01 — RESTATED. This pin was one frozen statement:
    //   'if (d.revert) { d.revert(); setMsg(CORRECTION_REASON_CANCELLED); return; }'
    // It asserted three things — the control is snapped back, the PLAIN sentence is what is shown,
    // and the branch RETURNS so the stale-screen branch below cannot also run — and, by accident, a
    // fourth: that nothing else may ever appear on that line. Setting the box's TONE there is the
    // whole of COST-TONE-01, and it broke the literal without touching any of the three. Restated
    // as those three, measured against the branch itself.
    const at = cancel.indexOf("if (d.revert) {");
    expect(at, "non-vacuity: the revertible branch is present").toBeGreaterThan(-1);
    const branch = cancel.slice(at, cancel.indexOf("}", at) + 1);
    expect(branch, "the control is snapped back").toContain("d.revert();");
    expect(branch, "…and the PLAIN sentence is what it says").toContain("setMsg(CORRECTION_REASON_CANCELLED);");
    expect(branch, "…without the stale-screen sentence, which does not apply when the control snapped back")
      .not.toContain("REFUSED_SCREEN_VALUE_STALE");
    expect(branch, "…and it RETURNS, so the branch below cannot also fire").toContain("return;");
    // Office and variance-reason are the two that can, and they still do.
    expect(count(ui, "() => setField(i, { office_id: prev }));"), "office supplies a revert").toBe(1);
    expect(count(ui, "() => setField(i, { variance_reason: prev }));"), "variance supplies a revert").toBe(1);
  });

  it("a call site that CANNOT revert gets the EXISTING stale-screen sentence appended", () => {
    const cancel = bodyFrom(ui, "const cancelReasonDialog = () => {");
    expect(cancel, "the stale warning is appended, not invented anew")
      .toContain("setMsg(`${CORRECTION_REASON_CANCELLED} ${REFUSED_SCREEN_VALUE_STALE}`)");
    // …and it is genuinely the cost sheet's own sentence, not a copy of its words.
    expect(count(ui, "REFUSED_SCREEN_VALUE_STALE"), "the constant is reused by name").toBeGreaterThan(1);
    // The two that cannot revert are the uncontrolled commission select and the free-text segments.
    // They pass NO third argument, which is what makes `d.revert` undefined at cancel time.
    expect(ui, "commission status supplies no revert")
      .toContain('}, UNCONFIRMED_COMMISSION_EDIT, true)); }}');
    expect(ui, "the segment editor supplies no revert")
      .toContain('const sgField = (id: string, patch: Record<string, unknown>) => withCorrectionReason("this itinerary segment", () => wrap(() => updateSegment(id, r.id, patch, correctionReason())));');
    // Structural, not incidental: `revert` is OPTIONAL, so "was one supplied?" is answerable.
    expect(ui).toContain("const [reasonDialog, setReasonDialog] = useState<{ what: string; run: () => void; revert?: () => void } | null>(null);");
  });

  it("cancelling still writes nothing, in every branch", () => {
    const cancel = bodyFrom(ui, "const cancelReasonDialog = () => {");
    for (const forbidden of ["updateCostLine", "updateCommission", "updateSegment", "deleteCostLine", "addCostLine", "wrapMoney", "await"])
      expect(cancel, `Cancel must not ${forbidden}`).not.toContain(forbidden);
  });
});

describe("COST-DIALOG-01 §8 MINOR-1 — the submit ordering is load-bearing and pinned", () => {
  it("the reason is cached BEFORE the stashed change runs", () => {
    // The mutant that survived round one moved this assignment below `d.run()`. It compiles, it
    // reads fine, and it breaks the whole slice: correctionReason() reads the ref SYNCHRONOUSLY
    // from inside `run`, so the action would be called with `undefined` and the server would refuse
    // the edit citing the missing reason the operator had just typed.
    const submit = bodyFrom(ui, "const submitReasonDialog = () => {");
    expect(submit.length, "non-vacuity: located").toBeGreaterThan(150);
    const cacheAt = submit.indexOf("correctionReasonRef.current = correctionReasonValue(reasonText);");
    const runAt = submit.indexOf("d.run()");
    expect(cacheAt, "non-vacuity: the cache assignment is present").toBeGreaterThan(-1);
    expect(runAt, "non-vacuity: the run is present").toBeGreaterThan(-1);
    expect(cacheAt, "the cache MUST be written before the change is run").toBeLessThan(runAt);
  });

  it("the empty-reason refusal comes before both of them", () => {
    const submit = bodyFrom(ui, "const submitReasonDialog = () => {");
    const badAt = submit.indexOf("if (bad) { setReasonError(bad); return; }");
    expect(badAt, "non-vacuity: the refusal is present").toBeGreaterThan(-1);
    expect(badAt).toBeLessThan(submit.indexOf("correctionReasonRef.current ="));
    expect(badAt).toBeLessThan(submit.indexOf("d.run()"));
    expect(submit, "and it RETURNS — refusing without returning is the same as not refusing")
      .toContain("return; }");
  });
});

describe("COST-DIALOG-01 §8 MINOR-3 — focus is trapped while a dialog is open and given back after", () => {
  it("the opener is remembered before either dialog opens", () => {
    expect(ui).toContain("const dialogOpenerRef = useRef<HTMLElement | null>(null);");
    expect(ui, "the ✕ remembers itself").toContain("const del = (id: string, what: string) => { rememberOpener(); setDeleteDialog({ id, what }); };");
    const gate = bodyFrom(ui, "const withCorrectionReason = (what: string, run: () => void, revert?: () => void) => {");
    expect(gate, "the gated control remembers itself").toContain("rememberOpener();");
    expect(gate.indexOf("rememberOpener()"), "…before the dialog exists, while it is still focused")
      .toBeLessThan(gate.indexOf("setReasonDialog({"));
  });

  it("focus goes back on cancel, on Escape and on submit", () => {
    for (const opener of ["const closeDeleteDialog = () =>", "const cancelReasonDialog = () => {", "const submitReasonDialog = () => {"]) {
      const body = bodyFrom(ui, opener);
      expect(body.length, `non-vacuity: ${opener} located`).toBeGreaterThan(30);
      expect(body, `${opener} must hand focus back`).toContain("restoreOpenerFocus()");
    }
    // Escape reaches the same closers, so it inherits the restoration rather than duplicating it.
    expect(ui).toContain('if (e.key === "Escape") closeDeleteDialog();');
    expect(ui).toContain('if (e.key === "Escape") cancelReasonDialog();');
  });

  it("after a CONFIRMED delete focus lands somewhere sane, because the ✕ is about to vanish", () => {
    expect(ui).toContain("const focusAfterDelete = () => { dialogOpenerRef.current = null; restoreOpenerFocus(); };");
    const restore = bodyFrom(ui, "const restoreOpenerFocus = () => {");
    expect(restore, "the fallback is the table's own heading").toContain('document.getElementById("supplier-cost-lines-heading")');
    expect(ui, "…which exists and is focusable without adding a tab stop")
      .toContain('<h2 id="supplier-cost-lines-heading" tabIndex={-1}');
    expect(restore, "a detached opener is never focused").toContain("document.contains(el)");
  });

  it("Tab and Shift+Tab cycle INSIDE each dialog and cannot reach the money controls behind it", () => {
    expect(count(ui, "onKeyDown={trapDialogTab}"), "both dialog cards are trapped").toBe(2);
    const trap = bodyFrom(ui, "const trapDialogTab = (e: ReactKeyboardEvent<HTMLDivElement>) => {");
    expect(trap.length, "non-vacuity: located").toBeGreaterThan(300);
    expect(trap, "it only acts on Tab").toContain('if (e.key !== "Tab") return;');
    expect(trap, "it wraps forwards from the last element").toContain("const first = items[0];");
    expect(trap, "…and backwards from the first").toContain("const last = items[items.length - 1];");
    expect(trap, "Shift+Tab is handled, not ignored").toContain("e.shiftKey");
    expect(trap, "…and the browser's own move is cancelled so focus cannot escape").toContain("e.preventDefault()");
    expect(trap, "focus that has already escaped is pulled back in").toContain("!root.contains(active)");
    expect(trap, "an empty dialog still traps rather than releasing").toContain("if (items.length === 0) { e.preventDefault(); return; }");
  });

  it("a SECOND gated control cannot replace a pending reason dialog or drop its stashed change", () => {
    // The focus trap makes this unreachable by keyboard and the backdrop makes it unreachable by
    // mouse. This is the third lock, and it is the one that survives a change to either of those.
    const gate = bodyFrom(ui, "const withCorrectionReason = (what: string, run: () => void, revert?: () => void) => {");
    expect(gate, "a second attempt is refused, and reverts its own control")
      .toContain("if (reasonDialog) { revert?.(); return; }");
    expect(gate.indexOf("if (reasonDialog)"), "…and it is refused BEFORE anything is overwritten")
      .toBeLessThan(gate.indexOf("setReasonDialog({"));
    expect(gate.indexOf("if (reasonDialog)"), "…and before the opener is overwritten too")
      .toBeLessThan(gate.indexOf("rememberOpener()"));
  });

  it("aria-describedby points at the explanation, and at the error when there is one", () => {
    expect(ui).toContain('aria-describedby="cost-line-delete-body"');
    expect(ui).toContain('id="cost-line-delete-body"');
    expect(ui).toContain('aria-describedby={reasonError ? "cost-correction-reason-hint cost-correction-reason-error" : "cost-correction-reason-hint"}');
    expect(ui).toContain('id="cost-correction-reason-hint"');
    expect(ui).toContain('id="cost-correction-reason-error"');
  });
});

/* ═══════════ §7 — NOTHING BUT UI AND TESTS ═══════════ */

describe("COST-DIALOG-01 §7 — no migration, no schema, no policy, no grant", () => {
  it("the new module and the screen contain no SQL and no policy vocabulary", () => {
    for (const src of [dialogs, ui])
      for (const forbidden of ["create policy", "alter table", "grant ", "revoke ", "create or replace function"])
        expect(src.toLowerCase(), `no ${forbidden} may appear in a UI slice`).not.toContain(forbidden);
  });

  it("the migrations directory is untouched by this slice — every file above 0082 is another slice's", () => {
    const migrations = readdirSync(resolve(SRC, "..", "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    // HOTEL-RLS-01 took 0083, so the count becomes a REGISTER: every file above 0082 is named with
    // its owning slice, and one from COST-DIALOG-01 would still be unnamed here and still fail.
    expect(migrations.length, "the migrations directory was really read").toBeGreaterThan(50);
    expect(migrations.filter((f) => Number(f.slice(0, 4)) > 82).sort(), "COST-DIALOG-01 adds no migration").toEqual([
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT COST-DIALOG-01.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT COST-DIALOG-01.
    ]);
  });
});

/* ═══════════ §9 — COST-ESC-01: ESCAPE SURVIVES A BACKDROP CLICK ═══════════
 *
 * PR #183 shipped Escape on the backdrop and its own comment claimed that clicking the dark area
 * "moves focus to the backdrop". It did not. A bare `<div role="presentation">` is not focusable,
 * so the click left `document.activeElement` on `<body>` — one level ABOVE the handler — and a
 * keydown on `<body>` does not travel down into a subtree it is not inside. The #183 production
 * smoke reproduced it exactly and recorded `Escape->BODY` with the dialog still open: a money
 * dialog that no key could dismiss, exitable only by finding one of its two buttons with a mouse.
 *
 * The fix is two attributes on the element that already carries the handler. Nothing about what
 * either dialog DOES changes: same closers, same messages, same revert rules, same server actions.
 *
 * These are SOURCE pins, and this file says so out loud rather than implying more than it has.
 * `vitest.config.ts` runs `environment: "node"` and `ReservationDetailClient.tsx` is a "use client"
 * component with hooks and sixteen server-action imports, so there is no harness in this repo that
 * can render it and press a key. Proving this at runtime would take a jsdom harness, and a jsdom
 * harness is a config change, which this slice forbids. What closed the loop instead is the live
 * production smoke recorded in the PR body.                                                     */

describe("COST-ESC-01 §9 — a click on the dark area no longer strands the operator", () => {
  it("the backdrop is a focus HOST — programmatic only, adding no tab stop", () => {
    const backdrops = backdropTags(ui);
    expect(backdrops.length, "non-vacuity: two backdrops located").toBe(2);
    for (const b of backdrops) {
      expect(b, "a backdrop that cannot hold focus cannot hear Escape after it is clicked")
        .toContain("tabIndex={-1}");
      expect(b, "…at -1 and never 0: the dark area of a modal is not a place Tab may stop")
        .not.toMatch(/tabIndex=\{\s*\d/);
    }
    expect(ui, "the same -1 convention the fallback anchor already uses, unchanged")
      .toContain('<h2 id="supplier-cost-lines-heading" tabIndex={-1}');
  });

  it("mousedown on the dark area moves focus THERE, and does nothing else", () => {
    const backdrops = backdropTags(ui);
    expect(backdrops.length, "non-vacuity: two backdrops located").toBe(2);
    for (const b of backdrops)
      // The guard is the whole safety of it. Without `e.target === e.currentTarget` a press
      // anywhere INSIDE the card would rip focus off the control that was pressed.
      expect(b, "focus is placed deterministically instead of trusting each browser's mousedown")
        .toContain("onMouseDown={(e) => { if (e.target === e.currentTarget) e.currentTarget.focus(); }}");
  });

  it("Escape reaches the closer FROM THE BACKDROP — the #183 live-smoke failure, closed", () => {
    const del = backdropTags(ui).find((b) => b.includes("closeDeleteDialog"));
    const rsn = backdropTags(ui).find((b) => b.includes("cancelReasonDialog"));
    expect(del, "non-vacuity: the delete backdrop located").toBeTruthy();
    expect(rsn, "non-vacuity: the reason backdrop located").toBeTruthy();
    expect(del ?? "", "the element focus lands on is the element the handler is on")
      .toContain('onKeyDown={(e) => { if (e.key === "Escape") closeDeleteDialog();');
    expect(rsn ?? "", "…and the same for the correction reason")
      .toContain('onKeyDown={(e) => { if (e.key === "Escape") cancelReasonDialog();');
    for (const b of [del ?? "", rsn ?? ""])
      expect(b, "the focus host and the key handler must be ONE element, or the fix is theatre")
        .toMatch(/tabIndex=\{-1\}[\s\S]*onKeyDown=/);
  });

  it("Escape from the backdrop WRITES NOTHING — it reaches the same two closers, not a new path", () => {
    for (const b of backdropTags(ui)) {
      const kd = b.slice(b.indexOf("onKeyDown="));
      expect(kd.length, "non-vacuity: a key handler is present").toBeGreaterThan(30);
      for (const forbidden of ["deleteCostLine", "updateCostLine", "addCostLine", "wrapMoney", "await", "run("])
        expect(kd, `the backdrop's key handler must not ${forbidden}`).not.toContain(forbidden);
    }
    expect(bodyFrom(ui, "const closeDeleteDialog = () =>"), "closing is state and focus, nothing else")
      .toContain("setDeleteDialog(null); restoreOpenerFocus();");
    expect(bodyFrom(ui, "const cancelReasonDialog = () => {"), "cancel still contains no run at all")
      .not.toMatch(/run/i);
  });

  it("a Tab that starts ON the backdrop is trapped too, and only then", () => {
    for (const b of backdropTags(ui))
      expect(b, "the backdrop delegates to the SAME trap, guarded so it fires only for its own key")
        .toContain("else if (e.target === e.currentTarget) trapDialogTab(e);");
    expect(count(ui, "onKeyDown={trapDialogTab}"), "and the two dialog CARDS keep their own trap, untouched").toBe(2);
    const trap = bodyFrom(ui, "const trapDialogTab = (e: ReactKeyboardEvent<HTMLDivElement>) => {");
    expect(trap.length, "non-vacuity: the trap is located").toBeGreaterThan(300);
    expect(trap, "focus parked on the root counts as OUTSIDE the ring, or Shift+Tab walks out of it")
      .toContain("active === root");
    expect(trap, "…without losing the case it already handled").toContain("!root.contains(active)");
  });

  it("the two exact-literal pins this fix broke were RESTATED, not deleted", () => {
    const selfRaw = raw("app", "reservations", "costLineNativeDialogsCostDialog01.test.ts");
    // COMMENT-STRIPPED, for the reason stated at the top of this file: both restatements above
    // QUOTE the dead literal in order to explain what was wrong with it, and a raw search would
    // find the epitaph and report it as the corpse. And the needles are assembled at runtime from
    // two halves, because a needle written whole would be found in the very line looking for it.
    const selfCode = strip(selfRaw);
    expect(selfCode.length, "non-vacuity: stripping did not empty the file")
      .toBeGreaterThan(selfRaw.length / 3);
    expect(selfCode, "non-vacuity: the replacement extractor survives stripping")
      .toContain("const backdropTags = (src: string): string[]");
    expect(selfCode, "the frozen-attribute-order Escape literal is gone from the assertions")
      .not.toContain('presentation" onKeyDown=' + '{(e) => { if (e.key === "Escape")');
    expect(selfCode, "…and so is the 220-character slice that guessed where an opening tag ends")
      .not.toContain("slice(0, " + "220)");
    expect(count(selfRaw, "COST-ESC-01 — RESTATED"), "both restatements carry their reason — the third hit is this line")
      .toBe(3);
  });
});

/* ═══════════ §10 — COST-TONE-01: THE TWO CANCELS STOP SHARING A COLOUR ═══════════
 *
 * PR #183 gave cancel a sentence. Both branches then landed in the NEUTRAL box — the box this
 * screen uses for "done, nothing to see". That is honest for a revertible site: the select snapped
 * back, screen and record agree, the sentence is a receipt. It is not honest for the other one,
 * where the control is still showing a value nobody stored and the operator is told so in the same
 * grey as a success. Amber is this screen's "look at this before you trust it" box, and that is
 * exactly the claim being made, so the no-revert branch goes amber and the revertible one stays
 * neutral.
 *
 * NEVER RED. Red on this screen means the SERVER decided no. Nobody decided no here — the operator
 * declined to give a reason. Red would file a normal, chosen outcome under "error" and devalue the
 * next real refusal.
 *
 * The second half of the fix is the one that is easy to miss: `setMsg` writes WORDS, not tone. Both
 * branches previously left the colour of whatever was in the box before, so cancelling after a red
 * refusal painted the cancel sentence red and cancelling after an amber lost answer painted it
 * amber — already, in production, before this slice. Every other writer of this box enters through
 * `wrap`, which opens by clearing both flags; cancel never touches `wrap`. So both branches now
 * state both flags, and the assertions below are counted rather than merely present.
 *
 * THE BOX IS NOT TOUCHED. Its role/aria-live expression, its two colour classes and its glyph line
 * are pinned verbatim by the S3e-2/S3e-3 hold guards. They are re-pinned here too, from this
 * slice's side, so "we changed the tone" can never quietly become "we edited the box".            */

describe("COST-TONE-01 §10 — cancel says which kind of cancel it was, in colour", () => {
  const cancel = () => bodyFrom(ui, "const cancelReasonDialog = () => {");

  it("the REVERTIBLE cancel stays neutral — it clears both tones rather than inheriting one", () => {
    const c = cancel();
    const at = c.indexOf("if (d.revert) {");
    expect(at, "non-vacuity: the revertible branch is present").toBeGreaterThan(-1);
    const branch = c.slice(at, c.indexOf("}", at) + 1);
    expect(branch, "no refusal colour on a cancelled edit").toContain("setMsgErr(false)");
    expect(branch, "and no warning colour either — the control snapped back, there is nothing to check")
      .toContain("setMsgWarn(false)");
    expect(branch, "…and never the warning colour").not.toContain("setMsgWarn(true)");
    expect(branch, "…and never the refusal colour").not.toContain("setMsgErr(true)");
  });

  it("the NO-REVERT cancel goes AMBER, because the screen is still showing what was not written", () => {
    const c = cancel();
    const at = c.indexOf("setMsg(`${CORRECTION_REASON_CANCELLED} ${REFUSED_SCREEN_VALUE_STALE}`)");
    expect(at, "non-vacuity: the stale branch is present").toBeGreaterThan(-1);
    const tail = c.slice(at);
    expect(tail, "the stale-screen outcome is a warning, not a receipt").toContain("setMsgWarn(true)");
    expect(tail, "…and it is NOT a refusal").toContain("setMsgErr(false)");
    expect(tail, "…and must never be painted as one").not.toContain("setMsgErr(true)");
  });

  it("cancel can never turn the box red, in any branch", () => {
    // The single claim the owner stated as a hard NO. Asserted over the whole function, not one
    // branch, so a future third branch cannot quietly introduce it.
    expect(cancel(), "red is the SERVER's decided refusal; a cancelled edit is not one")
      .not.toContain("setMsgErr(true)");
  });

  it("every branch that writes the box also states its tone — no colour is inherited", () => {
    const c = cancel();
    expect(count(c, "setMsg("), "two branches write the box").toBe(2);
    expect(count(c, "setMsgErr(false)"), "…and both of them state the refusal flag").toBe(2);
    expect(count(c, "setMsgWarn("), "…and both of them state the warning flag").toBe(2);
    // The reason this matters, kept next to the count: `wrap` is where every other writer clears
    // these, and cancel does not go through `wrap`.
    expect(ui, "the wrapper that cancel bypasses is still the one that clears both")
      .toContain("setMsg(null); setMsgErr(false); setMsgWarn(false);");
  });

  it("the WORDS are unchanged — this slice moved colour, not language", () => {
    expect(CORRECTION_REASON_CANCELLED, "the cancel sentence is frozen for this slice")
      .toBe("Cancelled — no reason was given, so nothing was written.");
    expect(ui, "…and so is the stale-screen sentence it reuses")
      .toContain('"The value on screen was not saved — reload the page to see the saved value."');
    expect(COST_LINE_DIALOG_MESSAGES.length, "no sentence was added or removed").toBe(10);
    expect(COST_LINE_DIALOG_MESSAGES, "the cancel sentence is still one of the authored ten")
      .toContain(CORRECTION_REASON_CANCELLED);
    // Tone is set with flags, never by smuggling a colour word into the sentence.
    for (const forbidden of ["amber", "red-", "text-", "border-", "bg-"])
      expect(cancel(), `the message must not carry styling (${forbidden})`).not.toContain(forbidden);
  });

  it("the message BOX itself was not edited — those expressions belong to the hold guards", () => {
    expect(ui, "the announcement expression is untouched")
      .toContain('role={msgErr || msgWarn ? "alert" : "status"} aria-live={msgErr || msgWarn ? "assertive" : "polite"}');
    expect(ui, "the refusal colour is untouched").toMatch(/msgErr \? "border-red-300 bg-red-50/);
    expect(ui, "the warning colour is untouched").toMatch(/msgWarn \? "border-amber-300 bg-amber-50/);
    expect(ui, "the glyph line is untouched").toContain('{msgErr ? "⛔ " : msgWarn ? "⚠️ " : ""}{msg}');
    expect(ui, "and both flags are still plain useState booleans")
      .toContain("const [msgWarn, setMsgWarn] = useState(false);");
    expect(ui).toContain("const [msgErr, setMsgErr] = useState(false);");
  });

  it("nothing this slice was told to leave alone was touched", () => {
    // Backdrop Escape (COST-ESC-01), the third lock, and focus-after-success are all explicitly out
    // of scope. Pinned here so "only the tone" is a checkable claim rather than a promise.
    for (const b of backdropTags(ui)) {
      expect(b, "COST-ESC-01: the focus host stands").toContain("tabIndex={-1}");
      expect(b, "COST-ESC-01: the guarded mousedown stands")
        .toContain("onMouseDown={(e) => { if (e.target === e.currentTarget) e.currentTarget.focus(); }}");
    }
    expect(bodyFrom(ui, "const withCorrectionReason = (what: string, run: () => void, revert?: () => void) => {"),
      "the third lock is untouched").toContain("if (reasonDialog) { revert?.(); return; }");
    expect(bodyFrom(ui, "const submitReasonDialog = () => {"), "the success path is untouched")
      .toContain("restoreOpenerFocus();");
    expect(cancel(), "cancel still writes nothing, and still cannot even spell the stashed change")
      .not.toMatch(/run/i);
  });

  it("the one exact-literal pin this fix broke was RESTATED, not deleted", () => {
    const selfCode = strip(raw("app", "reservations", "costLineNativeDialogsCostDialog01.test.ts"));
    expect(selfCode.length, "non-vacuity: stripping did not empty the file").toBeGreaterThan(4000);
    expect(selfCode, "the frozen one-line revertible branch is gone from the assertions")
      .not.toContain("{ d.revert(); setMsg(CORRECTION_REASON_CANCELLED); " + "return; }");
    expect(selfCode, "…and the claim it carried is measured against the branch instead")
      .toContain('const branch = cancel.slice(at, cancel.indexOf("}", at) + 1);');
    expect(count(raw("app", "reservations", "costLineNativeDialogsCostDialog01.test.ts"), "COST-TONE-01 — RESTATED"),
      "the restatement carries its reason — the second hit is this line").toBe(2);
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
