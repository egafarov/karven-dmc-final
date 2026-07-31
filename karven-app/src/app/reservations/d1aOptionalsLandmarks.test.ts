/**
 * D1-A - OPTIONAL TOURS & LANDMARKS, current-version foundation.
 *
 * What this slice is: a catalogue picker for a reservation's optionals, plus the money feedback
 * that block never had. What it is NOT: a guide-commission engine, and not a new "ticket" concept.
 * It adds no migration - every table it reads already existed.
 *
 * These are STRUCTURAL guards. They read the sources as text, the way the CC-26 and Pack A guards
 * do, because what is being protected is a property of the code's shape: which wrapper a money
 * write goes through, what the operator reads when the answer is lost, and which columns are
 * allowed to leave the server at all. A behaviour test cannot see any of those three.
 *
 * The arithmetic of a pick is tested separately and properly in lib/reservation/optionalPick.test.ts.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const readMig = (f: string) => readFileSync(join(process.cwd(), "supabase", "migrations", f), "utf8");

const ui = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
const page = read("app", "reservations", "[id]", "page.tsx");
const actions = read("app", "reservations", "optionalActions.ts");
const pick = read("lib", "reservation", "optionalPick.ts");

/** Read an exported string constant out of the client SOURCE instead of importing it: the client
 *  is a "use client" module pulling in server actions and the Next runtime, and importing it here
 *  to reach three sentences would drag that whole graph into vitest. Same helper as CC-26. */
function uiConst(name: string): string {
  const m = ui.match(new RegExp(`export const ${name}\\s*=\\s*\\n?\\s*"([^"]+)";`));
  expect(m, `${name} must be exported from ReservationDetailClient`).toBeTruthy();
  return m![1];
}

describe("D1-A - optionals & landmarks foundation", () => {
  it("adds no migration: every table it reads was already created by an existing one", () => {
    // The whole slice rests on this. optional_tour is the per-reservation row; optional_catalog and
    // optional_catalog_cost are the reusable list and its cost lines; landmark is the entrance-fee
    // list. If a future edit here needs a column none of these has, that is a schema decision for
    // the owner - not something to slip into an app slice.
    expect(readMig("0027_optional_tour.sql")).toContain("create table if not exists public.optional_tour (");
    expect(readMig("0047_optionals_extra_catalogues.sql")).toContain("create table if not exists public.optional_catalog (");
    expect(readMig("0047_optionals_extra_catalogues.sql")).toContain("create table if not exists public.optional_catalog_cost (");
    expect(readMig("0041_landmark_catalogue.sql")).toContain("create table if not exists public.landmark (");
  });

  it("picking fills the form and writes nothing", () => {
    // The operator must be able to browse the catalogue without committing anything. If applyPick
    // ever saved directly, a mis-click would put a priced line into a live reservation's P&L.
    const body = ui.slice(ui.indexOf("function applyPick("), ui.indexOf("const optField"));
    expect(body.length, "applyPick must be found, and before optField").toBeGreaterThan(50);
    for (const forbidden of ["addOptional", "updateOptional", "deleteOptional", "await ", "wrapMoney"])
      expect(body, `applyPick must not contain "${forbidden}" - a pick is not a save`).not.toContain(forbidden);
    // ...and the screen has to say so, in the words the operator reads before pressing anything.
    expect(ui).toContain("Nothing is saved until you press");
    expect(ui).toContain("the catalogue is a starting point, not a decision");
  });

  it("every optional write goes through the MONEY wrapper, never the plain one", () => {
    // These three rows feed the operational P&L. The plain `wrap` reads any unrecognised error as a
    // confident failure and prints the raw database text; on a lost answer that tells the operator
    // "it failed" for something that may well have been written, and they add the optional twice.
    expect(ui).toContain("}, UNCONFIRMED_OPTIONAL_ADD);");
    expect(ui).toContain("wrapMoney(() => updateOptional(id, r.id, patch), UNCONFIRMED_OPTIONAL_EDIT, true);");
    expect(ui).toContain("() => deleteOptional(o.id, r.id), UNCONFIRMED_OPTIONAL_DELETE)");
    for (const regression of [
      "wrap(async () => { await addOptional",
      "wrap(() => updateOptional",
      "wrap(() => deleteOptional",
      "confirmWrap(`Remove the optional",
    ]) expect(ui, `${regression} would put a money write back on the hold wrapper`).not.toContain(regression);
  });

  it("no optional save may claim that nothing was written", () => {
    // 2026-07-30 owner addendum. The production smoke could NOT get a thrown-Error refusal marker
    // to the browser: the delete click sent no server-action request at all, no banner appeared,
    // and the renderer froze. So a red "Nothing was written." on this block would be a promise
    // nobody has ever seen kept, on the one screen where believing it costs money.
    //
    // optionalActions.ts throws UNMARKED errors, so classifySaveError calls every failure here
    // UNCONFIRMED and the block is amber-by-construction - it cannot go red even if it wanted to.
    // If markers are ever added there, this test fails on purpose: re-read that addendum and prove
    // the marker reaches a real browser BEFORE letting this block promise anything.
    expect(actions, "the refusal marker is unproven in production - do not mark these yet").not.toContain("KARVEN_REFUSED");
    for (const name of ["UNCONFIRMED_OPTIONAL_ADD", "UNCONFIRMED_OPTIONAL_EDIT", "UNCONFIRMED_OPTIONAL_DELETE"]) {
      const s = uiConst(name).toLowerCase();
      expect(s, `${name}: must never claim nothing was written`).not.toContain("nothing was");
      expect(s, `${name}: must say plainly that the save is not confirmed`).toMatch(/may already|may not be/);
    }
  });

  it("the page sends the catalogue, active-only, without naming the supplier behind it", () => {
    // Active-only matches what the constructor and quote pages already do: a retired catalogue
    // entry must not be pickable on a live reservation.
    const optSel = page.slice(page.indexOf('supabase.from("optional_catalog")'), page.indexOf('supabase.from("landmark")'));
    expect(optSel.length, "the optional_catalog query must come before the landmark query").toBeGreaterThan(50);
    expect(optSel).toContain('.eq("active", true)');
    const lmSel = page.slice(page.indexOf('supabase.from("landmark")'));
    expect(lmSel.slice(0, 400)).toContain('.eq("active", true)');

    // The cost rows carry the AMOUNTS a prefill needs and nothing that names a third party. The
    // reservation screen opens for every role, and its props are serialised into the browser, so a
    // column fetched "just in case" is a column published to everyone who can open a booking.
    // The cost query is no longer in the batch at all - it is keyed on the active catalogue ids
    // (pinned by the review-fix test below). It still must not name a third party.
    const costSel = page.slice(page.indexOf('supabase.from("optional_catalog_cost")'));
    expect(costSel.length, "the cost query must exist").toBeGreaterThan(50);
    expect(costSel.slice(0, 200), "supplier is not rendered anywhere, so it must not be fetched").not.toContain("supplier");
    expect(pick, "the pick type must not describe a column the page does not fetch").not.toContain("supplier?:");
  });

  it("whatever the catalogue could not express is put on the screen, not dropped", () => {
    // This is the honest-P&L rule of the whole slice: a group-basis cost, a cost in another
    // currency, a fixed commission with no price to take it from, an operator commission with no
    // column to live in. Each is left at zero and SAID, so the number the operator sees is either
    // right or visibly incomplete - never quietly wrong.
    expect(ui).toContain("setPickNotes(res.notCarried);");
    expect(ui).toContain("{pickNotes.map((t, i) => <li key={i}>{t}</li>)}");
    const list = ui.slice(ui.indexOf("{pickNotes.length > 0 && ("), ui.indexOf("{pickNotes.map("));
    expect(list, "amber: this warns about money, it does not report an error").toContain("border-amber-300");
    expect(list).toContain("text-amber-800");
    // ...and it is ANNOUNCED, not merely drawn. The container is always mounted and only its
    // content is gated - a live region that appears at the same moment as its first sentence is
    // announced unreliably, which is the one failure mode a money warning cannot afford.
    expect(ui).toContain('<div role="status" aria-live="polite" aria-atomic="true">');
  });

  it("a conversion that DID happen is reported too - apart from the warnings, and not in their colour", () => {
    // A fixed commission of 7.00 on a price of 30.00 becomes 23.33%, which pays 6.999 per person.
    // Tiny per head, real across a season, and invisible unless the conversion is said out loud.
    // It gets its own neutral list: folding "this is fine, and here is the arithmetic" into the
    // amber list is exactly how an operator learns to skim the amber list.
    expect(pick).toContain("converted.push(");
    expect(pick).toContain("converted: string[]");
    expect(ui).toContain("setPickConverted(res.converted);");
    const box = ui.slice(ui.indexOf("{pickConverted.length > 0 && ("), ui.indexOf("{pickConverted.map("));
    expect(box.length, "the converted list must be rendered").toBeGreaterThan(20);
    expect(box, "a conversion that succeeded is not a warning").not.toContain("amber");
    expect(box).toContain("text-slate-700");
  });

  it("an empty catalogue says so, and points at the two pages that fill it", () => {
    // A select whose only entry is "type it in by hand" teaches the operator that the feature is
    // broken. Saying the catalogue is empty, and where to fill it, is the same empty-state pattern
    // the direct-services picker already uses for suppliers and hotels.
    expect(ui).toContain("const catalogueEmpty = optionalCatalog.length === 0 && landmarkCatalog.length === 0;");
    expect(ui).toContain("Nothing to pick from yet");
    expect(ui).toContain('<Link href="/optionals"');
    expect(ui).toContain('<Link href="/landmarks"');
  });

  it("the picker's visible label IS its accessible name", () => {
    // An aria-label REPLACES the visible words rather than adding to them. Voice-control users say
    // what they can see, so a control whose accessible name differs from its label cannot be
    // driven by voice at all (WCAG 2.5.3 Label in Name). The wrapping <label> already names it.
    const start = ui.indexOf("<select value={pickId}");
    expect(start, "the picker select must exist").toBeGreaterThan(0);
    expect(ui.slice(start, start + 200), "the wrapping <label> already names this select").not.toContain("aria-label");
    expect(ui).toContain('<span className="mb-1 block font-semibold uppercase tracking-wide text-slate-500">Fill from the catalogue</span>');
  });

  it("the note that will be saved is shown before it is saved, and both sides cap it the same", () => {
    expect(ui).toContain("This note will be saved with the optional:");
    expect(ui).toContain("note: noteWithWarnings(pickNote, addWarnings) || undefined");
    // If the screen showed 1500 characters and the server stored 1000, the operator would believe
    // they had saved a validity rule that was silently cut in half.
    expect(actions).toContain("cap(input.note, 1000)");
    expect(pick).toContain("const NOTE_MAX = 1000;");
  });
});

describe("D1-A — review fixes", () => {
  it("changing the price or the currency recomputes the pick instead of leaving it stale", () => {
    // Both feed the arithmetic. While these two inputs called setOp directly, the form kept
    // percentages taken from a price that was no longer in the box - the screen showed one number
    // and the saved row paid another.
    expect(ui).toContain('onChange={(e) => repick({ ...op, price_pp: e.target.value }, "price")}');
    expect(ui).toContain('onChange={(e) => repick({ ...op, currency: e.target.value }, "currency")}');
    expect(ui).toContain('function repick(next: typeof op, changed: "price" | "currency")');
    // the recompute goes back to the SAME catalogue row, against what the operator now says
    expect(ui).toContain("res = pickLandmark(l, override)");
    expect(ui).toContain("res = pickCatalogOptional(c, optionalCatalogCosts, override)");
    // Cost/pp follows a CURRENCY change only: which cost lines qualify is a currency question,
    // never a price one. Recomputing it on every price keystroke would erase a hand-typed cost.
    expect(ui).toContain('...(changed === "currency" ? { cost_pp: String(d.cost_pp) } : {})');
    // ...and the pure module genuinely accepts the override rather than the client faking it
    expect(pick).toContain("override: PickOverride = {}");
    expect(pick).toContain("export interface PickOverride");
  });

  it("the warnings survive Add — in the saved note AND on the screen", () => {
    expect(ui).toContain("note: noteWithWarnings(pickNote, addWarnings) || undefined");
    // A successful add must NOT wipe the warnings it has just saved: they are unfinished work.
    const addStart = ui.indexOf("const addOp = () =>");
    expect(addStart, "addOp must exist").toBeGreaterThan(0);
    const addBlock = ui.slice(addStart, ui.indexOf("UNCONFIRMED_OPTIONAL_ADD); };", addStart));
    expect(addBlock.length, "the addOp statement must be found whole").toBeGreaterThan(100);
    expect(addBlock, "a successful add must not wipe the warnings it just saved").not.toContain("clearPickOutput()");
    expect(addBlock).toContain('setAddedFor(addWarnings.length ? addName : "")');
    // ...and the screen says where they now live, so they read as saved rather than as leftovers.
    expect(ui).toContain("Saved in the note of <b>{addedFor}</b>");
    expect(pick).toContain("export function noteWithWarnings(");
  });

  it("country LABELS and ORDERS the picker, and never filters it", () => {
    expect(ui).toContain("sortByCountryRelevance(withCountry(optionalCatalog), props.activeCountryCode)");
    expect(ui).toContain("sortByCountryRelevance(withCountry(landmarkCatalog), props.activeCountryCode)");
    expect(ui).toContain("resolveCatalogCountryCode(row.country)");
    expect(ui).toContain("placeLabel(c.city, c.country_code, c.country)");
    expect(ui).toContain("placeLabel(l.city, l.country_code, l.country)");
    // NO hard filter. A group crossing Azerbaijan and Georgia must still reach the other
    // country's catalogue; ordering is a convenience, hiding a row is a wrong booking.
    for (const banned of [".filter((c) => c.country", ".filter((l) => l.country", "isCrossCountry"])
      expect(ui, `${banned} would hide a cross-border catalogue row`).not.toContain(banned);
    // and both catalogues actually fetch the column the label needs
    expect(page).toContain('supabase.from("optional_catalog").select("id, name, city, country,');
    expect(page).toContain('supabase.from("landmark").select("id, name, city, country,');
  });

  it("the reservation's own country is DERIVED, never invented", () => {
    // `reservation` has no country column (checked across every migration), so the context is
    // spelled out: the lead co-work segment, else a single-country office, else null. A null
    // context leaves the catalogue order exactly as it was.
    expect(page).toContain("const leadSegment = segRows.find((s) => s.is_lead) ?? segRows[0];");
    expect(page).toContain("ownOfficeCountries.length === 1 ? resolveCatalogCountryCode(ownOfficeCountries[0]) : null");
    expect(page).toContain("activeCountryCode={activeCountryCode}");
    // the office's country list is used on the server and NOT shipped to the browser
    expect(page).toContain("offices={officeRows.map((o) => ({ id: o.id, code: o.code, name: o.name }))}");
  });

  it("catalogue cost rows are read BY KEY, not tenant-wide, on every reservation open", () => {
    // The first version read every optional_catalog_cost row in the tenant on every detail load,
    // for rows the picker could never reach. `optional_id` is indexed (0047), so this is a keyed
    // read - and no read at all when there is no catalogue to pick from.
    expect(page).toContain("const activeOptionalIds = (optionalCatalog ?? []).map((c) => c.id as string);");
    expect(page).toContain('.in("optional_id", activeOptionalIds)');
    expect(page).toContain("const optionalCostRes = activeOptionalIds.length");
    expect(page, "an unbounded tenant-wide cost read must not come back")
      .not.toContain('supabase.from("optional_catalog_cost").select("optional_id, label, basis, amount, currency"),');
  });

  it("still amber-by-construction: the review fixes added no red refusal path", () => {
    // The production marker gate came back INCONCLUSIVE, so nothing added here may promise the
    // operator a red "nothing was written" that has never been observed reaching a browser.
    expect(actions, "the refusal marker is still unproven in production").not.toContain("KARVEN_REFUSED");
    expect(ui).toContain("}, UNCONFIRMED_OPTIONAL_ADD); };");
    for (const name of ["UNCONFIRMED_OPTIONAL_ADD", "UNCONFIRMED_OPTIONAL_EDIT", "UNCONFIRMED_OPTIONAL_DELETE"])
      expect(uiConst(name).toLowerCase(), `${name} must never claim nothing was written`).not.toContain("nothing was");
  });
});
