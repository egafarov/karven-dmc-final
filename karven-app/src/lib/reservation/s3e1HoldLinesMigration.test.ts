import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Source-pin tests for Spec Pack S3e · Phase S3e-1 (hotel hold LINES, migration 0078).
// Pure static tests: NO DB, NO staging, NO production. They lock the migration SHAPE and the
// safety invariants that the apply-BEFORE-merge contract depends on, plus the three owner
// decisions of 2026-07-27 (Q-a defer block_archived_edit, Q-b defer time-zone work,
// Q-c include the audit trigger with its rationale recorded in the header).
const sql = readFileSync(
  join(process.cwd(), "supabase", "migrations", "0078_reservation_hold_lines.sql"), "utf8",
);

/** Only the EXECUTABLE statements — every `--` comment line stripped. Used for the "this file
 *  must not DO x" assertions, so that documenting x in the header never trips them. */
const live = sql.split(/\r?\n/).filter((l) => !l.trim().startsWith("--")).join("\n");
/** Only the leading comment header, i.e. everything before the transaction opens. */
const header = sql.slice(0, sql.indexOf("\nbegin;"));

describe("0078 — transactional and self-checking", () => {
  it("runs in one transaction with bounded lock/statement timeouts", () => {
    expect(live).toMatch(/^\s*begin;/m);
    expect(live).toMatch(/set local lock_timeout\s*=\s*'5s'/i);
    expect(live).toMatch(/set local statement_timeout\s*=\s*'60s'/i);
    expect(live).toMatch(/^\s*commit;/m);
  });
  it("fails loudly instead of half-applying (post-condition guard block)", () => {
    expect(live).toMatch(/do \$chk\$/);
    expect(live).toMatch(/expected 7 new columns/);
    expect(live).toMatch(/expected 7 named constraints/);
    expect(live).toMatch(/expected 2 triggers/);
  });
});

describe("0078 — the apply-BEFORE-merge contract (the deployed app must survive the window)", () => {
  it("is purely ADDITIVE: it drops no column, no table, no function, no index", () => {
    for (const forbidden of [/drop\s+column/i, /drop\s+table/i, /drop\s+function/i, /drop\s+index/i]) {
      expect(live, `0078 must not execute ${forbidden}`).not.toMatch(forbidden);
    }
  });
  it("keeps the legacy `confirmed` column the deployed app still reads and writes", () => {
    expect(live).toMatch(/column_name\s*=\s*'confirmed'/);
    expect(live).toMatch(/legacy column confirmed must NOT be dropped/);
  });
  it("adds NO bare NOT NULL — every new NOT NULL column carries a default", () => {
    const notNulls = live.match(/add column if not exists\s+\w+[^;]*not null[^;]*/gi) ?? [];
    expect(notNulls.length).toBeGreaterThan(0);
    for (const c of notNulls) expect(c, `bare NOT NULL: ${c}`).toMatch(/default/i);
  });
  it("adds NO unique constraint (Q11 — a legacy duplicate must not break the old app)", () => {
    expect(live).not.toMatch(/unique/i);
  });
  it("changes NO row-level security — RLS tightening belongs to S3e-2 with its app code", () => {
    for (const forbidden of [/create\s+policy/i, /drop\s+policy/i, /alter\s+policy/i,
      /row level security/i, /auth_can_manage_office/i]) {
      expect(live, `0078 must not touch RLS via ${forbidden}`).not.toMatch(forbidden);
    }
    // ...and it actively ASSERTS the two pre-existing can_see policies are still intact.
    expect(live).toMatch(/reservation_hold RLS must remain 2 can_see policies/);
  });
});

describe("0078 — hold-line shape", () => {
  it("adds room_type with the exact controlled vocabulary", () => {
    expect(live).toMatch(/add column if not exists room_type text not null default 'other'/i);
    expect(live).toMatch(/check \(room_type in \('sngl','dbl','twn','dbl_exb','trpl','other'\)\)/i);
  });
  it("stores ONLY the four lifecycle states — expired/due_soon stay app-computed", () => {
    expect(live).toMatch(/add column if not exists status text not null default 'requested'/i);
    expect(live).toMatch(/check \(status in \('requested','held','released','cancelled'\)\)/i);
    for (const computed of [/'expired'/, /'due_soon'/, /'partially_released'/]) {
      expect(live, "a computed state must never become a stored value").not.toMatch(computed);
    }
  });
  it("supports partial release, bounded on both sides", () => {
    expect(live).toMatch(/add column if not exists rooms_released integer not null default 0/i);
    expect(live).toMatch(/check \(rooms_released >= 0\)/i);
    expect(live).toMatch(/check \(rooms_released <= rooms\)/i);
  });
  it("leaves the PRE-EXISTING reservation_hold_rooms_nonneg constraint alone", () => {
    expect(live).not.toMatch(/drop constraint if exists reservation_hold_rooms_nonneg/i);
    expect(live).toMatch(/'reservation_hold_rooms_nonneg'/); // only re-asserted in the guard block
  });
  it("adds optional per-hold stay dates that cannot be inverted (Q12)", () => {
    expect(live).toMatch(/add column if not exists check_in\s+date/i);
    expect(live).toMatch(/add column if not exists check_out date/i);
    expect(live).toMatch(/check \(check_out is null or check_in is null or check_out >= check_in\)/i);
  });
});

describe("0078 — the integrity trigger follows the existing core3a pattern", () => {
  it("is SECURITY DEFINER with a pinned search_path", () => {
    expect(live).toMatch(/create or replace function private\.reservation_hold_biu\(\)/i);
    expect(live).toMatch(/security definer/i);
    expect(live).toMatch(/set search_path to 'public'/i);
  });
  it("derives tenant_id/office_id from the reservation and never trusts the client", () => {
    expect(live).toMatch(/select tenant_id, office_id into r\s+from public\.reservation/i);
    expect(live).toMatch(/new\.tenant_id\s*:=\s*r\.tenant_id/);
    expect(live).toMatch(/new\.office_id\s*:=\s*r\.office_id/);
    expect(live).toMatch(/raise exception 'S3E: reservation % not found'/);
  });
  it("stamps updated_at/updated_by and freezes the creation facts on UPDATE", () => {
    expect(live).toMatch(/new\.updated_at\s*:=\s*now\(\)/);
    expect(live).toMatch(/new\.updated_by\s*:=\s*coalesce\(auth\.uid\(\), new\.updated_by\)/);
    expect(live).toMatch(/new\.created_by\s*:=\s*old\.created_by/);
    expect(live).toMatch(/new\.created_at\s*:=\s*old\.created_at/);
  });
  it("fires BEFORE insert or update, for each row", () => {
    expect(live).toMatch(/create trigger reservation_hold_biu\s+before insert or update on public\.reservation_hold/i);
  });
  it("indexes the new updated_by foreign key", () => {
    expect(live).toMatch(/foreign key \(updated_by\) references auth\.users\(id\)/i);
    expect(live).toMatch(/create index if not exists ix_reservation_hold_updated_by/i);
  });
});

describe("0078 — owner decision Q-c: the audit trigger, and its rationale on the record", () => {
  it("attaches the audit trigger for INSERT, UPDATE and DELETE", () => {
    expect(live).toMatch(
      /create trigger audit_reservation_hold\s+after insert or delete or update on public\.reservation_hold/i);
  });
  it("reuses the EXISTING generic capture function — no new audit infrastructure", () => {
    expect(live).toMatch(/execute function private\.audit_capture\(\)/i);
    expect(live).not.toMatch(/create (or replace )?function private\.audit_capture/i);
    expect(live).not.toMatch(/create table[^;]*audit_log/i);
  });
  it("records the owner's three reasons EXPLICITLY in the migration header", () => {
    expect(header).toMatch(/Q-c\s+audit trigger\s*:\s*INCLUDED/i);
    expect(header).toMatch(/EMPTY in production \(0 rows\)/i);
    expect(header).toMatch(/EXISTING generic private\.audit_capture\(\)/i);
    expect(header).toMatch(/HARD DELETE with\s*\n?--\s*no trace/i);
  });
  it("keeps the audit trigger explicit in the verification plan (step f)", () => {
    expect(sql).toMatch(/\(f\) AUDIT TRIGGER/);
    expect(sql).toMatch(/proname MUST be 'audit_capture'/);
    expect(sql).toMatch(/PRODUCTION is read-only for this step/);
  });
});

describe("0078 — everything the owner deferred or rejected stays OUT of the executable SQL", () => {
  it("Q-a: no block_archived_edit attachment (deferred to S3e-2 with its app code)", () => {
    expect(live).not.toMatch(/block_archived_edit/i);
    expect(header).toMatch(/Q-a\s+block_archived_edit\s*:\s*DEFERRED to S3e-2/i);
  });
  it("Q-b: no time-zone logic (a DB-local fix would only be partial)", () => {
    for (const tz of [/asia\/baku/i, /at time zone/i, /timezone\s*\(/i]) {
      expect(live, `time-zone handling is a separate task: ${tz}`).not.toMatch(tz);
    }
    expect(header).toMatch(/Q-b\s+Baku-time deadlines/i);
    expect(header).toMatch(/separate app-wide time-zone hardening task/i);
  });
  it("restaurant working-days are REJECTED by the owner and appear nowhere executable", () => {
    expect(live).not.toMatch(/working[_\s-]?day/i);
    expect(header).toMatch(/restaurant working-days — REJECTED by the owner/i);
  });
  it("expired holds never auto-cancel: no scheduler, no deadline-driven mutation", () => {
    for (const forbidden of [/pg_cron/i, /cron\.schedule/i, /release_date\s*<\s*/i]) {
      expect(live, `no deadline-driven mutation: ${forbidden}`).not.toMatch(forbidden);
    }
  });
  it("adds no confirmed <-> status synchronising trigger (that alignment is S3e-2's own migration)", () => {
    expect(live).not.toMatch(/new\.confirmed/i);
    expect(live).not.toMatch(/update public\.reservation_hold/i);
  });
});

describe("0078 — the rollback block is an AID, never an execution path", () => {
  it("every rollback statement is commented out", () => {
    expect(sql).toMatch(/ROLLBACK BLOCK — INTENTIONALLY COMMENTED OUT/);
    const lines = sql.split(/\r?\n/);
    const start = lines.findIndex((l) => l.includes("ROLLBACK BLOCK"));
    expect(start).toBeGreaterThan(0);
    for (const l of lines.slice(start)) {
      if (l.trim() === "") continue;
      expect(l.trim().startsWith("--"), `live statement in the rollback block: ${l}`).toBe(true);
    }
  });
  it("states that backup/restore is the required path, not this block", () => {
    expect(sql).toMatch(/Project policy is FORWARD-ONLY/);
    expect(sql).toMatch(/rollback AID on top of the REQUIRED\s*\n?--\s*backup\/restore path/);
    expect(sql).toMatch(/reservation_hold_rooms_nonneg is PRE-EXISTING — do NOT drop it/);
  });
});
