import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { canSeeProfit } from "@/lib/finance/visibility";
import OptionalsClient from "./OptionalsClient";

export const dynamic = "force-dynamic";

export default async function OptionalsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const role = (prof?.role as string) ?? "regular";

  const [{ data: optionals }, { data: costs }] = await Promise.all([
    supabase.from("optional_catalog").select("*").order("name"),
    supabase.from("optional_catalog_cost").select("*"),
  ]);

  return <OptionalsClient optionals={optionals ?? []} costs={costs ?? []} canEdit={["admin", "master", "supervisor"].includes(role)} showProfit={canSeeProfit(role)} />;
}
