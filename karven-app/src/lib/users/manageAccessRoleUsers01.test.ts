// ROLE-USERS-01 — THE TEAM DOOR: predicate, tile, route gate, refusal.
//
// The slice that stops /users being a dead door. The owner's report was concrete: a Supervisor
// opens Users from the Dashboard and finds nothing there. This file proves the three layers that
// answer it, in the order a request meets them —
//   1. the PREDICATE, executed, deriving its role set from the `manage_users` capability row;
//   2. the TILE, filtered out of the real parsed Dashboard list for roles that may not open it;
//   3. the ROUTE, refusing in place BEFORE the team loader or the office query is issued.
//
// EVIDENCE CLASS. Everything about the pure module and the nav filter is EXECUTED against the
// shipped code. Claims about the page and the refusal component are SOURCE-DERIVED — vitest runs
// `environment: "node"` and UsersPage is an async server component that reads Supabase, so no
// harness here can render it — and every such claim reads COMMENT-STRIPPED text and says
// `[source]`, because a guard a comment can satisfy is not a guard.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CAPABILITIES, ALL_ROLES } from "../auth/capabilities";
import {
  canManageUsers, filterUsersNav, isUsersHref,
  MANAGE_USERS_CAPABILITY, USER_MANAGEMENT_ROLES,
  USER_MANAGEMENT_DENIED, USER_MANAGEMENT_DENIED_TITLE,
} from "./manageAccess";
import { canMaintainUser, USER_MAINTENANCE_ROLES } from "./teamWriteOutcome";
import { filterPartnerNav, PARTNER_CATALOGUE_ROLES } from "../partner/catalogueAccess";
import { filterOfficesNav } from "../office/manageAccess";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const code = (...p: string[]): string => strip(raw(...p));
const count = (hay: string, needle: string): number => hay.split(needle).length - 1;

const dash = code("app", "dashboard", "page.tsx");
const usersPage = code("app", "users", "page.tsx");

/** The Dashboard's module tiles, parsed from the shipped `navCards` literal rather than copied,
 *  so this file notices when the list changes instead of when someone remembers to update it. */
function navCards(): { href: string }[] {
  const at = dash.indexOf("const navCards");
  const end = dash.indexOf("];", at);
  if (at < 0 || end < 0) return [];
  return Array.from(dash.slice(at, end).matchAll(/href:\s*"([^"]+)"/g)).map((m) => ({ href: m[1] }));
}

/** What each role is actually offered, running the SHIPPED composition of the two filters. */
const offered = (role: unknown): string[] =>
  filterOfficesNav(filterUsersNav(filterPartnerNav(navCards(), role), role), role).map((x) => x.href);

/* ═══════════ §1 — THE PREDICATE, DERIVED AND EXECUTED ═══════════ */

describe("ROLE-USERS-01 §1 — who may open the Team screen", () => {
  it("reads its roles from the manage_users capability row, not from a fourth copy of the list", () => {
    const row = CAPABILITIES.find((c) => c.key === MANAGE_USERS_CAPABILITY);
    expect(row, "non-vacuity: the capability row this door is derived from exists").toBeTruthy();
    expect(row!.roles, "the matrix row itself").toEqual(["admin", "master"]);
    expect([...USER_MANAGEMENT_ROLES], "…and the door is that row, not a restatement of it")
      .toEqual([...row!.roles]);
    // The derivation is what makes the screen's own matrix card and this door incapable of
    // disagreeing. If the row is renamed the set is empty and EVERYONE is refused — fail closed.
    expect(code("lib", "users", "manageAccess.ts"), "[source] derived, never re-typed")
      .toContain('CAPABILITIES.find((c) => c.key === MANAGE_USERS_CAPABILITY)?.roles');
    expect(code("lib", "users", "manageAccess.ts"), "[source] and no inline role list of its own")
      .not.toContain('["admin"');
  });

  it("admits exactly Admin and Master", () => {
    expect(canManageUsers("admin")).toBe(true);
    expect(canManageUsers("master")).toBe(true);
    for (const role of ["supervisor", "finance", "regular"])
      expect(canManageUsers(role), `${role} is refused`).toBe(false);
  });

  it("denies by default — unknown, malformed, miscased and future roles", () => {
    for (const role of ["", "Admin", "MASTER", "administrator", "owner", "superuser", "root"])
      expect(canManageUsers(role), `${role || "(empty)"} is refused`).toBe(false);
    for (const role of [null, undefined, 0, 1, true, {}, [], ["admin"], () => "admin"])
      expect(canManageUsers(role), "a role that cannot be recognised is refused").toBe(false);
  });

  it("the role set cannot be widened at runtime", () => {
    expect(Object.isFrozen(USER_MANAGEMENT_ROLES), "the derived set is frozen").toBe(true);
  });

  it("every one of the five known roles gets a definite answer", () => {
    const yes = ALL_ROLES.filter((r) => canManageUsers(r));
    expect([...yes], "the two, and only the two").toEqual(["admin", "master"]);
  });
});

/* ═══════════ §2 — THE HREF TEST ═══════════ */

describe("ROLE-USERS-01 §2 — which links the filter recognises", () => {
  it("matches /users and anything under it", () => {
    for (const h of ["/users", "/users/", "/users/abc", "/users?tab=roles", "/users#top"])
      expect(isUsersHref(h), h).toBe(true);
  });

  it("does not match a route that merely starts with the same letters", () => {
    for (const h of ["/usersettings", "/user", "/users-report", "/reservations", "/partners", ""])
      expect(isUsersHref(h), h).toBe(false);
  });

  it("a non-string href is not a Team link", () => {
    for (const h of [null, undefined, 0, {}, []]) expect(isUsersHref(h)).toBe(false);
  });
});

/* ═══════════ §3 — THE TILE, PER ROLE, OVER THE REAL LIST ═══════════ */

describe("ROLE-USERS-01 §3 — what each role is offered on the Dashboard", () => {
  it("non-vacuity: the tile list really was parsed from the shipped page", () => {
    expect(navCards().length, "[source] module tiles in navCards").toBe(16);
    expect(navCards().map((x) => x.href)).toContain("/users");
    expect(navCards().map((x) => x.href)).toContain("/partners");
  });

  it("Admin and Master are still offered Users", () => {
    for (const role of ["admin", "master"]) expect(offered(role), role).toContain("/users");
  });

  it("Supervisor, Finance and Regular are not — this is the behaviour change", () => {
    for (const role of ["supervisor", "finance", "regular"])
      expect(offered(role), `${role} no longer sees the dead door`).not.toContain("/users");
  });

  it("the Users filter removes the Users tile and NOTHING else", () => {
    const all = navCards().map((x) => x.href);
    for (const role of ALL_ROLES) {
      const removed = all.filter((h) => !filterUsersNav(navCards(), role).map((x) => x.href).includes(h));
      expect(removed, `${role}: this filter's whole effect`)
        .toEqual(canManageUsers(role) ? [] : ["/users"]);
    }
  });

  it("an unknown or missing role is offered neither Users nor Partners", () => {
    for (const role of [null, undefined, "", "auditor", {}]) {
      expect(offered(role), "unknown role: no Team door").not.toContain("/users");
      expect(offered(role), "unknown role: no catalogue either").not.toContain("/partners");
    }
  });

  it("the filters are composed, not merged, and the Dashboard calls each exactly once", () => {
    // RESTATED by ROLE-NAV-OFFICES-01 — was "the two filters". A third joined them, composed the
    // same way. What this test defends is the SHAPE — one named predicate per decision, never a
    // single general pass — and that shape is intact.
    expect(count(dash, "filterPartnerNav("), "[source]").toBe(1);
    expect(count(dash, "filterUsersNav("), "[source]").toBe(1);
    expect(count(dash, "filterOfficesNav("), "[source]").toBe(1);
    expect(dash, "[source] the rendered list is the composition of all three")
      .toContain("const modules = filterOfficesNav(filterUsersNav(filterPartnerNav(navCards, role), role), role);");
    expect(count(dash, "navCards.filter("), "[source] and navCards is not filtered any other way").toBe(0);
  });
});

/* ═══════════ §4 — THE ROUTE GATE ═══════════ */

describe("ROLE-USERS-01 §4 — /users refuses in place", () => {
  const GATE = "if (!canManageUsers(role)) return <TeamDenied />;";

  it("[source] the gate exists, in the shape every other route gate in this repo uses", () => {
    expect(usersPage, "[source] a role predicate that returns an authored panel").toContain(GATE);
    expect(/if \(!can[A-Za-z]+\([^)]*\)\)\s*return </.test(usersPage),
      "[source] and it matches the mechanical route-gate shape roleNavMatrixRolePin01 counts").toBe(true);
  });

  it("[source] the refusal returns BEFORE the team loader runs — no empty table, no listing", () => {
    const gateAt = usersPage.indexOf(GATE);
    const loadAt = usersPage.indexOf("loadUsers(");
    const officeAt = usersPage.indexOf('.from("office")');
    expect(gateAt, "non-vacuity: the gate is present").toBeGreaterThan(-1);
    expect(loadAt, "non-vacuity: the loader call is present").toBeGreaterThan(-1);
    expect(officeAt, "non-vacuity: the office query is present").toBeGreaterThan(-1);
    // This is the whole difference between a door and a rendering choice. Before this slice the
    // loader ran first and answered `{ isAdmin: false, users: [] }`, which the screen rendered.
    expect(gateAt, "[source] the gate precedes the team listing").toBeLessThan(loadAt);
    expect(gateAt, "[source] …and precedes the office query too").toBeLessThan(officeAt);
    expect(count(usersPage, "loadUsers("), "[source] one loader call, on one path").toBe(1);
  });

  it("[source] Admin and Master still reach the full screen", () => {
    expect(usersPage, "[source] the real screen is still rendered past the gate")
      .toContain("<UsersClient result={result} offices={offices ?? []} />");
    expect(usersPage.indexOf("<UsersClient"), "[source] …and only past it")
      .toBeGreaterThan(usersPage.indexOf(GATE));
  });

  it("[source] sign-in behaviour is untouched: the auth check still runs first", () => {
    const authAt = usersPage.indexOf('if (!user) redirect("/login");');
    expect(authAt, "[source] the session check is still there").toBeGreaterThan(-1);
    expect(authAt, "[source] and still comes before the role gate").toBeLessThan(usersPage.indexOf(GATE));
    expect(count(usersPage, 'redirect("/login")'), "[source] exactly one, unchanged").toBe(1);
    expect(usersPage, "[source] a refused role is NOT bounced to another page")
      .not.toContain('redirect("/dashboard")');
  });

  it("[source] the loader keeps its own independent refusal — the gate did not replace it", () => {
    // Defence in depth. Removing the page gate must not silently open the data path, so
    // loadUsers still answers an empty result to anyone outside admin/master on its own.
    expect(code("lib", "users", "list.ts"), "[source] the loader still decides for itself")
      .toContain('const isAdmin = ["admin", "master"].includes(me?.role ?? "");');
    expect(code("lib", "users", "list.ts"), "[source] …and still returns nothing when it says no")
      .toContain("if (!isAdmin) return { isAdmin: false, serviceKey: false, canMaintain: false, users: [] };");
  });
});

/* ═══════════ §5 — THE REFUSAL SCREEN ═══════════ */

describe("ROLE-USERS-01 §5 — what a refused reader is shown", () => {
  const denied = code("app", "users", "TeamDenied.tsx");

  /** Every string that must never reach an operator's screen, per the standing UI rule. */
  const RAW_TECHNICAL = [
    "digest", "Application error", "PGRST", "42501", "permission denied", "row-level",
    "constraint", "foreign key", "TypeError", "Failed to fetch", "client-side exception",
    "server-side exception", "Internal Server Error",
  ];

  it("the authored copy contains no raw technical text", () => {
    const shown = `${USER_MANAGEMENT_DENIED_TITLE} ${USER_MANAGEMENT_DENIED}`;
    expect(shown.length, "non-vacuity: there is a sentence to check").toBeGreaterThan(80);
    for (const term of RAW_TECHNICAL)
      expect(shown.toLowerCase(), `the refusal must not say "${term}"`).not.toContain(term.toLowerCase());
  });

  it("it names no mechanism — no table, policy, role check or status code", () => {
    const low = USER_MANAGEMENT_DENIED.toLowerCase();
    for (const term of ["profile", "supabase", "rls", "policy", "403", "401", "forbidden", "unauthorized", "unauthorised", "token", "session"])
      expect(low, `the refusal must not name "${term}"`).not.toContain(term);
  });

  it("it says who to ask, because the reader cannot fix this alone", () => {
    expect(USER_MANAGEMENT_DENIED).toContain("ask your Admin or office Master");
    expect(USER_MANAGEMENT_DENIED, "and who does hold the authority").toContain("Admin and Master");
  });

  it("[source] the panel renders the authored constants rather than inlining a sentence", () => {
    expect(denied, "[source]").toContain("{USER_MANAGEMENT_DENIED_TITLE}");
    expect(denied, "[source]").toContain("{USER_MANAGEMENT_DENIED}");
    expect(denied, "[source] the copy has one home").not.toContain("Team accounts, roles and offices are managed");
  });

  it("[source] it offers a way out of the dead end", () => {
    expect(denied, "[source] back to somewhere useful").toContain('href="/dashboard"');
    expect(denied, "[source] and to the work they actually do").toContain('href="/reservations"');
  });

  it("[source] the refusal path touches no team data at all", () => {
    for (const forbidden of ["loadUsers", "createClient", "UsersClient", "auth.admin"])
      expect(denied, `[source] the panel must not reach for ${forbidden}`).not.toContain(forbidden);
  });
});

/* ═══════════ §6 — WHAT THIS SLICE DID NOT TOUCH ═══════════ */

describe("ROLE-USERS-01 §6 — the guards and neighbours that must not move", () => {
  it("the server write guard for the Team controls is unchanged, and agrees with the door", () => {
    const actions = code("app", "users", "actions.ts");
    expect(actions, "[source] teamContext still decides create / role / office / deactivate")
      .toContain('return ["admin", "master"].includes(ctx.role) ? { ok: true, ctx } : { ok: false };');
    // The screen door and the write guard are two separate decisions on purpose. What must never
    // differ is WHO they admit — a door narrower than its guard hides work that would succeed, and
    // a door wider than its guard shows buttons that refuse.
    expect([...USER_MANAGEMENT_ROLES], "the door admits exactly whom the actions honour")
      .toEqual(["admin", "master"]);
  });

  it("rename and set-password stay Admin-only — narrower, and not widened by this slice", () => {
    expect([...USER_MAINTENANCE_ROLES]).toEqual(["admin"]);
    expect(canMaintainUser("admin")).toBe(true);
    expect(canMaintainUser("master"), "a Master may open the screen but still not rename or reset").toBe(false);
    expect(canManageUsers("master"), "…which is exactly why these are two predicates").toBe(true);
  });

  it("/partners behaves exactly as before", () => {
    expect([...PARTNER_CATALOGUE_ROLES]).toEqual(["admin", "master"]);
    for (const role of ["admin", "master"]) expect(offered(role), role).toContain("/partners");
    for (const role of ["supervisor", "finance", "regular"])
      expect(offered(role), role).not.toContain("/partners");
    expect(code("app", "partners", "page.tsx"), "[source] its route gate is untouched")
      .toContain("if (!canUsePartnerCatalogue(role)) return <CatalogueDenied />;");
  });

  it("the useful read-only pages are still offered to every role — the wrong fix, refused", () => {
    // "Hide everything this role cannot edit" would take these away. Each is read-only or
    // degraded for at least one role and each still carries information that role needs.
    // RESTATED by ROLE-NAV-OFFICES-01: /offices left this list when the owner found no
    // operational information behind it for Supervisor, Finance or Regular. The four that remain
    // each still carry something the role needs, which is the test this list is really applying.
    for (const role of ALL_ROLES)
      for (const href of ["/settings", "/reports", "/suppliers", "/reservations"])
        expect(offered(role), `${role} must still be offered ${href}`).toContain(href);
  });

  it("this slice added no migration and no schema change", () => {
    const page = code("app", "users", "page.tsx");
    for (const forbidden of ["supabase_migrations", "alter table", "create policy", "grant "])
      expect(page.toLowerCase(), `[source] no ${forbidden}`).not.toContain(forbidden);
  });
});
