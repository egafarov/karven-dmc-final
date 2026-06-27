// Money is ALWAYS stored as integer MINOR units (e.g. cents) to avoid floating-point errors.
// This is the foundation of the financial "rules brain". Never use raw floats for money.
export type Minor = number; // integer minor units

export function toMinor(major: number): Minor {
  return Math.round(major * 100);
}
export function fromMinor(minor: Minor): number {
  return minor / 100;
}
export function addMinor(...vals: Minor[]): Minor {
  return vals.reduce((a, b) => a + b, 0);
}
/** Markup-on-cost: returns the markup amount (minor units), rounded to nearest minor unit. */
export function pctOf(minor: Minor, pct: number): Minor {
  return Math.round(minor * (pct / 100));
}
export function formatMoney(minor: Minor, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(fromMinor(minor));
}
