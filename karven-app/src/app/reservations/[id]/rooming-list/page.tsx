import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { roomingList } from "@/lib/reservation/rooming";
import PrintButton from "@/components/PrintButton";
import WordExportButton from "@/components/WordExportButton";
import { loadBrandForReservation } from "@/lib/settings/brand";
import { isDirectReservation } from "@/lib/reservation/direct";

export const dynamic = "force-dynamic";
const fmtDate = (s?: string | null) =>
  s ? new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }) : "—";

export default async function RoomingListPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const BRAND = await loadBrandForReservation(supabase, id);

  const { data: r } = await supabase.from("reservation").select("code,title,start_date,end_date,status,quotation_id").eq("id", id).single();
  if (!r) notFound();

  // Direct DRAFT gate (0074): an unfinalized draft is not a fully created reservation —
  // it must never produce a client/partner-facing document (server twin of the hidden links).
  if (isDirectReservation(r) && r.status === "draft") {
    return (
      <main className="min-h-screen bg-slate-100 p-6">
        <div className="mx-auto mt-10 max-w-xl rounded-2xl border-2 border-dashed border-amber-400 bg-amber-50 p-6 text-center">
          <div className="text-sm font-bold uppercase tracking-wide text-amber-800">Draft setup — not finalized</div>
          <p className="mt-2 text-sm text-amber-800">Reservation <span className="font-mono font-semibold">{r.code}</span> is still a draft. Finalize it before generating documents.</p>
          <Link href={`/reservations/${id}`} className="mt-4 inline-block rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Back to reservation</Link>
        </div>
      </main>
    );
  }
  const { data: travelers } = await supabase.from("traveler").select("full_name, kind, room_no, room_type, nationality, passport").eq("reservation_id", id);

  const rooming = roomingList(travelers ?? []);

  return (
    <main className="min-h-screen bg-slate-100 p-6 print:bg-white print:p-0">
      <style>{`@media print { .no-print{display:none!important} @page{margin:14mm} body{background:#fff} }`}</style>
      <div className="mx-auto mb-3 flex max-w-3xl items-center justify-between no-print">
        <Link href={`/reservations/${id}`} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Reservation</Link>
        <div className="flex gap-2"><WordExportButton targetId="roomingdoc" filename={`Rooming-List-${r.code}`} /><PrintButton /></div>
      </div>

      <article id="roomingdoc" className="mx-auto max-w-3xl rounded-xl bg-white p-10 text-[13px] text-slate-800 shadow-sm print:rounded-none print:shadow-none">
        <header className="mb-6 flex items-start justify-between border-b border-slate-200 pb-4">
          <div>
            {BRAND.logo && <img src={BRAND.logo} alt="" className="mb-1 h-12 object-contain" />}
            <div className="text-2xl font-extrabold tracking-tight text-[#1b2c46]">{BRAND.name}</div>
            <div className="text-xs text-slate-500">{BRAND.tagline}</div>
          </div>
          <div className="text-right">
            <div className="text-sm font-bold uppercase tracking-widest text-[#0c6f84]">Rooming List</div>
            <div className="font-mono text-xs text-slate-600">{r.code}</div>
          </div>
        </header>

        <section className="mb-4 grid grid-cols-2 gap-y-1 text-sm">
          <div><span className="text-slate-500">Programme:</span> <b>{r.title}</b></div>
          <div className="text-right"><span className="text-slate-500">Dates:</span> {fmtDate(r.start_date)} → {fmtDate(r.end_date)}</div>
          <div><span className="text-slate-500">Group ref:</span> <span className="font-mono">{r.code}</span></div>
          <div className="text-right"><span className="text-slate-500">Total:</span> {rooming.totals.pax} pax · {rooming.totals.rooms} rooms</div>
        </section>

        <table className="w-full border-collapse text-sm">
          <thead><tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500">
            <th className="py-1.5 w-16">Room</th><th className="w-20">Type</th><th>Guest</th><th className="w-40">Passport</th><th className="w-28">Nationality</th></tr></thead>
          <tbody>
            {rooming.rooms.flatMap((room) =>
              room.occupants.map((o, i) => (
                <tr key={`${room.roomNo}-${i}`} className="border-b border-slate-100 align-top">
                  <td className="py-1.5 font-semibold text-[#1b2c46]">{i === 0 ? room.roomNo : ""}</td>
                  <td className="uppercase text-slate-600">{i === 0 ? room.type : ""}</td>
                  <td>{o.full_name || <span className="text-slate-400">(no name)</span>}{o.kind === "child" ? " (child)" : ""}</td>
                  <td className="font-mono text-xs text-slate-600">{o.passport ?? <span className="text-slate-300">—</span>}</td>
                  <td className="text-slate-600">{o.nationality ?? "—"}</td>
                </tr>
              )),
            )}
            {rooming.unassigned.length > 0 && rooming.unassigned.map((o, i) => (
              <tr key={`un-${i}`} className="border-b border-slate-100 align-top">
                <td className="py-1.5 text-amber-700">{i === 0 ? "Unassigned" : ""}</td><td>—</td>
                <td className="text-amber-700">{o.full_name || "(no name)"}</td>
                <td className="font-mono text-xs text-slate-600">{o.passport ?? "—"}</td>
                <td className="text-slate-600">{o.nationality ?? "—"}</td>
              </tr>
            ))}
            {rooming.rooms.length === 0 && rooming.unassigned.length === 0 && <tr><td colSpan={5} className="py-4 text-center text-slate-400">No travelers entered.</td></tr>}
          </tbody>
        </table>

        <p className="mt-4 text-xs text-slate-500">Room type summary: {Object.entries(rooming.totals.byType).map(([t, n]) => `${n} × ${t.toUpperCase()}`).join(", ") || "—"} · {rooming.totals.adults} adults, {rooming.totals.children} children.</p>

        <footer className="mt-8 border-t border-slate-200 pt-3 text-center text-xs text-slate-400">{BRAND.name} · {BRAND.tagline}</footer>
      </article>
    </main>
  );
}
