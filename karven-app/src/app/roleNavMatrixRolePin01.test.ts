// ROLE-PIN-01 — THE ROLE × NAVIGATION × ROUTE-GATE BASELINE. TESTS ONLY; NOTHING HERE ASKS FOR A
// CHANGE.
//
// WHY THIS FILE EXISTS. The owner noticed that a Supervisor can open the Users section and finds
// nothing there — no team list, no controls, one sentence saying the section is not for them. The
// audit that followed found the same shape is possible almost everywhere, because the Dashboard
// filters exactly ONE of its twenty-one links by role. Later slices will change that. A change to
// navigation is invisible in a diff — a tile that stops rendering leaves no trace in the file that
// stopped rendering it — so the state BEFORE the change is written down here first, in assertions,
// and every later slice must edit this file deliberately to move it.
//
// THE DANGEROUS FAILURE MODE THIS FILE GUARDS AGAINST. "Hide what the role cannot edit" is the
// obvious fix and it is wrong. `/settings`, `/offices`, `/reports`, `/suppliers` and the reservation
// detail page are all read-only or degraded for some roles and all of them carry information those
// roles need. Section 6 pins them as MUST STAY VISIBLE, so a future hide-everything pass fails here
// rather than in production.
//
// WHAT THIS FILE IS NOT. It is not a statement that the current matrix is correct. Several pins
// below describe defects on purpose — `/pricing` has no authentication — and say so in the
// assertion message. A pin that fails after a fix is a pin doing its job: update the baseline in
// the same slice that changes the behaviour.
//
// WHAT HAS MOVED SINCE THE BASELINE WAS WRITTEN.
//   · ROLE-USERS-01 closed the dead door. `/users` is now filtered out of the Dashboard for
//     Supervisor, Finance and Regular, and the route refuses in place with an authored panel
//     instead of rendering an empty table. The matrix line for those three roles moved 20 → 19,
//     the route-gate inventory moved 2 → 3, and §9's DECISION 1 is taken rather than open.
//     Every one of those edits is here because a pin failed first — four of them did — which is
//     the mechanism this file exists to provide. The one thing that slice deliberately did NOT do
//     is relocate the read-only capability matrix; §9 still pins that as open.
//
// EVIDENCE CLASS, STATED ONCE. `vitest.config.ts` runs `environment: "node"`, and the Dashboard is
// an async server component that reads Supabase. No harness in this repo can render it for a role
// and read the resulting DOM. So:
//   · every claim about a PURE MODULE (filterPartnerNav, canUsePartnerCatalogue, canMaintainUser,
//     canSeeProfit, ITINERARIES_NAV_ITEMS, CAPABILITIES) is EXECUTED against the shipped code;
//   · every claim about a PAGE or a CLIENT COMPONENT is SOURCE-DERIVED and marked `[source]` in its
//     assertion message.
// Section 2 deliberately runs the REAL filters over the REAL parsed tile list — the whole shipped
// composition, not one half of it — so the role × tile matrix is executed rather than described.
//
// AND THE RULE THAT MAKES `[source]` MEAN SOMETHING. Every source-derived claim in this file reads
// COMMENT-STRIPPED text, through `code()`. A commented-out `redirect("/login")` is prose that spells
// a session check; it is not a session check, and a guard that cannot tell the two apart is not
// pinning shipped behaviour — it is pinning the presence of a string. The ONE deliberate exception
// is §5's non-vacuity guard, which compares stripped against raw precisely to prove the stripping
// removed prose and not code; it says so at the assertion.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
// Relative, not "@/" — itinerariesNav.ts records that the alias does not resolve under vitest.
import { ITINERARIES_NAV_ITEMS, ITINERARIES_LABEL } from "../lib/nav/itinerariesNav";
import { filterPartnerNav, canUsePartnerCatalogue, isPartnerCatalogueHref, PARTNER_CATALOGUE_ROLES } from "../lib/partner/catalogueAccess";
// ROLE-USERS-01 — the second nav predicate. Imported here so the matrix below runs the SHIPPED
// composition of both filters rather than one of them.
import { filterUsersNav, canManageUsers, isUsersHref, USER_MANAGEMENT_ROLES, USER_MANAGEMENT_DENIED } from "../lib/users/manageAccess";
import { filterOfficesNav, canOpenOffices, isOfficesHref, OFFICE_SECTION_ROLES, OFFICE_SECTION_DENIED } from "../lib/office/manageAccess";
import { ALL_ROLES, CAPABILITIES, roleHas, type Role } from "../lib/auth/capabilities";
import { canMaintainUser, USER_MAINTENANCE_ROLES } from "../lib/users/teamWriteOutcome";
import { canSeeProfit, canSeeAllOfficeFinance } from "../lib/finance/visibility";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..");
/** File bytes, newline-normalised. Deliberately NOT used by any assertion: `code()` is the only
 *  reader this file's claims are allowed to go through. The one comparison that legitimately needs
 *  un-stripped text — §5's non-vacuity guard — carries its own copy as `rawSrc` and says why. */
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
/** Comment-stripped, for the reason every guard file in this repo strips: this codebase explains
 *  itself at length, and a claim about SHIPPED CODE must never be satisfied by prose about it. */
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const code = (...p: string[]): string => strip(raw(...p));
const count = (hay: string, needle: string): number => hay.split(needle).length - 1;

const dash = code("app", "dashboard", "page.tsx");

/** Every `href` inside the Dashboard's `navCards` array literal, in source order.
 *
 *  Parsed rather than hardcoded: the point of this file is to notice when the list changes, and a
 *  hardcoded copy would only notice when someone remembered to update the copy. The slice runs from
 *  `const navCards` to the first `];`, which terminates that literal — the array holds only flat
 *  object literals, so no nested `];` can appear inside it. */
function navCardHrefs(): string[] {
  const at = dash.indexOf("const navCards");
  if (at < 0) return [];
  const end = dash.indexOf("];", at);
  if (end < 0) return [];
  return Array.from(dash.slice(at, end).matchAll(/href:\s*"([^"]+)"/g)).map((m) => m[1]);
}

/** Every `page.tsx` under `src/app`, as a route path.
 *
 *  `src` is COMMENT-STRIPPED, and that is the point. §5 asks this list which routes check the
 *  session and which gate on a role — both are claims about SHIPPED CODE. A page whose
 *  `if (!user) redirect("/login");` has been commented out no longer checks the session, however
 *  plainly the comment still spells one, and it must read as unauthenticated here.
 *
 *  `rawSrc` is kept beside it for exactly one use: §5's non-vacuity guard compares the two lengths
 *  to prove the stripping removed prose and not code. Nothing else may assert on `rawSrc`. */
function allPages(): { route: string; src: string; rawSrc: string }[] {
  const out: { route: string; src: string; rawSrc: string }[] = [];
  const walk = (dir: string, rel: string[]): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p, [...rel, e.name]);
      else if (e.name === "page.tsx") {
        const rawSrc = readFileSync(p, "utf8").replace(/\r\n/g, "\n");
        out.push({ route: "/" + rel.join("/"), src: strip(rawSrc), rawSrc });
      }
    }
  };
  walk(join(SRC, "app"), []);
  return out.sort((a, b) => a.route.localeCompare(b.route));
}

/** A ROLE ROUTE GATE, defined mechanically so a new one cannot be added without this file noticing:
 *  a page that refuses to render its content on a role predicate. Today exactly one shape exists —
 *  `if (!canUsePartnerCatalogue(role)) return <CatalogueDenied />;` — and the pattern is written
 *  against the SHAPE (`if (!canXxx(...)) return <`) rather than against that one predicate name. */
const ROLE_GATE = /if \(!can[A-Za-z]+\([^)]*\)\)\s*return </;

/* ═══════════ §1 — WHAT THE DASHBOARD OFFERS ═══════════ */

describe("ROLE-PIN-01 §1 — the Dashboard's navigation inventory", () => {
  it("offers 16 module tiles, in this order", () => {
    expect(navCardHrefs(), "[source] the Modules group, parsed from the navCards literal").toEqual([
      "/reservations", "/holds", "/partners", "/suppliers", "/hotels", "/landmarks", "/restaurants",
      "/guides", "/transport", "/optionals", "/extra-services", "/reports", "/settings", "/offices",
      "/users", "/pricing",
    ]);
  });

  it("offers 5 itinerary tiles, from the shared model", () => {
    expect(ITINERARIES_LABEL).toBe("Itineraries");
    expect(ITINERARIES_NAV_ITEMS.map((i) => i.href), "executed against the shipped nav model")
      .toEqual(["/quote", "/quotations", "/constructor", "/templates", "/library"]);
  });

  it("21 navigation affordances in total — the number every later slice moves", () => {
    expect(navCardHrefs().length + ITINERARIES_NAV_ITEMS.length).toBe(21);
  });

  it("THREE of the 21 are role-filtered — /partners (PCL-01), /users (ROLE-USERS-01), /offices (ROLE-NAV-OFFICES-01)", () => {
    // The whole of the role logic on this page is two composed calls. Pinning the CALLS and the
    // ABSENCE of any other filtering is what keeps "which tiles vary by role" a checkable claim
    // rather than an opinion.
    expect(count(dash, "filterPartnerNav("), "[source] the catalogue filter, once").toBe(1);
    expect(count(dash, "filterUsersNav("), "[source] the team filter, once").toBe(1);
    // RESTATED by ROLE-NAV-OFFICES-01 — the third named filter, added the same way as the first two.
    expect(count(dash, "filterOfficesNav("), "[source] the offices filter, once").toBe(1);
    expect(dash, "[source] …and their composition is what produces the rendered list")
      .toContain("const modules = filterOfficesNav(filterUsersNav(filterPartnerNav(navCards, role), role), role);");
    // COMPOSED, NOT MERGED. Two named predicates, each with its own route gate and its own
    // authored refusal — deliberately not one general "hide what this role cannot edit" pass,
    // which is the wrong fix and which §6 exists to make fail here rather than in production.
    expect(count(dash, "filterNav("), "[source] no general-purpose role filter appeared").toBe(0);
    expect(count(dash, "navCards.filter("), "[source] navCards is not filtered any other way").toBe(0);
    expect(dash, "[source] the Modules group renders the filtered list").toContain("modules.map(");
    expect(dash, "[source] the Itineraries group renders the model with NO filter at all")
      .toContain("ITINERARIES_NAV_ITEMS.map(");
    expect(dash, "[source] …and the itinerary items are not filtered on the way in")
      .not.toContain("ITINERARIES_NAV_ITEMS.filter(");
    // The nav model itself carries no role field, so there is nothing for a filter to read.
    for (const item of ITINERARIES_NAV_ITEMS)
      expect(Object.keys(item).sort(), "the itinerary model is id/label/href/description only")
        .toEqual(["description", "href", "id", "label"]);
  });
});

/* ═══════════ §2 — THE ROLE × TILE MATRIX, EXECUTED ═══════════ */

describe("ROLE-PIN-01 §2 — what each role can currently click", () => {
  // The REAL predicates over the REAL parsed list, composed exactly as the Dashboard composes
  // them. Not a description of the matrix: the matrix. ROLE-USERS-01 corrected this helper — it
  // used to run filterPartnerNav ALONE, so it kept answering "20" for three roles after the
  // Dashboard had already stopped offering them /users. A matrix that runs half the shipped
  // pipeline is a description again.
  const modulesFor = (role: string): string[] =>
    filterOfficesNav(
      filterUsersNav(filterPartnerNav(navCardHrefs().map((href) => ({ href })), role), role), role,
    ).map((x) => x.href);
  const totalFor = (role: string): number => modulesFor(role).length + ITINERARIES_NAV_ITEMS.length;

  it("Admin and Master see all 21, including Partners and Users", () => {
    for (const role of ["admin", "master"]) {
      expect(totalFor(role), `${role} total`).toBe(21);
      expect(modulesFor(role), `${role} keeps the partner catalogue`).toContain("/partners");
      expect(modulesFor(role), `${role} keeps Users — and can actually use it`).toContain("/users");
    }
  });

  it("Supervisor, Finance and Regular see 18 — Partners, Users and now Offices are gone", () => {
    // RESTATED by ROLE-NAV-OFFICES-01 — was 19, with two doors closed. The third closed on the
    // owner's decision that a page they cannot edit and get nothing operational from should not
    // be offered. Each of the three closures has its own predicate and its own authored refusal.
    for (const role of ["supervisor", "finance", "regular"]) {
      expect(totalFor(role), `${role} total`).toBe(18);
      expect(modulesFor(role), `${role} loses the offices catalogue`).not.toContain("/offices");
      expect(modulesFor(role), `${role} loses the partner catalogue`).not.toContain("/partners");
      // ROLE-USERS-01 — this line used to read `.toContain("/users")` with a comment saying
      // "CURRENT BEHAVIOUR, NOT DESIRED". The dead door is closed: the tile is gone AND /users
      // now refuses in place, so the two halves of the fix are pinned together (see §3).
      expect(modulesFor(role), `${role} is no longer offered a door that shows them nothing`)
        .not.toContain("/users");
    }
  });

  it("exactly three tiles vary by role, and every other tile is identical for all five", () => {
    // RESTATED by ROLE-NAV-OFFICES-01 — was two. The shape of the claim is what matters and it
    // holds: each varying tile is named by its OWN predicate, so "which tiles vary" stays a
    // checkable list rather than the output of a general "can this role edit it" sweep.
    const varies = (h: string): boolean => isPartnerCatalogueHref(h) || isUsersHref(h) || isOfficesHref(h);
    const invariant = navCardHrefs().filter((h) => !varies(h));
    expect(invariant.length, "13 of the 16 module tiles are the same for everyone").toBe(13);
    for (const role of ALL_ROLES)
      expect(modulesFor(role).filter((h) => !varies(h)), `${role}: no tile but Partners, Users and Offices varies`)
        .toEqual(invariant);
  });

  it("an unrecognised role is offered neither of the two", () => {
    // Deny by default, end to end: a null/absent/future role reaches the Dashboard as the string
    // fallback "regular" today, but the predicates must refuse the raw values too.
    for (const role of [null, undefined, "", "auditor", "Admin", {}, []] as unknown[]) {
      const hrefs = filterOfficesNav(
        filterUsersNav(filterPartnerNav(navCardHrefs().map((href) => ({ href })), role), role), role,
      ).map((x) => x.href);
      expect(hrefs, "unknown role: no catalogue").not.toContain("/partners");
      expect(hrefs, "unknown role: no team door").not.toContain("/users");
      expect(hrefs, "unknown role: no offices either").not.toContain("/offices");
      // RESTATED by ROLE-NAV-OFFICES-01: was 14. Three doors close for an unknown role now, not two.
      expect(hrefs.length, "…and nothing else is taken away either").toBe(13);
    }
  });

  it("the five roles are the five this matrix covers", () => {
    expect([...ALL_ROLES].sort()).toEqual(["admin", "finance", "master", "regular", "supervisor"]);
  });
});

/* ═══════════ §3 — /users: THE DEAD DOOR, CLOSED ═══════════ */

describe("ROLE-PIN-01 §3 — /users after ROLE-USERS-01 (the defect this baseline was written for)", () => {
  const page = code("app", "users", "page.tsx");
  const list = code("lib", "users", "list.ts");
  const client = code("app", "users", "UsersClient.tsx");
  const actions = code("app", "users", "actions.ts");
  const GATE = "if (!canManageUsers(role)) return <TeamDenied />;";

  it("the tile is still authored ONCE — the filter decides, not a second literal", () => {
    expect(navCardHrefs(), "[source] /users is still one unconditional entry in navCards").toContain("/users");
    expect(count(dash, 'href: "/users"'), "[source] authored once, not once per audience").toBe(1);
    // What changed is the pipeline, not the list. A tile authored twice — one copy per audience —
    // is how two descriptions of the same door start to disagree.
    for (const role of ["admin", "master"]) expect(canManageUsers(role), `${role} keeps it`).toBe(true);
    for (const role of ["supervisor", "finance", "regular"])
      expect(canManageUsers(role), `${role} is filtered out`).toBe(false);
  });

  it("the ROUTE has an auth check AND a role gate, in that order", () => {
    expect(page, "[source] signed-out users are still sent to /login").toContain('redirect("/login")');
    expect(ROLE_GATE.test(page), "[source] a wrong-role user is now refused AT THE ROUTE").toBe(true);
    expect(page, "[source] …by the named predicate, not by a fresh role literal").toContain(GATE);
    expect(page, "[source] and no inline role list appeared on the page").not.toContain('["admin"');
    const authAt = page.indexOf('redirect("/login")');
    const gateAt = page.indexOf(GATE);
    const loadAt = page.indexOf("loadUsers(");
    expect(authAt, "[source] non-vacuity: the session check is present").toBeGreaterThan(-1);
    expect(loadAt, "[source] non-vacuity: the loader call is present").toBeGreaterThan(-1);
    expect(gateAt, "[source] session first").toBeGreaterThan(authAt);
    // THE POINT OF THE WHOLE SLICE. A refused reader's request never reaches the team listing.
    expect(loadAt, "[source] …then the gate, and only then the team listing").toBeGreaterThan(gateAt);
  });

  it("the loader STILL refuses on its own — the gate did not replace it", () => {
    // Defence in depth, deliberately redundant: deleting the route gate must not silently open
    // the data path. This is the assertion that makes the redundancy a rule instead of an accident.
    expect(list, "[source] the admit set").toContain('const isAdmin = ["admin", "master"].includes(me?.role ?? "");');
    expect(list, "[source] and everyone else still gets nothing to look at")
      .toContain("if (!isAdmin) return { isAdmin: false, serviceKey: false, canMaintain: false, users: [] };");
  });

  it("the screen behind the gate is unchanged — the matrix stays where it was, on purpose", () => {
    // ROLE-USERS-01 deliberately did NOT relocate the capability matrix; that is a separate
    // decision. What changed is WHO reaches this component at all: the sentence below is now seen
    // only by an Admin/Master whose service key is missing, not by a Supervisor.
    expect(client, "[source] the sentence is still in the component, unedited")
      .toContain("Only Admin/Master can manage users.");
    // The role-capability matrix — "what may my role do?" — is genuinely useful to every role and is
    // currently unreachable for three of them. Pinned by ORDER, not by quoting the JSX block.
    const gateAt = client.indexOf("{result.isAdmin && result.serviceKey && (");
    const matrixAt = client.indexOf("CAPABILITIES.map(");
    expect(gateAt, "[source] non-vacuity: the admin branch is present").toBeGreaterThan(-1);
    expect(matrixAt, "[source] non-vacuity: the capability matrix is present").toBeGreaterThan(-1);
    expect(gateAt, "[source] CURRENT BEHAVIOUR: the read-only capability matrix sits INSIDE the admin branch")
      .toBeLessThan(matrixAt);
  });

  it("the SERVER guards are correct and are not what this slice is about", () => {
    expect(actions, "[source] the older team controls: Admin or Master")
      .toContain('return ["admin", "master"].includes(ctx.role) ? { ok: true, ctx } : { ok: false };');
    expect(actions, "[source] rename + password: Admin only, via the shared predicate")
      .toContain("return canMaintainUser(ctx.role) ? { ok: true, ctx } : { ok: false };");
    expect(count(actions, '{ kind: "not_permitted" }'), "[source] every action refuses on its own authority").toBeGreaterThanOrEqual(5);
    // Executed, not described.
    expect(USER_MAINTENANCE_ROLES).toEqual(["admin"]);
    for (const role of ["master", "supervisor", "finance", "regular", "", "Admin"])
      expect(canMaintainUser(role), `${role || "(empty)"} may not maintain users`).toBe(false);
    expect(canMaintainUser("admin")).toBe(true);
  });

  it("the capability matrix said Supervisor may not manage users — and now the door IS that row", () => {
    const manage = CAPABILITIES.find((c) => c.key === "manage_users");
    expect(manage, "non-vacuity: the row exists").toBeTruthy();
    expect(manage!.roles.slice().sort()).toEqual(["admin", "master"]);
    for (const role of ["supervisor", "finance", "regular"] as Role[])
      expect(roleHas(manage!, role), `${role} has no user management, and is no longer offered the tile`).toBe(false);
    // ROLE-USERS-01 — the matrix used to DESCRIBE a rule the navigation ignored. The door is now
    // derived from this exact row, so the table an operator reads and the door they meet cannot
    // disagree; and if the row ever vanishes the derived set is empty and everyone is refused.
    expect([...USER_MANAGEMENT_ROLES], "the door is the row").toEqual([...manage!.roles]);
    expect(code("lib", "users", "manageAccess.ts"), "[source] derived, not re-typed")
      .toContain("CAPABILITIES.find((c) => c.key === MANAGE_USERS_CAPABILITY)?.roles");
  });

  it("a refused reader gets an authored panel, not an empty table and not raw technical text", () => {
    const denied = code("app", "users", "TeamDenied.tsx");
    expect(page, "[source] the gate returns a panel, it does not redirect away").toContain("<TeamDenied />");
    expect(denied, "[source] which renders the authored sentence from the pure module")
      .toContain("{USER_MANAGEMENT_DENIED}");
    expect(denied, "[source] and offers a way out of the dead end").toContain('href="/dashboard"');
    expect(denied, "[source] the refusal path reads no team data at all").not.toContain("loadUsers");
    // The standing UI rule, applied to the one new sentence this slice ships.
    for (const term of ["digest", "Application error", "PGRST", "42501", "permission denied",
      "row-level", "constraint", "foreign key", "TypeError", "Failed to fetch",
      "client-side exception", "server-side exception", "Internal Server Error"])
      expect(USER_MANAGEMENT_DENIED.toLowerCase(), `the refusal must not say "${term}"`)
        .not.toContain(term.toLowerCase());
    expect(USER_MANAGEMENT_DENIED, "it names who to ask").toContain("ask your Admin or office Master");
  });
});

/* ═══════════ §4 — /partners: THE PATTERN TO COPY ═══════════ */

describe("ROLE-PIN-01 §4 — /partners is gated at all three layers", () => {
  it("layer 1 — the tile is filtered out of the Dashboard", () => {
    expect(dash, "[source]").toContain("filterPartnerNav(navCards,");
    for (const role of ["supervisor", "finance", "regular"])
      expect(filterPartnerNav(navCardHrefs().map((href) => ({ href })), role).map((x) => x.href)).not.toContain("/partners");
  });

  it("layer 2 — both routes refuse with an authored panel, not a redirect", () => {
    for (const p of [["app", "partners", "page.tsx"], ["app", "partners", "[id]", "page.tsx"]]) {
      const src = code(...p);
      expect(src, `[source] ${p.join("/")} refuses in place`)
        .toContain("if (!canUsePartnerCatalogue(role)) return <CatalogueDenied />;");
    }
    const denied = code("app", "partners", "CatalogueDenied.tsx");
    expect(denied, "[source, comment-stripped] the panel names who to ask rather than the mechanism")
      .toContain("PARTNER_CATALOGUE_DENIED");
  });

  it("layer 3 — the write actions refuse independently of the screen", () => {
    const actions = code("app", "partners", "actions.ts");
    expect(actions, "[source]").toContain("canUsePartnerCatalogue");
    expect(actions, "[source]").toContain("PARTNER_CATALOGUE_WRITE_DENIED");
  });

  it("the predicate itself denies by default", () => {
    expect([...PARTNER_CATALOGUE_ROLES]).toEqual(["admin", "master"]);
    for (const role of ["admin", "master"]) expect(canUsePartnerCatalogue(role)).toBe(true);
    for (const role of ["supervisor", "finance", "regular", "", "Admin", "MASTER"])
      expect(canUsePartnerCatalogue(role), `${role || "(empty)"} is refused`).toBe(false);
    for (const role of [null, undefined, 0, {}, []])
      expect(canUsePartnerCatalogue(role), "a role that cannot be recognised is refused").toBe(false);
  });
});

/* ═══════════ §5 — ROUTE-GATE INVENTORY ═══════════ */

describe("ROLE-PIN-01 §5 — where role gating lives today", () => {
  // `p.src` is comment-stripped (see `allPages`). Every claim in this section is a claim about code
  // that RUNS, so a commented-out guard must never be allowed to answer for a guard.
  const pages = allPages();
  const AUTH = 'redirect("/login")';
  const AUTH_STATEMENT = 'if (!user) redirect("/login");';

  it("37 routes exist, 34 check the session — in code, not in a comment", () => {
    expect(pages.length, "[source] page.tsx files under src/app").toBe(37);
    const authed = pages.filter((p) => p.src.includes(AUTH));
    expect(authed.length, "[source, comment-stripped] pages that actually run an auth check").toBe(34);
    expect(pages.filter((p) => !p.src.includes(AUTH)).map((p) => p.route).sort(),
      "[source, comment-stripped] the three without one: the login screen, the root redirect, and the pricing sandbox")
      .toEqual(["/", "/login", "/pricing"]);
    // All 34 spell it as the same executable statement. Comment that statement out anywhere and the
    // page drops out of `authed` and the count above fails — which is exactly the intent.
    for (const p of authed)
      expect(p.src, `[source, comment-stripped] ${p.route} RUNS the check, it does not merely mention it`)
        .toContain(AUTH_STATEMENT);
  });

  it("NON-VACUITY — the stripping removed prose, not code", () => {
    // The ONLY raw-source comparison in this file, and it exists solely to keep the claims above
    // honest: a stripper that ate the file would make every `.not.toContain` above pass vacuously.
    for (const p of pages) {
      expect(p.src, `${p.route}: a page cannot declare its component inside a comment`).toContain("export default");
      expect(p.src.length / p.rawSrc.length,
        `${p.route}: comments must be a minority of the file (lowest observed today: 0.58)`)
        .toBeGreaterThan(0.4);
    }
    const stripped = pages.reduce((n, p) => n + p.src.length, 0);
    const rawTotal = pages.reduce((n, p) => n + p.rawSrc.length, 0);
    expect(stripped / rawTotal, "across all 37 pages comments are roughly 15% of the bytes").toBeGreaterThan(0.7);
    expect(stripped, "…and the corpus these claims read is not empty").toBeGreaterThan(100000);
  });

  it("exactly FOUR routes gate on a role: the partner catalogue, the team, and now Offices", () => {
    // RESTATED by ROLE-NAV-OFFICES-01 — was THREE. /offices joined by the same shape: a named
    // predicate, negated, returning an authored panel, placed before any read of the data.
    const gated = pages.filter((p) => ROLE_GATE.test(p.src)).map((p) => p.route).sort();
    expect(gated, "[source] CURRENT STATE — this is the whole of route-level role gating")
      .toEqual(["/offices", "/partners", "/partners/[id]", "/users"]);
    // Both shapes are the same shape, deliberately: a named predicate, negated, returning an
    // authored panel. A fourth gate written any other way will not be counted here, which is
    // itself the point — the inventory pins the PATTERN, not a list of file names.
    for (const route of ["/offices", "/partners", "/partners/[id]", "/users"]) {
      const p = pages.find((x) => x.route === route);
      expect(p, `non-vacuity: ${route} was found`).toBeTruthy();
      expect(p!.src, `[source] ${route} refuses in place rather than redirecting`)
        .not.toContain('redirect("/dashboard")');
    }
  });

  it("no route bounces a wrong-role user to the dashboard", () => {
    const bouncers = pages.filter((p) => p.src.includes('redirect("/dashboard")')).map((p) => p.route);
    expect(bouncers, "[source] only the root landing redirect, which is not a role gate").toEqual(["/"]);
  });

  it("the edge protects /dashboard and nothing else — inventory, not a request to widen it", () => {
    const mw = code("lib", "supabase", "middleware.ts");
    expect(mw, "[source]").toContain('if (!user && path.startsWith("/dashboard"))');
    expect(count(mw, "path.startsWith("), "[source] exactly one protected prefix").toBe(1);
    expect(code("proxy.ts"), "[source] the proxy delegates and adds no rules of its own")
      .toContain("return updateSession(request);");
  });
});

/* ═══════════ §6 — READ-ONLY IS NOT A DEAD DOOR ═══════════ */

describe("ROLE-PIN-01 §6 — pages that MUST STAY VISIBLE when the hiding work starts", () => {
  // The guard rail. Each of these is read-only or degraded for at least one role and each still
  // carries information that role needs. A "hide everything the role cannot edit" implementation
  // fails HERE, not in production. ROLE-USERS-01 is the first slice that actually hid something,
  // which is what makes the executed pin below the load-bearing one from now on.

  /** The pages a broad hiding pass would wrongly take away. `/reservations` stands in for the
   *  reservation detail screen, which has no tile of its own and is reached through it. */
  // RESTATED by ROLE-NAV-OFFICES-01: /offices has left this list. It was here as a page a broad
  // "hide what this role cannot edit" pass would wrongly take away — and that pass would still be
  // the wrong fix. What changed is that the owner examined THIS page on its own merits and found
  // no operational information behind it for the three roles. A considered removal is not the
  // broad pass this list exists to refuse; the other four still hold the line.
  const MUST_STAY = ["/settings", "/reports", "/suppliers", "/reservations"] as const;

  it("REGRESSION PIN — no role loses a useful read-only page, run through the SHIPPED filters", () => {
    // Executed, not described: the same composition the Dashboard renders. If a later slice adds
    // a third filter that sweeps by "can this role edit it", every line below fails at once.
    for (const role of [...ALL_ROLES, null, undefined, "", "auditor"] as unknown[]) {
      const offered = filterOfficesNav(
        filterUsersNav(filterPartnerNav(navCardHrefs().map((href) => ({ href })), role), role), role,
      ).map((x) => x.href);
      for (const href of MUST_STAY)
        expect(offered, `${String(role) || "(empty role)"} must still be offered ${href}`).toContain(href);
      // …and the reservation DETAIL route stays reachable, since its only door is that tile.
      expect(offered, "the detail screen is reached through /reservations").toContain("/reservations");
    }
  });

  it("REGRESSION PIN — none of those pages has acquired a role gate", () => {
    // The other half of the same guard: hiding the tile is one way to take a page away, and
    // gating the route is the other. Neither may happen to these five.
    for (const parts of [["app", "settings"], ["app", "reports"], ["app", "suppliers"], ["app", "reservations"]]) {
      const src = code(...parts, "page.tsx");
      expect(src.length, `non-vacuity: ${parts.join("/")}/page.tsx was read`).toBeGreaterThan(200);
      expect(ROLE_GATE.test(src), `[source] /${parts[1]} must refuse nobody at the route`).toBe(false);
    }
    const detail = code("app", "reservations", "[id]", "page.tsx");
    expect(detail.length, "non-vacuity: the reservation detail page was read").toBeGreaterThan(200);
    expect(ROLE_GATE.test(detail), "[source] reservation detail must refuse nobody at the route").toBe(false);
  });

  it("/settings — read-only for Finance and Regular, editable in part for Supervisor", () => {
    const client = code("app", "settings", "SettingsClient.tsx");
    const page = code("app", "settings", "page.tsx");
    expect(page, "[source] two different edit rights, not one").toContain('const canEdit = ["admin", "master"].includes(');
    expect(page, "[source] Supervisor owns the blackout calendar").toContain('const canEditBlackout = ["admin", "master", "supervisor"].includes(');
    // SET-02 RESTATED, not deleted. The claim this line owns — a role that may not edit is TOLD
    // so, in words — is unchanged and is now proved where the words actually live. They left the
    // screen because the old page-wide "Read-only" was shown to a Supervisor too, who may in
    // fact write the blackout calendar further down the same page, with no Save button to
    // hesitate over. The sentence a Supervisor gets now says exactly that instead.
    expect(code("lib", "settings", "permissionNotice.ts"), "[source] a read-only role is told so, in words")
      .toContain("Read-only — ");
    expect(client, "[source] …and the screen prints whichever sentence is true for this role")
      .toContain("{permissionNotice && <div");
    expect(client, "[source] …and the content is still rendered behind a disabled fieldset").toContain("<fieldset disabled={!canEdit}");
    for (const useful of ["BrandsManager", "NumberingManager", "BlackoutManager", "FxDefaultsManager"])
      expect(client, `[source] ${useful} is real information a non-editor needs`).toContain(useful);
    expect(navCardHrefs(), "so the tile must remain").toContain("/settings");
  });

  it("/offices — SUPERSEDED: Admin and Master only, and the tile goes with the gate", () => {
    // RESTATED by ROLE-NAV-OFFICES-01. This used to read "read-only for everyone but Admin, and
    // still worth opening", and it was the weakest member of this section: unlike /settings it
    // named no content a non-editor needs, it simply asserted that the list renders. The owner
    // asked what a Supervisor actually gets from it and the answer was nothing operational.
    const client = code("app", "offices", "OfficesClient.tsx");
    const page = code("app", "offices", "page.tsx");
    expect(page, "[source] the Admin edit right is unchanged").toContain('const isAdmin = role === "admin";');
    expect(client, "[source] the read-only mode for Master is unchanged").toContain("const ro = !isAdmin;");
    expect(page, "[source] and the section is gated before the office read")
      .toContain("if (!canOpenOffices(role)) return <OfficesDenied />;");
    expect([...OFFICE_SECTION_ROLES], "the two roles the section is for").toEqual(["admin", "master"]);
    for (const role of ["supervisor", "finance", "regular"]) expect(canOpenOffices(role), role).toBe(false);
    expect(OFFICE_SECTION_DENIED, "the refusal names who to ask").toContain("ask your Admin");
    // The tile is still AUTHORED once in navCards — it is the filter that removes it per role.
    expect(navCardHrefs(), "authored once, filtered per role").toContain("/offices");
  });

  it("/reports — degrades by role rather than refusing", () => {
    const page = code("app", "reports", "page.tsx");
    expect(page, "[source] finance columns are gated…").toContain("canSeeProfit(prof?.role)");
    expect(page, "[source] …by hiding COLUMNS, not the page").toContain("isSortAllowed(");
    expect(navCardHrefs()).toContain("/reports");
    // The capability matrix agrees: operational reporting belongs to all five roles.
    const ops = CAPABILITIES.find((c) => c.key === "reports_operational");
    expect(ops!.roles.slice().sort()).toEqual(["admin", "finance", "master", "regular", "supervisor"]);
  });

  it("/suppliers — per-row editability with an authored reason, useful to read for all", () => {
    const client = code("app", "suppliers", "PayableSuppliersClient.tsx");
    expect(client, "[source] a row the role may not edit says why, in place").toContain("you cannot change it here");
    expect(navCardHrefs()).toContain("/suppliers");
  });

  it("the reservation detail page degrades panel by panel", () => {
    const page = code("app", "reservations", "[id]", "page.tsx");
    for (const flag of ["canEditMoney(", "canSeeProfit(", "const canSeeAudit =", "const canDeleteAny ="])
      expect(page, `[source] ${flag} is computed per role`).toContain(flag);
    expect(ROLE_GATE.test(page), "[source] and none of it refuses the page itself").toBe(false);
  });

  it("the profit rule these pages degrade on is the shipped one", () => {
    for (const role of ["admin", "master", "finance"]) expect(canSeeProfit(role)).toBe(true);
    for (const role of ["supervisor", "regular", "", null, undefined]) expect(canSeeProfit(role)).toBe(false);
    expect(canSeeAllOfficeFinance("admin")).toBe(true);
    for (const role of ["master", "finance", "supervisor", "regular"]) expect(canSeeAllOfficeFinance(role)).toBe(false);
  });
});

/* ═══════════ §7 — /pricing: UNAUTHENTICATED, AND ON EVERY DASHBOARD ═══════════ */

describe("ROLE-PIN-01 §7 — /pricing current state (a defect, pinned)", () => {
  // Comment-stripped, because "this page has no auth check" is a claim about code that runs. If a
  // later slice leaves `// redirect("/login")` behind while fixing something else, the page is still
  // unauthenticated and this section must still say so; only real code may move this pin.
  const page = code("app", "pricing", "page.tsx");

  it("is a client-side sandbox that reads no tenant data", () => {
    expect(page.startsWith('"use client"'), "[source, comment-stripped]").toBe(true);
    expect(page, "[source, comment-stripped] no server client").not.toContain("createClient");
    expect(page, "[source, comment-stripped] it computes from a local constant").toContain("DEMO_INPUT");
  });

  it("has NO authentication check of any kind", () => {
    // Non-vacuity first: the two refusals below are `.not.toContain`, which an empty string would
    // satisfy. Anchor them to something the real page must still contain.
    expect(page.length, "non-vacuity: the stripped page is still a substantial file").toBeGreaterThan(10000);
    expect(page, "non-vacuity: …and it is still the pricing sandbox").toContain("DEMO_INPUT");
    expect(page, "[source, comment-stripped] CURRENT BEHAVIOUR, NOT DESIRED: no session is required to open the pricing engine")
      .not.toContain('redirect("/login")');
    expect(page, "[source, comment-stripped] …and none is obtained either").not.toContain("auth.getUser");
  });

  it("is nevertheless offered to every role from the Dashboard", () => {
    expect(navCardHrefs(), "[source]").toContain("/pricing");
    for (const role of ALL_ROLES)
      expect(filterPartnerNav(navCardHrefs().map((href) => ({ href })), role).map((x) => x.href)).toContain("/pricing");
  });
});

/* ═══════════ §8 — WHERE THE ROLE RULES ACTUALLY LIVE ═══════════ */

describe("ROLE-PIN-01 §8 — the scattered role-literal inventory", () => {
  /** Every non-test source file that spells a role list inline, e.g. `["admin", "master"]`.
   *  Comment-stripped for the same reason as everywhere else here: a role list quoted in a comment
   *  is documentation, not a scattered rule, and must not inflate the consolidation argument. */
  function filesWithRoleLiteral(): string[] {
    const out: string[] = [];
    const walk = (dir: string, rel: string[]): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) { walk(p, [...rel, e.name]); continue; }
        if (!/\.tsx?$/.test(e.name) || /\.test\./.test(e.name)) continue;
        if (strip(readFileSync(p, "utf8")).includes('["admin"')) out.push([...rel, e.name].join("/"));
      }
    };
    walk(SRC, []);
    return out.sort();
  }

  it("29 files spell a role list inline today", () => {
    // Deliberately a COUNT plus a named floor rather than a full frozen list: the exact set will
    // churn, but a consolidation slice that quietly drops one of the named predicates below — or
    // that adds a new scattered literal — has to come back here and say so.
    //
    // HOTEL-ROLES-01 — this number did NOT move, and the reason is worth writing down rather than
    // leaving a future reader to wonder. That slice took one literal OUT of a page
    // (app/hotels/page.tsx, which spelled all five roles inline) and put one INTO a library
    // (lib/hotel/editAccess.ts, behind `canEditHotelCatalogue`). One out, one in: 29 either way.
    // The count is therefore NOT the guard for that change — the named floor below is.
    // ROLE-NAV-OFFICES-01 — this number DID move, from 29 to 30, and the reason belongs here:
    // that slice added one new library, lib/office/manageAccess.ts, which spells ["admin",
    // "master"] inline exactly as lib/partner/catalogueAccess.ts does. It took no literal out of
    // a page, so the count rose by one. A literal in a named, tested predicate is the shape this
    // inventory is arguing FOR, not against.
    expect(filesWithRoleLiteral().length, "[source] CURRENT STATE — the argument for ROLE_PREDICATE_CONSOLIDATION_01").toBe(30);
  });

  it("the six the audit named are all still inline", () => {
    const files = filesWithRoleLiteral();
    for (const f of [
      "app/reservations/[id]/page.tsx",   // canSeeAudit, canDeleteAny, amf, canSaveCatalog
      "app/reservations/page.tsx",        // canSeeFinance
      "app/settings/page.tsx",            // canEdit, canEditBlackout
      "app/optionals/page.tsx",           // canEdit
      "app/users/actions.ts",             // teamContext
      "lib/users/list.ts",                // isAdmin
    ]) expect(files, `[source] ${f} still decides a role rule with a literal`).toContain(f);
    // …and the three that do it properly are libraries, not pages.
    for (const f of ["lib/finance/visibility.ts", "lib/partner/catalogueAccess.ts", "lib/hotel/editAccess.ts"])
      expect(files, `[source] ${f} holds its literal behind a named predicate`).toContain(f);

    // HOTEL-ROLES-01 — the pin for the decision the owner took. `app/hotels/page.tsx` used to
    // belong to the list above it, spelling ["admin","master","supervisor","regular","finance"]
    // inline; every role was in the list, so the check decided nothing and Finance and Regular
    // could rewrite room rates. The policy now lives in lib/hotel/editAccess.ts and the page
    // imports it. BOTH halves are asserted, because either one alone can be reverted quietly:
    // put a literal back on the page and this fails; delete the library and the loop above fails.
    expect(files, "[source] the hotel page no longer decides its own role policy")
      .not.toContain("app/hotels/page.tsx");
    expect(code("app", "hotels", "page.tsx"), "[source] …it asks the named predicate instead")
      .toContain("const canEdit = canEditHotelCatalogue(prof?.role);");
  });

  it("the same idea is spelled more than once", () => {
    // ["admin","master","finance"] is the money/audit set and appears in at least three places
    // under three different local names. This is the concrete cost of the scattering.
    const detail = code("app", "reservations", "[id]", "page.tsx");
    expect(count(detail, '["admin", "master", "finance"]'), "[source] twice on one page alone").toBeGreaterThanOrEqual(2);
    expect(code("app", "reservations", "page.tsx"), "[source] and again on the list page")
      .toContain('["admin", "master", "finance"].includes(role)');
  });

  it("capabilities.ts is still a table, not an enforcer — but ONE row is now load-bearing", () => {
    const cap = code("lib", "auth", "capabilities.ts");
    expect(cap, "[source] it is a data table").toContain("export const CAPABILITIES");
    expect(cap, "[source] and it still imports nothing, so by itself it can enforce nothing")
      .not.toContain("import ");
    expect(CAPABILITIES.length, "13 documented capabilities").toBe(13);
    // ROLE-USERS-01 — twelve of the thirteen rows still only DESCRIBE a rule that lives elsewhere,
    // which is what the scattering in this section is about. `manage_users` is now the exception:
    // lib/users/manageAccess.ts reads it, so the /users door IS that row. The direction of the
    // dependency is the safeguard — this table is imported FROM and never imports.
    const derived = CAPABILITIES.filter((c) => c.key === "manage_users");
    expect(derived.length, "exactly one row is read as a rule").toBe(1);
    expect([...USER_MANAGEMENT_ROLES], "…and the door is exactly that row").toEqual([...derived[0].roles]);
  });
});

/* ═══════════ §9 — THE OPEN DECISIONS, PINNED BY THEIR HINGE FACTS ═══════════ */

describe("ROLE-PIN-01 §9 — one decision taken, two still open", () => {
  // Written as assertions on the FACTS each decision turns on, not as comments: when a decision is
  // taken and implemented, the corresponding test fails and must be rewritten in that same slice.
  it("DECISION 1 — TAKEN by ROLE-USERS-01: /users is hidden and gated. What stays open is the matrix.", () => {
    const client = code("app", "users", "UsersClient.tsx");
    // THE DECISION, as taken: hide it entirely for the three roles, rather than keep the tile and
    // move the read-only capability matrix out to meet the people who were finding nothing there.
    for (const role of ["supervisor", "finance", "regular"])
      expect(canManageUsers(role), `decided: ${role} is neither offered nor admitted`).toBe(false);
    expect(ROLE_GATE.test(code("app", "users", "page.tsx")), "decided: the route refuses in place").toBe(true);
    // WHAT IS STILL OPEN, pinned by the fact it turns on. "What may my role do?" is useful to all
    // five roles and reachable by two. This slice deliberately did not move it — the next decision
    // is whether it gets a home every role can open, or stays behind the Admin branch.
    expect(client.indexOf("{result.isAdmin && result.serviceKey && ("), "hinge A: the matrix is still admin-only")
      .toBeLessThan(client.indexOf("CAPABILITIES.map("));
    expect(count(dash, 'href: "/capabilities"'), "hinge B: no separate home for it has appeared").toBe(0);
  });

  it("DECISION 2 — catalogue editing: admin/master/supervisor only, or every role in its own office?", () => {
    // The UI restricts; the action does not. Whichever way this is decided, one of these two
    // assertions has to change.
    expect(code("app", "optionals", "page.tsx"), "hinge A: the SCREEN restricts editing to three roles")
      .toContain('canEdit={["admin", "master", "supervisor"].includes(role)}');
    expect(code("app", "optionals", "actions.ts"), "hinge B: the ACTION adds no role check of its own")
      .not.toContain('["admin"');
  });

  it("DECISION 3 — /pricing: admin-only internal tool, authenticated all-role tool, or off the dashboard?", () => {
    const price = code("app", "pricing", "page.tsx");
    expect(price, "non-vacuity: the hinge below reads the real page").toContain("DEMO_INPUT");
    expect(price, "hinge A: still unauthenticated — in code; a commented redirect would not change that")
      .not.toContain('redirect("/login")');
    expect(navCardHrefs(), "hinge B: still offered to every role").toContain("/pricing");
  });
});

/* ═══════════ §10 — THIS SLICE CHANGED NO BEHAVIOUR ═══════════ */

describe("ROLE-PIN-01 §10 — tests only", () => {
  it("no migration was added", () => {
    const migrations = readdirSync(resolve(SRC, "..", "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    // HOTEL-RLS-01 took 0083. The count becomes a REGISTER: every file above 0082 is named with
    // its owning slice, so a migration from ROLE-PIN-01 would still be unnamed here and still fail.
    expect(migrations.length, "the migrations directory was really read").toBeGreaterThan(50);
    expect(migrations.filter((f) => Number(f.slice(0, 4)) > 82).sort(), "ROLE-PIN-01 adds no migration").toEqual([
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT ROLE-PIN-01.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT ROLE-PIN-01.
    ]);
  });

  it("this file reads the repository and never writes to it", () => {
    // Expressed as the IMPORT SURFACE rather than as a list of forbidden call names: a list of
    // forbidden names written inside the assertion is a list this assertion then finds in itself.
    // Comment-stripped like every other source claim here, so a write API named in prose cannot be
    // mistaken for one that is imported, nor an import cancelled by being described.
    const self = code("app", "roleNavMatrixRolePin01.test.ts");
    const fsImports = Array.from(self.matchAll(/import \{([^}]*)\} from "node:fs";/g));
    expect(fsImports.length, "non-vacuity: exactly one node:fs import statement is present").toBe(1);
    expect(fsImports[0][1].split(",").map((s) => s.trim()).sort(),
      "a pinning test may read the tree and nothing more").toEqual(["readFileSync", "readdirSync"]);
  });
});
