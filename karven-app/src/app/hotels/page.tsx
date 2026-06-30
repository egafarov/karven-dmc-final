import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import HotelsManager from "./HotelsManager";

export const dynamic = "force-dynamic";

export default async function HotelsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  // suppliers (incl. hotels) are office-scoped: RLS allows own-office writes + admin/master cross-office.
  const canEdit = ["admin", "master", "supervisor", "regular", "finance"].includes((prof?.role as string) ?? "regular");

  // All scoped by RLS to the signed-in user's tenant/office.
  const [{ data: hotels }, { data: rates }, { data: stops }, { data: allotments }, { data: movements }, { data: contacts }] =
    await Promise.all([
      supabase.from("supplier").select("*").eq("category", "hotel").order("name"),
      supabase.from("hotel_rate").select("*"),
      supabase.from("stop_sale").select("*"),
      supabase.from("allotment").select("*"),
      supabase.from("allotment_movement").select("*"),
      supabase.from("supplier_contact").select("*").order("created_at"),
    ]);

  return (
    <HotelsManager
      hotels={hotels ?? []}
      rates={rates ?? []}
      stops={stops ?? []}
      contacts={contacts ?? []}
      allotments={allotments ?? []}
      movements={movements ?? []}
      canEdit={canEdit}
    />
  );
}
