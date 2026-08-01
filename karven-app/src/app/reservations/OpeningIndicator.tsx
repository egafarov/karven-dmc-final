"use client";

import { useLinkStatus } from "next/link";

/**
 * CLICK FEEDBACK FOR THE RESERVATION LINK — client-side only.
 *
 * Reservation detail is the heaviest read in the product. Without any feedback, an operator who
 * clicks a reservation code gets a screen that simply does not change for a second or two, and
 * the usual reaction is to click again.
 *
 * This is deliberately NOT a route-level `loading.tsx`. That was tried in this very branch and
 * failed its preview gate 3/3: React #418 every time, the real page parked in
 * `<div hidden id="S:n">` with 145 inputs / 69 buttons / 65 selects, and on 2 of 3 attempts the
 * only thing on screen was the fallback. A Suspense boundary on this route is not safe here.
 *
 * `useLinkStatus()` reads the router's own pending state for the enclosing <Link>. That means:
 *   - no Suspense boundary, so nothing can be left staged in a hidden div;
 *   - no effect on a direct fresh load — there is no click, so `pending` is never true and this
 *     renders nothing at all;
 *   - the <Link> keeps every link affordance (middle-click, open in new tab, copy address),
 *     which a router.push() button would have thrown away;
 *   - it clears itself when the navigation settles. No state to reset, nothing to leak.
 *
 * It renders one short honest line and nothing else. No fake page skeleton: the operator must
 * never be shown a grey mock-up of a page that may not arrive.
 *
 * Must stay presentation-only — it fires no request and writes nothing.
 */
export default function OpeningIndicator() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span
      role="status"
      aria-live="polite"
      className="ml-2 inline-flex items-center gap-1.5 whitespace-nowrap font-sans text-[10px] font-semibold text-slate-500"
    >
      <span
        aria-hidden="true"
        className="h-2.5 w-2.5 shrink-0 animate-spin rounded-full border-2 border-slate-300 border-t-[#16a9c7]"
      />
      Opening reservation…
    </span>
  );
}
