// S3b — PURE operator merge of ADJACENT ranges (simplify the derived split for the offer).
//
// The operator combines technical ranges into fewer COMMERCIAL ranges. ONLY adjacent ranges
// may merge (each ends the day before the next begins). An optional operator label is carried
// as SECONDARY metadata — the date interval is primary; the system NEVER imposes High/Low.
// PURE; NO persistence; NO snapshot write.

import { type DateRange, areAdjacent, isValidRange, addDaysStr, inclusiveDays } from "./dateRange";

export interface CommercialRange extends DateRange {
  label?: string; // optional operator label (e.g. their own "Low season"); never auto-set
}

export class MergeError extends Error {
  constructor(message: string) { super(message); this.name = "MergeError"; }
}

/** Ordered, non-overlapping, ADJACENT chain (each ends the day before the next begins)? */
export function isAdjacentChain(ranges: DateRange[]): boolean {
  for (let i = 1; i < ranges.length; i++) {
    if (!areAdjacent(ranges[i - 1], ranges[i])) return false;
  }
  return ranges.every(isValidRange);
}

/** Seed commercial ranges from derived technical ranges (no labels, order preserved). */
export function toCommercialRanges(ranges: DateRange[]): CommercialRange[] {
  return ranges.map((r) => ({ start: r.start, end: r.end }));
}

/** Merge the contiguous index span [from..to] of an ordered adjacent list into ONE commercial
 *  range [ranges[from].start, ranges[to].end], carrying `label`. Throws MergeError on bad
 *  indices or a non-adjacent span. Returns a NEW list (input is never mutated). */
export function mergeAdjacentSpan(
  ranges: CommercialRange[],
  from: number,
  to: number,
  label?: string,
): CommercialRange[] {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to >= ranges.length || from > to) {
    throw new MergeError(`invalid merge span [${from}..${to}] for ${ranges.length} range(s)`);
  }
  const span = ranges.slice(from, to + 1);
  if (!isAdjacentChain(span)) {
    throw new MergeError("selected ranges are not adjacent - only adjacent ranges can be merged");
  }
  const merged: CommercialRange = { start: span[0].start, end: span[span.length - 1].end };
  const lbl = (label ?? "").trim();
  if (lbl) merged.label = lbl;
  return [...ranges.slice(0, from), merged, ...ranges.slice(to + 1)];
}

/** Set/clear the optional operator label on a single commercial range. Returns a NEW list. */
export function labelRange(ranges: CommercialRange[], index: number, label: string): CommercialRange[] {
  if (!Number.isInteger(index) || index < 0 || index >= ranges.length) {
    throw new MergeError(`invalid range index ${index}`);
  }
  const lbl = (label ?? "").trim();
  return ranges.map((r, i) => (i === index ? (lbl ? { start: r.start, end: r.end, label: lbl } : { start: r.start, end: r.end }) : r));
}

/* ---------------------------------------------------------------------------------------------
 * D0 — hardening of the LIVE merge mechanism. Merge / label / reset already shipped with S3b+S3c;
 * what was missing is the way BACK out of a single merge, and a check that the operator's split
 * still describes the whole validity window before it may be approved. Everything below is PURE:
 * it prices nothing, it only describes how a commercial range relates to the derived split.
 * ------------------------------------------------------------------------------------------ */

/** The derived (technical) ranges a commercial range is built from, in order.
 *  Returns [] when the commercial range does NOT tile exactly onto the derived split — e.g. an
 *  approval loaded from an older hotel-rate layout. The caller must then Reset to derived rather
 *  than guess which periods the operator meant. */
export function partsOf(commercial: DateRange, derived: DateRange[]): DateRange[] {
  if (!isValidRange(commercial)) return [];
  const parts = derived.filter((d) => isValidRange(d) && commercial.start <= d.start && d.end <= commercial.end);
  if (parts.length === 0) return [];
  if (parts[0].start !== commercial.start) return [];
  if (parts[parts.length - 1].end !== commercial.end) return [];
  if (!isAdjacentChain(parts)) return [];
  return parts.map((d) => ({ start: d.start, end: d.end }));
}

/** Is this commercial range a merge of more than one derived range? */
export function isMerged(commercial: DateRange, derived: DateRange[]): boolean {
  return partsOf(commercial, derived).length > 1;
}

/** Take ONE merged commercial range back apart into the derived ranges it covers — the exact
 *  inverse of `mergeAdjacentSpan`, and the single-row alternative to "Reset to derived".
 *  The operator's label is DROPPED: it described the merged season, and copying it onto every
 *  part would invent meaning the operator never typed. A range that already covers exactly one
 *  derived range is returned unchanged. Returns a NEW list (input is never mutated). */
export function unmergeRange(ranges: CommercialRange[], index: number, derived: DateRange[]): CommercialRange[] {
  if (!Number.isInteger(index) || index < 0 || index >= ranges.length) {
    throw new MergeError(`invalid range index ${index}`);
  }
  const parts = partsOf(ranges[index], derived);
  if (parts.length === 0) {
    throw new MergeError("this range no longer matches the derived hotel-rate split - use Reset to derived");
  }
  if (parts.length === 1) return [...ranges];
  return [...ranges.slice(0, index), ...toCommercialRanges(parts), ...ranges.slice(index + 1)];
}

/** Validate the commercial split before it may be approved or persisted: every interval valid,
 *  ordered, back-to-back (no gap, no overlap), and covering the WHOLE validity window from its
 *  first day to its last. Returns a human-readable reason, or null when the split is sound.
 *  No thresholds, no silent repair — a split that cannot be described honestly is refused. */
export function validateCommercialChain(ranges: CommercialRange[], window: DateRange): string | null {
  if (!isValidRange(window)) return "The validity window is not a valid date interval.";
  if (ranges.length === 0) return "There are no date ranges to approve.";
  for (let i = 0; i < ranges.length; i++) {
    if (!isValidRange(ranges[i])) return `Range ${i + 1} is not a valid date interval.`;
  }
  if (!isAdjacentChain(ranges)) return "The date ranges have a gap or an overlap. Each range must start on the day after the previous range ends.";
  if (ranges[0].start !== window.start || ranges[ranges.length - 1].end !== window.end) {
    return `The date ranges must cover the whole validity window: they must start on ${window.start} and end on ${window.end}.`;
  }
  return null;
}

/** Every departure date inside a range, in order — the candidate set for "the highest price in
 *  this range". It is deliberately EXHAUSTIVE rather than one representative date per hotel-rate
 *  period: a stay that starts on day 1 of the range can still cross a rate boundary on a later
 *  night, so a price step can fall on a date that is nobody's period start. Returns null when the
 *  range is invalid or longer than `maxDays`, so the caller REFUSES instead of silently scanning
 *  a sample and calling it the maximum. */
export function departuresInRange(range: DateRange, maxDays: number): string[] | null {
  const days = inclusiveDays(range);
  if (days === null || days > maxDays) return null;
  const out: string[] = [];
  let cur: string | null = range.start;
  for (let i = 0; i < days && cur; i++) {
    out.push(cur);
    cur = addDaysStr(cur, 1);
  }
  return out.length === days ? out : null;
}
