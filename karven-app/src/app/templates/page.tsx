import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import TemplatesClient from "./TemplatesClient";

export const dynamic = "force-dynamic";

export default async function TemplatesPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: rows } = await supabase
    .from("program_template")
    .select("id, name, market, notes, countries, halal_friendly, version, snapshot, created_at")
    .order("name");

  // headline "from /pp" computed server-side; do not ship full snapshot to the client
  const templates = (rows ?? []).map((t) => {
    const results = (t.snapshot as { results?: { sell: number }[]; stays?: unknown[] } | null);
    const fromPp = results?.results?.length ? Math.min(...results.results.map((x) => Number(x.sell))) : null;
    const stays = Array.isArray(results?.stays) ? results!.stays!.length : 0;
    const { snapshot: _omit, ...rest } = t;
    return { ...rest, from_pp: fromPp, stays };
  });

  return <TemplatesClient rows={templates} />;
}
