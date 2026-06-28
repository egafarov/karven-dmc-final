import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ReservationsClient from "./ReservationsClient";

export const dynamic = "force-dynamic";

export default async function ReservationsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: rows } = await supabase
    .from("reservation")
    .select("id,code,title,partner_name,market,start_date,end_date,status,option_release_date,created_at")
    .order("created_at", { ascending: false });

  return <ReservationsClient rows={rows ?? []} />;
}
