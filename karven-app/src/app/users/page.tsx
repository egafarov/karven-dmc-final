import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { loadUsers } from "@/lib/users/list";
import UsersClient from "./UsersClient";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const result = await loadUsers();
  const { data: offices } = await supabase.from("office").select("id, code, name").order("code");

  return <UsersClient result={result} offices={offices ?? []} />;
}
