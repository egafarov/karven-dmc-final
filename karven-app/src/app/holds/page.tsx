import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { buildHoldsBoard, type HoldsBoardHold, type HoldsBoardReservation } from "@/lib/reservation/holdsBoard";
import { operationalToday } from "@/lib/time/operationalDay";
import HoldsBoardClient from "./HoldsBoardClient";

export const dynamic = "force-dynamic";

// S3e-6 — cross-reservation HOLDS BOARD (internal operations view, READ-ONLY).
// Every query runs as the signed-in user: RLS (auth_can_see_office) scopes both tables to
// the offices this user may see — no service-role client, no scope widening, ever.
// The board offers no actions; each row links to its reservation, where the S3e-3 workflow
// and its role gates do the acting. Nothing here writes, releases or escalates.
export default async function HoldsBoardPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // The operational day in Baku — same helper as every other deadline classifier (S3e-4).
  const today = operationalToday();

  // ACTIVE lines only (requested / held; legacy rows carry no status). Released and
  // cancelled lines are history and stay on their reservation screen. The page size is
  // pinned explicitly so the truncation admission below is true by construction, and the
  // most-urgent (earliest-dated) lines land INSIDE the page — what a cap cuts is the
  // far-future/undated tail, never the overdue head.
  const { data: holdRows, error: holdErr } = await supabase.from("reservation_hold")
    // DR-1: check_in / check_out added. They have existed since 0078 and this page never asked
    // for them, so the board could not show the stay at all. The ORDER below is deliberately
    // left on release_date: this is the give-back-deadline board — "what expires next" — and
    // sorting it by travel date would break the one job it has.
    .select("id, reservation_id, hotel_name, room_type, rooms, rooms_released, status, confirmed, release_date, check_in, check_out")
    .or("status.is.null,status.in.(requested,held)")
    .order("release_date", { ascending: true, nullsFirst: false })
    .range(0, 999);

  // Reservations are fetched ONLY for the holds on the board, in chunks small enough that
  // no chunk can hit the PostgREST page cap — so a tenant with thousands of reservations
  // can never silently lose an overdue line to a truncated companion query.
  const resIds = [...new Set((holdRows ?? []).map((h) => h.reservation_id as string | null).filter((x): x is string => !!x))];
  const resRows: HoldsBoardReservation[] = [];
  let resErr = false;
  for (let i = 0; i < resIds.length; i += 100) {
    const { data, error } = await supabase.from("reservation")
      .select("id, code, title, partner_name, status, start_date, office_id")
      .in("id", resIds.slice(i, i + 100));
    if (error) resErr = true;
    for (const r of data ?? []) resRows.push(r as HoldsBoardReservation);
  }

  const { data: officeRows, error: officeErr } = await supabase.from("office").select("id, code");

  // A failed read must NEVER render as a calm empty board — on a deadline surface,
  // silence reads as safety. The screen says loading failed instead.
  const loadError = Boolean(holdErr) || resErr || Boolean(officeErr);

  const officeCodeById = new Map<string, string>((officeRows ?? []).map((o) => [o.id as string, o.code as string]));
  const rows = buildHoldsBoard(
    (holdRows ?? []) as HoldsBoardHold[],
    resRows,
    officeCodeById,
    today,
  );
  const officeCodes = [...new Set(rows.map((r) => r.officeCode).filter((c) => c !== "—"))].sort();
  const possiblyTruncated = (holdRows ?? []).length >= 1000;

  return <HoldsBoardClient rows={rows} officeCodes={officeCodes} possiblyTruncated={possiblyTruncated} loadError={loadError} />;
}
