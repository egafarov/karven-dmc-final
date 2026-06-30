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

  const [{ data: guides }, { data: rates }] = await Promise.all([
    supabase.from("guide").select("*").order("last_name").order("first_name"),
    supabase.from("guide_rate").select("*").order("amount", { ascending: false }),
  ]);

  return <GuidesClient guides={guides ?? []} rates={rates ?? []} canEdit={["admin", "master", "supervisor"].includes(role)} isAdmin={role === "admin"} />;
}
