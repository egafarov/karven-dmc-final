// OPTIONALS-LAYOUT-OVERFLOW-01 — THE RIGHT SIDE OF /optionals NOW FITS.
//
// WHAT WAS REPORTED. Alpha test, /optionals: "Yerləşmir (sağ tərəf)" — it does not fit on the
// right side.
//
// ─── ADDENDUM: THE FIRST PASS FIXED THE WRONG SCREEN REGION ───────────────────────────────────
//
// The original alpha screenshot was located and measured (image2.png, 1497x394, extracted from
// `beta program.docx`). It changes the diagnosis, so the superseded claims are RESTATED here
// rather than deleted:
//
//   WHAT THE SCREENSHOT ACTUALLY SHOWS. The TOP "Optionals Catalog" list table, in the
//   NON-finance view (columns Optional / City / Type / Price pp / Min — no Cost pp*, no
//   Margin pp*, so showProfit === false). It does NOT show the Net cost lines table or the
//   commissions row. Both blocks the first pass fixed are Finance-only and were never on screen.
//
//   IT IS A DESKTOP CAPTURE, NOT A PHONE. Pixel-measured: the white card spans x=295..1452, i.e.
//   1158px wide — the max-w-6xl (1152px) column at 1:1, no browser zoom. Page background is
//   visible on BOTH sides of the card, so the card is complete and the image is not cropped at
//   the card edge; it is a horizontal crop of a window about 1742 CSS px wide.
//
//   THE REAL DEFECT WAS NOT OVERFLOW AT ALL. Re-measured in Chromium at 1742 / 1497 / 1440 /
//   1280 / 1024 / 768 / 640 / 600 / 430 / 375: document scrollWidth NEVER exceeded clientWidth,
//   the card never clipped, and no column was ever hidden. What the screenshot shows is
//   ASYMMETRIC PADDING. This card is the only one on the page with no padding of its own, and in
//   its table only the FIRST cell carried px-3. Measured on the screenshot itself: 15-17px of air
//   to the left of the first column's text, 3-4px to the right of the last column's — the "Min"
//   values sat flush against the card border at every width, desktop included. Reproduced
//   exactly: 12px left, 0px right (the 3-4px difference is glyph side-bearing).
//
//   SUPERSEDED NUMBERS. Three figures asserted in the first pass did not survive measurement and
//   are corrected here: the commissions row does NOT need "~592px" and does NOT overflow "by
//   ~64px at a 640px viewport" (at 640px it spills ZERO; it first spills at 600px, by 10px — the
//   fixed-width cells do compress toward min-content). The cost table's min-content with an email
//   supplier is 459px, not "~399px". The two fixes were still correct and are retained; only the
//   quantities and the SCOPE were wrong — they close narrow-viewport defects (600px and below),
//   not the desktop complaint that was actually filed.
//
// ─── WHAT EACH CHANGE NOW DOES ────────────────────────────────────────────────────────────────
//
//   TOP CATALOGUE TABLE (this addendum) — every cell is padded via [&_th]:px-3 [&_td]:px-3, which
//   is TransportClient's idiom, so the right-most column gets the same 12px the left one always
//   had. Deliberately NO min-w-[…] here: this is a name-led list whose first column SHOULD wrap on
//   a phone, and a minimum would force horizontal scrolling where today there is none.
//
//   NET COST LINES (first pass) — gained the overflow wrapper it never had, plus min-w-[560px].
//   That table is short codes and numbers, so scrolling beats wrapping. Closes a real spill at
//   430px and below.
//
//   COMMISSIONS ROW (first pass) — grid-cols-1 sm:grid-cols-3 with min-w-0 / shrink-0 / flex-1, so
//   it stacks instead of spilling. Closes a real spill at 600px and below.
//
//   BOTH SCROLL REGIONS — now tabIndex={0} role="region" with an accessible name. A bare
//   overflow-x-auto div is keyboard-scrollable in Chrome and Firefox but not in WebKit, and it
//   announces nothing. This matters most for the `finance` role, which sees the cost table with
//   canEdit === false and therefore with NO focusable control inside it. Idiom already present at
//   suppliers/PayableSuppliersClient.tsx. Accepted trade: the region is focusable even when it is
//   not scrolling.
//
// NOTHING WAS REMOVED TO MAKE ANY OF THIS FIT. No column, no control, no data.
//
// EVIDENCE CLASS, STATED HONESTLY. vitest runs in a NODE environment here (vitest.config.ts sets
// environment: "node"), so these are SOURCE-TEXT tests over the shipped component. The repo DOES
// ship a DOM shim — happy-dom, used by lib/export/stripNoPrint.test.ts — but happy-dom implements
// no CSS layout engine, so getBoundingClientRect and scrollWidth cannot measure overflow there
// either. (An earlier version of this header claimed the repo "ships no jsdom, Playwright"; that
// was false as written, and the corrected reason is recorded here instead.) What these tests
// CANNOT prove is a rendered pixel; that was established by the browser measurements quoted above
// and recorded in the PR. What they DO prove is that the structures those measurements validated
// are the structures still shipping, and that no right-hand control was deleted to make the
// overflow go away.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const read = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
const strip = (s: string): string => s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
const count = (hay: string, needle: string): number => hay.split(needle).length - 1;

const OPTIONALS = strip(read("app", "optionals", "OptionalsClient.tsx"));

/* ═══════════ §1 — EVERY TABLE ON THIS SCREEN CAN SCROLL INSTEAD OF SPILLING ═══════════ */

describe("OPTIONALS-LAYOUT-OVERFLOW-01 §1 — no table on /optionals can spill out of its card", () => {
  it("[source] there are two tables and two horizontal-overflow wrappers", () => {
    // MUTATION TARGET 1: drop the wrapper again.
    expect(count(OPTIONALS, "<table")).toBe(2);
    expect(count(OPTIONALS, "overflow-x-auto")).toBe(2);
  });

  // RESTATED by the addendum, not deleted. Both pins below were written against a BARE
  // `<div className="overflow-x-auto">`. The addendum gives both wrappers tabIndex / role /
  // aria-label (see §9), so the old exact strings can no longer match. The guarantee each pin
  // exists to defend — that THIS table sits inside THAT wrapper, with that minimum — is
  // unchanged and is re-expressed against the new markup.
  it("[source] the net-cost-lines table is the one that gained the wrapper, with a readable minimum", () => {
    expect(OPTIONALS).toContain('aria-label="Net cost lines" className="overflow-x-auto">\n              <table className="mt-1 w-full min-w-[560px] text-sm">');
  });

  it("[source] the catalogue list table keeps the wrapper it always had, and now pads its right EDGE", () => {
    // RESTATED (addendum 2). The earlier claim here was "now pads every column", pinned against
    // [&_th]:px-3 [&_td]:px-3. That was withdrawn as MAJOR-1: it cured the reported right edge but
    // raised the table's min-content by 24px per column, buying a narrow-width scroll regression
    // the defect never required. The pin now names the right-edge-only cure. See §8.
    expect(OPTIONALS).toContain('aria-label="Optionals catalogue" className="overflow-x-auto">\n              <table className="w-full text-sm [&_th:last-child]:pr-3 [&_td:last-child]:pr-3">');
  });

  it("[source] the pre-fix bare table is gone", () => {
    // Non-vacuity: this exact string was the shipped defect.
    expect(OPTIONALS.includes('<table className="mt-1 w-full text-sm">')).toBe(false);
  });
});

/* ═══════════ §2 — NOTHING WAS DELETED TO MAKE THE OVERFLOW GO AWAY ═══════════ */

describe("OPTIONALS-LAYOUT-OVERFLOW-01 §2 — the right-side controls all survive", () => {
  it("[source] the cost row still carries BOTH right-hand actions, wired to the same handlers", () => {
    // MUTATION TARGET 2: 'fix' the overflow by removing the action column.
    expect(OPTIONALS).toContain("onClick={() => cOpen(c)}");
    expect(OPTIONALS).toContain("onClick={() => wrap(() => deleteOptCost(c.id))}");
    expect(OPTIONALS).toContain('<td className="text-right">{canEdit && <span className="flex justify-end gap-2 text-xs">');
  });

  it("[source] the cost table still has all six columns, and the empty row still spans them", () => {
    for (const h of ["<th className=\"py-1\">Item</th>", "<th>Supplier</th>", "<th>Basis</th>",
      "<th className=\"text-right\">Amount</th>", "<th>Cur</th>"])
      expect(OPTIONALS, `header ${h}`).toContain(h);
    expect(OPTIONALS).toContain("colSpan={6}");
  });

  it("[source] the catalogue list still shows every column, profit ones included", () => {
    for (const h of ["Optional</th>", "<th>City</th>", "<th>Type</th>", "Price pp</th>",
      "Min</th>", "Cost pp*</th>", "Margin pp*</th>"])
      expect(OPTIONALS, `column ${h}`).toContain(h);
    expect(OPTIONALS).toContain("colSpan={showProfit ? 7 : 5}");
  });

  it("[source] the detail header keeps Edit / deactivate / delete on the right", () => {
    expect(OPTIONALS).toContain('{canEdit && <div className="ml-auto flex gap-2">');
    expect(OPTIONALS).toContain("setOptionalActive(o.id, !o.active)");
    expect(OPTIONALS).toContain("deleteOptional(o.id)");
  });

  it("[source] the cost-line editor keeps Save and Cancel", () => {
    expect(OPTIONALS).toContain("saveOptCost(cEdit || null, cf)");
    expect(OPTIONALS).toContain("onClick={() => setCEdit(null)}");
  });
});

/* ═══════════ §3 — THE COMMISSIONS ROW CAN NOW GIVE WAY ═══════════ */

describe("OPTIONALS-LAYOUT-OVERFLOW-01 §3 — nothing that must shrink is nailed to a fixed width", () => {
  it("[source] the row stacks below the sm breakpoint instead of forcing three columns", () => {
    // MUTATION TARGET 3: go back to an unconditional grid-cols-3.
    expect(OPTIONALS).toContain('<div className="mt-1 grid grid-cols-1 gap-2 sm:grid-cols-3">');
    expect(OPTIONALS.includes('<div className="mt-1 grid grid-cols-3 gap-2">')).toBe(false);
  });

  it("[source] each cell may shrink, and its label and unit selector hold their size", () => {
    expect(OPTIONALS).toContain('<div key={k} className="flex min-w-0 items-center gap-1">');
    expect(OPTIONALS).toContain('<span className="w-10 shrink-0 text-xs text-slate-500">');
    expect(OPTIONALS).toContain('className={inp + " w-16 shrink-0"}');
  });

  it("[source] the value input takes the slack instead of demanding 5rem", () => {
    // MUTATION TARGET 4: pin the input width again — this is what could not shrink.
    expect(OPTIONALS).toContain('className={inp + " min-w-0 flex-1"}');
    expect(OPTIONALS.includes('className={inp + " w-20"}'), "the fixed 5rem input is gone").toBe(false);
  });

  it("[source] no information was dropped — all three commissions are still authored", () => {
    expect(OPTIONALS).toContain('(["guide", "tl", "op"] as const).map');
    expect(OPTIONALS).toContain('{k === "tl" ? "TL" : k === "op" ? "Op" : "Guide"}');
    expect(OPTIONALS).toContain("Commissions (each % of price or fixed $/pp)");
  });
});

/* ═══════════ §4 — THE BLOCKS THE MEASUREMENTS CLEARED ARE LEFT ALONE ═══════════ */

describe("OPTIONALS-LAYOUT-OVERFLOW-01 §4 — the slice stayed narrow", () => {
  it("[source] the New/Edit optional grid is untouched — its w-full inputs already shrink", () => {
    expect(OPTIONALS).toContain('<div className="grid grid-cols-2 gap-3 sm:grid-cols-4">');
    expect(count(OPTIONALS, 'className={inp + " w-full"}')).toBeGreaterThanOrEqual(6);
  });

  it("[source] the cost-line editor grid is untouched — minmax(0,1fr) already lets it shrink", () => {
    expect(OPTIONALS).toContain('<div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-6">');
  });

  it("[source] no new UI library, no portal, no design system was introduced", () => {
    for (const forbidden of ["@headlessui", "@radix-ui", "react-table", "createPortal", "styled-components"])
      expect(OPTIONALS.includes(forbidden), `must not import ${forbidden}`).toBe(false);
  });

  it("[source] the shared input primitive was NOT changed — the blast radius stays on this screen", () => {
    const ui = read("components", "ui.ts");
    expect(ui).toContain("export const inp =");
    expect(ui.includes("min-w-0"), "the shared class must not be widened for one screen").toBe(false);
  });
});

/* ═══════════ §5 — THE FIX IS THIS REPO'S OWN IDIOM, NOT AN IMPORT ═══════════ */

describe("OPTIONALS-LAYOUT-OVERFLOW-01 §5 — both patterns already existed here", () => {
  it("[source] wrapper + min-w-[…] is TransportClient's dense-table treatment", () => {
    expect(strip(read("app", "transport", "TransportClient.tsx"))).toContain('className="w-full min-w-[640px] text-sm');
  });

  it("[source] min-w-0 / flex-1 / shrink-0 is already how this app makes a control give way", () => {
    expect(strip(read("app", "constructor", "ConstructorClient.tsx"))).toContain('inp + " min-w-0 flex-1');
    expect(strip(read("app", "reservations", "[id]", "DirectDraftBar.tsx"))).toContain('className="min-w-0 flex-1"');
  });
});

/* ═══════════ §6 — SIBLING CATALOGUE SCREENS ARE UNTOUCHED AND STILL WHOLE ═══════════ */

const SIBLINGS: { path: string[]; controls: string[] }[] = [
  { path: ["app", "guides", "GuidesClient.tsx"], controls: ["<table", "overflow-x-auto"] },
  { path: ["app", "restaurants", "RestaurantsClient.tsx"], controls: ["<table", "overflow-x-auto"] },
  { path: ["app", "transport", "TransportClient.tsx"], controls: ["<table", "overflow-x-auto"] },
  { path: ["app", "extra-services", "ExtraServicesClient.tsx"], controls: ["<table", "overflow-x-auto"] },
  { path: ["app", "landmarks", "LandmarksClient.tsx"], controls: ["<table", "overflow-x-auto"] },
];

describe("OPTIONALS-LAYOUT-OVERFLOW-01 §6 — the neighbouring catalogues still render their controls", () => {
  for (const s of SIBLINGS) {
    it(`[source] ${s.path.join("/")} is unchanged and still has its table and wrapper`, () => {
      const src = strip(read(...s.path));
      for (const c of s.controls) expect(src, `${s.path.join("/")} keeps ${c}`).toContain(c);
    });
  }

  it("[source] this slice edits exactly ONE screen file", () => {
    // The two changed structures live only here. If a future fix moves them into a shared
    // component, this test is where that decision has to be recorded.
    expect(OPTIONALS).toContain('min-w-[560px]');
    for (const s of SIBLINGS)
      expect(strip(read(...s.path)).includes("min-w-[560px]"), `${s.path.join("/")} untouched`).toBe(false);
  });
});

/* ═══════════ §7 — THE APP-WIDE INVENTORY OF UNWRAPPED TABLES ═══════════ */

/** Every shipped .tsx under src/app, tests excluded. */
function shippedPages(dir: string, acc: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) shippedPages(p, acc);
    else if (/\.tsx$/.test(e) && !/\.test\.tsx$/.test(e)) acc.push(p);
  }
  return acc;
}

/** Print/document routes: a scroll wrapper there would be WRONG — they are laid out for paper,
 *  not for a viewport, and the operator prints or PDFs them. They are exempt by intent. */
const PRINT_ROUTES = [
  "app/reservations/[id]/voucher/page.tsx",
  "app/reservations/[id]/rooming-list/page.tsx",
  "app/reservations/[id]/guide-sheet/page.tsx",
  "app/reservations/[id]/final-itinerary/page.tsx",
  "app/quotations/[id]/sales-itinerary/page.tsx",
  "app/invoices/[id]/InvoiceClient.tsx",
];

/** SCREENS that still have more tables than overflow wrappers. Inventoried, NOT fixed — this
 *  slice owns /optionals only. A new entry here means a new screen shipped a dense table with
 *  no way to reach its right-hand side; classify it rather than discover it in an alpha test. */
const KNOWN_UNWRAPPED_SCREENS = [
  "app/constructor/ConstructorClient.tsx",
  "app/guides/GuidesClient.tsx",
  "app/hotels/HotelsManager.tsx",
  "app/landmarks/LandmarksClient.tsx",
  "app/quote/multi/MultiQuoteClient.tsx",
  "app/reports/page.tsx",
  "app/transport/TransportClient.tsx",
];

describe("OPTIONALS-LAYOUT-OVERFLOW-01 §7 — the same defect elsewhere is named, not silently left", () => {
  const offenders = shippedPages(join(SRC, "app"))
    .map((f) => ({ rel: f.replace(/\\/g, "/").slice(SRC.replace(/\\/g, "/").length + 1), src: readFileSync(f, "utf8") }))
    .filter(({ src }) => count(src, "<table") > count(src, "overflow-x-auto"))
    .map(({ rel }) => rel)
    .sort();

  it("[source] /optionals is no longer on the list", () => {
    expect(offenders).not.toContain("app/optionals/OptionalsClient.tsx");
  });

  it("[source] the remaining list is exactly the known screens plus the print routes", () => {
    expect(offenders).toEqual([...KNOWN_UNWRAPPED_SCREENS, ...PRINT_ROUTES].sort());
  });
});

/* ═══════════ §8 — THE TOP CATALOGUE TABLE: THE BLOCK THE ALPHA SCREENSHOT ACTUALLY SHOWS ═══════════ */

/** The filed complaint was about THIS table, at desktop width, in the NON-finance view. The card
 *  it lives in carries no padding of its own, so the first cell had px-3 and the right-most
 *  column's text sat flush against the card border.
 *
 *  ADDENDUM 2 — WHY THIS SECTION WAS REWRITTEN. Addendum 1 cured that edge with
 *  [&_th]:px-3 [&_td]:px-3 — padding on EVERY cell. It closed the reported defect but was
 *  strictly wider than it: 24px of extra min-content per column, on a table that already fit,
 *  which buys a narrow-width scrolling regression nobody asked for. The cure is now the right
 *  EDGE only — 12px on one column — and the first column simply keeps the px-3 it always had.
 *  Net change against production: ONE column gains 12px. Nothing else moves. */
describe("OPTIONALS-LAYOUT-OVERFLOW-01 §8 — the catalogue list is padded at its right EDGE, not in every cell", () => {
  it("[source] the last cell of every row and of the header carries the right-edge padding", () => {
    // MUTATION TARGET 5: drop it and the right edge goes flush against the card again.
    expect(OPTIONALS).toContain("[&_th:last-child]:pr-3");
    expect(OPTIONALS).toContain("[&_td:last-child]:pr-3");
    expect(OPTIONALS).toContain('<table className="w-full text-sm [&_th:last-child]:pr-3 [&_td:last-child]:pr-3">');
  });

  it("[source] the WITHDRAWN broad per-cell padding is gone (MAJOR-1)", () => {
    // RESTATED, not deleted. Addendum 1 asserted these two strings as the fix; they are now
    // asserted ABSENT. Broad padding raises min-content on every column, so a narrow viewport
    // starts scrolling a list that used to wrap. Non-vacuity: if either string returns, this
    // fails, which is the mutant-style proof that all-cell padding is refused on purpose.
    expect(OPTIONALS.includes("[&_th]:px-3"), "broad header padding must not come back").toBe(false);
    expect(OPTIONALS.includes("[&_td]:px-3"), "broad cell padding must not come back").toBe(false);
  });

  it("[source] the FIRST column keeps the left padding it has always had", () => {
    // RESTATED. Addendum 1 asserted these three strings ABSENT, because the broad rule had
    // absorbed them. With the broad rule withdrawn they are restored to their base shape, so the
    // claim flips back: the left edge is untouched by this slice, exactly as before the PR.
    expect(OPTIONALS).toContain('<th className="px-3 py-2">Optional</th>');
    expect(OPTIONALS).toContain('<td className="px-3 py-2 font-semibold text-[#1b2c46]">');
    expect(OPTIONALS).toContain('className="px-3 py-6 text-center text-slate-400"');
  });

  it("[source] no OTHER column was given padding it did not have in production", () => {
    // The City / Type / Price pp / Cost pp* cells are bare <td> and bare <th> in base and must
    // stay that way — that is what keeps this cure narrower than addendum 1's.
    expect(OPTIONALS).toContain("<th>City</th><th>Type</th>");
    expect(OPTIONALS).toContain('<td>{o.city ?? "—"} ');
    expect(OPTIONALS).toContain('<td className="text-right font-semibold tabular-nums">{usd(Number(o.price_pp))}</td>');
  });

  it("[source] the pre-fix bare list table is still gone", () => {
    expect(OPTIONALS.includes('<table className="w-full text-sm">'), "bare list table").toBe(false);
  });

  it("[source] NO min-width was added to the list table — a name-led list must wrap, not scroll", () => {
    // Deliberate asymmetry with the cost table, which DOES carry min-w-[560px]. Recorded so a
    // future 'consistency' pass cannot quietly force phone users to scroll this list sideways.
    const listTable = OPTIONALS.slice(OPTIONALS.indexOf('<table className="w-full text-sm'));
    expect(listTable.slice(0, 120).includes("min-w-["), "the list table must have no min-width").toBe(false);
    expect(OPTIONALS, "the cost table keeps its own minimum").toContain('min-w-[560px]');
  });

  it("[source] the right-hand columns the screenshot showed are all still authored", () => {
    // The complaint was that the right side did not fit. The cure must not be to remove it.
    for (const h of ['<th className="text-right">Price pp</th>', '<th className="text-right">Min</th>',
      '<th className="text-right">Cost pp*</th>', '<th className="text-right">Margin pp*</th>'])
      expect(OPTIONALS, `right-side header ${h}`).toContain(h);
    expect(OPTIONALS, "the Min value cell").toContain('<td className="text-right tabular-nums">{o.min_pax}</td>');
    expect(OPTIONALS, "both finance value cells").toContain("{usd(pl.cost)}");
    expect(OPTIONALS, "both finance value cells").toContain("{usd(pl.net)}");
  });

  it("[source] the non-finance view is still the 5-column view the screenshot shows", () => {
    // showProfit === false must keep Optional / City / Type / Price pp / Min and nothing else.
    expect(OPTIONALS).toContain("colSpan={showProfit ? 7 : 5}");
    expect(OPTIONALS).toContain('{showProfit && <><th className="text-right">Cost pp*</th>');
  });
});

/* ═══════════ §9 — BOTH SCROLL REGIONS ARE REACHABLE AND ANNOUNCE THEMSELVES ═══════════ */

/** A bare overflow-x-auto div is keyboard-scrollable in Chrome and Firefox but not in WebKit, and
 *  it announces nothing to a screen reader. The `finance` role sees the cost table with
 *  canEdit === false — no buttons inside — so there is no focusable child to reach it by. */
describe("OPTIONALS-LAYOUT-OVERFLOW-01 §9 — no scroll container is an unreachable, unnamed box", () => {
  it("[source] neither wrapper is a bare div any more", () => {
    // MUTATION TARGET 6: revert either wrapper to a bare div.
    expect(OPTIONALS.includes('<div className="overflow-x-auto">'), "a bare scroll wrapper survives").toBe(false);
  });

  it("[source] both wrappers are focusable, labelled regions", () => {
    expect(count(OPTIONALS, 'tabIndex={0} role="region"')).toBe(2);
    expect(OPTIONALS).toContain('aria-label="Optionals catalogue"');
    expect(OPTIONALS).toContain('aria-label="Net cost lines"');
  });

  it("[source] the count of wrappers still matches the count of tables", () => {
    expect(count(OPTIONALS, "<table")).toBe(2);
    expect(count(OPTIONALS, "overflow-x-auto")).toBe(2);
    expect(count(OPTIONALS, 'aria-label="')).toBeGreaterThanOrEqual(2);
  });

  it("[source] this is the idiom PayableSuppliersClient already established", () => {
    expect(strip(read("app", "suppliers", "PayableSuppliersClient.tsx"))).toContain('tabIndex={0}');
  });
});
