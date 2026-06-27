import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import QuoteClient from "./QuoteClient";

export const dynamic = "force-dynamic";

export default async function QuotePage({ searchParams }: { searchParams: Promise<{ from?: string }> }) {
  const { from } = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: hotels }, { data: rates }, { data: stops }, { data: partners }] = await Promise.all([
    supabase.from("supplier").select("id,name,city,country,currency,stars").eq("category", "hotel").order("name"),
    supabase.from("hotel_rate").select("*"),
    supabase.from("stop_sale").select("*"),
    supabase.from("partner").select("id,name,default_commission_pct").eq("status", "active").order("name"),
  ]);

  let loaded = null;
  if (from) {
    const { data: q } = await supabase
      .from("quotation")
      .select("id,parent_quotation_id,version,title,status,partner_id,partner_name,market,start_date,snapshot")
      .eq("id", from).single();
    if (q) loaded = q;
  }

  return (
    <QuoteClient
      key={loaded?.id ?? "new"}
      hotels={hotels ?? []} rates={rates ?? []} stops={stops ?? []} partners={partners ?? []} loaded={loaded}
    />
  );
}
