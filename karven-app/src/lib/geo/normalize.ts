// S1 / LEG-001 — the ONE geo normalization algorithm. It is implemented literally
// identically in THREE places and MUST stay in sync (pinned by normalize.test.ts
// vectors and the s1_geo_matrix SQL cross-vector section):
//   1) this module (UI search + pure libs);
//   2) the seed generator (s1-refgen/gen.js) that pre-normalizes reference aliases;
//   3) private.geo_normalize(text) in migration 0069 (IMMUTABLE; drives the STORED
//      generated columns city.name_normalized / city_request.requested_name_normalized,
//      their unique indexes and the City duplicate detection).
// Algorithm: (1) explicit transliteration map for Latin letters that do NOT decompose
// under Unicode normalization (Azerbaijani/Turkish + common European set); (2) NFKD
// decomposition (also folds compatibility ligatures); (3) strip combining marks
// U+0300–U+036F; (4) uppercase; (5) keep [A-Z0-9] only. Non-Latin scripts fold to ""
// by design (canonical names are entered in Latin script) — both sides agree, so no
// false equality is ever implied for unsupported Unicode.
const TRANSLIT: ReadonlyArray<readonly [string, string]> = [
  ["ß", "ss"], ["ẞ", "SS"],
  ["þ", "th"], ["Þ", "TH"],
  ["æ", "ae"], ["Æ", "AE"],
  ["œ", "oe"], ["Œ", "OE"],
  ["ə", "e"],  ["Ə", "E"],
  ["ı", "i"],  ["İ", "I"],
  ["ø", "o"],  ["Ø", "O"],
  ["đ", "d"],  ["Đ", "D"],
  ["ł", "l"],  ["Ł", "L"],
  ["ð", "d"],  ["Ð", "D"],
];

export function geoNormalize(s: string | null | undefined): string {
  let t = String(s ?? "");
  for (const [from, to] of TRANSLIT) t = t.split(from).join(to);
  return t
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}
