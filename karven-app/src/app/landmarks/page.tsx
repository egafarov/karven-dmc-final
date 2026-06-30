import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import LandmarksClient from "./LandmarksClient";

export const dynamic = "force-dynamic";

export default async function LandmarksPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const role = (prof?.role as string) ?? "regular";
  const canEdit = ["admin", "master", "supervisor"].includes(role);

  const [{ data: landmarks }, { data: combos }, { data: members }] = await Promise.all([
    supabase.from("landmark").select("*").order("city").order("name"),
    supabase.from("landmark_combo").select("*").order("name"),
    supabase.from("landmark_combo_member").select("combo_id, landmark_id"),
  ]);

  return (
    <LandmarksClient
      landmarks={landmarks ?? []}
      combos={combos ?? []}
      members={members ?? []}
      canEdit={canEdit}
    />
  );
}
