// S1 / LEG-001 — client-side geo normalizer, used ONLY for search & matching in the UI
// and pure libs. The DATABASE normalizer (private.geo_normalize, migration 0069) is the
// authority for STORED normalized names; it folds ASCII-only ([^A-Za-z0-9] removed,
// uppercased). This TS variant additionally strips diacritics via NFD — exactly the rule
// the seed generator used to pre-normalize country/language aliases — so typing "Aland"
// finds "Åland Islands". Divergence on exotic characters can only make client search
// MORE permissive; persistence always goes through codes validated against the reference.
export function geoNormalize(s: string | null | undefined): string {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}
