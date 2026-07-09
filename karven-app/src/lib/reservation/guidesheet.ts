// Guide Operation Sheet helpers — PURE, no DB. Tested.
// Matches the meal items in the structured programme (reservation snapshot) against the
// restaurant catalogue so the guide sheet can list which restaurants must be CALLED AHEAD
// (with phone + menu), and where.

export type ProgramLite = { items: { cat: string; name: string }[] }[];

export type RestaurantInfo = { name: string; city: string | null; phone: string | null; callAhead: boolean; menus: string[] };

const key = (s: string) => s.trim().toLowerCase();

/** Distinct restaurants that appear as meal items in the programme, call-ahead ones first. */
export function restaurantsInProgramme(program: ProgramLite, byName: Record<string, RestaurantInfo>): RestaurantInfo[] {
  const seen = new Set<string>();
  const out: RestaurantInfo[] = [];
  for (const day of program ?? []) {
    for (const it of day.items ?? []) {
      if (it.cat !== "meal") continue;
      const k = key(it.name);
      if (seen.has(k)) continue;
      const info = byName[k];
      if (!info) continue;
      seen.add(k);
      out.push(info);
    }
  }
  // call-ahead first, then by name
  return out.sort((a, b) => (a.callAhead === b.callAhead ? a.name.localeCompare(b.name) : a.callAhead ? -1 : 1));
}

/* ---- P2-CORE-1 (B3-FIX): guide-sheet group size -------------------------
   Entered travelers → actual → expected → selected tier pax. Returns null when
   the size is genuinely unknown so the sheet shows a placeholder ("PAX TBD")
   instead of "0 pax" (AQA-019 — 0 is not a real group size). */
export function guideSheetPax(
  travelersPax: number,
  r: { actual_pax?: number | null; expected_pax?: number | null; selected_tier_pax?: number | null },
): number | null {
  const n = travelersPax || r.actual_pax || r.expected_pax || r.selected_tier_pax || 0;
  return n > 0 ? n : null;
}
