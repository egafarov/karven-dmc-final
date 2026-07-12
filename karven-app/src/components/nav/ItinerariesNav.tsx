"use client";

// P2-CORE-2D B2 — Shared Itineraries sub-navigation component.
// Tested in ItinerariesNav.test.tsx (presentational core rendered via react-dom/server, node env).
//
// AQA-028: one shared sub-navigation for the five Itineraries modules. It REUSES the B1 model
// (ITINERARIES_LABEL, ITINERARIES_NAV_ITEMS, getActiveItinerariesNavItem) — no duplicated routes or
// labels and no local path-matching. Two exports:
//   - ItinerariesNav (default): the client wrapper that reads usePathname() and delegates.
//   - ItinerariesNavView (named): the pure presentational core taking an explicit pathname, so tests
//     render it with react-dom/server (repo convention: no jsdom, no next-navigation mock needed).
// B2 wires NO pages (see the "not imported by any page" pin in the test): the visible production UI is
// unchanged until B3. No new routes, no descriptions here, no icons/badges/counts, no new dependencies.

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ITINERARIES_LABEL,
  ITINERARIES_NAV_ITEMS,
  getActiveItinerariesNavItem,
} from "../../lib/nav/itinerariesNav";

/** Optional styling hook for the outer <nav>. No other props — labels/hrefs come from the B1 model. */
export interface ItinerariesNavProps {
  readonly className?: string;
}

/** Presentational core. Takes the active pathname explicitly so it renders with react-dom/server in
 *  tests (no usePathname / next-navigation mock). The active item is resolved ONLY via the B1 helper,
 *  so at most one item is ever marked current. Descriptions are intentionally not shown here. */
export function ItinerariesNavView({
  pathname,
  className,
}: {
  readonly pathname: string;
  readonly className?: string;
}) {
  const active = getActiveItinerariesNavItem(pathname);
  return (
    <nav
      aria-label={ITINERARIES_LABEL}
      className={
        "flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-slate-200" +
        (className ? " " + className : "")
      }
    >
      <span className="text-xs font-bold uppercase tracking-wide text-slate-500">{ITINERARIES_LABEL}</span>
      <ul className="flex flex-wrap gap-x-1 gap-y-1">
        {ITINERARIES_NAV_ITEMS.map((item) => {
          const isActive = active?.id === item.id;
          return (
            <li key={item.id}>
              <Link
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={
                  "inline-block border-b-2 px-3 py-2 text-sm transition-colors " +
                  (isActive
                    ? "border-[#16a9c7] font-semibold text-[#0c6f84]"
                    : "border-transparent font-medium text-slate-600 hover:text-[#0c6f84]")
                }
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Public client component: <ItinerariesNav />. Reads the live pathname and delegates to the view.
 *  usePathname() can be null outside the app router → treated as "" (nothing active). */
export default function ItinerariesNav({ className }: ItinerariesNavProps) {
  const pathname = usePathname();
  return <ItinerariesNavView pathname={pathname ?? ""} className={className} />;
}
