"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MEAL_KINDS } from "@/lib/restaurant/mealPriceDefault";
import { saveMealDefault, setMealDefaultActive, type MealDefaultInput } from "./mealDefaultsActions";

// Typical meal price defaults management (Spec Pack S · Phase S1, owner D5=A).
// Tenant-wide reference: seeds a NEW quotation's meal lines when a meal exists but no concrete
// restaurant is selected yet. Editing here NEVER rewrites a saved quotation snapshot.
export type MealDefaultRow = {
  id: string; country: string | null; office_id: string | null; meal_kind: string; label: string | null;
  price_pp: number; currency: string; valid_from: string | null; valid_to: string | null; note: string | null; active: boolean;
};
type OfficeOpt = { id: string; name: string };

const inp = "rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]";
const blank = (): MealDefaultInput => ({ country: "", officeId: "", mealKind: "Both", label: "", pricePp: 0, currency: "USD", validFrom: "", validTo: "", note: "" });

export default function MealDefaultsSection({ defaults, offices, canEdit }: { defaults: MealDefaultRow[]; offices: OfficeOpt[]; canEdit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [form, setForm] = useState<MealDefaultInput>(blank());
  const officeName = (id: string | null) => (id ? offices.find((o) => o.id === id)?.name ?? "—" : "— all offices —");

  async function wrap(fn: () => Promise<unknown>) {
    setBusy(true); setErr(null);
    try { await fn(); setEditing(null); router.refresh(); }
    catch (e) { setErr(e instanceof Error ? e.message : "Failed"); }
    finally { setBusy(false); }
  }
  function openNew() { setForm(blank()); setEditing("new"); setErr(null); }
  function openEdit(r: MealDefaultRow) {
    setForm({ country: r.country ?? "", officeId: r.office_id ?? "", mealKind: r.meal_kind, label: r.label ?? "",
      pricePp: r.price_pp, currency: r.currency, validFrom: r.valid_from ?? "", validTo: r.valid_to ?? "", note: r.note ?? "" });
    setEditing(r.id); setErr(null);
  }
  const set = (patch: Partial<MealDefaultInput>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-labelledby="meal-defaults-h">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 id="meal-defaults-h" className="text-sm font-bold uppercase tracking-wide text-slate-700">Typical meal price defaults</h2>
        {canEdit && editing === null && (
          <button onClick={openNew} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-600 hover:border-[#16a9c7]">+ Add default</button>
        )}
      </div>
      <p className="mb-3 max-w-3xl text-xs text-slate-500">
        Per-person prices used to pre-fill a quotation&rsquo;s meal lines when a meal is planned but no concrete
        restaurant is chosen yet. A saved quotation keeps its own frozen prices — changing a default here only
        affects new quotes; a chosen restaurant menu overrides it.
      </p>

      {err && <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}

      {editing !== null && (
        <div className="mb-4 rounded-xl border border-[#16a9c7]/40 bg-[#f6feff] p-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="text-xs text-slate-600">Country<input aria-label="Country" value={form.country ?? ""} onChange={(e) => set({ country: e.target.value })} placeholder="e.g. Azerbaijan (blank = all)" className={inp + " w-full"} /></label>
            <label className="text-xs text-slate-600">Office
              <select aria-label="Office" value={form.officeId ?? ""} onChange={(e) => set({ officeId: e.target.value })} className={inp + " w-full"}>
                <option value="">— all offices —</option>
                {offices.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select></label>
            <label className="text-xs text-slate-600">Meal
              <select aria-label="Meal kind" value={form.mealKind ?? "Both"} onChange={(e) => set({ mealKind: e.target.value })} className={inp + " w-full"}>
                {MEAL_KINDS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select></label>
            <label className="text-xs text-slate-600">Label<input aria-label="Label" value={form.label ?? ""} onChange={(e) => set({ label: e.target.value })} placeholder="e.g. Local set lunch" className={inp + " w-full"} /></label>
            <label className="text-xs text-slate-600">Price / person<input aria-label="Price per person" type="number" min={0} step="0.01" value={form.pricePp ?? 0} onChange={(e) => set({ pricePp: Number(e.target.value) })} className={inp + " w-full"} /></label>
            <label className="text-xs text-slate-600">Currency<input aria-label="Currency" value={form.currency ?? "USD"} onChange={(e) => set({ currency: e.target.value.toUpperCase() })} placeholder="USD / AZN / GEL / EUR" className={inp + " w-full"} /></label>
            <label className="text-xs text-slate-600">Valid from<input aria-label="Valid from" type="date" value={form.validFrom ?? ""} onChange={(e) => set({ validFrom: e.target.value })} className={inp + " w-full"} /></label>
            <label className="text-xs text-slate-600">Valid to<input aria-label="Valid to" type="date" value={form.validTo ?? ""} onChange={(e) => set({ validTo: e.target.value })} className={inp + " w-full"} /></label>
            <label className="text-xs text-slate-600 sm:col-span-3">Note<input aria-label="Note" value={form.note ?? ""} onChange={(e) => set({ note: e.target.value })} className={inp + " w-full"} /></label>
          </div>
          <div className="mt-3 flex gap-2">
            <button disabled={busy} onClick={() => wrap(() => saveMealDefault(editing === "new" ? null : editing, form))}
              className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
            <button disabled={busy} onClick={() => { setEditing(null); setErr(null); }} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-600">Cancel</button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
            <th className="py-1.5 pr-2" scope="col">Country</th><th scope="col">Office</th><th scope="col">Meal</th><th scope="col">Label</th>
            <th className="text-right" scope="col">Price</th><th scope="col">Cur</th><th scope="col">Validity</th><th scope="col">Status</th>{canEdit && <th scope="col"></th>}</tr></thead>
          <tbody>
            {defaults.map((r) => (
              <tr key={r.id} className={`border-t border-slate-100 ${r.active ? "text-slate-800" : "text-slate-400"}`}>
                <td className="py-1.5 pr-2">{r.country || <span className="text-slate-400">all</span>}</td>
                <td className="text-xs">{officeName(r.office_id)}</td>
                <td>{r.meal_kind}</td>
                <td className="text-xs">{r.label || "—"}</td>
                <td className="text-right tabular-nums">{Number(r.price_pp).toFixed(2)}</td>
                <td>{r.currency}</td>
                <td className="text-xs text-slate-500">{r.valid_from || r.valid_to ? `${r.valid_from ?? "…"} → ${r.valid_to ?? "…"}` : "always"}</td>
                <td>{r.active ? <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">active</span> : <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">off</span>}</td>
                {canEdit && (
                  <td className="text-right whitespace-nowrap">
                    <button onClick={() => openEdit(r)} className="text-xs font-semibold text-[#0c6f84] hover:underline">edit</button>
                    <button disabled={busy} onClick={() => wrap(() => setMealDefaultActive(r.id, !r.active))} className="ml-3 text-xs font-semibold text-slate-400 hover:text-slate-700">{r.active ? "deactivate" : "activate"}</button>
                  </td>
                )}
              </tr>
            ))}
            {defaults.length === 0 && (
              <tr><td colSpan={canEdit ? 9 : 8} className="py-3 text-center text-xs text-slate-400">No typical meal prices yet{canEdit ? " — add one so new quotes can pre-fill meal lines." : "."}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
