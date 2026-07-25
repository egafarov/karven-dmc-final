import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import TransportClient from "./TransportClient";

export const dynamic = "force-dynamic";

export default async function TransportPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const canEdit = ["admin", "master", "supervisor"].includes((prof?.role as string) ?? "regular");

  const [{ data: vehicles }, { data: companies }, { data: contacts }, { data: routes }, { data: offices }] = await Promise.all([
    supabase.from("vehicle_type").select("*").order("max_capacity"),
    supabase.from("transport_company").select("*").order("name"),
    supabase.from("transport_company_contact").select("*").order("created_at"),
    supabase.from("transport_route").select("*").order("country").order("from_place"),
    supabase.from("office").select("id,name").order("name"),
  ]);

  return <TransportClient vehicles={vehicles ?? []} companies={companies ?? []} contacts={contacts ?? []} routes={routes ?? []} offices={offices ?? []} canEdit={canEdit} />;
}
