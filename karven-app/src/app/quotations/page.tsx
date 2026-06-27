import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import QuotationsClient from "./QuotationsClient";

export const dynamic = "force-dynamic";

export default async function QuotationsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: raw } = await supabase
    .from("quotation")
    .select("id,title,partner_name,market,start_date,end_date,status,version,created_at,snapshot")
    .order("created_at", { ascending: false });

  // Compute the headline "from /pp" server-side; never ship the full snapshot
  // (it contains private cost & margin) to the browser.
  const rows = (raw ?? []).map((r) => {
    const results = (r.snapshot as { results?: { sell: number }[] } | null)?.results;
    const fromPp = results?.length ? Math.min(...results.map((x) => Number(x.sell))) : null;
    const { snapshot: _omit, ...rest } = r;
    return { ...rest, from_pp: fromPp };
  });

  return <QuotationsClient rows={rows} />;
}
