// Spec Pack S2 — Catalog country scoping (PURE helpers; no DB, no React).
//
// Country becomes a CONTROLLED alpha-2 code on the catalogs (the 0077 `country_code`
// column, FK -> public.country, the 0069 reference). This module is the app-layer
// counterpart of that column: it validates/normalizes codes, resolves legacy free-text via
// the SAME deterministic rule as the migration backfill (lib/geo resolveCountry ==
// private.geo_normalize + country.aliases), and provides the SOFT relevance sort.
//
// INVARIANT: scoping is ORDERING ONLY. Nothing here ever removes a row — a cross-country
// or cross-office supplier always stays present and selectable. Hard filtering by country
// is intentionally NOT provided.
import { COUNTRIES, isValidCountryCode, countryName, resolveCountry } from "../geo/countries";

export { COUNTRIES, isValidCountryCode, countryName };

/** Optional catalog country: normalise a stored/typed code to a valid alpha-2, else null.
 *  (Catalog country is OPTIONAL — unlike the required partner.country_code.) */
export function normalizeCatalogCountryCode(code: string | null | undefined): string | null {
  if (!code) return null;
  const up = String(code).trim().toUpperCase();
  return isValidCountryCode(up) ? up : null;
}

/** Deterministic free-text -> code (mirror of the 0077/0069 backfill). Unknown -> null,
 *  never guessed. Used to pre-seed the picker from a legacy free-text `country` value. */
export function resolveCatalogCountryCode(freeText: string | null | undefined): string | null {
  return resolveCountry(freeText)?.code ?? null;
}

/** Display label for a stored code ("AZ" -> "Azerbaijan"); "" when unset. */
export function catalogCountryLabel(code: string | null | undefined): string {
  return code ? countryName(code) : "";
}

export interface HasCountry {
  country_code?: string | null;
}

/** SOFT relevance ordering: rows whose country_code === activeCode float to the top; every
 *  other row keeps its incoming relative order (STABLE partition). Nothing is dropped, so
 *  cross-country rows stay fully present/selectable. Null/invalid activeCode -> unchanged. */
export function sortByCountryRelevance<T extends HasCountry>(
  items: readonly T[],
  activeCode: string | null | undefined,
): T[] {
  const active = normalizeCatalogCountryCode(activeCode);
  const arr = items.slice();
  if (!active) return arr;
  const same: T[] = [];
  const rest: T[] = [];
  for (const it of arr) {
    if (normalizeCatalogCountryCode(it.country_code) === active) same.push(it);
    else rest.push(it);
  }
  return [...same, ...rest];
}

/** True when a row belongs to a DIFFERENT country than the active context (for a subtle
 *  "other country" hint). Unset row country or unset active context -> false. */
export function isCrossCountry(item: HasCountry, activeCode: string | null | undefined): boolean {
  const active = normalizeCatalogCountryCode(activeCode);
  const row = normalizeCatalogCountryCode(item.country_code);
  return !!active && !!row && active !== row;
}

/** Distinct countries actually present in a catalog set, sorted by name — for a country
 *  FILTER dropdown (the filter is a view aid; it never changes what may be selected). */
export function presentCountries<T extends HasCountry>(items: readonly T[]): { code: string; name: string }[] {
  const codes = new Set<string>();
  for (const it of items) {
    const c = normalizeCatalogCountryCode(it.country_code);
    if (c) codes.add(c);
  }
  return [...codes]
    .map((code) => ({ code, name: countryName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
}
