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
    // The cost columns now ride INSIDE the catalogue query as an embed. They still must not name
    // a third party: the embed lists exactly the columns a prefill needs and no more.
    const costSel = page.slice(page.indexOf("optional_catalog_cost(optional_id"));
    expect(costSel.length, "the embedded cost select must exist").toBeGreaterThan(50);
    expect(costSel.slice(0, 90), "supplier is not rendered anywhere, so it must not be fetched").not.toContain("supplier");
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
    expect(ui).toContain('if (changed === "currency" && !touched.cost_pp) derived.cost_pp = String(d.cost_pp);');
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

  it("catalogue cost rows ride along INSIDE their catalogue row, in one query", () => {
    // Three shapes, each wrong in its own way: a tenant-wide read of every cost row on every
    // detail load; then a keyed `?in=(...)` whose URL grows with the catalogue until something in
    // front of the database truncates it and the costs come back short - which reads exactly like
    // "this optional has no costs" and overstates its margin. The embed has neither problem and
    // costs no extra round trip. RLS still applies to the embedded table.
    expect(page).toContain("optional_catalog_cost(optional_id, label, basis, amount, currency)");
    expect(page).toContain("catalogRows.flatMap((row) => row.optional_catalog_cost ?? [])");
    for (const gone of [').in("optional_id"', "activeOptionalIds", 'supabase.from("optional_catalog_cost")'])
      expect(page, `${gone} would bring back a second, unbounded cost read`).not.toContain(gone);
    // and the nested copy is not serialised to the browser alongside the flattened one
    expect(page).toContain("delete flat.optional_catalog_cost;");
  });

  it("a FAILED catalogue read is never shown as an empty catalogue", () => {
    // "there is nothing to pick" and "we could not find out what there is" are different facts.
    // Collapsing them hands the operator a picker whose costs are quietly missing, and a prefill
    // with absent costs overstates every margin it fills in.
    expect(page).toContain("{ data: optionalCatalog, error: optionalCatalogError }");
    expect(page).toContain("{ data: landmarks, error: landmarkError }");
    expect(page).toContain("const catalogUnavailable = !!optionalCatalogError || !!landmarkError;");
    expect(page).toContain("optionalCatalog={catalogUnavailable ? [] : optionalCatalogRows}");
    expect(page).toContain("optionalCatalogCosts={catalogUnavailable ? [] : optionalCatalogCosts}");
    expect(page).toContain("catalogUnavailable={catalogUnavailable}");
    // ...and the screen says WHICH of the two it is, instead of inviting the operator to go and
    // fill in a catalogue that may well be full already.
    expect(ui).toContain("The catalogue could not be read just now");
    expect(ui).toContain("not</b> the same as an empty catalogue");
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

describe("D1-A — blocker fixes", () => {
  it("a hand edit with NO pick active clears what the previous pick left behind", () => {
    // THE BLOCKER. After a picked optional is added its warnings deliberately stay on screen, so
    // the next optional — typed by hand — inherited them and saved one row's warning onto another.
    // Two halves to the fix: only a LIVE pick may contribute warnings, and any hand edit with no
    // pick active drops what is left over so the screen and the save agree.
    expect(ui).toContain("const addWarnings = pickId ? pickNotes : [];");
    expect(ui).toContain("function editOp(patch: Partial<typeof op>)");
    const editBody = ui.slice(ui.indexOf("function editOp(patch: Partial<typeof op>)"), ui.indexOf("function editOpDerived("));
    expect(editBody.length, "editOp must come before editOpDerived").toBeGreaterThan(40);
    expect(editBody).toContain("if (!pickId) clearPickOutput();");
    // every plain field of the add row goes through it rather than calling setOp directly
    for (const field of ["name", "channel", "min_pax", "pax"])
      expect(ui, `${field} must go through editOp`).not.toContain(`onChange={(e) => setOp({ ...op, ${field}: e.target.value })}`);
    // ...and the price/currency path clears it too when no pick is active
    expect(ui).toContain('if (!pickId) { setOp(next); clearPickOutput(); return; }');
  });

  it("a hand-edited derived field is never recomputed over", () => {
    // Cost/pp, Guide% and TL% are what a pick DERIVES. The moment a human types one it is theirs:
    // a later price or currency correction must recompute AROUND it, not replace their number.
    expect(ui).toContain('function editOpDerived(field: "cost_pp" | "guide_pct" | "tl_pct", value: string)');
    expect(ui).toContain("setTouched((prev) => ({ ...prev, [field]: true }));");
    expect(ui).toContain("if (!touched.guide_pct) derived.guide_pct = String(d.guide_pct);");
    expect(ui).toContain("if (!touched.tl_pct) derived.tl_pct = String(d.tl_pct);");
    expect(ui).toContain('if (changed === "currency" && !touched.cost_pp) derived.cost_pp = String(d.cost_pp);');
    // the three derived inputs actually use it...
    for (const field of ["cost_pp", "guide_pct", "tl_pct"])
      expect(ui, `${field} must be marked as the operator's when typed`).toContain(`editOpDerived("${field}", e.target.value)`);
    // ...and a NEW pick takes charge of the whole row again
    expect(ui).toContain("setTouched({});");
  });
});

describe("D1-B invariant — the saved note is INTERNAL and must never reach a document", () => {
  // optional_tour.note now carries the operator's unfinished-work warnings ("this catalogue cost
  // is for the whole group, divide it yourself"). Those are OUR working notes, not the partner's,
  // and they sit next to cost figures. D1-B will put optionals on documents; this is the guard
  // rail it must not quietly step over.
  //
  // THE INVARIANT: never render optional_tour.note on a partner-facing surface.
  const DOCUMENT_SURFACES: string[][] = [
    ["app", "reservations", "[id]", "voucher", "page.tsx"],
    ["app", "reservations", "[id]", "final-itinerary", "page.tsx"],
    ["app", "reservations", "[id]", "rooming-list", "page.tsx"],
    ["app", "reservations", "[id]", "guide-sheet", "page.tsx"],
    ["app", "quotations", "[id]", "sales-itinerary", "page.tsx"],
  ];

  it("no document surface reads optional_tour at all", () => {
    for (const parts of DOCUMENT_SURFACES) {
      const src = read(...parts);
      expect(
        src.length,
        `${parts.join("/")} must exist — if a document route is renamed, this list has to follow it`,
      ).toBeGreaterThan(0);
      expect(src, `${parts.join("/")} must not read optional_tour: its note is internal`).not.toContain("optional_tour");
    }
  });

  it("and no document surface pulls in the optionals pick module", () => {
    for (const parts of DOCUMENT_SURFACES) {
      const src = read(...parts);
      for (const banned of ["optionalPick", "noteWithWarnings", "UNCONFIRMED_OPTIONAL"])
        expect(src, `${parts.join("/")} must not import ${banned}`).not.toContain(banned);
    }
  });
});
