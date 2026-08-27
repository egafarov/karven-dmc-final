// ROLE-NAV-OFFICES-01 — WHO MAY OPEN THE OFFICES SECTION. Pure, and deliberately small.
//
// THE DECISION THIS CARRIES, made by the owner from alpha feedback ("Offices — не нужно
// показывать supervisor, regular, finance"). A Supervisor opened Offices from the Dashboard and
// found a catalogue they could not change. The rule the owner applied: if a role cannot change
// anything there AND gets no operational information from it, the section should not be shown.
//
// THE SECOND HALF OF THAT RULE WAS CHECKED, NOT ASSUMED. Office identity — id, code, name — is
// already handed to every screen where it is operationally needed, as a prop: /guides,
// /restaurants, /transport, /extra-services, the reservation detail page, /users and the
// itinerary-collaboration view all receive `offices=`. An operator who needs to know which office
// owns a supplier, a segment or a colleague sees it WHERE THAT DECISION IS MADE. What /offices
// adds on top, for a reader who cannot edit, is the co-work explainer and — in the read-only
// detail form — legal entity name, ops contact, registered address and the bank / settlement
// account. That last group is company-administrative, not operational. So nothing an operator
// needs is taken away here, and some data they never needed stops being on offer.
//
// THIS REVERSES AN EARLIER PIN, ON PURPOSE. ROLE-AFF-01 and ROLE-PIN-01 both recorded /offices as
// "read-only but still worth opening" and pinned the tile as visible to all five roles. That was
// a general principle — degrade, don't refuse — applied without asking what a non-admin actually
// gets. The owner has now answered that question for this page. The old pins are RESTATED in the
// tests with this reason attached, never silently deleted.
//
// WHY THE ROLE LIST IS WRITTEN HERE RATHER THAN DERIVED. `lib/users/manageAccess.ts` reads its
// roles from the `manage_users` capability row, because that row exists. No capability row covers
// offices. The nearest, `settings_company`, happens to hold the same two roles today — but
// borrowing it would mean that widening company settings later would silently open Offices too.
// That is a fail-OPEN coupling, so this module follows the other precedent in the repo,
// `lib/partner/catalogueAccess.ts`, and states its own frozen list.
//
// WHAT THIS MODULE DOES NOT DO. It does not change who may EDIT an office. `offices/page.tsx`
// still computes `isAdmin` and OfficesClient still refuses edit controls to everyone else,
// Master included. It answers ONE question — may this role open the section at all — and it
// changes no policy, no grant and no row-level rule. The database decides what is readable; this
// decides what is offered.
//
// PURE: no React, no DOM, no database client, no server runtime.

/** The two roles the Offices section is for. Master keeps the read-only view it has always had;
 *  editing stays Admin-only, decided elsewhere and unchanged by this slice. */
export const OFFICE_SECTION_ROLES = ["admin", "master"] as const;
export type OfficeSectionRole = (typeof OFFICE_SECTION_ROLES)[number];

/**
 * May this role open the Offices section?
 *
 * Deny by default: anything that is not exactly one of the two listed strings is refused —
 * `null`, `undefined`, `"Admin"`, an unknown future role, an object. A role that cannot be
 * recognised is not a role that reads the company's legal and settlement details.
 */
export function canOpenOffices(role: unknown): boolean {
  return (OFFICE_SECTION_ROLES as readonly string[]).includes(typeof role === "string" ? role : "");
}

/** Is this href the Offices section? Exact, or followed by a slash — so a future `/offices/<id>`
 *  goes with it, while a route that merely begins with the same letters does not. */
export function isOfficesHref(href: unknown): boolean {
  const h = typeof href === "string" ? href.split("?")[0].split("#")[0] : "";
  return h === "/offices" || h.startsWith("/offices/");
}

/** Drop the Offices tile from a navigation list for a role that may not open it. Deliberately the
 *  same shape as `filterPartnerNav` and `filterUsersNav`, so the Dashboard composes all three and
 *  none of them needs to know the others exist. Hiding a tile is DISCOVERABILITY, not access
 *  control — the route gate on /offices is what actually refuses. */
export function filterOfficesNav<T extends { href: string }>(items: readonly T[], role: unknown): T[] {
  if (canOpenOffices(role)) return [...items];
  return items.filter((i) => !isOfficesHref(i.href));
}

/* ── THE AUTHORED REFUSAL ─────────────────────────────────────────────────────────────────────
 * Written for an operator, like the two refusals it is modelled on. It names no table, no policy,
 * no role check and no mechanism, and it says who to ask — because the reader cannot fix this by
 * themselves.
 *
 * IT NAMES ADMIN, AND ONLY ADMIN. The first draft of this sentence read "Offices are managed by
 * Admin and Master users", borrowed from the /users refusal where that sentence is TRUE —
 * canManageUsers is Admin and Master. Here it was false in a way that would have cost somebody a
 * wasted conversation: opening the section is Admin and Master, but MANAGING an office is Admin
 * alone. `offices/page.tsx` computes `isAdmin`, OfficesClient disables every field without it and
 * tells a Master reader so in its own banner, and `offices/actions.ts` refuses on
 * `ctx.role !== "admin"`. A refusal that sends the reader to somebody who also cannot help is
 * worse than no refusal at all, so this one names the role that can actually do the work.
 *
 * The door and the deed are two different questions, and this module only answers the door. */

/** The heading on the refusal panel for /offices. */
export const OFFICE_SECTION_DENIED_TITLE = "Offices";

/** The body of that panel. Every clause is something the reader can act on. */
export const OFFICE_SECTION_DENIED =
  "Offices are set up by your Admin. The office a quotation, reservation or supplier belongs to is already shown on those screens. If office details need to be added or changed, ask your Admin.";
