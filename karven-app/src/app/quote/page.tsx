import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import QuoteClient from "./QuoteClient";

export const dynamic = "force-dynamic";

export default async function QuotePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: hotels }, { data: rates }, { data: stops }] = await Promise.all([
    supabase.from("supplier").select("id,name,city,country,currency,stars").eq("category", "hotel").order("name"),
    supabase.from("hotel_rate").select("*"),
    supabase.from("stop_sale").select("*"),
  ]);

  return <QuoteClient hotels={hotels ?? []} rates={rates ?? []} stops={stops ?? []} />;
}
