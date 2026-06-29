// Partner commercial helpers — PURE, no DB. Tested in terms.test.ts.

export const TIERS = ["strategic", "regular", "occasional", "test"] as const;
export type Tier = (typeof TIERS)[number];
export const PARTNER_STATUSES = ["active", "prospective", "dormant", "blocked"] as const;
export type PartnerStatus = (typeof PARTNER_STATUSES)[number];
export const CONTACT_ROLES = ["reservations", "operations", "accounting", "management", "sales", "other"] as const;
export type ContactRole = (typeof CONTACT_ROLES)[number];
export const CHANNELS = ["email", "whatsapp", "phone", "telegram"] as const;
export type Channel = (typeof CHANNELS)[number];

const round2 = (x: number) => Math.round((x + Number.EPSILON) * 100) / 100;

/** Suggest a unique 3-letter partner code from the name (A–Z only), avoiding collisions. */
export function suggestPartnerCode(name: string, existing: string[] = []): string {
  const letters = (name || "").replace(/[^a-zA-Z]/g, "").toUpperCase();
  const base = (letters.slice(0, 3) || "PRT").padEnd(3, "X");
  const taken = new Set(existing.map((c) => c.toUpperCase()));
  if (!taken.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const cand = `${base}${i}`;
    if (!taken.has(cand)) return cand;
  }
  return `${base}${Date.now()}`;
}

export interface CommissionResult { commission: number; net: number }
/** Split a gross selling amount into partner commission and our net. pct clamped to [0,100]. */
export function applyCommission(gross: number, pct: number): CommissionResult {
  const p = Math.min(100, Math.max(0, pct || 0));
  const commission = round2((gross * p) / 100);
  return { commission, net: round2(gross - commission) };
}

export interface CreditResult { over: boolean; available: number | null; unlimited: boolean }
/** Credit check. limit <= 0 (or null) means no limit. */
export function creditCheck(limit: number | null, outstanding: number, add: number): CreditResult {
  if (limit == null || limit <= 0) return { over: false, available: null, unlimited: true };
  const projected = (outstanding || 0) + (add || 0);
  return { over: projected > limit, available: round2(limit - (outstanding || 0)), unlimited: false };
}
