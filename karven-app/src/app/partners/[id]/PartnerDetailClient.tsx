"use client";
import PageHeader from "@/components/nav/PageHeader";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  TIERS, PARTNER_STATUSES, CONTACT_ROLES, CHANNELS,
  type Tier, type PartnerStatus, type ContactRole, type Channel,
} from "@/lib/partner/terms";
import { QUOTATION_LABEL, type QuotationStatus, RESERVATION_LABEL, type ReservationStatus } from "@/lib/quote/status";
import { updatePartner, addContact, setContactActive, savePartnerPaxTiers } from "../actions";
import GeographyCard, { type CityOpt, type PendingCityReq, type ReviewNote } from "../GeographyCard";
import PaymentCard from "../PaymentCard";
import { setPartnerDefaultBrand } from "../../settings/brandActions";
import { inp } from "@/components/ui";
import ScreenMessageBox from "@/components/ui/ScreenMessageBox";
// A-008 PARTNER-01 — `classifySaveError` / `refusalMessage` are gone from this screen. They were
// imported for one boundary — the pax-tier card, the last write here whose action threw a marked
// sentence — and that action returns now. No handler on this screen reads a thrown message any
// more, which is the whole point: in production there is nothing readable to read.
import { type ScreenMessage } from "@/lib/ui/saveOutcome";
import {
  type PartnerWriteResult, type PartnerWriteSubject, PARTNER_WRITE_SUBJECTS,
  partnerWriteScreenMessage, partnerUnconfirmedMessage, partnerSavedMessage,
} from "@/lib/partner/writeOutcome";
import type { Tier as PaxTier, VehKey } from "@/lib/pricing/engine";
import { VEH_CAP } from "@/lib/pricing/engine";
import {
  parsePartnerPaxTiers, addTierRow, removeTierRow, duplicateTierRow, moveTierRow, PAX_TIERS_MAX,
} from "@/lib/pricing/paxTiers";

type Partner = Record<string, unknown> & { id: string; code: string; name: string };
type Contact = Record<string, unknown> & { id: string; name: string; role: ContactRole; active: boolean };
type Quote = { id: string; title: string; market: string; start_date: string | null; end_date: string | null; status: QuotationStatus; created_at: string };
type Res = { id: string; code: string; title: string; status: ReservationStatus; start_date: string | null; end_date: string | null; created_at: string };

export default function PartnerDetailClient(props: { partner: Partner; contacts: Contact[]; quotations: Quote[]; reservations: Res[]; brands: { id: string; name: string }[]; role: string; canSeePayment: boolean; canManagePaxTiers: boolean; globalTiers: PaxTier[]; languageCodes: string[]; cities: CityOpt[]; pendingCityRequests: PendingCityReq[]; reviewNotes: ReviewNote[] }) {
  const router = useRouter();
  const p = props.partner;
  const [busy, setBusy] = useState(false);
  // PARTNER-WRITE-01 — the sentence and its colour are ONE value. They were two before: `msg` was
  // a bare string and the box that rendered it was always neutral slate, so a refusal, a lost
  // answer and a save all looked identical.
  const [msg, setMsg] = useState<ScreenMessage | null>(null);
  const [form, setForm] = useState({
    name: String(p.name ?? ""), tier: (p.tier as Tier) ?? "regular",
    status: (p.status as PartnerStatus) ?? "active", currency: String(p.currency ?? "USD"),
    segment_focus: String(p.segment_focus ?? ""),
    credit_limit: p.credit_limit == null ? "" : String(p.credit_limit),
    default_commission_pct: Number(p.default_commission_pct ?? 0), notes: String(p.notes ?? ""),
  });
  const [contact, setContact] = useState({ name: "", role: "reservations" as ContactRole, email: "", phone: "", channel: "" as "" | Channel, language: "", isDecisionMaker: false, isEmergency: false });
  // The default-brand picker was UNCONTROLLED (`defaultValue`), so a pick that the server refused
  // stayed on screen looking chosen. It is state now — and, unlike every other field on this
  // screen, it is ROLLED BACK when the write does not land. See the `onChange` below for why this
  // one control is the exception to "preserve the operator's input".
  const [brandId, setBrandId] = useState<string>((p.default_brand_id as string) ?? "");

  /** PARTNER-WRITE-01 — every write on this screen goes through here, so no handler decides for
   *  itself what a refusal looks like. Three outcomes, and only ONE of them is allowed to clear a
   *  form or refresh the page:
   *    resolved + recognised → the server DECIDED; its sentence and tone are shown.
   *    resolved + unrecognised → an action that stopped answering is NOT a success; amber.
   *    rejected → no usable answer at all; amber, and the operator is told to go and look.
   *  `after` runs ONLY on a confirmed save. That is the whole of requirement 6: nothing is
   *  cleared, closed or committed on the strength of an answer we did not get.
   *
   *  `rollback` is its mirror image, added by the MINOR-1 addendum: it runs on EVERY outcome that
   *  is not a confirmed save — a refusal, a lost answer, an unrecognised one — for the one kind of
   *  control that displays a STORED FACT rather than a draft. Exactly one control on this screen
   *  is like that; everything else keeps what the operator typed. */
  async function run(
    subject: PartnerWriteSubject,
    call: () => Promise<PartnerWriteResult>,
    after?: () => void,
    rollback?: () => void,
  ): Promise<void> {
    setBusy(true); setMsg(null);
    try {
      const shown = partnerWriteScreenMessage(await call(), subject);
      setMsg(shown);
      if (shown.tone === "ok") { after?.(); router.refresh(); }
      else rollback?.();
    } catch {
      setMsg(partnerUnconfirmedMessage(subject));
      rollback?.();
    } finally { setBusy(false); }
  }

  const save = () => run(PARTNER_WRITE_SUBJECTS.saveProfile, () => {
    const patch: Record<string, unknown> = { ...form };
    // credit_limit is gated to Admin/Master/Finance: include it ONLY when the field is shown, so a
    // non-privileged save never sends it (the server also drops it + the loader strips it — defense in depth).
    if (props.canSeePayment) patch.credit_limit = form.credit_limit === "" ? null : Number(form.credit_limit);
    else delete patch.credit_limit;
    return updatePartner(p.id, patch);
  });
  // The profile form is NEVER cleared — the values on screen are the partner's current values,
  // not a draft — so `save` passes no `after` at all.

  const submitContact = () => run(
    PARTNER_WRITE_SUBJECTS.addContact,
    () => addContact({ partnerId: p.id, ...contact, channel: contact.channel || null }),
    // Cleared ONLY on a confirmed save. Before this slice the form was emptied first and the
    // catch could not put the typed name, email and phone back — a refused contact had to be
    // retyped from memory.
    () => setContact({ name: "", role: "reservations", email: "", phone: "", channel: "", language: "", isDecisionMaker: false, isEmergency: false }),
  );

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Partners", href: "/partners" }, { label: form.name }]}
          title={<>{form.name} <span className="font-mono text-sm text-slate-400">{p.code}</span></>}
        />

        <ScreenMessageBox message={msg} />

        {/* PROFILE + TERMS */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Profile &amp; commercial terms</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <F label="Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inp + " w-full"} /></F>
            <F label="Tier"><select value={form.tier} onChange={(e) => setForm({ ...form, tier: e.target.value as Tier })} className={inp + " w-full"}>{TIERS.map((t) => <option key={t}>{t}</option>)}</select></F>
            <F label="Status"><select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as PartnerStatus })} className={inp + " w-full"}>{PARTNER_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></F>
            <F label="Billing currency"><input value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} className={inp + " w-full"} /></F>
            <F label="Default commission %"><input type="number" step="any" value={form.default_commission_pct} onChange={(e) => setForm({ ...form, default_commission_pct: parseFloat(e.target.value) || 0 })} className={inp + " w-full text-right"} /></F>
            <F label="Segment focus"><input value={form.segment_focus} onChange={(e) => setForm({ ...form, segment_focus: e.target.value })} className={inp + " w-full"} /></F>
            {/* Owner decision (2026-07-24): credit_limit is gated to Admin/Master/Finance — shown ONLY
                when canSeePayment (like the Payment policy card). Non-privileged roles never see it. */}
            {props.canSeePayment && <F label="Credit limit"><input type="number" step="any" placeholder="no limit" value={form.credit_limit} onChange={(e) => setForm({ ...form, credit_limit: e.target.value })} className={inp + " w-full text-right"} /><span className="mt-1 block text-[11px] leading-snug text-slate-500">Max outstanding balance for this partner. Payment term &amp; credit days are set under Payment policy.</span></F>}
          </div>
          <F label="Notes" className="mt-3"><textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inp + " w-full"} rows={2} /></F>
          <button onClick={save} disabled={busy} className="mt-3 rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "Saving…" : "Save changes"}</button>
          {props.brands.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Default document brand</span>
              {/* MINOR-1 — this select DISPLAYS A STORED FACT: whichever brand this partner's
                  documents will actually carry. Every other control on this screen holds a draft,
                  so keeping the operator's input there is right; keeping it HERE would be a lie —
                  the box would go on showing a brand the database refused, and a select fires no
                  `change` when the same option is picked again, so "just choose it once more"
                  is not even a retry the operator can perform. Confirmed save keeps the new
                  brand and reads the page back; a refusal, a lost answer and an unrecognised one
                  all roll the box back to `previous`, which is the server-backed value this
                  render was given. The message above says which of the three it was. */}
              <select value={brandId} disabled={busy}
                onChange={(e) => {
                  const previous = (p.default_brand_id as string) ?? "";
                  const next = e.target.value;
                  setBrandId(next);
                  void run(PARTNER_WRITE_SUBJECTS.setDefaultBrand, () => setPartnerDefaultBrand(p.id, next || null), undefined, () => setBrandId(previous));
                }}
                className={inp + " w-60"}>
                <option value="">Tenant default</option>
                {props.brands.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
              </select>
              <span className="text-xs text-slate-400">Used on this partner&apos;s documents unless a reservation overrides it.</span>
            </div>
          )}
        </section>

        {/* GEOGRAPHY & LANGUAGES (S1 — LEG-001) */}
        <GeographyCard
          partnerId={p.id}
          countryCode={(p.country_code as string | null) ?? null}
          cityId={(p.city_id as string | null) ?? null}
          cities={props.cities}
          languageCodes={props.languageCodes}
          pendingRequests={props.pendingCityRequests}
          reviewNotes={props.reviewNotes.filter((n) => n.field !== "payment_terms")}
        />

        {/* PAYMENT POLICY (S1 — LEG-002/003) — Admin/Master/Finance only (owner decision 2026-07-22).
            Supervisor/Regular: card hidden AND the four fields are stripped server-side (page.tsx). */}
        {props.canSeePayment && (
          <PaymentCard
            partnerId={p.id}
            termCode={(p.payment_term_code as string | null) ?? null}
            method={(p.payment_method as string | null) ?? null}
            prepaymentDays={(p.prepayment_days_before_arrival as number | null) ?? null}
            creditDays={(p.credit_days as number | null) ?? null}
            reviewNotes={props.reviewNotes.filter((n) => n.field === "payment_terms")}
          />
        )}

        {/* PAX TIERS (S3 — LEG-008/009/010) */}
        <PaxTiersCard
          partnerId={p.id}
          stored={p.default_pax_tiers}
          globalTiers={props.globalTiers}
          canManage={props.canManagePaxTiers}
          role={props.role}
          onSaved={() => router.refresh()}
        />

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
                    {/* PARTNER-WRITE-01 — this one had NO catch at all. A refused or lost
                        deactivation resolved into an unhandled rejection, the row stayed on
                        screen exactly as it was, and the operator was told nothing whatsoever. */}
                    <td className="text-right">{c.active && <button onClick={() => void run(PARTNER_WRITE_SUBJECTS.deactivateContact, () => setContactActive(c.id, p.id, false))} className="text-xs text-slate-400 hover:text-red-600">deactivate</button>}</td>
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

/* ---- S3: partner pax-tier default setup (LEG-008/009/010) ---- */
const PAX_VEHS: VehKey[] = ["sedan", "sprinter", "midi", "bus"];
const SUBJECT_PAX_TIERS = PARTNER_WRITE_SUBJECTS.savePaxTiers;

function PaxTiersCard(props: { partnerId: string; stored: unknown; globalTiers: PaxTier[]; canManage: boolean; role: string; onSaved: () => void }) {
  const storedSetup = parsePartnerPaxTiers(props.stored);
  const [rows, setRows] = useState<PaxTier[] | null>(() => (storedSetup ? structuredClone(storedSetup) : null));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<ScreenMessage | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const isCustom = rows !== null;
  const shown: readonly PaxTier[] = rows ?? props.globalTiers;
  const readOnly = !props.canManage;
  const op = (fn: (s: { tiers: readonly PaxTier[]; overrides: Record<string, number> }) => { tiers: readonly PaxTier[] }) =>
    setRows((r) => (r ? (fn({ tiers: r, overrides: {} }).tiers as PaxTier[]) : r));
  const edit = (i: number, patch: Partial<PaxTier>) => setRows((r) => (r ? r.map((x, k) => (k === i ? { ...x, ...patch } : x)) : r));
  /** A-008 PARTNER-01 — HISTORICAL PIN, INVERTED. PARTNER-WRITE-01 left this as the ONE write on
   *  this screen whose action was not adapted server-side: `savePartnerPaxTiers` is shared with
   *  QuoteClient, so that slice classified the THROW here instead. The classification could not
   *  work in production — Next replaces a thrown server-action sentence with a digest, marker and
   *  all — so a role refusal reached this card as amber, "this may already be saved", over a gate
   *  that had written nothing.
   *
   *  The action RETURNS now, and the quotation builder was converted in the same slice. This is
   *  the same three-outcome shape as `run()` above, and it keeps the two rules that matter: an
   *  unrecognised answer is amber, never success; and neither the draft rows nor the confirm chips
   *  are cleared unless the save is CONFIRMED. */
  async function persist(next: PaxTier[] | null, done: string) {
    setBusy(true); setMsg(null);
    try {
      // NOT named `shown` — that is already this card's rendered tier rows, ten lines above.
      const answer = partnerWriteScreenMessage(await savePartnerPaxTiers(props.partnerId, next), SUBJECT_PAX_TIERS);
      if (answer.tone !== "ok") { setMsg(answer); return; }
      // The card authors its own success sentence: one call both SAVES a setup and REMOVES one,
      // and the subject's default cannot say which just happened.
      setMsg(partnerSavedMessage(SUBJECT_PAX_TIERS, done));
      setConfirmReplace(false); setConfirmRemove(false);
      if (next === null) setRows(null);
      props.onSaved();
    } catch {
      setMsg(partnerUnconfirmedMessage(SUBJECT_PAX_TIERS));
    }
    finally { setBusy(false); }
  }
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Pax tiers (partner default)</h2>
        <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${isCustom ? "border-sky-300 bg-sky-50 text-sky-700" : "border-slate-300 bg-slate-100 text-slate-600"}`}>
          {isCustom ? `Custom full setup · ${rows!.length} rows` : "Inherits global defaults"}
        </span>
        {props.role === "finance" && <span className="rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-700">Finance · read-only</span>}
      </div>
      <p className="mb-3 text-xs text-slate-500">A custom setup COMPLETELY replaces the global ladder for this partner and seeds future/new quotations. Saved quotations and their versions are never rewritten. Managed by Admin or the office-tree Master.</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
            <th className="py-2" scope="col">#</th><th scope="col">Label</th><th scope="col">Pax</th><th scope="col">Vehicle</th><th scope="col">Markup %</th><th scope="col">Markup /pp</th><th></th></tr></thead>
          <tbody>
            {shown.map((t, i) => (
              <tr key={i} className="border-t border-slate-100 text-slate-800">
                <td className="py-2 text-xs text-slate-400">{i + 1}</td>
                {(!isCustom || readOnly) ? (<>
                  <td>{t.note ?? ""}</td>
                  <td className="tabular-nums">{t.pax}</td>
                  <td>{t.veh}<span className="ml-1 text-[11px] text-slate-400">cap {VEH_CAP[t.veh]}</span></td>
                  <td className="tabular-nums">{t.pct}</td>
                  <td className="tabular-nums">{t.pp}</td>
                  <td></td>
                </>) : (<>
                  <td><input value={t.note ?? ""} onChange={(e) => edit(i, { note: e.target.value })} className={inp + " w-28"} aria-label={`Row ${i + 1} label`} /></td>
                  <td><input type="number" value={t.pax} onChange={(e) => edit(i, { pax: parseInt(e.target.value) || 0 })} className={inp + " w-16 text-right"} aria-label={`Row ${i + 1} pax`} /></td>
                  <td><select value={t.veh} onChange={(e) => edit(i, { veh: e.target.value as VehKey })} className={inp + " w-24"} aria-label={`Row ${i + 1} vehicle`}>{PAX_VEHS.map((v) => <option key={v}>{v}</option>)}</select>
                    <span className="ml-1 text-[11px] text-slate-400">cap {VEH_CAP[t.veh]}</span></td>
                  <td><input type="number" step="any" value={t.pct} onChange={(e) => edit(i, { pct: parseFloat(e.target.value) || 0 })} className={inp + " w-16 text-right"} aria-label={`Row ${i + 1} markup %`} /></td>
                  <td><input type="number" step="any" value={t.pp} onChange={(e) => edit(i, { pp: parseFloat(e.target.value) || 0 })} className={inp + " w-20 text-right"} aria-label={`Row ${i + 1} markup per person`} /></td>
                  <td className="whitespace-nowrap text-right">
                    <button type="button" onClick={() => op((s) => moveTierRow(s, i, -1))} disabled={i === 0} title="Move up" aria-label={`Move row ${i + 1} up`} className="px-1 text-slate-400 hover:text-[#0c6f84] disabled:opacity-30">↑</button>
                    <button type="button" onClick={() => op((s) => moveTierRow(s, i, 1))} disabled={i === shown.length - 1} title="Move down" aria-label={`Move row ${i + 1} down`} className="px-1 text-slate-400 hover:text-[#0c6f84] disabled:opacity-30">↓</button>
                    <button type="button" onClick={() => op((s) => duplicateTierRow(s, i))} disabled={shown.length >= PAX_TIERS_MAX} title="Duplicate" aria-label={`Duplicate row ${i + 1}`} className="px-1 text-slate-400 hover:text-[#0c6f84] disabled:opacity-30">⧉</button>
                    <button type="button" onClick={() => op((s) => removeTierRow(s, i))} disabled={shown.length <= 1} title="Remove" aria-label={`Remove row ${i + 1}`} className="px-1 text-slate-400 hover:text-red-600 disabled:opacity-30">✕</button>
                  </td>
                </>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {props.canManage && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {!isCustom && (
            <button type="button" onClick={() => setRows(structuredClone(props.globalTiers))} className="rounded-lg border border-[#16a9c7] bg-white px-3 py-1.5 text-xs font-semibold text-[#0c6f84] hover:bg-[#e7f6f9]">Create custom setup (start from global)</button>
          )}
          {isCustom && (<>
            <button type="button" onClick={() => op((s) => addTierRow(s))} disabled={shown.length >= PAX_TIERS_MAX} className="rounded-lg border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7] disabled:opacity-40">+ Add row</button>
            {!confirmReplace && <button type="button" onClick={() => setConfirmReplace(true)} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">Save full setup</button>}
            {confirmReplace && (
              <span className="flex flex-wrap items-center gap-2 rounded-lg border border-sky-300 bg-sky-50 px-2 py-1 text-xs text-sky-900">
                Replace this partner’s COMPLETE default setup? Future/new quotations inherit it; saved quotations are not changed.
                <button type="button" onClick={() => rows && persist(rows, "Partner default setup saved ✓")} disabled={busy} className="rounded bg-[#16a9c7] px-2 py-0.5 font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "Saving…" : "Replace setup"}</button>
                <button type="button" onClick={() => setConfirmReplace(false)} disabled={busy} className="rounded border border-sky-300 bg-white px-2 py-0.5 font-semibold text-sky-900">Cancel</button>
              </span>
            )}
            {storedSetup && !confirmRemove && <button type="button" onClick={() => setConfirmRemove(true)} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-red-400 hover:text-red-600 disabled:opacity-50">Use global defaults</button>}
            {confirmRemove && (
              <span className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800">
                Remove the custom setup? This partner will INHERIT the global default ladder for future/new quotations.
                <button type="button" onClick={() => persist(null, "Custom setup removed — partner inherits global defaults ✓")} disabled={busy} className="rounded bg-amber-600 px-2 py-0.5 font-semibold text-white hover:bg-amber-700 disabled:opacity-50">{busy ? "Saving…" : "Remove & inherit"}</button>
                <button type="button" onClick={() => setConfirmRemove(false)} disabled={busy} className="rounded border border-amber-300 bg-white px-2 py-0.5 font-semibold text-amber-800">Cancel</button>
              </span>
            )}
            {!storedSetup && <button type="button" onClick={() => { setRows(null); setMsg(null); }} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#16a9c7] disabled:opacity-50">Discard draft</button>}
          </>)}
          {/* PARTNER-WRITE-01 — the colour was chosen by asking whether the SENTENCE began with
              "Failed", so any message that did not (a Postgres one, a digest one) rendered in the
              green of a save that worked. It comes from the outcome now. */}
          <ScreenMessageBox message={msg} className="w-full" />
        </div>
      )}
    </section>
  );
}
