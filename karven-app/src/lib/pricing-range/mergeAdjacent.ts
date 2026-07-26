// S3b — PURE operator merge of ADJACENT ranges (simplify the derived split for the offer).
//
// The operator combines technical ranges into fewer COMMERCIAL ranges. ONLY adjacent ranges
// may merge (each ends the day before the next begins). An optional operator label is carried
// as SECONDARY metadata — the date interval is primary; the system NEVER imposes High/Low.
// PURE; NO persistence; NO snapshot write.

import { type DateRange, areAdjacent, isValidRange } from "./dateRange";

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
