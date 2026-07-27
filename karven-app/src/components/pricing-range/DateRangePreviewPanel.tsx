"use client";

// S3b/S3c-1 — Sales-itinerary DATE-RANGE panel (derive -> simplify -> approve).
// PRESENTATIONAL + LOCAL STATE ONLY. It persists NOTHING itself: it never imports a save action, a
// database client, or the snapshot module. On APPROVE it lifts the operator-approved commercial
// ranges to the parent via `onApprovedChange`; the PARENT (quote builder) freezes the per-range
// prices and stores them with the quotation (S3c-1). The validity window is CONTROLLED by the parent.
// The date interval is PRIMARY; the system never imposes High/Low; blackout is shown but never
// splits ranges (F5); a missing hotel rate HARD-BLOCKS the partner price (F4); the booking's OWNER
// OFFICE (Admin/Master) approves the final commercial split (F6).

import { useMemo, useState } from "react";
import { deriveHotelDateRanges, type ItineraryHotelRates } from "@/lib/pricing-range/deriveHotelDateRanges";
import { type DateRange, inclusiveDays } from "@/lib/pricing-range/dateRange";
import {
  mergeAdjacentSpan, labelRange, toCommercialRanges, type CommercialRange, MergeError,
} from "@/lib/pricing-range/mergeAdjacent";
import { blackoutsForRange, blackoutPlace, type Blackout } from "@/lib/blackout";

export interface RangeCost { hotelDblPpUSD: number; deltaVsFirstUSD: number; missing: string[]; }

export interface DateRangePreviewPanelProps {
  hotels: ItineraryHotelRates[];
  /** CONTROLLED validity window (the parent owns it, seeded from the offer validity). */
  validityWindow: DateRange | null;
  onWindowChange?: (w: DateRange) => void;
  /** OPTIONAL: per-range hotel-cost basis, computed by the caller from EXISTING engine outputs. */
  costFor?: (ranges: DateRange[]) => RangeCost[];
  blackouts?: Blackout[];
  /** Owner-office (Admin/Master) privilege — else the approval control is read-only (F6). */
  canApprove?: boolean;
  /** S3c-1: lift the operator-APPROVED commercial ranges to the parent for persistence (null = cleared). */
  onApprovedChange?: (ranges: CommercialRange[] | null) => void;
  /** S3c-1: CONTROLLED approval state — the parent owns it (approvedRanges != null) and clears it on
   *  any change that would move the frozen per-range prices, so the banner never outlives the figures. */
  approved?: boolean;
  /** S3c-1: seed the panel's merged ranges from a loaded quote's saved saleRanges. */
  initialCommercial?: CommercialRange[];
}

const usd = (x: number) => x.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const signed = (x: number) => (x > 0 ? `+${usd(x)}` : x < 0 ? usd(x) : "same");

/** S3c-3 — the blackout echo is an AVAILABILITY note: cap the inline list so a busy window
 *  (or a long validity window) cannot flood the panel and bury the pricing table. */
const BLACKOUT_DISPLAY_CAP = 5;

export default function DateRangePreviewPanel({
  hotels, validityWindow, onWindowChange, costFor, blackouts = [], canApprove = false,
  onApprovedChange, approved = false, initialCommercial,
}: DateRangePreviewPanelProps) {
  const win = validityWindow;

  // pure + cheap → compute each render (no memo, no hook-dependency subtleties over the derived `win`)
  const derived = win ? deriveHotelDateRanges(hotels, win) : null;

  const techKey = derived ? derived.ranges.map((r) => `${r.start}/${r.end}`).join("|") : "";
  const [seedKey, setSeedKey] = useState(techKey);
  const [commercial, setCommercial] = useState<CommercialRange[]>(() => initialCommercial ?? (derived ? toCommercialRanges(derived.ranges) : []));
  const [sel, setSel] = useState<{ from: number | null; to: number | null }>({ from: null, to: null });
  const [err, setErr] = useState("");
  // S3c-3 — pure DISPLAY state for the capped availability list. It is deliberately NOT reset by the
  // derivation-change block below: it carries no commercial meaning and never reaches `commercial`.
  const [showAllBlackouts, setShowAllBlackouts] = useState(false);

  // Reset the preview when the DERIVED split changes — adjust-state-on-input-change DURING RENDER
  // (React-endorsed, not an effect). Any structural change voids a prior approval; the PARENT clears
  // its stored approval independently via its own input-change effect, so the two stay consistent.
  if (techKey !== seedKey) {
    setSeedKey(techKey);
    setCommercial(derived ? toCommercialRanges(derived.ranges) : []);
    setSel({ from: null, to: null });
    setErr("");
    // `approved` is parent-controlled; the parent clears it via its own price/derivation stamp.
  }

  const costs = useMemo(() => (costFor ? costFor(commercial) : null), [costFor, commercial]);
  // S3c-3 — availability echo only. Gated on a VALID window (`derived.ok`) so the amber note can never
  // render next to the rose "Invalid window" message. It never feeds `commercial`, `costs` or approval.
  const windowBlackouts = win && derived?.ok ? blackoutsForRange(blackouts, win.start, win.end) : [];
  const cappedBlackouts = windowBlackouts.slice(0, BLACKOUT_DISPLAY_CAP);
  const shownBlackouts = showAllBlackouts ? windowBlackouts : cappedBlackouts;
  const moreBlackouts = windowBlackouts.length - cappedBlackouts.length;
  const blocked = !!derived && !derived.fullyCovered;

  // Any structural edit of the ranges voids the current approval → the operator must re-approve.
  const clearApproval = () => { onApprovedChange?.(null); };
  const doMerge = () => {
    if (sel.from == null || sel.to == null) return;
    const a = Math.min(sel.from, sel.to), b = Math.max(sel.from, sel.to);
    try { setCommercial(mergeAdjacentSpan(commercial, a, b)); setSel({ from: null, to: null }); setErr(""); clearApproval(); }
    catch (e) { setErr(e instanceof MergeError ? e.message : "merge failed"); }
  };
  const resetRanges = () => {
    setCommercial(derived ? toCommercialRanges(derived.ranges) : []);
    setSel({ from: null, to: null }); setErr(""); clearApproval();
  };
  const setLabel = (i: number, v: string) => { setCommercial((c) => labelRange(c, i, v)); clearApproval(); };
  const toggleApprove = () => {
    if (approved) onApprovedChange?.(null);
    else onApprovedChange?.(commercial);
  };

  return (
    <section className="rounded-2xl border border-[#16a9c7]/40 bg-white p-5 shadow-sm">
      <div className="mb-3">
        <h2 className="text-sm font-bold uppercase tracking-wide text-[#0c6f84]">Date ranges</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Commercial date ranges derived from HOTEL rate breaks over the offer&apos;s validity window. Merge adjacent
          ranges and add an optional label if you like — the system never labels a range High/Low. Approving (owner
          office) freezes the per-range prices and stores them with the quotation when you save.
        </p>
      </div>

      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold text-slate-600">Validity window
          <div className="mt-1 flex items-center gap-2">
            <input type="date" value={win?.start ?? ""} onChange={(e) => onWindowChange?.({ start: e.target.value, end: win?.end ?? "" })}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800" />
            <span className="text-slate-400">→</span>
            <input type="date" value={win?.end ?? ""} onChange={(e) => onWindowChange?.({ start: win?.start ?? "", end: e.target.value })}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800" />
          </div>
        </label>
      </div>

      {!win && <p className="text-sm text-slate-500">Set a validity window to preview date ranges.</p>}
      {win && derived && !derived.ok && (
        <p className="text-sm text-rose-600">Invalid window — the start must be on or before the end.</p>
      )}

      {blocked && (
        <div className="mb-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          <strong>Partner price blocked.</strong> Missing hotel rates for part of the window
          {derived!.missingRateHotels.length ? <> — {derived!.missingRateHotels.join(", ")}</> : null}. Add the missing
          rate(s) so every itinerary date is covered before quoting.
        </div>
      )}

      {windowBlackouts.length > 0 && (
        <div role="status" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <p className="font-semibold">
            Availability note —{" "}
            {windowBlackouts.length === 1 ? "1 blackout overlaps" : `${windowBlackouts.length} blackouts overlap`}{" "}
            this validity window
          </p>
          <p className="mt-0.5 text-amber-700">
            A blackout never splits the date ranges below and never changes a price. Blackouts that overlap the tour
            dates are also shown to the partner in the offer and the final itinerary.
          </p>
          <ul role="list" className="mt-1.5 space-y-0.5">
            {shownBlackouts.map((b, i) => (
              <li key={`${b.from_date}-${b.name}-${i}`} className="flex flex-wrap items-center gap-x-1.5">
                <span className="font-medium">{b.name}</span>
                <span className="text-amber-700">{blackoutPlace(b)}</span>
                <span className="tabular-nums text-amber-700">{b.from_date} → {b.to_date}</span>
                {b.kind === "hard" && (
                  <span title="Hard blackout — rooms are normally closed or heavily restricted on these dates."
                    className="rounded bg-rose-200 px-1 py-px text-[11px] font-bold uppercase tracking-wide text-rose-900">hard</span>
                )}
              </li>
            ))}
          </ul>
          {moreBlackouts > 0 && (
            <button type="button" onClick={() => setShowAllBlackouts((v) => !v)}
              className="mt-1 font-semibold underline underline-offset-2 hover:text-amber-900">
              {showAllBlackouts ? "Show fewer" : `+ ${moreBlackouts} more in this window`}
            </button>
          )}
        </div>
      )}

      {win && derived?.ok && commercial.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] uppercase tracking-wide text-slate-500">
                <th className="py-1.5 pr-2">Merge</th>
                <th className="py-1.5 pr-2">Date range</th>
                <th className="py-1.5 pr-2">Nights</th>
                <th className="py-1.5 pr-2">Hotel cost / pp</th>
                <th className="py-1.5 pr-2">vs 1st</th>
                <th className="py-1.5 pr-2">Optional label</th>
                <th className="py-1.5">Coverage</th>
              </tr>
            </thead>
            <tbody>
              {commercial.map((r, i) => {
                const c = costs?.[i];
                const rangeMissing = c?.missing ?? [];
                const inSel = sel.from != null && sel.to != null && i >= Math.min(sel.from, sel.to) && i <= Math.max(sel.from, sel.to);
                return (
                  <tr key={`${r.start}-${i}`} className="border-b border-slate-100">
                    <td className="py-1.5 pr-2">
                      <input type="checkbox" checked={inSel}
                        onChange={() => setSel((s) => (s.from == null ? { from: i, to: i } : { from: s.from, to: i }))} />
                    </td>
                    <td className="py-1.5 pr-2 font-medium text-[#1b2c46]">{r.start} → {r.end}</td>
                    <td className="py-1.5 pr-2 tabular-nums text-slate-600">{inclusiveDays(r) ?? "—"}</td>
                    <td className="py-1.5 pr-2 tabular-nums text-slate-700">{c ? usd(c.hotelDblPpUSD) : "—"}</td>
                    <td className={`py-1.5 pr-2 tabular-nums ${c && c.deltaVsFirstUSD > 0 ? "text-rose-600" : c && c.deltaVsFirstUSD < 0 ? "text-emerald-600" : "text-slate-400"}`}>
                      {c ? signed(c.deltaVsFirstUSD) : "—"}
                    </td>
                    <td className="py-1.5 pr-2">
                      <input value={r.label ?? ""} onChange={(e) => setLabel(i, e.target.value)} placeholder="e.g. shoulder"
                        className="w-28 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700" />
                    </td>
                    <td className="py-1.5">
                      {rangeMissing.length
                        ? <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">missing: {rangeMissing.join(", ")}</span>
                        : <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">covered</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button onClick={doMerge} disabled={sel.from == null || sel.to == null || sel.from === sel.to}
              className="rounded border border-[#16a9c7] bg-[#16a9c7]/10 px-3 py-1 text-xs font-semibold text-[#0c6f84] disabled:opacity-40">
              Merge selected adjacent ranges
            </button>
            <button onClick={resetRanges} className="rounded border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-600">
              Reset to derived
            </button>
            {err && <span className="text-xs text-rose-600">{err}</span>}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            {canApprove ? (
              <button onClick={toggleApprove} disabled={blocked}
                className={`rounded px-3 py-1 text-xs font-semibold ${approved ? "bg-emerald-600 text-white" : "border border-emerald-600 text-emerald-700"} disabled:opacity-40`}>
                {approved ? "Approved (owner office) ✓" : "Approve commercial ranges (owner office)"}
              </button>
            ) : (
              <span className="rounded bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-500">Owner-office approval required — read-only</span>
            )}
            <span className="text-[11px] text-slate-400">
              {approved
                ? "Approved — the per-range prices are stored with the quotation when you Save."
                : "Approve to store per-range prices with the quotation on Save."}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
