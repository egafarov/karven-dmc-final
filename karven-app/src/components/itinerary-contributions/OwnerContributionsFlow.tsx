"use client";

/**
 * F5.2 — OWNER/ADMIN interactive flow: request / review / return / delete.
 * Receives the F4.2 server actions via the `actions` PROP (bound in
 * OwnerContributionsFlow.connected.tsx; mocked in tests). This file itself
 * imports NO server actions, NO Supabase, NO env.
 *
 * F5.5: Approve is LIVE for ready rows (owner/admin surface only — the
 * participant editor has no approve control). Materialization conflicts and
 * stuck-approved compensation failures surface as clear per-row errors.
 * NOT wired into any page/route/navigation (F4.0 §10 deployment guard active).
 */
import { useState } from "react";
import type { ContributionObjectType, ContributionStage } from "../../lib/itinerary/contributionTypes";
import { ContributionStatusChip } from "./ContributionStatusChip";
import type { OwnerContributionItem } from "./OfficeContributionsPanel";
import {
  type OwnerFlowActions, submitRequest, submitReturn, submitDelete, submitApprove,
  canDeleteRow, returnReasonValid, toReviewDays, classifyApproveError, STUCK_APPROVED_HINT,
} from "./ownerFlowLogic";

export interface OwnerFlowItem extends OwnerContributionItem {
  /** Raw contribution days for the read-only review (whitelisted at render). */
  days?: unknown;
  /** Optimistic-lock token — echoed to return/save actions. */
  updatedAt: string;
}

export interface OwnerContributionsFlowProps {
  objectType: ContributionObjectType;
  objectId: string;
  /** Offices the owner may request from (own office excluded by the caller). */
  offices: Array<{ id: string; label: string }>;
  /** Quotations only support the sales stage (final = reservations). */
  allowedStages: ContributionStage[];
  contributions: OwnerFlowItem[];
  actions: OwnerFlowActions;
  /** Called after a successful mutation so the caller can refresh data. */
  onChanged?: () => void;
}

const STAGE_LABELS: Record<ContributionStage, string> = { sales: "Sales", final: "Final" };

export function OwnerContributionsFlow({
  objectType, objectId, offices, allowedStages, contributions, actions, onChanged,
}: OwnerContributionsFlowProps) {
  const [officeId, setOfficeId] = useState("");
  const [stage, setStage] = useState<ContributionStage>(allowedStages[0] ?? "sales");
  const [dayHint, setDayHint] = useState("");
  const [note, setNote] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [returnReason, setReturnReason] = useState<Record<string, string>>({});

  const run = async (rowId: string | null, fn: () => Promise<void>) => {
    setBusy(true);
    if (rowId) setRowError((e) => ({ ...e, [rowId]: "" }));
    else setFormError(null);
    try {
      await fn();
      onChanged?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (rowId) setRowError((e) => ({ ...e, [rowId]: msg }));
      else setFormError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="mb-2 text-sm font-semibold text-slate-800">Office contributions</h3>

      {/* ── request form (safe fields ONLY: office / stage / day hint / note) ── */}
      <form
        className="mb-3 flex flex-wrap items-end gap-2 rounded-lg border border-slate-100 bg-slate-50 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run(null, () => submitRequest(actions, { objectType, objectId, stage, officeId, dayHint, note }));
        }}
      >
        <label className="text-[11px] text-slate-600">
          Office
          <select value={officeId} onChange={(e) => setOfficeId(e.target.value)}
            className="mt-0.5 block rounded border border-slate-300 px-2 py-1 text-xs">
            <option value="">Choose office…</option>
            {offices.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        <label className="text-[11px] text-slate-600">
          Stage
          <select value={stage} onChange={(e) => setStage(e.target.value as ContributionStage)}
            className="mt-0.5 block rounded border border-slate-300 px-2 py-1 text-xs">
            {allowedStages.map((s) => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
          </select>
        </label>
        <label className="text-[11px] text-slate-600">
          Days (hint)
          <input value={dayHint} onChange={(e) => setDayHint(e.target.value)} placeholder="e.g. 3-5"
            className="mt-0.5 block w-24 rounded border border-slate-300 px-2 py-1 text-xs" />
        </label>
        <label className="flex-1 text-[11px] text-slate-600">
          Note
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What do you need from this office?"
            className="mt-0.5 block w-full rounded border border-slate-300 px-2 py-1 text-xs" />
        </label>
        <button type="submit" disabled={busy || !officeId}
          className="rounded bg-slate-800 px-3 py-1.5 text-xs font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-300">
          Request part
        </button>
        {formError ? (
          <p className="w-full rounded border border-red-300 bg-red-50 px-2 py-1 text-[11px] text-red-800">{formError}</p>
        ) : null}
      </form>

      {/* ── contribution rows: review / return / delete ── */}
      {contributions.length === 0 ? (
        <p className="px-1 py-2 text-xs text-slate-400">No contributions yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {contributions.map((c) => (
            <li key={c.id} className="py-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-800">{c.officeLabel}</span>
                <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-500">
                  {STAGE_LABELS[c.stage]}
                </span>
                <ContributionStatusChip status={c.status} />
                {c.note ? <span className="text-[11px] text-slate-500">{c.note}</span> : null}
                <span className="ml-auto flex gap-1">
                  {canDeleteRow(c.status) ? (
                    <button type="button" disabled={busy}
                      onClick={() => void run(c.id, () => submitDelete(actions, c.id))}
                      title="Deletes the untouched request"
                      className="rounded border border-red-200 px-2 py-0.5 text-[11px] text-red-700 disabled:text-red-300">
                      Delete request
                    </button>
                  ) : null}
                  {c.status === "ready" ? (
                    <button type="button" disabled={busy}
                      onClick={() => void run(c.id, () => submitApprove(actions, c.id, c.updatedAt))}
                      title="Approves the part and merges its days into the itinerary"
                      className="rounded border border-emerald-400 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-white disabled:text-slate-300">
                      Approve
                    </button>
                  ) : null}
                </span>
              </div>

              {c.returnedReason ? (
                <p className="mt-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                  Returned: {c.returnedReason}
                </p>
              ) : null}

              {/* review (read-only, whitelisted day fields only) */}
              <details className="mt-1">
                <summary className="cursor-pointer text-[11px] text-slate-500">Review contribution</summary>
                <div className="mt-1 rounded border border-slate-100 bg-slate-50 p-2">
                  {toReviewDays(c.days).length === 0 ? (
                    <p className="text-[11px] text-slate-400">No days in this part yet.</p>
                  ) : (
                    toReviewDays(c.days).map((d, i) => (
                      <div key={i} className="mb-1 text-[11px] text-slate-700">
                        <span className="font-medium">Day {d.dayNo ?? "?"}{d.title ? ` — ${d.title}` : ""}</span>
                        {d.items.length > 0 ? <span className="text-slate-500"> · {d.items.join(", ")}</span> : null}
                        {d.fields.map(([label, v]) => (
                          <span key={label} className="text-slate-500"> · {label}: {v}</span>
                        ))}
                      </div>
                    ))
                  )}
                  <p className="text-[11px] text-slate-400">
                    requested {c.requestedAt ?? "—"}{c.readyAt ? ` · ready ${c.readyAt}` : ""}{c.approvedAt ? ` · approved ${c.approvedAt}` : ""}
                  </p>
                </div>
              </details>

              {/* return with reason (ready/approved only) */}
              {c.status === "ready" || c.status === "approved" ? (
                <form
                  className="mt-1 flex items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(c.id, () => submitReturn(actions, c.id, returnReason[c.id] ?? "", c.updatedAt));
                  }}
                >
                  <label className="flex-1 text-[11px] text-slate-600">
                    Return with reason
                    <textarea value={returnReason[c.id] ?? ""} rows={1} placeholder="Why is this part being returned?"
                      onChange={(e) => setReturnReason((r) => ({ ...r, [c.id]: e.target.value }))}
                      className="mt-0.5 block w-full rounded border border-slate-300 px-2 py-1 text-xs" />
                  </label>
                  <button type="submit" disabled={busy || !returnReasonValid(returnReason[c.id] ?? "")}
                    className="rounded border border-amber-400 bg-amber-50 px-2 py-1 text-[11px] text-amber-900 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-white disabled:text-slate-300">
                    Return
                  </button>
                </form>
              ) : null}

              {rowError[c.id] ? (
                <p className="mt-1 rounded border border-red-300 bg-red-50 px-2 py-1 text-[11px] text-red-800">
                  {rowError[c.id]}
                  {classifyApproveError(rowError[c.id]) === "stuck" ? ` ${STUCK_APPROVED_HINT}` : ""}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
