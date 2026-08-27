// HOTEL-AUDIT-01 — HOTEL CATALOGUE CHANGES LEAVE A TRAIL.
//
// WHAT THIS SLICE CLOSES. PR #190 decided who may edit the hotel catalogue; PR #191 enforced it at
// RLS; neither recorded WHAT was edited. The PR #191 production smoke made two hotel_rate UPDATEs
// and restored them, and audit_log did not move — 770 rows and max id 773 before and after. A live
// check found the cause: not one trigger on any of the six hotel-world tables, and no audit call
// anywhere in hotelActions.ts. Migration 0084 attaches the missing recording layer.
//
// WHY THE TESTS LOOK LIKE THIS. vitest runs in a node environment with NO database, and this slice
// is forbidden to apply anything to production. So every claim below is SOURCE-DERIVED from the
// committed migration, read COMMENT-STRIPPED, or EXECUTED against the shipped application module.
// Nothing here contacts a database, and nothing here should be read as proof that 0084 has been
// APPLIED: it has not.
//
// THE COMMENT-STRIPPING MATTERS. 0084's header carries a ROLLBACK BLOCK that quotes every `drop
// trigger` line verbatim. A test that searched the raw file would find those drops and could
// conclude the migration removes what it in fact creates. Every assertion below reads `SQL`, the
// executable text only; the few that deliberately read `RAW` say so.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { HOTEL_CATALOGUE_EDIT_ROLES, canEditHotelCatalogue, HOTEL_CATALOGUE_WRITE_DENIED } from "../hotel/editAccess";
import { ALL_ROLES } from "../auth/capabilities";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, "..", "..", "..");
const MIG_DIR = join(APP, "supabase", "migrations");
const migrations = (): string[] => readdirSync(MIG_DIR).filter((f) => f.endsWith(".sql")).sort();
const read = (p: string): string => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

/** The one migration this slice owns. */
const HOTEL_AUDIT_MIGRATION = "0084_hotel_catalogue_audit.sql";
/** The migration HOTEL-RLS-01 owns — named here so the register below is complete. */
const HOTEL_RLS_MIGRATION = "0083_hotel_catalogue_role_write.sql";

const RAW = read(join(MIG_DIR, HOTEL_AUDIT_MIGRATION));
/** Executable SQL only: line comments and block comments removed. */
const SQL = RAW.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
const count = (hay: string, needle: string): number => hay.split(needle).length - 1;

/** The ten server actions /hotels exposes, in file order. */
const ACTIONS = [
  "createHotel", "updateHotel", "setHotelActive",
  "saveHotelRate", "setRateActive", "deleteHotelRate",
  "saveStopSale", "deleteStopSale",
  "saveHotelContact", "deleteHotelContact",
] as const;

const ACTIONS_RAW = read(join(APP, "src", "app", "hotels", "hotelActions.ts"));
/** Comment-stripped, so a phrase quoted in a comment cannot stand in for real code. */
const ACTIONS_SRC = ACTIONS_RAW.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
/** The body of one action: from its own signature up to the next one (or end of file). */
const bodyOf = (name: string): string => {
  const start = ACTIONS_SRC.indexOf(`export async function ${name}(`);
  if (start < 0) throw new Error(`action not found: ${name}`);
  const rest = ACTIONS_SRC.slice(start + 1);
  const next = rest.indexOf("export async function ");
  return next < 0 ? ACTIONS_SRC.slice(start) : ACTIONS_SRC.slice(start, start + 1 + next);
};

const HOTEL_TABLES = ["supplier", "hotel_rate", "stop_sale", "supplier_contact"] as const;
const CHILD_TABLES = ["hotel_rate", "stop_sale", "supplier_contact"] as const;

/* ═══════════ §1 — ONE MIGRATION, NUMBERED 0084 ═══════════ */

describe("HOTEL-AUDIT-01 §1 — exactly one file, and it is 0084", () => {
  it("the file is committed, numbered 0084, and nothing sits above it", () => {
    expect(migrations(), "the migration is committed").toContain(HOTEL_AUDIT_MIGRATION);
    expect(HOTEL_AUDIT_MIGRATION.startsWith("0084_"), "numbered 0084").toBe(true);
    // MUTATION TARGET: a rogue 0085 would smuggle a second database change into this slice.
    expect(migrations().filter((f) => f.startsWith("0085")), "this slice adds no 0085").toEqual([]);
  });

  it("everything above 0082 is registered to its owning slice", () => {
    expect(migrations().filter((f) => Number(f.slice(0, 4)) > 82))
      .toEqual([HOTEL_RLS_MIGRATION, HOTEL_AUDIT_MIGRATION]);
  });

  it("the numbering has no duplicates and 0084 is the ceiling", () => {
    const nums = migrations().map((f) => Number(f.slice(0, 4)));
    expect(nums.every((n) => Number.isInteger(n)), "every file is numbered").toBe(true);
    expect(new Set(nums).size, "no duplicate prefix").toBe(nums.length);
    expect(Math.max(...nums)).toBe(84);
  });

  it("non-vacuity: the file was really read and stripping left executable SQL behind", () => {
    expect(RAW.length, "the raw file").toBeGreaterThan(3000);
    expect(SQL.length, "the executable half").toBeGreaterThan(1200);
    expect(SQL, "…and it is a transaction").toContain("begin;");
    expect(SQL, "…that commits").toContain("commit;");
  });

  it("the ROLLBACK BLOCK is a COMMENT — the drops it lists are never executed", () => {
    // The trap this file is built to avoid: the header quotes every teardown line verbatim.
    const teardown = "drop function if exists private.hotel_catalogue_audit_capture();";
    expect(RAW, "the rollback instructions really do quote it").toContain(teardown);
    expect(SQL, "…and stripping removed it").not.toContain(teardown);
    expect(SQL, "the function is CREATED, not dropped").toContain("create or replace function private.hotel_catalogue_audit_capture()");
  });
});

/* ═══════════ §2 — THE REPO'S EXISTING AUDIT VOCABULARY, NOT A SECOND ONE ═══════════ */

describe("HOTEL-AUDIT-01 §2 — 0036's audit_log, 0036's columns, 0036's actor", () => {
  it("[source] it writes the 0036 column list verbatim, and writes nowhere else", () => {
    expect(SQL).toContain(
      "insert into public.audit_log(tenant_id, actor, table_name, row_id, action, before_json, after_json, reason)");
    // exactly ONE insert in the whole file, and it is that one
    expect(count(SQL, "insert into"), "one insert, into audit_log").toBe(1);
    expect(count(SQL, "delete from"), "no data is deleted").toBe(0);
    expect(count(SQL, "update public."), "no data is updated").toBe(0);
  });

  it("[source] the actor is auth.uid() — the audit knows WHO", () => {
    // MUTATION TARGET: dropping actor identity turns the log into a list of anonymous edits.
    expect(SQL, "actor comes from the session, not from a parameter").toContain("auth.uid()");
    expect(SQL, "and it is passed in the values list").toMatch(/values \(\(v_live ->> 'tenant_id'\)::uuid, auth\.uid\(\)/);
  });

  it("[source] the function is a definer trigger with a pinned search_path, like 0036", () => {
    expect(SQL).toContain("returns trigger language plpgsql security definer set search_path to 'public'");
  });

  it("[source] it reuses 0036's reason channel rather than inventing one", () => {
    expect(SQL).toContain("v_reason := nullif(current_setting('audit.reason', true), '');");
  });

  it("[source] audit_log itself is not altered: no policy, no column, no grant", () => {
    for (const forbidden of [
      "create policy", "drop policy", "alter policy", "create table", "alter table", "drop table",
      "add column", "grant ", "revoke ", "alter role", "enable row level security", "truncate",
    ]) expect(`0084 contains "${forbidden}": ${SQL.toLowerCase().includes(forbidden)}`)
      .toBe(`0084 contains "${forbidden}": false`);
  });
});

/* ═══════════ §3 — EVERY TABLE, EVERY OPERATION ═══════════ */

describe("HOTEL-AUDIT-01 §3 — six triggers, and none of them misses an operation", () => {
  it("[source] the six trigger names are exactly these, created and idempotent", () => {
    const names = ["hotel_audit_supplier_insert", "hotel_audit_supplier_update", "hotel_audit_supplier_delete"];
    for (const n of names) {
      expect(SQL, `${n} is dropped first`).toContain(`drop trigger if exists ${n} on public.supplier;`);
      expect(SQL, `${n} is created`).toContain(`create trigger ${n} after`);
    }
    // the three child tables go through the same house-style loop 0036 used
    expect(SQL).toContain("foreach t in array array['hotel_rate','stop_sale','supplier_contact']");
    expect(SQL).toContain("drop trigger if exists hotel_audit_%1$s on public.%1$s");
    expect(count(SQL, "drop trigger if exists"), "three named + one in the loop").toBe(4);
    expect(count(SQL, "create trigger"), "three named + one in the loop").toBe(4);
  });

  it("[source] the child-table trigger covers INSERT, UPDATE and DELETE", () => {
    // MUTATION TARGET: a trigger that misses DELETE loses exactly the change nobody can reconstruct.
    expect(SQL).toContain("create trigger hotel_audit_%1$s after insert or update or delete on public.%1$s for each row");
  });

  it("[source] supplier is covered by one trigger PER operation, so no operation is dropped", () => {
    expect(SQL).toContain("create trigger hotel_audit_supplier_insert after insert on public.supplier");
    expect(SQL).toContain("create trigger hotel_audit_supplier_update after update on public.supplier");
    expect(SQL).toContain("create trigger hotel_audit_supplier_delete after delete on public.supplier");
  });

  it("[source] all four hotel catalogue tables are named, and no unrelated table is", () => {
    for (const t of HOTEL_TABLES) expect(SQL, `${t} is covered`).toContain(t);
    // MUTATION TARGET: auditing only rates, or spilling onto a table this slice was not given.
    for (const other of ["reservation", "payment", "invoice", "partner", "quotation", "guide_cash",
      "allotment", "landmark", "restaurant", "transport", "optional", "blackout"])
      // "profile" is deliberately NOT on this list: the event key for a hotel row is
      // 'hotel_profile', so its presence is the point rather than a leak.
      expect(`0084 mentions ${other}: ${SQL.includes(other)}`).toBe(`0084 mentions ${other}: false`);
  });

  it("[source] every trigger fires AFTER the row is written, never before", () => {
    expect(count(SQL, "before insert"), "no BEFORE trigger").toBe(0);
    expect(count(SQL, " after "), "four creates, all AFTER").toBeGreaterThanOrEqual(3);
  });
});

/* ═══════════ §4 — BEFORE, AFTER, AND WHICH ROW ═══════════ */

describe("HOTEL-AUDIT-01 §4 — the payload answers what changed, on every operation", () => {
  it("[source] DELETE keeps the pre-change row and has no after", () => {
    // MUTATION TARGET: dropping before-values on a delete leaves a log entry that says a row
    // vanished without saying what was in it — the one case nobody can reconstruct afterwards.
    expect(SQL).toContain("v_before := to_jsonb(old); v_after := null;");
  });

  it("[source] UPDATE keeps both sides", () => {
    expect(SQL).toContain("v_before := to_jsonb(old); v_after := to_jsonb(new);");
  });

  it("[source] INSERT keeps the created row and has no before", () => {
    expect(SQL).toContain("v_before := null; v_after := to_jsonb(new);");
  });

  it("[source] a no-op UPDATE is skipped, exactly as 0036 skips it", () => {
    expect(SQL).toContain("if to_jsonb(old) = to_jsonb(new) then return new; end if;");
  });

  it("[source] the row is identified by table, id and operation", () => {
    expect(SQL, "which table").toContain("tg_table_name");
    expect(SQL, "which row").toContain("(v_live ->> 'id')::uuid");
    expect(SQL, "which tenant").toContain("(v_live ->> 'tenant_id')::uuid");
    expect(SQL, "which operation").toContain("tg_op");
  });

  it("[source] office travels with the payload, so no audit_log column was needed", () => {
    // office_id is a column on all four tables, so to_jsonb() carries it. Asserting the payload is
    // the WHOLE row is what makes that true — a projected/redacted payload would have dropped it.
    expect(count(SQL, "to_jsonb(old)"), "delete + update + the no-op comparison").toBe(3);
    expect(count(SQL, "to_jsonb(new)"), "insert + update + the no-op comparison").toBe(3);
    expect(SQL, "no redaction helper stands between the row and the log").not.toContain("_redact");
  });
});

/* ═══════════ §5 — THE HOTEL BOUNDARY: NON-HOTEL FLOWS ARE NOT TOUCHED ═══════════ */

describe("HOTEL-AUDIT-01 §5 — hotel rows only, and the direction is log-by-default", () => {
  it("[source] the supplier triggers carry a category WHEN clause on every operation", () => {
    // MUTATION TARGET: dropping the WHEN clause would start auditing the payable-supplier screen,
    // a page this slice was told not to touch.
    expect(SQL).toContain("for each row when (new.category = 'hotel')");
    expect(SQL).toContain("for each row when (old.category = 'hotel')");
    // re-categorising a hotel OUT of the catalogue must still be recorded
    expect(SQL).toContain("for each row when (old.category = 'hotel' or new.category = 'hotel')");
    expect(count(SQL, "category = 'hotel'"), "insert x1, update x2, delete x1").toBe(4);
  });

  it("[source] the child tables ask their PARENT supplier, because a WHEN clause cannot look one up", () => {
    expect(SQL).toContain("from public.supplier s");
    expect(SQL).toContain("where s.id = (v_live ->> 'supplier_id')::uuid");
    expect(SQL, "and it reads the parent's category and name in one go")
      .toContain("select s.category, s.name into v_cat, v_hotel");
  });

  it("[source] LOG BY DEFAULT — silence requires PROOF that the parent is not a hotel", () => {
    // This is the one place 0084 deliberately leans opposite to 0083. 0083 refuses a write unless
    // the parent proves it is NOT a hotel, because a wrong answer there opens a door. An audit
    // trail must lean the other way: an orphaned or cascade-deleted parent is LOGGED, not lost.
    expect(SQL, "the skip needs a non-null, non-hotel category")
      .toContain("if (v_cat is not null and v_cat <> 'hotel') then");
    expect(SQL, "…never the form that goes silent whenever the parent cannot be read")
      .not.toContain("if (v_cat is null or v_cat <> 'hotel')");
    expect(SQL, "…and never the form that only logs a positively-confirmed hotel")
      .not.toContain("if (v_cat = 'hotel') then");
  });

  it("[source] nothing here weakens PR #191: no policy verb appears at all", () => {
    for (const verb of ["policy", "auth_can_manage_office", "auth_can_see_office", "auth_role()"])
      expect(`0084 touches ${verb}: ${SQL.includes(verb)}`).toBe(`0084 touches ${verb}: false`);
  });
});

/* ═══════════ §6 — THE LABEL: WHICH HOTEL, WHICH ROW ═══════════ */

describe("HOTEL-AUDIT-01 §6 — a reader can name the hotel without a second lookup", () => {
  it("[source] three descriptive keys ride with every entry", () => {
    expect(SQL).toContain(
      "v_meta := jsonb_build_object('audit_event', v_event, 'hotel_label', v_hotel, 'entity_label', v_entity);");
  });

  it("[source] the label rides on the side that EXISTS, so a delete is described too", () => {
    // MUTATION TARGET: attaching only to after_json would leave every DELETE unlabelled — and a
    // delete is precisely the entry whose subject can no longer be looked up.
    expect(SQL).toContain(
      "if (v_after is not null) then v_after := v_after || v_meta; else v_before := v_before || v_meta; end if;");
  });

  it("[source] the event vocabulary names all four entities and all three operations", () => {
    for (const e of ["'hotel_profile'", "'hotel_rate'", "'hotel_stop_sale'", "'hotel_contact'"])
      expect(SQL, `event prefix ${e}`).toContain(e);
    for (const op of ["'INSERT' then '_created'", "'UPDATE' then '_updated'", "else '_deleted'"])
      expect(SQL, `event suffix ${op}`).toContain(op);
  });

  it("[source] each table gets an entity label built from its own visible fields", () => {
    expect(SQL, "supplier: its name").toContain("when 'supplier' then v_hotel");
    expect(SQL, "rate: market/board/currency and the validity window").toContain("'valid_from'");
    expect(SQL, "stop-sale: room type and the stopped window").toContain("'date_from'");
    expect(SQL, "contact: the person's name").toContain("'first_name'");
  });

  it("[source] the hotel name is resolved for children and taken directly for the profile", () => {
    expect(SQL).toContain("v_hotel := coalesce(v_after ->> 'name', v_before ->> 'name');");
    expect(SQL, "and the child branch fills the same variable from the parent").toContain("into v_cat, v_hotel");
  });
});

/* ═══════════ §7 — THE TEN ACTIONS: OUTCOMES AND ORDER UNCHANGED ═══════════ */

describe("HOTEL-AUDIT-01 §7 — the app half is untouched, and the guard still comes first", () => {
  it("EXECUTED: PR #190's decision is intact — Admin, Master, Supervisor and nobody else", () => {
    expect(ALL_ROLES.filter((r) => canEditHotelCatalogue(r)).sort()).toEqual(["admin", "master", "supervisor"]);
    expect([...HOTEL_CATALOGUE_EDIT_ROLES]).toEqual(["admin", "master", "supervisor"]);
  });

  it("all ten actions still exist, exported, in one file", () => {
    for (const a of ACTIONS)
      expect(ACTIONS_SRC, `${a} is still exported`).toContain(`export async function ${a}(`);
    expect(count(ACTIONS_SRC, "export async function "), "ten and no more").toBe(10);
  });

  it.each([...ACTIONS])("%s refuses first: the role guard precedes every database call", (a) => {
    // MUTATION TARGET: moving the guard after the write — or after a log line — would make a
    // refusal into something that already touched the row, and would put a REFUSED attempt in the
    // audit trail as if it had succeeded. Order is the whole property.
    const body = bodyOf(a);
    const guard = body.indexOf("if (!canEditHotelCatalogue(role))");
    const firstDbCall = body.indexOf("supabase.from(");
    expect(guard, `${a} has the role guard`).toBeGreaterThan(-1);
    expect(firstDbCall, `${a} touches the database`).toBeGreaterThan(-1);
    expect(guard, `${a}: guard before any database call`).toBeLessThan(firstDbCall);
  });

  it.each([...ACTIONS])("%s still RETURNS the A-008 refusal rather than throwing it", (a) => {
    expect(bodyOf(a)).toContain(`return deny("NOT_PERMITTED", HOTEL_CATALOGUE_WRITE_DENIED)`);
  });

  it("the refusal message operators see is byte-unchanged", () => {
    expect(HOTEL_CATALOGUE_WRITE_DENIED).toContain("Nothing was changed.");
    expect(HOTEL_CATALOGUE_WRITE_DENIED).toContain("Admin, Master and Supervisor users.");
  });

  it("this slice adds NO app-layer audit call — the recording layer is the database", () => {
    // If an app-layer helper had been added, an audit_log insert from a user session would have
    // been refused by 0036's RLS (SELECT-only, no insert policy), so the only ways to make it work
    // would have re-opened what PR #191 closed. The trigger needs no call site at all.
    for (const needle of ["audit_log", "auditLog", "logAudit", "recordAudit", "audit("])
      expect(`hotelActions.ts mentions ${needle}: ${ACTIONS_RAW.includes(needle)}`)
        .toBe(`hotelActions.ts mentions ${needle}: false`);
  });
});

/* ═══════════ §8 — WHAT THIS FILE IS NOT ═══════════ */

describe("HOTEL-AUDIT-01 §8 — no database, no claim of application", () => {
  it("every table this slice covers is a hotel catalogue table, and there are four", () => {
    expect([...HOTEL_TABLES]).toEqual(["supplier", "hotel_rate", "stop_sale", "supplier_contact"]);
    expect([...CHILD_TABLES].every((t) => (HOTEL_TABLES as readonly string[]).includes(t))).toBe(true);
    expect(CHILD_TABLES.length, "supplier is the parent; the other three hang off it").toBe(3);
  });

  it("this spec contacts no database and applies nothing", () => {
    const self = read(join(HERE, "hotelCatalogueAuditHotelAudit01.test.ts"));
    // The needles are ASSEMBLED at runtime. Written out whole they would appear in this very file
    // and the guard would find itself — the self-referential trap this repo has hit before.
    const forbidden = [["create", "Client"], ["@sup", "abase"], ["service", "_role"],
      ["apply_", "migration"], ["execute", "_sql"]].map(([a, b]) => a + b);
    for (const needle of forbidden)
      expect(`this spec uses ${needle}: ${self.includes(needle)}`)
        .toBe(`this spec uses ${needle}: false`);
    expect(self.length, "and the self-read really happened").toBeGreaterThan(5000);
  });

  it("allotment and allotment_movement are deliberately OUT of scope", () => {
    // /hotels only READS them; no server action writes either table, so discovery did not prove
    // they belong here. Their old RLS predicate stays a carried-forward item, not a silent fix.
    const page = read(join(APP, "src", "app", "hotels", "page.tsx"));
    expect(page, "the page reads allotment").toContain('from("allotment").select');
    expect(page, "…and reads movements").toContain('from("allotment_movement").select');
    for (const t of ["allotment", "allotment_movement"]) {
      expect(`hotelActions.ts writes ${t}: ${ACTIONS_SRC.includes(`from("${t}")`)}`)
        .toBe(`hotelActions.ts writes ${t}: false`);
      expect(`0084 covers ${t}: ${SQL.includes(`public.${t}`)}`).toBe(`0084 covers ${t}: false`);
    }
  });
});
