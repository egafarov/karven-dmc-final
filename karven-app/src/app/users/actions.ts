"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { createAdminClient } from "@/lib/supabase/admin";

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
