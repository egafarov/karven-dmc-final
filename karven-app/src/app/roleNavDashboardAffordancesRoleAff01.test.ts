// ROLE-AFF-01 — THE DASHBOARD AFFORDANCE CLASSIFICATION. Tests and a written decision; this slice
// deliberately changes NO product behaviour, and the reason it changes none is itself the finding.
//
// WHAT THIS SLICE WAS ASKED TO DO. Generalise what ROLE-USERS-01 did to /users: stop offering roles
// doors that give them nothing. The instruction carried its own escape hatch — if discovery shows
// nothing else can be hidden without a separate owner decision, record the classification instead
// of forcing a change. Discovery said exactly that, and this file is the record.
//
// THE DEAD-DOOR SIGNATURE, AND WHERE IT ACTUALLY LIVES. The /users defect had one mechanical shape:
// a role test that answers with an EMPTY collection, so the screen renders a table with nothing in
// it. That shape was swept for across every non-test source file in the tree. It occurs in ONE
// file — lib/users/list.ts — and that door already closed in PR #187. There is no second dead door
// to close. §4 pins that sweep so the claim stays true rather than being a one-off observation.
//
// WHAT EVERY OTHER TILE ACTUALLY DOES. All twenty-one render a collection for every authenticated
// role. The catalogues DEGRADE — a non-editor still reads the rates, the menus, the vehicles, the
// blackout calendar — which is precisely the case §6 of roleNavMatrixRolePin01 exists to protect.
// Hiding them would take away information the role needs and give back nothing.
//
// WHAT DISCOVERY DID TURN UP. Three edit-policy questions, all of which this slice was explicitly
// forbidden to decide, and the sharpest of them was not on anybody's list:
//   · /hotels computed `canEdit` from a list of ALL FIVE roles, so it was always true. A role check
//     that checked nothing, guarding supplier rate data. SETTLED SINCE by HOTEL-ROLES-01, which is
//     the one row of this table a later slice has moved: the owner kept /hotels readable for every
//     authenticated role and narrowed every mutation — hotel profile, rates, stop-sales and
//     contacts alike — to Admin, Master and Supervisor, in the page AND in all ten server actions.
//     §8 DECISION A now records the answer instead of the open question.
//   · /holds derives no rights from role at all — every authenticated role has identical rights.
//     CORRECTED IN THE ADDENDUM: this bullet originally said "/offices and /holds", which was
//     wrong about /offices. `offices/page.tsx` computes `isAdmin` and hands it to OfficesClient,
//     which disables every field, hides Save / Delete / Deactivate / + New office, and prints
//     "Offices are managed by Admin only. You can view but not edit." So /offices IS role-derived
//     — read-only for everyone but Admin — and PR #186's baseline had it right all along. The
//     mistake came from a discovery pass that looked for `can*` predicates and never for
//     `isAdmin`; §8 now checks with a wide net so the same blind spot cannot recur.
//   · /suppliers gates per ROW rather than per role, a different and already-authored pattern.
//
// THE RULE THIS SLICE CONTRIBUTES. Not a hide — an invariant. §3 pins ROUTE-GATE PARITY: the set of
// tiles the Dashboard hides must equal the set of routes that refuse. A future slice that hides a
// tile without gating its route, or gates a route without hiding its tile, fails here. That is the
// generalisation the owner asked for, expressed as a law rather than as one more special case.
//
// EVIDENCE CLASS. Claims about pure modules are EXECUTED against the shipped predicates. Claims
// about pages are SOURCE-DERIVED, read COMMENT-STRIPPED, and marked `[source]`.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ITINERARIES_NAV_ITEMS } from "../lib/nav/itinerariesNav";
import { filterPartnerNav } from "../lib/partner/catalogueAccess";
import { filterUsersNav } from "../lib/users/manageAccess";
import { filterOfficesNav } from "../lib/office/manageAccess";
import { ALL_ROLES } from "../lib/auth/capabilities";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..");
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const code = (...p: string[]): string => {
  const f = join(SRC, ...p);
  return existsSync(f) ? strip(readFileSync(f, "utf8").replace(/\r\n/g, "\n")) : "";
};
const count = (hay: string, needle: string): number => hay.split(needle).length - 1;

const dash = code("app", "dashboard", "page.tsx");

/** Every module tile href, parsed from the shipped navCards literal. */
function moduleHrefs(): string[] {
  const at = dash.indexOf("const navCards");
  const end = dash.indexOf("];", at);
  if (at < 0 || end < 0) return [];
  return Array.from(dash.slice(at, end).matchAll(/href:\s*"([^"]+)"/g)).map((m) => m[1]);
}

/** A route's own page plus every client component beside it — the whole screen, as shipped. */
function screenOf(href: string): { page: string; client: string; both: string } {
  const dir = join(SRC, "app", ...href.replace(/^\//, "").split("/"));
  const page = code("app", ...href.replace(/^\//, "").split("/"), "page.tsx");
  const siblings = existsSync(dir)
    ? readdirSync(dir).filter((f) => /\.tsx$/.test(f) && f !== "page.tsx" && !/\.test\./.test(f))
    : [];
  const client = siblings
    .map((f) => strip(readFileSync(join(dir, f), "utf8").replace(/\r\n/g, "\n")))
    .join("\n");
  return { page, client, both: page + "\n" + client };
}

/** A ROLE ROUTE GATE, by shape — the same mechanical definition roleNavMatrixRolePin01 uses. */
const ROLE_GATE = /if \(!can[A-Za-z]+\([^)]*\)\)\s*return </;

/** Every page.tsx under src/app, comment-stripped, as a route path. */
function allPages(): { route: string; src: string }[] {
  const out: { route: string; src: string }[] = [];
  const walk = (dir: string, rel: string[]): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p, [...rel, e.name]);
      else if (e.name === "page.tsx")
        out.push({ route: "/" + rel.join("/"), src: strip(readFileSync(p, "utf8").replace(/\r\n/g, "\n")) });
    }
  };
  walk(join(SRC, "app"), []);
  return out.sort((a, b) => a.route.localeCompare(b.route));
}

/** What the Dashboard actually offers a role — the shipped composition, executed. */
const offered = (role: unknown): string[] =>
  filterOfficesNav(
    filterUsersNav(filterPartnerNav(moduleHrefs().map((href) => ({ href })), role), role), role,
  ).map((x) => x.href);

/* ═══════════ THE CLASSIFICATION TABLE ═══════════
 * The deliverable of this slice, written as DATA so the tests below can execute it rather than
 * describe it. One row per dashboard affordance. `action` is what this slice does about it — and
 * for twenty-one rows out of twenty-one, that is "nothing, and here is why". */

type Action = "KEEP VISIBLE" | "ALREADY HANDLED" | "OWNER DECISION NEEDED";

interface Tile {
  readonly href: string;
  readonly group: "module" | "itinerary";
  /** roles that are NOT offered this tile today; empty means everybody sees it */
  readonly hiddenFor: readonly string[];
  /** does the route itself refuse a wrong-role visitor? */
  readonly routeGate: boolean;
  /** is the page worth opening for a role that cannot edit it? */
  readonly usefulReadOnly: boolean;
  /** is "who may EDIT here" settled, still open, or not a question this screen asks? */
  readonly editPolicy: "settled" | "open" | "none-asked";
  readonly action: Action;
  readonly why: string;
}

const HIDDEN_FROM_THREE = ["supervisor", "finance", "regular"] as const;

const CLASSIFICATION: readonly Tile[] = [
  { href: "/reservations", group: "module", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "settled", action: "KEEP VISIBLE",
    why: "the operational cockpit; finance columns degrade by role, the rows do not" },
  { href: "/holds", group: "module", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "none-asked", action: "KEEP VISIBLE",
    why: "every live hold and its deadline; no role-derived rights on this screen at all" },
  { href: "/partners", group: "module", hiddenFor: HIDDEN_FROM_THREE, routeGate: true, usefulReadOnly: false, editPolicy: "settled", action: "ALREADY HANDLED",
    why: "PCL-01: commercially sensitive, filtered and gated on the same predicate" },
  { href: "/suppliers", group: "module", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "settled", action: "KEEP VISIBLE",
    why: "who KARVEN pays; editability is decided per ROW with an authored reason, not per role" },
  { href: "/hotels", group: "module", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "settled", action: "KEEP VISIBLE",
    why: "rate catalogue readable by every role; HOTEL-ROLES-01 narrowed every write to admin/master/supervisor - see S8 DECISION A" },
  { href: "/landmarks", group: "module", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "settled", action: "KEEP VISIBLE",
    why: "museums and sights; read-only below admin/master/supervisor and still worth reading" },
  { href: "/restaurants", group: "module", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "settled", action: "KEEP VISIBLE",
    why: "menus, halal flags and commissions; the same degrade-not-refuse shape" },
  { href: "/guides", group: "module", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "settled", action: "KEEP VISIBLE",
    why: "languages and rates; guide expenses are operational reading for everyone" },
  { href: "/transport", group: "module", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "settled", action: "KEEP VISIBLE",
    why: "vehicles, companies and routes; three read-only tabs below the edit line" },
  { href: "/optionals", group: "module", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "open", action: "OWNER DECISION NEEDED",
    why: "reusable excursions; DECISION 2 in roleNavMatrixRolePin01 is still open - screen restricts, action does not" },
  { href: "/extra-services", group: "module", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "settled", action: "KEEP VISIBLE",
    why: "MICE and one-off services; read-only below supervisor" },
  { href: "/reports", group: "module", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "none-asked", action: "KEEP VISIBLE",
    why: "GUARD RAIL: degrades by role rather than refusing; profit columns gate, the report does not" },
  { href: "/settings", group: "module", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "settled", action: "KEEP VISIBLE",
    why: "GUARD RAIL: brand and requisites; read-only roles are told so in words and still see the content" },
  // RESTATED by ROLE-NAV-OFFICES-01. This row used to read hiddenFor: [], routeGate: false,
  // usefulReadOnly: true, action: "KEEP VISIBLE" — "still worth opening". That was this slice's
  // general principle (degrade, don't refuse) applied WITHOUT asking what a non-admin actually
  // gets from the page. The owner asked, from alpha feedback, and the answer was: nothing. Office
  // identity already reaches every screen where it is operationally needed, as a prop; what is
  // left here for a reader who cannot edit is the co-work explainer and the company's legal,
  // contact, address and bank details. So the row flips.
  { href: "/offices", group: "module", hiddenFor: HIDDEN_FROM_THREE, routeGate: true, usefulReadOnly: false, editPolicy: "settled", action: "ALREADY HANDLED",
    why: "ROLE-NAV-OFFICES-01: Admin and Master only; the other three get an authored refusal, not a read-only catalogue" },
  { href: "/users", group: "module", hiddenFor: HIDDEN_FROM_THREE, routeGate: true, usefulReadOnly: false, editPolicy: "settled", action: "ALREADY HANDLED",
    why: "ROLE-USERS-01: the dead door this whole line of work started from" },
  { href: "/pricing", group: "module", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "none-asked", action: "OWNER DECISION NEEDED",
    why: "GUARD RAIL for this slice, but DECISION 3 is open: it is a client sandbox with NO auth check at all" },
  { href: "/quote", group: "itinerary", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "settled", action: "KEEP VISIBLE",
    why: "authoring screen; partner linking already degrades on the catalogue predicate" },
  { href: "/quotations", group: "itinerary", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "none-asked", action: "KEEP VISIBLE",
    why: "saved offers and versions; RLS scopes the rows, role does not" },
  { href: "/constructor", group: "itinerary", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "none-asked", action: "KEEP VISIBLE",
    why: "day-by-day planner; no role-derived rights" },
  { href: "/templates", group: "itinerary", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "none-asked", action: "KEEP VISIBLE",
    why: "reusable programmes; no role-derived rights" },
  { href: "/library", group: "itinerary", hiddenFor: [], routeGate: false, usefulReadOnly: true, editPolicy: "settled", action: "KEEP VISIBLE",
    why: "every tour calculated; partner columns degrade on the catalogue predicate" },
] as const;

const byHref = (h: string): Tile => CLASSIFICATION.find((t) => t.href === h)!;

/* ═══════════ §1 — THE TABLE COVERS THE SHIPPED INVENTORY, EXACTLY ═══════════ */

describe("ROLE-AFF-01 §1 — the classification is complete and current", () => {
  it("one row per shipped affordance, no row for anything that does not exist", () => {
    const modules = moduleHrefs();
    const itineraries = ITINERARIES_NAV_ITEMS.map((i) => i.href);
    expect(modules.length, "[source] module tiles in navCards").toBe(16);
    expect(itineraries.length, "itinerary tiles, executed against the shipped model").toBe(5);
    expect(CLASSIFICATION.length, "the table classifies all 21").toBe(21);
    expect(CLASSIFICATION.filter((t) => t.group === "module").map((t) => t.href), "module rows, in shipped order")
      .toEqual(modules);
    expect(CLASSIFICATION.filter((t) => t.group === "itinerary").map((t) => t.href), "itinerary rows, in shipped order")
      .toEqual(itineraries);
  });

  it("every row carries a reason, not a shrug", () => {
    for (const t of CLASSIFICATION) {
      expect(t.why.length, `${t.href} must say why`).toBeGreaterThan(30);
      expect(["KEEP VISIBLE", "ALREADY HANDLED", "OWNER DECISION NEEDED"]).toContain(t.action);
    }
  });

  it("this slice hides nothing new — 18 keep-visible-or-open, 3 already handled", () => {
    // The headline finding, as an assertion. If a later slice hides a tile, this count moves and
    // the author has to come back here and say which row changed and on whose decision.
    //
    // HOTEL-ROLES-01 SAID SO. /hotels left the open list and joined KEEP VISIBLE (16 → 17) when the
    // owner settled its edit policy. Note what did NOT move: `hiddenFor` is still empty and
    // ALREADY HANDLED is still exactly the two gated tiles. Settling who may EDIT a screen is not
    // the same act as hiding it, and this test is where the difference is kept honest — a slice
    // that tried to hide /hotels instead would have to change a different line.
    // RESTATED by ROLE-NAV-OFFICES-01: /offices joined the handled list when the owner decided
    // it. Note what the restatement does NOT do — it does not widen `hiddenFor` anywhere else,
    // so the distinction this test defends (settling an edit policy is not hiding a screen) is
    // intact; one row moved, on a named decision, exactly as the comment above demands.
    expect(CLASSIFICATION.filter((t) => t.action === "ALREADY HANDLED").map((t) => t.href))
      .toEqual(["/partners", "/offices", "/users"]);
    expect(CLASSIFICATION.filter((t) => t.action === "OWNER DECISION NEEDED").map((t) => t.href).sort())
      .toEqual(["/optionals", "/pricing"]);
    expect(CLASSIFICATION.filter((t) => t.action === "KEEP VISIBLE").length).toBe(16);
  });
});

/* ═══════════ §2 — EVERY "USEFUL READ-ONLY" CLAIM IS CHECKED AGAINST THE SHIPPED SCREEN ═══════════ */

describe("ROLE-AFF-01 §2 — the useful-read-only column is evidence, not opinion", () => {
  it("[source] every tile renders a collection — there is something on every screen to read", () => {
    for (const t of CLASSIFICATION) {
      const s = screenOf(t.href);
      expect(s.both.length, `non-vacuity: ${t.href} source was read`).toBeGreaterThan(300);
      expect(s.both, `[source] ${t.href} renders a collection`).toContain(".map(");
    }
  });

  it("[source] every tile but the pricing sandbox reads real data", () => {
    for (const t of CLASSIFICATION) {
      const s = screenOf(t.href);
      if (t.href === "/pricing") {
        // The one exception, and it is the pinned defect: a client-side sandbox over a local
        // constant. It reads no tenant data, which is exactly why it needs no session today.
        expect(s.page, "[source] /pricing computes from a local constant").toContain("DEMO_INPUT");
        expect(s.page, "[source] …and touches no server client").not.toContain("createClient");
        continue;
      }
      expect(s.page, `[source] ${t.href} issues at least one read`).toContain('.from("');
    }
  });

  it("[source] the catalogues DEGRADE rather than refuse — a non-editor still sees the content", () => {
    // This is the whole argument for keeping them visible. Each hands an edit right DOWN to its
    // screen instead of refusing at the door, so the rows render either way.
    for (const href of ["/hotels", "/landmarks", "/restaurants", "/guides", "/transport", "/optionals", "/extra-services"]) {
      const s = screenOf(href);
      expect(s.both, `[source] ${href} passes an edit right to the screen`).toContain("canEdit");
      expect(ROLE_GATE.test(s.page), `[source] ${href} does NOT refuse at the route`).toBe(false);
      expect(byHref(href).usefulReadOnly, `${href} is classified useful read-only`).toBe(true);
    }
  });
});

/* ═══════════ §3 — ROUTE-GATE PARITY: THE RULE THIS SLICE CONTRIBUTES ═══════════ */

describe("ROLE-AFF-01 §3 — a hidden tile and a gated route are one decision, never two", () => {
  /** Tiles the shipped Dashboard pipeline removes for at least one of the five roles. */
  const hiddenTiles = (): string[] => {
    const all = moduleHrefs();
    const hidden = new Set<string>();
    for (const role of ALL_ROLES)
      for (const h of all) if (!offered(role).includes(h)) hidden.add(h);
    return [...hidden].sort();
  };
  const gatedRoutes = (): string[] =>
    allPages().filter((p) => ROLE_GATE.test(p.src)).map((p) => p.route).sort();
  const top = (route: string): string => "/" + route.split("/").filter(Boolean)[0];

  it("the two sets agree today", () => {
    // RESTATED by ROLE-NAV-OFFICES-01: /offices joined both lists on the same day, which is
    // exactly what RULE A and RULE B below demand — a hidden tile and a gated route, together.
    expect(hiddenTiles(), "executed through the shipped filters").toEqual(["/offices", "/partners", "/users"]);
    expect(gatedRoutes(), "[source] every route that refuses on a role").toEqual(["/offices", "/partners", "/partners/[id]", "/users"]);
  });

  it("RULE A — no hidden tile without a gate: hiding a link is discoverability, not access control", () => {
    const gated = gatedRoutes();
    for (const tile of hiddenTiles())
      expect(gated, `${tile} is hidden from some role, so its route MUST refuse them too`).toContain(tile);
  });

  it("RULE B — no gate without a hide: a route that refuses must not still be advertised", () => {
    const hiddenTops = new Set(hiddenTiles().map(top));
    for (const route of gatedRoutes())
      expect(hiddenTops, `${route} refuses on a role, so its tile MUST be filtered out`).toContain(top(route));
  });

  it("the table's own routeGate column agrees with both", () => {
    const gated = new Set(gatedRoutes());
    for (const t of CLASSIFICATION) {
      expect(t.routeGate, `${t.href}: table vs shipped gate`).toBe(gated.has(t.href));
      expect(t.hiddenFor.length > 0, `${t.href}: table vs shipped filter`).toBe(t.routeGate);
    }
  });
});

/* ═══════════ §4 — THERE IS NO SECOND DEAD DOOR ═══════════ */

describe("ROLE-AFF-01 §4 — the dead-door sweep, and why this slice hides nothing", () => {
  /** THE THREE SHAPES A DEAD DOOR CAN TAKE, spelled out precisely.
   *
   *  The first version of this sweep only knew the LOADER shape — `return { users: [] }` — because
   *  that is the one /users happened to use. A page-level dead door does not look like that. It
   *  looks like a role-guarded return of a client component whose collection props are empty:
   *
   *      if (role !== "admin") return <OptionalsClient optionals={[]} costs={[]} />;
   *
   *  which renders a complete screen containing nothing. THAT is the shape this guard exists to
   *  prevent, and S3 is the reason it now can.
   *
   *  What this deliberately is NOT is a broad `/return[^;]*\[\]/`. That pattern matches
   *  `return [...items]`, `return [a, b]` and every other array literal, and the false positives
   *  drown the signal. Each shape below matches an EMPTY collection and nothing else. */
  const EMPTY_COLLECTION = [
    /return\s*\{[^}]*:\s*\[\s*\]/,                    // S1 — loader:  return { users: [] }
    /return\s*\[\s*\]\s*;/,                           // S2 — helper:  return [];
    /return\s*<[A-Z][\w.]*[^>]*=\{\s*\[\s*\]\s*\}/,   // S3 — page:    return <Client rows={[]} />
  ];
  /** The guard must be a CONDITION, and it must be about a ROLE — `if (!user)` is a session check,
   *  not a dead door. Both parts are required, and both must appear on the return's own line or on
   *  the line immediately above it. The window is two lines on purpose: a wider one paired returns
   *  with role mentions that had nothing to do with them. */
  const ROLE_CONDITION = /\bif\s*\(/;
  const ROLE_TOKEN = /\b(role|isAdmin|isMaster|can[A-Z]\w*)\b/;

  /** Every non-test source file that answers a role test with an EMPTY collection. Comment-stripped,
   *  so prose about the shape never counts as the shape. */
  function deadDoorFiles(): string[] {
    const out: string[] = [];
    const walk = (dir: string, rel: string[]): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) { walk(p, [...rel, e.name]); continue; }
        if (!/\.tsx?$/.test(e.name) || /\.test\./.test(e.name)) continue;
        const lines = strip(readFileSync(p, "utf8").replace(/\r\n/g, "\n")).split("\n");
        const hit = lines.some((l, i) => {
          if (!EMPTY_COLLECTION.some((re) => re.test(l))) return false;
          const window = (i > 0 ? lines[i - 1] : "") + "\n" + l;
          return ROLE_CONDITION.test(window) && ROLE_TOKEN.test(window);
        });
        if (hit) out.push([...rel, e.name].join("/"));
      }
    };
    walk(SRC, []);
    return out.sort();
  }

  /** The signature's contract, exercised directly. A sweep is only as good as what it refuses. */
  const fires = (prev: string, line: string): boolean => {
    if (!EMPTY_COLLECTION.some((re) => re.test(line))) return false;
    const window = prev + "\n" + line;
    return ROLE_CONDITION.test(window) && ROLE_TOKEN.test(window);
  };

  it("SIGNATURE CONTRACT — it catches all three shapes, including the page-level one", () => {
    expect(fires("", '  if (!isAdmin) return { isAdmin: false, users: [] };'), "S1 loader").toBe(true);
    expect(fires("", '  if (!canManageUsers(role)) return [];'), "S2 helper").toBe(true);
    expect(fires("", '  if (role !== "admin") return <OptionalsClient optionals={[]} costs={[]} />;'), "S3 page").toBe(true);
    // …and the two-line form, because a long guard often wraps.
    expect(fires('  if (role !== "admin")', '    return <OptionalsClient optionals={[]} costs={[]} />;'), "S3, guard on the line above").toBe(true);
  });

  it("SIGNATURE CONTRACT — and it refuses the false positives a broad pattern would swallow", () => {
    // Each of these is real, shipped code or close to it. A `/return[^;]*\[\]/` pattern flags them all.
    expect(fires("", "  if (canUsePartnerCatalogue(role)) return [...items];"), "a spread is not empty").toBe(false);
    expect(fires("", "  if (canManageUsers(role)) return [...items];"), "nor is this one").toBe(false);
    expect(fires("", "  if (x) return [1, 2];"), "a populated literal is not empty").toBe(false);
    expect(fires("", "  if (!user) return { data: [] };"), "a SESSION check is not a role check").toBe(false);
    expect(fires("", "  return [];"), "an unguarded empty return is not a dead door").toBe(false);
    expect(fires("", "  return <Client rows={rows} />;"), "a page that renders real rows is fine").toBe(false);
    // The window is two lines, not three: a role mention further up must not adopt an unrelated return.
    expect(fires("  const x = 1;", "    return <OptionalsClient optionals={[]} costs={[]} />;"), "guard too far away").toBe(false);
  });

  it("the signature occurs in exactly ONE file, and that door is already gated", () => {
    // THE FINDING OF THIS SLICE, as an assertion. If a future screen grows a role test that
    // empties its own list — loader-shaped or page-shaped — this fails and that screen has to be
    // gated or justified.
    expect(deadDoorFiles(), "[source] the only place a role test empties a collection")
      .toEqual(["lib/users/list.ts"]);
    expect(ROLE_GATE.test(code("app", "users", "page.tsx")),
      "[source] …and /users refuses at the route, so nobody reaches that empty result").toBe(true);
  });

  it("non-vacuity: the sweep really did read the tree and really can fire", () => {
    // Without this, an empty result above could mean "found nothing" or "looked nowhere".
    let files = 0;
    const walk = (dir: string): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name) && !/\.test\./.test(e.name)) files++;
      }
    };
    walk(SRC);
    expect(files, "the sweep visited the whole source tree").toBeGreaterThan(150);
    expect(code("lib", "users", "list.ts"), "[source] and the one hit is the real shape")
      .toContain("if (!isAdmin) return { isAdmin: false, serviceKey: false, canMaintain: false, users: [] };");
  });
});

/* ═══════════ §5 — THE GUARD RAILS ═══════════ */

describe("ROLE-AFF-01 §5 — the pages the owner named must stay reachable", () => {
  // RESTATED by ROLE-NAV-OFFICES-01. /offices was a guard rail here — a page no hiding pass was
  // allowed to take away. The owner has now taken it away deliberately, for three roles, having
  // answered the question this list assumed: what does a non-editing reader GET from it. The
  // other five are untouched and the rail still holds for them.
  const GUARD_RAILS = ["/settings", "/reports", "/suppliers", "/reservations", "/pricing"] as const;

  it("offered to every role, including roles that do not exist yet", () => {
    for (const role of [...ALL_ROLES, null, undefined, "", "auditor", {}] as unknown[])
      for (const href of GUARD_RAILS)
        expect(offered(role), `${String(role) || "(empty role)"} must still be offered ${href}`).toContain(href);
  });

  it("[source] and none of them refuses at the route", () => {
    for (const href of GUARD_RAILS) {
      const s = screenOf(href);
      expect(s.page.length, `non-vacuity: ${href} page was read`).toBeGreaterThan(200);
      expect(ROLE_GATE.test(s.page), `[source] ${href} must refuse nobody`).toBe(false);
    }
  });

  it("each is classified KEEP VISIBLE or carries an open decision — never a hide", () => {
    for (const href of GUARD_RAILS) {
      expect(byHref(href).hiddenFor, `${href} is hidden from nobody`).toEqual([]);
      expect(byHref(href).action, `${href}`).not.toBe("ALREADY HANDLED");
    }
  });
});

/* ═══════════ §6 — WHAT THE TWO EARLIER SLICES DECIDED, UNCHANGED ═══════════ */

describe("ROLE-AFF-01 §6 — /partners and /users are exactly where PR #186/#187 left them", () => {
  it("/partners — admin and master only, filtered and gated", () => {
    for (const role of ["admin", "master"]) expect(offered(role), role).toContain("/partners");
    for (const role of HIDDEN_FROM_THREE) expect(offered(role), role).not.toContain("/partners");
    expect(code("app", "partners", "page.tsx"), "[source] the gate is untouched")
      .toContain("if (!canUsePartnerCatalogue(role)) return <CatalogueDenied />;");
  });

  it("/users — admin and master only, filtered and gated", () => {
    for (const role of ["admin", "master"]) expect(offered(role), role).toContain("/users");
    for (const role of HIDDEN_FROM_THREE) expect(offered(role), role).not.toContain("/users");
    expect(code("app", "users", "page.tsx"), "[source] the gate is untouched")
      .toContain("if (!canManageUsers(role)) return <TeamDenied />;");
  });

  it("the dashboard pipeline is now THREE composed filters, and nothing else", () => {
    // RESTATED by ROLE-NAV-OFFICES-01 — this said "the same two composed filters". A third was
    // added, by the same shape: a named predicate in its own pure module, one call, composed
    // rather than merged into a general "hide what this role cannot edit" pass.
    expect(count(dash, "filterPartnerNav("), "[source]").toBe(1);
    expect(count(dash, "filterUsersNav("), "[source]").toBe(1);
    expect(count(dash, "filterOfficesNav("), "[source]").toBe(1);
    expect(dash, "[source] composed, in this order")
      .toContain("const modules = filterOfficesNav(filterUsersNav(filterPartnerNav(navCards, role), role), role);");
    expect(count(dash, "navCards.filter("), "[source] no other filtering path appeared").toBe(0);
  });

  it("the matrix totals now read 21 / 21 / 18 / 18 / 18", () => {
    // RESTATED by ROLE-NAV-OFFICES-01 — was 19 for the three. One tile left their dashboard and
    // it is the same one for all three, which is what makes this a single decision rather than
    // three coincidences. Admin and Master are untouched.
    const total = (role: string): number => offered(role).length + ITINERARIES_NAV_ITEMS.length;
    expect(total("admin")).toBe(21);
    expect(total("master")).toBe(21);
    for (const role of HIDDEN_FROM_THREE) expect(total(role), role).toBe(18);
  });
});

/* ═══════════ §7 — UNKNOWN AND FUTURE ROLES ═══════════ */

describe("ROLE-AFF-01 §7 — deny by default, all the way out to the edge", () => {
  it("an unrecognised role gets the restricted view, never the privileged one", () => {
    for (const role of [null, undefined, "", "Admin", "MASTER", "auditor", "owner", 0, {}, []] as unknown[]) {
      expect(offered(role), "no catalogue").not.toContain("/partners");
      expect(offered(role), "no team door").not.toContain("/users");
      expect(offered(role), "no offices either").not.toContain("/offices");
      // RESTATED by ROLE-NAV-OFFICES-01: was 14. Deny-by-default now closes three doors, not two.
      expect(offered(role).length, "…and nothing else is taken away either").toBe(13);
    }
  });

  it("a future role added to the union would still be denied both, until someone decides otherwise", () => {
    // Executed against the predicates rather than the tile list: this is the property that makes
    // "deny by default" true for roles that do not exist yet.
    expect(offered("a-role-invented-next-year")).not.toContain("/partners");
    expect(offered("a-role-invented-next-year")).not.toContain("/users");
  });
});

/* ═══════════ §8 — THE EDIT-POLICY DECISIONS, PINNED BY THEIR HINGE FACTS ═══════════ */

describe("ROLE-AFF-01 §8 — the three edit-policy questions, and what has become of them", () => {
  // Written as assertions on the FACT each decision turns on. Taking a decision breaks the test
  // that assumed it was open, which is how the next slice is forced to come back here and say so.
  // DECISION A is the proof that the mechanism works: it broke, and this is what it was replaced by.

  it("DECISION A — /hotels: TAKEN. Read for every role, write for admin/master/supervisor", () => {
    // THE SHARPEST FINDING OF THIS DISCOVERY, and it was on nobody's candidate list: a role check
    // whose list is every role is not a role check. Supplier rate data — cost data — was editable
    // by Finance and by Regular. ROLE-AFF-01 was forbidden to decide it and so recorded it; the
    // owner then decided it and HOTEL-ROLES-01 carried it out. The ANSWER now stands exactly where
    // the question stood, so the two can never be mistaken for one another.
    const page = code("app", "hotels", "page.tsx");
    const actions = code("app", "hotels", "hotelActions.ts");
    const access = code("lib", "hotel", "editAccess.ts");
    expect(page.length + actions.length + access.length, "non-vacuity: all three files were read").toBeGreaterThan(2000);

    // ONE — the always-true list is gone from the page, and a named predicate stands in its place.
    expect(page, "[source] the five-role list is gone").not.toContain('"regular", "finance"');
    expect(page, "[source] …replaced by the named predicate")
      .toContain("const canEdit = canEditHotelCatalogue(prof?.role);");
    expect(access, "[source] which draws the same line the neighbours draw")
      .toContain('["admin", "master", "supervisor"]');

    // TWO — the tile is still visible and the route still refuses nobody. Settling who may EDIT a
    // screen is not the same act as hiding it, and this slice's whole argument depends on that.
    expect(byHref("/hotels").hiddenFor, "not a visibility question — it never was").toEqual([]);
    expect(byHref("/hotels").editPolicy, "the decision is taken").toBe("settled");
    expect(byHref("/hotels").action).toBe("KEEP VISIBLE");
    expect(ROLE_GATE.test(page), "[source] /hotels refuses nobody at the door").toBe(false);
    for (const role of ALL_ROLES) expect(offered(role), `${role}`).toContain("/hotels");

    // THREE — and the real door is the SERVER, not a button the page declined to render. All ten
    // writes guard, and the refusal is RETURNED rather than thrown, which is the A-008 lesson.
    // The two counts are asserted together so an eleventh, unguarded write fails here.
    expect(count(actions, "export async function"), "[source] ten writes").toBe(10);
    expect(count(actions, 'if (!canEditHotelCatalogue(role)) return deny("NOT_PERMITTED", HOTEL_CATALOGUE_WRITE_DENIED);'),
      "[source] …and ten guards").toBe(10);
    expect(count(actions, "HOTEL_CATALOGUE_WRITE_DENIED"),
      "[source] the sentence appears ELEVEN times: one import plus the ten guards, and nowhere else").toBe(11);

    // The neighbours, for contrast — the line /hotels now draws WITH them rather than against them.
    for (const href of ["landmarks", "restaurants", "transport", "extra-services"])
      expect(code("app", href, "page.tsx"), `[source] /${href} draws the line at three roles`)
        .toContain('["admin", "master", "supervisor"].includes(');
  });

  it("DECISION B — /optionals: the screen restricts editing, the action does not", () => {
    // Carried forward from roleNavMatrixRolePin01 DECISION 2, unchanged and still open.
    expect(code("app", "optionals", "page.tsx"), "hinge A: the SCREEN restricts to three roles")
      .toContain('canEdit={["admin", "master", "supervisor"].includes(role)}');
    expect(code("app", "optionals", "actions.ts"), "hinge B: the ACTION adds no role check of its own")
      .not.toContain('["admin"');
    expect(byHref("/optionals").editPolicy).toBe("open");
  });

  it("DECISION C — /pricing: still on every dashboard, still with no authentication at all", () => {
    // Carried forward from roleNavMatrixRolePin01 DECISION 3. This slice keeps it visible because
    // the owner named it a guard rail; that is a VISIBILITY decision and does not settle the
    // AUTHENTICATION one, which remains open.
    const page = code("app", "pricing", "page.tsx");
    expect(page, "non-vacuity: the real page was read").toContain("DEMO_INPUT");
    expect(page, "hinge A: no session is required — in code, not merely in a comment")
      .not.toContain('redirect("/login")');
    expect(moduleHrefs(), "hinge B: and it is still offered to everyone").toContain("/pricing");
    expect(byHref("/pricing").action).toBe("OWNER DECISION NEEDED");
  });

  /** ANY right derived from role, however it is spelled. The first version of this section asked
   *  only whether a screen contained `const canEdit =`, which is one spelling out of several — and
   *  that narrow question is exactly how /offices was misclassified: it uses `isAdmin`. */
  const ROLE_DERIVED_RIGHT = /\b(const\s+(is|can)[A-Z]\w*\s*=|(is|can)[A-Z]\w*=\{|\]\.includes\(role\)|role\s*[=!]==)/;

  it("SUPERSEDED — /offices is role-derived AND now role-gated: Admin and Master only", () => {
    // RESTATED TWICE, and both restatements are worth keeping in view.
    //   1. This slice first claimed /offices derived no rights from role. Wrong — it uses
    //      `isAdmin`, the Revisor caught it, and the assertion was corrected to "read-only for
    //      everyone but Admin, and it says so… which is the whole argument for keeping it visible".
    //   2. ROLE-NAV-OFFICES-01 now retires that argument. Explaining your own read-only state is
    //      better than a silent dead door, but it is not a reason to offer a page whose remaining
    //      content — the co-work explainer plus the company's legal, contact, address and bank
    //      details — is of no operational use to the reader. The owner made that call from alpha
    //      feedback. The edit right below is UNCHANGED; only the door moved.
    const page = code("app", "offices", "page.tsx");
    const client = code("app", "offices", "OfficesClient.tsx");
    expect(page, "[source] the page still computes the same Admin-only edit right")
      .toContain('const isAdmin = role === "admin";');
    expect(page, "[source] …and still hands it to the screen").toContain("isAdmin={isAdmin}");
    expect(client, "[source] every field is still disabled for a non-Admin").toContain("const ro = !isAdmin;");
    expect(client, "[source] …and a Master reader is still TOLD, in product copy")
      .toContain("Offices are managed by <b>Admin</b> only. You can view but not edit.");
    expect(page, "[source] and the section itself is now gated before any office is read")
      .toContain("if (!canOpenOffices(role)) return <OfficesDenied />;");
    expect(byHref("/offices").editPolicy, "settled, not unasked").toBe("settled");
    expect(byHref("/offices").action).toBe("ALREADY HANDLED");
    expect(byHref("/offices").hiddenFor, "hidden from the three").toEqual(HIDDEN_FROM_THREE);
    for (const role of ["admin", "master"]) expect(offered(role), `${role}`).toContain("/offices");
    for (const role of HIDDEN_FROM_THREE) expect(offered(role), `${role}`).not.toContain("/offices");
  });

  it("ONE screen derives no rights from role at all: /holds — recorded, not judged", () => {
    // /holds gives every authenticated role identical rights. That may be correct, or it may be an
    // unasked question. Not this slice's to answer; written down so the next policy pass starts
    // from a fact. Checked with the WIDE net, so the /offices blind spot cannot repeat here.
    const s = screenOf("/holds");
    expect(s.both.length, "non-vacuity: the screen was read").toBeGreaterThan(1000);
    expect(ROLE_DERIVED_RIGHT.test(s.both), "[source] /holds derives no right from role, in any spelling").toBe(false);
    expect(byHref("/holds").editPolicy).toBe("none-asked");
    expect(byHref("/holds").hiddenFor, "and stays visible regardless").toEqual([]);
    // Non-vacuity for the net itself: it must fire on a screen that DOES derive a right.
    expect(ROLE_DERIVED_RIGHT.test(code("app", "offices", "page.tsx")), "the net is live").toBe(true);
    expect(ROLE_DERIVED_RIGHT.test(code("app", "landmarks", "page.tsx")), "…on more than one spelling").toBe(true);
  });
});

/* ═══════════ §9 — THIS SLICE CHANGED NO BEHAVIOUR ═══════════ */

describe("ROLE-AFF-01 §9 — classification only", () => {
  it("no new role predicate, no new filter, no new gate was introduced", () => {
    // The dashboard pipeline, the gate inventory and the predicate surface are all exactly as
    // ROLE-USERS-01 left them. If a later slice adds a third filter or a fourth gate, these fail.
    // RESTATED by ROLE-NAV-OFFICES-01: a third filter and a fourth gate WERE introduced, as one
    // decision, by the owner. The numbers move together — which is the property §3 enforces.
    expect(count(dash, "Nav("), "[source] three filter calls").toBe(3);
    expect(allPages().filter((p) => ROLE_GATE.test(p.src)).length, "[source] four gated routes").toBe(4);
    expect(allPages().length, "[source] 37 routes, unchanged").toBe(37);
  });

  it("no migration was added", () => {
    const migrations = readdirSync(resolve(SRC, "..", "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    // HOTEL-RLS-01 took 0083 to close the database half of the policy ROLE-AFF-01 §8 recorded as
    // DECISION A. The count becomes a REGISTER: every file above 0082 is named with its owning
    // slice, so a migration from THIS slice would still be unnamed here and still fail.
    expect(migrations.length, "the migrations directory was really read").toBeGreaterThan(50);
    expect(migrations.filter((f) => Number(f.slice(0, 4)) > 82).sort(), "ROLE-AFF-01 adds no migration").toEqual([
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT ROLE-AFF-01.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT ROLE-AFF-01.
    ]);
  });

  it("this file reads the repository and never writes to it", () => {
    const self = strip(readFileSync(join(SRC, "app", "roleNavDashboardAffordancesRoleAff01.test.ts"), "utf8").replace(/\r\n/g, "\n"));
    const fsImports = Array.from(self.matchAll(/import \{([^}]*)\} from "node:fs";/g));
    expect(fsImports.length, "non-vacuity: exactly one node:fs import statement is present").toBe(1);
    expect(fsImports[0][1].split(",").map((s) => s.trim()).sort(),
      "a classification test may read the tree and nothing more").toEqual(["existsSync", "readFileSync", "readdirSync"]);
  });
});
