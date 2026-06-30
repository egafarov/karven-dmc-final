"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { inp } from "@/components/ui";
import { createOffice, updateOffice, setOfficeActive, deleteOffice, type OfficeInput } from "./actions";

type O = { id: string; code: string; name: string; city: string | null; kind: string; parent_office_id: string | null; currency: string; countries: string[]; legal_name: string | null; contact: string | null; address: string | null; bank: string | null; notes: string | null; active: boolean };

const COUNTRIES: [string, string][] = [["AZ", "Azerbaijan"], ["GE", "Georgia"], ["AM", "Armenia"], ["TR", "Türkiye"]];
const CURRENCIES = ["USD", "EUR", "AZN", "GEL", "TRY", "AMD"];

export default function OfficesClient({ offices, isAdmin }: { offices: O[]; isAdmin: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null); const [creating, setCreating] = useState(false);
  async function wrap(fn: () => Promise<unknown>) { setBusy(true); setMsg(null); try { await fn(); router.refresh(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } }

  const codeOf = (id: string | null) => offices.find((o) => o.id === id)?.code ?? "—";
  const current = offices.find((o) => o.id === sel) ?? null;

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <Link href="/dashboard" className="text-xs text-slate-500 hover:underline">← Dashboard</Link>
            <h1 className="text-xl font-bold text-[#1b2c46]">Offices</h1>
            <p className="text-sm text-slate-500">Each office is a profit centre with its own currency &amp; suppliers — the basis for joint-office (co-work) operations &amp; settlement.</p>
          </div>
          {isAdmin && !current && !creating && <button onClick={() => { setCreating(true); setSel(null); }} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New office</button>}
        </div>
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-900"><b>Co-work model.</b> A multi-country tour is split into segments, one per office. The lead office (reservation owner) invoices the partner and settles each other office at its segment price. A <b>Virtual</b> office (e.g. Armenia) has no staff but runs almost like a full office — its own suppliers and supplier AP/segment P&amp;L — operated by a parent office; it cannot be reservation lead or issue invoices. Books are kept per office in local currency; consolidation is in USD.</div>
        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}
        {!isAdmin && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Offices are managed by <b>Admin</b> only. You can view but not edit.</div>}

        {(creating || current) && (
          <OfficeForm
            initial={current ? toInput(current) : { code: "", name: "New office", kind: "real", currency: "USD", countries: [], active: true }}
            title={current ? `Edit office · ${current.code}` : "New office"}
            offices={offices} editingId={current?.id ?? null} isAdmin={isAdmin} busy={busy}
            onCancel={() => { setCreating(false); setSel(null); }}
            onSave={(f) => wrap(async () => { if (current) { await updateOffice(current.id, f); } else { const id = await createOffice(f); setCreating(false); setSel(id); } })}
            onToggleActive={current ? () => wrap(() => setOfficeActive(current.id, !current.active)) : undefined}
            onDelete={current ? () => { if (confirm(`Delete office "${current.name}"?`)) wrap(async () => { await deleteOffice(current.id); setSel(null); }); } : undefined}
          />
        )}

        {!creating && !current && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-3 py-2 text-xs text-slate-500">{offices.length} offices ({offices.filter((o) => o.kind === "real").length} real · {offices.filter((o) => o.kind === "virtual").length} virtual)</div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="px-3 py-2">Code</th><th>Office</th><th>Type</th><th>Currency</th><th>Countries</th><th>Operated by</th><th>Status</th></tr></thead>
                <tbody>
                  {offices.map((o) => (
                    <tr key={o.id} onClick={() => setSel(o.id)} className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${o.active ? "" : "opacity-50"}`}>
                      <td className="px-3 py-2 font-extrabold tracking-wide text-[#2d4a7c]">{o.code}</td>
                      <td><b className="text-[#1b2c46]">{o.name}</b><div className="text-xs text-slate-400">{o.city ?? ""}</div></td>
                      <td>{o.kind === "virtual" ? <span className="rounded bg-purple-100 px-1.5 py-0.5 text-[11px] font-semibold text-purple-700">Virtual</span> : <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[11px] font-semibold text-sky-700">Real</span>}</td>
                      <td>{o.currency} <span className="text-[10px] text-slate-400">→ USD</span></td>
                      <td>{(o.countries ?? []).map((c) => <span key={c} className="mr-0.5 rounded bg-slate-100 px-1 text-[10px] font-semibold text-slate-600">{c}</span>)}</td>
                      <td>{o.kind === "virtual" ? <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{codeOf(o.parent_office_id)} office</span> : <span className="text-xs text-slate-400">own staff</span>}</td>
                      <td>{o.active ? <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">active</span> : <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">inactive</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

const toInput = (o: O): OfficeInput => ({ code: o.code, name: o.name, city: o.city ?? "", kind: o.kind, parentOfficeId: o.parent_office_id, currency: o.currency, countries: o.countries ?? [], legalName: o.legal_name ?? "", contact: o.contact ?? "", address: o.address ?? "", bank: o.bank ?? "", notes: o.notes ?? "", active: o.active });

function OfficeForm({ initial, title, offices, editingId, isAdmin, busy, onSave, onCancel, onToggleActive, onDelete }: { initial: OfficeInput; title: string; offices: O[]; editingId: string | null; isAdmin: boolean; busy: boolean; onSave: (f: OfficeInput) => void; onCancel: () => void; onToggleActive?: () => void; onDelete?: () => void }) {
  const [f, setF] = useState<OfficeInput>(initial);
  const set = (p: Partial<OfficeInput>) => setF((x) => ({ ...x, ...p }));
  const toggleCountry = (c: string) => set({ countries: (f.countries ?? []).includes(c) ? (f.countries ?? []).filter((x) => x !== c) : [...(f.countries ?? []), c] });
  const realParents = offices.filter((o) => o.kind === "real" && o.id !== editingId);
  const ro = !isAdmin;

  return (
    <div className="rounded-2xl border border-[#16a9c7] bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{title}</h2>
        <div className="flex gap-2">
          {onDelete && isAdmin && <button onClick={onDelete} className="rounded-lg border border-red-200 px-3 py-1.5 text-sm font-semibold text-red-700 hover:bg-red-50">Delete</button>}
          {onToggleActive && isAdmin && <button onClick={onToggleActive} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700">{initial.active ? "Deactivate" : "Activate"}</button>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="text-xs text-slate-600">Code<input disabled={ro} maxLength={8} value={f.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} className={inp + " w-full disabled:opacity-60"} /></label>
        <label className="col-span-2 text-xs text-slate-600">Office name<input disabled={ro} value={f.name} onChange={(e) => set({ name: e.target.value })} className={inp + " w-full disabled:opacity-60"} /></label>
        <label className="text-xs text-slate-600">HQ city<input disabled={ro} value={f.city ?? ""} onChange={(e) => set({ city: e.target.value })} className={inp + " w-full disabled:opacity-60"} /></label>
        <label className="text-xs text-slate-600">Type<select disabled={ro} value={f.kind} onChange={(e) => set({ kind: e.target.value })} className={inp + " w-full disabled:opacity-60"}><option value="real">Real (staff + logins)</option><option value="virtual">Virtual (accounting only)</option></select></label>
        {f.kind === "virtual" && <label className="text-xs text-slate-600">Operated by (parent)<select disabled={ro} value={f.parentOfficeId ?? ""} onChange={(e) => set({ parentOfficeId: e.target.value || null })} className={inp + " w-full disabled:opacity-60"}><option value="">— select —</option>{realParents.map((o) => <option key={o.id} value={o.id}>{o.code} — {o.name}</option>)}</select></label>}
        <label className="text-xs text-slate-600">Local currency<select disabled={ro} value={f.currency} onChange={(e) => set({ currency: e.target.value })} className={inp + " w-full disabled:opacity-60"}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      </div>
      <div className="mt-3">
        <div className="text-xs font-semibold text-slate-600">Countries / segments this office is the accounting entity for</div>
        <div className="mt-1 flex flex-wrap gap-2">
          {COUNTRIES.map(([c, label]) => (
            <label key={c} className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs ${(f.countries ?? []).includes(c) ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-600"}`}>
              <input type="checkbox" disabled={ro} className="mr-1" checked={(f.countries ?? []).includes(c)} onChange={() => toggleCountry(c)} />{label} <span className="text-slate-400">{c}</span>
            </label>
          ))}
        </div>
      </div>
      <h3 className="mt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Invoicing &amp; settlement details</h3>
      <div className="mt-1 grid grid-cols-2 gap-3 sm:grid-cols-2">
        <label className="text-xs text-slate-600">Legal entity name<input disabled={ro} value={f.legalName ?? ""} onChange={(e) => set({ legalName: e.target.value })} className={inp + " w-full disabled:opacity-60"} /></label>
        <label className="text-xs text-slate-600">Contact (ops email/phone)<input disabled={ro} value={f.contact ?? ""} onChange={(e) => set({ contact: e.target.value })} className={inp + " w-full disabled:opacity-60"} /></label>
        <label className="text-xs text-slate-600">Registered address<input disabled={ro} value={f.address ?? ""} onChange={(e) => set({ address: e.target.value })} className={inp + " w-full disabled:opacity-60"} /></label>
        <label className="text-xs text-slate-600">Bank / settlement account<input disabled={ro} value={f.bank ?? ""} onChange={(e) => set({ bank: e.target.value })} className={inp + " w-full disabled:opacity-60"} /></label>
      </div>
      <label className="mt-3 block text-xs text-slate-600">Notes<textarea disabled={ro} value={f.notes ?? ""} onChange={(e) => set({ notes: e.target.value })} rows={2} className={inp + " w-full disabled:opacity-60"} /></label>
      <div className="mt-3 flex gap-2">
        {isAdmin && <button onClick={() => { if (!f.code?.trim()) return; onSave(f); }} disabled={busy} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? "…" : "Save"}</button>}
        <button onClick={onCancel} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700">{isAdmin ? "Cancel" : "Back"}</button>
      </div>
    </div>
  );
}
