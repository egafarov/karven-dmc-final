"use client";

import { useState, useMemo } from "react";
import PageHeader from "@/components/nav/PageHeader";
import { useRouter } from "next/navigation";
import { inp } from "@/components/ui";
import NumberField from "@/components/ui/NumberField";
import { currencyOptions, currencyValue } from "@/lib/money/currencies";
import { saveExtra, setExtraActive, deleteExtra, type ExtraInput } from "./actions";

type E = { id: string; name: string; supplier: string | null; office_id: string | null; city: string | null; type: string; unit: string; cost: number; currency: string; min_pax: number; lead_time: string | null; commissionable: boolean; note: string | null; active: boolean };
type Office = { id: string; code: string; name: string };

const TYPES = ["Masterclass", "Entertainment", "Gala", "AV / Equipment", "Special transport", "Photography", "Permit", "Other"];
const UNITS = ["PP", "PG", "item", "day"];
const UNIT_LABEL: Record<string, string> = { PP: "per person", PG: "per group", item: "one-off item", day: "per day" };
const typeColor: Record<string, string> = { Masterclass: "bg-sky-100 text-sky-700", Entertainment: "bg-purple-100 text-purple-700", Gala: "bg-amber-100 text-amber-800", "AV / Equipment": "bg-slate-100 text-slate-600", "Special transport": "bg-emerald-100 text-emerald-700", Photography: "bg-sky-100 text-sky-700", Permit: "bg-red-100 text-red-700", Other: "bg-slate-100 text-slate-600" };

export default function ExtraServicesClient({ services, offices, canEdit }: { services: E[]; offices: Office[]; canEdit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  const [edit, setEdit] = useState<string | null>(null); // ""=new, id=edit
  const [f, setF] = useState<ExtraInput>({ name: "", type: "Other", unit: "PG", currency: "USD", minPax: 1 });
  async function wrap(fn: () => Promise<unknown>) { setBusy(true); setMsg(null); try { await fn(); router.refresh(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } }
  const codeOf = (id: string | null) => offices.find((o) => o.id === id)?.code ?? "—";

  const [q, setQ] = useState(""); const [fType, setFType] = useState(""); const [fCity, setFCity] = useState("");
  const cities = useMemo(() => [...new Set(services.map((s) => s.city).filter(Boolean))] as string[], [services]);
  const types = useMemo(() => [...new Set(services.map((s) => s.type))], [services]);
  const rows = services.filter((s) => {
    if (q && !`${s.name} ${s.supplier ?? ""}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (fType && s.type !== fType) return false;
    if (fCity && s.city !== fCity) return false;
    return true;
  });
  const kpi = { active: services.filter((s) => s.active).length, types: new Set(services.map((s) => s.type)).size, comm: services.filter((s) => s.commissionable).length, mice: services.filter((s) => s.type === "AV / Equipment" || s.type === "Gala").length };

  const openNew = () => { setF({ name: "", type: "Other", unit: "PG", currency: "USD", minPax: 1, officeId: offices[0]?.id ?? null }); setEdit(""); };
  const openEdit = (s: E) => { setF({ name: s.name, supplier: s.supplier ?? "", officeId: s.office_id, city: s.city ?? "", type: s.type, unit: s.unit, cost: Number(s.cost), currency: s.currency, minPax: s.min_pax, leadTime: s.lead_time ?? "", commissionable: s.commissionable, note: s.note ?? "" }); setEdit(s.id); };

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Extra services" }]}
          title="Suppliers · Extra & Custom Services"
          description="One-off / MICE-like services (masterclasses, gala, AV, special transport, photographers, permits). Picked at quotation time as an editable extra-service line."
          actions={canEdit && edit === null && <button onClick={openNew} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab]">+ Extra service</button>}
        />
        <div className="rounded-xl border border-purple-200 bg-purple-50 px-4 py-2.5 text-xs text-purple-800">✨ Services that don&apos;t fit the standard hotel/restaurant/transport/guide/landmark catalogues. Each carries a unit (PP / PG / item / day), cost &amp; currency, optional min pax, owning office (co-work cost attribution) and a commission flag. <b>Price is flexible: any staff can change it on a reservation before the tour starts; once started, only Master &amp; above</b> (enforced on the reservation, not here).</div>
        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}
        {!canEdit && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Read-only — only Admin / Master / Supervisor can edit the catalogue.</div>}

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[["Active services", kpi.active], ["Service types", kpi.types], ["Commissionable", kpi.comm], ["MICE-oriented", kpi.mice]].map(([l, v]) => (
            <div key={l as string} className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-[10px] font-semibold uppercase text-slate-400">{l}</div><div className="text-lg font-bold text-[#1b2c46]">{v}</div></div>
          ))}
        </div>

        {canEdit && edit !== null && (
          <div className="rounded-2xl border border-[#16a9c7] bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{edit ? "Edit extra service" : "New extra service"}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <label className="col-span-2 text-xs text-slate-600">Service name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inp + " w-full"} /></label>
              <label className="text-xs text-slate-600">Supplier<input value={f.supplier ?? ""} onChange={(e) => setF({ ...f, supplier: e.target.value })} className={inp + " w-full"} /></label>
              <label className="text-xs text-slate-600">Owning office<select value={f.officeId ?? ""} onChange={(e) => setF({ ...f, officeId: e.target.value || null })} className={inp + " w-full"}><option value="">—</option>{offices.map((o) => <option key={o.id} value={o.id}>{o.code}</option>)}</select></label>
              <label className="text-xs text-slate-600">City<input value={f.city ?? ""} onChange={(e) => setF({ ...f, city: e.target.value })} className={inp + " w-full"} /></label>
              <label className="text-xs text-slate-600">Type<select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} className={inp + " w-full"}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
              <label className="text-xs text-slate-600">Unit<select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} className={inp + " w-full"}>{UNITS.map((u) => <option key={u} value={u}>{u} — {UNIT_LABEL[u]}</option>)}</select></label>
              <label className="text-xs text-slate-600">Cost<NumberField emptyAsZero step="any" value={f.cost} onChange={(v) => setF({ ...f, cost: v ?? 0 })} className={inp + " w-full"} /></label>
              <label className="text-xs text-slate-600">Currency<select value={currencyValue(f.currency)} onChange={(e) => setF({ ...f, currency: e.target.value })} className={inp + " w-full"}>{currencyOptions(f.currency).map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
              <label className="text-xs text-slate-600">Min pax<input type="number" value={f.minPax ?? 1} onChange={(e) => setF({ ...f, minPax: parseInt(e.target.value) || 1 })} className={inp + " w-full"} /></label>
              <label className="text-xs text-slate-600">Lead time<input value={f.leadTime ?? ""} onChange={(e) => setF({ ...f, leadTime: e.target.value })} className={inp + " w-full"} /></label>
              <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={!!f.commissionable} onChange={(e) => setF({ ...f, commissionable: e.target.checked })} /> Commissionable</label>
            </div>
            <label className="mt-3 block text-xs text-slate-600">Note<input value={f.note ?? ""} onChange={(e) => setF({ ...f, note: e.target.value })} className={inp + " w-full"} /></label>
            <div className="mt-3 flex gap-2"><button onClick={() => { if (!f.name.trim()) return; wrap(async () => { await saveExtra(edit || null, f); setEdit(null); }); }} disabled={busy} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "…" : "Save"}</button><button onClick={() => setEdit(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button></div>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="⌕ Search…" className={inp + " w-48"} />
            <select value={fType} onChange={(e) => setFType(e.target.value)} className={inp}><option value="">Type: all</option>{types.map((t) => <option key={t}>{t}</option>)}</select>
            <select value={fCity} onChange={(e) => setFCity(e.target.value)} className={inp}><option value="">City: all</option>{cities.map((c) => <option key={c}>{c}</option>)}</select>
            <span className="ml-auto text-xs text-slate-500">{rows.length} services</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="px-3 py-2">Service</th><th>Supplier</th><th>Office</th><th>City</th><th>Type</th><th>Unit</th><th className="text-right">Cost</th><th>Cur</th><th className="text-right">Min</th><th>Lead</th><th>Comm.</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className={`border-t border-slate-100 ${s.active ? "" : "opacity-50"}`}>
                    <td className="px-3 py-2 font-semibold text-[#1b2c46]">{s.name}</td><td>{s.supplier ?? "—"}</td><td><span className="rounded bg-slate-100 px-1 text-[10px] font-semibold text-slate-600">{codeOf(s.office_id)}</span></td><td>{s.city ?? "—"}</td>
                    <td><span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${typeColor[s.type] ?? "bg-slate-100 text-slate-600"}`}>{s.type}</span></td>
                    <td><span className="rounded bg-slate-100 px-1 text-[10px] text-slate-600" title={UNIT_LABEL[s.unit]}>{s.unit}</span></td>
                    <td className="text-right tabular-nums">{Number(s.cost)}</td><td>{s.currency}</td><td className="text-right tabular-nums">{s.min_pax > 1 ? s.min_pax : "—"}</td><td className="text-xs">{s.lead_time ?? "—"}</td>
                    <td>{s.commissionable ? <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">yes</span> : <span className="text-slate-400">—</span>}</td>
                    <td>{s.active ? <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">Active</span> : <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">Passive</span>}</td>
                    <td className="text-right">{canEdit && <span className="flex justify-end gap-2 text-xs"><button onClick={() => openEdit(s)} className="font-semibold text-[#0c6f84] hover:underline">edit</button><button onClick={() => wrap(() => setExtraActive(s.id, !s.active))} className="text-slate-500 hover:underline">{s.active ? "off" : "on"}</button><button onClick={() => { if (confirm("Delete service?")) wrap(() => deleteExtra(s.id)); }} className="text-slate-400 hover:text-red-600">✕</button></span>}</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={13} className="px-3 py-6 text-center text-slate-400">No extra services match.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </main>
  );
}
