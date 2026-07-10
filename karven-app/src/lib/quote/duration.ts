// CORE-2B B1 — Authoritative tour-duration foundation. PURE (no React / DB / IO).
// Product rule: the PROGRAMME is the source of truth for tour duration.
//   days = nights + 1 · departure = arrival + nights · hotels occupy nights, never define them.
// Load-time inference (parseTourDuration / inferLegacyTourDuration) is kept strictly
// separate from save-time canonicalisation (durationFromProgramme) so stored metadata can
// never override the programme on a modern save. Tested in duration.test.ts.

export type TourDurationSource = "constructor" | "template" | "manual" | "legacy";

export interface TourDuration {
  nights: number; // authoritative; days = nights + 1 (derived, never stored)
  source: TourDurationSource; // original provenance
}

export type DurationNoticeCode =
  | "invalid_duration"
  | "programme_days_mismatch"
  | "long_duration"
  | "hotels_under"
  | "hotels_over"
  | "no_hotels";

export interface DurationNotice {
  level: "error" | "warning" | "info";
  code: DurationNoticeCode;
  message: string;
}

export type SaveEvent =
  | "new-manual"
  | "new-template"
  | "new-constructor"
  | "legacy-untouched"
  | "legacy-edited"
  | "modern-edit";

/** Nights above this are unusual but VALID (advisory only — never a hard cap). */
export const LONG_DURATION_NIGHTS = 30;

/** Domain error thrown by normalizeNights on an invalid persisted value. */
export class DurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DurationError";
  }
}

const SOURCES: readonly TourDurationSource[] = ["constructor", "template", "manual", "legacy"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const isWhole = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && Number.isInteger(n);

/** Parse a strict YYYY-MM-DD at UTC midnight; rejects malformed or rolled-over calendar dates. */
function parseUtcDate(s: unknown): Date | null {
  if (typeof s !== "string" || !DATE_RE.test(s)) return null;
  const d = new Date(s + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10) === s ? d : null; // reject rollover (e.g. 2026-02-30)
}

/** LOAD-only. Defensively parse a stored explicit `snapshot.tourDuration`.
 *  Absent/malformed → null. Never establishes save authority. */
export function parseTourDuration(raw: unknown): TourDuration | null {
  if (!raw || typeof raw !== "object") return null;
  const td = (raw as { tourDuration?: unknown }).tourDuration;
  if (!td || typeof td !== "object") return null;
  const nights = (td as { nights?: unknown }).nights;
  const source = (td as { source?: unknown }).source;
  if (!isWhole(nights) || nights < 1) return null; // >= 1, no upper cap
  if (typeof source !== "string" || !SOURCES.includes(source as TourDurationSource)) return null;
  return { nights, source: source as TourDurationSource };
}

export interface LegacyDurationInput {
  programmeDays?: number | null;
  startDate?: string | null;
  endDate?: string | null;
  stayNights?: number | null;
}

/** LOAD-only fallback for legacy snapshots with no valid explicit duration.
 *  Precedence: programme days → date span → stay-night sum → 1. Never throws. */
export function inferLegacyTourDuration(input: LegacyDurationInput): TourDuration {
  const pd = input.programmeDays;
  if (isWhole(pd) && pd - 1 >= 1) return { nights: pd - 1, source: "legacy" };

  const span = dateSpanNights(input.startDate, input.endDate);
  if (span !== null && span >= 1) return { nights: span, source: "legacy" };

  const sn = input.stayNights;
  if (isWhole(sn) && sn >= 1) return { nights: sn, source: "legacy" };

  return { nights: 1, source: "legacy" };
}

/** SAVE-time canonical duration. Programme wins; pure arithmetic; 1 day → 0 nights.
 *  Validation (minimum 1 night) happens at the save guard, not here. */
export function durationFromProgramme(programmeDays: number): number {
  return programmeDays - 1;
}

/** nights → programme days (nights + 1). */
export function daysFromNights(nights: number): number {
  return nights + 1;
}

/** programme days → nights (days - 1). No clamping; 1 day → 0 nights. */
export function nightsFromDays(days: number): number {
  return days - 1;
}

/** departure = arrival + nights, UTC date-only (YYYY-MM-DD). Null on invalid arrival/nights. */
export function deriveDeparture(arrival: string | null | undefined, nights: number): string | null {
  const d = parseUtcDate(arrival);
  if (!d) return null;
  if (!isWhole(nights) || nights < 0) return null;
  d.setUTCDate(d.getUTCDate() + nights);
  return d.toISOString().slice(0, 10);
}

/** Validate a persisted nights value. Finite whole number, minimum 1, NO upper cap.
 *  Accepts a safely-numeric string; throws DurationError otherwise. */
export function normalizeNights(n: unknown): number {
  const v = typeof n === "string" && n.trim() !== "" ? Number(n) : n;
  if (!isWhole(v)) throw new DurationError(`invalid_duration: nights must be a whole number (got ${JSON.stringify(n)})`);
  if (v < 1) throw new DurationError(`invalid_duration: a quotation needs at least 1 night (got ${v})`);
  return v;
}

/** Nights between two YYYY-MM-DD dates (end − start). Null on invalid or zero/negative span. */
export function dateSpanNights(start: string | null | undefined, end: string | null | undefined): number | null {
  const a = parseUtcDate(start);
  const b = parseUtcDate(end);
  if (!a || !b) return null;
  const days = Math.round((b.getTime() - a.getTime()) / 86_400_000);
  return days > 0 ? days : null;
}

export interface DurationDriftInput {
  nights: number;
  programmeDays: number;
  stayNights: number;
  hasHotels: boolean;
}

/** Advisory notices relating authoritative nights to programme days and hotel coverage.
 *  Never blocks; `> LONG_DURATION_NIGHTS` is a warning, not an error. */
export function analyzeDurationDrift(input: DurationDriftInput): DurationNotice[] {
  const { nights, programmeDays, stayNights, hasHotels } = input;
  if (!isWhole(nights) || nights < 1) {
    return [{ level: "error", code: "invalid_duration", message: "Tour duration must be at least 1 night." }];
  }
  const notices: DurationNotice[] = [];
  if (isWhole(programmeDays) && programmeDays - 1 !== nights) {
    notices.push({
      level: "warning",
      code: "programme_days_mismatch",
      message: `Programme has ${programmeDays} day(s) but the tour is ${nights} night(s) (${nights + 1} days expected).`,
    });
  }
  if (nights > LONG_DURATION_NIGHTS) {
    notices.push({ level: "warning", code: "long_duration", message: `Unusually long tour (${nights} nights).` });
  }
  if (!hasHotels) {
    notices.push({ level: "info", code: "no_hotels", message: "No hotel stays yet — accommodation can be added later." });
  } else if (isWhole(stayNights)) {
    if (stayNights < nights) {
      notices.push({
        level: "info",
        code: "hotels_under",
        message: `Hotels cover ${stayNights} of ${nights} night(s); the rest use other or non-hotel accommodation.`,
      });
    } else if (stayNights > nights) {
      notices.push({
        level: "warning",
        code: "hotels_over",
        message: `Hotels cover ${stayNights} night(s) but the tour is only ${nights} night(s) — check the stays.`,
      });
    }
  }
  return notices;
}

/** Centralised provenance rule. `source` = ORIGINAL provenance: legacy → manual on the first
 *  duration-affecting edit; template/constructor keep provenance across edits. */
export function resolveSaveSource(prev: TourDurationSource | null, event: SaveEvent): TourDurationSource {
  switch (event) {
    case "new-manual":
      return "manual";
    case "new-template":
      return "template";
    case "new-constructor":
      return "constructor";
    case "legacy-untouched":
      return "legacy";
    case "legacy-edited":
      return "manual";
    case "modern-edit":
      return prev ?? "manual";
    default:
      return prev ?? "manual";
  }
}
