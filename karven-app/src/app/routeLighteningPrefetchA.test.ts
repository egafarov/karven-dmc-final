import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

// ROUTE-LIGHTENING PHASE A — structural guard.
//
// WHAT THIS SLICE DOES, and what it must never be re-told as doing.
//
// The 503s come from heavy `force-dynamic` route RENDERS (/reservations/[id] issues 31 supabase
// queries, /quote 14, /partners/[id] 12). It is tempting to say <Link> prefetching was executing
// those renders in the background. IT WAS NOT. From the installed Next 16 source
// (`next/dist/server/app-render/walk-tree-with-flight-router-state.js`), verbatim:
//
//   "Pre-PPR, the `loading` component signals to the router how deep to render the component tree
//    to ensure prefetches are quick and inexpensive. If there's no `loading` component anywhere in
//    the tree being rendered, the prefetch will be short-circuited to avoid requesting a
//    potentially very expensive subtree. If there's a `loading` somewhere in the tree, we'll
//    recursively render the component tree up until we encounter that loading component, and then
//    stop."
//
// PPR is off (next.config.ts is an empty NextConfig), there is no middleware, the only layout is
// the static root one, and there is no `generateMetadata` anywhere — so a prefetch in this app
// never reaches a page's data fetching. Not on any route.
//
// WHAT A PREFETCH DOES COST HERE — corrected after review, because the first draft of this file
// said "one HTTP request" and that is wrong for exactly the routes this slice targets:
//   * Route with NO loading boundary in its tree -> ONE request, answered with router state only.
//   * Route WITH a loading boundary -> TWO requests: the route tree, then a second one under
//     FetchStrategy.LoadingBoundary (`client/components/segment-cache/scheduler.js`, taken because
//     `supportsPerSegmentPrefetching` is false with PPR off) that renders down to the boundary.
//     /reservations/[id], /partners/[id], /reservations/[id]/final-itinerary and
//     /reservations/[id]/rooming-list are all in this second, more expensive class.
// Also corrected: prefetching is NOT unbounded. `scheduler.js` caps concurrent prefetches at 4,
// and `links.js` cancels a queued task when its link leaves the viewport. Scrolling fast past 300
// rows does not fire 1500 requests; it fires roughly one per link that comes to rest, four at a
// time. The direction of this slice survives that correction. The arithmetic in its first draft
// did not, and is not repeated here.
//
// THE RULE, and it is the whole rule:
//
//   TURN PREFETCH OFF where the href is UNIQUE PER ROW in a list with no upper bound on rows.
//   LEAVE PREFETCH ON everywhere else — and do NOT justify that with "those hrefs deduplicate"
//   unless they actually do.
//
// Deduplication is real — `readOrCreateRouteCacheEntry` keys on the vary-path and parks later
// callers on `blockedTasks`, so N rows sharing one href cost one request — but it applies only to
// links that share an href. The dashboard's 21 navigation cards and the reports table's 11 sort
// headers have DISTINCT hrefs each and do NOT deduplicate. They are left enabled as a product
// decision about primary navigation, recorded here so nobody re-reads it as a dedup claim.
//
// Precedent: the /holds board (S3e-6) already does this, pinned by `s3e6StructuralGuard.test.ts`
// under "row links do not prefetch a heavy dynamic page per visible row". Phase A extends that one
// decision. Nothing else changes: no data fetching, no queries, no pricing, no business rules, no
// visible markup, no migration.

const SRC = join(process.cwd(), "src");
const read = (...p: string[]) => readFileSync(join(SRC, ...p), "utf8");

/** Files this slice edits. Nothing outside this list is pinned here: a guard that constrains code
 *  its own slice never touched fails other people's work for no reason. */
const TOUCHED = [
  "app/reservations/ReservationsClient.tsx",
  "app/quotations/QuotationsClient.tsx",
  "app/reports/page.tsx",
  "app/dashboard/page.tsx",
  "app/partners/PartnersClient.tsx",
  "app/templates/TemplatesClient.tsx",
  "app/constructor/ConstructorClient.tsx",
];

/** Every `<Link ...>` OPENING TAG in a source file.
 *
 *  Brace-aware on purpose. The first draft cut the tag at the first `>` after the href, which lands
 *  inside `onClick={(e) => ...}` — so it asserted on a fragment, passed only by luck of prop order,
 *  and would have flipped to a false failure the moment anyone sorted JSX props. Counting `{`/`}`
 *  keeps arrow functions and `${...}` template holes inside the tag where they belong. */
function linkTags(src: string): { tag: string; at: number }[] {
  const out: { tag: string; at: number }[] = [];
  for (let i = src.indexOf("<Link"); i !== -1; i = src.indexOf("<Link", i + 1)) {
    let depth = 0;
    let j = i;
    for (; j < src.length; j++) {
      const c = src[j];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      else if (c === ">" && depth === 0) break;
    }
    out.push({ tag: src.slice(i, j + 1), at: i });
  }
  return out;
}

const hrefOf = (tag: string): string => {
  const m = tag.match(/href=(\{(?:[^{}]|\{[^{}]*\})*\}|"[^"]*")/);
  return m ? m[1] : "(none)";
};

/** file -> the exact href literals that must NOT prefetch, and HOW MANY times each must appear.
 *  The count is pinned, not merely presence: `hits.length > 0` let a deleted duplicate through
 *  (TemplatesClient renders /templates/{id} twice), and review caught it. */
const ROW_UNIQUE: Record<string, Array<[string, number]>> = {
  "app/reservations/ReservationsClient.tsx": [
    ["href={`/reservations/${r.id}`}", 1],
    ["href={`/reservations/${r.id}/final-itinerary`}", 1],
    ["href={`/reservations/${r.id}/voucher`}", 1],
    ["href={`/reservations/${r.id}/rooming-list`}", 1],
    ["href={`/reservations/${r.id}/guide-sheet`}", 1],
  ],
  "app/quotations/QuotationsClient.tsx": [
    ["href={`/quote?from=${r.id}`}", 1],
    ["href={`/quotations/${r.id}/sales-itinerary`}", 1],
  ],
  "app/reports/page.tsx": [["href={`/reservations/${r.id}`}", 1]],
  "app/dashboard/page.tsx": [["href={`/reservations/${x.id}`}", 1]],
  "app/partners/PartnersClient.tsx": [["href={`/partners/${r.id}`}", 1]],
  "app/templates/TemplatesClient.tsx": [
    ["href={`/templates/${t.id}`}", 2],
    ["href={`/quote?template=${t.id}`}", 1],
  ],
  "app/constructor/ConstructorClient.tsx": [["href={constructorQuoteHref(p.id)}", 1]],
};

/** Row-unique links that deliberately KEEP their prefetch, with the reason. Anything the generic
 *  scan finds must be listed here, so a future exception has to be argued in writing. */
const DELIBERATE_EXCEPTIONS: Record<string, string[]> = {
  // `unpaid.slice(0, 8)` — eight bounded rows are not the unpaginated-list problem, /invoices/[id]
  // has no loading boundary so its prefetch is already the cheapest shape there is, and turning it
  // off would only lengthen a click that shows nothing meanwhile. Review reverted this one.
  "app/dashboard/page.tsx": ["href={`/invoices/${i.id}`}"],
};

describe("Route-lightening A — pinned row-unique links do not prefetch", () => {
  for (const [file, entries] of Object.entries(ROW_UNIQUE)) {
    describe(file, () => {
      for (const [href, count] of entries) {
        it(`${href} — ${count} occurrence(s), each with prefetch={false}`, () => {
          const tags = linkTags(read(...file.split("/"))).filter((t) => t.tag.includes(href));
          expect(tags.length, `${file}: expected ${count} link(s) with ${href}`).toBe(count);
          for (const { tag } of tags)
            expect(tag, `${file}: this ${href} link still prefetches`).toContain("prefetch={false}");
        });
      }
    });
  }
});

describe("Route-lightening A — the rule holds for links nobody has written yet", () => {
  // The pinned list above cannot catch a NEW per-row link, which is the likeliest regression:
  // someone adds a sixth document icon to the reservations row and the guard stays green. This
  // scan is the load-bearing one — it states the rule as a property rather than a list.
  for (const file of TOUCHED) {
    it(`${file} — every <Link> with a per-row href carries prefetch={false}`, () => {
      const allowed = DELIBERATE_EXCEPTIONS[file] ?? [];
      for (const { tag } of linkTags(read(...file.split("/")))) {
        const href = hrefOf(tag);
        // `${` means the href is interpolated per row. A bare call such as
        // constructorQuoteHref(p.id) is covered by the pinned list above instead.
        if (!href.includes("${")) continue;
        if (allowed.some((a) => tag.includes(a))) continue;
        expect(
          tag,
          `${file}: a per-row link was added without prefetch={false} — ${href}`,
        ).toContain("prefetch={false}");
      }
    });
  }
});

describe("Route-lightening A — fixed-count links keep prefetching", () => {
  // The other half of the rule. Without it a later "turn prefetch off everywhere" sweep would pass
  // the blocks above while making every toolbar navigation slower for nothing. Checked at EVERY
  // occurrence, not the first: `indexOf` had left the dashboard's 16-card grid unchecked.
  const KEEP: Record<string, string[]> = {
    "app/reservations/ReservationsClient.tsx": ['href="/quotations"', 'href="/reservations/new"'],
    "app/quotations/QuotationsClient.tsx": ['href="/quote"', 'href="/reservations"', 'href="/dashboard"'],
    "app/dashboard/page.tsx": ["href={c.href}"],
    "app/reports/page.tsx": ["href={sortHref(key)}"],
    "app/templates/TemplatesClient.tsx": ['href="/quote"', 'href="/dashboard"'],
  };
  for (const [file, hrefs] of Object.entries(KEEP)) {
    for (const href of hrefs) {
      it(`${file} — ${href} untouched at every occurrence`, () => {
        const tags = linkTags(read(...file.split("/"))).filter((t) => t.tag.includes(href));
        expect(tags.length, `${href} disappeared from ${file}`).toBeGreaterThan(0);
        for (const { tag } of tags)
          expect(tag, `${file}: ${href} is fixed-count and must keep its prefetch`).not.toContain(
            "prefetch={false}",
          );
      });
    }
  }
});

describe("Route-lightening A — the boundaries that make a click bearable must stay", () => {
  const LOADING = [
    "app/reservations/loading.tsx",
    "app/reservations/[id]/loading.tsx",
    "app/reservations/[id]/final-itinerary/loading.tsx",
    "app/reservations/[id]/rooming-list/loading.tsx",
    "app/partners/loading.tsx",
    "app/partners/[id]/loading.tsx",
  ];
  for (const f of LOADING)
    it(`${f} still exists`, () =>
      expect(existsSync(join(SRC, ...f.split("/"))), `${f} is gone`).toBe(true));

  it("no loading.tsx suspends on data — a boundary that queries is not a boundary", () => {
    for (const f of LOADING) {
      const src = read(...f.split("/"));
      // Deliberately narrow. A bare `.from(` scan failed on `Array.from({ length: 8 })`, which every
      // one of these skeletons legitimately uses, and a bare /async|await/ scan would fail on the
      // word appearing in a comment. What matters: no data client, and a synchronous default export.
      expect(src, `${f} must not import a data client`).not.toMatch(
        /^\s*import[^\n]*(supabase|createClient)/im,
      );
      expect(src, `${f} must stay a synchronous component`).not.toMatch(
        /export\s+default\s+async\s+function/,
      );
    }
  });
});

describe("Route-lightening A — scope", () => {
  it("no D1-owned file carries this slice's marker", () => {
    // Checked against the WORKING TREE, not against a constant defined in this same file. The first
    // draft asserted that a literal array declared 90 lines above did not contain three strings,
    // which could not fail however badly the boundary was crossed.
    for (const f of [
      "app/reservations/[id]/ReservationDetailClient.tsx",
      "app/reservations/optionalActions.ts",
      "app/reservations/[id]/page.tsx",
    ]) {
      expect(
        read(...f.split("/")),
        `${f} belongs to the D1 lane and must not be edited by this slice`,
      ).not.toContain("ROUTE-LIGHTENING A");
    }
  });

  it("the /holds precedent this slice generalises is one link, not two coincidences", () => {
    const rows = linkTags(read("app", "holds", "HoldsBoardClient.tsx")).filter((t) =>
      t.tag.includes("href={`/reservations/${r.reservationId}`}"),
    );
    expect(rows.length, "the /holds row link is gone").toBe(1);
    expect(rows[0].tag).toContain("prefetch={false}");
  });
});
