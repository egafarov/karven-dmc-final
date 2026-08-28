// MC-1 — the /quote hotel picker says WHERE the hotel is, and lets you search for it.
//
// WHY THIS SLICE EXISTS, in one sentence: `+ Add stay` DEFAULTED to props.hotels[0] — the first row
// of a list the server orders by NAME — and for an admin, who sees the tenant tenant-wide, that can
// be `Episode Tbilisi 4*` while the picker printed nothing but names. A Georgian hotel could be
// priced into an Azerbaijani itinerary with nothing on screen to contradict it.
//
// THAT DEFAULT IS CLOSED (QUOTEADDSTAY01): `+ Add stay` now creates a blank MANUAL row, so no
// hotel is chosen for anyone. Every pin below still holds — the picker, its labels and its filter
// are unchanged, and they are now the ONLY way a catalogue hotel enters a stay, which makes the
// place labels this file protects more load-bearing than they were, not less.
//
// WHAT IS DELIBERATELY NOT CHANGED, and is pinned below so it cannot drift: which hotels the server
// returns, in what order, and what the snapshot freezes. Visibility is RLS's job and stays RLS's
// job; the filter is erased before anything is saved.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hotelPlaceLabel, matchesHotelQuery, visibleHotelOptions } from "../../lib/quote/hotelPickerLabel";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
const UI = () => RAW("app/quote/QuoteClient.tsx");
const U = () => code(UI());
const PAGE = () => code(RAW("app/quote/page.tsx"));
const HELPER = () => RAW("lib/quote/hotelPickerLabel.ts");

const MANUAL = "__manual__";
/** The production shape, as the page actually selects it. */
const H = (id: string, name: string, city: string | null, country: string | null) =>
  ({ id, name, city, country, currency: "USD", stars: null });
const CATALOGUE = [
  H("az1", "Boulevard Baku 5*", "Baku", "Azerbaijan"),
  H("ge1", "Episode Tbilisi 4*", "Tbilisi", "Georgia"),
  H("az2", "Sheki Palace", "Sheki", "Azerbaijan"),
  // "Grand Plaza" carries its city NOWHERE in its name, and it is here because of a surviving
  // mutant: with only the rows above, deleting `city` from the search haystack still passed every
  // test, because "Episode Tbilisi 4*" and "Boulevard Baku 5*" are findable by NAME alone. A
  // city-search test that a name match can satisfy is not a city-search test.
  H("az3", "Grand Plaza", "Ganja", "Azerbaijan"),
  H("x1", "Nameless Place", null, null),
];

/* ─────────── 1. the label ─────────── */

describe("MC-1 label — a hotel says where it is", () => {
  it("EXECUTED: name + city + country", () => {
    expect(hotelPlaceLabel(H("ge1", "Episode Tbilisi 4*", "Tbilisi", "Georgia")))
      .toBe("Episode Tbilisi 4* — Tbilisi, Georgia");
  });

  it("EXECUTED: name + city, when the country is not recorded", () => {
    expect(hotelPlaceLabel({ name: "Episode Tbilisi 4*", city: "Tbilisi", country: null }))
      .toBe("Episode Tbilisi 4* — Tbilisi");
    expect(hotelPlaceLabel({ name: "Episode Tbilisi 4*", city: "Tbilisi" }))
      .toBe("Episode Tbilisi 4* — Tbilisi");
  });

  it("EXECUTED: name alone, when neither place field is recorded", () => {
    expect(hotelPlaceLabel({ name: "Nameless Place", city: null, country: null })).toBe("Nameless Place");
    expect(hotelPlaceLabel({ name: "Nameless Place" })).toBe("Nameless Place");
  });

  it("EXECUTED: name + COUNTRY when only the country is known", () => {
    // Not one of the three shapes the slice listed, and included on purpose: dropping a known
    // country because the city happens to be blank would defeat the entire point of the change.
    expect(hotelPlaceLabel({ name: "Somewhere Hotel", city: null, country: "Georgia" }))
      .toBe("Somewhere Hotel — Georgia");
  });

  it("EXECUTED: blanks are trimmed, and whitespace-only counts as absent", () => {
    expect(hotelPlaceLabel({ name: "  Episode Tbilisi 4*  ", city: " Tbilisi ", country: "  Georgia " }))
      .toBe("Episode Tbilisi 4* — Tbilisi, Georgia");
    expect(hotelPlaceLabel({ name: "Hotel", city: "   ", country: "" }), "no dangling dash").toBe("Hotel");
    expect(hotelPlaceLabel({ name: "Hotel", city: "", country: "Georgia" })).toBe("Hotel — Georgia");
    expect(hotelPlaceLabel({ name: " ", city: "Baku", country: "" }), "place alone when the name is blank").toBe("Baku");
    expect(hotelPlaceLabel({}), "nothing known at all").toBe("");
    expect(hotelPlaceLabel({ name: 42 as unknown, city: null })).toBe("");
  });

  it("the picker never renders an EMPTY option — it falls back to something stable", () => {
    // hotelPlaceLabel returns "" only when a row carries nothing at all. `?? o` in Sel would not
    // catch that, because "" is present, so the caller must use `||`.
    const u = U();
    expect((u.match(/hotelPlaceLabel\(h\) \|\| h\.id/g) ?? []).length, "both pickers").toBe(2);
    expect(u, "and never the bare name again").not.toContain("props.hotels.map((h) => [h.id, h.name])");
  });
});

/* ─────────── 2. the filter ─────────── */

describe("MC-1 filter — a view aid, and only that", () => {
  const ids = (q: string, sel?: string | null) => visibleHotelOptions(CATALOGUE, q, sel).map((h) => h.id);

  it("EXECUTED: matches by name", () => {
    expect(ids("episode")).toEqual(["ge1"]);
    expect(ids("EPISODE"), "case-insensitive").toEqual(["ge1"]);
    expect(ids("palace")).toEqual(["az2"]);
  });

  it("EXECUTED: matches by city", () => {
    expect(ids("tbilisi")).toEqual(["ge1"]);
    expect(ids("baku")).toEqual(["az1"]);
    // THE non-vacuous one: "Ganja" appears only in the city column, so nothing but a city lookup
    // can find this row. The two above are also satisfied by the name and prove less on their own.
    expect(ids("ganja"), "found by city alone").toEqual(["az3"]);
    expect(CATALOGUE.find((h) => h.id === "az3")!.name.toLowerCase(), "…and the guard stays honest")
      .not.toContain("ganja");
  });

  it("EXECUTED: matches by country", () => {
    expect(ids("georgia")).toEqual(["ge1"]);
    // "Azerbaijan" appears in no name and no city — country lookup or nothing.
    expect(ids("azerbaijan")).toEqual(["az1", "az2", "az3"]);
  });

  it("EXECUTED: word order is not something anybody should have to guess", () => {
    expect(matchesHotelQuery(CATALOGUE[1], "tbilisi episode")).toBe(true);
    expect(matchesHotelQuery(CATALOGUE[1], "episode tbilisi")).toBe(true);
    expect(matchesHotelQuery(CATALOGUE[1], "episode baku"), "every token must hit").toBe(false);
  });

  it("EXECUTED: clearing the box restores the full list", () => {
    expect(ids("georgia")).toEqual(["ge1"]);
    expect(ids(""), "empty").toEqual(["az1", "ge1", "az2", "az3", "x1"]);
    expect(ids("   "), "whitespace-only is empty too").toEqual(["az1", "ge1", "az2", "az3", "x1"]);
    expect(matchesHotelQuery({ name: "x" }, "")).toBe(true);
  });

  it("EXECUTED: a no-match query hides everything EXCEPT the pinned selection", () => {
    expect(ids("zzzznothing")).toEqual([]);
    expect(ids("zzzznothing", "az1"), "the chosen hotel survives").toEqual(["az1"]);
  });

  it("EXECUTED: the server's name order is preserved — the filter never reorders", () => {
    expect(ids("a"), "same relative order as the input array").toEqual(["az1", "ge1", "az2", "az3", "x1"]);
    // …and the pinned selection stays in its original position rather than being appended.
    expect(ids("georgia", "az2")).toEqual(["ge1", "az2"]);
    expect(ids("sheki", "az1")).toEqual(["az1", "az2"]);
  });
});

/* ─────────── 3. THE SAFETY: filtering cannot change data ─────────── */

describe("MC-1 — the selected hotel can never be filtered out from under the operator", () => {
  it("EXECUTED: whatever is typed, the selected id is still an option", () => {
    // A <select> whose value is absent from its options renders blank in some browsers and snaps to
    // the first option in others. Either way the choice would change without anyone touching it.
    for (const q of ["", "zzz", "georgia", "baku", "ganja", "   ", "episode tbilisi", "!!!"])
      for (const sel of ["az1", "ge1", "az2", "az3", "x1"])
        expect(visibleHotelOptions(CATALOGUE, q, sel).map((h) => h.id), `q="${q}" sel=${sel}`).toContain(sel);
  });

  it("EXECUTED: and the option set is otherwise exactly the RLS-visible list", () => {
    // Nothing is ever ADDED by the filter, and with an empty query nothing is removed either.
    const all = CATALOGUE.map((h) => h.id);
    expect(visibleHotelOptions(CATALOGUE, "", null).map((h) => h.id)).toEqual(all);
    expect(visibleHotelOptions(CATALOGUE, "", "ge1").map((h) => h.id)).toEqual(all);
    for (const q of ["a", "z", "baku", ""])
      for (const h of visibleHotelOptions(CATALOGUE, q, "az1"))
        expect(all, "no invented row").toContain(h.id);
  });

  it("EXECUTED: manual / off-catalogue stays LAST and always selectable", () => {
    // The option arrays the two pickers build, assembled here exactly as the JSX does.
    for (const q of ["", "georgia", "zzzznothing"]) {
      const lead = [...visibleHotelOptions(CATALOGUE, q, "az1").map((h) => h.id), MANUAL];
      const alt = [...visibleHotelOptions(CATALOGUE, q, null).map((h) => h.id), MANUAL];
      expect(lead[lead.length - 1], `lead q="${q}"`).toBe(MANUAL);
      expect(alt[alt.length - 1], `alt q="${q}"`).toBe(MANUAL);
      expect(lead.filter((x) => x === MANUAL).length, "exactly once").toBe(1);
    }
  });

  it("the JSX really appends MANUAL after the filtered list, in BOTH pickers", () => {
    const u = U();
    expect(u).toContain("options={[...pickable.map((h) => h.id), MANUAL]}");
    expect(u).toContain("options={[...visibleHotelOptions(props.hotels, q, a.hotelId).map((h) => h.id), MANUAL]}");
    expect(u, "the manual labels are untouched").toContain('[MANUAL]: "— Manual / off-catalogue —"');
    expect(u, "and so is the alternates one").toContain('[MANUAL]: "— typed name —"');
    // The lead picker pins the CURRENT stay's hotel; the alternates picker pins that alternate's.
    expect(u).toContain("const pickable = visibleHotelOptions(props.hotels, q, s.hotelId);");
  });

  it("the filter lives OUTSIDE the snapshot shape, and is spliced with the rows it belongs to", () => {
    const u = U();
    expect(u).toContain("const [hotelQ, setHotelQ] = useState<string[]>([]);");
    // UIStay is what gets frozen. A view aid must not appear in it.
    const uiStay = u.slice(u.indexOf("type UIStay ="), u.indexOf("\n", u.indexOf("type UIStay =")));
    for (const banned of ["hotelQ", "filter", "query"])
      expect(uiStay, `UIStay must not carry ${banned}`).not.toContain(banned);
    // Added and removed with the stay, so a deleted row cannot leave its filter on the next one.
    expect(u).toContain("setHotelQ((p) => p.filter((_, k) => k !== i));");
    expect(u).toContain('setHotelQ((p) => [...p, ""]);');
  });
});

/* ─────────── 4. nothing that matters moved ─────────── */

describe("MC-1 — the query, the snapshot and the price are untouched", () => {
  it("the server query is NOT narrowed, filtered or reordered", () => {
    const p = PAGE();
    expect(p, "byte-for-byte the query that was already there")
      .toContain('supabase.from("supplier").select("id,name,city,country,currency,stars").eq("category", "hotel").order("name"),');
    // No extra server-side narrowing crept in beside it.
    const line = p.split(/\r?\n/).find((l) => l.includes('.from("supplier")')) ?? "";
    expect(line, "no city/country/office filter").not.toMatch(/\.eq\("(city|country|office_id|tenant_id)"/);
    expect(line, "no limit").not.toContain(".limit(");
    expect(line, "no ilike/text search").not.toMatch(/\.(ilike|like|textSearch|filter)\(/);
    expect((line.match(/\.order\(/g) ?? []).length, "still exactly one order").toBe(1);
    expect(p, "no service-role client").not.toMatch(/service_role|serviceRole|createAdminClient/);
  });

  it("the client adds no server call and no visibility widening of its own", () => {
    const u = U();
    expect(u, "the picker filters in the browser, full stop").not.toMatch(/from\("supplier"\)/);
    expect(u).not.toMatch(/service_role|serviceRole|createAdminClient/);
    // The slice must not have reached for country relevance: hotel.country_code is NULL today, so
    // sorting by it would silently do nothing while looking like it worked.
    expect(u, "countryScope must not be imported here").not.toContain("countryScope");
    expect(u).not.toContain("country_code");
  });

  it("the snapshot literals are byte-for-byte what they were", () => {
    const u = U();
    expect(u, "onSave").toContain("        startDate, market, stays, checkIns,");
    expect(u, "onSaveTemplate").toContain("const snapshot = { startDate, market, stays, checkIns, lines, fx, leaders, tiers, overrides, saleCurrency, nights: built.nights, hotelAgg: H, results, countries, halalFriendly, program, ...headerMetaToSnapshotFields(meta), savedAt: new Date().toISOString() };");
    // The filter is a browser-only string and must reach nothing that is saved or priced.
    for (const anchor of ["const snapshot = {", "const apiStays: Stay[] = stays.map("]) {
      let at = u.indexOf(anchor);
      while (at !== -1) {
        expect(u.slice(at, at + 900), `hotelQ must not appear near "${anchor}"`).not.toContain("hotelQ");
        at = u.indexOf(anchor, at + 1);
      }
    }
    expect(u, "what is saved for a stay is unchanged").toContain("hotelId: s.hotelId === MANUAL ? \"\" : s.hotelId,");
  });

  it("pricing, FX and the stay write path are untouched", () => {
    const u = U();
    expect(u).toContain("return buildQuoteHotels(apiStays, { market, ratesByHotel, stopsByHotel });");
    expect(u).toContain("const input: PricingInput = { hotels: built.hotels, lines, combos: DEMO_INPUT.combos, veh, fx, leaders, tiers, childPolicy: DEMO_INPUT.childPolicy, overrides, saleCurrency };");
    // Choosing a CATALOGUE hotel still copies exactly what it copied — name and currency,
    // nothing else. QUOTE-MANUAL-HOTEL-01 added the other half of the same write: choosing
    // Manual clears the name it had copied, so the Name field cannot open holding the hotel
    // the operator just moved away from. The two halves are pinned as ONE string, because the
    // defect was precisely that the else branch did not exist.
    expect(u).toContain('st.hotelId = v; if (v !== MANUAL) { st.hotelName = hotelById[v]?.name ?? ""; st.mCur = hotelById[v]?.currency ?? "USD"; } else { st.hotelName = ""; }');
    expect(u, "the label must never become the saved name")
      .not.toMatch(/st\.hotelName\s*=\s*hotelPlaceLabel/);
  });

  it("manual stay behaviour is unchanged", () => {
    const u = U();
    expect(u).toContain('const MANUAL = "__manual__";');
    expect(u).toContain("const isManual = s.hotelId === MANUAL;");
    expect(u).toContain("const showManual = isManual || s.useManual;");
    expect(u).toContain('manual: s.useManual || s.hotelId === MANUAL ? { cur: s.mCur, single: s.mSingle, suppl: s.mSuppl, exb: s.mExb } : undefined,');
  });

  it("the helper is pure and import-free, and nothing else in the app was touched", () => {
    const h = HELPER();
    for (const banned of ["import ", "use client", "use server", "supabase", "useState", "fetch("])
      expect(h, `hotelPickerLabel must not contain ${banned}`).not.toContain(banned);
    // Holds, reservations, documents and /quote/multi must not have adopted any of this.
    for (const f of [
      "app/reservations/holdActions.ts", "lib/reservation/holdSeedStay.ts", "lib/reservation/holdStay.ts",
      "app/quote/multi/page.tsx",
    ]) {
      let s = "";
      try { s = RAW(f); } catch { s = ""; }
      if (s) expect(code(s), `${f} must not import the picker helper`).not.toContain("hotelPickerLabel");
    }
    expect(code(RAW("app/reservations/holdActions.ts")), "DR-1/DR-2 seeding untouched")
      .toContain("...seedStayDates(snap.checkIns, index, st.nights),");
    expect(code(RAW("lib/reservation/holdStay.ts")), "and the DR-1 ordering rule too")
      .toContain("|| cmpKey(key(a.created_at), key(b.created_at))");
  });

  it("no DDL, no config, no package change came with it", () => {
    for (const f of ["app/quote/QuoteClient.tsx", "app/quote/page.tsx", "lib/quote/hotelPickerLabel.ts"])
      expect(code(RAW(f)), `${f} must not carry DDL`).not.toMatch(/alter table|create table|create policy|drop column/i);
  });
});
