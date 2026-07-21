"use client";

// S4b / LEG-011 — Constructor Auto-Notes confirmation surface. Inline, NON-blocking banner + expandable
// review panel. No silent auto-apply: the operator clicks "Apply" for the safe buckets, and resolves
// each conflict explicitly (Keep mine / Use auto / Dismiss). Human-edited auto notes are surfaced as
// conflicts and NEVER included in the bulk safe apply. All logic lives in the pure lib/constructor
// helpers (tested); this component only renders + wires the operator actions.

import { useMemo, useState } from "react";
import {
  computeUiAutoNotePlan, applySafeAutoNotes, keepMineAutoNote, adoptAutoNote, type UiAutoNoteItem,
} from "@/lib/constructor/autoNotesUi";
import type { AutoNotePlanItemInput, DerivedAutoNote } from "@/lib/constructor/itineraryAutoNotes";

export default function AutoNotesPanel({ list, onList, makeInserted }: {
  list: UiAutoNoteItem[];
  onList: (next: UiAutoNoteItem[]) => void;
  makeInserted: (pi: AutoNotePlanItemInput) => UiAutoNoteItem;
}) {
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  // Recomputed whenever the plan list changes — the panel is always a view of the CURRENT list.
  const { plan, summary, returnHint } = useMemo(() => computeUiAutoNotePlan(list), [list]);
  const conflicts = plan.conflicts.filter((c) => !dismissed.has((c.item as UiAutoNoteItem).lid));

  // Nothing to surface → render nothing (the banner is non-blocking and only appears when useful).
  if (!summary.hasChanges && conflicts.length === 0 && !returnHint) return null;

  // "Apply" recomputes the plan from the current list inside applySafeAutoNotes, and applies ONLY the
  // safe buckets (insert/refresh/remove) — conflicts are never included.
  const applySafe = () => onList(applySafeAutoNotes(list, makeInserted));
  const keepMine = (lid: string) => onList(keepMineAutoNote(list, lid));
  const adopt = (lid: string, desired: DerivedAutoNote) => onList(adoptAutoNote(list, lid, desired));
  const dismiss = (lid: string) => setDismissed((s) => new Set(s).add(lid));

  const safeCount = summary.insert + summary.refresh + summary.remove;
  const parts: string[] = [];
  if (summary.insert) parts.push(`${summary.insert} to add`);
  if (summary.refresh) parts.push(`${summary.refresh} to update`);
  if (summary.remove) parts.push(`${summary.remove} to remove`);
  if (conflicts.length) parts.push(`${conflicts.length} need your decision`);

  return (
    <div className="rounded-2xl border border-teal-300 bg-teal-50/60 shadow-sm">
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5">
        <span className="rounded bg-teal-600 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">auto</span>
        <span className="text-sm font-semibold text-[#1b2c46]">Auto itinerary notes</span>
        <span className="text-xs text-slate-600">{parts.length ? parts.join(" · ") : "up to date"}</span>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          className="ml-auto rounded-lg border border-teal-400 bg-white px-3 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100">
          {open ? "Hide" : "Review"}
        </button>
      </div>

      {open && (
        <div className="space-y-3 border-t border-teal-200 px-4 py-3">
          {summary.hasChanges && (
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Safe changes</div>
              <ul className="space-y-0.5 text-xs">
                {plan.toInsert.map((n, i) => (
                  <li key={`i${i}`} className="text-emerald-700">+ Add · Day {n.dayNo}: <b>{n.title}</b></li>
                ))}
                {plan.toRefresh.map((r, i) => (
                  <li key={`r${i}`} className="text-sky-700">↻ Update · Day {r.to.dayNo}: <span className="text-slate-500 line-through">{r.from.title}</span> → <b>{r.to.title}</b></li>
                ))}
                {plan.toRemove.map((x, i) => (
                  <li key={`x${i}`} className="text-slate-500">− Remove · Day {x.dayNo}: {x.title}</li>
                ))}
              </ul>
              <button type="button" onClick={applySafe} disabled={safeCount === 0}
                className="mt-2 rounded-lg bg-[#16a9c7] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">
                Apply {safeCount} safe change{safeCount === 1 ? "" : "s"}
              </button>
            </div>
          )}

          {conflicts.length > 0 && (
            <div>
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-amber-700">Your edits — decide per note</div>
              <ul className="space-y-1.5">
                {conflicts.map((c) => {
                  const item = c.item as UiAutoNoteItem;
                  return (
                    <li key={item.lid} className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs">
                      <div className="text-slate-700">⚠ Day {item.dayNo} · your version: <b>{item.title}</b></div>
                      {c.desired && <div className="text-slate-500">auto suggests: {c.desired.title}</div>}
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <button type="button" onClick={() => keepMine(item.lid)} className="rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-700 hover:border-[#16a9c7]">Keep mine</button>
                        {c.desired && <button type="button" onClick={() => adopt(item.lid, c.desired!)} className="rounded border border-teal-400 bg-white px-2 py-0.5 font-semibold text-teal-800 hover:bg-teal-100">Use auto</button>}
                        <button type="button" onClick={() => dismiss(item.lid)} className="rounded px-2 py-0.5 font-semibold text-slate-500 hover:text-slate-700">Dismiss</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {returnHint && (
            <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] text-slate-600" role="note">
              The last day has no city, so no <b>&quot;Return to …&quot;</b> note was derived — the engine never invents a place. Add a city on the final day to generate one.
            </div>
          )}

          <p className="text-[11px] text-slate-400">Applying updates the plan in place — click <b>Save draft</b> to persist. Your manual edits are never overwritten.</p>
        </div>
      )}
    </div>
  );
}
