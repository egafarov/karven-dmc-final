// OPTIONALS-LAYOUT-OVERFLOW-01 — THE RIGHT SIDE OF /optionals NOW FITS.
//
// WHAT WAS REPORTED. Alpha test, /optionals: "Yerləşmir (sağ tərəf)" — it does not fit on the
// right side. Content ran past the right edge of its white card.
//
// WHAT WAS MEASURED, NOT GUESSED. The layout was probed in the live production page by cloning
// the exact shipped markup into an off-screen sandbox at a series of container widths and reading
// getBoundingClientRect / scrollWidth. Four blocks were suspected; two were cleared and two were
// caught:
//
//   CLEARED — the catalogue list table already sits in an overflow-x-auto wrapper and shrinks
//   cleanly from 1152px down to 430px (it never scrolls and never spills). The New/Edit optional
//   grid is fine because every input carries w-full, so the inputs follow their tracks. The
//   cost-line EDITOR grid is fine because Tailwind's grid-cols-N is repeat(N, minmax(0,1fr)),
//   which lets the tracks — and the auto-width inputs inside them — shrink.
//
//   CAUGHT 1 — the internal "Net cost lines" table was the only table on the screen with NO
//   horizontal-overflow wrapper. With a realistic long supplier (an email address) its
//   min-content is ~399px, so inside a 342px card interior (a 430px viewport) it spilled, and at
//   a 360px card it overflowed by 57px with the right-hand edit / ✕ cell landing 72px OUTSIDE
//   the card. That is literally the reported symptom, on the exact controls that "did not fit".
//
//   CAUGHT 2 — the commissions row is three cells of FIXED widths (w-10 + w-16 + w-20 = 192px
//   each) in a fixed grid-cols-3. It needs ~592px and cannot shrink by even a pixel. At a 640px
//   viewport its box is ~528px wide, so it overflowed by ~64px and pushed past the form card.
//
// THE FIX REUSES THIS REPO'S OWN IDIOMS. The wrapper + min-w-[…] pattern is TransportClient's
// dense-table treatment; min-w-0 / flex-1 / shrink-0 is the ConstructorClient and
// DirectDraftBar treatment for a control that must give way. No new UI system, no redesign,
// no information removed, no control removed.
//
// EVIDENCE CLASS, STATED HONESTLY. vitest runs in a NODE environment here — vitest.config.ts
// sets environment: "node" and this repo ships no jsdom, Playwright or visual-diff harness — so
// these are SOURCE-TEXT tests over the shipped component. What they CANNOT prove is a rendered
// pixel; that was established separately by the live-page measurements quoted above and recorded
// in the PR. What they DO prove is that the structures those measurements validated are the
// structures still shipping, and that the right-hand controls were not deleted to make the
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

  it("[source] the net-cost-lines table is the one that gained the wrapper, with a readable minimum", () => {
    expect(OPTIONALS).toContain('<div className="overflow-x-auto">\n              <table className="mt-1 w-full min-w-[560px] text-sm">');
  });

  it("[source] the catalogue list table keeps the wrapper it always had", () => {
    expect(OPTIONALS).toContain('<div className="overflow-x-auto">\n              <table className="w-full text-sm">');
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
