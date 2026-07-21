// S1 / LEG-001 — pure country search & resolution over the generated ISO 3166-1
// reference (countriesData.ts, provenance in its header; identical to the 0069 DB seed).
// No DB, no React. Search is for the UI; PERSISTENCE always goes through alpha-2 codes
// validated by isValidCountryCode / server actions / the 0069 FK.
import { COUNTRIES, type CountryRef } from "./countriesData";
import { geoNormalize } from "./normalize";

export type { CountryRef };
export { COUNTRIES };

const byCode = new Map<string, CountryRef>(COUNTRIES.map((c) => [c.code, c]));
const byAlias = new Map<string, CountryRef>();
for (const c of COUNTRIES) for (const a of c.aliases) byAlias.set(a, c); // aliases are globally unique

/** Exact alpha-2 lookup (case-insensitive). Unknown → null. */
export function getCountry(code: string | null | undefined): CountryRef | null {
  if (!code) return null;
  return byCode.get(String(code).trim().toUpperCase()) ?? null;
}

/** True only for a seeded ISO 3166-1 alpha-2 code. */
export function isValidCountryCode(code: string | null | undefined): boolean {
  return getCountry(code) !== null;
}

/** Display name for a stored code ("HK" → "Hong Kong"); falls back to the raw code. */
export function countryName(code: string | null | undefined): string {
  return getCountry(code)?.name ?? (code ? String(code) : "");
}

/** EXACT normalized resolution (canonical name / alpha-2 / alpha-3 / approved alias).
 *  Mirrors the deterministic 0069 backfill rule. Unknown/ambiguous-free-text → null. */
export function resolveCountry(input: string | null | undefined): CountryRef | null {
  const n = geoNormalize(input);
  if (!n) return null;
  return byAlias.get(n) ?? null;
}

/** Ranked substring search for the UI select: exact code/alias, then name/alias prefix,
 *  then name/alias substring. Deterministic order (rank, then name). Empty query → []. */
export function searchCountries(query: string, limit = 12): CountryRef[] {
  const n = geoNormalize(query);
  if (!n) return [];
  const ranked: { rank: number; c: CountryRef }[] = [];
  for (const c of COUNTRIES) {
    if (!c.aliases.length) continue;
    let rank: number | null = null;
    if (c.code === n || c.code3 === n || c.aliases.includes(n)) rank = 0;
    else if (geoNormalize(c.name).startsWith(n)) rank = 1;
    else if (c.aliases.some((a) => a.startsWith(n))) rank = 2;
    else if (n.length >= 3 && c.aliases.some((a) => a.includes(n))) rank = 3;
    if (rank !== null) ranked.push({ rank, c });
  }
  ranked.sort((x, y) => x.rank - y.rank || x.c.name.localeCompare(y.c.name, "en"));
  return ranked.slice(0, Math.max(0, limit)).map((r) => r.c);
}
