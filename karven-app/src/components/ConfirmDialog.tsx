"use client";

/* ── NATIVE-CATALOGUE-DIALOGS-01 — ONE DESTRUCTIVE-CONFIRM DIALOG, SHARED BY THE CATALOGUE ────
 *
 * This is NOT a new UI system. It is the dialog ReservationDetailClient already renders for
 * "Delete this cost line?", moved into one place so that three catalogue screens do not each
 * re-implement a focus trap — and, more to the point, so they do not each re-discover COST-ESC-01
 * the hard way.
 *
 * COST-ESC-01 is the reason the backdrop below carries `tabIndex={-1}` and an `onMouseDown` that
 * focuses it. Without both, clicking the dark area leaves `document.activeElement` on `<body>`,
 * one level ABOVE the keydown handler, and a keydown on `<body>` never travels down into a subtree
 * it is not inside. The result is a dialog no key can dismiss: the production smoke for #183
 * reproduced exactly that and recorded `Escape->BODY` with the dialog still open. Copying the
 * markup without copying those two attributes would have shipped the same bug three more times.
 *
 * `aria-modal` tells a screen reader the rest of the page is inert. It does NOT stop Tab, which is
 * why the trap is here: without it a keyboard operator tabs straight out of a confirmation and
 * onto the live controls behind it. */

import { useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";

export interface ConfirmDialogProps {
  /** Stable id root, so two dialogs on one screen never share an aria target. */
  id: string;
  title: string;
  /** Names the specific row. Dense tables of near-identical rows make this load-bearing. */
  question: string;
  /** What actually happens, in the operator's terms. */
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Closes without writing. Must be safe to call more than once. */
  onCancel: () => void;
  /** Performs the destructive action. The dialog calls this AT MOST ONCE per opening. */
  onConfirm: () => void;
  busy?: boolean;
}

/** A minimal, local focus trap — the same one the cost sheet uses. */
function trapDialogTab(e: ReactKeyboardEvent<HTMLDivElement>) {
  if (e.key !== "Tab") return;
  const root = e.currentTarget;
  const items = Array.from(root.querySelectorAll<HTMLElement>(
    'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
  ));
  if (items.length === 0) { e.preventDefault(); return; }
  const first = items[0];
  const last = items[items.length - 1];
  const active = typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
  // THE ROOT ITSELF COUNTS AS OUTSIDE: a backdrop click parks focus on the backdrop, and a Tab
  // from there is one Shift+Tab away from the live controls behind the dialog.
  const inside = active !== null && active !== root && root.contains(active);
  if (e.shiftKey) {
    if (!inside || active === first) { e.preventDefault(); last.focus(); }
  } else if (!inside || active === last) {
    e.preventDefault(); first.focus();
  }
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  const { id, title, question, body, confirmLabel, cancelLabel, onCancel, onConfirm, busy } = props;
  /* ONE ACTION PER OPENING. Two fast clicks on the destructive button used to be two calls to the
     server action; the dialog closing is React state and does not land before the second click.
     The latch is a ref, not state, for the same reason. */
  const fired = useRef(false);
  const confirmOnce = () => {
    if (fired.current) return;
    fired.current = true;
    onConfirm();
  };

  return (
    <div
      role="presentation"
      tabIndex={-1}
      onMouseDown={(e) => { if (e.target === e.currentTarget) e.currentTarget.focus(); }}
      onKeyDown={(e) => { if (e.key === "Escape") onCancel(); else if (e.target === e.currentTarget) trapDialogTab(e); }}
      onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 outline-none"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
        onKeyDown={trapDialogTab}
        className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
      >
        <h2 id={`${id}-title`} className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{title}</h2>
        <p className="mt-2 text-sm text-slate-800">{question}</p>
        <p id={`${id}-body`} className="mt-1 text-xs text-slate-600">{body}</p>
        <div className="mt-4 flex justify-end gap-2">
          {/* The SAFE action holds the focus. Enter therefore keeps the row; destroying it takes a
              deliberate Tab or a deliberate click, which is the point of asking at all. */}
          <button type="button" autoFocus onClick={onCancel} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-slate-400">{cancelLabel}</button>
          <button type="button" onClick={confirmOnce} disabled={busy} className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
