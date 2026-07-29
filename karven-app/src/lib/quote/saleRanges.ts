// S3c-1 — Persistence of APPROVED commercial date ranges + frozen per-range partner prices.
// PURE. Tested in saleRanges.test.ts. No DB, no React, no Supabase — the server ACTIONS and the
// quote builder call these helpers; this module only shapes / validates / authorizes the data.
//
// Model (owner-approved design s3c1-snapshot-persistence-design-2026-07-25):
//  * S3b derives HOTEL-rate-break date ranges over the offer's validity window and lets the
//    operator merge/label them (preview only). S3c-1 SAVES the operator-APPROVED ranges plus the
//    per-range partner price table into the existing quotation.snapshot jsonb, under ONE additive-
//    optional top-level key `saleRanges`. Legacy snapshots (no key) render byte-identically.
//  * Enforcement: approving/saving saleRanges is an OWNER-OFFICE action — Admin or Master only
//    (Finance is already blocked from authoring any snapshot). Enforced server-side.
//  * Frozen prices: each range carries its own per-pax {pax, sell, sellLocal?, note?} so the Sales
//    Itinerary renders per-range prices later WITHOUT re-reading the mutable hotel rates.

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const isDateStr = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const numOrU = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;

/** One frozen per-paying-person price for a range (partner-facing subset of the engine Result). */
export interface SaleRangeResult {
  pax: number;
  sell: number;         // sale price in USD (management + USD partners)
  sellLocal?: number;   // sale price in the sale currency (EUR partners)
  note?: string;        // optional operator qualifier (e.g. "Sprinter")
}

/** One approved COMMERCIAL date range with its frozen per-pax prices. The date interval is
 *  PRIMARY; `label` is an optional operator qualifier (never an auto "High/Low"). */
export interface SaleRange {
  from: string;  // 'YYYY-MM-DD' inclusive
  to: string;    // 'YYYY-MM-DD' inclusive
  label?: string;
  results: SaleRangeResult[];
}

/** The approved commercial split persisted in the snapshot (additive-optional). */
export interface SaleRanges {
  window: { from: string; to: string };  // the validity window the ranges cover (F2)
  derivedFromHotelRatesAt?: string;       // ISO — when the underlying hotel-rate split was derived
  approvedBy?: string;                     // server-stamped approver user id
  approvedByOffice?: string;               // server-stamped approver office id
  approvedAt?: string;                     // server-stamped ISO
  ranges: SaleRange[];
}

function coerceResult(raw: unknown): SaleRangeResult | null {
  if (!isObj(raw)) return null;
  const pax = numOrU(raw.pax);
  const sell = numOrU(raw.sell);
  if (pax === undefined || sell === undefined) return null;
  const out: SaleRangeResult = { pax, sell };
  const sl = numOrU(raw.sellLocal);
  if (sl !== undefined) out.sellLocal = sl;
  if (typeof raw.note === "string" && raw.note.trim()) out.note = raw.note;
  return out;
}

function coerceRange(raw: unknown): SaleRange | null {
  if (!isObj(raw)) return null;
  if (!isDateStr(raw.from) || !isDateStr(raw.to) || raw.from > raw.to) return null;
  const rawResults = Array.isArray(raw.results) ? (raw.results as unknown[]) : [];
  const results = rawResults.map(coerceResult).filter((r): r is SaleRangeResult => r !== null);
  if (results.length === 0) return null; // a range with no usable price is dropped
  // D0 — the same rule one level down: a range that lost ONE pax tier would print a price table
  // with a tier silently missing, and the partner would read what is left as the whole offer.
  if (results.length !== rawResults.length) return null;
  const out: SaleRange = { from: raw.from, to: raw.to, results };
  if (typeof raw.label === "string" && raw.label.trim()) out.label = raw.label.trim();
  return out;
}

/** Tolerant coercion of a stored `saleRanges` value: absent/malformed → undefined, never throws.
 *  Mirrors the additive-optional pattern used for `tourDuration`. */
export function coerceSaleRanges(raw: unknown): SaleRanges | undefined {
  if (!isObj(raw)) return undefined;
  const w = raw.window;
  if (!isObj(w) || !isDateStr(w.from) || !isDateStr(w.to) || w.from > w.to) return undefined;
  const rawRanges = Array.isArray(raw.ranges) ? (raw.ranges as unknown[]) : [];
  const ranges = rawRanges.map(coerceRange).filter((r): r is SaleRange => r !== null);
  if (ranges.length === 0) return undefined; // nothing approved to render
  // D0 — a PARTIAL commercial split is worse than none. Dropping one unreadable or price-less
  // range used to leave the partner document with priced date blocks and a SILENT HOLE over the
  // dropped range's dates — the offer simply stopped covering part of the validity window and
  // nothing said so. All-or-nothing: fall back to the legacy single price table, which covers the
  // whole tour, and let the operator re-approve a sound split.
  if (ranges.length !== rawRanges.length) return undefined;
  const out: SaleRanges = { window: { from: w.from, to: w.to }, ranges };
  if (typeof raw.derivedFromHotelRatesAt === "string") out.derivedFromHotelRatesAt = raw.derivedFromHotelRatesAt;
  if (typeof raw.approvedBy === "string") out.approvedBy = raw.approvedBy;
  if (typeof raw.approvedByOffice === "string") out.approvedByOffice = raw.approvedByOffice;
  if (typeof raw.approvedAt === "string") out.approvedAt = raw.approvedAt;
  return out;
}

/** Read + coerce the saleRanges off a stored snapshot (undefined when absent/legacy/malformed). */
export function saleRangesFromSnapshot(snapshot: unknown): SaleRanges | undefined {
  if (!isObj(snapshot)) return undefined;
  return coerceSaleRanges(snapshot.saleRanges);
}

/** True when a snapshot CARRIES a saleRanges key at all — the server authorization gate rejects
 *  ANY attempt (even partial/forged) to persist approved ranges without owner-office privilege. */
export function hasSaleRanges(snapshot: unknown): boolean {
  return isObj(snapshot) && snapshot.saleRanges != null;
}

/** Owner-office approval gate: only Admin or Master may approve/save commercial date ranges
 *  (Finance is already blocked from authoring any snapshot; this also stops Supervisor/Regular). */
export function assertCanApproveSaleRanges(role: string, snapshot: unknown): void {
  if (hasSaleRanges(snapshot) && role !== "admin" && role !== "master") {
    throw new Error("Only an owner-office Admin or Master can approve and save commercial date ranges.");
  }
}

/** Server-stamp trustworthy approval provenance onto a snapshot's saleRanges (never trust the
 *  client for identity). No-op when there is no saleRanges. Returns a shallow copy; never mutates. */
export function stampSaleRangesApproval(
  snapshot: unknown,
  actor: { userId: string; officeId: string; at: string },
): unknown {
  if (!hasSaleRanges(snapshot) || !isObj(snapshot)) return snapshot;
  const base: Record<string, unknown> = { ...snapshot };
  const sr = base.saleRanges;
  if (isObj(sr)) {
    base.saleRanges = { ...sr, approvedBy: actor.userId, approvedByOffice: actor.officeId, approvedAt: actor.at };
  }
  return base;
}

/** Assemble a SaleRanges value from approved commercial ranges + a per-range price resolver.
 *  PURE: `pricesFor(range)` supplies the frozen per-pax prices (the caller computes them from the
 *  EXISTING pricing engine at each range's representative departure). */
export function makeSaleRanges(
  window: { from: string; to: string },
  ranges: { start: string; end: string; label?: string }[],
  pricesFor: (range: { start: string; end: string }) => SaleRangeResult[],
  derivedFromHotelRatesAt?: string,
): SaleRanges {
  return {
    window,
    ...(derivedFromHotelRatesAt ? { derivedFromHotelRatesAt } : {}),
    ranges: ranges.map((r) => ({
      from: r.start,
      to: r.end,
      ...(r.label && r.label.trim() ? { label: r.label.trim() } : {}),
      results: pricesFor(r),
    })),
  };
}

/** Document price blocks: per-range blocks when approved ranges exist, else ONE legacy block
 *  (single price table = today's look). Results sorted by paying pax descending. PURE. */
export interface DocPriceBlock { from?: string; to?: string; label?: string; results: SaleRangeResult[]; }
export function priceBlocksForDocument(snapshot: unknown, legacyResults: SaleRangeResult[]): DocPriceBlock[] {
  const byPaxDesc = (rs: SaleRangeResult[]) => rs.slice().sort((a, b) => b.pax - a.pax);
  const sr = saleRangesFromSnapshot(snapshot);
  if (sr && sr.ranges.length > 0) {
    return sr.ranges.map((r) => ({ from: r.from, to: r.to, ...(r.label ? { label: r.label } : {}), results: byPaxDesc(r.results) }));
  }
  // D0 — the snapshot CARRIES an approved split that could not be read back. Falling through to the
  // legacy single table would print the tour-start price as if it covered the whole validity window
  // — a firm, binding under-quote on the dearer dates. Print NO price instead: the document already
  // renders an empty block as "on request", which is the honest answer while the operator re-approves.
  if (hasSaleRanges(snapshot)) return [{ results: [] }];
  return [{ results: byPaxDesc(legacyResults) }];
}
