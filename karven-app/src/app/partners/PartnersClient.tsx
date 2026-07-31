"use client";
import PageHeader from "@/components/nav/PageHeader";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TIERS, PARTNER_STATUSES, type Tier, type PartnerStatus } from "@/lib/partner/terms";
import { createPartner } from "./actions";
import { inp } from "@/components/ui";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { COUNTRIES, countryName, searchCountries } from "@/lib/geo/countries";
import CityRequestsPanel, { type CityRequestRow } from "./CityRequestsPanel";

type Row = {
  id: string; code: string; name: string; country_code: string | null;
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

export default function PartnersClient({ rows, cityRequests, canReviewCities }: { rows: Row[]; cityRequests: CityRequestRow[]; canReviewCities: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [f, setF] = useState({ name: "", countryCode: null as string | null, tier: "regular" as Tier, status: "active" as PartnerStatus, currency: "USD", defaultCommissionPct: 0, code: "" });

  async function submit() {
    if (!f.countryCode) { setMsg("Country is required."); return; }
    setBusy(true); setMsg(null);
    try {
      const id = await createPartner({ ...f, countryCode: f.countryCode });
      setOpen(false); setF({ name: "", countryCode: null, tier: "regular", status: "active", currency: "USD", defaultCommissionPct: 0, code: "" });
      // ALPHA-002: refresh the client Router Cache so the newly-created partner appears in the
      // directory immediately on return. The server action already revalidatePath("/partners")
      // and the list page is force-dynamic; router.refresh() is the client-side complement that
      // drops the stale cached /partners RSC (otherwise the new row shows only after a manual reload).
      router.refresh();
      router.push(`/partners/${id}`);
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Partners" }]}
          title="Partners"
          description="B2B partner directory — profile, terms, contacts and quotation/booking history."
          actions={
            <button onClick={() => setOpen((v) => !v)} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New partner</button>
          }
        />

        {open && (
          <section className="rounded-2xl border border-[#16a9c7]/40 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#0c6f84]">New partner</h2>
            <div className="flex flex-wrap items-end gap-3">
              <L label="Name *"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inp + " w-56"} /></L>
              <L label="Country *">
                <SearchableSelect className="w-52" value={f.countryCode} selectedLabel={countryName(f.countryCode)}
                  ariaLabel="Partner country" placeholder="Search country…"
                  onChange={(v) => setF({ ...f, countryCode: v ?? f.countryCode })}
                  search={(q) => searchCountries(q).map((c) => ({ value: c.code, label: c.name, hint: c.code }))}
                  browse={() => COUNTRIES.slice(0, 12).map((c) => ({ value: c.code, label: c.name, hint: c.code }))} />
              </L>
              <L label="Code · invoice prefix"><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="auto · e.g. WGN" maxLength={5} title="2-5 characters A-Z/0-9 — becomes the invoice prefix (WGN-2706-03)" className={inp + " w-28"} /></L>
              <L label="Tier"><select value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value as Tier })} className={inp + " w-32"}>{TIERS.map((t) => <option key={t}>{t}</option>)}</select></L>
              <L label="Status"><select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as PartnerStatus })} className={inp + " w-32"}>{PARTNER_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></L>
              <L label="Currency"><input value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })} className={inp + " w-20"} /></L>
              <L label="Commission %"><input type="number" step="any" value={f.defaultCommissionPct} onChange={(e) => setF({ ...f, defaultCommissionPct: parseFloat(e.target.value) || 0 })} className={inp + " w-24 text-right"} /></L>
              <button onClick={submit} disabled={busy || !f.name.trim() || !f.countryCode} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "Saving…" : "Create"}</button>
              {msg && <span className="text-sm text-red-600">{msg}</span>}
            </div>
          </section>
        )}

        {canReviewCities && <CityRequestsPanel rows={cityRequests} />}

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
                    {/* ROUTE-LIGHTENING A — row-unique href into a twelve-query dynamic route, from an
                        unpaginated directory. Same rule as the /holds board (S3e-6): only hrefs that
                        differ per row are turned off; shared toolbar hrefs collapse in the router cache
                        and keep theirs.
                        The cost, stated the same way as on the reservations list: partners/[id]/loading.tsx
                        does NOT appear instantly any more. That skeleton lives in the [id] segment payload,
                        which is what the prefetch used to hold; on click the operator sees partners/loading.tsx
                        — the DIRECTORY skeleton — for one round trip first. Small, real, and accepted
                        against a 503. Not glossed, because the first draft of this comment did gloss it. */}
                    <td className="font-medium"><Link href={`/partners/${r.id}`} prefetch={false} className="text-[#0c6f84] hover:underline">{r.name}</Link></td>
                    <td>{r.country_code ? countryName(r.country_code) : "—"}</td>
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

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">{label}</div>{children}</label>;
}
