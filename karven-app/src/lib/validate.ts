// Server-side input validation helpers — PURE, no DB. Tested in validate.test.ts.

/** Non-negative number from any input (NaN/negatives → 0). For amounts, rooms, pax, days. */
export const nonNeg = (x: unknown): number => { const n = Number(x); return Number.isFinite(n) && n > 0 ? n : 0; };

/** Percentage clamped to 0..100. */
export const clampPct = (x: unknown): number => { const n = Number(x); return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0; };

/** Trim + cap a free-text string to n chars (default 1000). */
export const cap = (s: unknown, n = 1000): string => String(s ?? "").trim().slice(0, n);

/** Sale currency must be USD or EUR (default USD). Cost currencies are free-form. */
export const saleCcy = (x: unknown): "USD" | "EUR" => (String(x).toUpperCase() === "EUR" ? "EUR" : "USD");

/** Keep a value only if it is in the allowed set, else fall back. */
export const oneOf = <T extends string>(x: unknown, allowed: readonly T[], fallback: T): T =>
  (allowed as readonly string[]).includes(String(x)) ? (String(x) as T) : fallback;
