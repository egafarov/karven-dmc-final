import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import OfficesClient from "./OfficesClient";

export const dynamic = "force-dynamic";

export default async function OfficesPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const isAdmin = ((prof?.role as string) ?? "regular") === "admin";

  const { data: offices } = await supabase.from("office").select("*").order("kind").order("code");
  return <OfficesClient offices={offices ?? []} isAdmin={isAdmin} />;
}
