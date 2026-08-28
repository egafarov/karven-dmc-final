// MC-1 — WHICH HOTEL, AND WHERE IT IS. Pure, import-free.
//
// THE DEFECT THIS EXISTS FOR. /quote's hotel picker printed the supplier NAME and nothing else,
// and `+ Add stay` DEFAULTED to `props.hotels[0]` — the first row of a list the server orders by
// name. For an admin, who sees the tenant tenant-wide, that first row can be a hotel in another
// country: production holds `Episode Tbilisi 4*` (city Tbilisi, GEL, office GE) alongside the Baku
// catalogue. Nothing on screen said so, so a Georgian hotel could be priced into an Azerbaijani
// itinerary in silence. The city and the country were already fetched — the picker simply never
// showed them.
//
// THAT DEFAULT IS GONE (QUOTEADDSTAY01): `+ Add stay` now creates a blank MANUAL row and the
// operator picks. This module is not obsolete because of it — the opposite. Nothing is chosen
// for the operator any more, so the label is the whole of what makes their choice informed.
//
// WHAT THIS DOES NOT DO. It does not change which hotels exist, which are visible (that is RLS and
// only RLS), what the server asks for, or what is saved. A label is a label and a filter is a view
// aid; both are erased before anything reaches the snapshot.
//
// IMPORT-FREE ON PURPOSE, and not merely for tidiness: vitest here has no `@/` path alias, and
// QuoteClient.tsx imports several dozen `@/...` modules, so a helper living inside it could not be
// EXECUTED in a test at all — only string-matched. These three functions are run for real.

/** Only the fields a label or a search needs. Deliberately loose: the picker's rows come straight
 *  from `supplier`, where city and country are nullable and, today, often null. */
export interface HotelPlace {
  readonly name?: string | null;
  readonly city?: string | null;
  readonly country?: string | null;
}

const clean = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/**
 * `Name — City, Country`, degrading honestly:
 *   · city and country  → "Episode Tbilisi 4* — Tbilisi, Georgia"
 *   · city only         → "Episode Tbilisi 4* — Tbilisi"
 *   · country only      → "Episode Tbilisi 4* — Georgia"
 *   · neither           → "Episode Tbilisi 4*"
 *
 * The country-only case is not in the slice's list of three, and it is included deliberately: the
 * whole point is to stop a silent wrong-country pick, so throwing away a known country because the
 * city happens to be blank would defeat the exercise. It falls out of the same rule rather than
 * being a special case — the place is simply the non-blank parts, joined.
 *
 * Whitespace-only values count as absent, so a row stored as " " does not render a dangling dash.
 * With no name at all the place is returned alone; with nothing at all, "" — and the caller is
 * expected to fall back to something stable, never to render an empty option.
 */
export function hotelPlaceLabel(h: HotelPlace): string {
  const name = clean(h?.name);
  const place = [clean(h?.city), clean(h?.country)].filter(Boolean).join(", ");
  if (name && place) return `${name} — ${place}`;
  return name || place;
}

/**
 * Does this hotel match what the operator typed?
 *
 * Every whitespace-separated token must appear somewhere in name / city / country, so "tbilisi
 * episode" finds the same row as "episode tbilisi" — word order is not something anybody should
 * have to guess. Case-insensitive. An empty or whitespace-only query matches EVERYTHING, which is
 * what makes "clear the box to get the full list back" true by construction rather than by a
 * separate branch somebody could forget.
 */
export function matchesHotelQuery(h: HotelPlace, query: string): boolean {
  const tokens = clean(query).toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const hay = [clean(h?.name), clean(h?.city), clean(h?.country)].join(" ").toLowerCase();
  return tokens.every((t) => hay.includes(t));
}

/**
 * The rows the picker should show: those matching the query, PLUS the currently selected one even
 * when it does not match.
 *
 * That exception is the whole safety of the feature. A `<select>` whose value is not among its
 * options renders as blank in some browsers and silently snaps to the first option in others —
 * either way an operator who typed a filter after choosing a hotel could lose the choice without
 * touching it. Keeping the selected row pinned makes the filter incapable of changing data.
 *
 * Implemented as ONE predicate over the original array, so the caller's order — the server's
 * `.order("name")` — is preserved exactly and the selected row stays where it always was rather
 * than being appended somewhere new.
 */
export function visibleHotelOptions<T extends HotelPlace & { id: string }>(
  hotels: readonly T[], query: string, selectedId?: string | null,
): T[] {
  return hotels.filter((h) => h.id === selectedId || matchesHotelQuery(h, query));
}
