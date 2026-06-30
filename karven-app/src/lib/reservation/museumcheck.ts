// Final-Itinerary museum open-day check — PURE, no DB. Tested.
// Cross-references the structured day-by-day programme (landmark items, captured in the
// reservation snapshot) against the landmark catalogue's weekly closed days, per the actual
// weekday each day falls on. Flags closed-on-that-day landmarks and suggests the nearest day
// the same landmark is open. Weekday convention = JS getUTCDay() (0=Sun..6=Sat).

import { WEEKDAYS, isClosedOn } from "../landmark/days";

const dayUTC = (iso: string) => new Date(iso + "T00:00:00Z");
export function addDays(iso: string, n: number): string {
  const d = dayUTC(iso); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export type ProgramDayLite = { items: { cat: string; name: string }[] };
/** name (lower-cased, trimmed) -> closed weekdays (0=Sun..6=Sat). */
export type ClosedMap = Record<string, number[]>;

export type MuseumWarning = {
  dayIndex: number;        // 0-based day in the programme
  date: string;            // ISO date of that day
  name: string;            // landmark name
  weekday: string;         // e.g. "Mon" — the day it is closed
  suggestDayIndex: number | null;
  suggestDate: string | null;
};

const key = (s: string) => s.trim().toLowerCase();

/** Build warnings for every landmark scheduled on a day it is closed. */
export function museumChecks(program: ProgramDayLite[], closedByName: ClosedMap, startDate: string | null): MuseumWarning[] {
  if (!startDate || !Array.isArray(program)) return [];
  const dates = program.map((_, i) => addDays(startDate, i));
  const weekdayOf = (iso: string) => dayUTC(iso).getUTCDay();

  const out: MuseumWarning[] = [];
  program.forEach((day, i) => {
    const wd = weekdayOf(dates[i]);
    for (const it of day.items ?? []) {
      if (it.cat !== "land") continue;
      const closed = closedByName[key(it.name)];
      if (!closed || !isClosedOn(closed, wd)) continue;

      // nearest other day where it is open
      let best: number | null = null;
      for (let dist = 1; dist < program.length; dist++) {
        for (const j of [i - dist, i + dist]) {
          if (j < 0 || j >= program.length) continue;
          if (!isClosedOn(closed, weekdayOf(dates[j]))) { best = j; break; }
        }
        if (best != null) break;
      }
      out.push({
        dayIndex: i, date: dates[i], name: it.name, weekday: WEEKDAYS[wd],
        suggestDayIndex: best, suggestDate: best != null ? dates[best] : null,
      });
    }
  });
  return out;
}
