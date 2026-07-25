"use client";

import { useState, useMemo } from "react";
import PageHeader from "@/components/nav/PageHeader";
import { useRouter } from "next/navigation";
import { inp } from "@/components/ui";
import NumberField from "@/components/ui/NumberField";
import { currencyOptions, currencyValue } from "@/lib/money/currencies";
import { formatDMY } from "@/lib/format/date";
import { HALAL, MENU_TYPES, APPLIES, CUISINES } from "@/lib/restaurant/menu";
import { normalizeCuisines, cuisinesLabel } from "@/lib/restaurant/cuisines";
import MealDefaultsSection, { type MealDefaultRow } from "./MealDefaultsSection";
import CountrySelect from "@/components/ui/CountrySelect";
import { resolveCatalogCountryCode, catalogCountryLabel } from "@/lib/catalog/countryScope";
import {
  createRestaurant, updateRestaurant, setRestaurantActive, saveMenu, setMenuActive, saveContact, setContactActive,
  type RestaurantInput, type MenuInput, type RContactInput,
} from "./actions";

type R = { id: string; code: string | null; name: string; country: string | null; country_code: string | null; home_office_id: string | null; city: string | null; cuisine: string | null; cuisines: string[] | null; capacity: number; halal: string; availability: string | null; phone: string | null; email: string | null; website: string | null; address: string | null; commissionable: boolean; commission_pct: number; commission_note: string | null; notes: string | null; active: boolean };
type Menu = { id: string; restaurant_id: string; name: string; menu_type: string; applies: string; cost_pp: number; currency: string; valid_to: string | null; min_pax: number; under_min_price: number; guide_free_min: number; content: string | null; active: boolean };
type Contact = { id: string; restaurant_id: string; first_name: string | null; last_name: string | null; position: string | null; mobile: string | null; email: string | null; note: string | null; is_call_ahead: boolean; active: boolean };

const halalColor: Record<string, string> = { "Fully halal": "bg-emerald-100 text-emerald-700", "Halal available": "bg-amber-100 text-amber-800", "Not halal": "bg-slate-100 text-slate-600" };
const blankR = (): RestaurantInput => ({ name: "", country: "Azerbaijan", countryCode: "AZ", homeOfficeId: null, city: "", cuisine: "Azerbaijani", cuisines: ["Azerbaijani"], capacity: 0, halal: "Not halal", availability: "On request", commissionable: false, commissionPct: 0 });

export default function RestaurantsClient({ restaurants, menus, contacts, canEdit, mealDefaults, offices }: { restaurants: R[]; menus: Menu[]; contacts: Contact[]; canEdit: boolean; mealDefaults: MealDefaultRow[]; offices: { id: string; name: string }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);     // selected restaurant id (detail)
  const [creating, setCreating] = useState(false);

  async function wrap(fn: () => Promise<unknown>) {
    setBusy(true); setMsg(null);
    try { await fn(); router.refresh(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  // filters
  const [q, setQ] = useState(""); const [fCity, setFCity] = useState(""); const [fCui, setFCui] = useState("");
  const [fHalal, setFHalal] = useState(""); const [fComm, setFComm] = useState(""); const [fActive, setFActive] = useState("");
  const cities = useMemo(() => [...new Set(restaurants.map((r) => r.city).filter(Boolean))] as string[], [restaurants]);
  const cuisines = useMemo(() => [...new Set(restaurants.flatMap((r) => (r.cuisines?.length ? r.cuisines : (r.cuisine ? [r.cuisine] : []))))] as string[], [restaurants]);
  const rows = restaurants.filter((r) => {
    const cuiSet = r.cuisines?.length ? r.cuisines : (r.cuisine ? [r.cuisine] : []);
    if (q && !`${r.name} ${r.city ?? ""} ${cuiSet.join(" ")}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (fCity && r.city !== fCity) return false;
    if (fCui && !cuiSet.includes(fCui)) return false;
    if (fHalal && r.halal !== fHalal) return false;
    if (fComm && (r.commissionable ? "1" : "0") !== fComm) return false;
    if (fActive && (r.active ? "1" : "0") !== fActive) return false;
    return true;
  });

  const current = restaurants.find((r) => r.id === sel) ?? null;

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Restaurants" }]}
          title="Suppliers · Restaurants"
          description="Menus, halal status, group minimums & commissions. A chosen menu becomes a per-person meal line in the quotation (under-min & guide-free rules apply)."
          actions={canEdit && !current && !creating && <button onClick={() => { setCreating(true); setSel(null); }} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New restaurant</button>}
        />

        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}
        {!canEdit && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Read-only — only Admin / Master / Supervisor can edit the catalogue.</div>}

        {/* CREATE */}
        {creating && <RestaurantForm initial={blankR()} title="New restaurant" offices={offices} busy={busy} onCancel={() => setCreating(false)}
          onSave={(f) => wrap(async () => { const id = await createRestaurant(f); setCreating(false); setSel(id); })} />}

        {/* DETAIL */}
        {current && !creating && (
          <Detail r={current} menus={menus.filter((m) => m.restaurant_id === current.id)} contacts={contacts.filter((c) => c.restaurant_id === current.id)}
            canEdit={canEdit} busy={busy} wrap={wrap} onBack={() => setSel(null)} offices={offices} />
        )}

        {/* LIST */}
        {!current && !creating && (
          <>
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="⌕ Search…" className={inp + " w-48"} />
              <select value={fCity} onChange={(e) => setFCity(e.target.value)} className={inp}><option value="">City: all</option>{cities.map((c) => <option key={c}>{c}</option>)}</select>
              <select value={fCui} onChange={(e) => setFCui(e.target.value)} className={inp}><option value="">Cuisine: all</option>{cuisines.map((c) => <option key={c}>{c}</option>)}</select>
              <select value={fHalal} onChange={(e) => setFHalal(e.target.value)} className={inp}><option value="">Halal: all</option>{HALAL.map((h) => <option key={h}>{h}</option>)}</select>
              <select value={fComm} onChange={(e) => setFComm(e.target.value)} className={inp}><option value="">Commission: all</option><option value="1">Commissionable</option><option value="0">Prepaid menu</option></select>
              <select value={fActive} onChange={(e) => setFActive(e.target.value)} className={inp}><option value="">Status: all</option><option value="1">Active</option><option value="0">Passive</option></select>
              <span className="ml-auto text-xs text-slate-500">{rows.length} of {restaurants.length}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2">Restaurant</th><th>City</th><th>Cuisine</th><th className="text-right">Cap.</th><th>Halal</th><th className="text-right">Menus</th><th className="text-right">From</th><th>Commission</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.map((r) => {
                    const ms = menus.filter((m) => m.restaurant_id === r.id && m.active);
                    const from = ms.length ? Math.min(...ms.map((m) => Number(m.cost_pp))) : 0;
                    return (
                      <tr key={r.id} onClick={() => setSel(r.id)} className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${r.active ? "" : "opacity-50"}`}>
                        <td className="px-3 py-2 font-semibold text-[#1b2c46]">{r.name}</td>
                        <td>{r.city ?? "—"}</td>
                        <td><span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">{cuisinesLabel(r) || "—"}</span></td>
                        <td className="text-right tabular-nums">{r.capacity || "—"}</td>
                        <td><span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${halalColor[r.halal]}`}>{r.halal}</span></td>
                        <td className="text-right tabular-nums">{r.commissionable && ms.length === 0 ? <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-700">comm</span> : ms.length}</td>
                        <td className="text-right tabular-nums">{from ? `${from}` : "—"}</td>
                        <td>{r.commissionable ? <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[11px] font-semibold text-purple-700">{r.commission_pct}% commission</span> : <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">prepaid menu</span>}</td>
                        <td>{r.active ? <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">Active</span> : <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">Passive</span>}</td>
                      </tr>
                    );
                  })}
                  {rows.length === 0 && <tr><td colSpan={9} className="px-3 py-6 text-center text-slate-400">No restaurants match.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          <MealDefaultsSection defaults={mealDefaults} offices={offices} canEdit={canEdit} />
          </>
        )}
      </div>
    </main>
  );
}

/* ---------- restaurant main/commission form ---------- */
function RestaurantForm({ initial, title, busy, onSave, onCancel, offices }: { initial: RestaurantInput; title: string; busy: boolean; onSave: (f: RestaurantInput) => void; onCancel: () => void; offices: { id: string; name: string }[] }) {
  const [f, setF] = useState<RestaurantInput>(initial);
  const set = (p: Partial<RestaurantInput>) => setF((x) => ({ ...x, ...p }));
  const curCuisines = normalizeCuisines(f.cuisines, f.cuisine);          // selected, in order (first = primary)
  const restCuisines = CUISINES.filter((c) => !curCuisines.includes(c)); // remaining suggestions
  return (
    <div className="rounded-2xl border border-[#16a9c7] bg-white p-5 shadow-sm">
      <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{title}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className="text-xs text-slate-600">Name<input value={f.name} onChange={(e) => set({ name: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Code<input value={f.code ?? ""} onChange={(e) => set({ code: e.target.value })} className={inp + " w-full"} /></label>
        <div className="text-xs text-slate-600 sm:col-span-3">
          <div id="cuisines-lbl" className="mb-1">Cuisines <span className="text-slate-500">(select all that apply — the first ★ is primary; type to add a custom one)</span></div>
          <div role="group" aria-labelledby="cuisines-lbl" className="flex flex-wrap items-center gap-1.5">
            {curCuisines.map((c, i) => (
              <button type="button" key={"on-" + c} aria-pressed={true} aria-label={i === 0 ? `${c} (primary)` : c}
                onClick={() => set({ cuisines: curCuisines.filter((x) => x !== c) })}
                className="rounded-full border border-[#0c6f84] bg-[#0c6f84] px-2 py-0.5 text-[11px] font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16a9c7] focus-visible:ring-offset-1">{i === 0 && <span aria-hidden>★ </span>}{c}</button>
            ))}
            {curCuisines.length > 0 && restCuisines.length > 0 && <span aria-hidden className="mx-0.5 text-slate-300">|</span>}
            {restCuisines.map((c) => (
              <button type="button" key={"off-" + c} aria-pressed={false}
                onClick={() => set({ cuisines: [...curCuisines, c] })}
                className="rounded-full border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 hover:border-[#16a9c7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16a9c7] focus-visible:ring-offset-1">{c}</button>
            ))}
            <input aria-label="Add a custom cuisine" placeholder="+ custom…" className={inp + " w-24 text-[11px]"}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); const v = e.currentTarget.value.trim(); if (v && !curCuisines.includes(v)) set({ cuisines: [...curCuisines, v] }); e.currentTarget.value = ""; } }} />
          </div>
        </div>
        <label className="text-xs text-slate-600">Country<CountrySelect value={f.countryCode} onChange={(code) => set({ countryCode: code ?? "", country: code ? catalogCountryLabel(code) : "" })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Home office <span className="text-slate-400">(sort hint — never hides suppliers)</span><select value={f.homeOfficeId ?? ""} onChange={(e) => set({ homeOfficeId: e.target.value || null })} className={inp + " w-full"}><option value="">— (all offices)</option>{offices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        <label className="text-xs text-slate-600">City<input value={f.city ?? ""} onChange={(e) => set({ city: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Max capacity (pax)<NumberField emptyAsZero value={f.capacity} onChange={(v) => set({ capacity: v ?? 0 })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Halal<select value={f.halal} onChange={(e) => set({ halal: e.target.value })} className={inp + " w-full"}>{HALAL.map((h) => <option key={h}>{h}</option>)}</select></label>
        <label className="text-xs text-slate-600">Availability<input value={f.availability ?? ""} onChange={(e) => set({ availability: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Phone<input value={f.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Email<input value={f.email ?? ""} onChange={(e) => set({ email: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Website<input value={f.website ?? ""} onChange={(e) => set({ website: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Address<input value={f.address ?? ""} onChange={(e) => set({ address: e.target.value })} className={inp + " w-full"} /></label>
      </div>
      <div className="mt-3 rounded-xl border border-purple-200 bg-purple-50 p-3">
        <label className="flex items-center gap-2 text-xs font-semibold text-purple-800"><input type="checkbox" checked={!!f.commissionable} onChange={(e) => set({ commissionable: e.target.checked })} /> Commissionable (no prepaid menu — clients pay, restaurant pays us commission, entered per reservation into P/L)</label>
        {f.commissionable && (
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="text-xs text-slate-600">Typical commission %<NumberField emptyAsZero step="any" value={f.commissionPct} onChange={(v) => set({ commissionPct: v ?? 0 })} className={inp + " w-full"} /></label>
            <label className="col-span-2 text-xs text-slate-600">Commission note<input value={f.commissionNote ?? ""} onChange={(e) => set({ commissionNote: e.target.value })} className={inp + " w-full"} /></label>
          </div>
        )}
      </div>
      <label className="mt-3 block text-xs text-slate-600">Notes<textarea value={f.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} rows={2} className={inp + " w-full"} /></label>
      <div className="mt-3 flex gap-2">
        <button onClick={() => { if (!f.name?.trim()) return; onSave(f); }} disabled={busy} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "…" : "Save"}</button>
        <button onClick={onCancel} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
      </div>
    </div>
  );
}

/* ---------- detail with tabs ---------- */
function Detail({ r, menus, contacts, canEdit, busy, wrap, onBack, offices }: { r: R; menus: Menu[]; contacts: Contact[]; canEdit: boolean; busy: boolean; wrap: (fn: () => Promise<unknown>) => Promise<void>; onBack: () => void; offices: { id: string; name: string }[] }) {
  const [tab, setTab] = useState<"main" | "contacts" | "menus">("main");
  const [editMain, setEditMain] = useState(false);
  const toInput = (x: R): RestaurantInput => ({ code: x.code ?? "", name: x.name, country: x.country ?? "", countryCode: x.country_code ?? resolveCatalogCountryCode(x.country) ?? "", homeOfficeId: x.home_office_id ?? null, city: x.city ?? "", cuisine: x.cuisine ?? "", cuisines: x.cuisines ?? (x.cuisine ? [x.cuisine] : []), capacity: x.capacity, halal: x.halal, availability: x.availability ?? "", phone: x.phone ?? "", email: x.email ?? "", website: x.website ?? "", address: x.address ?? "", commissionable: x.commissionable, commissionPct: x.commission_pct, commissionNote: x.commission_note ?? "", notes: x.notes ?? "" });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onBack} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700">← Restaurants</button>
        <h2 className="text-lg font-bold text-[#1b2c46]">{r.name}</h2>
        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">{cuisinesLabel(r) || "—"}</span>
        <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${r.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{r.active ? "Active" : "Passive"}</span>
        {canEdit && <button onClick={() => wrap(() => setRestaurantActive(r.id, !r.active))} disabled={busy} className="ml-auto text-xs text-slate-500 hover:underline">{r.active ? "deactivate" : "activate"}</button>}
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        {([["main", "Main + commission"], ["contacts", `Contacts (${contacts.length})`], ["menus", `Menus (${menus.length})`]] as const).map(([k, lbl]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-sm font-semibold ${tab === k ? "border-b-2 border-[#16a9c7] text-[#0c6f84]" : "text-slate-500"}`}>{lbl}</button>
        ))}
      </div>

      {tab === "main" && (editMain
        ? <RestaurantForm initial={toInput(r)} title="Edit restaurant" offices={offices} busy={busy} onCancel={() => setEditMain(false)} onSave={(f) => wrap(async () => { await updateRestaurant(r.id, f); setEditMain(false); })} />
        : (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
            <div className="grid grid-cols-2 gap-x-8 gap-y-1 sm:grid-cols-3">
              <Field k="Country / City" v={`${catalogCountryLabel(r.country_code) || r.country || "—"} / ${r.city ?? "—"}`} />
              <Field k="Home office (sort hint)" v={offices.find((o) => o.id === r.home_office_id)?.name ?? "—"} />
              <Field k="Max capacity" v={r.capacity ? `${r.capacity} pax` : "—"} />
              <Field k="Halal" v={r.halal} />
              <Field k="Availability" v={r.availability ?? "—"} />
              <Field k="Phone / Email" v={`${r.phone ?? "—"} · ${r.email ?? "—"}`} />
              <Field k="Website" v={r.website ?? "—"} />
              <Field k="Address" v={r.address ?? "—"} />
              <Field k="Commissionable" v={r.commissionable ? `Yes — ${r.commission_pct}% ${r.commission_note ? `(${r.commission_note})` : ""}` : "No — prepaid menu"} />
            </div>
            {r.notes && <p className="mt-2 text-xs text-slate-500">{r.notes}</p>}
            {r.commissionable && <p className="mt-2 rounded-lg bg-purple-50 px-3 py-2 text-xs text-purple-800">Commission is entered <b>during/after the tour</b> (clients pay themselves), into the reservation P/L and the commission report.</p>}
            {canEdit && <button onClick={() => setEditMain(true)} className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Edit</button>}
          </div>
        ))}

      {tab === "contacts" && <ContactsTab r={r} contacts={contacts} canEdit={canEdit} busy={busy} wrap={wrap} />}
      {tab === "menus" && <MenusTab r={r} menus={menus} canEdit={canEdit} busy={busy} wrap={wrap} />}
    </div>
  );
}

const Field = ({ k, v }: { k: string; v: string }) => (
  <div className="border-b border-dashed border-slate-100 py-1"><span className="text-xs text-slate-500">{k}</span><div className="font-medium text-[#1b2c46]">{v}</div></div>
);

/* ---------- contacts tab ---------- */
function ContactsTab({ r, contacts, canEdit, busy, wrap }: { r: R; contacts: Contact[]; canEdit: boolean; busy: boolean; wrap: (fn: () => Promise<unknown>) => Promise<void> }) {
  const [add, setAdd] = useState(false);
  const [f, setF] = useState<RContactInput>({ restaurantId: r.id });
  const set = (p: Partial<RContactInput>) => setF((x) => ({ ...x, ...p }));
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="py-1">Name</th><th>Position</th><th>Mobile</th><th>Email</th><th>Note</th><th title="Default contact for the Guide Operation Sheet">Call-ahead</th><th></th></tr></thead>
          <tbody>
            {contacts.map((c) => (
              <tr key={c.id} className={`border-t border-slate-100 ${c.active ? "" : "opacity-50"}`}>
                <td className="py-1.5 font-medium">{[c.first_name, c.last_name].filter(Boolean).join(" ") || "—"}</td>
                <td>{c.position ?? "—"}</td><td>{c.mobile ?? "—"}</td><td className="text-xs">{c.email ?? "—"}</td><td className="text-xs">{c.note ?? "—"}</td>
                <td>{c.is_call_ahead ? <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">★ default</span> : canEdit ? <button onClick={() => wrap(() => saveContact(c.id, { restaurantId: r.id, firstName: c.first_name ?? "", lastName: c.last_name ?? "", position: c.position ?? "", mobile: c.mobile ?? "", email: c.email ?? "", note: c.note ?? "", isCallAhead: true }))} className="text-xs text-slate-500 hover:underline">set default</button> : "—"}</td>
                <td className="text-right">{canEdit && <button onClick={() => wrap(() => setContactActive(c.id, !c.active))} className="text-xs text-slate-500 hover:underline">{c.active ? "off" : "on"}</button>}</td>
              </tr>
            ))}
            {contacts.length === 0 && <tr><td colSpan={7} className="py-3 text-center text-slate-400">No contacts yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {canEdit && (add
        ? <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-3">
            <input placeholder="First name" onChange={(e) => set({ firstName: e.target.value })} className={inp} />
            <input placeholder="Last name" onChange={(e) => set({ lastName: e.target.value })} className={inp} />
            <input placeholder="Position" onChange={(e) => set({ position: e.target.value })} className={inp} />
            <input placeholder="Mobile" onChange={(e) => set({ mobile: e.target.value })} className={inp} />
            <input placeholder="Email" onChange={(e) => set({ email: e.target.value })} className={inp} />
            <input placeholder="Note" onChange={(e) => set({ note: e.target.value })} className={inp} />
            <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" onChange={(e) => set({ isCallAhead: e.target.checked })} /> Call-ahead default</label>
            <div className="col-span-2 flex gap-2"><button onClick={() => wrap(async () => { await saveContact(null, f); setAdd(false); setF({ restaurantId: r.id }); })} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Add</button><button onClick={() => setAdd(false)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">Cancel</button></div>
          </div>
        : <button onClick={() => setAdd(true)} className="mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add contact</button>)}
    </div>
  );
}

/* ---------- menus tab ---------- */
function MenusTab({ r, menus, canEdit, busy, wrap }: { r: R; menus: Menu[]; canEdit: boolean; busy: boolean; wrap: (fn: () => Promise<unknown>) => Promise<void> }) {
  const [editId, setEditId] = useState<string | null>(null); // ""=new, id=edit
  const [f, setF] = useState<MenuInput>({ restaurantId: r.id, name: "", menuType: "Set", applies: "Both", costPp: 0, currency: "AZN", minPax: 10, underMinPrice: 0, guideFreeMin: 15 });
  const set = (p: Partial<MenuInput>) => setF((x) => ({ ...x, ...p }));
  const openNew = () => { setF({ restaurantId: r.id, name: "", menuType: "Set", applies: "Both", costPp: 0, currency: "AZN", minPax: 10, underMinPrice: 0, guideFreeMin: 15, validTo: "" }); setEditId(""); };
  const openEdit = (m: Menu) => { setF({ restaurantId: r.id, name: m.name, menuType: m.menu_type, applies: m.applies, costPp: m.cost_pp, currency: m.currency, validTo: m.valid_to ?? "", minPax: m.min_pax, underMinPrice: m.under_min_price, guideFreeMin: m.guide_free_min, content: m.content ?? "" }); setEditId(m.id); };

  return (
    <div className="space-y-3">
      {menus.map((m) => (
        <div key={m.id} className={`rounded-xl border border-slate-200 bg-white p-4 shadow-sm ${m.active ? "" : "opacity-50"}`}>
          <div className="flex items-center gap-2">
            <b className="text-[#1b2c46]">{m.name}</b>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">{m.menu_type}</span>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">{m.applies}</span>
            {canEdit && <span className="ml-auto flex gap-2 text-xs"><button onClick={() => openEdit(m)} className="font-semibold text-[#0c6f84] hover:underline">edit</button><button onClick={() => wrap(() => setMenuActive(m.id, !m.active))} className="text-slate-500 hover:underline">{m.active ? "off" : "on"}</button></span>}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
            <div><div className="text-slate-400">Cost / person</div><b>{m.cost_pp} {m.currency}</b></div>
            <div><div className="text-slate-400">Validity</div>{formatDMY(m.valid_to)}</div>
            <div><div className="text-slate-400">Group min</div>{m.min_pax} pax</div>
            <div><div className="text-slate-400">Under-min price</div>{m.under_min_price ? `${m.under_min_price} ${m.currency}` : <span className="text-amber-700">ask manual</span>}</div>
            <div><div className="text-slate-400">Free guide if ≥</div>{m.guide_free_min} pax</div>
          </div>
          {m.content && <div className="mt-2 text-xs text-slate-500">{m.content}</div>}
        </div>
      ))}
      {menus.length === 0 && <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">No prepaid menus{r.commissionable ? " — this restaurant is commissionable (clients pay, we earn commission)." : "."}</div>}

      {canEdit && editId !== null && (
        <div className="rounded-2xl border border-[#16a9c7] bg-white p-5 shadow-sm">
          <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{editId ? "Edit menu" : "New menu"}</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label className="col-span-2 text-xs text-slate-600">Name<input value={f.name} onChange={(e) => set({ name: e.target.value })} className={inp + " w-full"} /></label>
            <label className="text-xs text-slate-600">Type<select value={f.menuType} onChange={(e) => set({ menuType: e.target.value })} className={inp + " w-full"}>{MENU_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="text-xs text-slate-600">Applies<select value={f.applies} onChange={(e) => set({ applies: e.target.value })} className={inp + " w-full"}>{APPLIES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label className="text-xs text-slate-600">Cost / person<NumberField emptyAsZero step="any" value={f.costPp} onChange={(v) => set({ costPp: v ?? 0 })} className={inp + " w-full"} /></label>
            <label className="text-xs text-slate-600">Currency<select value={currencyValue(f.currency)} onChange={(e) => set({ currency: e.target.value })} className={inp + " w-full"}>{currencyOptions(f.currency).map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
            <label className="text-xs text-slate-600">Valid to<input type="date" value={f.validTo ?? ""} onChange={(e) => set({ validTo: e.target.value })} className={inp + " w-full"} /></label>
            <label className="text-xs text-slate-600">Group min (pax)<NumberField emptyAsZero value={f.minPax} onChange={(v) => set({ minPax: v ?? 0 })} className={inp + " w-full"} /></label>
            <label className="text-xs text-slate-600">Under-min price<NumberField emptyAsZero step="any" value={f.underMinPrice} onChange={(v) => set({ underMinPrice: v ?? 0 })} className={inp + " w-full"} /></label>
            <label className="text-xs text-slate-600">Free guide if ≥ (pax)<NumberField emptyAsZero value={f.guideFreeMin} onChange={(v) => set({ guideFreeMin: v ?? 0 })} className={inp + " w-full"} /></label>
          </div>
          <label className="mt-3 block text-xs text-slate-600">Menu content<textarea value={f.content ?? ""} onChange={(e) => set({ content: e.target.value })} rows={2} className={inp + " w-full"} /></label>
          <div className="mt-3 flex gap-2">
            <button onClick={() => { if (!f.name?.trim()) return; wrap(async () => { await saveMenu(editId || null, f); setEditId(null); }); }} disabled={busy} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "…" : "Save"}</button>
            <button onClick={() => setEditId(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
          </div>
        </div>
      )}
      {canEdit && editId === null && <button onClick={openNew} className="rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add menu</button>}
    </div>
  );
}
