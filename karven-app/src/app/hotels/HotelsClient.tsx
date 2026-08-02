"use client";

import { useMemo, useState } from "react";
import {
  type RateRow, type Market, type Board, type RoomType,
  resolveRate, rateToEngineHotel, stopSaleHit, allotmentAvailability,
} from "@/lib/rates/resolve";

/* DB rows arrive with numeric columns possibly as strings — coerce on the way in. */
type Hotel = { id: string; name: string; city: string | null; country: string | null; stars: number | null; currency: string };
type RawRate = Record<string, unknown> & { id: string; supplier_id: string };
type RawStop = Record<string, unknown> & { supplier_id: string };
type RawAllot = Record<string, unknown> & { id: string; supplier_id: string };
type RawMove = Record<string, unknown> & { allotment_id: string; stay_date: string; delta: number };

const n = (v: unknown) => (v == null ? 0 : Number(v));
const toRate = (r: RawRate): RateRow => ({
  id: r.id, market: r.market as Market, board: r.board as Board, currency: String(r.currency),
  sgl: n(r.sgl), dbl_twin: n(r.dbl_twin), trpl: r.trpl == null ? null : n(r.trpl), exb: n(r.exb),
  valid_from: String(r.valid_from), valid_to: String(r.valid_to),
  active: Boolean(r.active), created_at: String(r.created_at), contract_ref: (r.contract_ref as string) ?? null,
});

const fmt2 = (x: number) => x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MARKETS: Market[] = ["group", "individual"];
const BOARDS: Board[] = ["RO", "BB", "HB", "FB"];
const ROOMS: RoomType[] = ["sgl", "dbl_twin", "trpl", "exb"];

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>{children}</section>;
}
function Sel<T extends string>(p: { value: T; options: readonly T[]; onChange: (v: T) => void; w?: string }) {
  return (
    <select value={p.value} onChange={(e) => p.onChange(e.target.value as T)}
      className={`${p.w ?? "w-32"} rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]`}>
      {p.options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

export default function HotelsClient(props: {
  hotels: Hotel[]; rates: RawRate[]; stops: RawStop[]; allotments: RawAllot[]; movements: RawMove[];
  /** Baku operational day, computed once on the server. Required: a default would restore the clock. */
  today: string;
}) {
  // HYDRATION + S3e-4: the operational day arrives from the server and is never computed here.
  // This is a "use client" component, so it renders on the server into the HTML and again in the
  // browser; an own clock is two clocks, and the allotment availability below is derived from it.
  const today = props.today;
  const ratesByHotel = useMemo(() => {
    const m: Record<string, RateRow[]> = {};
    for (const r of props.rates) (m[r.supplier_id] ??= []).push(toRate(r));
    return m;
  }, [props.rates]);

  const firstHotel = props.hotels[0]?.id ?? "";
  const [tHotel, setTHotel] = useState(firstHotel);
  // The resolver opens on the Baku operational day rather than a date hardcoded in 2026. The
  // seed is the same server value the badges use, so the operator tests the rate that applies
  // NOW instead of silently checking a stale July date. It is only a SEED: the field below is
  // still fully editable, and `tDate` - never `today` - is what feeds resolveRate/stopSaleHit.
  // Safe for hydration because `today` is a server-computed constant, identical on both renders.
  const [tDate, setTDate] = useState(today);
  const [tMarket, setTMarket] = useState<Market>("group");
  const [tRoom, setTRoom] = useState<RoomType>("dbl_twin");
  const [tBoard, setTBoard] = useState<"any" | Board>("any");

  // tester computation
  const hotelRates = ratesByHotel[tHotel] ?? [];
  const resolved = resolveRate(hotelRates, { date: tDate, market: tMarket, board: tBoard === "any" ? undefined : tBoard });
  const hotelStops = props.stops.filter((s) => s.supplier_id === tHotel).map((s) => ({
    room_type: (s.room_type as RoomType) ?? null, market: (s.market as Market) ?? null,
    date_from: String(s.date_from), date_to: String(s.date_to), active: Boolean(s.active), reason: (s.reason as string) ?? null,
  }));
  const stop = stopSaleHit(hotelStops, { date: tDate, market: tMarket, roomType: tRoom });
  const hotelAllots = props.allotments.filter((a) => a.supplier_id === tHotel);
  const matchAllot = hotelAllots.find(
    (a) => a.room_type === tRoom && (a.market == null || a.market === tMarket),
  );
  const avail = matchAllot
    ? allotmentAvailability(
        {
          qty: n(matchAllot.qty), valid_from: String(matchAllot.valid_from), valid_to: String(matchAllot.valid_to),
          release_offset_days: n(matchAllot.release_offset_days), status: matchAllot.status as "active" | "released" | "cancelled",
          room_type: matchAllot.room_type as RoomType, market: (matchAllot.market as Market) ?? null,
        },
        props.movements.filter((mv) => mv.allotment_id === matchAllot.id).map((mv) => ({ stay_date: String(mv.stay_date), delta: n(mv.delta) })),
        tDate, today,
      )
    : null;

  const engineHotel = resolved.rate ? rateToEngineHotel(resolved.rate) : null;

  return (
    <div className="space-y-5">

        {/* RESOLVE TESTER */}
        <Card className="border-[#16a9c7]/40">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#0c6f84]">Resolve a rate</h2>
          <div className="flex flex-wrap items-end gap-4">
            <label className="text-sm text-slate-700">
              <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Hotel</div>
              <Sel value={tHotel} options={props.hotels.map((h) => h.id)} w="w-56"
                onChange={(v) => setTHotel(v)} />
            </label>
            <label className="text-sm text-slate-700">
              <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Stay date</div>
              <input type="date" value={tDate} onChange={(e) => setTDate(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]" />
            </label>
            <label className="text-sm text-slate-700">
              <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Market</div>
              <Sel value={tMarket} options={MARKETS} w="w-32" onChange={setTMarket} />
            </label>
            <label className="text-sm text-slate-700">
              <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Room</div>
              <Sel value={tRoom} options={ROOMS} w="w-28" onChange={setTRoom} />
            </label>
            <label className="text-sm text-slate-700">
              <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Board</div>
              <Sel value={tBoard} options={["any", ...BOARDS] as const} w="w-24" onChange={setTBoard} />
            </label>
          </div>

          {/* tester result */}
          <div className="mt-4 grid gap-3 lg:grid-cols-3">
            <div className={`rounded-xl border p-3 ${resolved.rate ? "border-emerald-200 bg-emerald-50" : "border-red-200 bg-red-50"}`}>
              <div className="text-[11px] font-semibold uppercase text-slate-500">Chosen rate</div>
              {resolved.rate ? (
                <>
                  <div className="text-lg font-bold text-[#1b2c46]">
                    {resolved.rate.currency} SGL {fmt2(resolved.rate.sgl)} · DBL/TWN {fmt2(resolved.rate.dbl_twin)} · EXB {fmt2(resolved.rate.exb)}
                  </div>
                  <div className="text-xs text-slate-600">
                    {resolved.rate.board} · {resolved.rate.contract_ref ?? "—"} · valid {resolved.rate.valid_from}→{resolved.rate.valid_to}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">{resolved.reason}</div>
                  {engineHotel && (
                    <div className="mt-1 text-[11px] text-slate-500">
                      → engine input: single {fmt2(engineHotel.single)}, suppl {fmt2(engineHotel.suppl)}, exb {fmt2(engineHotel.exb)}
                    </div>
                  )}
                </>
              ) : (
                <div className="text-sm font-semibold text-red-700">No rate — {resolved.reason}</div>
              )}
            </div>

            <div className={`rounded-xl border p-3 ${stop ? "border-red-200 bg-red-50" : "border-slate-200 bg-slate-50"}`}>
              <div className="text-[11px] font-semibold uppercase text-slate-500">Stop-sale</div>
              {stop ? (
                <div className="text-sm font-semibold text-red-700">⛔ Stopped · {stop.reason ?? "no reason"}</div>
              ) : (
                <div className="text-sm text-slate-600">✓ Sellable on this date</div>
              )}
            </div>

            <div className={`rounded-xl border p-3 ${avail && avail.available > 0 ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
              <div className="text-[11px] font-semibold uppercase text-slate-500">Allotment ({tRoom})</div>
              {avail ? (
                <>
                  <div className="text-lg font-bold text-[#1b2c46]">{avail.available} free</div>
                  <div className="text-xs text-slate-600">{avail.note}{avail.held ? ` · held ${avail.held}, used ${avail.used}` : ""}</div>
                </>
              ) : (
                <div className="text-sm text-slate-600">No allotment — on request</div>
              )}
            </div>
          </div>

          {resolved.warnings.length > 0 && (
            <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              ⚠ {resolved.warnings.join(" · ")}
            </div>
          )}
        </Card>

        {/* HOTEL CATALOGUE */}
        {props.hotels.length === 0 && (
          <Card><p className="text-sm text-slate-500">No hotels visible for your office yet.</p></Card>
        )}
        {props.hotels.map((h) => {
          const rs = ratesByHotel[h.id] ?? [];
          const newestByGroup = new Map<string, string>(); // market -> newest rate id
          for (const r of rs) {
            const k = r.market;
            const cur = newestByGroup.get(k);
            if (!cur || new Date(r.created_at) > new Date(rs.find((x) => x.id === cur)!.created_at)) newestByGroup.set(k, r.id);
          }
          const hStops = props.stops.filter((s) => s.supplier_id === h.id);
          const hAllots = props.allotments.filter((a) => a.supplier_id === h.id);
          return (
            <Card key={h.id}>
              <div className="mb-3 flex items-baseline justify-between">
                <h3 className="text-base font-bold text-[#1b2c46]">
                  {h.name} <span className="text-amber-500">{"★".repeat(h.stars ?? 0)}</span>
                </h3>
                <div className="text-xs text-slate-500">{[h.city, h.country].filter(Boolean).join(", ")} · {h.currency}</div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                      <th className="py-1.5" scope="col">Market</th><th scope="col">Board</th>
                      <th className="text-right" scope="col">SGL</th><th className="text-right" scope="col">DBL/TWN</th>
                      <th className="text-right" scope="col">EXB</th><th scope="col">Cur</th>
                      <th scope="col">Validity</th><th scope="col">Ref</th><th scope="col">Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rs.map((r) => {
                      const newest = newestByGroup.get(r.market) === r.id;
                      return (
                        <tr key={r.id} className={`border-t border-slate-100 ${r.active ? "text-slate-800" : "text-slate-400 line-through"}`}>
                          <td className="py-1.5 capitalize">{r.market}</td>
                          <td>{r.board}</td>
                          <td className="text-right tabular-nums">{fmt2(r.sgl)}</td>
                          <td className="text-right tabular-nums">{fmt2(r.dbl_twin)}</td>
                          <td className="text-right tabular-nums">{fmt2(r.exb)}</td>
                          <td>{r.currency}</td>
                          <td className="text-xs">{r.valid_from}→{r.valid_to}</td>
                          <td className="text-xs">{r.contract_ref ?? "—"}</td>
                          <td className="text-xs">
                            {r.created_at.slice(0, 10)}
                            {newest && <span className="ml-1 rounded bg-[#e7f6f9] px-1 py-0.5 text-[10px] font-bold text-[#0c6f84]">newest</span>}
                          </td>
                        </tr>
                      );
                    })}
                    {rs.length === 0 && <tr><td colSpan={9} className="py-3 text-center text-slate-400">No rates loaded.</td></tr>}
                  </tbody>
                </table>
              </div>

              {(hStops.length > 0 || hAllots.length > 0) && (
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  {hStops.map((s, i) => (
                    <span key={i} className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-red-700">
                      ⛔ stop {String(s.date_from)}→{String(s.date_to)}{s.market ? ` (${s.market})` : ""}
                    </span>
                  ))}
                  {hAllots.map((a, i) => (
                    <span key={i} className="rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-sky-700">
                      🛏 allot {String(a.room_type)} ×{n(a.qty)} {String(a.valid_from)}→{String(a.valid_to)} · rel {n(a.release_offset_days)}d
                    </span>
                  ))}
                </div>
              )}
            </Card>
          );
        })}

        <p className="pb-6 text-center text-xs text-slate-400">
          Data is live from your database, scoped by RLS to your office. Rate selection = newest-created wins.
        </p>
      </div>
  );
}
