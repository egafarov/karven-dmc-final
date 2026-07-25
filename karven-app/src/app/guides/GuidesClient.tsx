"use client";

import { useState, useMemo } from "react";
import PageHeader from "@/components/nav/PageHeader";
import { useRouter } from "next/navigation";
import { inp } from "@/components/ui";
import NumberField from "@/components/ui/NumberField";
import { currencyOptions, currencyValue } from "@/lib/money/currencies";
import { formatDMY } from "@/lib/format/date";
import { LANGS, LICENSES, fullDayRate } from "@/lib/guide/rates";
import CountrySelect from "@/components/ui/CountrySelect";
import { catalogCountryLabel } from "@/lib/catalog/countryScope";
import { createGuide, updateGuide, setGuideActive, saveGuideRate, deleteGuideRate, type GuideInput, type GuideRateInput } from "./actions";

type G = { id: string; code: string | null; first_name: string; last_name: string; nickname: string | null; languages: string[]; dob: string | null; license: string | null; guide_driver: boolean; hometown: string | null; country_code: string | null; home_office_id: string | null; rating: number; expense_arrangement: string; private_notes: string | null; active: boolean };
type Rate = { id: string; guide_id: string; service_type: string; amount: number; currency: string; valid_to: string | null; note: string | null; active: boolean };

const blank = (): GuideInput => ({ firstName: "", lastName: "", nickname: "", languages: ["EN"], license: "Licensed", guideDriver: false, hometown: "Baku", countryCode: "AZ", homeOfficeId: null, rating: 0, expenseArrangement: "Allowance", privateNotes: "" });

export default function GuidesClient({ guides, rates, offices, canEdit, isAdmin }: { guides: G[]; rates: Rate[]; offices: { id: string; name: string }[]; canEdit: boolean; isAdmin: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null); const [creating, setCreating] = useState(false);
  async function wrap(fn: () => Promise<unknown>) { setBusy(true); setMsg(null); try { await fn(); router.refresh(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } }

  const [q, setQ] = useState(""); const [fLang, setFLang] = useState(""); const [fGD, setFGD] = useState(""); const [fTown, setFTown] = useState(""); const [fRating, setFRating] = useState(""); const [fActive, setFActive] = useState("");
  const towns = useMemo(() => [...new Set(guides.map((g) => g.hometown).filter(Boolean))] as string[], [guides]);
  const rows = guides.filter((g) => {
    if (q && !`${g.first_name} ${g.last_name} ${g.nickname ?? ""}`.toLowerCase().includes(q.toLowerCase())) return false;
    if (fLang && !(g.languages ?? []).includes(fLang)) return false;
    if (fGD && (g.guide_driver ? "1" : "0") !== fGD) return false;
    if (fTown && g.hometown !== fTown) return false;
    if (fRating && g.rating < Number(fRating)) return false;
    if (fActive && (g.active ? "1" : "0") !== fActive) return false;
    return true;
  });
  const current = guides.find((g) => g.id === sel) ?? null;

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Guides" }]}
          title="Suppliers · Guides"
          description={<>Guides, languages, rates by service type, expenses. Guiding is a <b>group cost</b> in pricing (one guide for the whole group, divided across paying pax — never charged to tour leaders). Rating is Admin-only.</>}
          actions={canEdit && !current && !creating && <button onClick={() => { setCreating(true); setSel(null); }} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New guide</button>}
        />
        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}
        {!canEdit && <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">Read-only — only Admin / Master / Supervisor can edit the catalogue.</div>}

        {creating && <GuideForm initial={blank()} title="New guide" isAdmin={isAdmin} offices={offices} busy={busy} onCancel={() => setCreating(false)} onSave={(f) => wrap(async () => { const id = await createGuide(f); setCreating(false); setSel(id); })} />}

        {current && !creating && <Detail g={current} rates={rates.filter((r) => r.guide_id === current.id)} canEdit={canEdit} isAdmin={isAdmin} offices={offices} busy={busy} wrap={wrap} onBack={() => setSel(null)} />}

        {!current && !creating && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="⌕ Search…" className={inp + " w-44"} />
              <select value={fLang} onChange={(e) => setFLang(e.target.value)} className={inp}><option value="">Lang: all</option>{LANGS.map((l) => <option key={l}>{l}</option>)}</select>
              <select value={fGD} onChange={(e) => setFGD(e.target.value)} className={inp}><option value="">Guide-driver: all</option><option value="1">Yes</option><option value="0">No</option></select>
              <select value={fTown} onChange={(e) => setFTown(e.target.value)} className={inp}><option value="">Hometown: all</option>{towns.map((t) => <option key={t}>{t}</option>)}</select>
              <select value={fRating} onChange={(e) => setFRating(e.target.value)} className={inp}><option value="">Rating: all</option><option value="9">9+</option><option value="7">7+</option></select>
              <select value={fActive} onChange={(e) => setFActive(e.target.value)} className={inp}><option value="">Status: all</option><option value="1">Active</option><option value="0">Passive</option></select>
              <span className="ml-auto text-xs text-slate-500">{rows.length} of {guides.length}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="px-3 py-2">Guide</th><th>Languages</th><th>Guide-driver</th><th>Hometown</th><th className="text-right">Rating</th><th className="text-right">Full-day</th><th>License</th><th>Status</th></tr></thead>
                <tbody>
                  {rows.map((g) => {
                    const rs = rates.filter((r) => r.guide_id === g.id);
                    const fd = fullDayRate(rs);
                    return (
                      <tr key={g.id} onClick={() => setSel(g.id)} className={`cursor-pointer border-t border-slate-100 hover:bg-slate-50 ${g.active ? "" : "opacity-50"}`}>
                        <td className="px-3 py-2 font-semibold text-[#1b2c46]">{g.first_name} {g.last_name}{g.nickname && <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-500">{g.nickname}</span>}</td>
                        <td>{(g.languages ?? []).map((l) => <span key={l} className="mr-0.5 rounded bg-sky-50 px-1 text-[10px] font-bold text-sky-700">{l}</span>)}</td>
                        <td>{g.guide_driver ? <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">Yes</span> : <span className="text-slate-400">No</span>}</td>
                        <td>{g.hometown ?? "—"}</td>
                        <td className="text-right tabular-nums">{g.rating ? <span className="text-amber-500">★ {g.rating}</span> : "—"}</td>
                        <td className="text-right tabular-nums">{fd ? `${fd}` : "—"}</td>
                        <td>{g.license ? <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700">{g.license}</span> : <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800">none</span>}</td>
                        <td>{g.active ? <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700">Active</span> : <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-500">Passive</span>}</td>
                      </tr>
                    );
                  })}
                  {rows.length === 0 && <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-400">No guides match.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function GuideForm({ initial, title, isAdmin, offices, busy, onSave, onCancel }: { initial: GuideInput; title: string; isAdmin: boolean; offices: { id: string; name: string }[]; busy: boolean; onSave: (f: GuideInput) => void; onCancel: () => void }) {
  const [f, setF] = useState<GuideInput>(initial);
  const set = (p: Partial<GuideInput>) => setF((x) => ({ ...x, ...p }));
  const toggleLang = (l: string) => set({ languages: (f.languages ?? []).includes(l) ? (f.languages ?? []).filter((x) => x !== l) : [...(f.languages ?? []), l] });
  return (
    <div className="rounded-2xl border border-[#16a9c7] bg-white p-5 shadow-sm">
      <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{title}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <label className="text-xs text-slate-600">First name<input value={f.firstName} onChange={(e) => set({ firstName: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Last name<input value={f.lastName} onChange={(e) => set({ lastName: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Nickname<input value={f.nickname ?? ""} onChange={(e) => set({ nickname: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Hometown<input value={f.hometown ?? ""} onChange={(e) => set({ hometown: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Country <span className="text-slate-400">(for country-aware sort)</span><CountrySelect value={f.countryCode} onChange={(code) => set({ countryCode: code ?? "" })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">Home office <span className="text-slate-400">(sort hint — never hides)</span><select value={f.homeOfficeId ?? ""} onChange={(e) => set({ homeOfficeId: e.target.value || null })} className={inp + " w-full"}><option value="">— (all offices)</option>{offices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
        <label className="text-xs text-slate-600">Date of birth<input type="date" value={f.dob ?? ""} onChange={(e) => set({ dob: e.target.value })} className={inp + " w-full"} /></label>
        <label className="text-xs text-slate-600">License<input list="lic" value={f.license ?? ""} onChange={(e) => set({ license: e.target.value })} className={inp + " w-full"} /><datalist id="lic">{LICENSES.map((l) => <option key={l} value={l} />)}</datalist></label>
        <label className="flex items-center gap-2 text-xs text-slate-600"><input type="checkbox" checked={!!f.guideDriver} onChange={(e) => set({ guideDriver: e.target.checked })} /> Guide-driver (can guide while driving)</label>
        <label className="text-xs text-slate-600">Rating (1–10){isAdmin ? <NumberField emptyAsZero min={0} max={10} value={f.rating} onChange={(v) => set({ rating: v ?? 0 })} className={inp + " w-full"} /> : <div className="mt-1 rounded bg-slate-100 px-2 py-1 text-slate-500">{f.rating || "—"} · Admin-only</div>}</label>
      </div>
      <div className="mt-3 text-xs font-semibold text-slate-600">Languages</div>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {LANGS.map((l) => (
          <label key={l} className={`cursor-pointer rounded-lg border px-2 py-1 text-xs ${(f.languages ?? []).includes(l) ? "border-sky-300 bg-sky-50 text-sky-700" : "border-slate-200 text-slate-600"}`}>
            <input type="checkbox" className="mr-1" checked={(f.languages ?? []).includes(l)} onChange={() => toggleLang(l)} />{l}
          </label>
        ))}
      </div>
      <label className="mt-3 block text-xs text-slate-600">Private notes (internal)<textarea value={f.privateNotes ?? ""} onChange={(e) => set({ privateNotes: e.target.value })} rows={2} className={inp + " w-full"} /></label>
      <div className="mt-3 flex gap-2">
        <button onClick={() => { if (!f.firstName?.trim() || !f.lastName?.trim() || !f.hometown?.trim()) return; onSave(f); }} disabled={busy} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "…" : "Save"}</button>
        <button onClick={onCancel} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
      </div>
    </div>
  );
}

function Detail({ g, rates, canEdit, isAdmin, offices, busy, wrap, onBack }: { g: G; rates: Rate[]; canEdit: boolean; isAdmin: boolean; offices: { id: string; name: string }[]; busy: boolean; wrap: (fn: () => Promise<unknown>) => Promise<void>; onBack: () => void }) {
  const [tab, setTab] = useState<"profile" | "rates" | "exp">("profile");
  const [editP, setEditP] = useState(false);
  const toInput = (x: G): GuideInput => ({ code: x.code ?? "", firstName: x.first_name, lastName: x.last_name, nickname: x.nickname ?? "", languages: x.languages ?? [], dob: x.dob ?? "", license: x.license ?? "", guideDriver: x.guide_driver, hometown: x.hometown ?? "", countryCode: x.country_code ?? "", homeOfficeId: x.home_office_id ?? null, rating: x.rating, expenseArrangement: x.expense_arrangement, privateNotes: x.private_notes ?? "" });

  const [rEdit, setREdit] = useState<string | null>(null);
  const [rf, setRf] = useState<GuideRateInput>({ guideId: g.id, serviceType: "", amount: 0, currency: "AZN" });
  const rOpenNew = () => { setRf({ guideId: g.id, serviceType: "", amount: 0, currency: "AZN", validTo: "" }); setREdit(""); };
  const rOpenEdit = (r: Rate) => { setRf({ guideId: g.id, serviceType: r.service_type, amount: r.amount, currency: r.currency, validTo: r.valid_to ?? "", note: r.note ?? "" }); setREdit(r.id); };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={onBack} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700">← Guides</button>
        <h2 className="text-lg font-bold text-[#1b2c46]">{g.first_name} {g.last_name}</h2>
        {g.rating > 0 && <span className="text-amber-500">★ {g.rating}</span>}
        <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${g.active ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{g.active ? "Active" : "Passive"}</span>
        {canEdit && <button onClick={() => wrap(() => setGuideActive(g.id, !g.active))} disabled={busy} className="ml-auto text-xs text-slate-500 hover:underline">{g.active ? "deactivate" : "activate"}</button>}
      </div>
      <div className="flex gap-1 border-b border-slate-200">
        {([["profile", "Profile"], ["rates", `Rates (${rates.length})`], ["exp", "Expenses policy"]] as const).map(([k, lbl]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-sm font-semibold ${tab === k ? "border-b-2 border-[#16a9c7] text-[#0c6f84]" : "text-slate-500"}`}>{lbl}</button>
        ))}
      </div>

      {tab === "profile" && (editP
        ? <GuideForm initial={toInput(g)} title="Edit guide" isAdmin={isAdmin} offices={offices} busy={busy} onCancel={() => setEditP(false)} onSave={(f) => wrap(async () => { await updateGuide(g.id, f); setEditP(false); })} />
        : (
          <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
            <div className="grid grid-cols-2 gap-x-8 gap-y-1 sm:grid-cols-3">
              <F k="Name / nickname" v={`${g.first_name} ${g.last_name}${g.nickname ? ` (${g.nickname})` : ""}`} />
              <F k="Languages" v={(g.languages ?? []).join(", ") || "—"} />
              <F k="Date of birth" v={g.dob ?? "—"} />
              <F k="License / certificate" v={g.license ?? "—"} />
              <F k="Guide-driver" v={g.guide_driver ? "Yes" : "No"} />
              <F k="Hometown" v={g.hometown ?? "—"} />
              <F k="Country" v={catalogCountryLabel(g.country_code) || "—"} />
              <F k="Home office" v={offices.find((o) => o.id === g.home_office_id)?.name ?? "—"} />
              <F k="Rating (Admin)" v={g.rating ? `★ ${g.rating}/10` : "—"} />
            </div>
            {g.private_notes && <p className="mt-2 text-xs text-slate-500">📝 {g.private_notes}</p>}
            {canEdit && <button onClick={() => setEditP(true)} className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Edit</button>}
          </div>
        ))}

      {tab === "rates" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-500"><th className="py-1">Service type</th><th className="text-right">Amount</th><th>Cur</th><th>Validity</th><th>Note</th><th></th></tr></thead>
            <tbody>
              {rates.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="py-1.5">{r.service_type}</td><td className="text-right tabular-nums">{r.amount}</td><td>{r.currency}</td><td>{formatDMY(r.valid_to)}</td><td className="text-xs">{r.note ?? "—"}</td>
                  <td className="text-right">{canEdit && <span className="flex justify-end gap-2 text-xs"><button onClick={() => rOpenEdit(r)} className="font-semibold text-[#0c6f84] hover:underline">edit</button><button onClick={() => { if (confirm("Delete this rate?")) wrap(() => deleteGuideRate(r.id)); }} className="text-slate-400 hover:text-red-600">✕</button></span>}</td>
                </tr>
              ))}
              {rates.length === 0 && <tr><td colSpan={6} className="py-3 text-center text-slate-400">No rates yet.</td></tr>}
            </tbody>
          </table>
          {canEdit && (rEdit !== null
            ? <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-5">
                <input placeholder="Service type" value={rf.serviceType} onChange={(e) => setRf({ ...rf, serviceType: e.target.value })} className={inp + " sm:col-span-2"} />
                <NumberField emptyAsZero step="any" placeholder="Amount" value={rf.amount} onChange={(v) => setRf({ ...rf, amount: v ?? 0 })} className={inp} />
                <select value={currencyValue(rf.currency)} onChange={(e) => setRf({ ...rf, currency: e.target.value })} className={inp}>{currencyOptions(rf.currency).map((c) => <option key={c} value={c}>{c}</option>)}</select>
                <input type="date" value={rf.validTo ?? ""} onChange={(e) => setRf({ ...rf, validTo: e.target.value })} className={inp} />
                <input placeholder="Note" value={rf.note ?? ""} onChange={(e) => setRf({ ...rf, note: e.target.value })} className={inp + " sm:col-span-3"} />
                <div className="flex gap-2 sm:col-span-2"><button onClick={() => { if (!rf.serviceType.trim()) return; wrap(async () => { await saveGuideRate(rEdit || null, rf); setREdit(null); }); }} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">Save</button><button onClick={() => setREdit(null)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">Cancel</button></div>
              </div>
            : <button onClick={rOpenNew} className="mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add rate</button>)}
          <p className="mt-2 text-xs text-slate-500">Each rate becomes a <b>group cost line</b> in a quotation (e.g. 2× Full-day + 1× Airport transfer), divided across paying pax, never charged to the tour leader.</p>
        </div>
      )}

      {tab === "exp" && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-sm shadow-sm">
          <h4 className="mb-1 font-semibold text-[#1b2c46]">Guide &amp; driver expenses (out-of-town tours)</h4>
          <p className="text-xs text-slate-500">When a guide works outside their home city, expenses are entered <b>manually per quotation</b> as <b>group cost lines</b> (sometimes the transport company already includes them — then omitted). Categories: Accommodation · Mealing · Intercity travel · Other. Internal costs — in cost/profit, not shown to the client.</p>
          <label className="mt-3 block text-xs text-slate-600">Default arrangement
            <select disabled={!canEdit} value={g.expense_arrangement} onChange={(e) => wrap(() => updateGuide(g.id, { ...toInput(g), expenseArrangement: e.target.value }))} className={inp + " ml-2 disabled:opacity-60"}>
              <option>Allowance</option><option>Stays with group</option>
            </select>
          </label>
          <p className="mt-1 text-xs text-slate-400">Allowance = per-diem, arranges own lodging · Stays with group = we book the room in the group hotel. The operator can still override per quotation. (Same logic for the bus driver.)</p>
        </div>
      )}
    </div>
  );
}

const F = ({ k, v }: { k: string; v: string }) => (<div className="border-b border-dashed border-slate-100 py-1"><span className="text-xs text-slate-500">{k}</span><div className="font-medium text-[#1b2c46]">{v}</div></div>);
