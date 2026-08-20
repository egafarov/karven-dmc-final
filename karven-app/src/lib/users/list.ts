import { createClient } from "@/lib/supabase/server";
import { createAdminClient, hasServiceKey } from "@/lib/supabase/admin";
import { isActiveFromBan } from "./status";
// TEAM-UX-01 ADDENDUM — the screen asks the SAME predicate the server action asks. See
// teamWriteOutcome.ts: the rule has one home, so what is offered and what is honoured cannot drift.
import { canMaintainUser } from "./teamWriteOutcome";

export interface UserRow { id: string; email: string | null; full_name: string | null; role: string | null; office_id: string | null; active: boolean }
export interface UsersResult {
  /** may reach this screen at all — Admin or Master, unchanged */
  isAdmin: boolean;
  serviceKey: boolean;
  /** TEAM-UX-01 ADDENDUM — may correct a display name and set a password: ADMIN ONLY. Strictly
   *  narrower than `isAdmin`, and never inferred from it. False for a Master, who keeps every
   *  older control on this screen. The server refuses independently; this only decides what the
   *  screen OFFERS, so that a Master is not shown a button that would refuse them. */
  canMaintain: boolean;
  users: UserRow[];
}

/** Admin-only listing of the tenant's users (auth email + profile role/office). */
export async function loadUsers(): Promise<UsersResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { isAdmin: false, serviceKey: false, canMaintain: false, users: [] };
  const { data: me } = await supabase.from("profile").select("role, tenant_id").eq("id", user.id).single();
  const isAdmin = ["admin", "master"].includes(me?.role ?? "");
  // ADDENDUM — computed from the actor's OWN role by the shared predicate, never from `isAdmin`.
  const canMaintain = canMaintainUser(me?.role ?? "");
  if (!isAdmin) return { isAdmin: false, serviceKey: false, canMaintain: false, users: [] };
  if (!hasServiceKey()) return { isAdmin: true, serviceKey: false, canMaintain, users: [] };

  const admin = createAdminClient();
  const { data: list } = await admin.auth.admin.listUsers({ perPage: 1000 });
  const { data: profiles } = await admin.from("profile").select("id, full_name, role, office_id, tenant_id");
  const pmap = Object.fromEntries((profiles ?? []).map((p) => [p.id, p]));
  const users: UserRow[] = (list?.users ?? [])
    // P1-B1: banned_until rides the same auth objects — no extra query needed
    .map((u) => ({ id: u.id, email: u.email ?? null, banned: (u as { banned_until?: string | null }).banned_until ?? null, p: pmap[u.id] }))
    .filter((u) => u.p && u.p.tenant_id === me?.tenant_id)
    .map((u) => ({ id: u.id, email: u.email, full_name: u.p.full_name, role: u.p.role, office_id: u.p.office_id, active: isActiveFromBan(u.banned) }));
  return { isAdmin: true, serviceKey: true, canMaintain, users };
}
