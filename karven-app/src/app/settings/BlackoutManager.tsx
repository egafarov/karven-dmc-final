"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBlackout, updateBlackout, deleteBlackout, type BlackoutInput } from "./blackoutActions";

export type BlackoutRow = BlackoutInput & { id: string };

const inp = "rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]";
const empty: BlackoutInput = { country: "", city: "", name: "", kind: "warning", from_date: "", to_date: "", note: "" };

export default function BlackoutManager({ blackouts, canEdit }: { blackouts: BlackoutRow[]; canEdit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [f, setF] = useState<BlackoutInput>(empty);

  const run = (fn: () => Promise<void>, reset = false) => async () => {
    setBusy(true); setMsg(null);
    try { await fn(); if (reset) setF(empty); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Error"); }
    finally { setBusy(false); }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Blackout calendar</h2>
      <p className="mb-3 text-xs text-slate-500">Public holidays, big events, closures. <b>Hard</b> = avoid; <b>Warning</b> = heads-up. Shown wherever a tour&apos;s dates overlap a blackout.</p>
      {msg && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</div>}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
            <th className="py-1" scope="col">Country</th><th scope="col">City</th><th scope="col">Name</th><th scope="col">Kind</th><th scope="col">From</th><th scope="col">To</th><th></th></tr></thead>
          <tbody>
            {blackouts.map((b) => (
              <tr key={b.id} className="border-t border-slate-100">
                <td className="py-1 pr-2">{canEdit ? <input defaultValue={b.country} onBlur={(e) => run(() => updateBlackout(b.id, { ...b, country: e.target.value }))()} className={inp + " w-28"} /> : b.country}</td>
                <td className="pr-2">{canEdit ? <input defaultValue={b.city ?? ""} onBlur={(e) => run(() => updateBlackout(b.id, { ...b, city: e.target.value }))()} className={inp + " w-24"} /> : (b.city ?? "—")}</td>
                <td className="pr-2">{canEdit ? <input defaultValue={b.name} onBlur={(e) => run(() => updateBlackout(b.id, { ...b, name: e.target.value }))()} className={inp + " w-40"} /> : b.name}</td>
                <td>{canEdit
                  ? <select defaultValue={b.kind} onChange={(e) => run(() => updateBlackout(b.id, { ...b, kind: e.target.value }))()} className={inp + " w-24"}><option value="warning">Warning</option><option value="hard">Hard</option></select>
                  : <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${b.kind === "hard" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>{b.kind}</span>}</td>
                <td className="pr-2">{canEdit ? <input type="date" defaultValue={b.from_date} onBlur={(e) => run(() => updateBlackout(b.id, { ...b, from_date: e.target.value }))()} className={inp} /> : b.from_date}</td>
                <td className="pr-2">{canEdit ? <input type="date" defaultValue={b.to_date} onBlur={(e) => run(() => updateBlackout(b.id, { ...b, to_date: e.target.value }))()} className={inp} /> : b.to_date}</td>
                <td className="text-right">{canEdit && <button onClick={run(() => deleteBlackout(b.id))} disabled={busy} className="text-xs text-slate-500 hover:text-red-600 disabled:opacity-50" aria-label="Delete blackout">✕</button>}</td>
              </tr>
            ))}
            {blackouts.length === 0 && <tr><td colSpan={7} className="py-3 text-center text-slate-500">No blackouts yet.</td></tr>}
          </tbody>
        </table>
      </div>

      {canEdit && (
        <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
          <input placeholder="Country" value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} className={inp + " w-28"} />
          <input placeholder="City (opt.)" value={f.city ?? ""} onChange={(e) => setF({ ...f, city: e.target.value })} className={inp + " w-24"} />
          <input placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inp + " w-40"} />
          <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className={inp + " w-24"}><option value="warning">Warning</option><option value="hard">Hard</option></select>
          <input type="date" value={f.from_date} onChange={(e) => setF({ ...f, from_date: e.target.value })} className={inp} />
          <input type="date" value={f.to_date} onChange={(e) => setF({ ...f, to_date: e.target.value })} className={inp} />
          <button onClick={run(() => createBlackout(f), true)} disabled={busy || !f.country.trim() || !f.name.trim() || !f.from_date || !f.to_date} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:opacity-50">+ Add blackout</button>
        </div>
      )}
    </section>
  );
}
