// ROLE-NAV-OFFICES-01 — OFFICES IS FOR ADMIN AND MASTER.
//
// THE REPORT. Alpha feedback: «"Offices" – не нужно показывать supervisor, regular, finance.»
// The live smoke after PR #187 confirmed it: a Supervisor still saw the Offices tile and could
// open /offices as a read-only catalogue.
//
// THE RULE THE OWNER APPLIED. If a role cannot change anything on a page AND gets no operational
// information from it, the section should not be shown. The first half was never in doubt —
// OfficesClient disables every field for a non-Admin. The second half was CHECKED, not assumed:
// office identity (id / code / name) is already handed as a prop to /guides, /restaurants,
// /transport, /extra-services, the reservation detail page, /users and the itinerary-collaboration
// view, so an operator sees which office owns a supplier, a segment or a colleague WHERE THAT
// DECISION IS MADE. What /offices adds on top, for a reader who cannot edit, is the co-work
// explainer and — in the read-only detail form — legal entity name, ops contact, registered
// address and the bank / settlement account. Administrative, not operational. Nothing an operator
// needs is taken away; some data they never needed stops being on offer.
//
// WHAT THIS SLICE DELIBERATELY DOES NOT DO. It does not touch a policy, a grant or a row-level
// rule, and it does not change who may EDIT an office: `isAdmin` still decides that, and Master
// still gets the read-only view it has always had, with the same sentence explaining why. This is
// navigation and a route gate. The database decides what is readable; this decides what is offered.
//
// THE PINS IT REVERSES. ROLE-AFF-01 and ROLE-PIN-01 both recorded /offices as a page that must
// stay visible. Those pins are RESTATED in place, each with the reason attached — see
// roleNavDashboardAffordancesRoleAff01.test.ts §3/§5/§8/§9 and roleNavMatrixRolePin01 §1/§5/§6/§8.
//
// EVIDENCE CLASS. vitest runs `environment: "node"` here and this repo ships no jsdom, so the
// PREDICATE is executed against the shipped module and the SCREENS are read as source text.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  canOpenOffices, isOfficesHref, filterOfficesNav,
  OFFICE_SECTION_ROLES, OFFICE_SECTION_DENIED, OFFICE_SECTION_DENIED_TITLE,
} from "../../lib/office/manageAccess";
import { filterUsersNav } from "../../lib/users/manageAccess";
import { filterPartnerNav } from "../../lib/partner/catalogueAccess";
import { ALL_ROLES } from "../../lib/auth/capabilities";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const read = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
const strip = (s: string): string => s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
const code = (...p: string[]): string => strip(read(...p));

const DASH = code("app", "dashboard", "page.tsx");
const OFFICES_PAGE = code("app", "offices", "page.tsx");
const OFFICES_CLIENT = code("app", "offices", "OfficesClient.tsx");
const DENIED = read("app", "offices", "OfficesDenied.tsx");

/** The dashboard's authored module tiles, parsed from the shipped array. */
function navCards(): { href: string }[] {
  const at = DASH.indexOf("const navCards");
  const end = DASH.indexOf("];", at);
  return Array.from(DASH.slice(at, end).matchAll(/href:\s*"([^"]+)"/g)).map((m) => ({ href: m[1] }));
}

/** What the Dashboard actually offers a role — the SHIPPED composition of all three filters. */
const offered = (role: unknown): string[] =>
  filterOfficesNav(filterUsersNav(filterPartnerNav(navCards(), role), role), role).map((x) => x.href);

const DENIED_ROLES = ["supervisor", "finance", "regular"] as const;

/* ═══════════ §1 — THE PREDICATE, EXECUTED ═══════════ */

describe("ROLE-NAV-OFFICES-01 §1 — canOpenOffices is the whole door, and it denies by default", () => {
  it("exactly two roles may open the section", () => {
    expect([...OFFICE_SECTION_ROLES]).toEqual(["admin", "master"]);
    for (const role of ["admin", "master"]) expect(canOpenOffices(role), role).toBe(true);
    for (const role of DENIED_ROLES) expect(canOpenOffices(role), role).toBe(false);
  });

  it("anything it does not recognise is refused, including a future role and the wrong casing", () => {
    for (const bad of [null, undefined, "", "Admin", "ADMIN", "auditor", "owner", {}, [], 0, true] as unknown[])
      expect(canOpenOffices(bad), String(bad)).toBe(false);
  });

  it("every role in the app is answered one way or the other", () => {
    for (const role of ALL_ROLES) expect(typeof canOpenOffices(role)).toBe("boolean");
  });

  it("the href matcher takes the section and its future children, and nothing that merely rhymes", () => {
    for (const yes of ["/offices", "/offices/", "/offices/abc", "/offices?tab=1", "/offices#x"])
      expect(isOfficesHref(yes), yes).toBe(true);
    for (const no of ["/office", "/officesettings", "/reports", "", null, undefined, {}] as unknown[])
      expect(isOfficesHref(no), String(no)).toBe(false);
  });

  it("the filter removes the tile for a denied role and returns the list untouched for the two", () => {
    const nav = [{ href: "/offices" }, { href: "/reports" }, { href: "/reservations" }];
    for (const role of ["admin", "master"])
      expect(filterOfficesNav(nav, role).map((x) => x.href), role).toEqual(["/offices", "/reports", "/reservations"]);
    for (const role of [...DENIED_ROLES, null, "auditor"] as unknown[])
      expect(filterOfficesNav(nav, role).map((x) => x.href), String(role)).toEqual(["/reports", "/reservations"]);
  });
});

/* ═══════════ §2 — THE DASHBOARD MATRIX ═══════════ */

describe("ROLE-NAV-OFFICES-01 §2 — who is offered the Offices tile", () => {
  it("admin sees Offices", () => { expect(offered("admin")).toContain("/offices"); });
  it("master sees Offices", () => { expect(offered("master")).toContain("/offices"); });
  it("supervisor does not", () => { expect(offered("supervisor")).not.toContain("/offices"); });
  it("finance does not", () => { expect(offered("finance")).not.toContain("/offices"); });
  it("regular does not", () => { expect(offered("regular")).not.toContain("/offices"); });

  it("an unknown or missing role is not offered it either", () => {
    for (const role of [null, undefined, "", "auditor", {}] as unknown[])
      expect(offered(role), String(role)).not.toContain("/offices");
  });

  it("[source] the tile is still AUTHORED once — it is the filter that removes it, per role", () => {
    // Removing the tile from navCards would take it from Admin and Master too, and would leave
    // the route gate with nothing to agree with.
    expect(navCards().map((x) => x.href), "authored").toContain("/offices");
    expect(DASH.split('href: "/offices"').length - 1, "once, not twice").toBe(1);
  });

  it("[source] the Dashboard composes three named filters rather than one general pass", () => {
    // MUTATION TARGET 1: drop filterOfficesNav from the composition.
    expect(DASH).toContain("const modules = filterOfficesNav(filterUsersNav(filterPartnerNav(navCards, role), role), role);");
    expect(DASH.split("filterOfficesNav(").length - 1, "called once").toBe(1);
    expect(DASH.includes("navCards.filter("), "no ad-hoc filtering path").toBe(false);
  });

  it("nothing else moved for the three denied roles — only Offices left their dashboard", () => {
    // The guard against a broad "hide what this role cannot edit" sweep hiding under this slice.
    for (const role of DENIED_ROLES) {
      const before = filterUsersNav(filterPartnerNav(navCards(), role), role).map((x) => x.href);
      const after = offered(role);
      expect(before.filter((h) => !after.includes(h)), role).toEqual(["/offices"]);
    }
  });
});

/* ═══════════ §3 — THE DIRECT ROUTE ═══════════ */

describe("ROLE-NAV-OFFICES-01 §3 — typing /offices into the address bar", () => {
  it("[source] signed-out goes to login FIRST — a stranger meets the door, not the refusal", () => {
    // MUTATION TARGET 2: move the role gate above the auth redirect and a signed-out visitor
    // would be told about Admin and Master instead of being asked to sign in.
    const authAt = OFFICES_PAGE.indexOf('if (!user) redirect("/login");');
    const gateAt = OFFICES_PAGE.indexOf("if (!canOpenOffices(role)) return <OfficesDenied />;");
    expect(authAt, "the auth redirect is present").toBeGreaterThan(-1);
    expect(gateAt, "the role gate is present").toBeGreaterThan(-1);
    expect(authAt, "auth first, role second").toBeLessThan(gateAt);
  });

  it("[source] the gate runs BEFORE the offices are read — the refusal has nothing to leak", () => {
    const gateAt = OFFICES_PAGE.indexOf("if (!canOpenOffices(role)) return <OfficesDenied />;");
    const queryAt = OFFICES_PAGE.indexOf('from("office")');
    expect(queryAt, "the office query is present").toBeGreaterThan(-1);
    expect(gateAt, "gate before query").toBeLessThan(queryAt);
  });

  it("[source] it refuses IN PLACE with an authored panel — never an empty table, never a redirect", () => {
    // MUTATION TARGET 3: return <OfficesClient offices={[]} …/> and a denied role would meet the
    // dead door this whole line of work exists to remove.
    expect(OFFICES_PAGE).toContain("return <OfficesDenied />;");
    expect(OFFICES_PAGE.includes('redirect("/dashboard")'), "no silent bounce").toBe(false);
    const deniedCode = code("app", "offices", "OfficesDenied.tsx");
    expect(deniedCode.includes("<table"), "the panel renders no table").toBe(false);
    expect(deniedCode.includes("<tr"), "…and no row").toBe(false);
    expect(deniedCode.includes("offices"), "…and no office collection reaches it").toBe(false);
    expect(deniedCode.includes("map("), "…and it iterates nothing").toBe(false);
  });

  it("[source] Admin and Master reach the full page, with the edit right unchanged", () => {
    // MUTATION TARGET 4: narrow the gate to Admin and Master would lose the read-only view it
    // has always had; widen it and the three denied roles come back.
    expect(OFFICES_PAGE).toContain("const role = (prof?.role as string) ?? \"regular\";");
    expect(OFFICES_PAGE).toContain('const isAdmin = role === "admin";');
    expect(OFFICES_PAGE).toContain("<OfficesClient offices={offices ?? []} isAdmin={isAdmin} />");
    expect(OFFICES_CLIENT).toContain("const ro = !isAdmin;");
    expect(OFFICES_CLIENT).toContain("Offices are managed by <b>Admin</b> only. You can view but not edit.");
  });

  it("[source] the gate is the same shape as the two that came before it", () => {
    expect(code("app", "users", "page.tsx")).toContain("if (!canManageUsers(role)) return <TeamDenied />;");
    expect(code("app", "partners", "page.tsx")).toContain("if (!canUsePartnerCatalogue(role)) return <CatalogueDenied />;");
    expect(OFFICES_PAGE).toContain("if (!canOpenOffices(role)) return <OfficesDenied />;");
  });

  it("[source] no policy, grant or schema change hid inside this slice", () => {
    for (const forbidden of ["alter table", "create policy", "drop policy", "grant ", "supabase_migrations", "service_role"]) {
      expect(OFFICES_PAGE.toLowerCase().includes(forbidden), `offices/page.tsx: ${forbidden}`).toBe(false);
      expect(code("lib", "office", "manageAccess.ts").toLowerCase().includes(forbidden), `manageAccess: ${forbidden}`).toBe(false);
    }
    const lib = code("lib", "office", "manageAccess.ts");
    for (const impure of ["supabase", "react", "next/", "createClient"])
      expect(lib.toLowerCase().includes(impure.toLowerCase()), `the predicate stays pure: ${impure}`).toBe(false);
  });
});

/* ═══════════ §4 — THE WORDS THE OPERATOR READS ═══════════ */

describe("ROLE-NAV-OFFICES-01 §4 — the refusal is written for an operator", () => {
  it("it says who sets Offices up, and who to ask for a change", () => {
    // RESTATED by the COPY ADDENDUM (MINOR-1). This pinned "Offices are managed by Admin and
    // Master users." — a sentence borrowed from the /users refusal, where it is true. Here it was
    // false: opening the section is Admin and Master, but MANAGING an office is Admin alone.
    expect(OFFICE_SECTION_DENIED_TITLE).toBe("Offices");
    expect(OFFICE_SECTION_DENIED).toContain("Offices are set up by your Admin.");
    expect(OFFICE_SECTION_DENIED, "the ask names the role that can actually do it").toContain("ask your Admin");
    expect(OFFICE_SECTION_DENIED, "…for the changes an operator would want").toMatch(/added or changed/);
  });

  it("it does NOT claim that Master manages offices — the defect this addendum closes", () => {
    // NON-VACUITY for MINOR-1. The withdrawn sentence is asserted ABSENT, and the three facts that
    // make it false are read from the shipped source so the copy cannot drift back on its own.
    expect(OFFICE_SECTION_DENIED.includes("Admin and Master"), "the false claim is gone").toBe(false);
    expect(OFFICE_SECTION_DENIED.includes("Master"), "Master is not named as a manager at all").toBe(false);
    expect(code("app", "offices", "page.tsx"), "the edit right is Admin alone")
      .toContain('const isAdmin = role === "admin";');
    expect(OFFICES_CLIENT, "…and OfficesClient tells a Master reader exactly that")
      .toContain("Offices are managed by <b>Admin</b> only. You can view but not edit.");
    expect(code("app", "offices", "actions.ts"), "…and the server refuses a non-Admin write")
      .toContain('ctx.role !== "admin"');
    // The SAME sentence is still correct where it came from: /users really is Admin and Master.
    expect(code("lib", "users", "manageAccess.ts"), "the /users copy is untouched and still true")
      .toContain("managed by Admin and Master users");
  });

  it("it tells the reader where the office they were looking for already is", () => {
    // A refusal that only refuses leaves the reader with the same question they arrived with.
    expect(OFFICE_SECTION_DENIED).toContain("already shown on those screens");
  });

  it("it names no mechanism — no policy, no role check, no table, no jargon", () => {
    for (const jargon of ["RLS", "row-level", "policy", "policies", "permission", "grant",
      "forbidden", "unauthorized", "unauthorised", "403", "table", "profile", "supabase", "role check"])
      expect(OFFICE_SECTION_DENIED.toLowerCase().includes(jargon.toLowerCase()), jargon).toBe(false);
  });

  it("no raw technical text can reach this panel", () => {
    for (const raw of ["digest", "Application error", "PGRST", "42501", "permission denied",
      "row-level", "constraint", "foreign key", "TypeError", "Failed to fetch",
      "client-side exception", "server-side exception", "Internal Server Error"])
      expect(DENIED.toLowerCase().includes(raw.toLowerCase()), raw).toBe(false);
  });

  it("[source] the panel gives a way out rather than a dead end", () => {
    expect(DENIED).toContain('href="/dashboard"');
    expect(DENIED).toContain('href="/reservations"');
    expect(DENIED).toContain("{OFFICE_SECTION_DENIED}");
    expect(DENIED).toContain("{OFFICE_SECTION_DENIED_TITLE}");
  });

  it("it reads like the two refusals already in the app", () => {
    // Three refusals that look and read the same are one thing an operator has to learn.
    const team = read("app", "users", "TeamDenied.tsx");
    for (const shared of ["min-h-screen bg-slate-50 p-6", "mx-auto max-w-2xl",
      "Back to dashboard", 'href="/reservations"'])
      expect(DENIED, `shared with TeamDenied: ${shared}`).toContain(shared);
    expect(team, "non-vacuity: TeamDenied was read").toContain("Back to dashboard");
  });
});

/* ═══════════ §5 — /users AND /partners DID NOT MOVE ═══════════ */

describe("ROLE-NAV-OFFICES-01 §5 — the two doors that were already closed are where they were", () => {
  it("/users is still Admin and Master, tile and route", () => {
    for (const role of ["admin", "master"]) expect(offered(role), role).toContain("/users");
    for (const role of DENIED_ROLES) expect(offered(role), role).not.toContain("/users");
    expect(code("app", "users", "page.tsx")).toContain("if (!canManageUsers(role)) return <TeamDenied />;");
  });

  it("/partners is still Admin and Master, tile and route", () => {
    for (const role of ["admin", "master"]) expect(offered(role), role).toContain("/partners");
    for (const role of DENIED_ROLES) expect(offered(role), role).not.toContain("/partners");
    expect(code("app", "partners", "page.tsx")).toContain("if (!canUsePartnerCatalogue(role)) return <CatalogueDenied />;");
    expect(code("app", "partners", "[id]", "page.tsx")).toContain("if (!canUsePartnerCatalogue(role)) return <CatalogueDenied />;");
  });

  it("the pages a broad hiding pass would wrongly take are all still offered to everyone", () => {
    // This slice removed ONE page, for a reason specific to that page. It is not the general
    // "hide what this role cannot edit" sweep, and these four prove it.
    for (const role of ALL_ROLES)
      for (const href of ["/settings", "/reports", "/suppliers", "/reservations"])
        expect(offered(role), `${role} must still be offered ${href}`).toContain(href);
  });
});

/* ═══════════ §6 — NON-VACUITY: THE OLD BEHAVIOUR WOULD FAIL ═══════════ */

describe("ROLE-NAV-OFFICES-01 §6 — the shipped defect, modelled and refused", () => {
  /** The Dashboard exactly as it was before this slice: two filters, no offices filter. */
  const preSliceOffered = (role: unknown): string[] =>
    filterUsersNav(filterPartnerNav(navCards(), role), role).map((x) => x.href);

  it("the pre-slice pipeline DID offer Supervisor the Offices tile — that is the reported bug", () => {
    for (const role of DENIED_ROLES)
      expect(preSliceOffered(role), `${role} used to be offered it`).toContain("/offices");
    for (const role of DENIED_ROLES)
      expect(offered(role), `${role} is not any more`).not.toContain("/offices");
  });

  it("a restored tile for ANY denied role is caught, one role at a time", () => {
    // Three separate mutants in one place: supervisor, finance and regular each restored alone.
    for (const role of DENIED_ROLES) {
      const restored = filterUsersNav(filterPartnerNav(navCards(), role), role).map((x) => x.href);
      expect(restored.includes("/offices"), `${role}: the mutant really does differ`).toBe(true);
      expect(offered(role).includes("/offices"), `${role}: and the shipped pipeline refuses it`).toBe(false);
    }
  });

  it("a route that returned the catalogue with an empty list would be caught", () => {
    // The dead-door shape: page renders, table empty, reader learns nothing. §3 refuses it by
    // requiring the authored panel; this states the alternative in words so it cannot creep back.
    expect(OFFICES_PAGE.includes("<OfficesClient offices={[]}"), "no empty-list fallback").toBe(false);
    expect(OFFICES_PAGE.indexOf("return <OfficesDenied />;"))
      .toBeLessThan(OFFICES_PAGE.indexOf("<OfficesClient"));
  });

  it("losing Admin or Master access would be caught", () => {
    expect(canOpenOffices("admin"), "admin keeps it").toBe(true);
    expect(canOpenOffices("master"), "master keeps it").toBe(true);
    expect(offered("admin"), "admin tile").toContain("/offices");
    expect(offered("master"), "master tile").toContain("/offices");
  });
});
