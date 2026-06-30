import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import RestaurantsClient from "./RestaurantsClient";

export const dynamic = "force-dynamic";

export default async function RestaurantsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const canEdit = ["admin", "master", "supervisor"].includes((prof?.role as string) ?? "regular");

  const [{ data: restaurants }, { data: menus }, { data: contacts }] = await Promise.all([
    supabase.from("restaurant").select("*").order("city").order("name"),
    supabase.from("restaurant_menu").select("*").order("cost_pp"),
    supabase.from("restaurant_contact").select("*").order("created_at"),
  ]);

  return <RestaurantsClient restaurants={restaurants ?? []} menus={menus ?? []} contacts={contacts ?? []} canEdit={canEdit} />;
}
