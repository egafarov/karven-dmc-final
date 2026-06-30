// Itinerary-constructor conflict checks — PURE, no DB. Tested in conflicts.test.ts.
// Weekday 0=Sun..6=Sat (matches Date.getUTCDay()).

export interface PlanItem { title: string; type: "museum" | "activity" | "meal" | "transfer"; start_min: number; duration_min: number; fee: number; closed_days: number[] }

export const fmtMin = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;

/** Indices of items whose time ranges overlap each other on the same day. */
export function overlaps(items: PlanItem[]): Set<number> {
  const idx = (items ?? []).map((p, i) => ({ i, a: p.start_min, b: p.start_min + (p.duration_min || 0) })).sort((x, y) => x.a - y.a);
  const bad = new Set<number>();
  for (let k = 1; k < idx.length; k++) if (idx[k].a < idx[k - 1].b) { bad.add(idx[k].i); bad.add(idx[k - 1].i); }
  return bad;
}

/** Live warnings for a day's items on a given weekday. */
export function dayWarnings(items: PlanItem[], weekday: number): string[] {
  const w: string[] = [];
  const bad = overlaps(items);
  if (bad.size) w.push(`⛔ ${bad.size} overlapping block(s) — adjust the times.`);
  for (const p of items ?? []) {
    if ((p.closed_days ?? []).includes(weekday)) w.push(`⛔ ${p.title} is closed on this day — move it to another day.`);
    if (!p.duration_min) w.push(`⚠ ${p.title} has no duration set.`);
    if (p.type !== "transfer" && p.type !== "meal" && !(Number(p.fee) > 0)) w.push(`⚠ ${p.title} has a $0 fee — check the cost before pricing.`);
  }
  if ((items?.length ?? 0) > 7) w.push(`⚠ ${items.length} activities — the day may be too packed.`);
  return [...new Set(w)];
}
