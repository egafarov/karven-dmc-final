// F1 — shared TS↔SQL office-scope fixtures. THE SAME graph, users and 72-row expectation matrix
// as supabase/tests/f1_office_tree_matrix.sql. officeScope.test.ts (a) runs the TS layer against
// this matrix and (b) string-pins every row into the SQL file so the two sides cannot drift.
// Graph — tenant 1: Root A ├─ Child A1 ─ Grandchild A1a ├─ Child A2; Root B ─ Child B1.
//         tenant 2: Root C ─ Child C1.
import type { OfficeNode, OfficeScopeUser } from "./officeScope";

export const F1_TENANT_1 = "f1a00000-0000-4000-8000-0000000000f1";
export const F1_TENANT_2 = "f1a00000-0000-4000-8000-0000000000f2";

export const F1_OFFICE_IDS = {
  F1RA: "f10f0000-0000-4000-8000-0000000000aa",
  F1A1: "f10f0000-0000-4000-8000-0000000000a1",
  F1A1A: "f10f0000-0000-4000-8000-00000000a1a0",
  F1A2: "f10f0000-0000-4000-8000-0000000000a2",
  F1RB: "f10f0000-0000-4000-8000-0000000000bb",
  F1B1: "f10f0000-0000-4000-8000-0000000000b1",
  F1RC: "f10f0000-0000-4000-8000-0000000000cc",
  F1C1: "f10f0000-0000-4000-8000-0000000000c1",
} as const;
export type F1OfficeCode = keyof typeof F1_OFFICE_IDS;

export const F1_OFFICES: readonly OfficeNode[] = [
  { id: F1_OFFICE_IDS.F1RA, tenantId: F1_TENANT_1, parentOfficeId: null },
  { id: F1_OFFICE_IDS.F1A1, tenantId: F1_TENANT_1, parentOfficeId: F1_OFFICE_IDS.F1RA },
  { id: F1_OFFICE_IDS.F1A1A, tenantId: F1_TENANT_1, parentOfficeId: F1_OFFICE_IDS.F1A1 },
  { id: F1_OFFICE_IDS.F1A2, tenantId: F1_TENANT_1, parentOfficeId: F1_OFFICE_IDS.F1RA },
  { id: F1_OFFICE_IDS.F1RB, tenantId: F1_TENANT_1, parentOfficeId: null },
  { id: F1_OFFICE_IDS.F1B1, tenantId: F1_TENANT_1, parentOfficeId: F1_OFFICE_IDS.F1RB },
  { id: F1_OFFICE_IDS.F1RC, tenantId: F1_TENANT_2, parentOfficeId: null },
  { id: F1_OFFICE_IDS.F1C1, tenantId: F1_TENANT_2, parentOfficeId: F1_OFFICE_IDS.F1RC },
];

export const F1_USERS: Record<string, OfficeScopeUser & { readonly uid: string }> = {
  admin:         { uid: "f1000000-0000-4000-8000-000000000001", role: "admin",      tenantId: F1_TENANT_1, officeId: null },
  master_ra:     { uid: "f1000000-0000-4000-8000-000000000002", role: "master",     tenantId: F1_TENANT_1, officeId: F1_OFFICE_IDS.F1RA },
  master_a1:     { uid: "f1000000-0000-4000-8000-000000000003", role: "master",     tenantId: F1_TENANT_1, officeId: F1_OFFICE_IDS.F1A1 },
  finance_a1:    { uid: "f1000000-0000-4000-8000-000000000004", role: "finance",    tenantId: F1_TENANT_1, officeId: F1_OFFICE_IDS.F1A1 },
  supervisor_a1: { uid: "f1000000-0000-4000-8000-000000000005", role: "supervisor", tenantId: F1_TENANT_1, officeId: F1_OFFICE_IDS.F1A1 },
  regular_a1:    { uid: "f1000000-0000-4000-8000-000000000006", role: "regular",    tenantId: F1_TENANT_1, officeId: F1_OFFICE_IDS.F1A1 },
  master_null:   { uid: "f1000000-0000-4000-8000-000000000007", role: "master",     tenantId: F1_TENANT_1, officeId: null },
  regular_null:  { uid: "f1000000-0000-4000-8000-000000000008", role: "regular",    tenantId: F1_TENANT_1, officeId: null },
  master_rc:     { uid: "f1000000-0000-4000-8000-000000000009", role: "master",     tenantId: F1_TENANT_2, officeId: F1_OFFICE_IDS.F1RC },
};

export interface F1MatrixRow {
  readonly user: keyof typeof F1_USERS & string;
  readonly target: F1OfficeCode;
  readonly see: boolean;
  readonly manage: boolean;
}

/** 72 rows = 9 users × 8 offices. IDENTICAL to the SQL VALUES matrix (string-pinned in tests).
 *  Admin rows are helper-level truth (tenant boundary is applied by every policy's tenant AND). */
export const F1_MATRIX: readonly F1MatrixRow[] = ([
  ["admin", ["F1RA", true, true], ["F1A1", true, true], ["F1A1A", true, true], ["F1A2", true, true],
            ["F1RB", true, true], ["F1B1", true, true], ["F1RC", true, true], ["F1C1", true, true]],
  ["master_ra", ["F1RA", true, true], ["F1A1", true, true], ["F1A1A", true, true], ["F1A2", true, true],
                ["F1RB", false, false], ["F1B1", false, false], ["F1RC", false, false], ["F1C1", false, false]],
  ["master_a1", ["F1RA", false, false], ["F1A1", true, true], ["F1A1A", true, true], ["F1A2", false, false],
                ["F1RB", false, false], ["F1B1", false, false], ["F1RC", false, false], ["F1C1", false, false]],
  ["finance_a1", ["F1RA", false, false], ["F1A1", true, true], ["F1A1A", true, false], ["F1A2", false, false],
                 ["F1RB", false, false], ["F1B1", false, false], ["F1RC", false, false], ["F1C1", false, false]],
  ["supervisor_a1", ["F1RA", false, false], ["F1A1", true, true], ["F1A1A", true, true], ["F1A2", false, false],
                    ["F1RB", false, false], ["F1B1", false, false], ["F1RC", false, false], ["F1C1", false, false]],
  ["regular_a1", ["F1RA", false, false], ["F1A1", true, true], ["F1A1A", false, false], ["F1A2", false, false],
                 ["F1RB", false, false], ["F1B1", false, false], ["F1RC", false, false], ["F1C1", false, false]],
  ["master_null", ["F1RA", false, false], ["F1A1", false, false], ["F1A1A", false, false], ["F1A2", false, false],
                  ["F1RB", false, false], ["F1B1", false, false], ["F1RC", false, false], ["F1C1", false, false]],
  ["regular_null", ["F1RA", false, false], ["F1A1", false, false], ["F1A1A", false, false], ["F1A2", false, false],
                   ["F1RB", false, false], ["F1B1", false, false], ["F1RC", false, false], ["F1C1", false, false]],
  ["master_rc", ["F1RA", false, false], ["F1A1", false, false], ["F1A1A", false, false], ["F1A2", false, false],
                ["F1RB", false, false], ["F1B1", false, false], ["F1RC", true, true], ["F1C1", true, true]],
] as const).flatMap(([user, ...cells]) =>
  (cells as ReadonlyArray<readonly [F1OfficeCode, boolean, boolean]>).map(([target, see, manage]) => ({
    user: user as string, target, see, manage,
  })),
);

/** Expected accessible-office CODE sets (sorted), identical to the SQL section-2 assertions. */
export const F1_ACCESSIBLE: Readonly<Record<string, readonly F1OfficeCode[]>> = {
  admin: ["F1A1", "F1A1A", "F1A2", "F1B1", "F1RA", "F1RB"],
  master_ra: ["F1A1", "F1A1A", "F1A2", "F1RA"],
  master_a1: ["F1A1", "F1A1A"],
  finance_a1: ["F1A1", "F1A1A"],
  supervisor_a1: ["F1A1", "F1A1A"],
  regular_a1: ["F1A1"],
  master_null: [],
  regular_null: [],
  master_rc: ["F1C1", "F1RC"],
};
