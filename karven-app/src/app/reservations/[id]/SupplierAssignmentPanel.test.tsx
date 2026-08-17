// P2-CORE-3A B3 — tests for the supplier-assignment panel. MOCKS ONLY; no live Supabase, no jsdom
// (renderToStaticMarkup). Covers the pure adapter (readiness via B1, catalogue options, dependent
// menus), the rendered structure/role-gating/readiness/a11y, and static safety pins (no server-action
// or Supabase import in the view/adapter; financial fields never rendered).
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildSupplierPanelModel, menusForRestaurant, guideDisplayName, isRoomingReceived,
  type SupplierPanelData, type SupplierPanelActions, type SupplierActionOutcome, type MenuOption,
  type CategoryRow, type AssignmentRow,
} from "./supplierAssignmentPanelModel";
import { SupplierAssignmentPanel, type SupplierAssignmentPanelProps } from "./SupplierAssignmentPanel";

const HERE = dirname(fileURLToPath(import.meta.url));
const RID = "00000000-0000-0000-0000-0000000000aa";

const HOTELS = [
  { id: "h1", name: "Hotel Alpha", city: "Baku", active: true },
  { id: "h2", name: "Hotel Beta", city: "Ganja", active: true },
  { id: "h3", name: "Hotel Gamma", city: "Baku", active: false },
];
const RESTAURANTS = [
  { id: "r1", name: "Rest One", city: "Baku", active: true },
  { id: "r2", name: "Rest Two", city: "Sheki", active: true },
];
const MENUS = [
  { id: "m1", restaurant_id: "r1", name: "Set Lunch", menu_type: "Set", applies: "Lunch", active: true },
  { id: "m2", restaurant_id: "r2", name: "Grand Table", menu_type: "Buffet", applies: "Dinner", active: true },
];
const GUIDES = [
  { id: "g1", first_name: "Ali", last_name: "Karimov", nickname: "Alik", active: true },
  { id: "g2", first_name: "Vugar", last_name: "Mammadov", nickname: null, active: true },
];
const TRANSPORTS = [{ id: "t1", name: "Trans Co", city: "Baku", active: true }];

function mkData(over: Partial<SupplierPanelData> = {}): SupplierPanelData {
  return {
    categoryRows: [], assignmentRows: [],
    hotels: HOTELS, restaurants: RESTAURANTS, menus: MENUS, guides: GUIDES, transports: TRANSPORTS,
    roomingReceived: false, ...over,
  };
}

function mockActions(): { actions: SupplierPanelActions; calls: Array<{ op: string; args: unknown[] }> } {
  const calls: Array<{ op: string; args: unknown[] }> = [];
  const okv = <T,>(data: T): SupplierActionOutcome<T> => ({ ok: true, data });
  return {
    calls,
    actions: {
      async assignReservationSupplier(i) { calls.push({ op: "assign", args: [i] }); return okv({ id: "new" }); },
      async updateReservationSupplierAssignment(i) { calls.push({ op: "update", args: [i] }); return okv(undefined); },
      async confirmReservationSupplierAssignment(a, r) { calls.push({ op: "confirm", args: [a, r] }); return okv(undefined); },
      async unconfirmReservationSupplierAssignment(a, r) { calls.push({ op: "unconfirm", args: [a, r] }); return okv(undefined); },
      async cancelReservationSupplierAssignment(a, r) { calls.push({ op: "cancel", args: [a, r] }); return okv(undefined); },
      async markReservationSupplierCategoryComplete(r, c) { calls.push({ op: "complete", args: [r, c] }); return okv(undefined); },
      async markReservationSupplierCategoryNA(r, c) { calls.push({ op: "na", args: [r, c] }); return okv(undefined); },
      async reopenReservationSupplierCategory(r, c) { calls.push({ op: "reopen", args: [r, c] }); return okv(undefined); },
      async updateReservationSupplierCategoryNote(r, c, n) { calls.push({ op: "note", args: [r, c, n] }); return okv(undefined); },
    },
  };
}

const renderPanel = (over: Partial<SupplierAssignmentPanelProps> = {}): string =>
  renderToStaticMarkup(
    <SupplierAssignmentPanel reservationId={RID} role="regular" archived={false} cancelled={false}
      data={mkData()} actions={mockActions().actions} {...over} />,
  );

const buttons = (html: string, text: string): string[] =>
  html.match(new RegExp(`<button[^>]*>${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}<`, "g")) ?? [];
const hasButton = (html: string, text: string): boolean => buttons(html, text).length > 0;
const buttonDisabled = (html: string, text: string): boolean => buttons(html, text).some((b) => /\sdisabled=""/.test(b));

const cat = (category: string, status: string, note: string | null = null): CategoryRow => ({ category, status, note });
const asg = (o: { id: string; category: string; status: string } & Partial<AssignmentRow>): AssignmentRow => ({
  hotel_supplier_id: null, restaurant_id: null, restaurant_menu_id: null, guide_id: null, transport_company_id: null, note: null, ...o,
});
const build = (over: Partial<SupplierPanelData>, role = "master", archived = false, cancelled = false) =>
  buildSupplierPanelModel({ data: mkData(over), role, archived, cancelled });
const byCat = (m: ReturnType<typeof build>, c: string) => m.categories.find((x) => x.category === c)!;

describe("B3 adapter — structure + missing-category handling", () => {
  it("always yields exactly the four categories in the locked order Hotel/Transport/Guide/Restaurants", () => {
    const m = build({});
    expect(m.categories.map((c) => c.category)).toEqual(["hotel", "transport", "guide", "restaurant"]);
    expect(m.categories.map((c) => c.label)).toEqual(["Hotel", "Transport", "Guide", "Restaurants"]);
  });
  it("a missing DB category row is interpreted as not_started (no synthesis into readiness)", () => {
    const m = build({ categoryRows: [] });
    expect(byCat(m, "hotel").status).toBe("not_started");
    expect(byCat(m, "hotel").ready).toBe(false);
    expect(m.supplierReady).toBe(false);
  });
  it("multiple active assignments in one category all render as active rows", () => {
    const m = build({
      categoryRows: [cat("hotel", "in_progress")],
      assignmentRows: [asg({ id: "a1", category: "hotel", status: "assigned", hotel_supplier_id: "h1" }),
        asg({ id: "a2", category: "hotel", status: "confirmed", hotel_supplier_id: "h2" })],
    });
    expect(byCat(m, "hotel").activeRows.map((r) => r.targetName)).toEqual(["Hotel Alpha", "Hotel Beta"]);
  });
});

describe("B3 adapter — readiness uses B1 only", () => {
  it("N/A is ready; not_started/in_progress are not", () => {
    const m = build({ categoryRows: [cat("hotel", "na"), cat("transport", "not_started"), cat("guide", "in_progress")] });
    expect(byCat(m, "hotel").ready).toBe(true);
    expect(byCat(m, "transport").ready).toBe(false);
    expect(byCat(m, "guide").ready).toBe(false);
  });
  it("complete is ready only when ≥1 active AND every active is confirmed", () => {
    const unconfirmed = build({ categoryRows: [cat("hotel", "complete")], assignmentRows: [asg({ id: "a1", category: "hotel", status: "assigned", hotel_supplier_id: "h1" })] });
    expect(byCat(unconfirmed, "hotel").ready).toBe(false);
    const confirmed = build({ categoryRows: [cat("hotel", "complete")], assignmentRows: [asg({ id: "a1", category: "hotel", status: "confirmed", hotel_supplier_id: "h1" })] });
    expect(byCat(confirmed, "hotel").ready).toBe(true);
  });
  it("cancelled assignments are historical — excluded from readiness and from active rows", () => {
    const m = build({
      categoryRows: [cat("hotel", "complete")],
      assignmentRows: [asg({ id: "a1", category: "hotel", status: "confirmed", hotel_supplier_id: "h1" }),
        asg({ id: "a2", category: "hotel", status: "cancelled", hotel_supplier_id: "h2" })],
    });
    expect(byCat(m, "hotel").ready).toBe(true);
    expect(byCat(m, "hotel").activeRows).toHaveLength(1);
    expect(byCat(m, "hotel").cancelledRows.map((r) => r.targetName)).toEqual(["Hotel Beta"]);
  });
  it("all four categories ready ⇒ supplierReady; a missing category prevents it", () => {
    const all = build({ categoryRows: [cat("hotel", "na"), cat("transport", "na"), cat("guide", "na"), cat("restaurant", "na")] });
    expect(all.supplierReady).toBe(true);
    expect(all.readyCount).toBe(4);
    const missing = build({ categoryRows: [cat("hotel", "na"), cat("transport", "na"), cat("guide", "na")] });
    expect(missing.supplierReady).toBe(false);
  });
  it("document readiness = supplierReady AND rooming received (read-only composition)", () => {
    const ready = { categoryRows: [cat("hotel", "na"), cat("transport", "na"), cat("guide", "na"), cat("restaurant", "na")] };
    expect(build({ ...ready, roomingReceived: true }).doc.finalItineraryReady).toBe(true);
    expect(build({ ...ready, roomingReceived: true }).doc.invoiceReady).toBe(true);
    expect(build({ ...ready, roomingReceived: false }).doc.finalItineraryReady).toBe(false);
    expect(build({ categoryRows: [cat("hotel", "na")], roomingReceived: true }).doc.invoiceReady).toBe(false);
  });
  it("isRoomingReceived maps received/sent_to_hotel → true; partial/not_received/blank → false", () => {
    expect(["received", "sent_to_hotel"].map(isRoomingReceived)).toEqual([true, true]);
    expect(["not_received", "partial", "", null, undefined].map(isRoomingReceived)).toEqual([false, false, false, false, false]);
  });
});

describe("B3 adapter — catalogue options + dependent menus", () => {
  it("each category exposes only its own catalogue, active rows only", () => {
    const m = build({ categoryRows: [cat("hotel", "not_started")] });
    expect(byCat(m, "hotel").options.map((o) => o.label)).toEqual(["Hotel Alpha", "Hotel Beta"]); // h3 inactive excluded
    expect(byCat(m, "transport").options.map((o) => o.label)).toEqual(["Trans Co"]);
    expect(byCat(m, "guide").options.map((o) => o.label)).toEqual(["Alik", "Vugar Mammadov"]);
    expect(byCat(m, "restaurant").options.map((o) => o.label)).toEqual(["Rest One", "Rest Two"]);
  });
  it("an already-active target is excluded from options; a cancelled target may be assigned again", () => {
    const active = build({ categoryRows: [cat("hotel", "in_progress")], assignmentRows: [asg({ id: "a1", category: "hotel", status: "assigned", hotel_supplier_id: "h1" })] });
    expect(active.categories[0].options.map((o) => o.id)).toEqual(["h2"]);           // h1 active → excluded
    const cancelled = build({ categoryRows: [cat("hotel", "in_progress")], assignmentRows: [asg({ id: "a1", category: "hotel", status: "cancelled", hotel_supplier_id: "h1" })] });
    expect(cancelled.categories[0].options.map((o) => o.id)).toEqual(["h1", "h2"]);   // cancelled → reusable
  });
  it("restaurant menus are filtered to the chosen restaurant and empty when none is chosen", () => {
    const m = build({ categoryRows: [cat("restaurant", "not_started")] });
    const menus: readonly MenuOption[] = byCat(m, "restaurant").menuOptions;
    expect(menusForRestaurant(menus, "r1").map((x) => x.id)).toEqual(["m1"]);
    expect(menusForRestaurant(menus, "r2").map((x) => x.id)).toEqual(["m2"]);
    expect(menusForRestaurant(menus, "")).toEqual([]);
  });
  it("guide display name prefers nickname, else first+last", () => {
    expect(guideDisplayName({ first_name: "Ali", last_name: "K", nickname: "Alik" })).toBe("Alik");
    expect(guideDisplayName({ first_name: "Vugar", last_name: "Mammadov", nickname: null })).toBe("Vugar Mammadov");
  });
});

describe("B3 adapter — role capability flags (UI convenience; DB is the boundary)", () => {
  const withAssigned = { categoryRows: [cat("hotel", "in_progress")], assignmentRows: [asg({ id: "a1", category: "hotel", status: "assigned", hotel_supplier_id: "h1" })] };
  it("Finance is fully read-only", () => {
    const h = byCat(build(withAssigned, "finance"), "hotel");
    expect([h.canAdd, h.canEditNote, h.canManage, h.activeRows[0].canConfirm, h.activeRows[0].canCancel]).toEqual([false, false, false, false, false]);
  });
  it("Regular/Supervisor may add/edit/cancel assigned, but never confirm/complete/na/reopen", () => {
    for (const role of ["regular", "supervisor"]) {
      const h = byCat(build(withAssigned, role), "hotel");
      expect([h.canAdd, h.canEditNote, h.activeRows[0].canEdit, h.activeRows[0].canCancel]).toEqual([true, true, true, true]);
      expect([h.canManage, h.activeRows[0].canConfirm, h.canMarkComplete, h.canMarkNA, h.canReopen]).toEqual([false, false, false, false, false]);
    }
  });
  it("Master/Admin may confirm and manage category transitions", () => {
    for (const role of ["master", "admin"]) {
      const h = byCat(build(withAssigned, role), "hotel");
      expect(h.canManage).toBe(true);
      expect(h.activeRows[0].canConfirm).toBe(true);
    }
  });
  it("a confirmed row is not directly editable (must Unconfirm first); cancel is manager-only", () => {
    const conf = { categoryRows: [cat("hotel", "in_progress")], assignmentRows: [asg({ id: "a1", category: "hotel", status: "confirmed", hotel_supplier_id: "h1" })] };
    const reg = byCat(build(conf, "regular"), "hotel").activeRows[0];
    expect([reg.canEdit, reg.canUnconfirm, reg.canCancel]).toEqual([false, false, false]);
    const mst = byCat(build(conf, "master"), "hotel").activeRows[0];
    expect([mst.canEdit, mst.canUnconfirm, mst.canCancel]).toEqual([false, true, true]);
  });
  it("Complete needs all-confirmed & non-empty; N/A needs zero active; Add blocked while N/A", () => {
    const unconf = byCat(build(withAssigned, "master"), "hotel");
    expect([unconf.canMarkComplete, unconf.canMarkNA]).toEqual([false, false]); // 1 unconfirmed active
    const conf = byCat(build({ categoryRows: [cat("hotel", "in_progress")], assignmentRows: [asg({ id: "a1", category: "hotel", status: "confirmed", hotel_supplier_id: "h1" })] }, "master"), "hotel");
    expect(conf.canMarkComplete).toBe(true);
    const empty = byCat(build({ categoryRows: [cat("hotel", "not_started")] }, "master"), "hotel");
    expect([empty.canMarkComplete, empty.canMarkNA]).toEqual([false, true]);
    const na = byCat(build({ categoryRows: [cat("hotel", "na")] }, "master"), "hotel");
    expect([na.canAdd, na.canReopen]).toEqual([false, true]);
  });
  it("archived and cancelled reservations disable all write affordances and expose a lock reason", () => {
    const arch = build(withAssigned, "master", true, false);
    expect(arch.lockedReason).toMatch(/archived/i);
    expect([byCat(arch, "hotel").canAdd, byCat(arch, "hotel").canManage, byCat(arch, "hotel").activeRows[0].canConfirm]).toEqual([false, false, false]);
    const canc = build(withAssigned, "master", false, true);
    expect(canc.lockedReason).toMatch(/cancelled/i);
    expect(byCat(canc, "hotel").canAdd).toBe(false);
  });
});

describe("B3 view — rendered structure + readiness", () => {
  it("renders the heading, the X-of-4 summary and the four category sections in order", () => {
    const html = renderPanel();
    expect(html).toContain('id="supplier-assignment-heading"');
    expect(html).toContain("0 of 4 categories ready");
    const order = ["cat-hotel", "cat-transport", "cat-guide", "cat-restaurant"].map((id) => html.indexOf(`id="${id}"`));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every((i) => i >= 0)).toBe(true);
  });
  it("a missing category row renders 'Not started' and readiness is never colour-only", () => {
    const html = renderPanel();
    expect(html).toContain("Not started");
    expect(html).toContain("○ Not ready");            // glyph + word, not colour alone
    expect(html).toContain("Ready for Final Itinerary");
    expect(html).toContain("Operationally ready to invoice");   // RP4 §4 — reworded to disambiguate from pricing
  });
  it("document-readiness badges reflect supplierReady && rooming", () => {
    const ready = renderPanel({ role: "master", data: mkData({ categoryRows: [cat("hotel", "na"), cat("transport", "na"), cat("guide", "na"), cat("restaurant", "na")], roomingReceived: true }) });
    expect(ready).toContain("4 of 4 categories ready");
    expect(ready).toMatch(/Operationally ready to invoice:\s*<span[^>]*>✓ Yes/);
    expect(ready).toContain("the invoice figures");             // RP4 §4 — operational≠billing caption present (money-word-free)
  });
});

describe("B3 view — role-gated controls in the DOM", () => {
  const withAssigned = mkData({ categoryRows: [cat("hotel", "in_progress")], assignmentRows: [asg({ id: "a1", category: "hotel", status: "assigned", hotel_supplier_id: "h1" })] });
  it("Regular can add/edit/cancel assigned; confirm/complete/na are shown DISABLED, reopen absent", () => {
    const html = renderPanel({ role: "regular", data: withAssigned });
    expect(hasButton(html, "Add supplier")).toBe(true);
    expect(hasButton(html, "Edit")).toBe(true);
    expect(hasButton(html, "Cancel")).toBe(true);
    // INV-READY-02 RESTATED. The claim was "sees no confirm/complete/na", and it described the
    // defect rather than the rule: the controls were ABSENT, so a Regular or Supervisor who had
    // done everything they were allowed to do met a screen that answered with silence and a
    // readiness flag that would not move. The rule itself is unchanged and is what this line has
    // always been about — a Regular may not confirm and may not complete — so it is now asserted
    // as what it is: the controls are THERE, DISABLED, and carry the reason.
    expect(hasButton(html, "Confirm")).toBe(true);
    expect(buttonDisabled(html, "Confirm"), "…and a Regular still cannot press it").toBe(true);
    expect(hasButton(html, "Mark complete")).toBe(true);
    expect(buttonDisabled(html, "Mark complete")).toBe(true);
    expect(hasButton(html, "Mark N/A")).toBe(true);
    expect(buttonDisabled(html, "Mark N/A")).toBe(true);
    // Reopen belongs to a state a Regular can never reach, and stays absent.
    expect(hasButton(html, "Reopen")).toBe(false);
  });
  it("Master sees Confirm (labelled by supplier) and disabled Complete/N-A with the right reasons", () => {
    const html = renderPanel({ role: "master", data: withAssigned });
    expect(html).toContain('aria-label="Confirm Hotel Alpha"');
    expect(buttonDisabled(html, "Mark complete")).toBe(true);   // 1 unconfirmed active
    expect(buttonDisabled(html, "Mark N/A")).toBe(true);        // 1 active present
    expect(html).toContain("Confirm every supplier first");
  });
  it("Finance is read-only: no mutation controls, explicit read-only note", () => {
    const html = renderPanel({ role: "finance", data: withAssigned });
    expect(hasButton(html, "Add supplier")).toBe(false);
    expect(hasButton(html, "Confirm")).toBe(false);
    expect(html).toContain("Finance access is read-only");
    expect(html).toContain("Hotel Alpha");                     // still sees the assignment
  });
  it("archived reservation disables all controls but keeps assignments, history and the lock note", () => {
    const data = mkData({ categoryRows: [cat("hotel", "in_progress")], assignmentRows: [asg({ id: "a1", category: "hotel", status: "assigned", hotel_supplier_id: "h1" }), asg({ id: "a2", category: "hotel", status: "cancelled", hotel_supplier_id: "h2" })] });
    const html = renderPanel({ role: "master", archived: true, data });
    expect(html).toMatch(/archived/i);
    expect(hasButton(html, "Add supplier")).toBe(false);
    expect(hasButton(html, "Confirm")).toBe(false);
    expect(html).toContain("Hotel Alpha");                     // assignment still visible
    expect(html).toContain("Cancelled history (1)");           // history still visible
  });
});

describe("B3 view — catalogue UX, a11y, financial separation", () => {
  it("each category offers only its own catalogue; inactive catalogue rows never appear", () => {
    const html = renderPanel({ role: "regular" });
    for (const name of ["Hotel Alpha", "Hotel Beta", "Trans Co", "Alik", "Vugar Mammadov", "Rest One", "Rest Two"]) expect(html).toContain(name);
    expect(html).not.toContain("Hotel Gamma");                 // inactive hotel excluded
    expect(html).toContain('aria-label="Restaurant menu"');    // dependent menu picker present
  });
  it("empty catalogue shows a useful empty state", () => {
    const html = renderPanel({ role: "regular", data: mkData({ transports: [] }) });
    expect(html).toContain("No active transport options in the catalogue yet.");
  });
  it("N/A category hides Add and offers Reopen to a manager", () => {
    const html = renderPanel({ role: "master", data: mkData({ categoryRows: [cat("hotel", "na")] }) });
    const hotelSection = html.slice(html.indexOf('id="cat-hotel"'), html.indexOf('id="cat-transport"'));
    expect(hotelSection).not.toContain("Add supplier");
    expect(hotelSection).toContain("Reopen Hotel");
  });
  it("has semantic headings, labelled controls, an accessible error region and keyboard-safe history", () => {
    const html = renderPanel({ role: "regular", data: mkData({ assignmentRows: [asg({ id: "a1", category: "hotel", status: "cancelled", hotel_supplier_id: "h1" })], categoryRows: [cat("hotel", "not_started")] }) });
    expect(html).toContain("<h2");
    expect(html).toContain("<h3");
    expect(html).toContain('role="alert"');
    expect(html).toContain("<details");
    expect(html).toContain("<summary");
    expect(html).not.toContain("w-[");                         // no fixed-width overflow pattern
  });
  it("renders NO financial value fields (whole-word money sweep)", () => {
    const html = renderPanel({ role: "master", data: mkData({ categoryRows: [cat("restaurant", "in_progress")], assignmentRows: [asg({ id: "a1", category: "restaurant", status: "assigned", restaurant_id: "r1", restaurant_menu_id: "m1" })] }) }).toLowerCase();
    for (const w of ["price", "amount", "cost", "currency", "margin", "profit", "commission", "payment", "cost_pp", "usd", "eur"]) {
      expect(new RegExp(`\\b${w}\\b`).test(html), `rendered UI contains money word "${w}"`).toBe(false);
    }
  });
});

/* ── static safety pins (view + adapter) ──────────────────────────────────── */
const VIEW = readFileSync(resolve(HERE, "./SupplierAssignmentPanel.tsx"), "utf8");
const MODEL = readFileSync(resolve(HERE, "./supplierAssignmentPanelModel.ts"), "utf8");

describe("B3 — static safety pins (view + adapter)", () => {
  it("view + adapter import NO server action, Supabase client, env, fetch or service-role", () => {
    for (const [name, text] of [["view", VIEW], ["adapter", MODEL]] as const) {
      expect(text.includes("assignmentActions"), `${name}: server-action import`).toBe(false);
      expect(text.includes("@/lib/supabase") || text.includes("createClient"), `${name}: supabase client`).toBe(false);
      expect(text.includes("use server"), `${name}: server directive`).toBe(false);
      expect(text.includes("process.env"), `${name}: env`).toBe(false);
      expect(/service[-_]?role/i.test(text), `${name}: service role`).toBe(false);
      expect(/\bfetch\s*\(/.test(text), `${name}: raw fetch`).toBe(false);
      expect(text.includes(".from("), `${name}: direct table access`).toBe(false);
    }
  });
  it("adapter reuses the B1 domain model for readiness (never reimplements it)", () => {
    expect(MODEL).toMatch(/from "\.\.\/\.\.\/\.\.\/lib\/reservation\/supplierAssignment"/);
    for (const fn of ["isSupplierCategoryReady", "isReservationSupplierReady"]) expect(MODEL).toContain(fn);
  });
  it("no cost-line / financial / segment concepts leak into the view or adapter", () => {
    for (const [name, text] of [["view", VIEW], ["adapter", MODEL]] as const) {
      for (const bad of ["cost_pp", "reservation_cost", "lib/reservation/pl", "costsheet", "segment_sell", "reservation_segment", "invoice/lines"]) {
        expect(text.includes(bad), `${name} references ${bad}`).toBe(false);
      }
    }
  });
});

// ================================================================================================
// A-001 — CONFIRMED SUPPLIER ROWS ARE VISIBLE AT ROW LEVEL.
//
// Owner alpha observation: confirmed rows were too easy to miss. Every active row drew the same
// `border-slate-100 bg-slate-50` and only a small chip at the end of the line differed, so an
// operator scanning for what was left to chase had to read every chip in turn.
//
// These tests assert the RENDERED row markup, because the defect was a rendering one — the model
// already knew the status perfectly well. They key on `status`, never on the word "Confirmed",
// which is the trap the ticket calls out: the pill text and the row treatment must be able to
// disagree in a test, or the test proves nothing about which one drives which.
// ================================================================================================

/** Everything the panel draws BEFORE the cancelled-history <details>. Deliberately NOT "all <li>
 *  elements": the panel also renders a documents-readiness list, so a bare <li> count picked up
 *  four unrelated items and would have made the cancelled-row test pass for the wrong reason. */
const activeRegion = (html: string): string => html.split("<details")[0];
/** The one <li> that renders a named active assignment row. Slicing at <details> first keeps the
 *  active and cancelled populations apart, so a cancelled row can never satisfy an assertion
 *  meant for an active one. */
const rowFor = (html: string, name: string): string => {
  const lis = (html.split("<details")[0].match(/<li[\s\S]*?<\/li>/g) ?? []).filter((li) => li.includes(name));
  expect(lis.length, `exactly one active row for ${name}`).toBe(1);
  return lis[0];
};
const GREEN_ROW = "bg-emerald-50";
const GREEN_ACCENT = "border-l-emerald-500";

describe("A-001 — confirmed rows get a restrained row-level green treatment", () => {
  const mixed = mkData({
    categoryRows: [cat("hotel", "in_progress")],
    assignmentRows: [
      asg({ id: "a1", category: "hotel", status: "confirmed", hotel_supplier_id: "h1" }),  // Hotel Alpha
      asg({ id: "a2", category: "hotel", status: "assigned", hotel_supplier_id: "h2" }),   // Hotel Beta
    ],
  });

  it("the CONFIRMED row carries the green row tint and the left accent", () => {
    const row = rowFor(renderPanel({ role: "master", data: mixed }), "Hotel Alpha");
    expect(row, "row-level tint").toContain(GREEN_ROW);
    expect(row, "left accent bar").toContain(GREEN_ACCENT);
  });

  it("the UNCONFIRMED (assigned) row does NOT", () => {
    const row = rowFor(renderPanel({ role: "master", data: mixed }), "Hotel Beta");
    expect(row, "no green tint on a row still to be chased").not.toContain(GREEN_ROW);
    expect(row, "and no accent bar").not.toContain(GREEN_ACCENT);
    expect(row, "it keeps its own neutral tint rather than going blank").toContain("bg-slate-50");
  });

  it("the two rows are genuinely different markup - the whole point of the ticket", () => {
    const html = renderPanel({ role: "master", data: mixed });
    expect(rowFor(html, "Hotel Alpha")).not.toBe(rowFor(html, "Hotel Beta"));
  });

  it("a CANCELLED assignment never looks confirmed", () => {
    const html = renderPanel({
      role: "master",
      data: mkData({
        categoryRows: [cat("hotel", "in_progress")],
        assignmentRows: [asg({ id: "a1", category: "hotel", status: "cancelled", hotel_supplier_id: "h1" })],
      }),
    });
    // It renders in the collapsed history list, not among the active rows…
    expect(html).toContain("Cancelled history");
    // Asserted on the active assignment LIST, not on the supplier's name: "Hotel Alpha" also
    // appears legitimately in the "Add hotel" catalogue dropdown, because cancelling an assignment
    // returns that hotel to the pool of things you may assign. A name search here would fail for a
    // reason that has nothing to do with the row tone.
    expect(activeRegion(html), "no active assignment list is rendered at all").not.toContain('class="space-y-1.5"');
    expect(activeRegion(html), "the empty state stands in its place instead").toContain("No suppliers assigned yet");
    // …and nothing anywhere in the cancelled markup carries the confirmed treatment.
    const history = html.slice(html.indexOf("<details"));
    expect(history).toContain("Hotel Alpha");
    expect(history, "no green tint").not.toContain(GREEN_ROW);
    expect(history, "no accent bar").not.toContain(GREEN_ACCENT);
    expect(history, "and it stays struck through").toContain("line-through");
  });

  it("the treatment is driven by STATUS, not by the word 'Confirmed' appearing in the row", () => {
    // The trap the ticket names. An ASSIGNED row legitimately renders a button whose text is
    // "Confirm", and the category header can read "Confirm every supplier first" — a naive
    // implementation keyed on the word would tint the very rows that still need chasing.
    const html = renderPanel({ role: "master", data: mixed });
    const beta = rowFor(html, "Hotel Beta");
    expect(beta, "the assigned row really does contain the word").toContain("Confirm");
    expect(beta, "…and is still not tinted").not.toContain(GREEN_ROW);
  });

  it("the existing Confirmed pill is untouched - colour is never the only cue", () => {
    const row = rowFor(renderPanel({ role: "master", data: mixed }), "Hotel Alpha");
    // The word survives, in the same chip, with the same chip styling as before this slice.
    expect(row).toContain(">Confirmed<");
    expect(row, "same pill shape").toContain("rounded-full");
    expect(row, "same pill colours").toContain("border-emerald-300");
    expect(row, "…and the pill's text tone is unchanged").toContain("text-emerald-800");
  });

  it("the row keeps its layout: same padding, same flex, pill and buttons in place", () => {
    const html = renderPanel({ role: "master", data: mixed });
    const alpha = rowFor(html, "Hotel Alpha");
    for (const cls of ["flex", "flex-wrap", "items-center", "gap-2", "rounded-lg", "p-2"]) {
      expect(alpha, `layout class ${cls} preserved`).toContain(cls);
    }
    // Unconfirm is the action a confirmed row offers; it must still be reachable and in the row.
    expect(alpha).toContain("Unconfirm Hotel Alpha");
    expect(alpha, "the action group still sits at the end").toContain("ml-auto");
  });

  it("every active row still renders exactly one status pill, confirmed or not", () => {
    const html = renderPanel({ role: "master", data: mixed });
    for (const name of ["Hotel Alpha", "Hotel Beta"]) {
      expect((rowFor(html, name).match(/rounded-full/g) ?? []).length, `${name}`).toBe(1);
    }
  });

  it("the amber and red warning tones elsewhere on the panel are unchanged", () => {
    // The readiness badge is the amber one. A green row treatment must not have bled into it.
    const notReady = renderPanel({ role: "master", data: mixed });
    expect(notReady, "amber readiness tone survives").toContain("border-amber-300 bg-amber-50 text-amber-800");
    expect(notReady).toContain("○ Not ready");
  });

  it("the tone map is exhaustive over the real status union, with no green default", () => {
    // Static pin: an unknown status must not fall through to the confirmed styling. The adapter
    // already normalises unknown values to "assigned", and this keeps the map honest about it.
    const src = readFileSync(resolve(HERE, "./SupplierAssignmentPanel.tsx"), "utf8");
    expect(src).toContain("const ASG_ROW_TONE: Record<SupplierAssignmentStatus, string> = {");
    // The declaration carries its type annotation, so the pattern must allow it — an
    // `ASG_ROW_TONE = {` literal never appears in the source at all.
    expect(src).toMatch(/ASG_ROW_TONE[^=]*= \{[\s\S]*?assigned:[\s\S]*?confirmed:[\s\S]*?cancelled:[\s\S]*?\};/);
    expect(src, "the row uses the map, not a literal").toContain("${ASG_ROW_TONE[row.status]}");
    expect(src, "and the old hard-coded row classes are gone")
      .not.toContain('className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2"');
  });

  it("cancelled is mapped to a neutral, so a future refactor cannot inherit green", () => {
    const src = readFileSync(resolve(HERE, "./SupplierAssignmentPanel.tsx"), "utf8");
    const map = (src.match(/const ASG_ROW_TONE[\s\S]*?\};/) ?? [""])[0];
    const cancelledLine = (map.match(/cancelled: "([^"]*)"/) ?? [])[1] ?? "";
    expect(cancelledLine, "cancelled row tone exists").not.toBe("");
    expect(cancelledLine, "and is not green").not.toContain("emerald");
    const confirmedLine = (map.match(/confirmed: "([^"]*)"/) ?? [])[1] ?? "";
    expect(confirmedLine, "…while confirmed is").toContain("emerald");
    expect(confirmedLine, "with an accent, not tint alone").toContain("border-l-");
  });

  it("readiness rules are untouched - the model still decides, the colour only reports", () => {
    // Guard against the tempting mistake of deriving readiness from the new visual state.
    const m = build({
      categoryRows: [cat("hotel", "in_progress")],
      assignmentRows: [asg({ id: "a1", category: "hotel", status: "confirmed", hotel_supplier_id: "h1" })],
    });
    const hotel = byCat(m, "hotel");
    expect(hotel.activeRows.map((r) => r.status)).toEqual(["confirmed"]);
    expect(hotel.ready, "in_progress + confirmed row is still not a READY category").toBe(false);
    const src = readFileSync(resolve(HERE, "./SupplierAssignmentPanel.tsx"), "utf8");
    expect(src, "no readiness logic was added to the view").not.toContain("ASG_ROW_TONE[row.status] ===");
  });
});
