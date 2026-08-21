// PCL-01 — PARTNER CATALOGUE LOCKDOWN. The catalogue is Admin/Master; everyone else keeps the
// company NAME and loses the directory.
//
// THE LEAK THAT PRODUCED THIS SLICE. Signed in as Finance, `/partners` opened and listed the whole
// B2B directory of the office subtree, `Commission %` column included. There was no role gate on
// the route at all — only an auth check — and `partner_select` has carried no role term since
// 0053/0066:
//
//     tenant_id = private.auth_tenant_id() and private.auth_can_see_office(office_id)
//
// `partner_write` was worse: `private.auth_can_manage_office` (0066 body) grants EVERY role its
// own office, so Finance, Supervisor and Regular could also INSERT and UPDATE partner rows.
//
// WHAT IS PROVED HERE, and how:
//   §1 the pure predicate and the nav filter, called for real, including the deny-by-default edges;
//   §2 that no refusal sentence anywhere in this slice leaks database, framework or mechanism text;
//   §3 the two routes refuse BEFORE they read — an ordering fact, proved on the source, because a
//      guard that runs after the rows are in memory is a rendering choice and not access control;
//   §4 that every partner write action is gated, and that createPartner's gate precedes its first
//      database call;
//   §5 that the PR #127 tenant-wide code retry is untouched for Admin/Master;
//   §6 that Finance keeps invoicing: the app pre-check is gone, the 0060 DEFINER trigger is the
//      authority, and its two tags are translated into authored sentences;
//   §7 that contextual company name survives everywhere it was promised — reservations, invoices,
//      payments, reports — with no partner SELECT anywhere near it;
//   §8 the Supervisor/Regular free-text authoring path, played through the real validator, and
//      pinned in the two screens and the two actions;
//   §9 the migration: role term added, office scope NOT widened, the 0069 hand-copies fixed, the
//      payment-snapshot trigger, and the brand function's re-check.
//
// Source pins are used wherever the subject is a "use server" or "use client" module or a React
// server component: vitest runs `environment: "node"` with no "@/" alias, so those files cannot be
// imported here at all. Everything that CAN be executed is executed — §1, §5, §6 and §8 call real
// shipped functions rather than describing them.
//
// Relative imports throughout: the vitest config resolves no "@/" alias.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  canUsePartnerCatalogue, canLinkPartner, filterPartnerNav, isPartnerCatalogueHref,
  PARTNER_CATALOGUE_ROLES, PARTNER_CATALOGUE_DENIED, PARTNER_CATALOGUE_DENIED_TITLE,
  PARTNER_CATALOGUE_WRITE_DENIED, PARTNER_LINK_DENIED,
  PARTNER_FREE_TEXT_NOTE, PARTNER_FREE_TEXT_LABEL,
} from "../../lib/partner/catalogueAccess";
import {
  invoicePartnerCodeRefusal, INVOICE_PARTNER_CODE_INVALID, INVOICE_PARTNER_MISSING,
  PARTNER_CODE_INVALID_TAG, PARTNER_MISSING_TAG,
} from "../../lib/invoice/partnerNumber";
import {
  emptyDirectCreateDraft, validateDirectCreate, DIRECT_COMPANY_NAME_REQUIRED,
  type DirectCreateDraft,
} from "../../lib/reservation/directUi";
import { insertWithFreeCode, UNIQUE_VIOLATION, PARTNER_CODE_UNIQUE_CONSTRAINT } from "../../lib/partner/codeConflict";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const readMig = (f: string) => readFileSync(join(process.cwd(), "supabase", "migrations", f), "utf8");

const listPage = read("app", "partners", "page.tsx");
const detailPage = read("app", "partners", "[id]", "page.tsx");
const partnerActions = read("app", "partners", "actions.ts");
const dashboard = read("app", "dashboard", "page.tsx");
const invoiceActions = read("app", "invoices", "actions.ts");
const quoteActions = read("app", "quote", "actions.ts");
const quotePage = read("app", "quote", "page.tsx");
const quoteClient = read("app", "quote", "QuoteClient.tsx");
const directActions = read("app", "reservations", "directActions.ts");
const newResPage = read("app", "reservations", "new", "page.tsx");
const newResForm = read("app", "reservations", "new", "NewDirectReservationForm.tsx");
const brandLib = read("lib", "settings", "brand.ts");
const brandActions = read("app", "settings", "brandActions.ts");
const libraryPage = read("app", "library", "page.tsx");
const reportsGrouping = read("lib", "reports", "grouping.ts");
const migration = readMig("0079_partner_catalogue_lockdown.sql");

const ALL_ROLES = ["admin", "master", "supervisor", "regular", "finance"] as const;
const LOCKED_OUT = ["finance", "supervisor", "regular"] as const;

/** Every authored sentence this slice can put in front of an operator. */
const AUTHORED = [
  PARTNER_CATALOGUE_DENIED, PARTNER_CATALOGUE_WRITE_DENIED, PARTNER_LINK_DENIED,
  PARTNER_FREE_TEXT_NOTE, INVOICE_PARTNER_CODE_INVALID, INVOICE_PARTNER_MISSING,
  DIRECT_COMPANY_NAME_REQUIRED,
];

/** Order of appearance in a source file. -1 for "absent" would compare as EARLIEST, which would
 *  make an ordering assertion pass on a file that lost the marker entirely — so absence throws. */
const at = (src: string, needle: string): number => {
  const i = src.indexOf(needle);
  if (i < 0) throw new Error(`marker not found: ${needle}`);
  return i;
};

/* COMMENTS ARE NOT CODE — and a scan that cannot tell them apart is a scan that gets its subject
 * reworded until it means nothing. PKGC-01 learned this the hard way: a purity assertion failed
 * because the module's own docblock QUOTED the call it was forbidding, and the tempting fix was to
 * stop quoting it. This slice hit the same wall three times in one run — the comment explaining
 * that `from("partner")` was REMOVED is itself the string `from("partner")`. So the strippers come
 * first, and every "this file does not call X" assertion runs on stripped source.
 *
 * Both strippers only ever remove text, and a whole-line `//` or `--` can never carry a real call,
 * so neither can hide one. */
const stripTs = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");

const stripSql = (src: string): string =>
  src.replace(/^[ \t]*--.*$/gm, "").replace(/[ \t]--[^\n']*$/gm, "");

/** The migration with its prose removed — what the DATABASE will actually execute. */
const migrationCode = (): string => stripSql(migration);

/* ─────────────────────────────────────────────────────────────────────────────
   1 · WHO MAY OPEN THE CATALOGUE
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-01 §1 — the catalogue role predicate", () => {
  it("admits exactly admin and master", () => {
    expect(canUsePartnerCatalogue("admin")).toBe(true);
    expect(canUsePartnerCatalogue("master")).toBe(true);
  });

  it.each(LOCKED_OUT)("refuses %s", (role) => {
    expect(canUsePartnerCatalogue(role)).toBe(false);
  });

  it("names the two roles and only those two", () => {
    expect([...PARTNER_CATALOGUE_ROLES]).toEqual(["admin", "master"]);
    expect(ALL_ROLES.filter(canUsePartnerCatalogue)).toEqual(["admin", "master"]);
  });

  it("denies by default: unknown, absent, wrong-cased and non-string roles", () => {
    for (const bad of [null, undefined, "", "Admin", "MASTER", " admin", "admin ", "owner", 1, {}, []]) {
      expect(canUsePartnerCatalogue(bad)).toBe(false);
    }
  });

  it("makes linking the SAME question as reading — an id you may not read is one you may not attach", () => {
    for (const r of ALL_ROLES) expect(canLinkPartner(r)).toBe(canUsePartnerCatalogue(r));
    expect(canLinkPartner("finance")).toBe(false);
  });
});

describe("PCL-01 §1b — the navigation filter", () => {
  const nav = [
    { href: "/reservations", label: "Reservations" },
    { href: "/partners", label: "Partners" },
    { href: "/reports", label: "Reports" },
  ];

  it("keeps the Partners tile for admin and master", () => {
    for (const r of ["admin", "master"]) {
      expect(filterPartnerNav(nav, r).map((i) => i.href)).toContain("/partners");
    }
  });

  it.each(LOCKED_OUT)("removes the Partners tile for %s and touches nothing else", (role) => {
    const out = filterPartnerNav(nav, role);
    expect(out.map((i) => i.href)).toEqual(["/reservations", "/reports"]);
  });

  it("never mutates the list it was given", () => {
    const before = nav.map((i) => i.href);
    filterPartnerNav(nav, "finance");
    expect(nav.map((i) => i.href)).toEqual(before);
  });

  it("matches the catalogue route and its children, not a route that merely shares a prefix", () => {
    expect(isPartnerCatalogueHref("/partners")).toBe(true);
    expect(isPartnerCatalogueHref("/partners/abc-123")).toBe(true);
    expect(isPartnerCatalogueHref("/partners?tab=x")).toBe(true);
    expect(isPartnerCatalogueHref("/partnerships")).toBe(false);
    expect(isPartnerCatalogueHref("/reservations")).toBe(false);
    expect(isPartnerCatalogueHref(null)).toBe(false);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · NO RAW DATABASE, DRIVER OR FRAMEWORK TEXT IN ANY REFUSAL
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-01 §2 — refusals are authored, not echoed", () => {
  const BANNED = [
    "row-level security", "row level security", "RLS", "policy", "postgres", "postgrest",
    "supabase", "SQLSTATE", "digest", "constraint", "relation", "column", "42501", "PGRST",
    "23505", "permission denied", "violates",
  ];

  it.each(AUTHORED)("%s carries no database or framework vocabulary", (sentence) => {
    const lower = sentence.toLowerCase();
    for (const banned of BANNED) expect(lower).not.toContain(banned.toLowerCase());
  });

  it.each(AUTHORED)("%s is a finished sentence an operator can act on", (sentence) => {
    expect(sentence.trim()).toBe(sentence);
    expect(sentence.length).toBeGreaterThan(30);
    expect(/[.!]$/.test(sentence)).toBe(true);
  });

  it("the denial panel says who to ask instead of what is forbidden", () => {
    expect(PARTNER_CATALOGUE_DENIED).toContain("Admin");
    expect(PARTNER_CATALOGUE_DENIED).toContain("Master");
    expect(PARTNER_CATALOGUE_DENIED.toLowerCase()).not.toContain("forbidden");
    expect(PARTNER_CATALOGUE_DENIED.toLowerCase()).not.toContain("denied");
    // it must also tell the reader what they DO still have, or the screen is a dead end
    expect(PARTNER_CATALOGUE_DENIED).toMatch(/company name/i);
  });

  it("the link refusal tells the author what to do instead", () => {
    expect(PARTNER_LINK_DENIED).toMatch(/type the company name/i);
  });

  it("the free-text note names the real downstream consequence, with an example number", () => {
    expect(PARTNER_FREE_TEXT_NOTE).toMatch(/invoice/i);
    expect(PARTNER_FREE_TEXT_NOTE).toContain("WGN-2706-03");
    // it must say what actually happens: internal number, and it cannot be sent
    expect(PARTNER_FREE_TEXT_NOTE).toMatch(/internal number/i);
    expect(PARTNER_FREE_TEXT_NOTE).toMatch(/cannot be marked as sent/i);
    // and name something the reader can really do
    expect(PARTNER_FREE_TEXT_NOTE).toMatch(/check with your Admin/i);
  });

  it("NO authored sentence promises that a partner can be linked to an existing booking", () => {
    // REVISOR MINOR-2/MINOR-3. Two sentences used to end "an Admin or Master can link the partner
    // record later" and "which Admin or Master sets up". That action does not exist: an exhaustive
    // search of src/ finds no code path that assigns reservation.partner_id or
    // quotation.partner_id to an ALREADY CREATED row — the only two writes are the inserts in
    // directActions.ts and quote/actions.ts. Copy that describes a remedy KARVEN cannot perform
    // is worse than a bare refusal, because the reader stops looking for a real one.
    //
    // The rule is asserted on the SENTENCES, not on one wording, so a future rephrasing that
    // reintroduces the promise fails here too.
    const PROMISES = [
      /can link the partner/i,
      /will link the partner/i,
      /links? (?:it|the partner|the record) later/i,
      /\blater\b[^.]*\blink/i,
      /\blink[^.]*\blater\b/i,
      /which Admin(?: or Master)? sets up/i,
      /can be linked/i,
      /once (?:an? )?(?:Admin|Master)[^.]*links?/i,
    ];
    for (const sentence of AUTHORED) {
      for (const promise of PROMISES) {
        expect(`${promise} in "${sentence}": ${promise.test(sentence)}`)
          .toBe(`${promise} in "${sentence}": false`);
      }
    }
  });

  it("the linking action really is absent from the codebase — the copy is not being pessimistic", () => {
    // The claim above is only honest while it is TRUE. If someone ships the follow-up slice, this
    // test fails and forces the copy to be revisited rather than left quietly wrong.
    for (const [name, src] of [
      ["reservations/directActions.ts", stripTs(directActions)],
      ["quote/actions.ts", stripTs(quoteActions)],
      ["partners/actions.ts", stripTs(partnerActions)],
      ["settings/brandActions.ts", stripTs(brandActions)],
    ] as const) {
      // an UPDATE that sets partner_id on an existing row is the shape being ruled out
      expect(`${name}: ${/\.update\(\s*\{[^}]*partner_id/s.test(src)}`).toBe(`${name}: false`);
    }
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE TWO ROUTES REFUSE BEFORE THEY READ
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-01 §3 — /partners and /partners/[id] leak no rows before denial", () => {
  it("the LIST page resolves the role, refuses, and only then queries the catalogue", () => {
    const profile = at(listPage, 'from("profile")');
    const guard = at(listPage, "if (!canUsePartnerCatalogue(role)) return <CatalogueDenied />");
    const catalogue = at(listPage, 'from("partner")');
    expect(profile).toBeLessThan(guard);
    expect(guard).toBeLessThan(catalogue);
  });

  it("the DETAIL page does the same, ahead of its select(*)", () => {
    const profile = at(detailPage, 'from("profile")');
    const guard = at(detailPage, "if (!canUsePartnerCatalogue(role)) return <CatalogueDenied />");
    const catalogue = at(detailPage, 'from("partner").select("*")');
    expect(profile).toBeLessThan(guard);
    expect(guard).toBeLessThan(catalogue);
  });

  it("neither page fetches the catalogue in the same Promise.all as the ROLE any more", () => {
    // The defect this replaces: the role read and the partner read raced in one Promise.all, so
    // the rows arrived whatever the role turned out to be. The role read must now COMPLETE first,
    // which is exactly "its await ends before the batch begins".
    //
    // The assertion names the ROLE read specifically. Both pages still read `profile` a second
    // time for unrelated reasons — the list page resolves requester names for the city-request
    // panel — and a blanket "no profile read in the batch" would fail on that without describing
    // anything true about the guard.
    expect(at(listPage, 'from("profile").select("role")')).toBeLessThan(at(listPage, "await Promise.all(["));
    expect(at(detailPage, 'from("profile").select("role, office_id, tenant_id")'))
      .toBeLessThan(at(detailPage, "await Promise.all(["));
    // and the batch itself no longer carries a role read at all
    expect(listPage.slice(at(listPage, "await Promise.all(["))).not.toContain('select("role")');
    expect(detailPage.slice(at(detailPage, "await Promise.all(["))).not.toContain('select("role');
  });

  it("the refusal renders the authored panel and no partner data", () => {
    const denied = read("app", "partners", "CatalogueDenied.tsx");
    expect(denied).toContain("PARTNER_CATALOGUE_DENIED");
    expect(denied).toContain("PARTNER_CATALOGUE_DENIED_TITLE");
    expect(denied).not.toContain('from("partner")');
    expect(denied).not.toContain("commission");
    expect(PARTNER_CATALOGUE_DENIED_TITLE).toBe("Partners");
  });

  it("the Commission % column is only ever rendered from the list page's own rows", () => {
    // Finance never reaches PartnersClient at all now — but the column must not have moved
    // somewhere a locked-out role DOES render.
    const client = read("app", "partners", "PartnersClient.tsx");
    expect(client).toContain("default_commission_pct");
    for (const src of [invoiceActions, libraryPage, reportsGrouping]) {
      expect(src).not.toContain("default_commission_pct");
    }
  });

  it("the dashboard filters the tile through the shared predicate, not a hand-written role test", () => {
    expect(dashboard).toContain("filterPartnerNav(navCards,");
    expect(dashboard).toContain("{modules.map((c) => (");
    expect(dashboard).not.toContain("{navCards.map((c) => (");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · EVERY PARTNER WRITE IS GATED
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-01 §4 — the write actions", () => {
  const WRITE_ACTIONS = [
    "createPartner", "updatePartner", "savePartnerGeography", "requestCity",
    "approveCityRequest", "rejectCityRequest", "savePartnerPaxTiers", "addContact",
    "setContactActive",
  ];

  /** The body of one exported action: from its own signature to the next export. */
  const bodyOf = (name: string): string => {
    const start = at(partnerActions, `export async function ${name}(`);
    const rest = partnerActions.slice(start + 1);
    const next = rest.indexOf("\nexport ");
    return next < 0 ? partnerActions.slice(start) : partnerActions.slice(start, start + 1 + next);
  };

  it("the file still exports exactly the nine write actions this slice knows about", () => {
    const exported = [...partnerActions.matchAll(/export async function (\w+)\(/g)].map((m) => m[1]);
    expect(exported.sort()).toEqual([...WRITE_ACTIONS].sort());
  });

  it.each(WRITE_ACTIONS)("%s asks canUsePartnerCatalogue before it writes", (name) => {
    expect(bodyOf(name)).toContain("canUsePartnerCatalogue(role)");
  });

  it("createPartner refuses BEFORE its first database call", () => {
    const body = bodyOf("createPartner");
    const guard = at(body, "if (!canUsePartnerCatalogue(role)) return refused(");
    const firstRead = at(body, 'supabase.from("partner").select("code")');
    const insert = at(body, 'supabase.from("partner").insert(');
    expect(guard).toBeLessThan(firstRead);
    expect(guard).toBeLessThan(insert);
  });

  it("createPartner RETURNS its refusal as data rather than throwing it", () => {
    // A thrown server-action error is replaced in production by a generic sentence plus a digest.
    // Returned, the authored words survive — the doctrine saveResult.ts exists for.
    expect(bodyOf("createPartner")).toContain('return refused("NOT_PERMITTED", PARTNER_CATALOGUE_WRITE_DENIED)');
  });

  it("savePartnerGeography guards itself instead of relying on updatePartner", () => {
    // It also calls the set_partner_languages RPC, which updatePartner never reaches.
    const body = bodyOf("savePartnerGeography");
    expect(at(body, "canUsePartnerCatalogue(role)")).toBeLessThan(at(body, 'rpc("set_partner_languages"'));
  });

  it("the pax-tier gate now asks the shared predicate, so the role set cannot drift", () => {
    expect(bodyOf("savePartnerPaxTiers")).not.toContain('role !== "admin"');
    expect(bodyOf("savePartnerPaxTiers")).toContain("canUsePartnerCatalogue(role)");
  });

  it("the partner default-brand write is gated too", () => {
    const body = brandActions.slice(at(brandActions, "export async function setPartnerDefaultBrand"));
    expect(at(body, "canUsePartnerCatalogue(role)")).toBeLessThan(at(body, 'from("partner").update('));
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · PR #127 IS NOT REGRESSED
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-01 §5 — the tenant-wide code retry still works for Admin/Master", () => {
  const conflict = () => ({
    code: UNIQUE_VIOLATION,
    message: `duplicate key value violates unique constraint "${PARTNER_CODE_UNIQUE_CONSTRAINT}"`,
  });

  it("still walks past a code that is invisible to the caller but taken in the tenant", async () => {
    const taken = new Set(["WGN", "WGN2"]);
    const tried: string[] = [];
    const out = await insertWithFreeCode<string>({
      firstCode: "WGN", codeWasTyped: false, seen: [],
      nextCode: (t) => `WGN${t.length + 1}`,
      insert: async (code) => {
        tried.push(code);
        return taken.has(code) ? { error: conflict() } : { data: "new-id" };
      },
    });
    expect(out.kind).toBe("created");
    expect(tried).toEqual(["WGN", "WGN2", "WGN3"]);
  });

  it("still refuses a TYPED code out loud instead of quietly saving a different one", async () => {
    // The mutation harness caught this hole: §5 only played the auto-suggested path, so deleting
    // the typed-code branch left the suite green while the invoice prefix silently changed under
    // the operator. (PR #127's own suite does cover it — but a mutant that survives THIS file is
    // a mutant this file's claim of "PR #127 is not regressed" cannot actually make.)
    const tried: string[] = [];
    const out = await insertWithFreeCode<string>({
      firstCode: "WGN", codeWasTyped: true, seen: [],
      nextCode: () => "OTHER",
      insert: async (code) => { tried.push(code); return { error: conflict() }; },
    });
    expect(out).toEqual({ kind: "typed_code_taken", code: "WGN", attempts: 1 });
    expect(tried, "a typed code is never re-proposed as something else").toEqual(["WGN"]);
  });

  it("the action still delegates to the shipped loop rather than re-implementing it", () => {
    expect(partnerActions).toContain("insertWithFreeCode<string>({");
    expect(partnerActions).toContain("nextCode: (taken) => suggestPartnerCode(input.name, taken)");
  });

  it("the four outcome branches are all still reported", () => {
    for (const marker of [
      'if (outcome.kind === "created")',
      'if (outcome.kind === "typed_code_taken") return refused("INVALID_INPUT", PARTNER_CODE_TAKEN)',
      'if (outcome.kind === "exhausted") return refused("WRITE_REFUSED", PARTNER_CODE_EXHAUSTED)',
      'if (outcome.kind === "write_refused") return refused("WRITE_REFUSED", PARTNER_CREATE_REFUSED)',
      "throw new Error(PARTNER_CREATE_UNCONFIRMED)",
    ]) expect(partnerActions).toContain(marker);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   6 · FINANCE KEEPS ISSUING INVOICES
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-01 §6 — invoice issuing survives the lockdown", () => {
  it("the app-side partner pre-check is GONE from the issue path", () => {
    const code = stripTs(invoiceActions);
    const issue = code.slice(
      at(code, "export async function createInvoiceForReservation"),
      at(code, "export async function cancelInvoice"),
    );
    expect(issue).not.toContain('from("partner")');
    expect(issue).not.toContain("isValidPartnerCode");
  });

  it("the whole module no longer reads the partner table anywhere", () => {
    // stripped, because the comment that RECORDS the removal necessarily contains the call it
    // describes — see the stripper's own note above.
    expect(stripTs(invoiceActions)).not.toContain('from("partner")');
    expect(invoiceActions).not.toContain('import { isValidPartnerCode');
  });

  it("the 0060 DEFINER trigger's two tags become authored sentences", () => {
    expect(invoicePartnerCodeRefusal({ code: "P0001", message: `${PARTNER_CODE_INVALID_TAG}: partner code must be 2-5 characters A-Z/0-9` }))
      .toBe(INVOICE_PARTNER_CODE_INVALID);
    expect(invoicePartnerCodeRefusal({ code: "P0001", message: `${PARTNER_MISSING_TAG}: partner does not exist in this tenant` }))
      .toBe(INVOICE_PARTNER_MISSING);
  });

  it("says nothing about any other failure, so nothing is swallowed", () => {
    for (const other of [
      null, undefined, "boom", 42,
      { code: "23505", message: 'duplicate key value violates unique constraint "x"' },
      { code: "42501", message: "new row violates row-level security policy" },
      { message: "" },
      {},
    ]) expect(invoicePartnerCodeRefusal(other)).toBeNull();
  });

  it("the authored sentence keeps the original wording an operator could act on", () => {
    expect(INVOICE_PARTNER_CODE_INVALID).toContain("2-5 character code");
    expect(INVOICE_PARTNER_CODE_INVALID).toContain("partner card");
    expect(INVOICE_PARTNER_CODE_INVALID).not.toContain(PARTNER_CODE_INVALID_TAG);
    expect(INVOICE_PARTNER_MISSING).not.toContain(PARTNER_MISSING_TAG);
  });

  it("the translation runs BEFORE the generic sanitiser at the insert", () => {
    const i = at(invoiceActions, "const authored = invoicePartnerCodeRefusal(error);");
    const j = at(invoiceActions, "throw writeFailure(error, LOST_ISSUE_INVOICE);");
    expect(i).toBeLessThan(j);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   7 · CONTEXTUAL COMPANY NAME SURVIVES
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-01 §7 — the name stays where it was promised", () => {
  it("the invoice still carries the reservation's snapshot name onto the row it writes", () => {
    expect(invoiceActions).toContain("partner_name: r.partner_name");
  });

  it("the reservations list still selects the denormalised name", () => {
    expect(read("app", "reservations", "page.tsx")).toContain("partner_name");
  });

  it("report grouping touches no database at all, so no policy can reach it", () => {
    expect(reportsGrouping).not.toContain("supabase");
    expect(reportsGrouping).not.toContain('from("partner")');
  });

  it("the Library falls back to the quotation's own snapshot name", () => {
    expect(libraryPage).toContain("(q.partner_name as string | null) ?? null");
    // and does not fetch the catalogue for a role that may not browse it
    const call = at(libraryPage, "canUsePartnerCatalogue((prof?.role as string)");
    expect(call).toBeLessThan(at(libraryPage, 'from("partner").select("id, name")'));
  });

  it("document brand resolution no longer reads the partner table from the app", () => {
    expect(stripTs(brandLib)).not.toContain('from("partner")');
    expect(brandLib).toContain('rpc("document_brand_id", { p_reservation: reservationId, p_quotation: null })');
    expect(brandLib).toContain('rpc("document_brand_id", { p_reservation: null, p_quotation: quotationId })');
  });

  it("a brand that cannot be resolved still renders a document, never an error", () => {
    // both resolvers end in the tenant default; neither throws on a null RPC answer
    const forRes = brandLib.slice(at(brandLib, "export async function loadBrandForReservation"));
    expect(forRes).toContain("return loadBrand(supabase);");
    expect(forRes).not.toContain("throw");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   8 · SUPERVISOR / REGULAR AUTHOR AGAINST FREE TEXT
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-01 §8 — free-text company authoring", () => {
  const draft = (over: Partial<DirectCreateDraft> = {}): DirectCreateDraft => ({
    ...emptyDirectCreateDraft(),
    startDate: "2026-09-01", endDate: "2026-09-05", pax: 4, saleCurrency: "USD",
    ...over,
  });

  it("without catalogue access a typed company is enough, and required", () => {
    expect(validateDirectCreate(draft({ partnerName: "Wagon Travel Ltd" }), false)).toBeNull();
    expect(validateDirectCreate(draft({ partnerName: "" }), false)).toBe(DIRECT_COMPANY_NAME_REQUIRED);
    expect(validateDirectCreate(draft({ partnerName: "   " }), false)).toBe(DIRECT_COMPANY_NAME_REQUIRED);
  });

  it("WITH catalogue access the partner is still required — unchanged behaviour", () => {
    expect(validateDirectCreate(draft({ partnerId: "p1" }), true)).toBeNull();
    expect(validateDirectCreate(draft({ partnerName: "Typed instead" }), true))
      .toBe("Partner is required for a direct reservation.");
  });

  it("defaults to the pre-PCL-01 meaning when the flag is not passed", () => {
    expect(validateDirectCreate(draft({ partnerName: "Typed" }))).toBe("Partner is required for a direct reservation.");
    expect(validateDirectCreate(draft({ partnerId: "p1" }))).toBeNull();
  });

  it("every other rule is untouched in both modes", () => {
    for (const canPick of [true, false]) {
      const base = canPick ? { partnerId: "p1" } : { partnerName: "Acme" };
      expect(validateDirectCreate(draft({ ...base, endDate: "2026-08-30" }), canPick))
        .toBe("End date must not be before the start date.");
      expect(validateDirectCreate(draft({ ...base, pax: 0 }), canPick)).toBe("Pax must be at least 1.");
      expect(validateDirectCreate(draft({ ...base, startDate: "" }), canPick)).toBe("Start and end dates are required.");
    }
  });

  it("the direct action refuses a partnerId from a role that may not link", () => {
    const create = directActions.slice(
      at(directActions, "export async function createDirectReservation"),
      at(directActions, "export async function finalizeDirectReservation"),
    );
    // RESTATED BY PFR-CD1. This pin quoted the two `throw new Error(...)` lines that carried
    // PCL-01's refusals. The rules and their ORDER are untouched — the guard still runs before the
    // catalogue is ever read, which is the whole point of this test — but the action ANSWERS now
    // instead of throwing: a sentence thrown from a server action is replaced in production by
    // Next's page text plus a `digest`, so PCL-01's carefully-worded refusals were being destroyed
    // on the way out. They are re-homed in lib/reservation/createDirectOutcome, which BUILDS them
    // from PARTNER_LINK_DENIED and DIRECT_COMPANY_NAME_REQUIRED rather than restating them.
    expect(at(create, "if (input.partnerId && !mayLink) return createDirectRefused(CREATE_PARTNER_LINK_DENIED);"))
      .toBeLessThan(at(create, 'from("partner")'));
    expect(create).toContain("const mayLink = canLinkPartner(role);");
    expect(create).toContain("if (!typed) return createDirectRefused(CREATE_COMPANY_REQUIRED);");
    expect(create).toContain("partner_id: partnerId, partner_name: partnerName,");
    // …and the sentences still QUOTE this slice's own constants, so the lockdown wording survives.
    const outcomeMod = read("lib", "reservation", "createDirectOutcome.ts");
    expect(outcomeMod).toContain("PARTNER_LINK_DENIED + NOTHING_CREATED");
    expect(outcomeMod).toContain("DIRECT_COMPANY_NAME_REQUIRED + NOTHING_CREATED");
  });

  it("the direct action never reads the catalogue on the free-text branch", () => {
    const create = directActions.slice(
      at(directActions, "export async function createDirectReservation"),
      at(directActions, "export async function finalizeDirectReservation"),
    );
    const elseBranch = create.slice(at(create, "  } else {"));
    expect(elseBranch).not.toContain('from("partner")');
  });

  it("finalize accepts a typed company and stops re-reading the catalogue for locked-out roles", () => {
    const fin = directActions.slice(at(directActions, "export async function finalizeDirectReservation"));
    expect(fin).toContain('if (!r.partner_id && !String(r.partner_name ?? "").trim())');
    expect(fin).toContain("if (r.partner_id && canLinkPartner(role)) {");
    // a Supervisor finalizing an Admin's partner-linked draft must not be refused
    expect(fin).not.toContain('if (!r.partner_id) throw new Error("Partner is required');
  });

  it("both quotation save paths refuse a partner link from a locked-out role, before any write", () => {
    // A-008 QUOTE-01 RESTATED — the guard is unchanged: same predicate, same sentence, same
    // position before any insert. What changed is the transport, because a THROWN refusal is
    // replaced by Next in a production build with generic text plus a digest, so PCL-01's authored
    // sentence never actually reached the operator it was written for. It is RETURNED now.
    for (const fn of ["saveQuotation", "saveQuotationVersion"]) {
      const body = quoteActions.slice(at(quoteActions, `export async function ${fn}(`));
      const guard = at(body, 'if (input.partnerId && !canLinkPartner(role)) return deny("NOT_PERMITTED", PARTNER_LINK_DENIED);');
      expect(guard).toBeLessThan(at(body, ".insert({"));
      // and the refusal really is the PCL-01 sentence, not a neutral stand-in
      expect(quoteActions, "PCL-01's own sentence still travels").toContain("PARTNER_LINK_DENIED");
    }
  });

  it("the quote page does not fetch the directory for a locked-out role", () => {
    const decide = at(quotePage, "const catalogue = canUsePartnerCatalogue(role);");
    const query = at(quotePage, 'from("partner").select("id,name,default_commission_pct,default_pax_tiers")');
    expect(decide).toBeLessThan(query);
    // the query is GUARDED, not merely preceded. Asserted as a shape rather than a whole line:
    // an exact-line pin here would break on nothing more meaningful than a line ending, and this
    // file is CRLF in the working copy.
    const guarded = quotePage.slice(decide, query);
    expect(guarded.trimEnd().endsWith("catalogue\r\n      ? supabase.") || guarded.trimEnd().endsWith("catalogue\n      ? supabase.")).toBe(true);
    expect(quotePage.slice(query)).toContain(': Promise.resolve({ data: [] as { id: string; name: string; default_commission_pct: number | null; default_pax_tiers: unknown }[] })');
    expect(quotePage).toContain("canPickPartner={catalogue}");
  });

  it("the quote screen hides the picker and shows the free-text field with its note", () => {
    expect(quoteClient).toContain("const canPickPartner = props.canPickPartner !== false;");
    expect(quoteClient).toContain("{canPickPartner && <label");
    expect(quoteClient).toContain("{(!canPickPartner || !partnerId) && <label");
    expect(quoteClient).toContain("{!canPickPartner && <span");
    expect(quoteClient).toContain("PARTNER_FREE_TEXT_NOTE");
  });

  it("the direct-reservation form is wired to the server's decision", () => {
    expect(newResPage).toContain("canPickPartner={canPick}");
    expect(newResForm).toContain("const canPickPartner = props.canPickPartner !== false;");
    // PFR-CD3 RESTATED — the claim is that the form asks the shared mirror WITH the server's flag,
    // so the required identity field is decided in one place for both roles. It still does; the
    // mirror it asks now answers with the offending control as well as the sentence, so the screen
    // can focus the box. `validateDirectCreate` still exists and still returns exactly the same
    // sentences — it is derived from this same call — and the server mirror keeps using it.
    expect(newResForm).toContain("directCreateProblem(d, canPickPartner)");
    expect(newResForm, "and both roles' boxes answer to the same field name, because only one is rendered")
      .toMatch(/box\.current\.partner = el;[\s\S]*box\.current\.partner = el;/);
    expect(newResForm).toContain("...(canPickPartner ? { partnerId: d.partnerId } : { partnerName: d.partnerName }),");
    expect(newResForm).toContain("PARTNER_FREE_TEXT_LABEL");
    expect(newResForm).toContain("PARTNER_FREE_TEXT_NOTE");
    expect(PARTNER_FREE_TEXT_LABEL).toBe("Company / partner name");
  });

  /* REVISOR: /reservations/new had only an ORDERING pin — "the decision happens before the
   * query" — which a mutant that deletes the ternary and leaves the query unconditional would
   * survive, because the decision would still be computed first and simply ignored. The quote
   * page had the guarded-query assertion; this route did not. These four close that gap. */

  it("/reservations/new — the catalogue query is GUARDED, not merely preceded", () => {
    const page = stripTs(newResPage);
    const decide = at(page, "const canPick = canUsePartnerCatalogue(role);");
    const query = at(page, 'from("partner").select("id, name, office_id")');
    expect(decide).toBeLessThan(query);
    // between the decision and the query there must be a conditional that consumes it
    const between = page.slice(decide, query);
    expect(between, "the query must sit on the true branch of canPick").toMatch(/canPick\s*\r?\n?\s*\?\s*supabase\.$/);
    // and the false branch must resolve to an empty list rather than issuing any query.
    // Scoped to the else branch ITSELF — the same Promise.all legitimately goes on to read
    // `office`, so a blanket "no supabase below this point" would fail on unrelated code and
    // would be asserting the wrong thing.
    const after = page.slice(query);
    const elseAt = after.indexOf(": Promise.resolve({ data: [] as");
    expect(elseAt, "the guarded query has no empty-list else branch").toBeGreaterThan(-1);
    const elseBranch = after.slice(elseAt, after.indexOf("\n", elseAt));
    expect(elseBranch, "the else branch must not touch the database").not.toContain("supabase");
  });

  it("/reservations/new — the module issues exactly ONE partner query, the guarded one", () => {
    // An unconditional second read anywhere on this route would defeat the guard entirely.
    const page = stripTs(newResPage);
    expect((page.match(/from\("partner"\)/g) ?? []).length).toBe(1);
    expect((page.match(/from\("partner_contact"\)/g) ?? []).length).toBe(0);
  });

  it("/reservations/new — finance is refused before the catalogue is reachable at all", () => {
    const page = stripTs(newResPage);
    expect(at(page, 'from("profile").select("role, office_id")')).toBeLessThan(at(page, 'if (role === "finance")'));
    expect(at(page, 'if (role === "finance")')).toBeLessThan(at(page, "const canPick = canUsePartnerCatalogue(role);"));
    expect(at(page, 'if (role === "finance")')).toBeLessThan(at(page, 'from("partner")'));
  });

  it("/reservations/new — the free-text branch never renders a partner name from the catalogue", () => {
    // props.partners is [] for these roles, but the branch must not read it either: a stale
    // `props.partners.find(...)` would render nothing today and everything the day the query
    // came back.
    const free = newResForm.slice(at(newResForm, "PCL-01 — no picker"), at(newResForm, "Internal note"));
    expect(free).not.toContain("props.partners");
    expect(free).not.toContain('href="/partners"');
  });

  it("the free-text branch offers no link into a route that would refuse the reader", () => {
    const free = newResForm.slice(at(newResForm, "PCL-01 — no picker"), at(newResForm, "Internal note"));
    expect(free).not.toContain('href="/partners"');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   9 · THE MIGRATION
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-01 §9 — 0079", () => {
  it("adds the role term to partner and partner_contact, for SELECT and for WRITE", () => {
    expect(migration).toContain("('partner','partner_select','partner_write')");
    expect(migration).toContain("('partner_contact','partner_contact_select','partner_contact_write')");
    const roleTerm = migration.match(/private\.auth_role\(\) in \(''admin'',''master''\)/g) ?? [];
    // once in SELECT, twice in WRITE (using + with check)
    expect(roleTerm.length).toBe(3);
  });

  it("keeps the SAME office helpers, so no office scope is widened", () => {
    // STRIPPED. The header comment quotes the old predicate verbatim — it is the whole
    // explanation of what this migration replaces — so an unstripped scan here was satisfied by
    // the prose and let a mutant that swapped the real helper for `true` survive.
    const code = migrationCode();
    expect(code).toContain("private.auth_can_see_office(office_id)");
    expect(code).toContain("private.auth_can_manage_office(office_id)");
    // and never reaches for a broader one
    expect(code).not.toContain("auth_accessible_office_ids");
    expect(code).not.toMatch(/create policy[^;]*using \(true\)/);
  });

  it("anchors EVERY policy it creates to the tenant, the two roles AND an office helper", () => {
    const code = migrationCode();
    // four constructions: two written literally, two built by the do-block's format()
    const chunks = code.split(/create policy/).slice(1);
    expect(chunks.length).toBe(4);
    for (const chunk of chunks) {
      const head = chunk.slice(0, 500);
      expect(head).toContain("private.auth_tenant_id()");
      expect(head).toMatch(/auth_role\(\) in \(''?admin''?,''?master''?\)/);
      // the office term is the half a role check cannot replace: without it a Master would read
      // the whole tenant's directory, which is a WIDENING dressed up as a lockdown.
      expect(head).toMatch(/private\.auth_can_(see|manage)_office\(p?\.?office_id\)/);
      expect(head, "no policy may fall back to an unconditional predicate").not.toMatch(/and true\)/);
    }
  });

  it("removes the 0069 hand-copied 'finance' from the two junction policies", () => {
    const code = migrationCode();
    const section = code.slice(at(code, "drop policy if exists partner_language_select"));
    expect(section).not.toContain("'finance'");
    expect(code).toContain("drop policy if exists partner_language_select on public.partner_language;");
    expect(code).toContain("drop policy if exists partner_migration_review_select on public.partner_migration_review;");
  });

  it("mentions no role other than admin and master in anything it EXECUTES", () => {
    // the prose above the code says 'finance' repeatedly — that is the whole point of the prose.
    const code = migrationCode();
    for (const role of ["'finance'", "'supervisor'", "'regular'"]) {
      expect(`${role}: ${code.includes(role)}`).toBe(`${role}: false`);
    }
  });

  it("fills the payment snapshot in the database, by the 0070 canonical rule", () => {
    expect(migration).toContain("create trigger reservation_partner_payment_snapshot");
    expect(migration).toContain("before insert on public.reservation");
    expect(migration).toContain("security definer set search_path to 'public'");
    expect(migration).toContain("not in ('full_prepayment','upon_arrival','split_50_50','credit')");
    // never overwrites a decision the caller already made
    expect(migration).toContain("if new.payment_term_code is not null");
  });

  it("the snapshot trigger is PROVENANCE-BOUND — it cannot be used to read payment terms", () => {
    // REVISOR MINOR-1. reservation_write (0033) resolves to auth_can_manage_office, whose 0066
    // body grants EVERY role its own office, and an FK check bypasses RLS. Without a provenance
    // clause a Supervisor could harvest a partner_id off a reservation they can already read,
    // insert a throwaway reservation carrying it, and read the four payment columns back off
    // their own row — the catalogue lockdown intact, the terms leaked anyway.
    const body = migrationCode().slice(
      at(migrationCode(), "create or replace function private.reservation_fill_partner_payment_snapshot"),
      at(migrationCode(), "revoke all on function private.reservation_fill_partner_payment_snapshot"),
    );

    // 1. a reservation that is not a conversion is refused outright
    expect(body).toContain("if new.quotation_id is null then");

    // 2. and the source quotation must already carry THIS partner, in THIS tenant
    expect(body).toContain("select 1 from public.quotation q");
    expect(body).toMatch(/where q\.id = new\.quotation_id/);
    expect(body).toMatch(/and q\.tenant_id = new\.tenant_id/);
    expect(body).toMatch(/and q\.partner_id = new\.partner_id/);
    expect(body).toContain("if not exists (");

    // 3. the gate runs BEFORE the partner is read — a check after the read would still have
    //    pulled the terms into the transaction
    const gate = at(body, "if new.quotation_id is null then");
    const read = at(body, "from public.partner");
    expect(gate).toBeLessThan(read);

    // 4. the caller's ROLE is deliberately not the gate: binding to it would have reinstated the
    //    silent four-NULL snapshot for the Supervisor conversion this trigger exists to fix
    expect(body).not.toContain("auth_role()");
  });

  it("the provenance gate does not disturb any legitimate insert path", () => {
    // Every shipped caller, checked against the gate's three exits:
    //   · Admin/Master conversion — app supplies the four values, so the DECISION guard returns
    //     first and the gate is never reached (byte-identical to pre-PCL-01);
    //   · Admin/Master direct create — quotation_id is null AND the app supplies the values;
    //   · Supervisor/Regular direct create — partner_id is null, refused at the first guard;
    //   · Supervisor conversion of an Admin's partner-linked quote — quotation_id set and the
    //     partner matches, so it fills. This is the one case the trigger exists for.
    expect(quoteActions).toContain("quotation_id: q.id, partner_id: q.partner_id");
    expect(directActions).toContain("quotation_id: null,");
    // the direct path never sends a quotation_id, so it can never satisfy the provenance gate
    const create = directActions.slice(
      at(directActions, "export async function createDirectReservation"),
      at(directActions, "export async function finalizeDirectReservation"),
    );
    // lookahead placed immediately after the colon: with `\s*` OUTSIDE it, the engine backtracks
    // the whitespace to zero width and the lookahead then compares against " nul", which passes
    // on the very text it was meant to reject.
    expect(create).not.toMatch(/quotation_id:(?!\s*null\b)/);
  });

  it("the snapshot helper is trigger-only — no client may execute it", () => {
    expect(migration).toContain("revoke all on function private.reservation_fill_partner_payment_snapshot() from public, anon, authenticated;");
  });

  it("the brand function is keyed by record, never by partner, and re-checks the caller's scope", () => {
    const fn = migration.slice(at(migration, "create or replace function public.document_brand_id"));
    expect(fn).toContain("p_reservation uuid default null");
    expect(fn).toContain("p_quotation   uuid default null");
    expect(fn).toContain("returns uuid");
    expect(fn).toContain("if v_tenant is distinct from private.auth_tenant_id()");
    expect(fn).toContain("or not private.auth_can_see_office(v_office) then");
    // it must never take a partner id directly, which would allow enumeration
    expect(fn).not.toContain("p_partner uuid");
  });

  it("the brand function returns a brand id and nothing else about the partner", () => {
    const fn = migration.slice(
      at(migration, "create or replace function public.document_brand_id"),
      at(migration, "revoke all on function public.document_brand_id"),
    );
    for (const leaked of ["name", "code", "credit", "commission", "payment_term", "notes", "tier"]) {
      expect(fn.toLowerCase()).not.toContain(leaked);
    }
    expect(fn).toContain("select pt.default_brand_id into v_brand");
  });

  it("grants execute narrowly", () => {
    expect(migration).toContain("revoke all on function public.document_brand_id(uuid, uuid) from public, anon;");
    expect(migration).toContain("grant execute on function public.document_brand_id(uuid, uuid) to authenticated;");
  });

  it("writes no data and drops no table", () => {
    for (const forbidden of ["insert into public.", "update public.", "delete from public.", "drop table", "truncate"]) {
      expect(migration.toLowerCase()).not.toContain(forbidden);
    }
  });

  it("carries a rollback block naming every object it creates", () => {
    const rollback = migration.slice(at(migration, "ROLLBACK BLOCK"), at(migration, "begin;"));
    expect(rollback).toContain("0053_g1_subtree_visibility.sql");
    expect(rollback).toContain("0069_partner_geography_reference.sql");
    expect(rollback).toContain("reservation_partner_payment_snapshot");
    expect(rollback).toContain("document_brand_id");
  });

  it("is one transaction", () => {
    expect(migration.trimStart().startsWith("--")).toBe(true);
    expect((migration.match(/^begin;$/gm) ?? []).length).toBe(1);
    expect((migration.match(/^commit;$/gm) ?? []).length).toBe(1);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   10 · NOTHING INVISIBLE, NOTHING SMUGGLED
   ────────────────────────────────────────────────────────────────────────── */
describe("PCL-01 §10 — hygiene", () => {
  const NEW_FILES: [string, string][] = [
    ["catalogueAccess.ts", read("lib", "partner", "catalogueAccess.ts")],
    ["CatalogueDenied.tsx", read("app", "partners", "CatalogueDenied.tsx")],
    ["0079", migration],
    ["this test", readFileSync(join(process.cwd(), "src", "app", "partners", "partnerCatalogueLockdownPcl01.test.ts"), "utf8")],
  ];

  it.each(NEW_FILES)("%s contains no invisible or control characters", (_name, src) => {
    // Classified by Unicode CATEGORY, not by an allowlist of code points: the DR-B lesson was
    // that a list of "the ones I thought of" is exactly how a zero-width space survives review.
    // Tab, newline and carriage return are the only legitimate ones (the working copy is CRLF).
    const offenders = [...src].filter((ch) =>
      /[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(ch) && ch !== "\n" && ch !== "\r" && ch !== "\t");
    expect(offenders.map((c) => c.codePointAt(0)?.toString(16))).toEqual([]);
  });

  it("the pure module stays pure — no React, no DOM, no client, no server runtime", () => {
    const src = read("lib", "partner", "catalogueAccess.ts");
    // comments stripped first: a purity rule that cannot tell prose from code gets reworded
    // until it means nothing (the PKGC-01 lesson).
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    for (const banned of ["import ", "require(", "react", "window", "document.", "supabase", "process."]) {
      expect(code.toLowerCase()).not.toContain(banned.toLowerCase());
    }
  });

  it("the catalogue rule is written in exactly one place in the application", () => {
    // Any file that decides catalogue access must ask the predicate, never re-test the literals.
    const consumers: [string, string][] = [
      ["partners/page.tsx", listPage],
      ["partners/[id]/page.tsx", detailPage],
      ["quote/page.tsx", quotePage],
      ["reservations/new/page.tsx", newResPage],
      ["library/page.tsx", libraryPage],
      ["partners/actions.ts", partnerActions],
      ["quote/actions.ts", quoteActions],
      ["reservations/directActions.ts", directActions],
      ["settings/brandActions.ts", brandActions],
    ];
    for (const [name, src] of consumers) {
      expect(`${name}: ${src.includes("catalogueAccess")}`).toBe(`${name}: true`);
      expect(`${name}: ${/role\s*===\s*"admin"\s*\|\|\s*role\s*===\s*"master"/.test(src)}`)
        .toBe(`${name}: ${name === "partners/page.tsx"}`); // the city-review flag keeps its own name
    }
  });
});
