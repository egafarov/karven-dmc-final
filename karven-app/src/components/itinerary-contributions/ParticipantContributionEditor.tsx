"use client";

/**
 * F5.3 — PARTICIPANT editor: edit own draft, Save draft, Mark my part as ready.
 * Actions arrive via the `actions` PROP (bound in the connected wrapper; mocked
 * in tests). This file imports NO server actions, NO Supabase, NO env.
 * No approve/owner controls; the whole-itinerary read-view panel arrives in F5.4.
 * NOT wired into any page/route/navigation (deployment guard F4.0 §10 active).
 */
import { useState } from "react";
import type { ContributionStage, ContributionStatus } from "../../lib/itinerary/contributionTypes";
import { ContributionStatusChip } from "./ContributionStatusChip";
import {
  type ParticipantEditorActions, type DayDraft, type SalesDayDraft, type FinalDayDraft,
  daysToDrafts, emptySalesDay, emptyFinalDay, submitSaveDraft, submitMarkReady,
  isEditorActive, isConflictError, CONFLICT_UI_MSG, READY_LOCK_MSG, APPROVED_LOCK_MSG,
} from "./participantEditorLogic";

export interface ParticipantContributionEditorProps {
  contributionId: string;
  objectLabel: string;
  stage: ContributionStage;
  status: ContributionStatus;
  returnedReason?: string | null;
  note?: string | null;
  /** Stored contribution days (unknown — parsed through the safe whitelist). */
  days?: unknown;
  /** Optimistic-lock token echoed to save/ready actions. */
  updatedAt: string;
  actions: ParticipantEditorActions;
  onChanged?: () => void;
}

const STAGE_LABELS: Record<ContributionStage, string> = { sales: "Sales", final: "Final" };
const FINAL_FIELDS: ReadonlyArray<readonly [key: keyof FinalDayDraft, label: string, width: string]> = [
  ["dayDate", "Date", "w-28"], ["title", "Title", "w-40"], ["summary", "Summary", "w-48"],
  ["hotel", "Hotel", "w-32"], ["guide", "Guide", "w-28"], ["transport", "Transport", "w-28"],
  ["meals", "Meals", "w-20"], ["notes", "Notes", "w-48"],
];

export function ParticipantContributionEditor({
  contributionId, objectLabel, stage, status, returnedReason, note, days, updatedAt, actions, onChanged,
}: ParticipantContributionEditorProps) {
  const [drafts, setDrafts] = useState<DayDraft[]>(() => daysToDrafts(stage, days));
  const [noteText, setNoteText] = useState(note ?? "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const active = isEditorActive(status);

  const patch = (idx: number, key: string, value: string) =>
    setDrafts((ds) => ds.map((d, i) => (i === idx ? { ...d, [key]: value } : d)));

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); onChanged?.(); }
    catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(isConflictError(msg) ? CONFLICT_UI_MSG : msg); // form state is kept — nothing clears
    }
    finally { setBusy(false); }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-slate-800">{objectLabel}</h3>
        <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-500">
          {STAGE_LABELS[stage]}
        </span>
        <ContributionStatusChip status={status} />
      </div>

      {returnedReason ? (
        <p className="mb-2 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
          Returned by the owner: {returnedReason}
        </p>
      ) : null}

      {!active ? (
        <p className="mb-2 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-500">
          {status === "ready" ? READY_LOCK_MSG : status === "approved" ? APPROVED_LOCK_MSG : ""}
        </p>
      ) : null}

      {/* ── day rows (safe operational fields only) ── */}
      <div className="space-y-2">
        {drafts.map((d, idx) => (
          <div key={idx} className="flex flex-wrap items-end gap-2 rounded border border-slate-100 bg-slate-50 p-2">
            <label className="text-[11px] text-slate-600">
              Day #
              <input value={d.dayNo} disabled={!active} onChange={(e) => patch(idx, "dayNo", e.target.value)}
                className="mt-0.5 block w-14 rounded border border-slate-300 px-2 py-1 text-xs disabled:bg-slate-100 disabled:text-slate-400" />
            </label>
            {stage === "sales" ? (
              <>
                <label className="text-[11px] text-slate-600">
                  Title
                  <input value={(d as SalesDayDraft).title} disabled={!active} onChange={(e) => patch(idx, "title", e.target.value)}
                    className="mt-0.5 block w-48 rounded border border-slate-300 px-2 py-1 text-xs disabled:bg-slate-100 disabled:text-slate-400" />
                </label>
                <label className="flex-1 text-[11px] text-slate-600">
                  Items (comma-separated)
                  <input value={(d as SalesDayDraft).itemsText} disabled={!active} placeholder="Old town walk, Museum visit"
                    onChange={(e) => patch(idx, "itemsText", e.target.value)}
                    className="mt-0.5 block w-full rounded border border-slate-300 px-2 py-1 text-xs disabled:bg-slate-100 disabled:text-slate-400" />
                </label>
              </>
            ) : (
              FINAL_FIELDS.map(([key, label, width]) => (
                <label key={key} className="text-[11px] text-slate-600">
                  {label}
                  <input value={(d as FinalDayDraft)[key]} disabled={!active} onChange={(e) => patch(idx, key, e.target.value)}
                    className={`mt-0.5 block ${width} rounded border border-slate-300 px-2 py-1 text-xs disabled:bg-slate-100 disabled:text-slate-400`} />
                </label>
              ))
            )}
            {active ? (
              <button type="button" disabled={busy || drafts.length <= 1}
                onClick={() => setDrafts((ds) => ds.filter((_, i) => i !== idx))}
                className="rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-400 disabled:text-slate-200">
                Remove
              </button>
            ) : null}
          </div>
        ))}
      </div>

      {active ? (
        <button type="button" disabled={busy}
          onClick={() => setDrafts((ds) => [...ds, stage === "sales" ? emptySalesDay(ds.length + 1) : emptyFinalDay(ds.length + 1)])}
          className="mt-2 rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-600">
          + Add day
        </button>
      ) : null}

      <label className="mt-2 block text-[11px] text-slate-600">
        Note to the owner
        <input value={noteText} disabled={!active} onChange={(e) => setNoteText(e.target.value)}
          className="mt-0.5 block w-full rounded border border-slate-300 px-2 py-1 text-xs disabled:bg-slate-100 disabled:text-slate-400" />
      </label>

      {/* ── actions ── */}
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={!active || busy}
          onClick={() => void run(() => submitSaveDraft(actions, contributionId, stage, drafts, noteText, updatedAt))}
          className="rounded bg-slate-800 px-3 py-1.5 text-xs font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-300">
          Save draft
        </button>
        <button type="button" disabled={!active || busy}
          onClick={() => void run(() => submitMarkReady(actions, contributionId, updatedAt))}
          className="rounded border border-emerald-400 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-white disabled:text-slate-300">
          Mark my part as ready
        </button>
      </div>

      {error ? (
        <p className="mt-2 rounded border border-red-300 bg-red-50 px-2 py-1 text-[11px] text-red-800">
          {error}{error === CONFLICT_UI_MSG ? " Your entries are kept — reload the page to see the latest version." : ""}
        </p>
      ) : null}
    </section>
  );
}
