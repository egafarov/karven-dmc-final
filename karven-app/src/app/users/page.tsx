import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadUsers } from "@/lib/users/list";
import { canManageUsers } from "@/lib/users/manageAccess";
import UsersClient from "./UsersClient";
import TeamDenied from "./TeamDenied";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // ROLE-USERS-01 — the role is read FIRST and ALONE, and the refusal returns BEFORE the team is
  // loaded. The old order asked `loadUsers()` first; that helper applies the same authority, but
  // it applies it INSIDE itself and answers with an empty result, so a Supervisor typing /users
  // still caused the auth listing and the office query to run and still got a screen — an empty
  // table with one sentence over it. A guard that runs after the data is already in memory is a
  // rendering choice, not a door. This one runs before either query is issued.
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const role = (prof?.role as string) ?? "regular";
  if (!canManageUsers(role)) return <TeamDenied />;

  const result = await loadUsers();
  const { data: offices } = await supabase.from("office").select("id, code, name").order("code");

  return <UsersClient result={result} offices={offices ?? []} />;
}
