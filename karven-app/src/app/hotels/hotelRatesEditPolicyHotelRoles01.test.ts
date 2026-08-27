// HOTEL-ROLES-01 — WHO MAY EDIT THE HOTEL CATALOGUE. The owner's decision, made checkable.
//
// THE DECISION. /hotels stays READABLE for every authenticated role — a Finance user still needs to
// see what a room costs, and a Regular user still needs to see whether a rate has expired. Only the
// WRITE narrows: hotel profile, rates, stop-sales and contacts are now Admin, Master and Supervisor
// only. That is the line every neighbouring catalogue already drew; /hotels was the odd one out,
// because its `canEdit` listed all five roles and therefore decided nothing.
//
// TWO LAYERS, AND ONLY ONE OF THEM IS A DOOR. The page hides the controls, which is a courtesy: it
// stops a Finance user from being offered a button that would fail. The ten server actions REFUSE,
// which is the door: it stops anyone who reaches the action another way. A slice that keeps only
// the first has not restricted anything, so §3 checks the guards and §4 checks their POSITION —
// first statement after the context, before any query is issued.
//
// THE REFUSAL IS RETURNED, NEVER THROWN. A-008: a thrown server-action message is replaced in a
// production build by a generic sentence plus a digest, so a thrown refusal would reach the
// operator as "we do not know" over a write that certainly never happened. §5 pins the returned
// shape and §6 proves the CLIENT actually reads it — a returned refusal that nothing checks is
// worse than a throw, because the screen would carry on as though the write had landed.
//
// EVIDENCE CLASS. Claims about the pure predicate and the result contract are EXECUTED against the
// shipped modules. Claims about pages, actions and screens are SOURCE-DERIVED, read
// COMMENT-STRIPPED, and marked `[source]` — a rule quoted in a comment is documentation, not code.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  HOTEL_CATALOGUE_EDIT_ROLES, canEditHotelCatalogue,
  HOTEL_CATALOGUE_WRITE_DENIED, HOTEL_CATALOGUE_READ_ONLY_NOTE,
} from "../../lib/hotel/editAccess";
import { deny, isSaveResult, saved } from "../../lib/ui/saveResult";
import { ALL_ROLES } from "../../lib/auth/capabilities";
import { filterPartnerNav } from "../../lib/partner/catalogueAccess";
import { filterUsersNav } from "../../lib/users/manageAccess";
import { filterOfficesNav } from "../../lib/office/manageAccess";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));
const code = (...p: string[]): string => strip(readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n"));
const count = (hay: string, needle: string): number => hay.split(needle).length - 1;
/** Every line of `hay` that mentions `needle`. Used to ask "and what guards THAT line?". */
const linesWith = (hay: string, needle: string): string[] =>
  hay.split("\n").filter((l) => l.includes(needle));

const PAGE = code("app", "hotels", "page.tsx");
const ACTIONS = code("app", "hotels", "hotelActions.ts");
const MANAGER = code("app", "hotels", "HotelsManager.tsx");
const ACCESS = code("lib", "hotel", "editAccess.ts");
const DASH = code("app", "dashboard", "page.tsx");

/** The ten writes /hotels can reach, in source order. Named here rather than parsed, so that a
 *  slice which DELETES an action has to come and say so too. */
const WRITES = [
  "createHotel", "updateHotel", "setHotelActive",
  "saveHotelRate", "setRateActive", "deleteHotelRate",
  "saveStopSale", "deleteStopSale",
  "saveHotelContact", "deleteHotelContact",
] as const;

const GUARD = 'if (!canEditHotelCatalogue(role)) return deny("NOT_PERMITTED", HOTEL_CATALOGUE_WRITE_DENIED);';
const CONTEXT = "await context();";

/** One exported action, from its signature to the next signature (or end of file). */
function bodyOf(name: string): string {
  const at = ACTIONS.indexOf(`export async function ${name}(`);
  if (at < 0) return "";
  const next = ACTIONS.indexOf("\nexport async function ", at + 1);
  return ACTIONS.slice(at, next < 0 ? ACTIONS.length : next);
}

/** A ROLE ROUTE GATE, by shape — the same mechanical definition roleNavMatrixRolePin01 uses. A
 *  gate REFUSES at the door; /hotels deliberately has none, because reading it is allowed. */
const ROLE_GATE = /if \(!can[A-Za-z]+\([^)]*\)\)\s*return </;

/** What the Dashboard offers a role, executed through the shipped composition. */
function moduleHrefs(): string[] {
  const at = DASH.indexOf("const navCards");
  const end = DASH.indexOf("];", at);
  return Array.from(DASH.slice(at, end).matchAll(/href:\s*"([^"]+)"/g)).map((m) => m[1]);
}
const offered = (role: unknown): string[] =>
  filterOfficesNav(
    filterUsersNav(filterPartnerNav(moduleHrefs().map((href) => ({ href })), role), role), role,
  ).map((x) => x.href);

/* ═══════════ §1 — THE PREDICATE, EXECUTED ═══════════ */

describe("HOTEL-ROLES-01 §1 — canEditHotelCatalogue is the whole policy, and it denies by default", () => {
  it("exactly three roles may edit, and they are the operational three", () => {
    expect([...HOTEL_CATALOGUE_EDIT_ROLES]).toEqual(["admin", "master", "supervisor"]);
    for (const role of ["admin", "master", "supervisor"])
      expect(canEditHotelCatalogue(role), `${role} runs the catalogue`).toBe(true);
  });

  it("Finance and Regular are refused — the two roles this decision was about", () => {
    for (const role of ["finance", "regular"])
      expect(canEditHotelCatalogue(role), `${role} may read but not write`).toBe(false);
  });

  it("every role in the shipped union is answered, and only three get a yes", () => {
    // Executed against ALL_ROLES rather than a list retyped here, so a role added to the union
    // later cannot slip through unanswered.
    expect(ALL_ROLES.length, "non-vacuity: the union was read").toBe(5);
    expect(ALL_ROLES.filter((r) => canEditHotelCatalogue(r)).sort())
      .toEqual(["admin", "master", "supervisor"]);
  });

  it("anything that is not one of the three strings is a no, in every spelling", () => {
    // Total by construction: the value reaching this predicate is a database column, so null,
    // absent, mis-cased and not-a-string all have to be answered, and the answer is always no.
    for (const bad of [
      null, undefined, "", " ", "Admin", "ADMIN", "Master", "SUPERVISOR", " admin", "admin ",
      "administrator", "owner", "auditor", "a-role-invented-next-year", 0, 1, true, {}, [],
      ["admin"], { role: "admin" },
    ] as unknown[])
      expect(canEditHotelCatalogue(bad), `${JSON.stringify(bad) ?? String(bad)} must be denied`).toBe(false);
  });

  it("the role list is frozen — a caller cannot widen the policy by mutating it", () => {
    expect(Object.isFrozen(HOTEL_CATALOGUE_EDIT_ROLES), "frozen").toBe(true);
    expect(() => (HOTEL_CATALOGUE_EDIT_ROLES as string[]).push("finance")).toThrow();
    expect(canEditHotelCatalogue("finance"), "…and the answer is unchanged after the attempt").toBe(false);
  });
});

/* ═══════════ §2 — READING /hotels IS UNCHANGED FOR EVERY ROLE ═══════════ */

describe("HOTEL-ROLES-01 §2 — Finance and Regular still open the screen and still see everything", () => {
  it("[source] the route refuses nobody — there is no gate on this page", () => {
    expect(PAGE.length, "non-vacuity: the page was read").toBeGreaterThan(400);
    expect(ROLE_GATE.test(PAGE), "[source] /hotels must not become a refusing route").toBe(false);
    expect(PAGE, "[source] the only redirect is the signed-out one").toContain('if (!user) redirect("/login");');
    expect(count(PAGE, "redirect("), "[source] …and it is the only redirect on the page").toBe(1);
  });

  it("[source] all six reads still run unconditionally, for every role", () => {
    // The reads are what makes the screen worth opening. If a later slice moves them behind the
    // edit right, Finance gets an empty table — the exact dead-door shape ROLE-USERS-01 removed.
    const between = PAGE.slice(PAGE.indexOf("const canEdit ="), PAGE.indexOf("await Promise.all(["));
    expect(between.length, "non-vacuity: the span between the right and the reads was found").toBeGreaterThan(0);
    expect(between, "[source] nothing conditional stands between the role check and the queries")
      .not.toContain("if (");
    for (const table of ["supplier", "hotel_rate", "stop_sale", "allotment", "allotment_movement", "supplier_contact"])
      expect(PAGE, `[source] ${table} is still read`).toContain(`.from("${table}")`);
    expect(count(PAGE, 'supabase.from("'), "[source] the profile read plus the six data reads").toBe(7);
  });

  it("[source] the screen renders its four lists regardless of the edit right", () => {
    // The tables, the tabs and the filters sit outside every canEdit branch. Only CONTROLS move.
    // Each list is located first and asserted to exist, so an unfound list cannot pass vacuously.
    for (const [what, needle] of [
      ["hotel table", "{rows.map((h)"],
      ["rate table", "{rates.map((r)"],
      ["contact table", "{contacts.map((c)"],
      ["stop-sale table", "{stops.map((s)"],
    ] as const) {
      const lines = linesWith(MANAGER, needle);
      expect(lines.length, `non-vacuity: the ${what} was found in the shipped screen`).toBe(1);
      expect(lines[0], `[source] the ${what} is not gated on canEdit`).not.toContain("canEdit");
    }
  });

  it("a reader who cannot edit is TOLD so, in words, instead of finding buttons missing", () => {
    // The /offices precedent, which ROLE-AFF-01 §8 named the opposite of a dead door: a page that
    // explains its own read-only state is worth opening.
    expect(MANAGER, "[source] the note is rendered exactly when the right is absent")
      .toContain("{!props.canEdit && <p");
    expect(MANAGER, "[source] …and it renders the authored sentence, not a retyped one")
      .toContain("{HOTEL_CATALOGUE_READ_ONLY_NOTE}");
    expect(HOTEL_CATALOGUE_READ_ONLY_NOTE, "it says the screen is still readable")
      .toContain("Everything on this screen stays readable");
  });

  it("the dashboard tile is offered to every role — settling EDIT is not hiding", () => {
    // Executed through the shipped filters, not asserted from the tile list, because that is the
    // composition a mistake would actually travel through.
    expect(moduleHrefs().length, "non-vacuity: the navCards literal was parsed").toBe(16);
    for (const role of ALL_ROLES) expect(offered(role), `${role}`).toContain("/hotels");
    for (const odd of [null, undefined, "", "Admin", "auditor", 0, {}] as unknown[])
      expect(offered(odd), "…and to unrecognised roles too: it was never a visibility question")
        .toContain("/hotels");
  });
});

/* ═══════════ §3 — THE PAGE ASKS THE PREDICATE, AND NOTHING ELSE ═══════════ */

describe("HOTEL-ROLES-01 §3 — one policy, in one place, imported by the screen", () => {
  it("[source] the always-true five-role list is gone from the page", () => {
    expect(PAGE, "[source] the old list must not come back")
      .not.toContain('["admin", "master", "supervisor", "regular", "finance"]');
    expect(PAGE, "[source] nor either half of it, in any arrangement").not.toContain('"regular", "finance"');
    expect(PAGE, "[source] nor a fresh literal of any kind").not.toContain('["admin"');
  });

  it("[source] the edit right is the named predicate, imported from the library", () => {
    expect(PAGE, "[source] imported").toContain('import { canEditHotelCatalogue } from "@/lib/hotel/editAccess";');
    expect(PAGE, "[source] and used").toContain("const canEdit = canEditHotelCatalogue(prof?.role);");
    expect(count(PAGE, "const canEdit ="), "[source] computed exactly once").toBe(1);
    expect(count(PAGE, "canEdit={canEdit}"), "[source] and handed to the screen exactly once").toBe(1);
  });

  it("[source] the raw role never reaches the screen — only the decided right does", () => {
    // A screen that receives the role can invent a second policy. It receives a boolean instead.
    expect(MANAGER, "[source] no role prop on the manager").not.toContain("role:");
    expect(MANAGER, "[source] and no role literal anywhere in the screen").not.toContain('["admin"');
  });
});

/* ═══════════ §4 — THE DOOR: TEN SERVER GUARDS, AND WHERE THEY STAND ═══════════ */

describe("HOTEL-ROLES-01 §4 — every write refuses on the server, before it touches anything", () => {
  it("[source] there are exactly ten writes, and every one of them is guarded", () => {
    expect(count(ACTIONS, "export async function"), "[source] ten exported writes").toBe(WRITES.length);
    expect(WRITES.length, "non-vacuity: the named inventory is the full ten").toBe(10);
    for (const name of WRITES) {
      const body = bodyOf(name);
      expect(body.length, `non-vacuity: ${name} was located in the shipped file`).toBeGreaterThan(80);
      expect(count(body, GUARD), `[source] ${name} guards exactly once`).toBe(1);
    }
    expect(count(ACTIONS, GUARD), "[source] ten guards, no more and no fewer").toBe(10);
  });

  it("[source] the guard is the FIRST statement after the context — nothing is read or written first", () => {
    // This is the difference between a refusal and a rollback. A guard that runs after a query has
    // already touched the row cannot honestly say "nothing was changed", and that sentence is
    // exactly what the refusal claims. So the POSITION is pinned, not merely the presence.
    for (const name of WRITES) {
      const body = bodyOf(name);
      const at = body.indexOf(CONTEXT);
      expect(at, `non-vacuity: ${name} calls the shared context`).toBeGreaterThan(0);
      const after = body.slice(at + CONTEXT.length).trimStart();
      expect(after.startsWith(GUARD), `[source] ${name}: the guard stands first`).toBe(true);
      const before = body.slice(0, body.indexOf(GUARD));
      expect(before, `[source] ${name}: no query is issued before the guard`).not.toContain("supabase.from(");
      expect(before, `[source] ${name}: no owner lookup before the guard`).not.toContain("hotelOwner(");
      expect(before, `[source] ${name}: nothing is thrown before the guard`).not.toContain("throw ");
    }
  });

  it("[source] every guard reads the role the shared context already provides", () => {
    // No second query for the role: actionContext() selects it alongside tenant and office, so the
    // guard is free. A slice that re-queried the profile here would be a performance regression
    // AND a second source of truth.
    expect(count(ACTIONS, "role } = await context();"), "[source] ten context destructures carry role").toBe(10);
    expect(ACTIONS, "[source] and no action reads the profile table itself").not.toContain('.from("profile")');
  });
});

/* ═══════════ §5 — THE REFUSAL IS RETURNED, AND IT IS SAYABLE OUT LOUD ═══════════ */

describe("HOTEL-ROLES-01 §5 — an authored answer, not a thrown one (A-008)", () => {
  it("[source] no action throws its refusal, in any spelling", () => {
    // The whole point. A thrown message is replaced in production by a generic sentence plus a
    // digest, so a thrown refusal would arrive as "we do not know" over a write that never began.
    expect(ACTIONS, "[source] never thrown directly").not.toContain("throw new Error(HOTEL_CATALOGUE_WRITE_DENIED)");
    expect(ACTIONS, "[source] never wrapped in a throw either").not.toContain("throw new Error(`${HOTEL_CATALOGUE_WRITE_DENIED}");
    expect(count(ACTIONS, "HOTEL_CATALOGUE_WRITE_DENIED"),
      "[source] eleven mentions: one import and the ten guards, and nothing else").toBe(11);
    expect(count(ACTIONS, "return deny("), "[source] ten returned refusals").toBe(10);
  });

  it("[source] every action's answer type is a SaveResult — none returns void any more", () => {
    expect(ACTIONS, "[source] the result vehicle is the shared one, not a private copy")
      .toContain('import { type SaveResult, saved, deny } from "@/lib/ui/saveResult";');
    expect(ACTIONS, "[source] no action can answer with nothing").not.toContain("Promise<void>");
    expect(count(ACTIONS, "Promise<SaveResult>"), "[source] nine answer with a bare result").toBe(9);
    expect(count(ACTIONS, "Promise<SaveResult<string>>"), "[source] and createHotel returns the new id").toBe(1);
    expect(count(ACTIONS, "return saved("), "[source] ten success returns").toBe(10);
  });

  it("EXECUTED — the refusal the guard builds is exactly the shape the screen branches on", () => {
    // Not a source claim: the shipped `deny` is called and the shipped `isSaveResult` reads it,
    // so the contract is checked end to end without needing a database.
    const refusal = deny("NOT_PERMITTED", HOTEL_CATALOGUE_WRITE_DENIED);
    expect(isSaveResult(refusal), "the client's total guard recognises it").toBe(true);
    expect(refusal.ok, "it is a decision, and the decision is no").toBe(false);
    expect(refusal.code).toBe("NOT_PERMITTED");
    expect(refusal.message, "and it carries the authored sentence, unmarked").toBe(HOTEL_CATALOGUE_WRITE_DENIED);
    expect(refusal.message, "no transport marker leaks into rendered text").not.toContain("KARVEN_REFUSED");
    // …and the success arm is recognised too, so `!ok` cannot be true for a completed write.
    expect(isSaveResult(saved(undefined))).toBe(true);
    expect(saved("new-id").ok).toBe(true);
  });

  it("the sentence an operator reads is plain English: who, what happened, what to do", () => {
    const m = HOTEL_CATALOGUE_WRITE_DENIED;
    expect(m.length, "long enough to answer the question it raises").toBeGreaterThan(120);
    for (const who of ["Admin", "Master", "Supervisor"])
      expect(m, `it names ${who} as a way forward`).toContain(who);
    expect(m, "it states plainly that nothing happened").toContain("Nothing was changed.");
    expect(m, "and that reading is still allowed").toContain("read everything on this screen");
    // No raw technical text may reach a screen — the standing production rule for this app.
    for (const raw of ["digest", "PGRST", "42501", "permission denied", "row-level", "constraint",
      "foreign key", "TypeError", "Failed to fetch", "Internal Server Error", "RLS", "policy", "NOT_PERMITTED"])
      expect(m.toLowerCase(), `no raw technical text: ${raw}`).not.toContain(raw.toLowerCase());
  });
});

/* ═══════════ §6 — THE SCREEN: NO CONTROL WITHOUT THE RIGHT, NO REFUSAL WITHOUT A MESSAGE ═══════════ */

describe("HOTEL-ROLES-01 §6 — Finance and Regular are offered no mutation control, and a refusal is never silent", () => {
  it("[source] every direct write control sits behind canEdit, on its own line", () => {
    for (const call of ["setHotelActive(", "setRateActive(", "deleteHotelRate(", "deleteStopSale(", "deleteHotelContact("]) {
      const lines = linesWith(MANAGER, call).filter((l) => l.includes("wrap("));
      expect(lines.length, `non-vacuity: ${call} is called from the screen`).toBe(1);
      expect(lines[0], `[source] ${call} is rendered only when canEdit`).toContain("canEdit");
    }
  });

  it("[source] every EDITOR is opened by a control that is itself behind canEdit", () => {
    // The four writes that live inside a sub-form — createHotel, updateHotel, saveHotelRate,
    // saveStopSale, saveHotelContact — cannot be judged line-locally, because the form is a
    // separate component. So the flag that OPENS each form is checked instead: if a read-only role
    // can never set the flag, it can never see the form, and the form is the only caller.
    for (const [flag, guard] of [
      ["setCreating(true)", "props.canEdit"],   // + New hotel  → HotelForm → createHotel
      ["setEditMain(true)", "canEdit &&"],      // Edit         → HotelForm → updateHotel
    ] as const) {
      const lines = linesWith(MANAGER, flag);
      expect(lines.length, `non-vacuity: ${flag} appears exactly once`).toBe(1);
      expect(lines[0], `[source] ${flag} is offered only when ${guard}`).toContain(guard);
    }
    // The three remaining forms are rendered inside an explicit canEdit branch.
    expect(MANAGER, "[source] the rate editor and its + Add rate button").toContain("{canEdit && (rEdit !== null");
    expect(MANAGER, "[source] the stop-sale form").toContain("{canEdit && <StopForm");
    expect(MANAGER, "[source] the contact add form and its + Add contact button").toContain("{canEdit && (add");
    expect(count(MANAGER, "setAdd(true)"), "[source] and that branch holds the only opener").toBe(1);
  });

  it("[source] wrap READS the answer — a returned refusal cannot be ignored", () => {
    // A refusal that nothing checks is worse than a throw: the screen would clear the editor and
    // carry on as though the write had landed. So the reader is pinned, and so is the fact that it
    // uses the TOTAL guard rather than `outcome.ok === false`, which reads a malformed answer as
    // success.
    expect(MANAGER, "[source] the guard is imported from the shared module")
      .toContain('import { isSaveResult } from "@/lib/ui/saveResult";');
    expect(MANAGER, "[source] the answer is captured, not discarded").toContain("const outcome = await fn();");
    expect(MANAGER, "[source] and read, with the total guard")
      .toContain("if (isSaveResult(outcome) && !outcome.ok) { setMsg(outcome.message); return; }");
    expect(MANAGER, "[source] the partial spelling is not used").not.toContain("outcome.ok === false");
  });

  it("[source] a refused write leaves the editor open and the screen unrefreshed", () => {
    // The five call sites that follow a write with a UI transition each stop on refusal. Without
    // this the form would close over a write that never happened — the silent-lie shape.
    expect(count(MANAGER, "if (!r.ok) return r;"), "[source] five guarded transitions").toBe(5);
    for (const call of ["createHotel(f)", "updateHotel(h.id, f)", "saveStopSale(f)", "saveHotelContact(null, f)"]) {
      const lines = linesWith(MANAGER, call);
      expect(lines.length, `non-vacuity: ${call} is called once`).toBe(1);
      expect(lines[0], `[source] ${call} stops on refusal before changing the screen`).toContain("if (!r.ok) return r;");
    }
    const rate = linesWith(MANAGER, "saveHotelRate(rEdit || null");
    expect(rate.length, "non-vacuity: the rate save was found").toBe(1);
    expect(rate[0], "[source] the rate editor stays open on refusal").toContain("if (!r.ok) return r;");
    // …and the refusal reaches the same banner every other message uses, so it is actually seen.
    expect(MANAGER, "[source] one message surface, unchanged").toContain("{msg && <div");
  });
});

/* ═══════════ §7 — THE BLAST RADIUS, MEASURED ═══════════ */

describe("HOTEL-ROLES-01 §7 — /hotels and nothing else", () => {
  /** Every non-test source file that mentions the new predicate, as a repo-relative path. */
  function usersOfThePredicate(): string[] {
    const out: string[] = [];
    const walk = (dir: string, rel: string[]): void => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) { walk(p, [...rel, e.name]); continue; }
        if (!/\.tsx?$/.test(e.name) || /\.test\./.test(e.name)) continue;
        if (readFileSync(p, "utf8").includes("canEditHotelCatalogue")) out.push([...rel, e.name].join("/"));
      }
    };
    walk(SRC, []);
    return out.sort();
  }

  it("[source] exactly three shipped files know this policy exists", () => {
    // The library that owns it, the page that asks it, and the actions that enforce it. If a
    // fourth screen starts importing it, that is a policy spreading and it must be argued for here.
    expect(usersOfThePredicate()).toEqual([
      "app/hotels/hotelActions.ts",
      "app/hotels/page.tsx",
      "lib/hotel/editAccess.ts",
    ]);
    expect(MANAGER, "[source] the screen takes a boolean, not the predicate")
      .not.toContain("canEditHotelCatalogue");
  });

  it("[source] the sibling catalogues are untouched — they still spell their own rule", () => {
    for (const href of ["landmarks", "restaurants", "transport", "extra-services"])
      expect(code("app", href, "page.tsx"), `[source] /${href} is unchanged`)
        .toContain('["admin", "master", "supervisor"].includes(');
    for (const href of ["guides", "optionals"])
      expect(code("app", href, "page.tsx"), `[source] /${href} is unchanged`)
        .toContain('canEdit={["admin", "master", "supervisor"].includes(role)}');
  });

  it("[source] the /optionals action-guard debt is left exactly where it was", () => {
    // ROLE-AFF-01 DECISION B: the /optionals SCREEN restricts editing and its ACTION does not.
    // That is a real defect and it is somebody's next slice — deliberately not this one's, and
    // pinned here so that fixing it silently as a side effect is not possible either.
    expect(code("app", "optionals", "actions.ts"), "[source] still no role check of its own")
      .not.toContain('["admin"');
    expect(code("app", "optionals", "actions.ts"), "[source] and it did not borrow this one")
      .not.toContain("canEditHotelCatalogue");
  });

  it("[source] the dashboard pipeline is untouched BY THIS SLICE: three filters, none of them ours", () => {
    // RESTATED by ROLE-NAV-OFFICES-01 — this read "two filters, no third". A third arrived, from
    // a different slice. The claim HOTEL-ROLES-01 actually makes is that IT added none, so the
    // pin is re-expressed against the current composition rather than a frozen count of two.
    expect(DASH, "[source] composed as ROLE-NAV-OFFICES-01 left it")
      .toContain("const modules = filterOfficesNav(filterUsersNav(filterPartnerNav(navCards, role), role), role);");
    expect(count(DASH, "Nav("), "[source] three filter calls").toBe(3);
    expect(count(DASH, "filterHotel"), "[source] and none of them is a hotel filter").toBe(0);
    expect(DASH, "[source] and the hotel tile is still authored once").toContain('href: "/hotels"');
    expect(count(DASH, 'href: "/hotels"'), "[source] once, not twice").toBe(1);
  });

  it("HOTEL-ROLES-01 wrote no migration — the database half came later, as its own slice", () => {
    // This slice (PR #190) was application-only and remains so. HOTEL-RLS-01 then took 0083 to
    // close the database half of the same policy, which is why the absolute count is now a
    // REGISTER: a migration authored by THIS slice would still be unnamed here and still fail.
    const migrations = readdirSync(resolve(SRC, "..", "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    expect(migrations.length, "the migrations directory was really read").toBeGreaterThan(50);
    expect(migrations.filter((f) => Number(f.slice(0, 4)) > 82).sort(), "HOTEL-ROLES-01 adds no migration").toEqual([
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT HOTEL-ROLES-01.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT HOTEL-ROLES-01.
    ]);
    expect(ACCESS, "and the policy module touches no database at all").not.toContain("supabase");
  });
});
