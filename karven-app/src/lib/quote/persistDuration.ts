// CORE-2B B1.3 — Authoritative quote-duration PERSISTENCE decisions. PURE (no React / DB / IO).
//
// The programme is the source of truth for tour duration:
//   days = nights + 1 · departure = arrival + nights · hotels occupy nights, never define them.
//
// This module holds ONLY the server persistence-decision logic for saveQuotation /
// saveQuotationVersion (app/quote/actions.ts). It lives here — rather than inside that
// "use server" file — so persistDuration.test.ts can import and exercise the REAL decision
// seam (a "use server" module cannot be unit-imported, and the vitest config resolves no
// "@/" alias). It composes the B1.1 primitives from ./duration and the programme cleaner
// from ./program; it performs no I/O and touches no pricing / build logic.

import { cleanProgram } from "./program";
import {
  parseTourDuration,
  inferLegacyTourDuration,
  durationFromProgramme,
  deriveDeparture,
  normalizeNights,
  dateSpanNights,
  resolveSaveSource,
  analyzeDurationDrift,
  type TourDuration,
  type DurationNotice,
} from "./duration";

/** Minimal view of the save input the duration decision needs — a structural subset of
 *  SaveQuotationInput, declared here so this pure module never imports the "use server" file. */
export interface QuoteDurationInput {
  startDate?: string | null;
  endDate?: string | null;   // a client HINT only — never trusted for the authoritative end date
  snapshot: unknown;
  templateId?: string | null;
  /** SANITIZED, server-verified origin (never a raw client string). "constructor" wins provenance. */
  origin?: "constructor" | null;
}

/** Minimal view of the immutable source row a version save compares against. */
export interface QuoteDurationSourceRow {
  start_date: string | null;
  end_date: string | null;
  snapshot: unknown;
}

export interface QuoteDurationDecision {
  startDate: string | null;
  endDate: string | null;
  tourDuration: TourDuration | null; // null ⇒ a non-programme quote (e.g. multi) — do not stamp
  notices: DurationNotice[];          // advisory B1.1 warnings — not persisted, not UI-wired in B1.3
}

/** Programme day count from a snapshot's `program` (0 when absent/empty). */
export function programmeDayCountFromSnapshot(snapshot: unknown): number {
  const prog = snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
    ? (snapshot as { program?: unknown }).program
    : undefined;
  return cleanProgram(prog).length;
}

/** Σ hotel-stay nights — a legacy fallback ONLY (hotels never define tour duration). */
export function stayNightsFromSnapshot(snapshot: unknown): number {
  const stays = snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
    ? (snapshot as { stays?: unknown }).stays
    : undefined;
  if (!Array.isArray(stays)) return 0;
  return (stays as unknown[]).reduce<number>((sum, s) => {
    const n = s && typeof s === "object" ? Number((s as { nights?: unknown }).nights) : 0;
    return sum + (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);
  }, 0);
}

/** Whether the snapshot carries any hotel stay (feeds the B1.1 hotel-coverage notices). */
function snapshotHasHotels(snapshot: unknown): boolean {
  const stays = snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
    ? (snapshot as { stays?: unknown }).stays
    : undefined;
  return Array.isArray(stays) && (stays as unknown[]).length > 0;
}

/** A snapshot copy carrying the derived tourDuration (unchanged when null). Never mutates input. */
export function normalizeSnapshotDuration(snapshot: unknown, tourDuration: TourDuration | null): Record<string, unknown> {
  const base = snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)
    ? { ...(snapshot as Record<string, unknown>) }
    : {};
  if (tourDuration) base.tourDuration = tourDuration;
  return base;
}

/** Safe nights for a PRESERVED legacy row: exact stored date span first, else B1.1 fallback. */
function preservedLegacyNights(row: QuoteDurationSourceRow, programmeDays: number, stayNights: number): number {
  const span = dateSpanNights(row.start_date, row.end_date);
  if (span !== null) return span;
  return inferLegacyTourDuration({
    programmeDays,
    startDate: row.start_date,
    endDate: row.end_date,
    stayNights,
  }).nights;
}

/**
 * saveQuotation — a brand-new quotation.
 * Programme wins; the client's endDate is ignored whenever a programme exists. A
 * non-programme quote (e.g. the multi-country date-free quote, which sends no programme and
 * no arrival) is preserved as a passthrough so hotels never become authoritative and the
 * existing caller is not broken.
 */
export function deriveNewQuoteDuration(input: QuoteDurationInput): QuoteDurationDecision {
  const start = input.startDate ?? null;
  const programmeDays = programmeDayCountFromSnapshot(input.snapshot);

  if (programmeDays === 0) {
    return { startDate: start, endDate: input.endDate ?? null, tourDuration: null, notices: [] };
  }

  // programmeDays ≥ 1 ⇒ programme-authoritative. normalizeNights throws DurationError
  // ("invalid_duration: …") on a 1-day programme (0 nights) — no silent clamp.
  const nights = normalizeNights(durationFromProgramme(programmeDays));

  const prev = parseTourDuration(input.snapshot);
  // A server-verified Constructor import wins provenance on a new save (over any client-injected
  // snapshot tourDuration and templateId); otherwise modern-edit retention, else new manual/template.
  const source =
    input.origin === "constructor"
      ? resolveSaveSource(null, "new-constructor")
      : prev
        ? resolveSaveSource(prev.source, "modern-edit")
        : resolveSaveSource(null, input.templateId ? "new-template" : "new-manual");

  const notices = analyzeDurationDrift({
    nights,
    programmeDays,
    stayNights: stayNightsFromSnapshot(input.snapshot),
    hasHotels: snapshotHasHotels(input.snapshot),
  });

  return { startDate: start, endDate: deriveDeparture(start, nights), tourDuration: { nights, source }, notices };
}

/**
 * saveQuotationVersion — a new version off an immutable source row.
 *
 * The source is LEGACY when it has no valid explicit tourDuration OR its explicit provenance
 * is "legacy" (so repeated hotel-only edits of a legacy quote never silently normalise an old
 * programme/date mismatch).
 *
 *  • legacy + no duration-affecting edit (arrival & programme-day-count unchanged):
 *      preserve start_date/end_date EXACTLY (incl. hotel-only edits); provenance stays "legacy";
 *      nights come from the exact stored span (else the B1.1 legacy fallback).
 *  • legacy + arrival-or-programme edit: programme becomes authoritative; provenance → "manual".
 *  • modern explicit source: programme is ALWAYS authoritative on save (stored nights never
 *      override the incoming programme); original provenance (manual/template/constructor) kept.
 *
 * The client's endDate / datesTouched are never trusted; departure is derived or preserved here.
 */
export function deriveVersionDuration(input: QuoteDurationInput, src: QuoteDurationSourceRow): QuoteDurationDecision {
  const start = input.startDate ?? null;
  const srcExplicit = parseTourDuration(src.snapshot);
  const sourceProgrammeDays = programmeDayCountFromSnapshot(src.snapshot);
  const newProgrammeDays = programmeDayCountFromSnapshot(input.snapshot);
  const stayNights = stayNightsFromSnapshot(input.snapshot);
  const hasHotels = snapshotHasHotels(input.snapshot);

  const arrivalChanged = start !== (src.start_date ?? null);
  const programmeChanged = newProgrammeDays !== sourceProgrammeDays; // day COUNT only — content edits aren't duration-affecting
  const legacyProvenanced = srcExplicit === null || srcExplicit.source === "legacy";

  // Legacy + no duration-affecting edit → preserve stored dates exactly (hotels never move departure).
  if (legacyProvenanced && !arrivalChanged && !programmeChanged) {
    const nights = preservedLegacyNights(src, sourceProgrammeDays, stayNights);
    const notices = analyzeDurationDrift({ nights, programmeDays: sourceProgrammeDays, stayNights, hasHotels });
    return {
      startDate: src.start_date ?? null,
      endDate: src.end_date ?? null,
      tourDuration: { nights, source: resolveSaveSource(srcExplicit?.source ?? null, "legacy-untouched") },
      notices,
    };
  }

  // A non-programme new snapshot (no programme at all) — passthrough, never authoritative.
  if (newProgrammeDays === 0) {
    return { startDate: start, endDate: input.endDate ?? null, tourDuration: null, notices: [] };
  }

  // Programme-authoritative: legacy edited (→ manual) or modern (retain provenance). Programme wins.
  const nights = normalizeNights(durationFromProgramme(newProgrammeDays)); // throws on a 1-day programme
  const source = legacyProvenanced
    ? resolveSaveSource("legacy", "legacy-edited")
    : resolveSaveSource(srcExplicit ? srcExplicit.source : "manual", "modern-edit");
  const notices = analyzeDurationDrift({ nights, programmeDays: newProgrammeDays, stayNights, hasHotels });

  return { startDate: start, endDate: deriveDeparture(start, nights), tourDuration: { nights, source }, notices };
}

/**
 * Sanitize a NEW-quote origin AFTER the server verifies Constructor access through the RLS client.
 * A verified Constructor draft wins and forces template_id to null; else a valid template flow;
 * else manual. The server feeds the returned `origin` into deriveNewQuoteDuration and persists the
 * returned `templateId`. Raw client provenance is never trusted — the server sets `constructorVerified`.
 */
export function resolveNewQuoteOrigin(
  input: { constructorVerified: boolean; templateId?: string | null },
): { origin?: "constructor"; templateId: string | null } {
  if (input.constructorVerified) return { origin: "constructor", templateId: null };
  return { origin: undefined, templateId: input.templateId || null };
}
