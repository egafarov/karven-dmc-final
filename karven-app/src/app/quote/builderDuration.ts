// CORE-2B B1.4 — Builder-side duration decision. PURE (no React / DB / IO).
//
// Mirrors EXACTLY what the B1.3 server will persist by DELEGATING to the committed pure
// decision functions (deriveNewQuoteDuration / deriveVersionDuration). It does NOT
// reimplement any legacy / modern / provenance rule — it only adapts builder state into
// their inputs and applies one builder-context policy: the single-country quote builder is
// ALWAYS a programme quote, so a "no-programme" (0-day) authoritative result — the passthrough
// that exists solely for the date-free MultiQuote caller — is treated as invalid here.
//
// Relative imports (not "@/…") so this module and its test resolve under the vitest config
// (which has no "@/" alias). The delegated modules are pure (no server / Supabase / next),
// so this is safe to use inside the "use client" builder.

import {
  deriveNewQuoteDuration,
  deriveVersionDuration,
  type QuoteDurationInput,
  type QuoteDurationSourceRow,
} from "../../lib/quote/persistDuration";
import { DurationError, type TourDurationSource, type DurationNotice } from "../../lib/quote/duration";

export interface BuilderDurationState {
  startDate: string;
  program: unknown;             // current builder programme (ProgramDay[]) — the source of truth
  stays: unknown;               // current builder stays — hotel coverage only, never defines duration
  templateId?: string | null;
  /** Server-verified Constructor import context ("constructor") so the builder's provenance
   *  matches B1.3 persistence. Only affects the new-quote path; ignored when a source row exists. */
  origin?: "constructor" | null;
  /** The immutable source row when editing an existing version; null for new / template. */
  source?: QuoteDurationSourceRow | null;
}

export type BuilderDuration =
  | {
      ok: true;
      startDate: string | null;
      endDate: string | null;
      nights: number;
      source: TourDurationSource;
      preservedLegacy: boolean;   // true ⇒ dates are the preserved legacy no-op, not programme-derived
      notices: DurationNotice[];
    }
  | { ok: false; code: "invalid_duration"; message: string };

const INVALID_MESSAGE =
  "A quotation needs a programme of at least 2 days (≥ 1 night). Day tours aren't supported yet.";

/**
 * The builder's single current duration decision — identical to what B1.3 will persist.
 * `source` present ⇒ editing an existing version (deriveVersionDuration: legacy no-op
 * preservation + modern programme authority); absent ⇒ new/template (deriveNewQuoteDuration).
 * Render-safe: the DurationError thrown for a 1-day authoritative programme is caught and
 * surfaced as `invalid_duration` instead of throwing during render.
 */
export function builderDurationDecision(state: BuilderDurationState): BuilderDuration {
  const snapshot = { startDate: state.startDate, program: state.program, stays: state.stays };
  const input: QuoteDurationInput = { startDate: state.startDate, snapshot, templateId: state.templateId ?? null, origin: state.origin ?? null };
  try {
    const decision = state.source
      ? deriveVersionDuration(input, state.source)
      : deriveNewQuoteDuration(input);
    if (decision.tourDuration === null) {
      // No-programme passthrough — valid only for the MultiQuote caller, never for this builder.
      return { ok: false, code: "invalid_duration", message: INVALID_MESSAGE };
    }
    return {
      ok: true,
      startDate: decision.startDate,
      endDate: decision.endDate,
      nights: decision.tourDuration.nights,
      source: decision.tourDuration.source,
      preservedLegacy: decision.tourDuration.source === "legacy",
      notices: decision.notices,
    };
  } catch (e) {
    if (e instanceof DurationError) return { ok: false, code: "invalid_duration", message: INVALID_MESSAGE };
    throw e;
  }
}

/**
 * Advisory notices the builder surfaces (per B1.1): long duration + programme/date mismatch,
 * and — DR-A — accommodation that claims MORE nights than the programme allows.
 *
 * WHY `hotels_over` AND NOT `hotels_under`. Before DR-A the draft programme was frozen at mount,
 * so programme and stays drifted apart silently and constantly; the signal would have been noise.
 * Now the draft FOLLOWS the stays until the operator writes a programme of their own, so while
 * they are drafting the two agree by construction and neither notice fires. Divergence therefore
 * means something specific: the operator owns the programme AND the stays have since moved past
 * it. `hotels_over` is the half of that which is an actual inconsistency — hotel nights that the
 * tour has no room for — and the analyzer already rates it `warning`. `hotels_under` is rated
 * `info` for good reason: covering 3 of 5 nights is an ordinary, correct quote whose remaining
 * nights are non-hotel accommodation, and promoting it here would put a warning on almost every
 * quotation in progress. Surfacing noise is how a real warning stops being read.
 */
export function builderDurationWarnings(notices: DurationNotice[]): DurationNotice[] {
  return notices.filter(
    (n) => n.code === "long_duration" || n.code === "programme_days_mismatch" || n.code === "hotels_over",
  );
}
