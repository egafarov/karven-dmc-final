"use client";

/* ── NATIVE-CATALOGUE-DIALOGS-01 — ONE DESTRUCTIVE-CONFIRM DIALOG, SHARED BY THE CATALOGUE ────
 *
 * This is NOT a new UI system. It is the dialog ReservationDetailClient already renders for
 * "Delete this cost line?", moved into one place so that four catalogue screens do not each
 * re-implement a focus trap — and, more to the point, so they do not each re-discover COST-ESC-01
 * the hard way.
 *
 * COST-ESC-01 is the reason the backdrop below carries `tabIndex={-1}` and an `onMouseDown` that
 * focuses it. Without both, clicking the dark area leaves `document.activeElement` on `<body>`,
 * one level ABOVE the keydown handler, and a keydown on `<body>` never travels down into a subtree
 * it is not inside. The result is a dialog no key can dismiss: the production smoke for #183
 * reproduced exactly that and recorded `Escape->BODY` with the dialog still open. Copying the
 * markup without copying those two attributes would have shipped the same bug four more times.
 *
 * `aria-modal` tells a screen reader the rest of the page is inert. It does NOT stop Tab, which is
 * why the trap is here: without it a keyboard operator tabs straight out of a confirmation and
 * onto the live controls behind it.
 *
 * ADDENDUM (MINOR-1) — FOCUS GOES BACK WHERE IT CAME FROM. The first version of this component
 * copied the cost sheet's markup but not its `dialogOpenerRef`, so closing any catalogue dialog
 * dropped focus to `<body>`: a keyboard operator who cancelled landed at the top of the page
 * instead of on the ✕ they had just pressed. The same idea is ported below, with the same
 * distinction the cost sheet draws between CANCELLING and CONFIRMING — see `restore`. */

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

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
  /** MINOR-1 — where focus goes when the opener will not survive the action, which is exactly what
   *  a successful delete does to the ✕ that opened the dialog. An element id, looked up at the
   *  moment focus is handed back. Optional: a screen whose row SURVIVES the action (hiding a
   *  payable supplier leaves the row on the page) needs no fallback and passes none. */
  fallbackFocusId?: string;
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
  const { id, title, question, body, confirmLabel, cancelLabel, onCancel, onConfirm, busy, fallbackFocusId } = props;

  /* MINOR-1 — THE OPENER, CAPTURED ONCE. A lazy useState initializer runs during the FIRST render,
     which is before React commits the DOM and therefore before `autoFocus` moves focus onto the
     cancel button. Capturing in an effect instead would record the cancel button as the opener and
     restore focus to a control that no longer exists. */
  const [opener] = useState<HTMLElement | null>(
    () => (typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null),
  );

  /* ONE ACTION PER OPENING. Two fast clicks on the destructive button used to be two calls to the
     server action; the dialog closing is React state and does not land before the second click.
     The latch is a ref, not state, for the same reason. */
  const fired = useRef(false);
  /** Whether this closing followed a CONFIRM. See `restore`. */
  const confirmed = useRef(false);
  const confirmOnce = () => {
    if (fired.current) return;
    fired.current = true;
    confirmed.current = true;
    onConfirm();
  };

  /* MINOR-1 — HANDING FOCUS BACK, ON UNMOUNT, WHICH IS EVERY WAY OUT: cancel, Escape, backdrop and
     confirm all close by clearing the caller's state, so the cleanup below is the one place that
     sees all four.
     After a CONFIRMED delete focus deliberately SKIPS the opener and takes the fallback. The cost
     sheet learned this: the ✕ still exists at unmount and vanishes a frame later when the row goes,
     so focusing it drops the operator on `body` — the exact place this fix exists to avoid. */
  useEffect(() => () => {
    if (typeof document === "undefined") return;
    if (!confirmed.current && opener && typeof opener.focus === "function" && document.contains(opener)) {
      opener.focus();
      return;
    }
    if (fallbackFocusId) document.getElementById(fallbackFocusId)?.focus();
  }, [opener, fallbackFocusId]);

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
