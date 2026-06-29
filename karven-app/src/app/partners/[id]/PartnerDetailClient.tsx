"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  TIERS, PARTNER_STATUSES, CONTACT_ROLES, CHANNELS,
  type Tier, type PartnerStatus, type ContactRole, type Channel,
} from "@/lib/partner/terms";
import { QUOTATION_LABEL, type QuotationStatus, RESERVATION_LABEL, type ReservationStatus } from "@/lib/quote/status";
import { updatePartner, addContact, setContactActive } from "../actions";
import { setPartnerDefaultBrand } from "../../settings/brandActions";

type Partner = Record<string, unknown> & { id: string; code: string; name: string };
type Contact = Record<string, unknown> & { id: string; name: string; role: ContactRole; active: boolean };
type Quote = { id: string; title: string; market: string; start_date: string | null; end_date: string | null; status: QuotationStatus; created_at: string };
type Res = { id: string; code: string; title: string; status: ReservationStatus; start_date: string | null; end_date: string | null; created_at: string };

const inp = "rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]";

export default function PartnerDetailClient(props: { partner: Partner; contacts: Contact[]; quotations: Quote[]; reservations: Res[]; brands: { id: string; name: string }[] }) {
  const router = useRouter();
  const p = props.partner;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: String(p.name ?? ""), country: String(p.country ?? ""), tier: (p.tier as Tier) ?? "regular",
    status: (p.status as PartnerStatus) ?? "active", currency: String(p.currency ?? "USD"),
    source_markets: String(p.source_markets ?? ""), languages: String(p.languages ?? ""), segment_focus: String(p.segment_focus ?? ""),
    credit_limit: p.credit_limit == null ? "" : String(p.credit_limit), credit_days: Number(p.credit_days ?? 0),
    default_commission_pct: Number(p.default_commission_pct ?? 0), payment_terms: String(p.payment_terms ?? ""), notes: String(p.notes ?? ""),
  });
  const [contact, setContact] = useState({ name: "", role: "reservations" as ContactRole, email: "", phone: "", channel: "" as "" | Channel, language: "", isDecisionMaker: false, isEmergency: false });

  async function save() {
    setBusy(true); setMsg(null);
    try {
      await updatePartner(p.id, { ...form, credit_limit: form.credit_limit === "" ? null : Number(form.credit_limit) });
      setMsg("Saved ✓"); router.refresh();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  async function submitContact() {
    setBusy(true); setMsg(null);
    try {
      await addContact({ partnerId: p.id, ...contact, channel: contact.channel || null });
      setContact({ name: "", role: "reservations", email: "", phone: "", channel: "", language: "", isDecisionMaker: false, isEmergency: false });
      router.refresh();
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <img src="/karven-logo.png" alt="KARVEN" className="mb-1 h-8 object-contain" />
            <h1 className="text-2xl font-bold text-[#1b2c46]">{form.name} <span className="font-mono text-sm text-slate-400">{p.code}</span></h1>
          </div>
          <Link href="/partners" className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">← Partners</Link>
        </div>

        {msg && <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700">{msg}</div>}

        {/* PROFILE + TERMS */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Profile &amp; commercial terms</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <F label="Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inp + " w-full"} /></F>
            <F label="Country"><input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} className={inp + " w-full"} /></F>
            <F label="Tier"><select value={form.tier} onChange={(e) => setForm({ ...form, tier: e.target.value as Tier })} className={inp + " w-full"}>{TIERS.map((t) => <option key={t}>{t}</option>)}</select></F>
            <F label="Status"><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as PartnerStatus })} className={inp + " w-full"}>{PARTNER_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></F>
            <F label="Billing currency"><input value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className={inp + " w-full"} /></F>
            <F label="Default commission %"><input type="number" step="any" value={form.default_commission_pct} onChange={(e) => setForm({ ...form, default_commission_pct: parseFloat(e.target.value) || 0 })} className={inp + " w-full text-right"} /></F>
            <F label="Source markets"><input value={form.source_markets} onChange={(e) => setForm({ ...form, source_markets: e.target.value })} className={inp + " w-full"} /></F>
            <F label="Languages"><input value={form.languages} onChange={(e) => setForm({ ...form, languages: e.target.value })} className={inp + " w-full"} /></F>
            <F label="Segment focus"><input value={form.segment_focus} onChange={(e) => setForm({ ...form, segment_focus: e.target.value })} className={inp + " w-full"} /></F>
            <F label="Credit limit"><input type="number" step="any" placeholder="no limit" value={form.credit_limit} onChange={(e) => setForm({ ...form, credit_limit: e.target.value })} className={inp + " w-full text-right"} /></F>
            <F label="Credit days"><input type="number" value={form.credit_days} onChange={(e) => setForm({ ...form, credit_days: parseInt(e.target.value) || 0 })} className={inp + " w-full text-right"} /></F>
            <F label="Payment terms"><input value={form.payment_terms} onChange={(e) => setForm({ ...form, payment_terms: e.target.value })} className={inp + " w-full"} /></F>
          </div>
          <F label="Notes" className="mt-3"><textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inp + " w-full"} rows={2} /></F>
          <button onClick={save} disabled={busy} className="mt-3 rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "Saving…" : "Save changes"}</button>
          {props.brands.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Default document brand</span>
              <select defaultValue={(p.default_brand_id as string) ?? ""} disabled={busy}
                onChange={(e) => { setBusy(true); setMsg(null); setPartnerDefaultBrand(p.id, e.target.value || null).then(() => { setMsg("Brand updated ✓"); router.refresh(); }).catch((err) => setMsg(err instanceof Error ? err.message : "Error")).finally(() => setBusy(false)); }}
                className={inp + " w-60"}>
                <option value="">Tenant default</option>
                {props.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <span className="text-xs text-slate-400">Used on this partner&apos;s documents unless a reservation overrides it.</span>
            </div>
          )}
        </section>

        {/* CONTACTS */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Contacts</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600"><th className="py-1.5" scope="col">Name</th><th scope="col">Role</th><th scope="col">Email</th><th scope="col">Phone</th><th scope="col">Channel</th><th scope="col">Flags</th><th></th></tr></thead>
              <tbody>
                {props.contacts.map((c) => (
                  <tr key={c.id} className={`border-t border-slate-100 ${c.active ? "text-slate-800" : "text-slate-400 line-through"}`}>
                    <td className="py-1.5 font-medium">{c.name}</td>
                    <td className="capitalize">{c.role}</td>
                    <td className="text-xs">{String(c.email ?? "—")}</td>
                    <td className="text-xs">{String(c.phone ?? "—")}</td>
                    <td className="text-xs">{String(c.channel ?? "—")}</td>
                    <td>{c.is_decision_maker ? <span title="Decision maker">★</span> : null}{c.is_emergency ? <span title="Emergency">🚨</span> : null}</td>
                    <td className="text-right">{c.active && <button onClick={() => setContactActive(c.id, p.id, false).then(() => router.refresh())} className="text-xs text-slate-400 hover:text-red-600">deactivate</button>}</td>
                  </tr>
                ))}
                {props.contacts.length === 0 && <tr><td colSpan={7} className="py-3 text-center text-slate-400">No contacts.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <F label="Name"><input value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} className={inp + " w-40"} /></F>
            <F label="Role"><select value={contact.role} onChange={(e) => setContact({ ...contact, role: e.target.value as ContactRole })} className={inp + " w-32"}>{CONTACT_ROLES.map((r) => <option key={r}>{r}</option>)}</select></F>
            <F label="Email"><input value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} className={inp + " w-44"} /></F>
            <F label="Phone"><input value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} className={inp + " w-32"} /></F>
            <F label="Channel"><select value={contact.channel} onChange={(e) => setContact({ ...contact, channel: e.target.value as Channel })} className={inp + " w-28"}><option value="">—</option>{CHANNELS.map((c) => <option key={c}>{c}</option>)}</select></F>
            <label className="flex items-center gap-1 pb-1.5 text-xs text-slate-600"><input type="checkbox" checked={contact.isDecisionMaker} onChange={(e) => setContact({ ...contact, isDecisionMaker: e.target.checked })} className="h-4 w-4 accent-[#16a9c7]" />DM</label>
            <label className="flex items-center gap-1 pb-1.5 text-xs text-slate-600"><input type="checkbox" checked={contact.isEmergency} onChange={(e) => setContact({ ...contact, isEmergency: e.target.checked })} className="h-4 w-4 accent-[#16a9c7]" />Emrg</label>
            <button onClick={submitContact} disabled={busy || !contact.name.trim()} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:opacity-50">+ Add contact</button>
          </div>
        </section>

        {/* HISTORY */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">History</h2>
          <div className="grid gap-4 lg:grid-cols-2">
            <div>
              <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Quotations ({props.quotations.length})</div>
              <div className="space-y-1">
                {props.quotations.map((q) => (
                  <Link key={q.id} href="/quotations" className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:border-[#16a9c7]">
                    <span className="text-slate-700">{q.title}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{QUOTATION_LABEL[q.status]}</span>
                  </Link>
                ))}
                {props.quotations.length === 0 && <p className="text-sm text-slate-400">None yet.</p>}
              </div>
            </div>
            <div>
              <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Reservations ({props.reservations.length})</div>
              <div className="space-y-1">
                {props.reservations.map((r) => (
                  <Link key={r.id} href="/reservations" className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:border-[#16a9c7]">
                    <span className="font-mono text-xs text-slate-500">{r.code}</span>
                    <span className="text-slate-700">{r.title}</span>
                    <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{RESERVATION_LABEL[r.status]}</span>
                  </Link>
                ))}
                {props.reservations.length === 0 && <p className="text-sm text-slate-400">None yet.</p>}
              </div>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function F({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return <label className={`text-sm text-slate-700 ${className}`}><div className="mb-1 text-xs font-semibold uppercase text-slate-500">{label}</div>{children}</label>;
}
