"use server";

import { revalidatePath } from "next/cache";
import { actionContext } from "@/lib/supabase/actionContext";
import { deriveOptionRelease, type Hold } from "@/lib/reservation/holds";
import { nonNeg, cap } from "@/lib/validate";

const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);

/** Recompute the reservation's option-release deadline from its holds. Only takes over the
 *  manual field once holds exist (no holds → leave the manually-entered date untouched). */
async function recomputeOptionRelease(
  supabase: Awaited<ReturnType<typeof actionContext>>["supabase"], reservationId: string,
): Promise<void> {
  const { data: holds } = await supabase.from("reservation_hold")
    .select("confirmed, release_date, rooms").eq("reservation_id", reservationId);
  if (!holds || holds.length === 0) return;
  const derived = deriveOptionRelease(holds as Hold[]);
  await supabase.from("reservation")
    .update({ option_release_date: derived, updated_at: new Date().toISOString() }).eq("id", reservationId);
}

type Stay = { hotelId?: string; hotelName?: string };

/** Seed one hold per hotel from the frozen snapshot (idempotent — only if none yet). */
export async function createDefaultHolds(reservationId: string): Promise<number> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase
    .from("reservation").select("tenant_id, office_id, snapshot").eq("id", reservationId).single();
  if (error) throw new Error(error.message);

  const { count } = await supabase.from("reservation_hold").select("id", { count: "exact", head: true }).eq("reservation_id", reservationId);
  if ((count ?? 0) > 0) return 0;

  const stays = ((r.snapshot ?? {}) as { stays?: Stay[] }).stays ?? [];
  const rows = stays.filter((st) => st.hotelName).map((st) => ({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    supplier_id: st.hotelId && isUuid(st.hotelId) ? st.hotelId : null,
    hotel_name: st.hotelName as string, rooms: 0, release_date: null, confirmed: false, created_by: userId,
  }));
  if (rows.length === 0) return 0;
  const { error: ei } = await supabase.from("reservation_hold").insert(rows);
  if (ei) throw new Error(ei.message);
  revalidatePath(`/reservations/${reservationId}`);
  return rows.length;
}

export interface HoldInput { hotelName: string; supplierId?: string | null; rooms?: number; releaseDate?: string | null; confirmed?: boolean; note?: string }
export async function addHold(reservationId: string, input: HoldInput): Promise<void> {
  const { supabase, userId } = await actionContext();
  const { data: r, error } = await supabase.from("reservation").select("tenant_id, office_id").eq("id", reservationId).single();
  if (error) throw new Error(error.message);
  const { error: ei } = await supabase.from("reservation_hold").insert({
    tenant_id: r.tenant_id, office_id: r.office_id, reservation_id: reservationId,
    supplier_id: input.supplierId || null, hotel_name: cap(input.hotelName, 160) || "Hotel",
    rooms: nonNeg(input.rooms), release_date: input.releaseDate || null,
    confirmed: !!input.confirmed, note: cap(input.note, 1000) || null, created_by: userId,
  });
  if (ei) throw new Error(ei.message);
  await recomputeOptionRelease(supabase, reservationId);
  revalidatePath(`/reservations/${reservationId}`);
  revalidatePath("/reservations");
}

export async function updateHold(id: string, reservationId: string, patch: Record<string, unknown>): Promise<void> {
  const { supabase } = await actionContext();
  const allowed = ["hotel_name", "supplier_id", "rooms", "release_date", "confirmed", "note"];
  const clean: Record<string, unknown> = {};
  for (const k of allowed) if (k in patch) clean[k] = patch[k];
  const { data, error } = await supabase.from("reservation_hold").update(clean).eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  await recomputeOptionRelease(supabase, reservationId);
  revalidatePath(`/reservations/${reservationId}`);
  revalidatePath("/reservations");
}

export async function deleteHold(id: string, reservationId: string): Promise<void> {
  const { supabase } = await actionContext();
  const { data, error } = await supabase.from("reservation_hold").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Not found or not permitted.");
  await recomputeOptionRelease(supabase, reservationId);
  revalidatePath(`/reservations/${reservationId}`);
  revalidatePath("/reservations");
}
