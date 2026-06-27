import { createClient } from "./server";

/** Shared server-action context: the signed-in user's tenant + office.
 *  Office is taken from the profile only — never guessed. A profile with no office
 *  is a misconfiguration and must be fixed by an admin (avoids cross-office
 *  misattribution of records). */
export async function actionContext() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Not signed in.");
  const { data: profile } = await supabase
    .from("profile").select("tenant_id, office_id, role").eq("id", user.id).single();
  if (!profile) throw new Error("No profile for this user.");
  if (!profile.office_id) throw new Error("Your profile has no office assigned — ask an admin to set it.");
  return {
    supabase,
    userId: user.id,
    tenantId: profile.tenant_id as string,
    officeId: profile.office_id as string,
    role: profile.role as string,
  };
}
