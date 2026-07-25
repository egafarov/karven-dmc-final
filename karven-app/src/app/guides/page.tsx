import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import GuidesClient from "./GuidesClient";

export const dynamic = "force-dynamic";

export default async function GuidesPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const role = (prof?.role as string) ?? "regular";

  const [{ data: guides }, { data: rates }, { data: offices }] = await Promise.all([
    supabase.from("guide").select("*").order("last_name").order("first_name"),
    supabase.from("guide_rate").select("*").order("amount", { ascending: false }),
    supabase.from("office").select("id,name").order("name"),
  ]);

  return <GuidesClient guides={guides ?? []} rates={rates ?? []} offices={offices ?? []} canEdit={["admin", "master", "supervisor"].includes(role)} isAdmin={role === "admin"} />;
}
