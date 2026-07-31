"use client";

import { useState } from "react";
import Link from "next/link";
import ItinerariesNav from "@/components/nav/ItinerariesNav";
import PageHeader from "@/components/nav/PageHeader";
import { useRouter } from "next/navigation";
import { deleteTemplate } from "../quote/actions";

type Row = { id: string; name: string; market: string; notes: string | null; countries: string[] | null; halal_friendly: boolean | null; version: number | null; created_at: string; from_pp: number | null; stays: number };

export default function TemplatesClient({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function del(id: string) {
    if (typeof window !== "undefined" && !window.confirm("Delete this template? This cannot be undone.")) return;
    setBusy(id); setMsg(null);
    try { await deleteTemplate(id); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(null); }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Itineraries" }, { label: "Templates" }]}
          title="Program templates"
          description={<>Reusable itineraries. &ldquo;Use&rdquo; loads a template into the builder and recalculates at current rates for a new partner.</>}
          actions={
            <>
              <Link href="/quote" className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab]">+ New quotation</Link>
              <Link href="/dashboard" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Dashboard</Link>
            </>
          }
          sectionNav={<ItinerariesNav />}
        />

        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-2" scope="col">Template</th><th scope="col">Countries</th><th scope="col">Market</th><th className="text-right" scope="col">Ver</th><th className="text-right" scope="col">Stays</th><th className="text-right" scope="col">From /pp</th><th scope="col">Action</th></tr></thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} className="border-t border-slate-100 align-middle text-slate-800">
                    <td className="py-2 font-medium text-[#1b2c46]">
                      {/* ROUTE-LIGHTENING A — TWO row-unique hrefs across three links: "Use →" opens the
                          QUOTE BUILDER (fourteen queries), and /templates/{id} is rendered twice (name and
                          "history"), which the router cache would collapse to one request anyway. Both
                          links carry the prop so the rule reads the same at every call site rather than
                          leaving one exception a later reader has to re-derive. The toolbar links above
                          share one href each, collapse in the router cache, and keep their prefetch.
                          Same rule as the /holds board (S3e-6). */}
                      <Link href={`/templates/${t.id}`} prefetch={false} className="hover:text-[#0c6f84] hover:underline">{t.name}</Link>
                      {t.halal_friendly ? <span className="ml-1 rounded bg-emerald-50 px-1 text-[10px] font-bold text-emerald-700">halal</span> : null}
                      {t.notes ? <span className="ml-1 text-xs text-slate-400">· {t.notes}</span> : null}
                    </td>
                    <td>{(t.countries ?? []).map((c) => <span key={c} className="mr-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600">{c}</span>)}{(t.countries ?? []).length === 0 && <span className="text-slate-400">—</span>}</td>
                    <td className="capitalize">{t.market}</td>
                    <td className="text-right tabular-nums text-slate-500">v{t.version ?? 1}</td>
                    <td className="text-right tabular-nums">{t.stays}</td>
                    <td className="text-right tabular-nums">{t.from_pp != null ? `$${t.from_pp.toLocaleString("en-US")}` : "—"}</td>
                    <td className="whitespace-nowrap">
                      <Link href={`/quote?template=${t.id}`} prefetch={false} className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700">Use →</Link>
                      <Link href={`/templates/${t.id}`} prefetch={false} className="ml-2 text-xs text-slate-500 hover:text-[#0c6f84]">history</Link>
                      <button onClick={() => del(t.id)} disabled={busy === t.id} className="ml-2 text-xs text-slate-400 hover:text-red-600 disabled:opacity-50">delete</button>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-slate-400">No templates yet. Build a quotation and click &ldquo;Save as template&rdquo;.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
