// F1 — officeScope tests: scope kinds, the full 72-row role matrix, accessible sets,
// tree traversal edge cases (missing root / cross-tenant / malformed cycle / no-mutation),
// and MECHANICAL TS↔SQL parity pins against supabase/tests/f1_office_tree_matrix.sql.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  officeScopeKind, officeSubtreeIds, isOfficeInTree, accessibleOfficeIds,
  canAccessOffice, canManageOffice, OFFICE_TREE_MAX_DEPTH, type OfficeNode,
} from "./officeScope";
import {
  F1_TENANT_1, F1_TENANT_2, F1_OFFICE_IDS, F1_OFFICES, F1_USERS, F1_MATRIX, F1_ACCESSIBLE,
  type F1OfficeCode,
} from "./officeScopeFixtures";

const codeOf = (id: string): F1OfficeCode => {
  const hit = (Object.keys(F1_OFFICE_IDS) as F1OfficeCode[]).find((c) => F1_OFFICE_IDS[c] === id);
  if (!hit) throw new Error(`unknown office id ${id}`);
  return hit;
};

describe("F1 officeScope — role → scope kind (single canonical mapping)", () => {
  it("admin→global; master/finance/supervisor→office_tree; regular→exact_office; else none", () => {
    expect(officeScopeKind("admin")).toBe("global");
    expect(officeScopeKind("master")).toBe("office_tree");
    expect(officeScopeKind("finance")).toBe("office_tree");
    expect(officeScopeKind("supervisor")).toBe("office_tree");
    expect(officeScopeKind("regular")).toBe("exact_office");
    expect(officeScopeKind("ghost")).toBe("none");
    expect(officeScopeKind(null)).toBe("none");
    expect(officeScopeKind(undefined)).toBe("none");
    expect(officeScopeKind("")).toBe("none");
  });
});

describe("F1 officeScope — 72-row access/manage matrix (same rows as the SQL suite)", () => {
  it("has exactly 9 users x 8 offices = 72 rows", () => {
    expect(F1_MATRIX.length).toBe(72);
    expect(Object.keys(F1_USERS).length).toBe(9);
    expect(F1_OFFICES.length).toBe(8);
  });

  it.each(F1_MATRIX)("$user vs $target → see=$see manage=$manage", ({ user, target, see, manage }) => {
    const u = F1_USERS[user];
    expect(canAccessOffice(u, F1_OFFICES, F1_OFFICE_IDS[target])).toBe(see);
    expect(canManageOffice(u, F1_OFFICES, F1_OFFICE_IDS[target])).toBe(manage);
  });

  it("accessible sets match the SQL expectations for all 9 users", () => {
    for (const [label, expected] of Object.entries(F1_ACCESSIBLE)) {
      const codes = accessibleOfficeIds(F1_USERS[label], F1_OFFICES).map(codeOf).sort();
      expect(codes, label).toEqual([...expected]);
    }
  });

  it("admin works with a NULL office (global without a fake office id)", () => {
    expect(F1_USERS.admin.officeId).toBeNull();
    expect(accessibleOfficeIds(F1_USERS.admin, F1_OFFICES).length).toBe(6);
  });

  it("unknown role gets no access even to its own assigned office", () => {
    const ghost = { role: "ghost", tenantId: F1_TENANT_1, officeId: F1_OFFICE_IDS.F1A1 };
    expect(canAccessOffice(ghost, F1_OFFICES, F1_OFFICE_IDS.F1A1)).toBe(false);
    expect(canManageOffice(ghost, F1_OFFICES, F1_OFFICE_IDS.F1A1)).toBe(false);
    expect(accessibleOfficeIds(ghost, F1_OFFICES)).toEqual([]);
  });
});

describe("F1 officeScope — traversal edge cases", () => {
  it("subtree = root + descendants, breadth-first, deterministic", () => {
    expect(officeSubtreeIds(F1_OFFICES, F1_OFFICE_IDS.F1RA))
      .toEqual([F1_OFFICE_IDS.F1RA, F1_OFFICE_IDS.F1A1, F1_OFFICE_IDS.F1A2, F1_OFFICE_IDS.F1A1A]);
    expect(isOfficeInTree(F1_OFFICES, F1_OFFICE_IDS.F1RA, F1_OFFICE_IDS.F1A1A)).toBe(true);
    expect(isOfficeInTree(F1_OFFICES, F1_OFFICE_IDS.F1A1, F1_OFFICE_IDS.F1RA)).toBe(false);
  });

  it("missing root → empty; cross-tenant child never joins the tree", () => {
    expect(officeSubtreeIds(F1_OFFICES, "00000000-0000-4000-8000-00000000dead")).toEqual([]);
    const withAlienChild: OfficeNode[] = [...F1_OFFICES,
      { id: "a1ee0000-0000-4000-8000-000000000001", tenantId: F1_TENANT_2, parentOfficeId: F1_OFFICE_IDS.F1RA }];
    expect(officeSubtreeIds(withAlienChild, F1_OFFICE_IDS.F1RA))
      .toEqual([F1_OFFICE_IDS.F1RA, F1_OFFICE_IDS.F1A1, F1_OFFICE_IDS.F1A2, F1_OFFICE_IDS.F1A1A]);
  });

  it("malformed cycle terminates with a finite set (mirrors the SQL malformed-data guard)", () => {
    const m1 = "0f000000-0000-4000-8000-0000000000e1";
    const m2 = "0f000000-0000-4000-8000-0000000000e2";
    const malformed: OfficeNode[] = [
      { id: m1, tenantId: F1_TENANT_1, parentOfficeId: m2 },
      { id: m2, tenantId: F1_TENANT_1, parentOfficeId: m1 },
    ];
    expect(officeSubtreeIds(malformed, m1)).toEqual([m1, m2]);
    expect(OFFICE_TREE_MAX_DEPTH).toBe(64);
  });

  it("does not mutate its inputs (deep-frozen graph; byte-identical before/after)", () => {
    const offices = F1_OFFICES.map((o) => Object.freeze({ ...o }));
    const frozen = Object.freeze(offices);
    const before = JSON.stringify(frozen);
    expect(() => officeSubtreeIds(frozen, F1_OFFICE_IDS.F1RA)).not.toThrow();
    expect(() => accessibleOfficeIds(F1_USERS.master_ra, frozen)).not.toThrow();
    expect(JSON.stringify(frozen)).toBe(before);
  });
});

describe("F1 officeScope — SQL parity pins (supabase/tests/f1_office_tree_matrix.sql)", () => {
  const sql = readFileSync(join(process.cwd(), "supabase", "tests", "f1_office_tree_matrix.sql"), "utf8");

  it("every one of the 72 TS matrix rows appears VERBATIM in the SQL VALUES matrix", () => {
    for (const { user, target, see, manage } of F1_MATRIX) {
      expect(sql, `${user}/${target}`).toContain(`('${user}','${target}',${see},${manage})`);
    }
  });

  it("every fixture user uid is bound to the same label in the SQL suite", () => {
    for (const [label, u] of Object.entries(F1_USERS)) {
      expect(sql, label).toContain(`('${label}','${u.uid}'::uuid)`);
    }
  });

  it("every office row (id, tenant, code, parent) matches the SQL fixture line", () => {
    const lines = sql.split("\n");
    for (const o of F1_OFFICES) {
      const code = codeOf(o.id);
      const line = lines.find((l) => l.includes(`,'${code}','`));
      expect(line, code).toBeTruthy();
      expect(line!, `${code} id`).toContain(`('${o.id}'`);
      expect(line!, `${code} tenant`).toContain(`,'${o.tenantId}',`);
      if (o.parentOfficeId === null) expect(line!, `${code} root`).toContain(",null)");
      else expect(line!, `${code} parent`).toContain(`,'${o.parentOfficeId}')`);
    }
  });

  it("the SQL accessible-set assertions use the same expected code arrays", () => {
    for (const [label, expected] of Object.entries(F1_ACCESSIBLE)) {
      const arr = expected.length === 0
        ? "'{}'::text[]"
        : `array[${expected.map((c) => `'${c}'`).join(",")}]`;
      expect(sql, label).toContain(arr);
    }
  });

  it("the SQL suite stays disposable-only: single transaction, rolled back", () => {
    expect(sql).toContain("LOCAL DISPOSABLE DB ONLY");
    expect(sql.trimEnd().split("\n").filter((l) => l.startsWith("rollback")).length).toBe(1);
    expect(sql).not.toMatch(/^\s*commit\s*;\s*$/m);
  });
});
