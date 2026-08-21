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
  classifyCreateUserAuthError, EMAIL_REQUIRED, ROLE_INVALID, OFFICE_NOT_IN_TENANT,
} from "@/lib/users/teamWriteOutcome";
// TEAM-PASS-02 — `checkNewPassword` is now asked by BOTH credential paths on this screen:
// setUserPassword (reset an existing account) and createUser (invent one for a new account).
// One rule, one home, two callers — so the two can no longer drift to different floors.

const ROLES = ["admin", "master", "supervisor", "regular", "finance"];

/** The OLDER Team controls — change a role, change an office, block or restore a login. Admin
 *  and Master, exactly as it has always been, and still THROWING because those two actions keep
 *  their contracts. `createUser` used to use this and now uses the answering twin below. */
async function requireAdmin() {
  const ctx = await actionContext();
  if (!["admin", "master"].includes(ctx.role)) throw new Error(refuse("Only Admin/Master can manage users."));
  return ctx;
}

/** TEAM-WRITE-02 — the SAME authority as `requireAdmin()`, said as an ANSWER instead of a throw,
 *  for the action that now answers. Admin and Master: `createUser` is an older Team control and
 *  this slice widens and narrows nothing. It is deliberately NOT `maintenanceContext()`, which
 *  is the narrower Admin-only gate for renaming and resetting an existing person. Two gates,
 *  because there are genuinely two authorities on this screen — and each is written once. */
async function teamContext(): Promise<{ ok: true; ctx: Awaited<ReturnType<typeof actionContext>> } | { ok: false }> {
  const ctx = await actionContext();
  return ["admin", "master"].includes(ctx.role) ? { ok: true, ctx } : { ok: false };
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
/** TEAM-WRITE-02 — `createUser` ANSWERS now.
 *
 *  OBS-1 from the production smoke: creating a user whose email already exists showed the amber
 *  "KARVEN could not confirm whether the team list changed". Two separate faults produced that.
 *
 *  The first is A-008, and it applied to EVERY refusal this action wrote. A sentence THROWN from
 *  a server action does not survive a production build: Next replaces it with generic text and a
 *  digest, which destroys the `KARVEN_REFUSED:` marker along with the words. So "Email is
 *  required." and the rest were already arriving as unclassifiable rejections and rendering
 *  amber. Marking a sentence you then throw is not a fix; RETURNING it is. Every decision this
 *  action can make is therefore now a returned outcome.
 *
 *  The second is that a duplicate email was never classified at all — the driver's error went
 *  straight to a throw. It is classified now, by CODE (see teamWriteOutcome), never by prose.
 *
 *  What still throws: only what we genuinely cannot name. A thrown, unmarked failure is the
 *  screen's signal to say "we could not confirm", which for an unknown driver fault is the only
 *  true thing to say. 200 is not success and amber is not a refusal — both halves matter. */
export async function createUser(input: CreateUserInput): Promise<TeamWriteResult> {
  const gate = await teamContext();
  if (!gate.ok) return { kind: "not_permitted" };
  const ctx = gate.ctx;
  // TEAM-PASS-02 — CONVERGED. A password invented FOR SOMEBODY ELSE is the same kind of thing
  // whether the account is new or existing, so this path asks the SAME pure rule the reset panel
  // asks — `checkNewPassword` — instead of restating a weaker one of its own. The screen checks
  // it too, before it ever calls, so a typo costs no round trip; this copy is the one that holds.
  if (!input.email?.trim()) return { kind: "invalid", message: EMAIL_REQUIRED };
  const checked = checkNewPassword(input.password, input.confirm);
  if (!checked.ok) return { kind: "invalid", message: checked.message };
  if (!ROLES.includes(input.role)) return { kind: "invalid", message: ROLE_INVALID };
  const admin = createAdminClient();
  const { data: off } = await admin.from("office").select("id").eq("id", input.officeId).eq("tenant_id", ctx.tenantId).maybeSingle();
  if (!off) return { kind: "invalid", message: OFFICE_NOT_IN_TENANT };
  const { data, error } = await admin.auth.admin.createUser({
    email: input.email.trim(), password: input.password, email_confirm: true,
    user_metadata: { full_name: input.fullName ?? "" },
  });
  if (error) {
    // Named if we can name it — today that is "the email is taken" — and otherwise left
    // deliberately unnamed. `classifyCreateUserAuthError` returns null rather than guessing, and
    // an unmarked throw is how this action says "I do not know what just happened".
    const named = classifyCreateUserAuthError(error);
    if (named) return named;
    throw new Error(error.message);
  }
  const uid = data.user.id;
  // the handle_new_user trigger creates a base profile; set tenant/role/office explicitly.
  const { error: pe } = await admin.from("profile").upsert({
    id: uid, tenant_id: ctx.tenantId, office_id: input.officeId, role: input.role, full_name: input.fullName ?? null,
  }, { onConflict: "id" });
  // The account EXISTS by now. If the profile write fails the outcome is genuinely unknown to an
  // administrator — half-created, not created, needs looking at — so it throws unmarked and the
  // screen says so. Calling that `not_saved` would be a confident lie about a real account.
  if (pe) throw new Error(pe.message);
  revalidatePath("/users");
  return { kind: "saved" };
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
