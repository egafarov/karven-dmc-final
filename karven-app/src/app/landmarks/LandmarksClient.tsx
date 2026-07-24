"use client";

import { useState, useMemo } from "react";
import PageHeader from "@/components/nav/PageHeader";
import { useRouter } from "next/navigation";
import { inp } from "@/components/ui";
import NumberField from "@/components/ui/NumberField";
import { currencyOptions, currencyValue } from "@/lib/money/currencies";
import { WEEKDAYS, closedDaysLabel, comboSaving } from "@/lib/landmark/days";
import { createLandmark, updateLandmark, setLandmarkActive, createCombo, updateCombo, setComboActive, type LandmarkInput, type ComboInput } from "./actions";

type LM = {
  id: string; code: string | null; name: string; country: string | null; city: string | null; type: string;
  paid: boolean; fee: number; currency: string; duration_min: number; closed_days: number[];
  guide: string; driver: string; museum_guide_required: boolean; museum_guide_cost: number;
  museum_guide_currency: string | null; description: string | null; active: boolean;
};
type Combo = { id: string; name: string; price: number; currency: string; active: boolean; note: string | null };
type Member = { combo_id: string; landmark_id: string };

const TYPES = ["Historical", "Religious", "Natural", "Museum", "Monument", "Other"];
const blank = (): LandmarkInput => ({ name: "", country: "Azerbaijan", city: "", type: "Historical", paid: true, fee: 0, currency: "AZN", durationMin: 60, closedDays: [], guide: "Free", driver: "Free", museumGuideRequired: false, museumGuideCost: 0, museumGuideCurrency: "AZN", description: "" });

export default function LandmarksClient({ landmarks, combos, members, canEdit }: { landmarks: LM[]; combos: Combo[]; members: Member[]; canEdit: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<"list" | "combos">("list");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // filters
  const [q, setQ] = useState("");
  const [fCity, setFCity] = useState("");
  const [fType, setFType] = useState("");
  const [fPaid, setFPaid] = useState("");
  const cities = useMemo(() => [...new Set(landmarks.map((l) => l.city).filter(Boolean))] as string[], [landmarks]);

  const rows = landmarks.filter((l) => {
    if (q && !(`${l.name} ${l.city ?? ""}`.toLowerCase().includes(q.toLowerCase()))) return false;
    if (fCity && l.city !== fCity) return false;
    if (fType && l.type !== fType) return false;
    if (fPaid && (l.paid ? "1" : "0") !== fPaid) return false;
    return true;
  });

  // landmark editor
  const [editId, setEditId] = useState<string | null>(null); // null=closed, ""=new, id=edit
  const [form, setForm] = useState<LandmarkInput>(blank());
  function openNew() { setForm(blank()); setEditId(""); setMsg(null); }
  function openEdit(l: LM) {
    setForm({ code: l.code ?? "", name: l.name, country: l.country ?? "", city: l.city ?? "", type: l.type, paid: l.paid, fee: l.fee, currency: l.currency, durationMin: l.duration_min, closedDays: l.closed_days ?? [], guide: l.guide, driver: l.driver, museumGuideRequired: l.museum_guide_required, museumGuideCost: l.museum_guide_cost, museumGuideCurrency: l.museum_guide_currency ?? l.currency, description: l.description ?? "" });
    setEditId(l.id); setMsg(null);
  }
  const set = (p: Partial<LandmarkInput>) => setForm((f) => ({ ...f, ...p }));
  const toggleDay = (d: number) => set({ closedDays: (form.closedDays ?? []).includes(d) ? (form.closedDays ?? []).filter((x) => x !== d) : [...(form.closedDays ?? []), d] });

  async function wrap(fn: () => Promise<unknown>) {
    setBusy(true); setMsg(null);
    try { await fn(); router.refresh(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  async function saveLandmark() {
    if (!form.name?.trim()) { setMsg("Name is required."); return; }
    await wrap(async () => { if (editId) await updateLandmark(editId, form); else await createLandmark(form); setEditId(null); });
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Landmarks" }]}
          title="Suppliers · Landmarks"
          description="Museums & sights — fees, working days, durations, combined tickets. Duration sets the itinerary-constructor block size; closed days drive the closed-day warning."
          actions={canEdit && tab === "list" && <button onClick={openNew} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New landmark</button>}
        />

        <div className="flex gap-1 border-b border-slate-200">
          {([["list", "Landmarks"], ["combos", "Combined tickets"]] as const).map(([k, lbl]) => (
            <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-sm font-semibold ${tab === k ? "border-b-2 border-[#16a9c7] text-[#0c6f84]" : "text-slate-500"}`}>{lbl}</button>
          ))}
        </div>

        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}
        {!canEdit && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Read-only — only Admin / Master / Supervisor can edit the catalogue.</div>}

        {tab === "list" && (
          <>
            {/* editor */}
            {editId !== null && (
              <div className="rounded-2xl border border-[#16a9c7] bg-white p-5 shadow-sm">
                <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{editId ? "Edit landmark" : "New landmark"}</h2>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <label className="text-xs text-slate-600">Name<input value={form.name} onChange={(e) => set({ name: e.target.value })} className={inp + " w-full"} /></label>
                  <label className="text-xs text-slate-600">Code<input value={form.code ?? ""} onChange={(e) => set({ code: e.target.value })} className={inp + " w-full"} /></label>
                  <label className="text-xs text-slate-600">Type<select value={form.type} onChange={(e) => set({ type: e.target.value })} className={inp + " w-full"}>{TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
                  <label className="text-xs text-slate-600">Country<input value={form.country ?? ""} onChange={(e) => set({ country: e.target.value })} className={inp + " w-full"} /></label>
                  <label className="text-xs text-slate-600">City / area<input value={form.city ?? ""} onChange={(e) => set({ city: e.target.value })} className={inp + " w-full"} /></label>
                  <label className="text-xs text-slate-600">Visit duration (min)<NumberField emptyAsZero value={form.durationMin} onChange={(v) => set({ durationMin: v ?? 0 })} className={inp + " w-full"} /></label>
                  <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={form.paid !== false} onChange={(e) => set({ paid: e.target.checked })} /> Paid entrance</label>
                  <label className="text-xs text-slate-600">Entrance fee (pp)<NumberField emptyAsZero step="any" disabled={form.paid === false} value={form.fee} onChange={(v) => set({ fee: v ?? 0 })} className={inp + " w-full disabled:opacity-50"} /></label>
                  <label className="text-xs text-slate-600">Currency<select value={currencyValue(form.currency)} onChange={(e) => set({ currency: e.target.value })} className={inp + " w-full"}>{currencyOptions(form.currency).map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
                  <label className="text-xs text-slate-600">Guide entry<select value={form.guide} onChange={(e) => set({ guide: e.target.value })} className={inp + " w-full"}><option>Free</option><option>Paid</option></select></label>
                  <label className="text-xs text-slate-600">Driver entry<select value={form.driver} onChange={(e) => set({ driver: e.target.value })} className={inp + " w-full"}><option>Free</option><option>Paid</option><option>n/a</option></select></label>
                </div>
                <div className="mt-3">
                  <div className="text-xs font-semibold text-slate-600">Closed days <span className="font-normal text-slate-400">(none = open daily; placing on a closed day warns in the constructor)</span></div>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {WEEKDAYS.map((w, d) => (
                      <label key={d} className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs ${(form.closedDays ?? []).includes(d) ? "border-red-300 bg-red-50 text-red-700" : "border-slate-200 text-slate-600"}`}>
                        <input type="checkbox" className="mr-1" checked={(form.closedDays ?? []).includes(d)} onChange={() => toggleDay(d)} />{w}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={!!form.museumGuideRequired} onChange={(e) => set({ museumGuideRequired: e.target.checked })} /> Own museum guide required</label>
                  <label className="text-xs text-slate-600">Museum-guide cost (per group)<NumberField emptyAsZero step="any" disabled={!form.museumGuideRequired} value={form.museumGuideCost} onChange={(v) => set({ museumGuideCost: v ?? 0 })} className={inp + " w-full disabled:opacity-50"} /></label>
                  <label className="text-xs text-slate-600">Museum-guide currency<select disabled={!form.museumGuideRequired} value={currencyValue(form.museumGuideCurrency)} onChange={(e) => set({ museumGuideCurrency: e.target.value })} className={inp + " w-full disabled:opacity-50"}>{currencyOptions(form.museumGuideCurrency).map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
                </div>
                <label className="mt-3 block text-xs text-slate-600">Description <span className="text-slate-400">(auto-inserted into Sales / Final Itinerary text)</span>
                  <textarea value={form.description ?? ""} onChange={(e) => set({ description: e.target.value })} rows={2} className={inp + " w-full"} /></label>
                <div className="mt-3 flex gap-2">
                  <button onClick={saveLandmark} disabled={busy} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "…" : "Save"}</button>
                  <button onClick={() => setEditId(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
                </div>
              </div>
            )}

            {/* filters + table */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3">
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="⌕ Search…" className={inp + " w-48"} />
                <select value={fCity} onChange={(e) => setFCity(e.target.value)} className={inp}><option value="">City: all</option>{cities.map((c) => <option key={c}>{c}</option>)}</select>
                <select value={fType} onChange={(e) => setFType(e.target.value)} className={inp}><option value="">Type: all</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</select>
                <select value={fPaid} onChange={(e) => setFPaid(e.target.value)} className={inp}><option value="">Paid/free: all</option><option value="1">Paid</option><option value="0">Free</option></select>
                <span className="ml-auto text-xs text-slate-500">{rows.length} of {landmarks.length}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                    <th className="px-3 py-2">Landmark</th><th>City</th><th>Type</th><th className="text-right">Fee</th><th className="text-right" title="Drives constructor block size">Duration</th><th>Working days</th><th>Guide</th><th></th></tr></thead>
                  <tbody>
                    {rows.map((l) => (
                      <tr key={l.id} className={`border-t border-slate-100 ${l.active ? "" : "opacity-50"}`}>
                        <td className="px-3 py-2 font-semibold text-[#1b2c46]">{l.name}{l.museum_guide_required && <span className="ml-1 rounded bg-purple-100 px-1 text-[10px] font-bold text-purple-700" title="Own museum guide required">MG</span>}{!l.active && <span className="ml-1 text-[10px] text-slate-400">(inactive)</span>}</td>
                        <td>{l.city ?? "—"}</td>
                        <td><span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{l.type}</span></td>
                        <td className="text-right tabular-nums">{l.paid ? `${l.fee} ${l.currency}` : <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">free</span>}</td>
                        <td className="text-right tabular-nums">{l.duration_min} min</td>
                        <td>{(l.closed_days?.length ?? 0) > 0 ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">{closedDaysLabel(l.closed_days)}</span> : "Daily"}</td>
                        <td className="text-xs">{l.guide}</td>
                        <td className="whitespace-nowrap text-right">
                          {canEdit && <>
                            <button onClick={() => openEdit(l)} className="px-1.5 text-xs font-semibold text-[#0c6f84] hover:underline">edit</button>
                            <button onClick={() => wrap(() => setLandmarkActive(l.id, !l.active))} disabled={busy} className="px-1.5 text-xs text-slate-500 hover:underline">{l.active ? "deactivate" : "activate"}</button>
                          </>}
                        </td>
                      </tr>
                    ))}
                    {rows.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-400">No landmarks match.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {tab === "combos" && (
          <CombosTab combos={combos} members={members} landmarks={landmarks} canEdit={canEdit} busy={busy} wrap={wrap} setMsg={setMsg} />
        )}
      </div>
    </main>
  );
}

function CombosTab({ combos, members, landmarks, canEdit, busy, wrap, setMsg }: { combos: Combo[]; members: Member[]; landmarks: LM[]; canEdit: boolean; busy: boolean; wrap: (fn: () => Promise<unknown>) => Promise<void>; setMsg: (s: string | null) => void }) {
  const feeOf = (id: string) => { const l = landmarks.find((x) => x.id === id); return l ? Number(l.fee) : 0; };
  const nameOf = (id: string) => landmarks.find((x) => x.id === id)?.name ?? id.slice(0, 6);
  const memberIds = (comboId: string) => members.filter((m) => m.combo_id === comboId).map((m) => m.landmark_id);

  const [editId, setEditId] = useState<string | null>(null);
  const [f, setF] = useState<ComboInput>({ name: "", price: 0, currency: "AZN", memberIds: [] });
  function openNew() { setF({ name: "", price: 0, currency: "AZN", memberIds: [] }); setEditId(""); }
  function openEdit(c: Combo) { setF({ name: c.name, price: c.price, currency: c.currency, memberIds: memberIds(c.id) }); setEditId(c.id); }
  const toggleMember = (id: string) => setF((s) => ({ ...s, memberIds: (s.memberIds ?? []).includes(id) ? (s.memberIds ?? []).filter((x) => x !== id) : [...(s.memberIds ?? []), id] }));
  async function save() {
    if (!f.name?.trim()) { setMsg("Combo name is required."); return; }
    if ((f.memberIds ?? []).length < 2) { setMsg("A combo needs at least 2 landmarks."); return; }
    await wrap(async () => { if (editId) await updateCombo(editId, f); else await createCombo(f); setEditId(null); });
  }

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-purple-200 bg-purple-50 px-4 py-2.5 text-sm text-purple-800">🎟 Some sights are cheaper bought together. Define a combo of 2+ landmarks with a single price below the sum — when a tour includes all members, the engine can apply the combo price instead of the individual fees.</div>
      {canEdit && <button onClick={openNew} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New combo</button>}

      {editId !== null && (
        <div className="rounded-2xl border border-[#16a9c7] bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{editId ? "Edit combo" : "New combo"}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="text-xs text-slate-600">Name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inp + " w-full"} /></label>
            <label className="text-xs text-slate-600">Combo price<NumberField emptyAsZero step="any" value={f.price} onChange={(v) => setF({ ...f, price: v ?? 0 })} className={inp + " w-full"} /></label>
            <label className="text-xs text-slate-600">Currency<select value={currencyValue(f.currency)} onChange={(e) => setF({ ...f, currency: e.target.value })} className={inp + " w-full"}>{currencyOptions(f.currency).map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
          </div>
          <div className="mt-3 text-xs font-semibold text-slate-600">Members (2+)</div>
          <div className="mt-1 grid grid-cols-2 gap-1 sm:grid-cols-3">
            {landmarks.filter((l) => l.paid).map((l) => (
              <label key={l.id} className={`cursor-pointer rounded-lg border px-2 py-1 text-xs ${(f.memberIds ?? []).includes(l.id) ? "border-[#16a9c7] bg-cyan-50 text-[#0c6f84]" : "border-slate-200 text-slate-600"}`}>
                <input type="checkbox" className="mr-1" checked={(f.memberIds ?? []).includes(l.id)} onChange={() => toggleMember(l.id)} />{l.name} <span className="text-slate-400">({l.fee} {l.currency})</span>
              </label>
            ))}
          </div>
          <div className="mt-2 text-xs text-slate-500">Individual sum: <b>{(f.memberIds ?? []).reduce((s, id) => s + feeOf(id), 0)}</b> · Saving: <b className="text-emerald-700">{comboSaving((f.memberIds ?? []).map(feeOf), f.price ?? 0)}</b></div>
          <div className="mt-3 flex gap-2">
            <button onClick={save} disabled={busy} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "…" : "Save"}</button>
            <button onClick={() => setEditId(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="px-3 py-2">Combo</th><th>Members</th><th className="text-right">Individual</th><th className="text-right">Combo</th><th className="text-right">Saving</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {combos.map((c) => {
              const ids = memberIds(c.id); const ind = ids.reduce((s, id) => s + feeOf(id), 0);
              return (
                <tr key={c.id} className="border-t border-slate-100">
                  <td className="px-3 py-2 font-semibold text-[#1b2c46]">{c.name}</td>
                  <td className="text-xs">{ids.map(nameOf).join(", ") || "—"}</td>
                  <td className="text-right tabular-nums">{ind} {c.currency}</td>
                  <td className="text-right font-semibold tabular-nums">{c.price} {c.currency}</td>
                  <td className="text-right tabular-nums text-emerald-700">−{comboSaving(ids.map(feeOf), c.price)} {c.currency}</td>
                  <td>{c.active ? <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">Active</span> : <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">Off</span>}</td>
                  <td className="whitespace-nowrap text-right">{canEdit && <>
                    <button onClick={() => openEdit(c)} className="px-1.5 text-xs font-semibold text-[#0c6f84] hover:underline">edit</button>
                    <button onClick={() => wrap(() => setComboActive(c.id, !c.active))} disabled={busy} className="px-1.5 text-xs text-slate-500 hover:underline">{c.active ? "off" : "on"}</button>
                  </>}</td>
                </tr>
              );
            })}
            {combos.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-400">No combos yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
