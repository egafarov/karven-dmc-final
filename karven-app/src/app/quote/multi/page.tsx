import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import MultiQuoteClient from "./MultiQuoteClient";

export const dynamic = "force-dynamic";

export default async function MultiQuotePage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return <MultiQuoteClient />;
}
