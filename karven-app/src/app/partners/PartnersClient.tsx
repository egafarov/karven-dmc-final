"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TIERS, PARTNER_STATUSES, type Tier, type PartnerStatus } from "@/lib/partner/terms";
import { createPartner } from "./actions";

type Row = {
  id: string; code: string; name: string; country: string | null;
  tier: Tier; status: PartnerStatus; currency: string; default_commission_pct: number; active: boolean;
};

const tierBadge: Record<Tier, string> = {
  strategic: "bg-violet-100 text-violet-700", regular: "bg-slate-100 text-slate-700",
  occasional: "bg-sky-100 text-sky-700", test: "bg-amber-100 text-amber-800",
};
const statusBadge: Record<PartnerStatus, string> = {
  active: "bg-emerald-100 text-emerald-700", prospective: "bg-sky-100 text-sky-700",
  dormant: "bg-zinc-200 text-zinc-600", blocked: "bg-red-100 text-red-700",
};

export default function PartnersClient({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [f, setF] = useState({ name: "", country: "", tier: "regular" as Tier, status: "active" as PartnerStatus, currency: "USD", defaultCommissionPct: 0, code: "" });

  async function submit() {
    setBusy(true); setMsg(null);
    try {
      const id = await createPartner(f);
      setOpen(false); setF({ name: "", country: "", tier: "regular", status: "active", currency: "USD", defaultCommissionPct: 0, code: "" });
      router.push(`/partners/${id}`);
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-extrabold tracking-[0.25em] text-[#1b2c46]">KARVEN</div>
            <h1 className="text-2xl font-bold text-[#1b2c46]">Partners</h1>
            <p className="text-sm text-slate-600">B2B partner directory — profile, terms, contacts and quotation/booking history.</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setOpen((v) => !v)} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New partner</button>
            <Link href="/dashboard" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Dashboard</Link>
          </div>
        </div>

        {open && (
          <section className="rounded-2xl border border-[#16a9c7]/40 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#0c6f84]">New partner</h2>
            <div className="flex flex-wrap items-end gap-3">
              <L label="Name *"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inp + " w-56"} /></L>
              <L label="Country"><input value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} className={inp + " w-40"} /></L>
              <L label="Code (auto)"><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="auto" className={inp + " w-24"} /></L>
              <L label="Tier"><select value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value as Tier })} className={inp + " w-32"}>{TIERS.map((t) => <option key={t}>{t}</option>)}</select></L>
              <L label="Status"><select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as PartnerStatus })} className={inp + " w-32"}>{PARTNER_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></L>
              <L label="Currency"><input value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })} className={inp + " w-20"} /></L>
              <L label="Commission %"><input type="number" step="any" value={f.defaultCommissionPct} onChange={(e) => setF({ ...f, defaultCommissionPct: parseFloat(e.target.value) || 0 })} className={inp + " w-24 text-right"} /></L>
              <button onClick={submit} disabled={busy || !f.name.trim()} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "Saving…" : "Create"}</button>
              {msg && <span className="text-sm text-red-600">{msg}</span>}
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-2" scope="col">Code</th><th scope="col">Name</th><th scope="col">Country</th>
                <th scope="col">Tier</th><th scope="col">Status</th><th scope="col">Cur</th><th className="text-right" scope="col">Comm %</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={`border-t border-slate-100 ${r.active ? "text-slate-800" : "text-slate-400"}`}>
                    <td className="py-2 font-mono text-xs font-semibold text-[#1b2c46]">{r.code}</td>
                    <td className="font-medium"><Link href={`/partners/${r.id}`} className="text-[#0c6f84] hover:underline">{r.name}</Link></td>
                    <td>{r.country ?? "—"}</td>
                    <td><span className={`rounded px-2 py-0.5 text-xs font-bold capitalize ${tierBadge[r.tier]}`}>{r.tier}</span></td>
                    <td><span className={`rounded px-2 py-0.5 text-xs font-bold capitalize ${statusBadge[r.status]}`}>{r.status}</span></td>
                    <td>{r.currency}</td>
                    <td className="text-right tabular-nums">{Number(r.default_commission_pct)}%</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-slate-400">No partners yet. Create one to start linking quotations.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}

const inp = "rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]";
function L({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">{label}</div>{children}</label>;
}
