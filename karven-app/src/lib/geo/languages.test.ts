import { describe, it, expect } from "vitest";
import { LANGUAGES, getLanguage, isValidLanguageCode, languageName, resolveLanguage, searchLanguages, normalizeLanguageCodes } from "./languages";
import { geoNormalize } from "./normalize";

describe("language reference integrity (generated seed mirror)", () => {
  it("full ISO 639-1 set with unique codes and names", () => {
    expect(LANGUAGES.length).toBe(183);
    expect(new Set(LANGUAGES.map((l) => l.code)).size).toBe(183);
    expect(new Set(LANGUAGES.map((l) => l.name)).size).toBe(183);
  });
  it("aliases are globally unique", () => {
    const seen = new Map<string, string>();
    for (const l of LANGUAGES) for (const a of l.aliases) {
      expect(seen.has(a) && seen.get(a) !== l.code, `alias ${a} owned by ${seen.get(a)} and ${l.code}`).toBe(false);
      seen.set(a, l.code);
    }
  });
  it("every language lists its own code and normalized name as aliases", () => {
    for (const l of LANGUAGES) {
      expect(l.aliases).toContain(geoNormalize(l.code));
      expect(l.aliases).toContain(geoNormalize(l.name));
    }
  });
});

describe("alias normalization / duplicate prevention (LEG-001 §23 11-12)", () => {
  it("11: aliases and codes resolve to ONE canonical language", () => {
    expect(resolveLanguage("ENGLISH")?.code).toBe("en"); // real staging legacy value
    expect(resolveLanguage("en")?.code).toBe("en");
    expect(resolveLanguage("English")?.code).toBe("en");
    expect(resolveLanguage("Russian")?.code).toBe("ru");
    expect(resolveLanguage("Turkish")?.code).toBe("tr");
    expect(resolveLanguage("Türkçe")?.code).toBe("tr"); // Latin-script native-name alias
    expect(resolveLanguage("Azerbaijani")?.code).toBe("az");
  });
  it("11b: search finds English from partial forms storage would reject", () => {
    expect(searchLanguages("eng")[0]?.code).toBe("en");
    expect(searchLanguages("engl")[0]?.code).toBe("en");
  });
  it("12: duplicates impossible — set semantics over codes", () => {
    expect(normalizeLanguageCodes(["en", "EN", " en ", "en"])).toEqual(["en"]);
    expect(normalizeLanguageCodes(["ru", "en", "ru"])).toEqual(["en", "ru"]);
  });
  it("unknown/free-text codes are dropped, never stored", () => {
    expect(normalizeLanguageCodes(["ENG", "English language", "xx", null, undefined, ""])).toEqual([]);
    expect(normalizeLanguageCodes(["en", "xx", "tr"])).toEqual(["en", "tr"]);
    expect(isValidLanguageCode("xx")).toBe(false);
    expect(resolveLanguage("Klingon")).toBeNull();
  });
  it("stable sorted output regardless of input order", () => {
    expect(normalizeLanguageCodes(["tr", "az", "ru", "en"])).toEqual(["az", "en", "ru", "tr"]);
  });
  it("languageName maps stored codes for display", () => {
    expect(languageName("en")).toBe("English");
    expect(languageName("zz")).toBe("zz");
    expect(languageName(null)).toBe("");
    expect(getLanguage("EN")?.code).toBe("en"); // case-insensitive lookup
  });
});
