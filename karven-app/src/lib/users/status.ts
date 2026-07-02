// P1-B1 — user status + deactivation guard logic — PURE, no DB. Tested in status.test.ts.
// Deactivation = Supabase Auth ban (owner D2): login blocked by GoTrue itself; the
// profile row, role, offices and all historical attribution stay untouched.

export const BAN_DURATION = "87600h"; // ~10 years — reversible "deactivated" state
export const UNBAN_DURATION = "none";

/** Active = no ban, or the ban is already in the past. */
export function isActiveFromBan(bannedUntil: string | null | undefined): boolean {
  if (!bannedUntil) return true;
  const t = Date.parse(bannedUntil);
  return !Number.isFinite(t) || t <= Date.now();
}

export interface DeactivationTarget { id: string; role: string | null; active: boolean }

/** Guard for deactivation (owner D3/D4). Returns an error message, or null when allowed.
 *  - self-deactivation is always blocked;
 *  - the LAST ACTIVE Admin/Master cannot be deactivated (would lock user management —
 *    covers D4's last-admin case and the equivalent master-lockout). */
export function deactivationError(actorId: string, targetId: string, users: DeactivationTarget[]): string | null {
  if (actorId === targetId) return "You cannot deactivate your own account.";
  const target = users.find((u) => u.id === targetId);
  if (!target) return "User not found.";
  const managers = users.filter((u) => u.active && (u.role === "admin" || u.role === "master"));
  const isManager = target.role === "admin" || target.role === "master";
  if (isManager && target.active && managers.length <= 1) {
    return "Cannot deactivate the last active Admin/Master — user management would be locked.";
  }
  return null;
}
