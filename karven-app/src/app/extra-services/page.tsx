import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ExtraServicesClient from "./ExtraServicesClient";

export const dynamic = "force-dynamic";

export default async function ExtraServicesPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const canEdit = ["admin", "master", "supervisor"].includes((prof?.role as string) ?? "regular");

  const [{ data: services }, { data: offices }] = await Promise.all([
    supabase.from("extra_service").select("*").order("type").order("name"),
    supabase.from("office").select("id, code, name").order("code"),
  ]);

  return <ExtraServicesClient services={services ?? []} offices={offices ?? []} canEdit={canEdit} />;
}
