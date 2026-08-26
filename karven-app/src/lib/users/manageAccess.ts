// ROLE-USERS-01 — WHO MAY OPEN THE TEAM SCREEN. Pure, and DERIVED rather than re-typed.
//
// THE DEFECT THIS CLOSES, reported by the owner. A Supervisor opened Users from the Dashboard
// and found nothing there: no team list, no controls, one sentence saying the section was not
// for them. The tile was offered to all five roles and the route carried only an auth check, so
// `loadUsers()` ran, returned an empty result to a reader who could never fill it, and the
// screen rendered an empty table. That is a DEAD DOOR — an affordance that costs a click and a
// moment of self-doubt and gives nothing back.
//
// WHY THE ROLE LIST IS NOT WRITTEN HERE. `manage_users` is already a row in the capability
// matrix — the same table the Users screen itself renders. Typing ["admin", "master"] a fourth
// time would create a fourth thing to keep in step. This module READS that row, so the matrix
// the operator is shown and the door they meet agree by construction rather than by discipline.
//
// FAIL CLOSED. If that row is ever renamed or removed, the derived set is EMPTY and every role
// is refused — the safe direction — and the pin in manageAccessRoleUsers01.test.ts fails loudly
// rather than the door quietly opening.
//
// WHAT THIS MODULE DOES NOT DO. It does not touch a server write guard. `teamContext()` in
// app/users/actions.ts still decides create / role / office / deactivate, and `canMaintainUser()`
// still decides rename and set-password (Admin only, deliberately narrower). This answers ONE
// question — may this role open the screen at all — and it is the same authority `loadUsers()`
// has always applied, moved forward so it runs BEFORE the loader instead of inside it.
//
// PURE: no React, no DOM, no database client, no server runtime.

import { CAPABILITIES } from "../auth/capabilities";

/** The capability row this door is derived from. */
export const MANAGE_USERS_CAPABILITY = "manage_users";

/** The roles that may open and use the Team screen: read from the capability matrix once, at
 *  load, and frozen. Empty — and therefore refusing everyone — if the row ever disappears. */
export const USER_MANAGEMENT_ROLES: readonly string[] = Object.freeze(
  [...(CAPABILITIES.find((c) => c.key === MANAGE_USERS_CAPABILITY)?.roles ?? [])] as string[],
);

/**
 * May this role open the Team screen?
 *
 * Deny by default: anything that is not exactly one of the listed strings is refused —
 * `null`, `undefined`, `"Admin"`, an unknown future role, an object, an array. A role that
 * cannot be recognised is not a role that manages other people's access.
 */
export function canManageUsers(role: unknown): boolean {
  return USER_MANAGEMENT_ROLES.includes(typeof role === "string" ? role : "");
}

/** Is this href the Team screen? Exact, or followed by a slash — so a future `/users/<id>` goes
 *  with it, while a route that merely begins with the same letters (`/usersettings`) does not. */
export function isUsersHref(href: unknown): boolean {
  const h = typeof href === "string" ? href.split("?")[0].split("#")[0] : "";
  return h === "/users" || h.startsWith("/users/");
}

/** Drop the Team tile from a navigation list for a role that may not open it. Deliberately the
 *  same shape as `filterPartnerNav`, so the Dashboard composes the two and neither needs to know
 *  the other exists. Hiding a tile is DISCOVERABILITY, not access control — the route gate on
 *  /users is what actually refuses, and a hidden link on a guessable URL would be theatre alone. */
export function filterUsersNav<T extends { href: string }>(items: readonly T[], role: unknown): T[] {
  if (canManageUsers(role)) return [...items];
  return items.filter((i) => !isUsersHref(i.href));
}

/* ── THE AUTHORED REFUSAL ─────────────────────────────────────────────────────────────────────
 * Written for an operator, like the partner refusal it is modelled on. It names no table, no
 * policy, no role check and no mechanism: a refusal that explains the machinery tells an attacker
 * where to push and tells an honest colleague nothing they can act on. It says who to ask,
 * because the reader cannot fix this by themselves. */

/** The heading on the refusal panel for /users. */
export const USER_MANAGEMENT_DENIED_TITLE = "Users";

/** The body of that panel. Every clause is something the reader can act on. */
export const USER_MANAGEMENT_DENIED =
  "Team accounts, roles and offices are managed by Admin and Master users. Your own role is shown on the Dashboard. If you need an account created, a role or an office changed, or someone's access removed, ask your Admin or office Master.";
