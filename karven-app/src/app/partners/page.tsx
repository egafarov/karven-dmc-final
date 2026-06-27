import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import PartnersClient from "./PartnersClient";

export const dynamic = "force-dynamic";

export default async function PartnersPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: rows } = await supabase
    .from("partner")
    .select("id,code,name,country,tier,status,currency,default_commission_pct,active")
    .order("name");

  return <PartnersClient rows={rows ?? []} />;
}
