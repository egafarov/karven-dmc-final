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
  mergeAdjacentSpan, labelRange, toCommercialRanges, unmergeRange, partsOf, validateCommercialChain,
  type CommercialRange, MergeError,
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
  /** D0: the PARTNER price at every departure inside a range (lead tier), from the parent's engine
   *  - the same scan the save path uses. null = the range is too long to price date by date. */
  pricesFor?: (range: DateRange) => { date: string; pax: number; sell: number; unpricedDates: string[] }[] | null;
  /** D0: changes whenever anything that moves a price moves; the panel re-prices only then. */
  priceKey?: string;
}

const usd = (x: number) => x.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const signed = (x: number) => (x > 0 ? `+${usd(x)}` : x < 0 ? usd(x) : "same");
/** D0 - cents matter when two departures differ by less than a dollar: rounding both to whole
 *  dollars would print the SAME number twice and make a real difference look like none. */
const usd2 = (x: number) => x.toLocaleString("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** S3c-3 — the blackout echo is an AVAILABILITY note: cap the inline list so a busy window
 *  (or a long validity window) cannot flood the panel and bury the pricing table. */
const BLACKOUT_DISPLAY_CAP = 5;

export default function DateRangePreviewPanel({
  hotels, validityWindow, onWindowChange, costFor, blackouts = [], canApprove = false,
  onApprovedChange, approved = false, initialCommercial, pricesFor, priceKey = "",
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

  // D0 — the derived hotel-rate periods behind each commercial row.
  const partRanges: DateRange[] = derived?.ok ? derived.ranges.map((r) => ({ start: r.start, end: r.end })) : [];
  // D0 — the PARTNER price the save will really freeze, taken from the parent's engine over EVERY
  // departure inside the range. Memoised on the parent's pricing stamp so unrelated typing in the
  // builder does not re-price the whole window on each keystroke.
  const commercialKey = commercial.map((r) => `${r.start}/${r.end}`).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const probes = useMemo(() => commercial.map((r) => (pricesFor ? pricesFor(r) : null)), [priceKey, commercialKey]);
  const analysis = commercial.map((r, i) => {
    const parts = partsOf(r, partRanges);
    // A row covering NO derived period is STALE: the hotel-rate split moved under a saved approval.
    // It is not "unmerged", and it must never be priced by guesswork.
    const stale = parts.length === 0;
    const probe = probes[i] ?? null;
    const first = probe && probe.length > 0 ? probe[0].sell : null;
    const leadPax = probe && probe.length > 0 ? probe[0].pax : null;
    let dearest: { date: string; pax: number; sell: number } | null = null;
    if (probe) { for (const p of probe) { if (!dearest || p.sell > dearest.sell) dearest = p; } }
    const upliftUSD = dearest && first !== null ? dearest.sell - first : 0;
    // D0 - the exact dates whose hotel nights the engine could not price. Named, not counted:
    // "something is wrong somewhere in September" is not an instruction anybody can follow.
    const badDates = probe ? Array.from(new Set(probe.flatMap((p) => p.unpricedDates))).sort() : [];
    return { parts, stale, merged: parts.length > 1, first, leadPax, dearest, upliftUSD, badDates, unpricedNights: badDates.length > 0, unscannable: !!pricesFor && probe === null };
  });
  const staleSplit = analysis.some((a) => a.stale);
  const unscannable = analysis.some((a) => a.unscannable);
  const hasUnpricedNights = analysis.some((a) => a.unpricedNights);
  const allBadDates = Array.from(new Set(analysis.flatMap((a) => a.badDates))).sort();
  const badDatesText = allBadDates.slice(0, 3).join(", ") + (allBadDates.length > 3 ? ` +${allBadDates.length - 3} more` : "");
  const leadPax = analysis.find((a) => a.leadPax !== null)?.leadPax ?? null;
  // D0 - a live region must already be in the DOM to be announced, so this one is always mounted.
  const d0LiveSummary = analysis.filter((a) => a.merged).length > 0
    ? `${analysis.filter((a) => a.merged).length} merged range(s): the partner pays the highest price inside each one.`
    : "";
  // D0 — a split may only be approved while it still describes the WHOLE validity window,
  // back-to-back. The same check guards the save path, so an approval can never outrun it.
  const chainProblem = win ? validateCommercialChain(commercial, win) : "Set a validity window first.";
  // D0 — ONE reason, in the order the operator must act on it. Shown next to a button they cannot
  // press, because a disabled control with no reason is the same as a broken one.
  const approveBlockedReason = blocked
    ? "Some hotel dates have no rate. Add the missing rates first."
    : hasUnpricedNights
      ? `These dates have a hotel night with no rate: ${badDatesText}. Add the missing rates, or make the validity window shorter.`
    : staleSplit
      ? "One range no longer matches the current hotel price periods. Press Reset to derived, then approve again."
      : unscannable
        ? "The validity window is too long for KARVEN to price date by date. Make it shorter."
        : chainProblem;

  // Any structural edit of the ranges voids the current approval → the operator must re-approve.
  const clearApproval = () => { onApprovedChange?.(null); };
  const doMerge = () => {
    if (sel.from == null || sel.to == null) return;
    const a = Math.min(sel.from, sel.to), b = Math.max(sel.from, sel.to);
    try { setCommercial(mergeAdjacentSpan(commercial, a, b)); setSel({ from: null, to: null }); setErr(""); clearApproval(); }
    catch (e) { setErr(e instanceof MergeError ? "You can only merge date ranges that follow each other, with no gap. Select ranges that touch, then press Merge." : "Merge failed. Nothing changed."); }
  };
  const resetRanges = () => {
    setCommercial(derived ? toCommercialRanges(derived.ranges) : []);
    setSel({ from: null, to: null }); setErr(""); clearApproval();
  };
  // D0 — take ONE merged row back apart, without throwing away the operator's work on every other
  // row the way "Reset to derived" does. Like every structural edit, it voids the approval.
  const doUnmerge = (i: number) => {
    try { setCommercial(unmergeRange(commercial, i, partRanges)); setSel({ from: null, to: null }); setErr(""); clearApproval(); }
    catch (e) { setErr(e instanceof MergeError ? "This range no longer matches the hotel price periods. Press Reset to derived, then merge again." : "Unmerge failed. Nothing changed."); }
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
          KARVEN divides the offer validity window into date ranges. The division comes from the hotel rate periods.
          You can join two ranges that follow each other (Merge), take a joined range apart again (Unmerge), and type
          your own label. An Admin or Master of the owner office must approve, and approving saves the price of each
          range with the quotation. Departure days counts the departure dates inside a range, both ends included. It is
          not the length of the tour: the tour nights are shown at the top of the page, next to the start date.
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
                <th className="py-1.5 pr-2" title="How many departure dates this range covers, both ends included. It is not the length of the tour.">Departure days</th>
                <th className="py-1.5 pr-2">Partner pays / pp</th>
                <th className="py-1.5 pr-2">Hotel cost / pp (first period)</th>
                <th className="py-1.5 pr-2">vs first range</th>
                <th className="py-1.5 pr-2">Optional label</th>
                <th className="py-1.5">Coverage</th>
              </tr>
            </thead>
            <tbody>
              {commercial.map((r, i) => {
                const c = costs?.[i];
                const a = analysis[i];
                const rangeMissing = c?.missing ?? [];
                const inSel = sel.from != null && (sel.to == null ? i === sel.from : i >= Math.min(sel.from, sel.to) && i <= Math.max(sel.from, sel.to));
                return (
                  <tr key={`${r.start}-${i}`} className="border-b border-slate-100">
                    <td className="py-1.5 pr-2">
                      <input type="checkbox" checked={inSel}
                        onChange={() => setSel((s) => (s.from == null || s.to != null ? { from: i, to: null } : { from: s.from, to: i }))} aria-label={`Select ${r.start} to ${r.end} for merging`} />
                    </td>
                    <td className="py-1.5 pr-2 font-medium text-[#1b2c46]">
                      <span>{r.start} &rarr; {r.end}</span>
                      {a.stale && (
                        <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">
                          does not match the current hotel price periods
                        </span>
                      )}
                      {a.merged && (
                        <span className="ml-1.5 inline-flex flex-wrap items-center gap-1.5">
                          <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[11px] font-semibold text-sky-800">
                            {a.parts.length} periods merged
                          </span>
                          <button type="button" onClick={() => doUnmerge(i)}
                            aria-label={`Unmerge ${r.start} to ${r.end} - split it back into ${a.parts.length} hotel price periods`}
                            className="rounded border border-[#16a9c7] bg-white px-1.5 py-0.5 text-[11px] font-semibold text-[#0c6f84] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#16a9c7]">
                            Unmerge
                          </button>
                        </span>
                      )}
                    </td>
                    <td className="py-1.5 pr-2 tabular-nums text-slate-600"
                      aria-label={`${inclusiveDays(r) ?? 0} departure days in ${r.start} to ${r.end}`}>{inclusiveDays(r) ?? "—"}</td>
                    <td className="py-1.5 pr-2 tabular-nums font-semibold text-[#0c6f84]">
                      {a.dearest ? usd(a.dearest.sell) : "-"}
                      {a.merged && a.dearest && a.upliftUSD > 0 && (
                        <span className="block text-[11px] font-normal text-sky-800">from {a.dearest.date}</span>
                      )}
                    </td>
                    <td className="py-1.5 pr-2 tabular-nums text-slate-700">{c ? usd(c.hotelDblPpUSD) : "—"}</td>
                    <td className={`py-1.5 pr-2 tabular-nums ${c && c.deltaVsFirstUSD > 0 ? "text-rose-600" : c && c.deltaVsFirstUSD < 0 ? "text-emerald-600" : "text-slate-400"}`}>
                      {c ? signed(c.deltaVsFirstUSD) : "—"}
                    </td>
                    <td className="py-1.5 pr-2">
                      <input value={r.label ?? ""} onChange={(e) => setLabel(i, e.target.value)} placeholder="optional" aria-label={`Label for ${r.start} to ${r.end} - the partner sees this text`}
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

          <p className="mt-2 text-[11px] text-slate-500">
            The partner reads this label. It is printed on the Sales Itinerary next to the dates.
            KARVEN never labels a range High or Low by itself.
          </p>
          {leadPax !== null && (
            <p className="mt-1 text-[11px] text-slate-500">
              &quot;Partner pays / pp&quot; is the price for a group of {leadPax}. Every other group size is frozen at its
              own highest price inside the same range, which can fall on a different date.
            </p>
          )}

          <div role="status" aria-live="polite" className="sr-only">{d0LiveSummary}</div>
          {analysis.some((a) => a.merged || a.stale || a.unscannable) && (
            <div role="status" aria-live="polite" className="mt-3 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-xs text-sky-900">
              <p className="font-semibold">Merged ranges: the partner pays the highest price</p>
              <p className="mt-0.5 text-sky-800">
                A merged range covers more than one hotel price period. KARVEN takes the highest partner price of all
                dates inside the range, and uses that one price for every date in the range. It does not use the first
                date&apos;s price. It does not use an average. A difference of one dollar is enough &mdash; there is no
                minimum. To sell each period at its own price again, press Unmerge. Unmerge also deletes the label you
                typed on that range.
              </p>
              <ul role="list" className="mt-1.5 space-y-0.5">
                {analysis.map((a, i) => ({ a, i, r: commercial[i] })).filter((x) => x.a.merged || x.a.stale || x.a.unscannable).map(({ a, r, i }) => (
                  <li key={`d0-merged-${r.start}-${i}`} className="tabular-nums">
                    <span className="font-medium">{r.start} &rarr; {r.end}</span>{" "}
                    {a.stale ? (
                      <span className="font-semibold text-rose-700">no longer matches the hotel price periods. Press Reset to derived, then merge again.</span>
                    ) : a.unscannable ? (
                      <span className="font-semibold text-rose-700">is too long for KARVEN to price date by date. Make the validity window shorter.</span>
                    ) : a.dearest && a.first !== null && a.upliftUSD > 0 ? (
                      <>will use the higher price from <span className="font-medium">{a.dearest.date}</span>:{" "}
                        <span className="font-medium">{(a.upliftUSD < 1 ? usd2 : usd)(a.dearest.sell)}</span> per person
                        for a group of {a.dearest.pax}, instead of {(a.upliftUSD < 1 ? usd2 : usd)(a.first)}{" "}
                        (+{(a.upliftUSD < 1 ? usd2 : usd)(a.upliftUSD)} per person). Every other group size freezes at
                        its OWN highest price inside this range, and that price can fall on a different date.</>
                    ) : a.dearest ? (
                      <>covers {a.parts.length} hotel price periods with the same price &mdash; the price does not change.</>
                    ) : (
                      <>covers {a.parts.length} hotel price periods.</>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button onClick={doMerge} disabled={sel.from == null || sel.to == null || sel.from === sel.to}
              className="rounded border border-[#16a9c7] bg-[#16a9c7]/10 px-3 py-1 text-xs font-semibold text-[#0c6f84] disabled:opacity-40">
              Merge selected adjacent ranges
            </button>
            <button onClick={resetRanges} className="rounded border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-600">
              Reset to derived
            </button>
            {err && <span role="alert" className="rounded border border-red-300 bg-red-50 px-2 py-1 text-xs font-semibold text-red-800">{err}</span>}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            {canApprove ? (
              <button onClick={toggleApprove} disabled={blocked || (!approved && !!approveBlockedReason)}
                className={`rounded px-3 py-1 text-xs font-semibold ${approved ? "bg-emerald-600 text-white" : "border border-emerald-600 text-emerald-700"} disabled:opacity-40`}>
                {approved ? "Approved (owner office) ✓" : "Approve commercial ranges (owner office)"}
              </button>
            ) : (
              <span className="rounded bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-500">Owner-office approval required — read-only</span>
            )}
            <span className="text-[11px] text-slate-600">
              {approved && !blocked
                ? "Approved. The price of each range is saved with the quotation when you press Save."
                : approved && blocked
                  ? "This approval is not valid now. Nothing is saved until the missing hotel rates are added."
                  : "Approve to save the price of each range with the quotation when you press Save."}
            </span>
            {approveBlockedReason && (
              <span role="alert" className="text-[11px] font-semibold text-rose-700">
                You cannot approve yet. {approveBlockedReason}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
