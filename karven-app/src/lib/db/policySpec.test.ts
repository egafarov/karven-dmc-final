/**
 * P1-B2.1 — structural tests over the checked-in RLS policy snapshot.
 * Pure unit tests: no DB, no staging, no production. They pin today's live
 * policy structure and risk flags so that a policy disappearing or a known
 * risk changing class cannot go unnoticed — B2.2+ must update the spec
 * (and these expectations) deliberately.
 */
import { describe, it, expect } from "vitest";
import {
  POLICIES, DENY_ALL_TABLES, EXPECTED_RLS_TABLES, HELPERS, classifyQual,
  G1_PRE_0032_TABLES, HARMONIZED_G1_TABLES, G2_MONEY_WRITE_NO_ROLE_GATE, G2_HYBRID_WRITE_TABLES, G2_DELETE_DENIED_TABLES, G2_PHASE_GATED_TABLES, G2_GC_DELETE_AMF_TABLES,
  G3_TENANT_WIDE_AUDIT, G4_SHARED_CATALOGUES, TENANT_WIDE_SETTINGS,
  G5_TENANT_WIDE_BLACKOUT, CORE_SUBTREE_EXPECTATIONS,
  HOTEL_CATALOGUE_WRITE_TABLES,
} from "./policySpec";

const byTable = (t: string) => POLICIES.filter((p) => p.table === t);
const selectOf = (t: string) => byTable(t).find((p) => p.cmd === "SELECT");
const writeOf = (t: string) => byTable(t).find((p) => p.cmd === "ALL");

describe("B2.1 snapshot integrity", () => {
  it("has the exact live shape: 101 policies over 47 tables + 2 deny-all = 49 RLS tables", () => {
    expect(POLICIES.length).toBe(101); // 93 + 0054 (+2) + 0055 (+4) + 0056 guide_cash split (+2)
    expect(new Set(POLICIES.map((p) => p.table)).size).toBe(47);
    expect(EXPECTED_RLS_TABLES.length).toBe(49); // 48 + partner_invoice_counter (0060, deny-all)
  });

  it("every expected public table is represented (policies or documented deny-all)", () => {
    const covered = new Set([...POLICIES.map((p) => p.table), ...DENY_ALL_TABLES]);
    for (const t of EXPECTED_RLS_TABLES) expect(covered.has(t)).toBe(true);
    // and the app's core tables are all present by name
    for (const t of ["reservation", "quotation", "invoice", "payment", "reservation_cost",
      "reservation_commission", "guide_cash", "traveler", "partner", "supplier",
      "hotel_rate", "profile", "office", "tenant", "tenant_settings", "brand",
      "audit_log", "blackout", "reservation_note"]) {
      expect(EXPECTED_RLS_TABLES).toContain(t);
    }
  });

  it("no duplicate (table, policy) pairs; USING/WITH CHECK follow command semantics", () => {
    const keys = POLICIES.map((p) => `${p.table}|${p.policy}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const p of POLICIES) {
      if (p.cmd === "ALL") expect(p.withCheck).toBe(p.qual); // write policies mirror USING
      if (p.cmd === "SELECT" || p.cmd === "DELETE") expect(p.withCheck).toBeNull();
      if (p.cmd === "INSERT") { expect(p.qual).toBeNull(); expect(p.withCheck).toBeTruthy(); }
    }
  });

  it("every policy predicate is tenant-anchored or identity-anchored", () => {
    for (const p of POLICIES) {
      const q = p.qual ?? p.withCheck ?? "";
      expect(q.includes("auth_tenant_id") || q.includes("auth.uid()")).toBe(true);
    }
  });
});

describe("deny-all + helpers", () => {
  it("numbering counters remain deny-all (RLS on, zero policies)", () => {
    expect(DENY_ALL_TABLES).toEqual(["invoice_counter", "partner_invoice_counter"]);
    expect(byTable("invoice_counter").length).toBe(0);
    expect(byTable("partner_invoice_counter").length).toBe(0);
    expect(HELPERS.next_invoice_number).toContain("invoice_counter");
    // P2.1C (0060): partner numbering pins — per tenant+partner, no annual reset, send guard
    expect(HELPERS.next_partner_invoice_number).toContain("partner_invoice_counter");
    expect(HELPERS.next_partner_invoice_number).toContain("NO annual reset");
    expect(HELPERS.block_generic_invoice_send).toContain("INV-%");
  });

  it("subtree helpers are documented with the confirmed AM-under-GE semantics (D4)", () => {
    expect(HELPERS.auth_can_see_office).toContain("GE sees GE+AM, never AZ");
    expect(HELPERS.auth_can_manage_office).toContain("minus finance");
  });
});

describe("core 0032/0033 families stay on subtree helpers", () => {
  it.each(CORE_SUBTREE_EXPECTATIONS)("$table: select=$select write=$write", ({ table, select, write }) => {
    expect(classifyQual(selectOf(table)!.qual!)).toBe(select);
    if (write) expect(classifyQual(writeOf(table)!.qual!)).toBe(write);
  });
});

describe("G1 — harmonized by migration 0053 (B2.2, owner Q1–Q7)", () => {
  it("NO table remains on the pre-0032 rule (regression guard)", () => {
    const derived = POLICIES
      .filter((p) => p.cmd === "SELECT" && p.qual && classifyQual(p.qual) === "pre_0032")
      .map((p) => p.table).sort();
    expect(derived).toEqual(G1_PRE_0032_TABLES);
    expect(G1_PRE_0032_TABLES).toEqual([]);
  });

  it("the 10 harmonized tables keep can_see (SELECT); six keep plain can_manage and the four hotel catalogue tables gained 0083's role gate", () => {
    expect(HARMONIZED_G1_TABLES.length).toBe(10);
    const hotel = [...HOTEL_CATALOGUE_WRITE_TABLES] as string[];
    expect(HARMONIZED_G1_TABLES.filter((t) => hotel.includes(t)).length, "all four are inside the ten").toBe(4);
    for (const t of HARMONIZED_G1_TABLES) {
      expect(classifyQual(selectOf(t)!.qual!)).toBe("can_see");
      expect(writeOf(t)!.withCheck).toBe(writeOf(t)!.qual);
      // reads were never widened by 0083 — no role list on ANY of the ten SELECT predicates
      expect(selectOf(t)!.qual).not.toContain("'finance'::text");
      if (hotel.includes(t)) {
        // 0083: office scope KEPT, role term ADDED. These four are no longer plain can_manage.
        expect(classifyQual(writeOf(t)!.qual!)).toBe("can_manage_hotel_role");
        expect(writeOf(t)!.qual).toContain("private.auth_can_manage_office(office_id)");
        expect(writeOf(t)!.qual).toContain("'supervisor'::text");
        expect(writeOf(t)!.qual).not.toContain("'finance'::text");
      } else {
        expect(classifyQual(writeOf(t)!.qual!)).toBe("can_manage");
        // no role list left inside the predicates — subtree helpers only
        expect(writeOf(t)!.qual).not.toContain("'master'::text");
      }
    }
  });
});

describe("G2 — money writes have no DB role gate (app canEditMoney is the only gate)", () => {
  it("the derived no-role-gate money-write set matches the pinned G2 list exactly", () => {
    const derived = POLICIES
      .filter((p) => p.cmd === "ALL" && p.qual && classifyQual(p.qual) === "can_see")
      .map((p) => p.table).sort();
    expect(derived).toEqual(G2_MONEY_WRITE_NO_ROLE_GATE);
  });

  it("G2 write predicates contain no role gate", () => {
    for (const t of [...G2_MONEY_WRITE_NO_ROLE_GATE, ...G2_HYBRID_WRITE_TABLES]) {
      expect(writeOf(t)!.qual).not.toContain("auth_role");
    }
    expect(classifyQual(writeOf("reservation_segment")!.qual!)).toBe("can_see_hybrid");
  });

  // B2.3.2 (0054) — deny DELETE on payment/invoice; 0057 mirrors payment writes
  it("payment/invoice: DELETE denied; invoice writes stay can_see (UPDATE mirror deferred); payment mirrored (0057)", () => {
    expect(G2_DELETE_DENIED_TABLES).toEqual(["invoice", "payment"]);
    for (const t of G2_DELETE_DENIED_TABLES) {
      const rows = byTable(t);
      expect(rows.map((p) => p.cmd).sort()).toEqual(["INSERT", "SELECT", "UPDATE"]); // no ALL, no DELETE
      expect(rows.find((p) => p.cmd === "INSERT")!.qual).toBeNull();
      const updP = rows.find((p) => p.cmd === "UPDATE")!;
      expect(updP.withCheck).toBe(updP.qual); // WITH CHECK mirrors USING
    }
    // invoice: 0058 — INSERT AMF-only; UPDATE residual-gap pin (DEFERRED — syncInvoicePaidStatus, owner D1)
    const invIns = byTable("invoice").find((p) => p.cmd === "INSERT")!;
    const invUpd = byTable("invoice").find((p) => p.cmd === "UPDATE")!;
    expect(classifyQual(invIns.withCheck!)).toBe("can_see_amf");
    for (const r of ["admin", "master", "finance"]) expect(invIns.withCheck).toContain(`'${r}'::text`);
    expect(classifyQual(invUpd.qual!)).toBe("can_see");
    expect(invUpd.qual).not.toContain("auth_role"); // MUST stay broad until a derived-status design
    // payment: 0057 mirror — INSERT phase-gated on resolved reservation; UPDATE/void AMF-only
    const payIns = byTable("payment").find((p) => p.cmd === "INSERT")!;
    const payUpd = byTable("payment").find((p) => p.cmd === "UPDATE")!;
    expect(classifyQual(payIns.withCheck!)).toBe("money_phase");
    expect(payIns.withCheck).toContain("COALESCE(reservation_id"); // null-safe resolve via invoice
    expect(payIns.withCheck).toContain("IS NOT NULL");             // unresolvable inserts denied
    expect(classifyQual(payUpd.qual!)).toBe("can_see_amf");
    for (const r of ["admin", "master", "finance"]) expect(payUpd.qual).toContain(`'${r}'::text`);
  });

  // B2.3.3 (0055) — phase-aware gate on cost/commission; SELECT untouched
  it("reservation_cost/commission: verb policies use office AND auth_can_edit_money; SELECT stays can_see", () => {
    expect(G2_PHASE_GATED_TABLES).toEqual(["reservation_commission", "reservation_cost"]);
    for (const t of G2_PHASE_GATED_TABLES) {
      const rows = byTable(t);
      expect(rows.map((p) => p.cmd).sort()).toEqual(["DELETE", "INSERT", "SELECT", "UPDATE"]); // no ALL
      expect(classifyQual(selectOf(t)!.qual!)).toBe("can_see"); // reads unchanged
      const insP = rows.find((p) => p.cmd === "INSERT")!;
      const updP = rows.find((p) => p.cmd === "UPDATE")!;
      const delP = rows.find((p) => p.cmd === "DELETE")!;
      expect(classifyQual(insP.withCheck!)).toBe("money_phase");
      expect(classifyQual(updP.qual!)).toBe("money_phase");
      expect(updP.withCheck).toBe(updP.qual);
      expect(classifyQual(delP.qual!)).toBe("money_phase");
      expect(delP.withCheck).toBeNull();
      // both office scope and phase authorization must be present in every write predicate
      for (const q of [insP.withCheck!, updP.qual!, delP.qual!]) {
        expect(q).toContain("auth_can_see_office");
        expect(q).toContain("auth_can_edit_money(reservation_id)");
      }
    }
  });

  // B2.3.4.3a (0056) — guide_cash: operational INSERT/UPDATE preserved; DELETE = AMF only
  it("guide_cash: INSERT/UPDATE keep plain can_see; DELETE requires admin/master/finance", () => {
    expect(G2_GC_DELETE_AMF_TABLES).toEqual(["guide_cash"]);
    const rows = byTable("guide_cash");
    expect(rows.map((p) => p.cmd).sort()).toEqual(["DELETE", "INSERT", "SELECT", "UPDATE"]); // no ALL
    expect(classifyQual(selectOf("guide_cash")!.qual!)).toBe("can_see");
    const insP = rows.find((p) => p.cmd === "INSERT")!;
    const updP = rows.find((p) => p.cmd === "UPDATE")!;
    const delP = rows.find((p) => p.cmd === "DELETE")!;
    expect(classifyQual(insP.withCheck!)).toBe("can_see");    // D5: unchanged operational insert
    expect(classifyQual(updP.qual!)).toBe("can_see");         // D5: unchanged operational update
    expect(updP.withCheck).toBe(updP.qual);
    expect(classifyQual(delP.qual!)).toBe("can_see_amf");     // AMF gate
    for (const r of ["admin", "master", "finance"]) expect(delP.qual).toContain(`'${r}'::text`);
    expect(delP.qual).not.toContain("'supervisor'::text");
    expect(delP.withCheck).toBeNull();
  });
});

describe("G3 — audit_log (unchanged in B2.1 per D11)", () => {
  it("is SELECT-only for admin/master/finance, tenant-wide, no office scoping", () => {
    const rows = byTable("audit_log");
    expect(rows.length).toBe(1);
    expect(rows[0].cmd).toBe("SELECT");
    expect(rows[0].qual).toContain("'finance'::text");
    expect(rows[0].qual).not.toContain("office_id");
    expect(G3_TENANT_WIDE_AUDIT).toEqual(["audit_log"]);
  });
});

describe("G4/G5 — tenant-wide by design (D11): shared catalogues, settings, blackout", () => {
  it("the derived tenant-wide SELECT set is exactly catalogues + settings + blackout", () => {
    const derived = POLICIES
      .filter((p) => p.cmd === "SELECT" && p.qual &&
        ["tenant_only", "tenant_only_via_parent"].includes(classifyQual(p.qual)))
      .map((p) => p.table).sort();
    expect(derived).toEqual(
      [...G4_SHARED_CATALOGUES, ...TENANT_WIDE_SETTINGS, ...G5_TENANT_WIDE_BLACKOUT].sort(),
    );
  });

  it("catalogue/blackout writes stay role-gated (supervisor included), settings writes admin/master; office is Admin-only (F1)", () => {
    for (const t of [...G4_SHARED_CATALOGUES, ...G5_TENANT_WIDE_BLACKOUT]) {
      const w = writeOf(t);
      if (!w) continue; // none currently — every catalogue has a write policy
      expect(w.qual).toContain("'supervisor'::text");
    }
    for (const t of ["brand", "tenant_settings"]) {
      expect(writeOf(t)!.qual).toContain("'master'::text");
      expect(writeOf(t)!.qual).not.toContain("'supervisor'::text");
    }
    // F1 (0066, INF-003): org structure is Admin-only — master/supervisor can no longer write offices
    expect(writeOf("office")!.qual).toContain("'admin'::text");
    expect(writeOf("office")!.qual).not.toContain("'master'::text");
    expect(writeOf("office")!.qual).not.toContain("'supervisor'::text");
    expect(writeOf("tenant")).toBeUndefined(); // tenant table is read-only to clients
  });
});

describe("identity-anchored specials (profile, reservation_note)", () => {
  it("profile: self-or-managers SELECT; self-only UPDATE (columns limited to full_name by 0011 grants)", () => {
    expect(classifyQual(selectOf("profile")!.qual!)).toBe("custom_identity");
    const upd = byTable("profile").find((p) => p.cmd === "UPDATE")!;
    expect(upd.qual).toBe("(id = auth.uid())");
  });

  it("reservation_note keeps the 3-policy visibility design (select/insert/delete)", () => {
    const cmds = byTable("reservation_note").map((p) => p.cmd).sort();
    expect(cmds).toEqual(["DELETE", "INSERT", "SELECT"]);
    expect(selectOf("reservation_note")!.qual).toContain("'shared'::text");
    expect(byTable("reservation_note").find((p) => p.cmd === "INSERT")!.withCheck)
      .toContain("(office_id = private.auth_office_id())");
  });
});
