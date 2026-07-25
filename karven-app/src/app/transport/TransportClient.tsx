"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { inp } from "@/components/ui";
import NumberField from "@/components/ui/NumberField";
import PageHeader from "@/components/nav/PageHeader";
import { Button, Badge } from "@/components/ui/primitives";
import { VEHICLE_CATEGORIES, suggestVehicle } from "@/lib/transport/vehicles";
import CountrySelect from "@/components/ui/CountrySelect";
import { resolveCatalogCountryCode, catalogCountryLabel } from "@/lib/catalog/countryScope";
import {
  saveVehicle, setVehicleActive, saveCompany, setCompanyActive, saveCompanyContact, deleteCompanyContact, saveRoute, deleteRoute,
  type VehicleInput, type CompanyInput, type TCContactInput, type RouteInput,
} from "./actions";

type V = { id: string; name: string; category: string; max_capacity: number; suggested_min: number; note: string | null; active: boolean };
type Co = { id: string; code: string | null; name: string; country: string | null; country_code: string | null; home_office_id: string | null; city: string | null; phone: string | null; email: string | null; address: string | null; legal_details: string | null; fleet: string | null; notes: string | null; active: boolean };
type Ct = { id: string; company_id: string; first_name: string | null; last_name: string | null; mobile: string | null; note: string | null; active: boolean };
type Rt = { id: string; country: string | null; from_place: string | null; to_place: string | null; km: number; drive_time: string | null; note: string | null; active: boolean };

export default function TransportClient({ vehicles, companies, contacts, routes, offices, canEdit }: { vehicles: V[]; companies: Co[]; contacts: Ct[]; routes: Rt[]; offices: { id: string; name: string }[]; canEdit: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<"vehicles" | "companies" | "routes">("vehicles");
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  async function wrap(fn: () => Promise<unknown>) { setBusy(true); setMsg(null); try { await fn(); router.refresh(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-5xl space-y-4">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Transport" }]}
          title="Suppliers · Transport"
          description="Vehicle types & transport companies — cost is entered manually per quotation."
        />
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">⚙ <b>This version:</b> transport cost is typed manually in each quotation. This catalogue defines vehicle types (auto-suggest by group size + over-capacity warning) and companies (who supplied the vehicle / who we owe). Auto km×rate pricing is a future version.</div>
        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}
        {!canEdit && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Read-only — only Admin / Master / Supervisor can edit.</div>}

        <div className="flex gap-1 border-b border-slate-200">
          {([["vehicles", "Vehicle types"], ["companies", "Transport companies"], ["routes", "Routes / distances"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-sm font-semibold ${tab === k ? "border-b-2 border-[#16a9c7] text-[#0c6f84]" : "text-slate-500"}`}>{l}</button>
          ))}
        </div>

        {tab === "vehicles" && <VehiclesTab vehicles={vehicles} canEdit={canEdit} busy={busy} wrap={wrap} />}
        {tab === "companies" && <CompaniesTab companies={companies} contacts={contacts} offices={offices} canEdit={canEdit} busy={busy} wrap={wrap} />}
        {tab === "routes" && <RoutesTab routes={routes} canEdit={canEdit} busy={busy} wrap={wrap} />}
      </div>
    </main>
  );
}

function VehiclesTab({ vehicles, canEdit, busy, wrap }: { vehicles: V[]; canEdit: boolean; busy: boolean; wrap: (fn: () => Promise<unknown>) => Promise<void> }) {
  const [edit, setEdit] = useState<string | null>(null);
  const [f, setF] = useState<VehicleInput>({ name: "", category: "Other", maxCapacity: 0, suggestedMin: 0 });
  const openNew = () => { setF({ name: "", category: "Other", maxCapacity: 0, suggestedMin: 0, note: "" }); setEdit(""); };
  const openEdit = (v: V) => { setF({ name: v.name, category: v.category, maxCapacity: v.max_capacity, suggestedMin: v.suggested_min, note: v.note ?? "" }); setEdit(v.id); };
  const [testPax, setTestPax] = useState(11);
  const sug = suggestVehicle(vehicles, testPax);
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm [&_th]:px-3 [&_td]:px-3">
          <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="py-2">Vehicle type</th><th>Category</th><th className="text-right">Max cap.</th><th>Suggested pax</th><th>Notes</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {vehicles.map((v) => (
              <tr key={v.id} className={`border-t border-slate-100 ${v.active ? "" : "opacity-50"}`}>
                <td className="px-3 py-2 font-semibold text-[#1b2c46]">{v.name}</td>
                <td><span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{v.category}</span></td>
                <td className="text-right tabular-nums">{v.max_capacity > 0 ? v.max_capacity : "—"}</td>
                <td className="whitespace-nowrap">{v.max_capacity > 0 ? `${v.suggested_min || 1}–${v.max_capacity} pax` : "—"}</td>
                <td className="text-xs text-slate-500">{v.note ?? "—"}</td>
                <td>{v.active ? <Badge tone="success">Active</Badge> : <Badge tone="neutral">Inactive</Badge>}</td>
                <td className="text-right">{canEdit && <span className="flex justify-end gap-2 text-xs"><button onClick={() => openEdit(v)} className="font-semibold text-[#0c6f84] hover:underline">edit</button><Button variant="ghost" size="sm" onClick={() => wrap(() => setVehicleActive(v.id, !v.active))}>{v.active ? "Deactivate" : "Activate"}</Button></span>}</td>
              </tr>
            ))}
            {vehicles.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-400">No vehicle types yet.</td></tr>}
          </tbody>
        </table>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
        <span className="text-xs font-semibold text-slate-600">Suggestion test:</span> for
        <NumberField emptyAsZero value={testPax} onChange={(v) => setTestPax(v ?? 0)} className={inp + " mx-2 w-16"} />pax →
        {sug.vehicle ? <b className="ml-1 text-[#0c6f84]"> {sug.vehicle.name} (≤{sug.vehicle.max_capacity})</b> : <span className="ml-1 text-slate-400"> no vehicle</span>}
        {sug.overCapacity && <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">⚠ over capacity — allowed but flagged</span>}
      </div>

      {canEdit && (edit !== null
        ? <div className="rounded-2xl border border-[#16a9c7] bg-white p-4 shadow-sm">
            <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{edit ? "Edit vehicle type" : "New vehicle type"}</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <input placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inp + " sm:col-span-2"} />
              <select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} className={inp}>{VEHICLE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
              <NumberField emptyAsZero placeholder="Max cap." value={f.maxCapacity} onChange={(v) => setF({ ...f, maxCapacity: v ?? 0 })} className={inp} />
              <NumberField emptyAsZero placeholder="Suggested from" value={f.suggestedMin} onChange={(v) => setF({ ...f, suggestedMin: v ?? 0 })} className={inp} />
              <input placeholder="Note" value={f.note ?? ""} onChange={(e) => setF({ ...f, note: e.target.value })} className={inp + " sm:col-span-3"} />
              <div className="flex gap-2 sm:col-span-2"><button onClick={() => { if (!f.name.trim()) return; wrap(async () => { await saveVehicle(edit || null, f); setEdit(null); }); }} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Save</button><button onClick={() => setEdit(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">Cancel</button></div>
            </div>
          </div>
        : <button onClick={openNew} className="rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add vehicle type</button>)}
    </div>
  );
}

function CompaniesTab({ companies, contacts, offices, canEdit, busy, wrap }: { companies: Co[]; contacts: Ct[]; offices: { id: string; name: string }[]; canEdit: boolean; busy: boolean; wrap: (fn: () => Promise<unknown>) => Promise<void> }) {
  const [sel, setSel] = useState<string | null>(null); const [edit, setEdit] = useState<string | null>(null); // ""=new co, id=edit co
  const [f, setF] = useState<CompanyInput>({ name: "" });
  const current = companies.find((c) => c.id === sel) ?? null;
  const openNew = () => { setF({ name: "", country: "Azerbaijan", countryCode: "AZ", homeOfficeId: null }); setEdit(""); setSel(null); };
  const openEdit = (c: Co) => { setF({ code: c.code ?? "", name: c.name, country: c.country ?? "", countryCode: c.country_code ?? resolveCatalogCountryCode(c.country) ?? "", homeOfficeId: c.home_office_id ?? null, city: c.city ?? "", phone: c.phone ?? "", email: c.email ?? "", address: c.address ?? "", legalDetails: c.legal_details ?? "", fleet: c.fleet ?? "", notes: c.notes ?? "" }); setEdit(c.id); };

  if (edit !== null) return (
    <div className="rounded-2xl border border-[#16a9c7] bg-white p-5 shadow-sm">
      <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{edit ? "Edit company" : "New company"}</h3>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className="text-xs text-slate-600">Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Code<input value={f.code ?? ""} onChange={(e) => setF({ ...f, code: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Country<CountrySelect value={f.countryCode} onChange={(code) => setF({ ...f, countryCode: code ?? "", country: code ? catalogCountryLabel(code) : "" })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Home office <span className="text-slate-400">(sort hint — never hides)</span><select value={f.homeOfficeId ?? ""} onChange={(e) => setF({ ...f, homeOfficeId: e.target.value || null })} className={inp + " w-full"}><option value="">— (all offices)</option>{offices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        <label className="text-xs text-slate-600">City<input value={f.city ?? ""} onChange={(e) => setF({ ...f, city: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Phone<input value={f.phone ?? ""} onChange={(e) => setF({ ...f, phone: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Email<input value={f.email ?? ""} onChange={(e) => setF({ ...f, email: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Address<input value={f.address ?? ""} onChange={(e) => setF({ ...f, address: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Legal details<input value={f.legalDetails ?? ""} onChange={(e) => setF({ ...f, legalDetails: e.target.value })} className={inp + " w-full"} /></label>
      </div>
      <label className="mt-3 block text-xs text-slate-600">Fleet (reference, one per line)<textarea value={f.fleet ?? ""} onChange={(e) => setF({ ...f, fleet: e.target.value })} rows={3} className={inp + " w-full"} /></label>
      <label className="mt-2 block text-xs text-slate-600">Notes<textarea value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} rows={2} className={inp + " w-full"} /></label>
      <div className="mt-3 flex gap-2"><button onClick={() => { if (!f.name.trim()) return; wrap(async () => { const id = await saveCompany(edit || null, f); setEdit(null); setSel(id); }); }} disabled={busy} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save</button><button onClick={() => setEdit(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button></div>
    </div>
  );

  if (current) {
    const cts = contacts.filter((c) => c.company_id === current.id);
    return <CompanyDetail c={current} contacts={cts} offices={offices} canEdit={canEdit} busy={busy} wrap={wrap} onBack={() => setSel(null)} onEdit={() => openEdit(current)} />;
  }

  return (
    <div className="space-y-3">
      {canEdit && <button onClick={openNew} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New company</button>}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="px-3 py-2">Company</th><th>City</th><th>Phone</th><th className="text-right">Contacts</th><th>Note</th><th>Status</th></tr></thead>
          <tbody>
            {companies.map((c) => (
              <tr key={c.id} onClick={() => setSel(c.id)} className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${c.active ? "" : "opacity-50"}`}>
                <td className="px-3 py-2 font-semibold text-[#1b2c46]">{c.name}{c.code && <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-500">{c.code}</span>}</td>
                <td>{c.city ?? "—"}</td><td>{c.phone ?? "—"}</td><td className="text-right tabular-nums">{contacts.filter((x) => x.company_id === c.id).length}</td><td className="text-xs text-slate-500">{c.notes ?? "—"}</td>
                <td>{c.active ? <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">Active</span> : <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">Passive</span>}</td>
              </tr>
            ))}
            {companies.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">No companies yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">A vehicle is assigned to a company at the <b>reservation</b> stage (so we know who to pay); at the <b>quotation</b> stage only the vehicle type + a manual cost are needed.</p>
    </div>
  );
}

function CompanyDetail({ c, contacts, offices, canEdit, busy, wrap, onBack, onEdit }: { c: Co; contacts: Ct[]; offices: { id: string; name: string }[]; canEdit: boolean; busy: boolean; wrap: (fn: () => Promise<unknown>) => Promise<void>; onBack: () => void; onEdit: () => void }) {
  const [add, setAdd] = useState(false); const [f, setF] = useState<TCContactInput>({ companyId: c.id });
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button onClick={onBack} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700">← Companies</button>
        <h2 className="text-lg font-bold text-[#1b2c46]">{c.name}</h2>
        <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${c.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{c.active ? "Active" : "Passive"}</span>
        {canEdit && <div className="ml-auto flex gap-2"><button onClick={onEdit} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Edit</button><button onClick={() => wrap(() => setCompanyActive(c.id, !c.active))} className="text-xs text-slate-500 hover:underline">{c.active ? "deactivate" : "activate"}</button></div>}
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
        <div className="grid grid-cols-2 gap-x-8 gap-y-1 sm:grid-cols-3">
          <F k="Country / City" v={`${catalogCountryLabel(c.country_code) || c.country || "—"} / ${c.city ?? "—"}`} /><F k="Phone" v={c.phone ?? "—"} /><F k="Email" v={c.email ?? "—"} />
          <F k="Address" v={c.address ?? "—"} /><F k="Legal details" v={c.legal_details ?? "—"} /><F k="Home office" v={offices.find((o) => o.id === c.home_office_id)?.name ?? "—"} />
        </div>
        {c.notes && <p className="mt-2 text-xs text-slate-500">{c.notes}</p>}
        {c.fleet && <div className="mt-3"><div className="text-xs font-semibold text-slate-600">Fleet seen on tours (reference)</div><div className="mt-1 flex flex-wrap gap-1">{c.fleet.split(/\r?\n/).filter(Boolean).map((x, i) => <span key={i} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{x}</span>)}</div></div>}

        <h4 className="mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Contacts</h4>
        <table className="mt-1 w-full text-sm">
          <tbody>
            {contacts.map((x) => (
              <tr key={x.id} className="border-t border-slate-100">
                <td className="py-1.5 font-medium">{[x.first_name, x.last_name].filter(Boolean).join(" ") || "—"}</td><td>{x.mobile ?? "—"}</td><td className="text-xs text-slate-500">{x.note ?? "—"}</td>
                <td className="text-right">{canEdit && <button onClick={() => { if (confirm("Delete contact?")) wrap(() => deleteCompanyContact(x.id)); }} className="text-xs text-slate-400 hover:text-red-600">✕</button>}</td>
              </tr>
            ))}
            {contacts.length === 0 && <tr><td colSpan={4} className="py-2 text-center text-slate-400">No contacts.</td></tr>}
          </tbody>
        </table>
        {canEdit && (add
          ? <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <input placeholder="First name" onChange={(e) => setF({ ...f, firstName: e.target.value })} className={inp} />
              <input placeholder="Last name" onChange={(e) => setF({ ...f, lastName: e.target.value })} className={inp} />
              <input placeholder="Mobile" onChange={(e) => setF({ ...f, mobile: e.target.value })} className={inp} />
              <input placeholder="Note" onChange={(e) => setF({ ...f, note: e.target.value })} className={inp} />
              <div className="flex gap-2"><button onClick={() => wrap(async () => { await saveCompanyContact(null, f); setAdd(false); setF({ companyId: c.id }); })} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Add</button><button onClick={() => setAdd(false)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">Cancel</button></div>
            </div>
          : <button onClick={() => setAdd(true)} className="mt-2 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add contact</button>)}
      </div>
    </div>
  );
}

function RoutesTab({ routes, canEdit, busy, wrap }: { routes: Rt[]; canEdit: boolean; busy: boolean; wrap: (fn: () => Promise<unknown>) => Promise<void> }) {
  const [edit, setEdit] = useState<string | null>(null);
  const [f, setF] = useState<RouteInput>({ country: "AZ", km: 0 });
  const openNew = () => { setF({ country: "AZ", fromPlace: "", toPlace: "", km: 0, driveTime: "", note: "" }); setEdit(""); };
  const openEdit = (r: Rt) => { setF({ country: r.country ?? "", fromPlace: r.from_place ?? "", toPlace: r.to_place ?? "", km: r.km, driveTime: r.drive_time ?? "", note: r.note ?? "" }); setEdit(r.id); };
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-800">📏 <b>Reference only.</b> Distance (km) per leg does not calculate cost in this version — transport cost stays manual. It documents standard legs and is the foundation for future km×rate auto-pricing.</div>
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="px-3 py-2">Country</th><th>From</th><th>To</th><th className="text-right">km (one-way)</th><th>~ Drive</th><th>Note</th><th></th></tr></thead>
          <tbody>
            {routes.map((r) => (
              <tr key={r.id} className="border-t border-slate-100">
                <td className="px-3 py-2"><span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{r.country ?? "—"}</span></td>
                <td>{r.from_place ?? "—"}</td><td>{r.to_place ?? "—"}</td><td className="text-right tabular-nums">{r.km} km</td><td>{r.drive_time ?? "—"}</td><td className="text-xs text-slate-500">{r.note ?? "—"}</td>
                <td className="text-right">{canEdit && <span className="flex justify-end gap-2 text-xs"><button onClick={() => openEdit(r)} className="font-semibold text-[#0c6f84] hover:underline">edit</button><button onClick={() => { if (confirm("Delete route?")) wrap(() => deleteRoute(r.id)); }} className="text-slate-400 hover:text-red-600">✕</button></span>}</td>
              </tr>
            ))}
            {routes.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-400">No routes yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {canEdit && (edit !== null
        ? <div className="rounded-2xl border border-[#16a9c7] bg-white p-4 shadow-sm">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
              <input placeholder="Country" value={f.country ?? ""} onChange={(e) => setF({ ...f, country: e.target.value })} className={inp} />
              <input placeholder="From" value={f.fromPlace ?? ""} onChange={(e) => setF({ ...f, fromPlace: e.target.value })} className={inp} />
              <input placeholder="To" value={f.toPlace ?? ""} onChange={(e) => setF({ ...f, toPlace: e.target.value })} className={inp} />
              <NumberField emptyAsZero placeholder="km" value={f.km} onChange={(v) => setF({ ...f, km: v ?? 0 })} className={inp} />
              <input placeholder="~ Drive" value={f.driveTime ?? ""} onChange={(e) => setF({ ...f, driveTime: e.target.value })} className={inp} />
              <input placeholder="Note" value={f.note ?? ""} onChange={(e) => setF({ ...f, note: e.target.value })} className={inp} />
            </div>
            <div className="mt-2 flex gap-2"><button onClick={() => wrap(async () => { await saveRoute(edit || null, f); setEdit(null); })} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Save</button><button onClick={() => setEdit(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">Cancel</button></div>
          </div>
        : <button onClick={openNew} className="rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add route</button>)}
    </div>
  );
}

const F = ({ k, v }: { k: string; v: string }) => (<div className="border-b border-dashed border-slate-100 py-1"><span className="text-xs text-slate-500">{k}</span><div className="font-medium text-[#1b2c46]">{v}</div></div>);
