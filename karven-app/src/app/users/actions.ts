"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { createAdminClient } from "@/lib/supabase/admin";
import { deactivationError, isActiveFromBan, BAN_DURATION, UNBAN_DURATION } from "@/lib/users/status";

const ROLES = ["admin", "master", "supervisor", "regular", "finance"];

async function requireAdmin() {
  const ctx = await actionContext();
  if (!["admin", "master"].includes(ctx.role)) throw new Error("Only Admin/Master can manage users.");
  return ctx;
}

export interface CreateUserInput { email: string; password: string; fullName?: string; role: string; officeId: string }
export async function createUser(input: CreateUserInput): Promise<void> {
  const ctx = await requireAdmin();
  if (!input.email?.trim()) throw new Error("Email is required.");
  if (!input.password || input.password.length < 6) throw new Error("Password must be at least 6 characters.");
  if (!ROLES.includes(input.role)) throw new Error("Invalid role.");
  const admin = createAdminClient();
  const { data: off } = await admin.from("office").select("id").eq("id", input.officeId).eq("tenant_id", ctx.tenantId).maybeSingle();
  if (!off) throw new Error("Selected office is not in your tenant.");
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
  if (!target || target.tenant_id !== ctx.tenantId) throw new Error("User not found in your tenant.");

  if (!active) {
    const { data: profiles } = await admin.from("profile").select("id, role").eq("tenant_id", ctx.tenantId);
    const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
    const banByUid = new Map((list?.users ?? []).map((u) => [u.id, (u as { banned_until?: string | null }).banned_until ?? null]));
    const users = (profiles ?? []).map((p) => ({ id: p.id as string, role: p.role as string | null, active: isActiveFromBan(banByUid.get(p.id as string)) }));
    const err = deactivationError(ctx.userId, userId, users);
    if (err) throw new Error(err);
  }

  const { error } = await admin.auth.admin.updateUserById(userId, { ban_duration: active ? UNBAN_DURATION : BAN_DURATION });
  if (error) throw new Error(error.message);
  revalidatePath("/users");
}

export async function setUserRoleOffice(userId: string, role: string, officeId: string): Promise<void> {
  const ctx = await requireAdmin();
  if (!ROLES.includes(role)) throw new Error("Invalid role.");
  if (userId === ctx.userId && role !== "admin" && role !== "master")
    throw new Error("You cannot remove your own admin access.");
  const admin = createAdminClient();
  const { data: off } = await admin.from("office").select("id").eq("id", officeId).eq("tenant_id", ctx.tenantId).maybeSingle();
  if (!off) throw new Error("Selected office is not in your tenant.");
  const { error } = await admin.from("profile").update({ role, office_id: officeId }).eq("id", userId).eq("tenant_id", ctx.tenantId);
  if (error) throw new Error(error.message);
  revalidatePath("/users");
}
