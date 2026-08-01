// Route-level loading boundary — reservation detail ONLY.
//
// Purpose: the reservation detail route is the heaviest read in the product, and without any
// boundary a click on a reservation row gives the operator no feedback at all until the whole
// server render lands. This restores that feedback for this one route.
//
// Deliberately NOT a content skeleton. A fake table/card skeleton is what made the earlier
// failure so bad: when the boundary did not complete, the operator sat in front of a grey
// mock-up of a page that never arrived, with no way to tell it was stuck. A small, honest
// "opening" strip cannot be mistaken for real content, so a stall reads as a stall.
//
// Purely presentational: no data, no business logic, no client component, no browser-only
// values. Keep it that way — anything that suspends or reads request state here turns this
// into a second failure surface.
//
// See routeLoadingBoundaryGuard.test.ts for why every OTHER route-level loading.tsx, and the
// root one in particular, stays forbidden.
export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6">
      <div
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm"
      >
        <span
          aria-hidden="true"
          className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-slate-300 border-t-[#16a9c7]"
        />
        <span className="text-sm font-medium text-slate-600">Opening reservation…</span>
      </div>
    </div>
  );
}
