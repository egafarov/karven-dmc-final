"use client";

// P2-CORE-3A B3 — reservation Supplier Assignment & Readiness panel (PURE presentational view).
// Renders the operational supplier-assignment surface: a readiness summary, the four mandatory
// category sections (Hotel · Transport · Guide · Restaurants), assignment rows with role-gated
// actions, catalogue pickers, and cancelled history. It imports NO server actions, NO Supabase and
// NO env: the nine B2 actions arrive via the `actions` PROP (bound in the .connected wrapper; mocked
// in tests) so this file renders safely under renderToStaticMarkup. Readiness comes ONLY from the B1
// domain model via the pure adapter. NO cost line / amount / currency / supplier payment is shown
// (AQA-030/AQA-031 financial separation). Local style consts mirror TruthPanel (no alias import).

import { useMemo, useState } from "react";
import {
  buildSupplierPanelModel, menusForRestaurant,
  SUPPLIER_CONFIRM_GATE_SHORT, SUPPLIER_COMPLETE_GATE_SHORT, SUPPLIER_REOPEN_GATE_SHORT,
  SUPPLIER_READINESS_GATE_NOTE,
  type SupplierPanelData, type SupplierPanelActions, type SupplierActionOutcome,
  type CategoryVM, type AssignmentRowVM,
} from "./supplierAssignmentPanelModel";
import type { SupplierCategoryStatus, SupplierAssignmentStatus } from "../../../lib/reservation/supplierAssignment";

export interface SupplierAssignmentPanelProps {
  reservationId: string;
  role: string;
  archived: boolean;
  cancelled: boolean;
  data: SupplierPanelData;
  actions: SupplierPanelActions;
  onChanged?: () => void;
}

const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";
const inp = "rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]";
const lbl = "text-[11px] font-semibold uppercase tracking-wide text-slate-500";
const btnPrimary = "rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:cursor-not-allowed disabled:opacity-50";
const btnGhost = "rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:border-[#16a9c7] disabled:cursor-not-allowed disabled:opacity-50";
const chip = "inline-block rounded-full border px-2 py-0.5 text-[11px] font-medium";
/** INV-READY-02 — one id, so every disabled Confirm / Complete / N-A control on the panel points
 *  its `aria-describedby` at the SAME sentence. A disabled button cannot take focus, so its
 *  `title` is never announced; the described-by target is what a screen reader can actually reach. */
const GATE_ID = "supplier-confirm-gate";

const CAT_STATUS_STYLE: Record<SupplierCategoryStatus, string> = {
  not_started: "border-slate-300 bg-slate-50 text-slate-600",
  in_progress: "border-sky-300 bg-sky-50 text-sky-800",
  complete: "border-emerald-300 bg-emerald-50 text-emerald-800",
  na: "border-zinc-300 bg-zinc-100 text-zinc-600",
};
const ASG_STATUS_STYLE: Record<SupplierAssignmentStatus, string> = {
  assigned: "border-sky-300 bg-sky-50 text-sky-800",
  confirmed: "border-emerald-300 bg-emerald-50 text-emerald-800",
  cancelled: "border-slate-300 bg-slate-100 text-slate-500",
};

// A-001 — THE ROW ITSELF CARRIES THE CONFIRMED STATE, NOT JUST THE PILL.
//
// Owner alpha observation: confirmed supplier rows are too easy to miss. Every active row drew the
// same `border-slate-100 bg-slate-50`, so the only thing separating a confirmed supplier from an
// unconfirmed one was a small chip at the end of the line. On a reservation with four categories
// and several suppliers each, an operator scanning for what is left to chase had to read every
// chip in turn. The row is the unit the eye actually scans, so the row is what has to change.
//
// KEYED ON `row.status`, NOT ON THE WORD "Confirmed". `SUPPLIER_ASSIGNMENT_STATUSES` is
// ["assigned", "confirmed", "cancelled"] (lib/reservation/supplierAssignment), and the status is
// already normalised by `asAssignmentStatus` in the adapter, so an unknown value from the database
// lands on "assigned" — neutral — rather than falling through to a green default.
//
// RESTRAINT IS THE DESIGN. `emerald-50` at the same weight the sky/slate rows already use, plus a
// left accent that gives the eye an edge to run down a list; no bold text, no full-strength fill,
// no change to the row's height, padding, or the position of the pill and buttons. Confirmed rows
// are the QUIET state — the ones needing attention should still win any competition for attention,
// which is why `assigned` keeps a visible tint of its own rather than becoming plain white.
//
// COLOUR IS NEVER THE ONLY CUE, per this file's existing rule two lines below. Three cues stack:
// the accent bar (position/shape), the tint (colour) and the unchanged "Confirmed" pill, which
// carries the word. Remove the colour entirely and the row still reads correctly.
//
// `cancelled` is present for exhaustiveness only — cancelled assignments render in their own
// collapsed "Cancelled history" list further down, with their own muted markup, and never reach
// this map. It is mapped to a muted neutral so that if that list is ever refactored to share this
// renderer, a cancelled row cannot inherit the confirmed treatment by default.
const ASG_ROW_TONE: Record<SupplierAssignmentStatus, string> = {
  assigned: "border-slate-100 bg-slate-50",
  confirmed: "border-emerald-200 bg-emerald-50 border-l-4 border-l-emerald-500",
  cancelled: "border-slate-100 bg-white",
};
// Readiness is never conveyed by colour alone: every badge pairs a glyph + word with its colour.
const readyText = (ok: boolean) => (ok ? "✓ Ready" : "○ Not ready");
const yesNo = (ok: boolean) => (ok ? "✓ Yes" : "○ No");

export function SupplierAssignmentPanel(props: SupplierAssignmentPanelProps) {
  const { data, role, archived, cancelled, actions, onChanged, reservationId } = props;
  const model = useMemo(
    () => buildSupplierPanelModel({ data, role, archived, cancelled }),
    [data, role, archived, cancelled],
  );

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [addTarget, setAddTarget] = useState<Record<string, string>>({});
  const [addMenu, setAddMenu] = useState<Record<string, string>>({});
  const [addNote, setAddNote] = useState<Record<string, string>>({});
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTarget, setEditTarget] = useState("");
  const [editMenu, setEditMenu] = useState("");
  const [editNote, setEditNote] = useState("");
  const busy = busyKey !== null;

  // No optimistic mutation: on success we reset only local form state and ask the server to refresh
  // (server truth re-renders the panel). Form input is preserved on a recoverable error (§9).
  const run = async (key: string, fn: () => Promise<SupplierActionOutcome<unknown>>, onOk?: () => void) => {
    if (busy) return;                                   // guard against double-submit
    setBusyKey(key); setError(null);
    try {
      const res = await fn();
      if (!res.ok) { setError(res.message); return; }
      onOk?.();
      onChanged?.();
    } catch {
      setError("The operation could not be completed. Please reload and try again.");
    } finally {
      setBusyKey(null);
    }
  };
  const confirmThen = (message: string, fn: () => void) => {
    if (typeof window === "undefined" || window.confirm(message)) fn();
  };

  const submitAdd = (cat: CategoryVM) => {
    const targetId = addTarget[cat.category] ?? "";
    if (!targetId) { setError(`Choose a ${cat.label.toLowerCase()} option first.`); return; }
    const menuId = cat.category === "restaurant" ? (addMenu[cat.category] || null) : null;
    void run(`add:${cat.category}`, () => actions.assignReservationSupplier({
      reservationId, category: cat.category, targetId,
      restaurantMenuId: menuId, note: (addNote[cat.category] ?? "").trim() || null,
    }), () => {
      setAddTarget((s) => ({ ...s, [cat.category]: "" }));
      setAddMenu((s) => ({ ...s, [cat.category]: "" }));
      setAddNote((s) => ({ ...s, [cat.category]: "" }));
    });
  };

  const startEdit = (row: AssignmentRowVM) => {
    setEditingId(row.id); setEditTarget(row.targetId); setEditMenu(row.menuId ?? ""); setEditNote(row.note ?? ""); setError(null);
  };
  const submitEdit = (cat: CategoryVM, row: AssignmentRowVM) => {
    if (!editTarget) { setError(`Choose a ${cat.label.toLowerCase()} option first.`); return; }
    const menuId = cat.category === "restaurant" ? (editMenu || null) : null;
    void run(`edit:${row.id}`, () => actions.updateReservationSupplierAssignment({
      assignmentId: row.id, reservationId, category: cat.category, targetId: editTarget,
      restaurantMenuId: menuId, note: editNote.trim() || null,
    }), () => setEditingId(null));
  };

  const doConfirm = (row: AssignmentRowVM) => void run(`confirm:${row.id}`, () => actions.confirmReservationSupplierAssignment(row.id, reservationId));
  const doUnconfirm = (row: AssignmentRowVM) => void run(`unconfirm:${row.id}`, () => actions.unconfirmReservationSupplierAssignment(row.id, reservationId));
  const doCancel = (row: AssignmentRowVM) => confirmThen(
    "Cancel this assignment? It becomes historical and no longer counts toward readiness.",
    () => void run(`cancel:${row.id}`, () => actions.cancelReservationSupplierAssignment(row.id, reservationId)),
  );
  const doComplete = (cat: CategoryVM) => void run(`complete:${cat.category}`, () => actions.markReservationSupplierCategoryComplete(reservationId, cat.category));
  const doNA = (cat: CategoryVM) => confirmThen(
    `Mark ${cat.label} as N/A for this reservation? It will count as ready with no supplier.`,
    () => void run(`na:${cat.category}`, () => actions.markReservationSupplierCategoryNA(reservationId, cat.category)),
  );
  const doReopen = (cat: CategoryVM) => confirmThen(
    `Reopen ${cat.label}? This clears its Complete or N/A state.`,
    () => void run(`reopen:${cat.category}`, () => actions.reopenReservationSupplierCategory(reservationId, cat.category)),
  );
  const saveNote = (cat: CategoryVM) => void run(
    `note:${cat.category}`,
    () => actions.updateReservationSupplierCategoryNote(reservationId, cat.category, (noteDraft[cat.category] ?? cat.note).trim() || null),
    () => setNoteDraft((s) => { const n = { ...s }; delete n[cat.category]; return n; }),
  );

  // one active assignment row — or its inline edit form when it is the row being edited (§9)
  const renderRow = (cat: CategoryVM, row: AssignmentRowVM) => {
    if (editingId === row.id) {
      const menus = menusForRestaurant(cat.menuOptions, editTarget);
      return (
        <li key={row.id} className="rounded-lg border border-sky-200 bg-sky-50 p-2">
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-[11px] text-slate-600">{cat.label} option
              <select value={editTarget} disabled={busy} aria-label={`Edit ${cat.label} option`}
                onChange={(e) => { setEditTarget(e.target.value); if (cat.category === "restaurant") setEditMenu(""); }}
                className={`${inp} mt-0.5 block w-full sm:w-48`}>
                <option value="">— select —</option>
                {cat.options.map((o) => <option key={o.id} value={o.id}>{o.label}{o.sublabel ? ` · ${o.sublabel}` : ""}</option>)}
                {!cat.options.some((o) => o.id === row.targetId) && <option value={row.targetId}>{row.targetName} (current)</option>}
              </select>
            </label>
            {cat.category === "restaurant" && (
              <label className="text-[11px] text-slate-600">Menu (optional)
                <select value={editMenu} disabled={busy} aria-label="Edit restaurant menu"
                  onChange={(e) => setEditMenu(e.target.value)} className={`${inp} mt-0.5 block w-full sm:w-44`}>
                  <option value="">— no menu —</option>
                  {menus.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                </select>
              </label>
            )}
            <label className="flex-1 text-[11px] text-slate-600">Note (optional)
              <input value={editNote} disabled={busy} onChange={(e) => setEditNote(e.target.value)}
                className={`${inp} mt-0.5 block w-full`} aria-label="Edit assignment note" />
            </label>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => submitEdit(cat, row)}>
              {busyKey === `edit:${row.id}` ? "Saving…" : "Save changes"}
            </button>
            <button type="button" className={btnGhost} disabled={busy} onClick={() => setEditingId(null)}>Cancel edit</button>
          </div>
        </li>
      );
    }
    return (
      <li key={row.id} className={`flex flex-wrap items-center gap-2 rounded-lg border p-2 ${ASG_ROW_TONE[row.status]}`}>
        <span className="text-sm font-semibold text-[#1b2c46]">{row.targetName}</span>
        {row.menuName && <span className="text-xs text-slate-500">· {row.menuName}</span>}
        <span className={`${chip} ${ASG_STATUS_STYLE[row.status]}`}>{row.statusLabel}</span>
        {row.note && <span className="w-full text-xs text-slate-500 sm:w-auto">“{row.note}”</span>}
        <span className="ml-auto flex flex-wrap gap-1.5">
          {row.canConfirm && <button type="button" className={btnGhost} disabled={busy} aria-label={`Confirm ${row.targetName}`} onClick={() => doConfirm(row)}>{busyKey === `confirm:${row.id}` ? "…" : "Confirm"}</button>}
          {/* INV-READY-02 — rendered and disabled instead of absent, so the step is visible to the
              role that has to hand it on. `aria-describedby` points at the one explanation above:
              a disabled button takes no focus, so a `title` alone would never be announced. */}
          {row.confirmGated && <button type="button" className={btnGhost} disabled aria-describedby={GATE_ID} title={SUPPLIER_CONFIRM_GATE_SHORT} aria-label={`Confirm ${row.targetName} — ${SUPPLIER_CONFIRM_GATE_SHORT}`}>Confirm</button>}
          {row.canUnconfirm && <button type="button" className={btnGhost} disabled={busy} aria-label={`Unconfirm ${row.targetName}`} onClick={() => doUnconfirm(row)}>{busyKey === `unconfirm:${row.id}` ? "…" : "Unconfirm"}</button>}
          {row.canEdit && <button type="button" className={btnGhost} disabled={busy} aria-label={`Edit ${row.targetName}`} onClick={() => startEdit(row)}>Edit</button>}
          {row.canCancel && <button type="button" className={btnGhost} disabled={busy} aria-label={`Cancel ${row.targetName}`} onClick={() => doCancel(row)}>{busyKey === `cancel:${row.id}` ? "…" : "Cancel"}</button>}
        </span>
      </li>
    );
  };

  const renderCategory = (cat: CategoryVM) => {
    const selRestaurant = addTarget[cat.category] ?? "";
    const addMenus = menusForRestaurant(cat.menuOptions, selRestaurant);
    const completeReason = cat.activeRows.length === 0 ? "Add at least one supplier first"
      : cat.activeRows.some((r) => r.status !== "confirmed") ? "Confirm every supplier first" : "";
    const naReason = cat.activeRows.length > 0 ? "Cancel the active assignments first" : "";
    return (
      <section key={cat.category} className="rounded-xl border border-slate-200 p-3" aria-labelledby={`cat-${cat.category}`}>
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <h3 id={`cat-${cat.category}`} className="text-sm font-bold text-[#1b2c46]">{cat.label}</h3>
          <span className={`${chip} ${CAT_STATUS_STYLE[cat.status]}`}>{cat.statusLabel}</span>
          <span className={`text-xs font-semibold ${cat.ready ? "text-emerald-700" : "text-slate-500"}`}>{readyText(cat.ready)}</span>
        </div>

        <div className="mb-2">
          <label className={lbl} htmlFor={`note-${cat.category}`}>Category note</label>
          <div className="mt-0.5 flex flex-wrap items-center gap-2">
            {cat.canEditNote ? (
              <>
                <input id={`note-${cat.category}`} value={noteDraft[cat.category] ?? cat.note} disabled={busy}
                  onChange={(e) => setNoteDraft((s) => ({ ...s, [cat.category]: e.target.value }))}
                  placeholder="e.g. partner asked for a sea-view block" className={`${inp} w-full sm:flex-1`} />
                <button type="button" className={btnGhost} disabled={busy || (noteDraft[cat.category] ?? cat.note) === cat.note}
                  onClick={() => saveNote(cat)}>{busyKey === `note:${cat.category}` ? "Saving…" : "Save note"}</button>
              </>
            ) : (
              <p id={`note-${cat.category}`} className="text-sm text-slate-600">{cat.note || "—"}</p>
            )}
          </div>
        </div>

        {cat.activeRows.length > 0 ? (
          <ul className="space-y-1.5">{cat.activeRows.map((row) => renderRow(cat, row))}</ul>
        ) : (
          <p className="rounded-lg border border-dashed border-slate-200 px-3 py-2 text-sm text-slate-500">
            No suppliers assigned yet{cat.status === "na" ? " · marked N/A" : ""}.
          </p>
        )}

        {cat.canAdd && (
          <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-[11px] text-slate-600">Add {cat.label.toLowerCase()}
                <select value={selRestaurant} disabled={busy} aria-label={`Add ${cat.label} option`}
                  onChange={(e) => { setAddTarget((s) => ({ ...s, [cat.category]: e.target.value })); if (cat.category === "restaurant") setAddMenu((s) => ({ ...s, [cat.category]: "" })); }}
                  className={`${inp} mt-0.5 block w-full sm:w-48`}>
                  <option value="">— select —</option>
                  {cat.options.map((o) => <option key={o.id} value={o.id}>{o.label}{o.sublabel ? ` · ${o.sublabel}` : ""}</option>)}
                </select>
              </label>
              {cat.category === "restaurant" && (
                <label className="text-[11px] text-slate-600">Menu (optional)
                  <select value={addMenu[cat.category] ?? ""} disabled={busy || !selRestaurant} aria-label="Restaurant menu"
                    onChange={(e) => setAddMenu((s) => ({ ...s, [cat.category]: e.target.value }))}
                    className={`${inp} mt-0.5 block w-full sm:w-44`}>
                    <option value="">— no menu —</option>
                    {addMenus.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
                  </select>
                </label>
              )}
              <label className="flex-1 text-[11px] text-slate-600">Note (optional)
                <input value={addNote[cat.category] ?? ""} disabled={busy} aria-label={`Note for new ${cat.label} option`}
                  onChange={(e) => setAddNote((s) => ({ ...s, [cat.category]: e.target.value }))} className={`${inp} mt-0.5 block w-full`} />
              </label>
              <button type="button" className={btnPrimary} disabled={busy || !selRestaurant}
                onClick={() => submitAdd(cat)}>{busyKey === `add:${cat.category}` ? "Adding…" : "Add supplier"}</button>
            </div>
            {cat.options.length === 0 && (
              <p className="mt-1 text-xs text-slate-500">No active {cat.label.toLowerCase()} options in the catalogue yet.</p>
            )}
          </div>
        )}

        {cat.cancelledRows.length > 0 && (
          <details className="mt-2">
            <summary className="cursor-pointer text-xs font-semibold text-slate-500">Cancelled history ({cat.cancelledRows.length})</summary>
            <ul className="mt-1 space-y-1">
              {cat.cancelledRows.map((row) => (
                <li key={row.id} className="flex flex-wrap items-center gap-2 rounded border border-slate-100 bg-white px-2 py-1 text-xs text-slate-500">
                  <span className="line-through">{row.targetName}</span>
                  {row.menuName && <span>· {row.menuName}</span>}
                  <span className={`${chip} ${ASG_STATUS_STYLE.cancelled}`}>{row.statusLabel}</span>
                </li>
              ))}
            </ul>
          </details>
        )}

        {cat.canManage && (
          <div className="mt-2 flex flex-wrap gap-2 border-t border-slate-100 pt-2">
            {cat.canReopen ? (
              <button type="button" className={btnGhost} disabled={busy} aria-label={`Reopen ${cat.label}`} onClick={() => doReopen(cat)}>
                {busyKey === `reopen:${cat.category}` ? "…" : `Reopen ${cat.label}`}
              </button>
            ) : (
              <>
                <button type="button" className={btnGhost} disabled={busy || !cat.canMarkComplete}
                  title={cat.canMarkComplete ? undefined : completeReason || undefined}
                  aria-label={`Mark ${cat.label} complete`} onClick={() => doComplete(cat)}>
                  {busyKey === `complete:${cat.category}` ? "…" : "Mark complete"}
                </button>
                <button type="button" className={btnGhost} disabled={busy || !cat.canMarkNA}
                  title={cat.canMarkNA ? undefined : naReason || undefined}
                  aria-label={`Mark ${cat.label} not applicable`} onClick={() => doNA(cat)}>
                  {busyKey === `na:${cat.category}` ? "…" : "Mark N/A"}
                </button>
              </>
            )}
          </div>
        )}

        {/* INV-READY-02 — the same footer a Master/Admin gets, disabled, so the two roles see the
            same shape of screen and a supervisor can see that the step exists and is someone
            else's. Nothing here can be pressed, and nothing here is a permission. */}
        {/* NIT-1 — the SAME branch as the manager footer above: a settled category has only
            Reopen, so a gated role is shown that and not a stale "Mark complete" on something
            already complete. Same shape of screen, minus the power. */}
        {cat.reopenGated && (
          <div className="mt-2 flex flex-wrap gap-2 border-t border-slate-100 pt-2">
            <button type="button" className={btnGhost} disabled aria-describedby={GATE_ID}
              title={SUPPLIER_REOPEN_GATE_SHORT}
              aria-label={`Reopen ${cat.label} — ${SUPPLIER_REOPEN_GATE_SHORT}`}>{`Reopen ${cat.label}`}</button>
          </div>
        )}
        {cat.manageGated && (
          <div className="mt-2 flex flex-wrap gap-2 border-t border-slate-100 pt-2">
            <button type="button" className={btnGhost} disabled aria-describedby={GATE_ID}
              title={SUPPLIER_COMPLETE_GATE_SHORT}
              aria-label={`Mark ${cat.label} complete — ${SUPPLIER_COMPLETE_GATE_SHORT}`}>Mark complete</button>
            <button type="button" className={btnGhost} disabled aria-describedby={GATE_ID}
              title={SUPPLIER_COMPLETE_GATE_SHORT}
              aria-label={`Mark ${cat.label} not applicable — ${SUPPLIER_COMPLETE_GATE_SHORT}`}>Mark N/A</button>
          </div>
        )}
      </section>
    );
  };

  const doc = model.doc;
  return (
    <section className={card} aria-labelledby="supplier-assignment-heading">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="supplier-assignment-heading" className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">
          Supplier assignment &amp; readiness
        </h2>
        <span className={`${chip} ${model.supplierReady ? ASG_STATUS_STYLE.confirmed : "border-amber-300 bg-amber-50 text-amber-800"}`}>
          {model.readyCount} of {model.totalCategories} categories ready
        </span>
      </div>

      {/* summary — supplier readiness + read-only document-readiness composition (§5) */}
      <div className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className={lbl}>Supplier readiness</div>
          <div className="mt-0.5 text-sm font-semibold text-[#1b2c46]">
            {readyText(model.supplierReady)} · {model.readyCount}/{model.totalCategories} categories
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
          <div className={lbl}>Document readiness</div>
          <ul className="mt-0.5 space-y-0.5 text-sm text-slate-700">
            <li>Suppliers ready: <span className="font-semibold">{yesNo(doc.supplierReady)}</span></li>
            <li>Rooming received: <span className="font-semibold">{yesNo(doc.roomingReceived)}</span></li>
            <li>Ready for Final Itinerary: <span className="font-semibold">{yesNo(doc.finalItineraryReady)}</span></li>
            <li>Operationally ready to invoice: <span className="font-semibold">{yesNo(doc.invoiceReady)}</span></li>
          </ul>
          {/* RP4 §4 — readiness here is OPERATIONAL completeness (suppliers confirmed + rooming), NOT a
              check that the billed figures are right; the invoice + P&L stay separate. Visible text is
              kept free of money-value words so the AQA-030/031 financial-separation sweep still passes. */}
          <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
            Operational completeness only — suppliers confirmed &amp; rooming received. It does <b>not</b> check
            the invoice figures or the reservation P&amp;L, which are managed separately.
          </p>
          {/* INV-READY-02 — the caption above says WHAT the flag measures; this says WHO moves it.
              Only for a role that cannot move it themselves: telling a Master what a Master does
              is noise, and Finance never sees a supplier control at all. */}
          {model.confirmGate && (
            <p className="mt-1.5 text-[11px] leading-snug text-slate-600">{SUPPLIER_READINESS_GATE_NOTE}</p>
          )}
        </div>
      </div>

      {/* INV-READY-02 — the one explanation, and the target of every disabled control's
          `aria-describedby`. It leads with what this operator CAN do, because they can do most of
          it, and the screen used to answer their finished work with silence. */}
      {model.confirmGate && (
        <p id={GATE_ID} className="mb-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
          {model.confirmGate}
        </p>
      )}

      {model.lockedReason && (
        <p className="mb-3 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm text-slate-600">
          {model.lockedReason} Existing assignments, history and readiness stay visible below.
        </p>
      )}
      {model.isFinance && !model.lockedReason && (
        <p className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
          Finance access is read-only — assignments are managed by the operations team.
        </p>
      )}

      {/* accessible live region for inline action feedback */}
      <div role="alert" aria-live="assertive">
        {error && <p className="mb-3 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      </div>

      <div className="space-y-4">
        {model.categories.map((cat) => renderCategory(cat))}
      </div>
    </section>
  );
}
