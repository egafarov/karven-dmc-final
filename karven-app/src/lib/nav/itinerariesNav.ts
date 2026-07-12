// P2-CORE-2D B1 — Itineraries navigation model (PURE: no DB / React / Next / Supabase / UI).
// Tested in itinerariesNav.test.ts.
//
// AQA-028: the five sales-itinerary modules (New Quotation, Saved Quotations, Itinerary Constructor,
// Templates, Tour Library) are scattered across the dashboard. This module is the single authoritative,
// immutable source of the "Itineraries" section — ordered items (stable id + label + href + description)
// plus pure active-route helpers. Later stages consume it: B2 = shared sub-nav component, B3 = dashboard
// group + page integration. B1 adds NO React, NO usePathname, NO page wiring, NO new routes.
//
// The route mapping is owner-LOCKED and preserves every existing route/deep link exactly: no /itineraries
// route, no nested /itineraries/* URLs, no aliases/redirects. Descriptions are copied verbatim from the
// current dashboard navCards (src/app/dashboard/page.tsx) as secondary text. Relative imports keep this
// resolvable under the vitest config (no "@/" alias), matching programmeItems.ts / constructorImport.ts.

/** Display label for the Itineraries section (owner-locked). */
export const ITINERARIES_LABEL = "Itineraries" as const;

/** Stable machine IDs: immutable, unique, unrelated to translated display text, safe as React keys.
 *  Identity is NEVER derived from an array index. */
export type ItinerariesNavItemId =
  | "new_quotation"
  | "saved_quotations"
  | "itinerary_constructor"
  | "templates"
  | "tour_library";

/** One Itineraries navigation entry. Pure data only: id + label + href + description.
 *  No icons / permissions / colors / UI classes / role logic (not required by repo conventions). */
export interface ItinerariesNavItem {
  readonly id: ItinerariesNavItemId;
  readonly label: string;
  readonly href: string;
  readonly description: string;
}

/** Recursively freeze so the exported collection cannot be mutated by callers (matches programmeItems.ts). */
function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object") {
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
    Object.freeze(o);
  }
  return o;
}

/** The authoritative, ordered, deeply-frozen Itineraries model. Order is owner-locked:
 *  New Quotation → Saved Quotations → Itinerary Constructor → Templates → Tour Library. */
export const ITINERARIES_NAV_ITEMS: readonly ItinerariesNavItem[] = deepFreeze([
  {
    id: "new_quotation",
    label: "New Quotation",
    href: "/quote",
    description: "Build & price a tour from the catalogue",
  },
  {
    id: "saved_quotations",
    label: "Saved Quotations",
    href: "/quotations",
    description: "Saved offers, versions, convert to booking",
  },
  {
    id: "itinerary_constructor",
    label: "Itinerary Constructor",
    href: "/constructor",
    description: "Drag-and-drop day-by-day planner",
  },
  {
    id: "templates",
    label: "Templates",
    href: "/templates",
    description: "Reusable program itineraries",
  },
  {
    id: "tour_library",
    label: "Tour Library",
    href: "/library",
    description: "Every tour calculated — filter, reuse, recalc",
  },
]);

/** Normalize a pathname for comparison. Next.js `usePathname()` returns the path WITHOUT query/hash;
 *  we still defensively strip `#hash` then `?query` (so query-bearing deep links such as
 *  `/quote?constructorId=...` still resolve — see deep-link compatibility), drop a trailing slash
 *  (except the root "/"), and collapse empty / whitespace / non-string input to "". Pure — it never
 *  mutates its argument (strings are immutable) and returns "" for anything unusable. */
function normalizeNavPathname(pathname: string): string {
  if (typeof pathname !== "string") return "";
  let p = pathname.trim();
  if (p === "") return "";
  const hashAt = p.indexOf("#");
  if (hashAt !== -1) p = p.slice(0, hashAt);
  const queryAt = p.indexOf("?");
  if (queryAt !== -1) p = p.slice(0, queryAt);
  if (p.length > 1) p = p.replace(/\/+$/, "");
  return p;
}

/** True when `pathname` equals the item's `href` or is a nested path beneath it (boundary-aware).
 *  Match = exact OR pathname starts with `href + "/"`. A bare `startsWith(href)` is FORBIDDEN — it would
 *  make "/quotations" match "/quote" and "/library-old" match "/library"; the trailing-slash boundary
 *  prevents both. Both inputs are normalized first. An empty or root ("/") href matches nothing. */
export function isItinerariesNavItemActive(pathname: string, href: string): boolean {
  const p = normalizeNavPathname(pathname);
  const h = normalizeNavPathname(href);
  if (p === "" || h === "" || h === "/") return false;
  return p === h || p.startsWith(h + "/");
}

/** Resolve the single active Itineraries item for a pathname, or `null`. Because the five hrefs are
 *  distinct sibling segments (none is a nested path of another), at most one can ever match — this never
 *  returns multiple. Returns the first match in canonical order for determinism. */
export function getActiveItinerariesNavItem(pathname: string): ItinerariesNavItem | null {
  const p = normalizeNavPathname(pathname);
  if (p === "") return null;
  for (const item of ITINERARIES_NAV_ITEMS) {
    if (isItinerariesNavItemActive(p, item.href)) return item;
  }
  return null;
}
