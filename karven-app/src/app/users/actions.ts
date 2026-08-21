"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { createAdminClient } from "@/lib/supabase/admin";
import { deactivationError, isActiveFromBan, BAN_DURATION, UNBAN_DURATION } from "@/lib/users/status";
import { refuse } from "@/lib/ui/saveOutcome";
// TEAM-UX-01 — the two NEW maintenance writes answer instead of throwing. The three older ones
// keep their contracts (this slice must not change what they do); their AUTHORED sentences are
// marked so the screen can tell a decision apart from a lost answer without ever printing the
// driver's text. See lib/users/teamWriteOutcome.ts for why the vocabulary lives there.
import {
  type TeamWriteResult, parseDisplayName, checkNewPassword, canMaintainUser,
} from "@/lib/users/teamWriteOutcome";
// TEAM-PASS-02 — `checkNewPassword` is now asked by BOTH credential paths on this screen:
// setUserPassword (reset an existing account) and createUser (invent one for a new account).
// One rule, one home, two callers — so the two can no longer drift to different floors.

const ROLES = ["admin", "master", "supervisor", "regular", "finance"];

/** The OLDER Team controls — create a user, change a role, change an office, block or restore a
 *  login. Admin and Master, exactly as it has always been. The addendum below narrowed the two
 *  NEW maintenance writes and deliberately left this untouched. */
async function requireAdmin() {
  const ctx = await actionContext();
  if (!["admin", "master"].includes(ctx.role)) throw new Error(refuse("Only Admin/Master can manage users."));
  return ctx;
}

/** TEAM-UX-01 ADDENDUM — the gate for USER MAINTENANCE: correcting a display name and setting a
 *  password. ADMIN ONLY, by owner decision, and NARROWER than `requireAdmin()` above.
 *
 *  It does not restate the rule — it asks `canMaintainUser`, the one predicate in the pure module
 *  that the Team screen also asks when it decides whether to offer the panel at all. That is the
 *  whole point of putting it there: a hidden button is a courtesy, not a permission, so the
 *  courtesy and the permission are computed from the SAME function rather than from two lists
 *  that can drift apart. This gate is what actually holds when the action is called directly.
 *
 *  It runs FIRST, before any read and before any write, so a refused caller causes no query at
 *  all — a Master cannot use a refusal's timing to learn whether an account exists. */
async function maintenanceContext(): Promise<{ ok: true; ctx: Awaited<ReturnType<typeof actionContext>> } | { ok: false }> {
  const ctx = await actionContext();
  return canMaintainUser(ctx.role) ? { ok: true, ctx } : { ok: false };
}

export interface CreateUserInput { email: string; password: string; confirm: string; fullName?: string; role: string; officeId: string }
export async function createUser(input: CreateUserInput): Promise<void> {
  const ctx = await requireAdmin();
  // TEAM-PASS-02 — CONVERGED. The six-character floor and the single unconfirmed box that used
  // to live here are gone. A password invented FOR SOMEBODY ELSE is the same kind of thing
  // whether the account is new or existing, so this path now asks the SAME pure rule the reset
  // panel asks — `checkNewPassword` in lib/users/teamWriteOutcome — instead of restating a
  // weaker one of its own. Both fields are required, they must match, and the floor is eight.
  //
  // The screen checks this too, before it ever calls, so a typo costs no round trip. This copy
  // is the one that actually holds: an action can be called without the screen, and a rule that
  // lives only in a browser is not a rule.
  if (!input.email?.trim()) throw new Error(refuse("Email is required."));
  const checked = checkNewPassword(input.password, input.confirm);
  if (!checked.ok) throw new Error(refuse(checked.message));
  if (!ROLES.includes(input.role)) throw new Error(refuse("Invalid role."));
  const admin = createAdminClient();
  const { data: off } = await admin.from("office").select("id").eq("id", input.officeId).eq("tenant_id", ctx.tenantId).maybeSingle();
  if (!off) throw new Error(refuse("Selected office is not in your tenant."));
  const { data, error } = await admin.auth.admin.createUser({
    email: input.email.trim(), password: input.password, email_confirm: true,
    user_metadata: { full_name: input.fullName ?? "" },
  });
  if (error) throw new Error(error.message);
  const uid = data.user.id;
  // the handle_new_user trigger creates a base profile; set tenant/role/office explicitly.
  const { error: pe } = await admin.from("profile").upsert({
    id: uid, tenant_id: ctx.tenantId, office_id: input.officeId, role: input.role, full_name: input.fullName ?? null,
  }, { onConflict: "id" });
  if (pe) throw new Error(pe.message);
  revalidatePath("/users");
}

/** P1-B1 — deactivate/reactivate via Supabase Auth ban (owner D2). Login is blocked
 *  by GoTrue itself; profile/role/offices and historical attribution stay untouched;
 *  nothing is deleted. Guards: admin/master only (D1), tenant-scoped, self-deactivation
 *  blocked (D3), last active Admin/Master protected (D4 — covers the lockout risk). */
export async function setUserActive(userId: string, active: boolean): Promise<void> {
  const ctx = await requireAdmin();
  const admin = createAdminClient();

  // target must belong to the actor's tenant (same rule as role/office updates)
  const { data: target } = await admin.from("profile").select("id, role, tenant_id").eq("id", userId).maybeSingle();
  if (!target || target.tenant_id !== ctx.tenantId) throw new Error(refuse("User not found in your tenant."));

  if (!active) {
    const { data: profiles } = await admin.from("profile").select("id, role").eq("tenant_id", ctx.tenantId);
    const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
    const banByUid = new Map((list?.users ?? []).map((u) => [u.id, (u as { banned_until?: string | null }).banned_until ?? null]));
    const users = (profiles ?? []).map((p) => ({ id: p.id as string, role: p.role as string | null, active: isActiveFromBan(banByUid.get(p.id as string)) }));
    const err = deactivationError(ctx.userId, userId, users);
    // Authored in lib/users/status.ts — the last-admin and self-deactivation rules. Marked, not
    // rewritten: the DECISION and its wording are unchanged, only its transport is now legible.
    if (err) throw new Error(refuse(err));
  }

  const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: active ? UNBAN_DURATION : BAN_DURATION });
  if (error) throw new Error(error.message);
  revalidatePath("/users");
}

export async function setUserRoleOffice(userId: string, role: string, officeId: string): Promise<void> {
  const ctx = await requireAdmin();
  if (!ROLES.includes(role)) throw new Error(refuse("Invalid role."));
  if (userId === ctx.userId && role !== "admin" && role !== "master")
    throw new Error(refuse("You cannot remove your own admin access."));
  const admin = createAdminClient();
  const { data: off } = await admin.from("office").select("id").eq("id", officeId).eq("tenant_id", ctx.tenantId).maybeSingle();
  if (!off) throw new Error(refuse("Selected office is not in your tenant."));
  const { error } = await admin.from("profile").update({ role, office_id: officeId }).eq("id", userId).eq("tenant_id", ctx.tenantId);
  if (error) throw new Error(error.message);
  revalidatePath("/users");
}

/** TEAM-UX-01 — the target must be a person in the ACTOR's tenant. Same rule the role/office and
 *  deactivation writes have always applied, expressed as an answer. Returns the profile row so a
 *  caller cannot forget to look it up first. */
async function targetInTenant(
  admin: ReturnType<typeof createAdminClient>, userId: string, tenantId: string,
): Promise<boolean> {
  const { data } = await admin.from("profile").select("id, tenant_id").eq("id", userId).maybeSingle();
  return !!data && data.tenant_id === tenantId;
}

/** TEAM-UX-01 — correct a person's DISPLAY NAME.
 *
 *  It is stored in TWO places: `profile.full_name`, which the team list, the dashboard greeting
 *  and the partner screens read, and the auth user's `full_name` metadata, which `createUser`
 *  has always written. Nothing in the app reads the metadata copy today, but leaving it stale
 *  would mean the two disagree the moment anybody starts to — so both are written here.
 *
 *  ORDER MATTERS. The metadata goes first: if it fails, nothing an operator can see has changed
 *  and `not_saved` is a true statement. If the profile write then fails, the visible name is
 *  unchanged and the metadata copy is briefly ahead — which no screen reads, and which the next
 *  successful save corrects. The alternative order could report "nothing was changed" over a
 *  name that visibly did change, and a false statement about stored data is the worse failure. */
export async function setUserFullName(userId: string, fullName: string): Promise<TeamWriteResult> {
  const gate = await maintenanceContext();
  if (!gate.ok) return { kind: "not_permitted" };
  const parsed = parseDisplayName(fullName);
  if (!parsed.ok) return { kind: "invalid", message: parsed.message };

  const admin = createAdminClient();
  if (!(await targetInTenant(admin, userId, gate.ctx.tenantId))) return { kind: "not_found" };

  const { error: ae } = await admin.auth.admin.updateUserById(userId, { user_metadata: { full_name: parsed.name } });
  if (ae) return { kind: "not_saved" };
  const { data, error } = await admin.from("profile")
    .update({ full_name: parsed.name }).eq("id", userId).eq("tenant_id", gate.ctx.tenantId).select("id");
  if (error) return { kind: "not_saved" };
  if (!data?.length) return { kind: "not_found" };
  revalidatePath("/users");
  return { kind: "saved" };
}

/** TEAM-UX-01 — set a NEW PASSWORD for a member of the team.
 *
 *  WHAT THIS FUNCTION PROMISES ABOUT THE VALUE IT IS GIVEN:
 *    · it is never returned — the answer is a `TeamWriteResult`, which has no field that could
 *      carry it, so no caller can put it on a screen even by mistake;
 *    · it is never logged — there is no `console` call in this file;
 *    · it is never interpolated into a message — every authored sentence in teamWriteOutcome
 *      describes the RULE, not the value, not even its length;
 *    · it is never read back — GoTrue stores a hash, and nothing here asks for it;
 *    · it goes to exactly ONE place: `auth.admin.updateUserById`, over the service-role client,
 *      which is `import "server-only"` and therefore cannot be pulled into a browser bundle.
 *
 *  There is deliberately NO `revalidatePath` here. Nothing on the screen displays a password, so
 *  a refresh would show the operator nothing new — and coupling a committed credential change to
 *  a heavy route render is how a successful write comes back looking like a failure (A-008).
 *
 *  The existing password is never shown, never fetched and cannot be recovered; the screen says
 *  so, because an administrator who expects to read it will otherwise go looking. */
export async function setUserPassword(userId: string, password: string, confirm: string): Promise<TeamWriteResult> {
  const gate = await maintenanceContext();
  if (!gate.ok) return { kind: "not_permitted" };
  const checked = checkNewPassword(password, confirm);
  if (!checked.ok) return { kind: "invalid", message: checked.message };

  const admin = createAdminClient();
  if (!(await targetInTenant(admin, userId, gate.ctx.tenantId))) return { kind: "not_found" };

  const { error } = await admin.auth.admin.updateUserById(userId, { password });
  // GoTrue's own text can name policy internals and is never worth showing. A refusal here is a
  // DECISION — the credential was not changed — so it is red, and it says exactly that.
  if (error) return { kind: "not_saved" };
  return { kind: "saved" };
}
