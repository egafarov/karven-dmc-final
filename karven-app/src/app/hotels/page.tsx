import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import HotelsClient from "./HotelsClient";

export const dynamic = "force-dynamic";

export default async function HotelsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // All scoped by RLS to the signed-in user's tenant/office.
  const [{ data: hotels }, { data: rates }, { data: stops }, { data: allotments }, { data: movements }] =
    await Promise.all([
      supabase.from("supplier").select("*").eq("category", "hotel").order("name"),
      supabase.from("hotel_rate").select("*"),
      supabase.from("stop_sale").select("*"),
      supabase.from("allotment").select("*"),
      supabase.from("allotment_movement").select("*"),
    ]);

  return (
    <HotelsClient
      hotels={hotels ?? []}
      rates={rates ?? []}
      stops={stops ?? []}
      allotments={allotments ?? []}
      movements={movements ?? []}
    />
  );
}
