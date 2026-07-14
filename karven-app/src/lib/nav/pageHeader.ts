// SLICE-01A — Canonical page-shell breadcrumb model (LEG-006 / LEG-026).
// PURE: no React, no DB, no Next. Presentational breadcrumb data consumed by the
// shared PageHeader (components/nav/PageHeader.tsx). Mirrors the ItinerariesNav
// convention: a pure model in lib/nav + a presentational view in components/nav.

/**
 * One breadcrumb node.
 * - A node WITH an href renders as a link (an ancestor you can navigate back to).
 * - A node WITHOUT an href renders as inert current-page text.
 * The LAST node is always the current page and must never be a fake link.
 */
export interface Breadcrumb {
  readonly label: string;
  readonly href?: string;
}

/** The canonical Dashboard ancestor. Dashboard always links deterministically to /dashboard. */
export const DASHBOARD_CRUMB: Breadcrumb = Object.freeze({ label: "Dashboard", href: "/dashboard" });

/**
 * Build a breadcrumb trail rooted at Dashboard.
 * `trail` are the section + current nodes in order; the final node should omit
 * its href (it is the current page). The Dashboard root is prepended for you.
 */
export function withDashboard(...trail: Breadcrumb[]): Breadcrumb[] {
  return [DASHBOARD_CRUMB, ...trail];
}

/** True when the node is the inert current-page node (no navigable href). */
export function isCurrentCrumb(b: Breadcrumb): boolean {
  return b.href == null || b.href === "";
}

/** Index of the last node (the current page) in a trail, or -1 when empty. */
export function currentIndex(trail: readonly Breadcrumb[]): number {
  return trail.length - 1;
}
