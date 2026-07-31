// ROUTE-LIGHTENING A (review fix) — the ROOT loading boundary.
//
// Why the root, and not another per-route skeleton.
//
// Route-lightening turned prefetch off on links whose href is unique per row. On the lists that
// already own a boundary (/reservations, /partners) a click still shows their own skeleton. But a
// click that crosses INTO a different route subtree — /dashboard → /reservations/[id], /reports →
// /reservations/[id] — had no boundary anywhere above it once the prefetched payload was gone.
// Next cannot commit the navigation until the server answers, so the URL did not even change and
// the screen simply sat there. On a saturated app, that is indistinguishable from a hang, and it
// was the one place this slice made things worse rather than better.
//
// A boundary at the root is the only one that covers navigations between unrelated subtrees.
// Nested boundaries still win where they exist, so /reservations and /partners keep their tailored
// skeletons and nothing about them changes.
//
// KNOWN SIDE EFFECT, stated rather than discovered later. `hasLoadingComponentInTree` now finds a
// boundary for EVERY route, so prefetches that used to short-circuit to router state (one request)
// now render down to this boundary instead (two). That applies only to links that still prefetch —
// the dashboard's navigation cards, the reports sort headers, the toolbars. The extra request
// renders this file and the root layout, both static, with no data access at all: it is the
// cheapest render in the app. Paying that to remove a dead-looking click is the right trade, and
// if the owner later turns the navigation cards off (the open Phase B question) it disappears.
//
// PURELY PRESENTATIONAL, and the guard enforces it: no data client, no async. A boundary that
// suspends on data is not a boundary.
export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6" aria-busy="true" aria-label="Loading…">
      {/* Deliberately generic. This fallback can appear in front of ANY route, so it must not
          imply a shape the arriving page will not have — a reservation-looking skeleton in front
          of the login page reads as a broken render. Two bars and a card: enough to say "working",
          not enough to promise a layout. */}
      <div className="animate-pulse">
        <div className="mb-4 h-7 w-56 rounded bg-slate-200" />
        <div className="mb-6 h-4 w-80 max-w-full rounded bg-slate-100" />
        <div className="h-64 rounded-xl border border-slate-200 bg-slate-100" />
      </div>
      {/* Announced once, politely: a screen-reader user gets told the app is fetching rather than
          being left with a silent, unchanged page. `sr-only` keeps it out of the visual design. */}
      <p className="sr-only" role="status">
        Loading — the page is being prepared.
      </p>
    </div>
  );
}
