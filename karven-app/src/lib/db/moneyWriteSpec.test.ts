/**
 * P1-B2.3.1 — structural tests for the money-write design freeze.
 * Pure unit tests: no DB, no staging, no policy/app changes. They pin:
 *  (1) the spec ⇄ live-snapshot linkage (G2 flags in policySpec),
 *  (2) the spec ⇄ app-rule linkage (phase.ts semantics via parity fixtures),
 *  (3) the approved slice boundaries (Q1–Q10) so nothing expands silently.
 */
import { describe, it, expect } from "vitest";
import {
  MONEY_TABLES, FUTURE_SLICES, PHASE_PARITY_FIXTURES, TOUR_STARTED_STATUSES,
  POST_START_ROLES, B2_3_1_MIGRATIONS, OUT_OF_SCOPE, CALCULATION_FREEZE,
  F1_APP_ENFORCED_RLS_PENDING,
} from "./moneyWriteSpec";
import { POLICIES, G2_MONEY_WRITE_NO_ROLE_GATE, G2_HYBRID_WRITE_TABLES, G2_DELETE_DENIED_TABLES, G2_PHASE_GATED_TABLES, G2_GC_DELETE_AMF_TABLES, classifyQual } from "./policySpec";
import { tourStarted, canEditMoney } from "../reservation/phase";
import { ALL_ROLES } from "../auth/capabilities";

const spec = (t: string) => MONEY_TABLES.find((m) => m.table === t)!;

describe("B2.3.1 §E1/§E10 — spec ⇄ policySpec linkage (current DB state unchanged)", () => {
  it("the modeled money tables are exactly the G2 flags from the live snapshot", () => {
    expect(MONEY_TABLES.map((m) => m.table).sort())
      .toEqual([...G2_MONEY_WRITE_NO_ROLE_GATE, ...G2_HYBRID_WRITE_TABLES, ...G2_DELETE_DENIED_TABLES, ...G2_PHASE_GATED_TABLES, ...G2_GC_DELETE_AMF_TABLES].sort());
  });

  it("each table's currentDbWrite matches the committed policy snapshot (drift guard)", () => {
    for (const m of MONEY_TABLES) {
      if ((G2_DELETE_DENIED_TABLES as string[]).includes(m.table)) {
        // B2.3.2 (0054): DELETE denied. invoice writes stay can_see (UPDATE mirror deferred);
        // payment writes mirrored in 0057 (INSERT money_phase, UPDATE can_see_amf).
        const cmds = POLICIES.filter((p) => p.table === m.table).map((p) => p.cmd).sort();
        expect(cmds).toEqual(["INSERT", "SELECT", "UPDATE"]);
        const upd = POLICIES.find((p) => p.table === m.table && p.cmd === "UPDATE")!;
        expect(classifyQual(upd.qual!)).toBe(m.currentDbWrite);
        if (m.table === "invoice") expect(upd.qual).not.toContain("auth_role"); // deferred pin (owner D1)
        continue;
      }
      if ((G2_PHASE_GATED_TABLES as string[]).includes(m.table)) {
        // B2.3.3 (0055): verb policies with office + auth_can_edit_money
        const cmds = POLICIES.filter((p) => p.table === m.table).map((p) => p.cmd).sort();
        expect(cmds).toEqual(["DELETE", "INSERT", "SELECT", "UPDATE"]);
        const upd = POLICIES.find((p) => p.table === m.table && p.cmd === "UPDATE")!;
        expect(classifyQual(upd.qual!)).toBe(m.currentDbWrite); // "money_phase"
        continue;
      }
      if ((G2_GC_DELETE_AMF_TABLES as string[]).includes(m.table)) {
        // B2.3.4.3a (0056): split writes — INSERT/UPDATE keep can_see, DELETE is AMF-gated
        const cmds = POLICIES.filter((p) => p.table === m.table).map((p) => p.cmd).sort();
        expect(cmds).toEqual(["DELETE", "INSERT", "SELECT", "UPDATE"]);
        const upd = POLICIES.find((p) => p.table === m.table && p.cmd === "UPDATE")!;
        const delP = POLICIES.find((p) => p.table === m.table && p.cmd === "DELETE")!;
        expect(classifyQual(upd.qual!)).toBe(m.currentDbWrite); // "can_see" — D5 unchanged
        expect(classifyQual(delP.qual!)).toBe("can_see_amf");
        continue;
      }
      const write = POLICIES.find((p) => p.table === m.table && p.cmd === "ALL")!;
      expect(classifyQual(write.qual!)).toBe(m.currentDbWrite);
      expect(write.qual).not.toContain("auth_role"); // still no role gate — until an approved migration
    }
  });
});

describe("B2.3.1 §E2 — slice discipline: only implemented slices have real migrations", () => {
  it("B2.3.1 created no migration; unimplemented slices stay 'not created'; B2.3.2 = 0054 staging-only", () => {
    expect(B2_3_1_MIGRATIONS).toEqual([]);
    for (const [name, s] of Object.entries(FUTURE_SLICES)) {
      if (s.implemented) {
        expect(["B2.3.2", "B2.3.3", "B2.3.4.1", "B2.3.4.2", "B2.3.4.3a", "B2.3.4.3b", "B2.3.4.3c"]).toContain(name); // the only implemented slices
        expect(s.approved).toBe(true);
        if (name === "B2.3.4.1") {
          expect(s.migration).toContain("spec/tests freeze"); // decision freeze — no migration by design
        } else if (name === "B2.3.4.2") {
          expect(s.migration).toContain("app-action guards"); // app layer — no migration by design (D6)
        } else {
          expect(s.migration).toContain({ "B2.3.2": "0054", "B2.3.3": "0055", "B2.3.4.3a": "0056", "B2.3.4.3b": "0057", "B2.3.4.3c": "0058" }[name]!);
          expect(s.migration).toContain("staging");
        }
      } else {
        expect(s.migration).toContain("not created");
      }
    }
    // B2.3.3 covers exactly the two approved tables — segment stays excluded (§5a)
    expect(FUTURE_SLICES["B2.3.3"].tables.sort()).toEqual(["reservation_commission", "reservation_cost"]);
    // B2.3.4 sequence pinned (D6/D7): 4.2 app guards DONE; 4.3a guide_cash DONE;
    // 4.3b payment and 4.3c invoice-INSERT still future; invoice UPDATE mirror DEFERRED (D1)
    expect(FUTURE_SLICES["B2.3.4.2"].implemented).toBe(true);
    expect(FUTURE_SLICES["B2.3.4.3a"].implemented).toBe(true);
    expect(FUTURE_SLICES["B2.3.4.3a"].tables).toEqual(["guide_cash"]);
    expect(FUTURE_SLICES["B2.3.4.3b"].implemented).toBe(true);
    expect(FUTURE_SLICES["B2.3.4.3b"].tables).toEqual(["payment"]);
    expect(FUTURE_SLICES["B2.3.4.3c"].implemented).toBe(true);
    expect(FUTURE_SLICES["B2.3.4.3c"].tables).toEqual(["invoice"]);
    expect(FUTURE_SLICES["B2.3.4.3c"].migration).toContain("invoice_insert"); // INSERT-only mirror — UPDATE stays deferred per D1
  });
});

describe("B2.3.1 §E3 — calculation freeze (authorization-only)", () => {
  it("the spec declares the permanent calculation hard rule and stays authorization-only", () => {
    expect(CALCULATION_FREEZE).toContain("authorization-only");
    expect(OUT_OF_SCOPE.join(" ")).toContain("any calculation logic");
    // target rules vocabulary contains no calculation concepts — only auth outcomes
    for (const m of MONEY_TABLES)
      for (const rule of Object.values(m.target))
        expect(["office_scope_any_role", "phase_gated", "amf_only", "deny_all", "keep_current", "owner_gated_tbd"]).toContain(rule);
  });
});

describe("B2.3.1 §E4 — deny-DELETE slice (Q3) is isolated to payment + invoice", () => {
  it("B2.3.2 covers exactly invoice+payment; DELETE target deny_all; app has no delete path", () => {
    expect(FUTURE_SLICES["B2.3.2"].tables.sort()).toEqual(["invoice", "payment"]);
    expect(FUTURE_SLICES["B2.3.2"].approved).toBe(true);
    for (const t of ["payment", "invoice"]) {
      expect(spec(t).target.DELETE).toBe("deny_all");
      expect(spec(t).appDeletePath).toBe(false); // void/cancel are UPDATEs/RPC — never delete
    }
    // no other table targets deny_all
    for (const m of MONEY_TABLES)
      if (!["payment", "invoice"].includes(m.table)) expect(m.target.DELETE).not.toBe("deny_all");
  });
});

describe("B2.3.4.1 — F1 targets DECIDED (D1–D5) and frozen; NOT enforced yet (D6/D7)", () => {
  it("D1/D4 payment: INSERT phase-gated, UPDATE/void AMF-only, DELETE stays denied", () => {
    expect(spec("payment").ownerGated).toBe(false);
    expect(spec("payment").target).toEqual({ INSERT: "phase_gated", UPDATE: "amf_only", DELETE: "deny_all" });
  });

  it("D2/D3 invoice: create/draft-update/status/cancel AMF-only, DELETE stays denied", () => {
    expect(spec("invoice").ownerGated).toBe(false);
    expect(spec("invoice").target).toEqual({ INSERT: "amf_only", UPDATE: "amf_only", DELETE: "deny_all" });
  });

  it("D5 guide_cash: operational — INSERT/UPDATE keep current own-office behavior, DELETE AMF-only", () => {
    expect(spec("guide_cash").ownerGated).toBe(false);
    expect(spec("guide_cash").sensitivity).toBe("operational");
    expect(spec("guide_cash").target).toEqual({ INSERT: "keep_current", UPDATE: "keep_current", DELETE: "amf_only" });
  });

  it("APP-enforced (B2.3.4.2), RLS mirror pending: DB policies still show pre-B2.3.4 predicates", () => {
    expect(F1_APP_ENFORCED_RLS_PENDING).toBe(true);
    for (const t of ["payment", "invoice", "guide_cash"]) {
      expect(spec(t).appGate).toBe("b2342_guards"); // server-action guards live (moneyGuards)
    }
    // invoice: INSERT mirrored (0058, AMF); UPDATE deliberately broad (deferred, D1); no DELETE
    {
      const rows = POLICIES.filter((p) => p.table === "invoice");
      expect(rows.map((p) => p.cmd).sort()).toEqual(["INSERT", "SELECT", "UPDATE"]);
      expect(classifyQual(rows.find((p) => p.cmd === "INSERT")!.withCheck!)).toBe("can_see_amf");
      const invUpd = rows.find((p) => p.cmd === "UPDATE")!;
      expect(invUpd.qual).not.toContain("auth_role");           // deferred pin — sync flow must keep working
      expect(invUpd.qual).not.toContain("auth_can_edit_money");
    }
    // payment: RLS mirror DONE (0057) — INSERT money_phase (resolved reservation), UPDATE AMF
    const payIns = POLICIES.find((p) => p.table === "payment" && p.cmd === "INSERT")!;
    const payUpd = POLICIES.find((p) => p.table === "payment" && p.cmd === "UPDATE")!;
    expect(classifyQual(payIns.withCheck!)).toBe("money_phase");
    expect(classifyQual(payUpd.qual!)).toBe("can_see_amf");
    // guide_cash: DELETE mirror is DONE (0056, class can_see_amf); INSERT/UPDATE stay can_see
    const gcDel = POLICIES.find((p) => p.table === "guide_cash" && p.cmd === "DELETE")!;
    expect(classifyQual(gcDel.qual!)).toBe("can_see_amf");
    expect(POLICIES.find((p) => p.table === "guide_cash" && p.cmd === "ALL")).toBeUndefined();
  });
});

describe("B2.3.1 §E7/§E8 — unchanged tables and the segment caution (Q6)", () => {
  it("optional_tour and reservation_hold are keep_current everywhere", () => {
    for (const t of ["optional_tour", "reservation_hold"]) {
      expect(spec(t).futureSlice).toBe("keep");
      for (const rule of Object.values(spec(t).target)) expect(rule).toBe("keep_current");
    }
  });

  it("reservation_segment is flagged: table-level RLS may hit non-money operational edits — STOP-and-ask", () => {
    const s = spec("reservation_segment");
    expect(s.cautionNonMoneyEdits).toBe(true);
    expect(s.ownerGated).toBe(true);
    expect(s.currentDbWrite).toBe("can_see_hybrid"); // hybrid predicate must not be disturbed blindly
  });
});

describe("B2.3.1 §E9 — invoice numbering / protected machinery out of scope", () => {
  it("0038 numbering, 0037 lock, 0036 audit, 0039 RPCs are pinned out of scope", () => {
    const joined = OUT_OF_SCOPE.join(" ");
    for (const marker of ["0038", "0037", "0036", "0039", "invoice_counter"]) expect(joined).toContain(marker);
  });
});

describe("B2.3.1 §C — phase semantics parity groundwork (pin TS truth for the future SQL mirror)", () => {
  it("TOUR_STARTED_STATUSES matches phase.ts behavior status-by-status", () => {
    for (const s of TOUR_STARTED_STATUSES) expect(tourStarted(s, "2099-01-01", "2026-07-02")).toBe(true);
    for (const s of ["option", "confirmed", "cancelled"]) expect(tourStarted(s, "2099-01-01", "2026-07-02")).toBe(false);
  });

  it("every parity fixture matches TS tourStarted (the future SQL helper must reproduce ALL of these)", () => {
    expect(PHASE_PARITY_FIXTURES.length).toBeGreaterThanOrEqual(8);
    expect(PHASE_PARITY_FIXTURES.some((f) => f.startDate === f.today)).toBe(true); // boundary/timezone case present
    for (const f of PHASE_PARITY_FIXTURES)
      expect(tourStarted(f.status, f.startDate, f.today)).toBe(f.started);
  });

  it("canEditMoney derived from the fixtures: pre-start any role; post-start POST_START_ROLES only (Q1)", () => {
    for (const f of PHASE_PARITY_FIXTURES) {
      for (const role of ALL_ROLES) {
        const expected = f.started ? (POST_START_ROLES as readonly string[]).includes(role) : true;
        expect(canEditMoney(role, f.status, f.startDate, f.today)).toBe(expected);
      }
    }
  });
});
