"use client";

import { useState, useMemo } from "react";
import PageHeader from "@/components/nav/PageHeader";
import { useRouter } from "next/navigation";
import { inp } from "@/components/ui";
import { rateStatus, contractStatus, derivePreview } from "@/lib/hotel/status";
import HotelsClient from "./HotelsClient";
import {
  createHotel, updateHotel, setHotelActive, saveHotelRate, setRateActive, deleteHotelRate,
  saveStopSale, deleteStopSale, saveHotelContact, deleteHotelContact,
  type HotelInput, type RateInput, type StopInput, type HotelContactInput,
} from "./hotelActions";
import NumberField from "@/components/ui/NumberField";
import { currencyOptions, currencyValue } from "@/lib/money/currencies";
import { isSaveResult } from "@/lib/ui/saveResult";
import { HOTEL_CATALOGUE_READ_ONLY_NOTE } from "@/lib/hotel/editAccess";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import {
  DELETE_STOP_SALE_TITLE, deleteStopSaleQuestion, DELETE_STOP_SALE_BODY,
  DELETE_STOP_SALE_CONFIRM, DELETE_STOP_SALE_CANCEL,
  DELETE_HOTEL_RATE_TITLE, deleteHotelRateQuestion, DELETE_HOTEL_RATE_BODY,
  DELETE_HOTEL_RATE_CONFIRM, DELETE_HOTEL_RATE_CANCEL,
  DELETE_HOTEL_CONTACT_TITLE, deleteHotelContactQuestion, DELETE_HOTEL_CONTACT_BODY,
  DELETE_HOTEL_CONTACT_CONFIRM, DELETE_HOTEL_CONTACT_CANCEL,
} from "@/lib/ui/catalogueDialogs";

type H = { id: string; name: string; city: string | null; country: string | null; stars: number | null; currency: string; website: string | null; phone: string | null; address: string | null; contract_until: string | null; room_types: string[]; occupancy: string[]; child_policy: string | null; notes: string | null; active: boolean };
type Rate = { id: string; supplier_id: string; market: string; board: string; currency: string; sgl: number; dbl_twin: number; trpl: number | null; exb: number; chd_no_bed: number | null; chd_bed: number | null; valid_from: string; valid_to: string; contract_ref: string | null; active: boolean };
type Stop = { id: string; supplier_id: string; room_type: string | null; market: string | null; date_from: string; date_to: string; reason: string | null };
type Contact = { id: string; supplier_id: string; first_name: string | null; last_name: string | null; position: string | null; mobile: string | null; email: string | null; dob: string | null; birthday_remind: boolean; note: string | null; active: boolean };

const STARS = [2, 3, 4, 5];
const OCC = ["SGL", "DBL", "TWN", "DBL+EXB", "TRPL"];
// The wall-clock `today()` factory that used to live here is gone. It returned the UTC day and
// was called during render in four places, so the server render and the browser hydration each
// got their own answer — the two-clock hydration hazard. The Baku operational day now arrives
// as a required prop from the server page and is threaded to the one nested component that
// needs it. No status rule changed; only which day string is passed in.
const num = (v: unknown) => Number(v) || 0;
const statusColor: Record<string, string> = { active: "bg-emerald-500", expiring: "bg-amber-500", expired: "bg-red-500", future: "bg-sky-400", none: "bg-slate-300", valid: "bg-emerald-100 text-emerald-700" };

export default function HotelsManager(props: { hotels: H[]; rates: Rate[]; stops: Stop[]; contacts: Contact[]; allotments: unknown[]; movements: unknown[]; canEdit: boolean;
  /** Baku operational day, computed once on the server. Required: a default would restore the clock. */
  today: string }) {
  const router = useRouter();
  const [top, setTop] = useState<"manage" | "resolver">("manage");
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null); const [creating, setCreating] = useState(false);
  // HOTEL-ROLES-01 — a DECIDED refusal now arrives as a RETURN VALUE, not as a throw (A-008), so
  // `wrap` has to READ the answer as well as catch it. Three outcomes, three different endings:
  //   · a refusal     → print the authored sentence, and do NOT refresh: nothing changed.
  //   · a lost answer → still thrown, still caught, still reported. Untouched by this slice.
  //   · anything else → the write went through; refresh so the screen shows it.
  // The check is `isSaveResult`, the TOTAL guard from saveResult.ts, and not `outcome.ok === false`
  // — that spelling reads a malformed answer as SUCCESS, which on a screen that edits cost data is
  // a silent lie. Anything this function does not recognise is treated as a completed write only
  // because the ten actions behind it all answer SaveResult; nothing else is called through here.
  async function wrap(fn: () => Promise<unknown>) {
    setBusy(true); setMsg(null);
    try {
      const outcome = await fn();
      if (isSaveResult(outcome) && !outcome.ok) { setMsg(outcome.message); return; }
      router.refresh();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  const [q, setQ] = useState(""); const [fCity, setFCity] = useState(""); const [fStar, setFStar] = useState(""); const [fActive, setFActive] = useState("");
  const cities = useMemo(() => [...new Set(props.hotels.map((h) => h.city).filter(Boolean))] as string[], [props.hotels]);
  const ratesOf = (id: string) => props.rates.filter((r) => r.supplier_id === id);
  const bestRateStatus = (id: string) => {
    const rs = ratesOf(id).filter((r) => r.active).map((r) => rateStatus(r.valid_from, r.valid_to, props.today));
    if (rs.includes("active")) return "active"; if (rs.includes("expiring")) return "expiring"; if (rs.includes("future")) return "future";
    return rs.length ? "expired" : "none";
  };
  const rows = props.hotels.filter((h) => {
    if (q && !`${h.name} ${h.city ?? ""}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (fCity && h.city !== fCity) return false;
    if (fStar && String(h.stars) !== fStar) return false;
    if (fActive && (h.active ? "1" : "0") !== fActive) return false;
    return true;
  });
  const current = props.hotels.find((h) => h.id === sel) ?? null;

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Hotels" }]}
          title="Suppliers · Hotels"
          description="Hotel catalogue feeding the pricing engine. Rates store as Single + Double-supplement + Extra bed (per night)."
          actions={props.canEdit && top === "manage" && !current && !creating && <button onClick={() => { setCreating(true); setSel(null); }} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New hotel</button>}
        />

        <div className="flex gap-1 border-b border-slate-200">
          {([["manage", "Manage"], ["resolver", "Rate resolver (test)"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTop(k)} className={`px-4 py-2 text-sm font-semibold ${top === k ? "border-b-2 border-[#16a9c7] text-[#0c6f84]" : "text-slate-500"}`}>{l}</button>
          ))}
        </div>
        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}
        {/* HOTEL-ROLES-01 — a reader who cannot edit is TOLD so, in product copy, the way /offices
            does it. Without this line Finance simply finds the buttons missing and has to guess
            whether that is a permission or a bug; with it, the screen explains itself. */}
        {!props.canEdit && <p className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-xs text-slate-600">{HOTEL_CATALOGUE_READ_ONLY_NOTE}</p>}

        {top === "resolver" && <HotelsClient today={props.today} hotels={props.hotels as never} rates={props.rates as never} stops={props.stops as never} allotments={props.allotments as never} movements={props.movements as never} />}

        {top === "manage" && creating && <HotelForm initial={{ name: "", country: "Azerbaijan", currency: "USD", stars: 4, roomTypes: ["STD"], occupancy: ["SGL", "DBL", "TWN", "DBL+EXB"] }} title="New hotel" busy={busy} onCancel={() => setCreating(false)} onSave={(f) => wrap(async () => { const r = await createHotel(f); if (!r.ok) return r; setCreating(false); setSel(r.data); })} />}

        {top === "manage" && current && !creating && (
          <HotelDetail today={props.today} h={current} rates={ratesOf(current.id)} stops={props.stops.filter((s) => s.supplier_id === current.id)} contacts={props.contacts.filter((c) => c.supplier_id === current.id)} canEdit={props.canEdit} busy={busy} wrap={wrap} onBack={() => setSel(null)} />
        )}

        {top === "manage" && !current && !creating && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="⌕ Search…" className={inp + " w-48"} />
              <select value={fCity} onChange={(e) => setFCity(e.target.value)} className={inp}><option value="">City: all</option>{cities.map((c) => <option key={c}>{c}</option>)}</select>
              <select value={fStar} onChange={(e) => setFStar(e.target.value)} className={inp}><option value="">★: all</option>{STARS.map((s) => <option key={s} value={s}>{s}★</option>)}</select>
              <select value={fActive} onChange={(e) => setFActive(e.target.value)} className={inp}><option value="">Status: all</option><option value="1">Active</option><option value="0">Passive</option></select>
              <span className="ml-auto text-xs text-slate-500">{rows.length} of {props.hotels.length}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="px-3 py-2">Hotel</th><th>City</th><th>★</th><th>Contract</th><th>Rates</th><th className="text-right">#</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.map((h) => {
                    const cs = contractStatus(h.contract_until, props.today); const rsv = bestRateStatus(h.id);
                    return (
                      <tr key={h.id} onClick={() => setSel(h.id)} className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${h.active ? "" : "opacity-50"}`}>
                        <td className="px-3 py-2 font-semibold text-[#1b2c46]">{(cs === "expired" || cs === "none" || rsv === "expired" || rsv === "none") && <span className="mr-1 text-amber-600">⚠</span>}{h.name}</td>
                        <td>{h.city ?? "—"}</td><td className="text-amber-500">{h.stars ? `${h.stars}★` : "—"}</td>
                        <td><span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${cs === "valid" ? "bg-slate-100 text-slate-600" : cs === "expiring" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-700"}`}>{h.contract_until ?? "none"}</span></td>
                        <td><span className="inline-flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${statusColor[rsv]}`} />{rsv}</span></td>
                        <td className="text-right tabular-nums">{ratesOf(h.id).length}</td>
                        <td>{h.active ? <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">Active</span> : <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">Passive</span>}</td>
                      </tr>
                    );
                  })}
                  {rows.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-400">No hotels match.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function HotelForm({ initial, title, busy, onSave, onCancel }: { initial: HotelInput; title: string; busy: boolean; onSave: (f: HotelInput) => void; onCancel: () => void }) {
  const [f, setF] = useState<HotelInput>(initial);
  const set = (p: Partial<HotelInput>) => setF((x) => ({ ...x, ...p }));
  const toggle = (key: "roomTypes" | "occupancy", v: string) => set({ [key]: (f[key] ?? []).includes(v) ? (f[key] ?? []).filter((x) => x !== v) : [...(f[key] ?? []), v] } as Partial<HotelInput>);
  return (
    <div className="rounded-2xl border border-[#16a9c7] bg-white p-5 shadow-sm">
      <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{title}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className="text-xs text-slate-600">Hotel name<input value={f.name} onChange={(e) => set({ name: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Category (★)<select value={f.stars ?? 4} onChange={(e) => set({ stars: parseInt(e.target.value) })} className={inp + " w-full"}>{STARS.map((s) => <option key={s} value={s}>{s}★</option>)}</select></label>
        <label className="text-xs text-slate-600">Default currency<select value={currencyValue(f.currency)} onChange={(e) => set({ currency: e.target.value })} className={inp + " w-full"}>{currencyOptions(f.currency).map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
        <label className="text-xs text-slate-600">Country<input value={f.country ?? ""} onChange={(e) => set({ country: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">City<input value={f.city ?? ""} onChange={(e) => set({ city: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Contract until<input type="date" value={f.contractUntil ?? ""} onChange={(e) => set({ contractUntil: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Website<input value={f.website ?? ""} onChange={(e) => set({ website: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Phone<input value={f.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Address<input value={f.address ?? ""} onChange={(e) => set({ address: e.target.value })} className={inp + " w-full"} /></label>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div><div className="text-xs font-semibold text-slate-600">Room types</div><div className="mt-1 flex flex-wrap gap-1">{["STD", "Deluxe", "Family", "Suite", "Boutique", "Apart"].map((r) => <label key={r} className={`cursor-pointer rounded-lg border px-2 py-1 text-xs ${(f.roomTypes ?? []).includes(r) ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-600"}`}><input type="checkbox" className="mr-1" checked={(f.roomTypes ?? []).includes(r)} onChange={() => toggle("roomTypes", r)} />{r}</label>)}</div></div>
        <div><div className="text-xs font-semibold text-slate-600">Allowed occupancy</div><div className="mt-1 flex flex-wrap gap-1">{OCC.map((o) => <label key={o} className={`cursor-pointer rounded-lg border px-2 py-1 text-xs ${(f.occupancy ?? []).includes(o) ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-600"}`}><input type="checkbox" className="mr-1" checked={(f.occupancy ?? []).includes(o)} onChange={() => toggle("occupancy", o)} />{o}</label>)}</div></div>
      </div>
      <label className="mt-3 block text-xs text-slate-600">Child policy<input value={f.childPolicy ?? ""} onChange={(e) => set({ childPolicy: e.target.value })} className={inp + " w-full"} /></label>
      <label className="mt-2 block text-xs text-slate-600">Notes<textarea value={f.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} rows={2} className={inp + " w-full"} /></label>
      <div className="mt-3 flex gap-2"><button onClick={() => { if (!f.name?.trim()) return; onSave(f); }} disabled={busy} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "…" : "Save"}</button><button onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button></div>
    </div>
  );
}

function HotelDetail({ h, rates, stops, contacts, canEdit, busy, wrap, onBack, today }: { h: H; rates: Rate[]; stops: Stop[]; contacts: Contact[]; canEdit: boolean; busy: boolean; wrap: (fn: () => Promise<unknown>) => Promise<void>; onBack: () => void; today: string }) {
  const [tab, setTab] = useState<"main" | "contacts" | "rooms" | "rates" | "policy">("main");
  const [editMain, setEditMain] = useState(false);
  const toInput = (x: H): HotelInput => ({ name: x.name, city: x.city ?? "", country: x.country ?? "", stars: x.stars ?? 4, currency: x.currency, website: x.website ?? "", phone: x.phone ?? "", address: x.address ?? "", contractUntil: x.contract_until ?? "", roomTypes: x.room_types ?? [], occupancy: x.occupancy ?? [], childPolicy: x.child_policy ?? "", notes: x.notes ?? "" });

  // rate editor
  const [rEdit, setREdit] = useState<string | null>(null);
  const blankRate = (): RateInput => ({ hotelId: h.id, market: "group", board: "BB", currency: h.currency, single: 0, doubleSuppl: 0, extraBed: 0, validFrom: today, validTo: "" });
  const [rf, setRf] = useState<RateInput>(blankRate());
  const rNew = () => { setRf(blankRate()); setREdit(""); };
  const rEditOpen = (r: Rate) => { setRf({ hotelId: h.id, market: r.market, board: r.board, currency: r.currency, single: num(r.sgl), doubleSuppl: num(r.dbl_twin) - num(r.sgl), extraBed: num(r.exb), triple: r.trpl, validFrom: r.valid_from, validTo: r.valid_to, contractRef: r.contract_ref ?? "" }); setREdit(r.id); };
  const prev = derivePreview(num(rf.single), num(rf.doubleSuppl), num(rf.extraBed), 2);
  // NATIVE-CATALOGUE-DIALOGS-01 — the row awaiting confirmation. null = no dialog, and no write
  // has been started: the destructive call lives ONLY in the dialog's confirm handler.
  const [stopDialog, setStopDialog] = useState<Stop | null>(null);
  // NIT-1 — the rate delete was the last native confirm on this screen. Same shape as the others.
  const [rateDialog, setRateDialog] = useState<Rate | null>(null);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onBack} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700">← Hotels</button>
        <h2 className="text-lg font-bold text-[#1b2c46]">{h.name}</h2>
        <span className="text-amber-500">{h.stars ? `${h.stars}★` : ""}</span>
        <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${h.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{h.active ? "Active" : "Passive"}</span>
        {canEdit && <button onClick={() => wrap(() => setHotelActive(h.id, !h.active))} disabled={busy} className="ml-auto text-xs text-slate-500 hover:underline">{h.active ? "deactivate" : "activate"}</button>}
      </div>
      <div className="flex flex-wrap gap-1 border-b border-slate-200">
        {([["main", "Main"], ["contacts", `Contacts (${contacts.length})`], ["rooms", "Rooms & occupancy"], ["rates", `Rates (${rates.length})`], ["policy", "Policies & stop-sale"]] as const).map(([k, l]) => (
          <button key={k} id={`hotel-tab-${k}`} onClick={() => setTab(k)} className={`px-3 py-2 text-sm font-semibold ${tab === k ? "border-b-2 border-[#16a9c7] text-[#0c6f84]" : "text-slate-500"}`}>{l}</button>
        ))}
      </div>

      {tab === "main" && (editMain
        ? <HotelForm initial={toInput(h)} title="Edit hotel" busy={busy} onCancel={() => setEditMain(false)} onSave={(f) => wrap(async () => { const r = await updateHotel(h.id, f); if (!r.ok) return r; setEditMain(false); })} />
        : <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
            <div className="grid grid-cols-2 gap-x-8 gap-y-1 sm:grid-cols-3">
              <F k="Country / City" v={`${h.country ?? "—"} / ${h.city ?? "—"}`} /><F k="Category" v={h.stars ? `${h.stars}★` : "—"} /><F k="Default currency" v={h.currency} />
              <F k="Website" v={h.website ?? "—"} /><F k="Phone" v={h.phone ?? "—"} /><F k="Contract until" v={h.contract_until ?? "none"} /><F k="Address" v={h.address ?? "—"} />
            </div>
            {h.notes && <p className="mt-2 text-xs text-slate-500">{h.notes}</p>}
            {canEdit && <button onClick={() => setEditMain(true)} className="mt-3 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Edit</button>}
          </div>)}

      {tab === "rooms" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
          <div className="text-xs font-semibold text-slate-600">Room types</div><div className="mt-1 flex flex-wrap gap-1">{(h.room_types ?? []).map((r) => <span key={r} className="rounded bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">{r}</span>)}{(h.room_types ?? []).length === 0 && <span className="text-slate-400">—</span>}</div>
          <div className="mt-3 text-xs font-semibold text-slate-600">Allowed occupancy</div><div className="mt-1 flex flex-wrap gap-1">{(h.occupancy ?? []).map((o) => <span key={o} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{o}</span>)}{(h.occupancy ?? []).length === 0 && <span className="text-slate-400">—</span>}</div>
          <p className="mt-3 text-xs text-slate-400">Occupancy drives pricing: SGL → single rate · DBL/TWN → DBL PP · DBL+EXB → triple cost (single+suppl+extra bed). Edit on the Main tab.</p>
        </div>
      )}

      {tab === "policy" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
          <F k="Child discount (this hotel)" v={h.child_policy ?? "system default"} />
          <h4 className="mt-3 text-xs font-bold uppercase tracking-wide text-slate-500">Stop-sale</h4>
          <table className="mt-1 w-full text-sm">
            <tbody>
              {stops.map((s) => (
                <tr key={s.id} className="border-t border-slate-100"><td className="py-1.5">{s.date_from} → {s.date_to}</td><td>{s.room_type ?? "all rooms"}</td><td>{s.market ?? "all markets"}</td><td className="text-xs text-slate-500">{s.reason ?? "—"}</td><td className="text-right">{canEdit && <button onClick={() => setStopDialog(s)} className="text-xs text-slate-400 hover:text-red-600">✕</button>}</td></tr>
              ))}
              {stops.length === 0 && <tr><td colSpan={5} className="py-2 text-amber-700">None entered — the engine warns &quot;availability unknown&quot; (does not block).</td></tr>}
            </tbody>
          </table>
          {canEdit && <StopForm hotelId={h.id} roomTypes={h.room_types ?? []} busy={busy} wrap={wrap} />}
        </div>
      )}

      {tab === "contacts" && <ContactsTab hotelId={h.id} contacts={contacts} canEdit={canEdit} busy={busy} wrap={wrap} />}

      {tab === "rates" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="py-1">●</th><th>From</th><th>To</th><th>Board</th><th>Market</th><th className="text-right">Single</th><th className="text-right">Dbl suppl</th><th className="text-right">Extra bed</th><th>Cur</th><th></th></tr></thead>
            <tbody>
              {rates.map((r) => {
                const st = rateStatus(r.valid_from, r.valid_to, today);
                return (
                  <tr key={r.id} className={`border-t border-slate-100 ${r.active ? "" : "opacity-50"}`}>
                    <td className="py-1.5" title={st}><span className={`inline-block h-2 w-2 rounded-full ${statusColor[st]}`} /></td>
                    <td>{r.valid_from}</td><td>{r.valid_to}</td><td>{r.board}</td><td>{r.market}</td>
                    <td className="text-right tabular-nums">{num(r.sgl)}</td><td className="text-right tabular-nums">{num(r.dbl_twin) - num(r.sgl)}</td><td className="text-right tabular-nums">{num(r.exb)}</td><td>{r.currency}</td>
                    <td className="text-right">{canEdit && <span className="flex justify-end gap-2 text-xs"><button onClick={() => rEditOpen(r)} className="font-semibold text-[#0c6f84] hover:underline">edit</button><button onClick={() => wrap(() => setRateActive(r.id, !r.active))} className="text-slate-500 hover:underline">{r.active ? "off" : "on"}</button><button onClick={() => setRateDialog(r)} className="text-slate-400 hover:text-red-600">✕</button></span>}</td>
                  </tr>
                );
              })}
              {rates.length === 0 && <tr><td colSpan={10} className="py-3 text-center text-slate-400">No rates yet.</td></tr>}
            </tbody>
          </table>
          {canEdit && (rEdit !== null
            ? <div className="mt-3 rounded-xl border border-[#16a9c7] p-3">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <label className="text-xs text-slate-600">Market<select value={rf.market} onChange={(e) => setRf({ ...rf, market: e.target.value })} className={inp + " w-full"}><option value="group">group</option><option value="individual">individual</option></select></label>
                  <label className="text-xs text-slate-600">Board<select value={rf.board} onChange={(e) => setRf({ ...rf, board: e.target.value })} className={inp + " w-full"}>{["RO", "BB", "HB", "FB"].map((b) => <option key={b}>{b}</option>)}</select></label>
                  <label className="text-xs text-slate-600">Valid from<input type="date" value={rf.validFrom} onChange={(e) => setRf({ ...rf, validFrom: e.target.value })} className={inp + " w-full"} /></label>
                  <label className="text-xs text-slate-600">Valid to<input type="date" value={rf.validTo} onChange={(e) => setRf({ ...rf, validTo: e.target.value })} className={inp + " w-full"} /></label>
                  <label className="text-xs text-slate-600">Single / night<NumberField emptyAsZero min={0} step="any" value={rf.single} onChange={(v) => setRf({ ...rf, single: v ?? 0 })} className={inp + " w-full"} /></label>
                  <label className="text-xs text-slate-600">Double supplement<NumberField emptyAsZero min={0} step="any" value={rf.doubleSuppl} onChange={(v) => setRf({ ...rf, doubleSuppl: v ?? 0 })} className={inp + " w-full"} /></label>
                  <label className="text-xs text-slate-600">Extra bed<NumberField emptyAsZero min={0} step="any" value={rf.extraBed} onChange={(v) => setRf({ ...rf, extraBed: v ?? 0 })} className={inp + " w-full"} /></label>
                  <label className="text-xs text-slate-600">Currency<select value={currencyValue(rf.currency)} onChange={(e) => setRf({ ...rf, currency: e.target.value })} className={inp + " w-full"}>{currencyOptions(rf.currency).map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
                  <label className="text-xs text-slate-600">Contract ref<input value={rf.contractRef ?? ""} onChange={(e) => setRf({ ...rf, contractRef: e.target.value })} className={inp + " w-full"} /></label>
                </div>
                <div className="mt-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-600">Preview (2 nts): DBL pp <b>{prev.dblPP}</b> · Single suppl <b>{prev.ss}</b> · DBL+EXB pp <b>{prev.exbPP}</b></div>
                <div className="mt-2 flex gap-2"><button onClick={() => wrap(async () => { const r = await saveHotelRate(rEdit || null, { ...rf, single: Math.max(0, rf.single ?? 0), doubleSuppl: Math.max(0, rf.doubleSuppl ?? 0), extraBed: Math.max(0, rf.extraBed ?? 0) }); if (!r.ok) return r; setREdit(null); })} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Save rate</button><button onClick={() => setREdit(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">Cancel</button></div>
              </div>
            : <button onClick={rNew} className="mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add rate</button>)}
          <p className="mt-2 text-xs text-slate-400">Stored as Single + Double-supplement + Extra bed. The engine prices each night by the rate valid that night (newest wins on overlap). Group rate auto-applies from 10 rooms.</p>
        </div>
      )}
      {rateDialog && (
        <ConfirmDialog
          id="hotel-rate-delete"
          title={DELETE_HOTEL_RATE_TITLE}
          question={deleteHotelRateQuestion(rateDialog.market, rateDialog.board, rateDialog.currency, rateDialog.valid_from, rateDialog.valid_to)}
          body={DELETE_HOTEL_RATE_BODY}
          confirmLabel={DELETE_HOTEL_RATE_CONFIRM}
          cancelLabel={DELETE_HOTEL_RATE_CANCEL}
          busy={busy}
          fallbackFocusId="hotel-tab-rates"
          onCancel={() => setRateDialog(null)}
          onConfirm={() => { if (!canEdit) return; const r = rateDialog; setRateDialog(null); wrap(() => deleteHotelRate(r.id)); }}
        />
      )}
      {stopDialog && (
        <ConfirmDialog
          id="hotel-stop-sale-delete"
          title={DELETE_STOP_SALE_TITLE}
          question={deleteStopSaleQuestion(stopDialog.date_from, stopDialog.date_to, stopDialog.room_type, stopDialog.market)}
          body={DELETE_STOP_SALE_BODY}
          confirmLabel={DELETE_STOP_SALE_CONFIRM}
          cancelLabel={DELETE_STOP_SALE_CANCEL}
          busy={busy}
          fallbackFocusId="hotel-tab-policy"
          onCancel={() => setStopDialog(null)}
          onConfirm={() => { if (!canEdit) return; const s = stopDialog; setStopDialog(null); wrap(() => deleteStopSale(s.id)); }}
        />
      )}
    </div>
  );
}

// RP4 §2 — the stop-sale form now exposes ROOM TYPE (was display-only before): blank = "all room
// types" (stored NULL, unchanged legacy behaviour); a specific type scopes the stop-sale to that
// room type only. Options come from this hotel's own room_types so no free-text typos creep in.
function StopForm({ hotelId, roomTypes, busy, wrap }: { hotelId: string; roomTypes: string[]; busy: boolean; wrap: (fn: () => Promise<unknown>) => Promise<void> }) {
  const [open, setOpen] = useState(false); const [f, setF] = useState<StopInput>({ hotelId, dateFrom: "", dateTo: "" });
  return open ? (
    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
      <input type="date" aria-label="Stop-sale from" value={f.dateFrom} onChange={(e) => setF({ ...f, dateFrom: e.target.value })} className={inp} />
      <input type="date" aria-label="Stop-sale to" value={f.dateTo} onChange={(e) => setF({ ...f, dateTo: e.target.value })} className={inp} />
      <select value={f.roomType ?? ""} onChange={(e) => setF({ ...f, roomType: e.target.value || null })} className={inp} aria-label="Room type"><option value="">all room types</option>{roomTypes.map((rt) => <option key={rt} value={rt}>{rt}</option>)}</select>
      <select value={f.market ?? ""} onChange={(e) => setF({ ...f, market: e.target.value || null })} className={inp} aria-label="Market"><option value="">all markets</option><option value="group">group</option><option value="individual">individual</option></select>
      <input placeholder="Reason" aria-label="Reason" onChange={(e) => setF({ ...f, reason: e.target.value })} className={inp} />
      <div className="flex gap-2"><button onClick={() => { if (!f.dateFrom || !f.dateTo) return; wrap(async () => { const r = await saveStopSale(f); if (!r.ok) return r; setOpen(false); setF({ hotelId, dateFrom: "", dateTo: "" }); }); }} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Add</button><button onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">Cancel</button></div>
    </div>
  ) : <button onClick={() => setOpen(true)} className="mt-2 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add stop-sale</button>;
}

function ContactsTab({ hotelId, contacts, canEdit, busy, wrap }: { hotelId: string; contacts: Contact[]; canEdit: boolean; busy: boolean; wrap: (fn: () => Promise<unknown>) => Promise<void> }) {
  const [add, setAdd] = useState(false); const [f, setF] = useState<HotelContactInput>({ hotelId });
  // NATIVE-CATALOGUE-DIALOGS-01 — see the stop-sale dialog above: null means nothing was started.
  const [contactDialog, setContactDialog] = useState<Contact | null>(null);
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <table className="w-full text-sm">
        <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="py-1">Name</th><th>Position</th><th>Mobile</th><th>Email</th><th>DOB</th><th>Remind</th><th></th></tr></thead>
        <tbody>
          {contacts.map((c) => (
            <tr key={c.id} className={`border-t border-slate-100 ${c.active ? "" : "opacity-50"}`}>
              <td className="py-1.5 font-medium">{[c.first_name, c.last_name].filter(Boolean).join(" ") || "—"}</td><td>{c.position ?? "—"}</td><td>{c.mobile ?? "—"}</td><td className="text-xs">{c.email ?? "—"}</td><td>{c.dob ?? "—"}</td><td>{c.birthday_remind ? "🔔" : "—"}</td>
              <td className="text-right">{canEdit && <button onClick={() => setContactDialog(c)} className="text-xs text-slate-400 hover:text-red-600">✕</button>}</td>
            </tr>
          ))}
          {contacts.length === 0 && <tr><td colSpan={7} className="py-2 text-center text-slate-400">No contacts.</td></tr>}
        </tbody>
      </table>
      {canEdit && (add
        ? <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <input placeholder="First name" onChange={(e) => setF({ ...f, firstName: e.target.value })} className={inp} />
            <input placeholder="Last name" onChange={(e) => setF({ ...f, lastName: e.target.value })} className={inp} />
            <input placeholder="Position" onChange={(e) => setF({ ...f, position: e.target.value })} className={inp} />
            <input placeholder="Mobile" onChange={(e) => setF({ ...f, mobile: e.target.value })} className={inp} />
            <input placeholder="Email" onChange={(e) => setF({ ...f, email: e.target.value })} className={inp} />
            <input type="date" onChange={(e) => setF({ ...f, dob: e.target.value })} className={inp} />
            <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" onChange={(e) => setF({ ...f, birthdayRemind: e.target.checked })} /> Birthday reminder</label>
            <div className="flex gap-2"><button onClick={() => wrap(async () => { const r = await saveHotelContact(null, f); if (!r.ok) return r; setAdd(false); setF({ hotelId }); })} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Add</button><button onClick={() => setAdd(false)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">Cancel</button></div>
          </div>
        : <button onClick={() => setAdd(true)} className="mt-2 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add contact</button>)}
      {contactDialog && (
        <ConfirmDialog
          id="hotel-contact-delete"
          title={DELETE_HOTEL_CONTACT_TITLE}
          question={deleteHotelContactQuestion([contactDialog.first_name, contactDialog.last_name].filter(Boolean).join(" "))}
          body={DELETE_HOTEL_CONTACT_BODY}
          confirmLabel={DELETE_HOTEL_CONTACT_CONFIRM}
          cancelLabel={DELETE_HOTEL_CONTACT_CANCEL}
          busy={busy}
          fallbackFocusId="hotel-tab-contacts"
          onCancel={() => setContactDialog(null)}
          onConfirm={() => { if (!canEdit) return; const c = contactDialog; setContactDialog(null); wrap(() => deleteHotelContact(c.id)); }}
        />
      )}
    </div>
  );
}

const F = ({ k, v }: { k: string; v: string }) => (<div className="border-b border-dashed border-slate-100 py-1"><span className="text-xs text-slate-500">{k}</span><div className="font-medium text-[#1b2c46]">{v}</div></div>);
