import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import QuotationsClient from "./QuotationsClient";

export const dynamic = "force-dynamic";

export default async function QuotationsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: rows } = await supabase
    .from("quotation")
    .select("id,title,partner_name,market,start_date,end_date,status,version,created_at,snapshot")
    .order("created_at", { ascending: false });

  return <QuotationsClient rows={rows ?? []} />;
}
