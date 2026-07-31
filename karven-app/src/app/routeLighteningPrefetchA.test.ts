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
// PPR is off (next.config.ts is an empty NextConfig), the only layout is the static root one, and
// there is no `generateMetadata` anywhere — so a prefetch in this app never reaches a page's data
// fetching. Not on any route.
//
// THERE IS MIDDLEWARE, THOUGH, and the first draft of this file wrongly said there was none.
// Next 16 renamed the convention: it is `src/proxy.ts`, not `middleware.ts`, which is why a search
// for the old filename came back empty. Its matcher excludes only `_next/static`, `_next/image`,
// the favicon and image files — so it runs on EVERY RSC prefetch request, and it awaits
// `updateSession()` -> `supabase.auth.getUser()`, a network call to Supabase Auth, before Next
// renders anything at all. Review caught this, and it makes the case for the slice STRONGER, not
// weaker: a prefetch is not a cheap static payload, it is an auth round trip plus whatever Next
// does next.
//
// WHAT A PREFETCH DOES COST HERE — also corrected after review, because the first draft said "one
// HTTP request" and that is wrong for exactly the routes this slice targets:
//   * Route with NO loading boundary in its tree -> ONE request, answered with router state only.
//   * Route WITH a loading boundary -> TWO requests: the route tree, then a second one under
//     FetchStrategy.LoadingBoundary (`client/components/segment-cache/scheduler.js`, taken because
//     `supportsPerSegmentPrefetching` is false with PPR off) that renders down to the boundary.
//     /reservations/[id], /partners/[id], /reservations/[id]/final-itinerary and
//     /reservations/[id]/rooming-list are all in this second, more expensive class.
//   * Every one of those requests is preceded by the proxy hop described above.
// NOTE that `src/app/loading.tsx` (added by the same review round, so a click into an unrelated
// route subtree is not left with a dead screen) means EVERY route now has a boundary in its tree,
// so the short-circuit branch no longer applies anywhere. That costs a second request on the links
// that still prefetch — and buys a render of two static files, which is the cheapest render in the
// app. The trade is stated in that file.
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

/** The href expression of a `<Link …>` tag — brace-counted, the same way `linkTags` scans the tag.
 *
 *  Returns `null` when the tag HAS an href the parser could not delimit. Callers must FAIL on that,
 *  never skip it. This is the bug review found: the old regex allowed at most one level of nesting,
 *  so an href containing a nested template hole (`` `/a/${f(`${x}`)}` ``) did not match, `hrefOf`
 *  quietly answered "(none)", and the link dropped straight out of the per-row scan — silently
 *  exempting exactly the kind of complex row link the scan exists to catch. A guard that cannot
 *  read a line must say so, not wave it through. */
function hrefOf(tag: string): string | null {
  const k = tag.indexOf("href=");
  if (k === -1) return null;
  const i = k + "href=".length;
  const q = tag[i];
  if (q === '"' || q === "'") {
    const end = tag.indexOf(q, i + 1);
    return end === -1 ? null : tag.slice(i, end + 1);
  }
  if (q !== "{") return null;
  // `${` contributes its own `{` and its closing `}`, so template holes stay balanced and nesting
  // works to any depth.
  let depth = 0;
  for (let j = i; j < tag.length; j++) {
    if (tag[j] === "{") depth++;
    else if (tag[j] === "}" && --depth === 0) return tag.slice(i, j + 1);
  }
  return null;
}

/** Tags whose href this guard genuinely cannot classify and that a human has signed off as fixed
 *  (one link, not one per row). EMPTY today — every `<Link>` in the touched files parses. It exists
 *  so that the only way past the parser is an explicit, reviewed entry. */
const UNPARSEABLE_HREF_EXCEPTIONS: Record<string, string[]> = {};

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
  // FIXED COUNT — the same reason the navigation cards, the sort headers and the toolbars keep
  // theirs. `unpaid.slice(0, 8)` can never render more than eight of these however many invoices
  // exist, so the link does not multiply with the data. The rule turns prefetch off where the row
  // count is UNBOUNDED; a hard cap of eight is outside it. Review reverted this one.
  "app/dashboard/page.tsx": ["href={`/invoices/${i.id}`}"],
  // FIXED COUNT — the "clear filters" link in the report's filter form: one per page, rendered
  // only while `filtersActive`. It interpolates the current period, so it trips the `${` heuristic
  // even though it multiplies with nothing.
  //
  // Worth recording HOW this entry came to exist: it was not found by reading the file. The old
  // one-level regex could not parse its nested template holes, silently answered "(none)", and
  // dropped the link out of the scan entirely. Fixing the parser (review's finding 3) surfaced it
  // on the first run — which is the point of failing loudly instead of skipping.
  "app/reports/page.tsx": ["href={`/reports?from=${from}&to=${to}"],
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
    it(`${file} — every <Link> href parses, and per-row hrefs carry prefetch={false}`, () => {
      const allowed = DELIBERATE_EXCEPTIONS[file] ?? [];
      const unparseableOk = UNPARSEABLE_HREF_EXCEPTIONS[file] ?? [];
      const tags = linkTags(read(...file.split("/")));
      expect(tags.length, `${file}: no <Link> found at all — did the file move?`).toBeGreaterThan(0);
      for (const { tag } of tags) {
        if (!tag.includes("href=")) continue; // a <Link> with no href is not a navigation
        const href = hrefOf(tag);
        // FAIL, do not skip. An href this guard cannot delimit is the one shape most likely to be
        // a complicated per-row link, and silently exempting it is how the rule rots.
        if (href === null) {
          expect(
            unparseableOk.some((a) => tag.includes(a)),
            `${file}: this <Link> has an href the guard cannot parse. Classify it by hand and add ` +
              `it to UNPARSEABLE_HREF_EXCEPTIONS with a reason, or give it prefetch={false} — ` +
              `do not let it fall out of the scan: ${tag.slice(0, 140)}`,
          ).toBe(true);
          continue;
        }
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

  it("the href parser survives nesting that defeated the first version", () => {
    // Review's finding 3, pinned as a behaviour rather than a promise. The old regex allowed one
    // level of braces; each of these has more, and each must come back whole.
    const cases: Array<[string, string | null]> = [
      ['<Link href="/quote" className="x">', '"/quote"'],
      ["<Link href={`/a/${r.id}`}>", "{`/a/${r.id}`}"],
      ["<Link href={`/a/${f(`${x.y}`)}/b`} prefetch={false}>", "{`/a/${f(`${x.y}`)}/b`}"],
      ["<Link href={g({ a: { b: 1 } })}>", "{g({ a: { b: 1 } })}"],
      ["<Link href={`/a/${r.id}`} onClick={(e) => e.stopPropagation()}>", "{`/a/${r.id}`}"],
      ["<Link className='x'>", null], // no href at all
      ["<Link href={`/a/${r.id}", null], // truncated — must report failure, not guess
    ];
    for (const [tag, want] of cases) expect(hrefOf(tag), tag).toBe(want);
  });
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
    // The ROOT boundary, added by the review round. It is the only one that covers a click from
    // /dashboard or /reports into /reservations/[id] — a jump between unrelated route subtrees,
    // where no other boundary exists and the screen was left dead until the server answered.
    "app/loading.tsx",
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

  it("the proxy really does run on prefetches — the fact this guard's rationale rests on", () => {
    // The first draft claimed "there is no middleware", having searched for the Next 15 filename.
    // Next 16 calls it proxy.ts. If this ever stops being true the cost model above changes, so it
    // is pinned rather than asserted in prose.
    const proxy = readFileSync(join(SRC, "proxy.ts"), "utf8");
    expect(proxy, "src/proxy.ts must still export the proxy entry point").toMatch(
      /export\s+async\s+function\s+proxy/,
    );
    // The matcher excludes only static assets — every page/RSC request, prefetch included, goes
    // through it. If someone narrows it, the auth-hop-per-prefetch argument weakens and this
    // should be re-read rather than silently inherited.
    expect(proxy, "the proxy matcher must still cover page routes").toContain("_next/static");
    const helper = readFileSync(join(SRC, "lib", "supabase", "middleware.ts"), "utf8");
    expect(helper, "the proxy still awaits an auth round trip per request").toContain(
      "supabase.auth.getUser()",
    );
  });

  it("the /holds precedent this slice generalises is one link, not two coincidences", () => {
    const rows = linkTags(read("app", "holds", "HoldsBoardClient.tsx")).filter((t) =>
      t.tag.includes("href={`/reservations/${r.reservationId}`}"),
    );
    expect(rows.length, "the /holds row link is gone").toBe(1);
    expect(rows[0].tag).toContain("prefetch={false}");
  });
});
