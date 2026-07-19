// F1 — office-tree capability foundation (PURE: no DB / React / Next / Supabase / server actions / UI).
// Tested in officeScope.test.ts (incl. SQL parity against supabase/tests/f1_office_tree_matrix.sql).
//
// ONE authoritative office-scope model, shared with the SQL layer (migration 0066):
//   admin      → global (tenant-bounded);           master/finance/supervisor → office TREE;
//   regular    → exact assigned office only;        unknown/absent role       → none.
// canAccessOffice mirrors private.auth_can_see_office; canManageOffice mirrors
// private.auth_can_manage_office (tree writes: master+supervisor; finance = own office only);
// accessibleOfficeIds mirrors private.auth_accessible_office_ids. Role must come from the
// server-loaded profile (never from client input); this module only computes over plain data.
//
// Purity/immutability (repo convention, matches supplierAssignment.ts): deterministic, no I/O,
// no wall-clock/random, no input mutation; traversal is cycle-safe (visited set), depth-capped
// (64, matching SQL) and tenant-bounded so a malformed graph can never hang or cross tenants.

/** Recursively freeze exported collections (matches programmeItems.ts / supplierAssignment.ts). */
function deepFreeze<T>(o: T): T {
  if (o && typeof o === "object") {
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
    Object.freeze(o);
  }
  return o;
}

export const OFFICE_SCOPE_KINDS = deepFreeze(["global", "office_tree", "exact_office", "none"] as const);
export type OfficeScopeKind = (typeof OFFICE_SCOPE_KINDS)[number];

/** Depth cap shared with private.office_subtree_ids (0066). */
export const OFFICE_TREE_MAX_DEPTH = 64;

/** role → scope kind. The single place this mapping lives (do not scatter across consumers). */
export function officeScopeKind(role: string | null | undefined): OfficeScopeKind {
  switch (role) {
    case "admin": return "global";
    case "master":
    case "finance":
    case "supervisor": return "office_tree";
    case "regular": return "exact_office";
    default: return "none";
  }
}

/** Minimal pure office shape (id / tenant / parent) — NOT the DB row. */
export interface OfficeNode {
  readonly id: string;
  readonly tenantId: string;
  readonly parentOfficeId: string | null;
}

/** Minimal pure current-user shape. Role comes from the server-loaded profile. */
export interface OfficeScopeUser {
  readonly role: string | null | undefined;
  readonly tenantId: string;
  readonly officeId: string | null;
}

/** Root + ALL descendants (root first, then breadth-first in input order). Mirrors
 *  private.office_subtree_ids: bounded to the ROOT's tenant, cycle-safe, depth ≤ 64.
 *  Unknown root → empty. Never mutates its inputs. */
export function officeSubtreeIds(offices: readonly OfficeNode[], rootId: string): readonly string[] {
  const root = offices.find((o) => o.id === rootId);
  if (!root) return [];
  const result: string[] = [];
  const visited = new Set<string>();
  let frontier: readonly string[] = [rootId];
  visited.add(rootId);
  let depth = 0;
  while (frontier.length > 0 && depth < OFFICE_TREE_MAX_DEPTH) {
    result.push(...frontier);
    const next: string[] = [];
    for (const o of offices) {
      if (o.parentOfficeId !== null && frontier.includes(o.parentOfficeId)
          && o.tenantId === root.tenantId && !visited.has(o.id)) {
        visited.add(o.id);
        next.push(o.id);
      }
    }
    frontier = next;
    depth += 1;
  }
  return result;
}

/** Is `targetOfficeId` inside the tree rooted at `rootId` (root included)? */
export function isOfficeInTree(
  offices: readonly OfficeNode[], rootId: string, targetOfficeId: string,
): boolean {
  return officeSubtreeIds(offices, rootId).includes(targetOfficeId);
}

/** Every office id the user may access. Mirrors private.auth_accessible_office_ids():
 *  global → all offices of the user's tenant (works with a NULL office — no fake id needed);
 *  office_tree → own subtree (empty when no office); exact_office → exactly the assigned office;
 *  none → empty. */
export function accessibleOfficeIds(
  user: OfficeScopeUser, offices: readonly OfficeNode[],
): readonly string[] {
  switch (officeScopeKind(user.role)) {
    case "global":
      return offices.filter((o) => o.tenantId === user.tenantId).map((o) => o.id);
    case "office_tree":
      return user.officeId === null ? [] : officeSubtreeIds(offices, user.officeId);
    case "exact_office":
      return user.officeId === null ? [] : [user.officeId];
    default:
      return [];
  }
}

/** Mirrors private.auth_can_see_office(target): admin → true (tenant boundary is enforced by
 *  the row's tenant check, as in every RLS policy); known non-admin roles → own office;
 *  master/finance/supervisor → own subtree; unknown role / null office → false. */
export function canAccessOffice(
  user: OfficeScopeUser, offices: readonly OfficeNode[], targetOfficeId: string,
): boolean {
  const kind = officeScopeKind(user.role);
  if (kind === "global") return true;
  if (kind === "none" || user.officeId === null) return false;
  if (targetOfficeId === user.officeId) return true;
  if (kind === "office_tree") return isOfficeInTree(offices, user.officeId, targetOfficeId);
  return false;
}

/** Mirrors private.auth_can_manage_office(target): like canAccessOffice, but the TREE write
 *  scope covers only master + supervisor — finance keeps exactly its own office (operational
 *  writes stay own-office for finance; financial-table writes are governed separately by the
 *  policies that pair auth_can_see_office with role gates). */
export function canManageOffice(
  user: OfficeScopeUser, offices: readonly OfficeNode[], targetOfficeId: string,
): boolean {
  const kind = officeScopeKind(user.role);
  if (kind === "global") return true;
  if (kind === "none" || user.officeId === null) return false;
  if (targetOfficeId === user.officeId) return true;
  if (user.role === "master" || user.role === "supervisor") {
    return isOfficeInTree(offices, user.officeId, targetOfficeId);
  }
  return false;
}
