// P1-A — tenant production config (tenant_settings.config JSONB) — PURE, no DB.
// Tested in config.test.ts.
//
// A1 scope: fxDefaults only. Later sub-batches extend TenantConfig with
// markupLadder / childPolicy / docRules / numbering — the parser stays tolerant
// so unknown keys are preserved-by-DB and ignored-by-code until implemented.
//
// Rule (D12): EMPTY config = today's behavior — every consumer falls back to its
// current hardcoded default when a config section is absent.

export interface TenantConfig {
  fxDefaults: Record<string, number>; // units per USD, e.g. { USD:1, AZN:1.7 } — pre-fills NEW quotes only
}

export const EMPTY_TENANT_CONFIG: TenantConfig = { fxDefaults: {} };

const CCY_RE = /^[A-Z]{3}$/;

/** Tolerant parse of tenant_settings.config. Junk-safe: bad sections coerce to empty. */
export function parseTenantConfig(raw: unknown): TenantConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { fxDefaults: {} };
  const o = raw as Record<string, unknown>;
  const fxDefaults: Record<string, number> = {};
  if (o.fxDefaults && typeof o.fxDefaults === "object" && !Array.isArray(o.fxDefaults)) {
    for (const [k, v] of Object.entries(o.fxDefaults as Record<string, unknown>)) {
      const ccy = String(k).trim().toUpperCase();
      const rate = Number(v);
      if (CCY_RE.test(ccy) && Number.isFinite(rate) && rate > 0) fxDefaults[ccy] = rate;
    }
  }
  return { fxDefaults };
}

/** FX table for a NEW quote: configured defaults when present, else the caller's
 *  hardcoded fallback (DEMO_INPUT.fx today). Loaded snapshots always win upstream —
 *  this is only consulted when there is no snapshot to reopen. */
export function fxForNewQuote(config: TenantConfig, fallback: Record<string, number>): Record<string, number> {
  const fx = { ...config.fxDefaults };
  if (Object.keys(fx).length === 0) return { ...fallback };
  if (fx.USD !== 1) fx.USD = 1; // USD is the engine's base — always 1
  return fx;
}
