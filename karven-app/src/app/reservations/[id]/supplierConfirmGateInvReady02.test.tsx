// INV-READY-02 — THE GATE THAT NEVER SAID IT WAS A GATE.
//
// WHERE THIS CAME FROM. Round 2/3 alpha: a supervisor on AZ assigned all four supplier categories,
// set rooming to received and reconciled the cost lines, then watched "Suppliers ready" and
// "Operationally ready to invoice" stay No, with no invoice entry point anywhere. INV-READY-01's
// forensic proved it was not a derivation bug — live data showed 4 active assignments, 0 confirmed,
// all four categories `in_progress`. Confirming an assignment and marking a category complete are
// Master/Admin-only, and the panel rendered NOTHING for a role that could not do them: no control,
// no greyed control, no reason. The operator's only available reading was "this is broken".
//
// WHAT THIS SLICE DOES, AND WHAT IT REFUSES TO DO. It changes no permission, no readiness rule and
// no invoicing rule — those are the owner's and they stand. It makes the gate VISIBLE to the roles
// that cannot pass it: the Confirm and Mark complete / Mark N/A controls are rendered DISABLED with
// the reason on them, and one sentence says who does confirm and what this operator can still do.
// It is the pattern the reservations cockpit already uses for the invoice "I" button.
//
// THE TWO WAYS THIS COULD GO WRONG, and both are pinned below:
//   · showing the explanation to a role that HAS the controls (noise), or to Finance (which has no
//     supplier affordance at all and must not grow one, disabled or otherwise);
//   · letting a disabled affordance become a real one — the whole point is that the rule is
//     unchanged, so "rendered" must never mean "pressable".

import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildSupplierPanelModel,
  SUPPLIER_CONFIRM_GATE, SUPPLIER_CONFIRM_GATE_SHORT,
  SUPPLIER_COMPLETE_GATE_SHORT, SUPPLIER_REOPEN_GATE_SHORT,
  SUPPLIER_READINESS_GATE_NOTE, SUPPLIER_GATE_SENTENCES,
  type SupplierPanelData, type SupplierPanelActions, type SupplierActionOutcome,
  type CategoryRow, type AssignmentRow,
} from "./supplierAssignmentPanelModel";
import { SupplierAssignmentPanel, type SupplierAssignmentPanelProps } from "./SupplierAssignmentPanel";

const HERE = dirname(fileURLToPath(import.meta.url));
const RID = "00000000-0000-0000-0000-0000000000aa";
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8").split(/\r?\n/).join("\n");

const HOTELS = [{ id: "h1", name: "Hotel Alpha", city: "Baku", active: true }];
const RESTAURANTS = [{ id: "r1", name: "Rest One", city: "Baku", active: true }];
const MENUS = [{ id: "m1", restaurant_id: "r1", name: "Set Lunch", menu_type: "Set", applies: "Lunch", active: true }];
const GUIDES = [{ id: "g1", first_name: "Ali", last_name: "Karimov", nickname: "Alik", active: true }];
const TRANSPORTS = [{ id: "t1", name: "Trans Co", city: "Baku", active: true }];

const mkData = (over: Partial<SupplierPanelData> = {}): SupplierPanelData => ({
  categoryRows: [], assignmentRows: [],
  hotels: HOTELS, restaurants: RESTAURANTS, menus: MENUS, guides: GUIDES, transports: TRANSPORTS,
  roomingReceived: false, ...over,
});

const noop = (): SupplierPanelActions => {
  const okv = <T,>(data: T): SupplierActionOutcome<T> => ({ ok: true, data });
  return {
    async assignReservationSupplier() { return okv({ id: "new" }); },
    async updateReservationSupplierAssignment() { return okv(undefined); },
    async confirmReservationSupplierAssignment() { return okv(undefined); },
    async unconfirmReservationSupplierAssignment() { return okv(undefined); },
    async cancelReservationSupplierAssignment() { return okv(undefined); },
    async markReservationSupplierCategoryComplete() { return okv(undefined); },
    async markReservationSupplierCategoryNA() { return okv(undefined); },
    async reopenReservationSupplierCategory() { return okv(undefined); },
    async updateReservationSupplierCategoryNote() { return okv(undefined); },
  };
};

const renderPanel = (over: Partial<SupplierAssignmentPanelProps> = {}): string =>
  renderToStaticMarkup(
    <SupplierAssignmentPanel reservationId={RID} role="regular" archived={false} cancelled={false}
      data={mkData()} actions={noop()} {...over} />,
  );

const buttons = (html: string, text: string): string[] =>
  html.match(new RegExp(`<button[^>]*>${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<`, "g")) ?? [];
const hasButton = (html: string, text: string) => buttons(html, text).length > 0;
const allDisabled = (html: string, text: string) =>
  buttons(html, text).length > 0 && buttons(html, text).every((b) => /\sdisabled=""/.test(b));
const anyEnabled = (html: string, text: string) =>
  buttons(html, text).some((b) => !/\sdisabled=""/.test(b));

/** ADDENDUM MINOR-1 — every gated control, by its ACCESSIBLE NAME.
 *
 *  The first version of this file checked that the reason appeared "somewhere in the HTML", which
 *  a Revisor mutant walked straight through: it removed the reason from the row Confirm's
 *  `aria-label`, left the `title` and the `aria-describedby` in place, and the suite stayed green.
 *  A `title` on a disabled button is announced to nobody and `aria-describedby` is supplementary —
 *  the NAME is what a screen reader reads when the control is reached in a list of form controls,
 *  so the name is what has to carry it. This collects them and lets the tests assert over the SET,
 *  not over "at least one". */
const gatedControls = (html: string): { label: string; describedBy: boolean; disabled: boolean }[] =>
  (html.match(/<button[^>]*>/g) ?? [])
    .filter((b) => /aria-describedby="supplier-confirm-gate"/.test(b))
    .map((b) => ({
      label: (/aria-label="([^"]*)"/.exec(b) ?? [, ""])[1] ?? "",
      describedBy: true,
      disabled: /\sdisabled=""/.test(b),
    }));
/** HTML-escaped the way React renders it into an attribute, so the needle matches what a browser
 *  would actually expose as the name. */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

const cat = (category: string, status: string, note: string | null = null): CategoryRow => ({ category, status, note });
const asg = (o: { id: string; category: string; status: string } & Partial<AssignmentRow>): AssignmentRow => ({
  hotel_supplier_id: null, restaurant_id: null, restaurant_menu_id: null, guide_id: null,
  transport_company_id: null, note: null, ...o,
});
const build = (over: Partial<SupplierPanelData>, role: string, archived = false, cancelled = false) =>
  buildSupplierPanelModel({ data: mkData(over), role, archived, cancelled });

/** One hotel assigned and NOT confirmed — the exact live state INV-READY-01 found on R-260817-7674. */
const ALPHA_STATE: Partial<SupplierPanelData> = {
  categoryRows: [cat("hotel", "in_progress")],
  assignmentRows: [asg({ id: "a1", category: "hotel", status: "assigned", hotel_supplier_id: "h1" })],
};

const GATED_ROLES = ["supervisor", "regular"] as const;
const MANAGER_ROLES = ["master", "admin"] as const;

describe("§0 the fixture really is the alpha's state", () => {
  it("assigned but unconfirmed, category in progress — and therefore NOT ready", () => {
    const m = build(ALPHA_STATE, "supervisor");
    const hotel = m.categories.find((c) => c.category === "hotel");
    expect(hotel?.activeRows.map((r) => r.status)).toEqual(["assigned"]);
    expect(hotel?.ready, "an unconfirmed assignment is not readiness").toBe(false);
    expect(m.supplierReady).toBe(false);
    expect(m.doc.invoiceReady).toBe(false);
  });
});

describe("§1 the gate is offered to exactly the roles that cannot pass it", () => {
  for (const role of GATED_ROLES) {
    it(`${role} is told who confirms`, () => {
      expect(build(ALPHA_STATE, role).confirmGate).toBe(SUPPLIER_CONFIRM_GATE);
    });
  }
  for (const role of MANAGER_ROLES) {
    it(`${role} has the controls, so is told nothing`, () => {
      expect(build(ALPHA_STATE, role).confirmGate).toBeNull();
    });
  }
  it("FINANCE is untouched — it has no supplier affordance and must not grow one", () => {
    const m = build(ALPHA_STATE, "finance");
    expect(m.confirmGate, "no explanation").toBeNull();
    expect(m.isFinance).toBe(true);
    expect(m.categories.every((c) => !c.manageGated), "no gated category footer").toBe(true);
    expect(m.categories.flatMap((c) => c.activeRows).every((r) => !r.confirmGated), "no gated row").toBe(true);
  });
  it("an unknown role gets nothing at all", () => {
    expect(build(ALPHA_STATE, "auditor").confirmGate).toBeNull();
  });
  it("a locked reservation says its own thing, and is not argued with", () => {
    // `lockedReason` already explains the whole panel; a second sentence underneath it would be a
    // contradiction ("ask an Admin to confirm" on a reservation nobody can write to).
    for (const [archived, cancelled] of [[true, false], [false, true]] as const) {
      const m = build(ALPHA_STATE, "supervisor", archived, cancelled);
      expect(m.confirmGate, "no gate on a locked reservation").toBeNull();
      expect(m.lockedReason).not.toBeNull();
    }
  });
});

describe("§2 the flags are the mirror image of the controls, never an overlap", () => {
  it("a row is either confirmable or gated — never both, never neither by accident", () => {
    for (const role of [...GATED_ROLES, ...MANAGER_ROLES, "finance"]) {
      const rows = build(ALPHA_STATE, role).categories.flatMap((c) => c.activeRows);
      for (const r of rows)
        expect(r.canConfirm && r.confirmGated, `${role} row must not be both`).toBe(false);
    }
    const sup = build(ALPHA_STATE, "supervisor").categories.flatMap((c) => c.activeRows);
    const mas = build(ALPHA_STATE, "master").categories.flatMap((c) => c.activeRows);
    expect(sup.map((r) => r.confirmGated)).toEqual([true]);
    expect(mas.map((r) => r.canConfirm)).toEqual([true]);
    expect(mas.map((r) => r.confirmGated)).toEqual([false]);
  });

  it("a category is either manageable or gated — never both", () => {
    for (const role of [...GATED_ROLES, ...MANAGER_ROLES, "finance"])
      for (const c of build(ALPHA_STATE, role).categories)
        expect(c.canManage && c.manageGated, `${role} category must not be both`).toBe(false);
    expect(build(ALPHA_STATE, "supervisor").categories.every((c) => c.manageGated)).toBe(true);
    expect(build(ALPHA_STATE, "master").categories.every((c) => c.canManage)).toBe(true);
  });

  it("an ALREADY CONFIRMED row is not gated — there is nothing left to ask for", () => {
    const done: Partial<SupplierPanelData> = {
      categoryRows: [cat("hotel", "in_progress")],
      assignmentRows: [asg({ id: "a1", category: "hotel", status: "confirmed", hotel_supplier_id: "h1" })],
    };
    const rows = build(done, "supervisor").categories.flatMap((c) => c.activeRows);
    expect(rows.map((r) => r.confirmGated)).toEqual([false]);
  });

  it("a cancelled row is history and is never gated", () => {
    const hist: Partial<SupplierPanelData> = {
      categoryRows: [cat("hotel", "in_progress")],
      assignmentRows: [asg({ id: "a1", category: "hotel", status: "cancelled", hotel_supplier_id: "h1" })],
    };
    const m = build(hist, "supervisor");
    expect(m.categories.flatMap((c) => c.cancelledRows).map((r) => r.confirmGated)).toEqual([false]);
  });
});

describe("§3 what the screen actually renders", () => {
  for (const role of GATED_ROLES) {
    it(`${role} sees the explanation, and the controls DISABLED rather than missing`, () => {
      const html = renderPanel({ role, data: mkData(ALPHA_STATE) });
      expect(html, "the one explanation").toContain(SUPPLIER_CONFIRM_GATE);
      expect(html, "and the readiness note beside the figures").toContain(SUPPLIER_READINESS_GATE_NOTE);
      for (const label of ["Confirm", "Mark complete", "Mark N/A"]) {
        expect(hasButton(html, label), `${label} is present`).toBe(true);
        expect(allDisabled(html, label), `${label} is disabled`).toBe(true);
      }
      expect(html, "the reason is on the control").toContain(SUPPLIER_CONFIRM_GATE_SHORT);
      expect(html).toContain(SUPPLIER_COMPLETE_GATE_SHORT);
      // The work this role CAN do is untouched. "Add supplier" is disabled until a supplier is
      // PICKED — that is this form's own pre-existing rule, not the gate — so the claim here is
      // that the add form is offered at all, and that the live row controls really are live.
      expect(hasButton(html, "Add supplier"), "the add form is still offered").toBe(true);
      expect(html, "…with its picker enabled").toContain('aria-label="Add Hotel option"');
      expect(anyEnabled(html, "Edit"), "editing still works").toBe(true);
      expect(anyEnabled(html, "Cancel"), "cancelling still works").toBe(true);
    });

    it(`${role} can REACH the reason — a disabled button cannot be focused`, () => {
      const html = renderPanel({ role, data: mkData(ALPHA_STATE) });
      // `title` alone is announced to nobody on a disabled control, so every gated control points
      // at the one paragraph, and that paragraph really carries the id.
      expect(html).toContain('id="supplier-confirm-gate"');
      const described = html.match(/aria-describedby="supplier-confirm-gate"/g) ?? [];
      expect(described.length, "one per gated control: 1 row + 2 per category × 4").toBe(9);
    });

    it(`${role}: EVERY gated control's accessible NAME carries the reason`, () => {
      // ADDENDUM MINOR-1. Asserted over the whole SET, and on the NAME rather than on the HTML at
      // large: a mutant that stripped the reason from one control's `aria-label` while leaving its
      // `title` and `aria-describedby` intact used to survive, because the phrase was still
      // "somewhere in the page".
      const controls = gatedControls(renderPanel({ role, data: mkData(ALPHA_STATE) }));
      expect(controls.length, "1 row Confirm + 2 per category × 4").toBe(9);
      for (const c of controls) {
        expect(c.disabled, `gated control must be disabled: ${c.label}`).toBe(true);
        expect(c.label.length, "a gated control must have a name at all").toBeGreaterThan(0);
        expect(c.label, `the name must say who can do it: ${c.label}`).toContain("Only an Admin or Master");
      }
      // …and the names are the right ones, per control, not one sentence repeated blindly.
      const names = controls.map((c) => c.label);
      expect(names.filter((n) => n.includes(esc(SUPPLIER_CONFIRM_GATE_SHORT))).length,
        "one Confirm, named for its supplier").toBe(1);
      expect(names.filter((n) => n.includes(esc(SUPPLIER_COMPLETE_GATE_SHORT))).length,
        "two per category × four categories").toBe(8);
      expect(names).toContain(`Confirm Hotel Alpha — ${esc(SUPPLIER_CONFIRM_GATE_SHORT)}`);
      expect(names).toContain(`Mark Hotel complete — ${esc(SUPPLIER_COMPLETE_GATE_SHORT)}`);
      expect(names).toContain(`Mark Restaurants not applicable — ${esc(SUPPLIER_COMPLETE_GATE_SHORT)}`);
    });
  }

  for (const role of MANAGER_ROLES) {
    it(`${role} is unchanged: live controls, no explanation, no disabled duplicates`, () => {
      const html = renderPanel({ role, data: mkData(ALPHA_STATE) });
      expect(html).not.toContain(SUPPLIER_CONFIRM_GATE);
      expect(html).not.toContain(SUPPLIER_READINESS_GATE_NOTE);
      expect(html).not.toContain(SUPPLIER_CONFIRM_GATE_SHORT);
      expect(html).not.toContain("supplier-confirm-gate");
      expect(anyEnabled(html, "Confirm"), "the real Confirm is live").toBe(true);
      expect(buttons(html, "Confirm"), "and there is exactly one of it").toHaveLength(1);
      expect(buttons(html, "Mark complete"), "one Complete per category").toHaveLength(4);
    });
  }

  it("Finance renders exactly as before — read-only note, no supplier buttons at all", () => {
    const html = renderPanel({ role: "finance", data: mkData(ALPHA_STATE) });
    expect(html).toContain("Finance access is read-only");
    expect(html).not.toContain(SUPPLIER_CONFIRM_GATE);
    expect(html).not.toContain("supplier-confirm-gate");
    for (const label of ["Confirm", "Mark complete", "Mark N/A", "Add supplier", "Edit", "Cancel"])
      expect(hasButton(html, label), `${label} must not appear for Finance`).toBe(false);
  });

  it("a locked reservation shows its banner and no gate", () => {
    const html = renderPanel({ role: "supervisor", archived: true, data: mkData(ALPHA_STATE) });
    expect(html).toContain("archived");
    expect(html).not.toContain(SUPPLIER_CONFIRM_GATE);
    expect(hasButton(html, "Confirm"), "nothing to confirm on a locked reservation").toBe(false);
  });
});

describe("§3b NIT-1 — a settled category offers Reopen, to everyone, or to no one", () => {
  /** Hotel already Complete with its one assignment confirmed; the other three untouched. */
  const SETTLED: Partial<SupplierPanelData> = {
    categoryRows: [cat("hotel", "complete")],
    assignmentRows: [asg({ id: "a1", category: "hotel", status: "confirmed", hotel_supplier_id: "h1" })],
  };

  it("the two footers branch the same way — the gated one is the manager's, minus the power", () => {
    for (const role of GATED_ROLES) {
      const hotel = build(SETTLED, role).categories.find((c) => c.category === "hotel");
      expect(hotel?.reopenGated, "a settled category offers Reopen").toBe(true);
      expect(hotel?.manageGated, "…and NOT a stale Mark complete").toBe(false);
      const other = build(SETTLED, role).categories.find((c) => c.category === "guide");
      expect(other?.manageGated, "an unsettled one still offers Complete / N-A").toBe(true);
      expect(other?.reopenGated).toBe(false);
    }
    const master = build(SETTLED, "master").categories.find((c) => c.category === "hotel");
    expect(master?.canReopen, "the manager takes the same branch").toBe(true);
    expect(master?.canMarkComplete).toBe(false);
  });

  it("na is settled too — the same branch, not a special case", () => {
    const hotel = build({ categoryRows: [cat("hotel", "na")] }, "supervisor")
      .categories.find((c) => c.category === "hotel");
    expect(hotel?.reopenGated).toBe(true);
    expect(hotel?.manageGated).toBe(false);
  });

  it("the flags are mutually exclusive for every role and every status", () => {
    for (const role of [...GATED_ROLES, ...MANAGER_ROLES, "finance"])
      for (const status of ["not_started", "in_progress", "complete", "na"])
        for (const c of build({ categoryRows: [cat("hotel", status)] }, role).categories)
          expect(c.manageGated && c.reopenGated, `${role}/${status} must not be both`).toBe(false);
  });

  it("the screen shows a disabled Reopen with its own reason, and no stale Mark complete", () => {
    const html = renderPanel({ role: "supervisor", data: mkData(SETTLED) });
    expect(html).toContain(SUPPLIER_REOPEN_GATE_SHORT);
    const names = gatedControls(html).map((c) => c.label);
    expect(names).toContain(`Reopen Hotel — ${esc(SUPPLIER_REOPEN_GATE_SHORT)}`);
    expect(names.filter((n) => n.startsWith("Mark Hotel")),
      "the settled category offers no Mark complete / N-A at all").toHaveLength(0);
    // The other three categories are untouched and still show theirs.
    expect(names.filter((n) => n.startsWith("Mark ")), "3 unsettled categories × 2").toHaveLength(6);
    for (const c of gatedControls(html)) {
      expect(c.disabled, `${c.label} must be disabled`).toBe(true);
      expect(c.label).toContain("Only an Admin or Master");
    }
  });

  it("Master's own footer is untouched by NIT-1", () => {
    const html = renderPanel({ role: "master", data: mkData(SETTLED) });
    expect(anyEnabled(html, "Reopen Hotel"), "the real Reopen is live").toBe(true);
    expect(html).not.toContain(SUPPLIER_REOPEN_GATE_SHORT);
    expect(html).not.toContain("supplier-confirm-gate");
  });
});

describe("§4 the copy is true, and promises nothing that does not exist", () => {
  it("it names the role that really holds the gate, and no other", () => {
    // ADDENDUM MINOR-2. This loop used to name three sentences by hand and left the readiness note
    // out, so a mutant that deleted "both done by an Admin or Master" from it survived — the note
    // went on describing the rule while no longer saying whose rule it is. It now iterates the
    // EXPORTED set, which is the same set the negative bans below already use, so a sentence
    // cannot be added to this module and silently escape the positive check.
    expect(SUPPLIER_GATE_SENTENCES.length, "every gate sentence is in the set").toBe(5);
    for (const s of [SUPPLIER_CONFIRM_GATE, SUPPLIER_CONFIRM_GATE_SHORT,
      SUPPLIER_COMPLETE_GATE_SHORT, SUPPLIER_REOPEN_GATE_SHORT, SUPPLIER_READINESS_GATE_NOTE])
      expect(SUPPLIER_GATE_SENTENCES, "…including this one").toContain(s);
    for (const s of SUPPLIER_GATE_SENTENCES)
      expect(s, `every gate sentence must name who holds the gate: ${s}`).toContain("Admin or Master");
    // The two roles that CANNOT confirm must never be named as though they could. Finance is
    // money-privileged and it would be a plausible-sounding lie; Regular is the reader itself.
    for (const s of SUPPLIER_GATE_SENTENCES)
      for (const wrong of ["Finance", "finance", "Regular", "regular", "Supervisor", "supervisor"])
        expect(s, `"${wrong}" must not appear in: ${s}`).not.toContain(wrong);
  });

  it("it does not invent a hand-off, a request, a queue or a notification", () => {
    // KARVEN has no in-app way to send a reservation to a Master for review. Telling an operator
    // to "request approval" or "submit for confirmation" would send them hunting for a control
    // that does not exist — the same mistake PR #142's impossible "set it to Won" made.
    for (const s of SUPPLIER_GATE_SENTENCES)
      for (const invented of ["request", "Request", "submit", "Submit", "approval", "notify",
        "notification", "queue", "workflow", "escalate", "assign to", "send for"])
        expect(s, `"${invented}" promises a workflow KARVEN does not have`).not.toContain(invented);
  });

  it("it describes the readiness rule that actually exists", () => {
    expect(SUPPLIER_READINESS_GATE_NOTE).toContain("every assignment is confirmed");
    expect(SUPPLIER_READINESS_GATE_NOTE).toContain("complete or N/A");
    // …and does not drag invoicing in, which is a separate rule on a separate screen and is what
    // the original alpha report conflated.
    expect(SUPPLIER_READINESS_GATE_NOTE.toLowerCase()).not.toContain("invoice");
    expect(SUPPLIER_CONFIRM_GATE.toLowerCase()).not.toContain("invoice");
  });

  it("it leads with what the operator CAN do", () => {
    expect(SUPPLIER_CONFIRM_GATE.startsWith("You can add, change and cancel suppliers here.")).toBe(true);
  });

  it("no raw database, framework or transport text can reach the operator", () => {
    for (const s of SUPPLIER_GATE_SENTENCES) {
      const low = s.toLowerCase();
      for (const bad of ["digest", "application error", "pgrst", "42501", "23503", "sqlstate",
        "row-level", "row level security", "rls", "permission denied", "policy", "constraint",
        "postgres", "supabase", "server components", "typeerror", "failed to fetch", "null",
        "undefined", "500", "403"])
        expect(low, `the sentence must not carry "${bad}"`).not.toContain(bad);
    }
  });

  it("every sentence is a whole sentence an operator can act on", () => {
    for (const s of SUPPLIER_GATE_SENTENCES) {
      expect(s.length, `too short to be useful: ${s}`).toBeGreaterThan(35);
      expect(s.trim()).toBe(s);
      expect(s.endsWith("."), `must end in a full stop: ${s}`).toBe(true);
    }
    expect(new Set(SUPPLIER_GATE_SENTENCES).size, "no duplicates").toBe(SUPPLIER_GATE_SENTENCES.length);
  });
});

describe("§5 the rules this slice was forbidden to touch", () => {
  it("THE READINESS FORMULA is untouched, and still executed from the B1 domain module", () => {
    const b1 = read("../../../lib/reservation/supplierAssignment.ts");
    expect(b1, "na is ready only with no active rows").toContain('case "na":\n      return active.length === 0;');
    expect(b1, "complete needs ≥1 active and every one confirmed")
      .toContain('case "complete":\n      return active.length >= 1 && active.every((a) => a.status === "confirmed");');
    expect(b1, "and anything else is not ready").toContain("default:\n      return false;");
    expect(b1, "all four categories, exactly one state row each")
      .toContain("if (states.length !== 1) return false;");
    // Executed, not just read: the flag still flips exactly where it always did.
    const allNA = { categoryRows: ["hotel", "transport", "guide", "restaurant"].map((c) => cat(c, "na")) };
    expect(build({ ...allNA, roomingReceived: true }, "supervisor").doc.invoiceReady).toBe(true);
    expect(build({ ...allNA, roomingReceived: false }, "supervisor").doc.invoiceReady).toBe(false);
    expect(build({ ...ALPHA_STATE, roomingReceived: true }, "supervisor").doc.invoiceReady).toBe(false);
    // …and it does not depend on WHO is looking.
    for (const role of [...GATED_ROLES, ...MANAGER_ROLES, "finance"])
      expect(build({ ...allNA, roomingReceived: true }, role).doc.invoiceReady, role).toBe(true);
  });

  it("the composition is still supplierReady AND rooming — nothing was added to it", () => {
    const model = read("./supplierAssignmentPanelModel.ts");
    expect(model).toContain("invoiceReady: supplierReady && data.roomingReceived,");
    expect(model).toContain("finalItineraryReady: supplierReady && data.roomingReceived,");
    expect(model, "the gate must never be a term in readiness").not.toMatch(/(invoiceReady|supplierReady)[^\n]*gated/);
  });

  it("WHO MAY CONFIRM is unchanged — the two role sets are byte-identical", () => {
    const model = read("./supplierAssignmentPanelModel.ts");
    expect(model).toContain('const ROLES_CAN_ASSIGN: ReadonlySet<string> = new Set(["regular", "supervisor", "master", "admin"]);');
    expect(model).toContain('const ROLES_CAN_MANAGE: ReadonlySet<string> = new Set(["master", "admin"]);');
    // The gate is DERIVED from them, so it can never disagree with the controls it explains.
    expect(model).toContain("const gated = canAssignRole && !canManageRole;");
  });

  it("WHO MAY ISSUE AN INVOICE is unchanged, on both screens that decide it", () => {
    const guards = read("../../../lib/reservation/moneyGuards.ts");
    expect(guards).toContain('export const MONEY_PRIVILEGED_ROLES = ["admin", "master", "finance"] as const;');
    const invoices = read("../../invoices/actions.ts");
    expect(invoices).toContain('assertMoneyPrivileged(role, "issue invoices");');
    const cockpit = read("../ReservationsClient.tsx");
    // The DISABLED expression, not merely the phrase: the same words also appear in the tooltip
    // beside it, so a looser pin passed while the gate itself had been replaced with `false`.
    // A mutation run found that; this is the assertion that catches it.
    expect(cockpit, "the I button still gates on finance-capability, not on readiness")
      .toContain("disabled={busy === r.id || (!r.hasInvoice && !canSeeFinance)}");
    expect(cockpit).toContain("No invoice yet — only Admin/Master/Finance can issue one.");
    expect(cockpit, "and readiness never became a term in it").not.toContain("invoiceReady");
  });

  it("this slice touched no action, no server code and no permission check", () => {
    const panel = read("./SupplierAssignmentPanel.tsx");
    for (const forbidden of ["use server", "createClient", "supabase", "actionContext",
      "assertMoneyPrivileged", "ROLES_CAN_MANAGE", "ROLES_CAN_ASSIGN"])
      expect(panel, `the view must not reach for ${forbidden}`).not.toContain(forbidden);
    // The gated controls carry no handler at all — "rendered" must never become "pressable".
    const gatedButtons = panel.match(/<button[^>]*disabled aria-describedby=\{GATE_ID\}[\s\S]{0,400}?<\/button>/g) ?? [];
    expect(gatedButtons.length, "four gated controls: Confirm, Mark complete, Mark N/A, Reopen").toBe(4);
    for (const b of gatedButtons) {
      expect(b, "no click handler").not.toContain("onClick");
      expect(b, "and it is unconditionally disabled, not disabled={busy}").not.toContain("disabled={");
    }
  });
});
