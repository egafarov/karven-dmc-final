// Landmark working/closed-day helpers — PURE, no DB. Tested in days.test.ts.
// Weekday convention matches JS Date.getDay(): 0=Sun .. 6=Sat. closed_days stores the CLOSED weekdays.

export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const norm = (days: unknown): number[] =>
  Array.isArray(days) ? [...new Set(days.map((d) => Number(d)).filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b) : [];

/** Is the landmark closed on this weekday (0=Sun..6=Sat)? */
export function isClosedOn(closedDays: unknown, weekday: number): boolean {
  return norm(closedDays).includes(Number(weekday));
}

/** Is the landmark closed on this ISO date (yyyy-mm-dd)? Empty/invalid date → false. */
export function isClosedOnDate(closedDays: unknown, isoDate: string | null | undefined): boolean {
  if (!isoDate) return false;
  const d = new Date(isoDate + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return false;
  return isClosedOn(closedDays, d.getUTCDay());
}

/** Human label: "Daily" when never closed, else "Closed: Mon, Tue". */
export function closedDaysLabel(closedDays: unknown): string {
  const c = norm(closedDays);
  return c.length === 0 ? "Daily" : "Closed: " + c.map((d) => WEEKDAYS[d]).join(", ");
}

/** Combo saving = sum of members' individual fees − combo price (never negative-shown as 0). */
export function comboSaving(memberFees: number[], comboPrice: number): number {
  const sum = (memberFees ?? []).reduce((s, f) => s + (Number(f) || 0), 0);
  return Math.max(0, Math.round((sum - (Number(comboPrice) || 0)) * 100) / 100);
}
