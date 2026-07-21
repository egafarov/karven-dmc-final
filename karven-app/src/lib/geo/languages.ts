// S1 / LEG-001 — pure language search & resolution over the generated ISO 639-1
// reference (languagesData.ts, provenance in its header; identical to the 0069 DB seed).
// Controlled multi-select: persistence is ALWAYS a set of ISO 639-1 codes — free text
// never reaches storage, so `ENG` / `English` / `English language` can never coexist.
import { LANGUAGES, type LanguageRef } from "./languagesData";
import { geoNormalize } from "./normalize";

export type { LanguageRef };
export { LANGUAGES };

const byCode = new Map<string, LanguageRef>(LANGUAGES.map((l) => [l.code, l]));
const byAlias = new Map<string, LanguageRef>();
for (const l of LANGUAGES) for (const a of l.aliases) byAlias.set(a, l); // globally unique

/** Exact ISO 639-1 lookup (case-insensitive). Unknown → null. */
export function getLanguage(code: string | null | undefined): LanguageRef | null {
  if (!code) return null;
  return byCode.get(String(code).trim().toLowerCase()) ?? null;
}

export function isValidLanguageCode(code: string | null | undefined): boolean {
  return getLanguage(code) !== null;
}

/** Display name for a stored code ("en" → "English"); falls back to the raw code. */
export function languageName(code: string | null | undefined): string {
  return getLanguage(code)?.name ?? (code ? String(code) : "");
}

/** EXACT normalized resolution (code / canonical name / approved alias) — the same
 *  deterministic rule the 0069 languages backfill uses. Unknown → null. */
export function resolveLanguage(input: string | null | undefined): LanguageRef | null {
  const n = geoNormalize(input);
  if (!n) return null;
  return byAlias.get(n) ?? null;
}

/** Trim + lowercase + de-duplicate + drop unknown codes; stable sorted result.
 *  The single client/server pre-validation path for partner language sets. */
export function normalizeLanguageCodes(codes: readonly (string | null | undefined)[] | null | undefined): string[] {
  const out = new Set<string>();
  for (const c of codes ?? []) {
    const l = getLanguage(c ?? null);
    if (l) out.add(l.code);
  }
  return [...out].sort();
}

/** Ranked search for the multi-select. Deterministic (rank, then name). Empty → []. */
export function searchLanguages(query: string, limit = 12): LanguageRef[] {
  const n = geoNormalize(query);
  if (!n) return [];
  const ranked: { rank: number; l: LanguageRef }[] = [];
  for (const l of LANGUAGES) {
    let rank: number | null = null;
    if (geoNormalize(l.code) === n || l.aliases.includes(n)) rank = 0;
    else if (geoNormalize(l.name).startsWith(n)) rank = 1;
    else if (l.aliases.some((a) => a.startsWith(n))) rank = 2;
    else if (n.length >= 3 && l.aliases.some((a) => a.includes(n))) rank = 3;
    if (rank !== null) ranked.push({ rank, l });
  }
  ranked.sort((x, y) => x.rank - y.rank || x.l.name.localeCompare(y.l.name, "en"));
  return ranked.slice(0, Math.max(0, limit)).map((r) => r.l);
}
