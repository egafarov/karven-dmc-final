"use client";

import { useState } from "react";
import PageHeader from "@/components/nav/PageHeader";
import { useRouter } from "next/navigation";
import { saveSettings } from "./actions";
import ScreenMessageBox from "@/components/ui/ScreenMessageBox";
import { SETTINGS_WRITE_SUBJECTS, settingsUnconfirmedMessage, settingsWriteScreenMessage } from "@/lib/settings/writeOutcome";
// SET-02 — the banner sentence is chosen by what this operator may actually change ON THIS PAGE.
import { settingsPermissionNotice } from "@/lib/settings/permissionNotice";
import { type ScreenMessage } from "@/lib/ui/saveOutcome";

// SET-WRITE-01 — the action ANSWERS what it decided; the catch is only for the answer that
// never arrived, and it deliberately does not read the error at all. There is nothing an Error
// object can tell this screen that the server has not already said in an authored sentence, and
// everything it CAN tell it — PostgREST text, a masked framework digest — is unsafe.
const SUBJECT = SETTINGS_WRITE_SUBJECTS.saveSettings;
import BrandsManager, { type BrandRow } from "./BrandsManager";
import BlackoutManager, { type BlackoutRow } from "./BlackoutManager";
import FxDefaultsManager from "./FxDefaultsManager";
import QuoteDocDefaultsManager from "./QuoteDocDefaultsManager";
import CommercialDefaultsManager from "./CommercialDefaultsManager";
import NumberingManager from "./NumberingManager";
import type { TenantConfig } from "@/lib/settings/config";

type Settings = Record<string, string | null> | null;
const inp = "w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]";

// SET-HYDR-01 — `today` is the operational (Baku) day computed once by the server page and
// threaded down, so the numbering preview reads the same day on the server and during
// hydration instead of each side asking its own clock. Required, never optional: an optional
// prop with a clock fallback is how the second clock creeps back in.
export default function SettingsClient({ settings, canEdit, brands, blackouts, canEditBlackout, fxDefaults, config, today }: { settings: Settings; canEdit: boolean; brands: BrandRow[]; blackouts: BlackoutRow[]; canEditBlackout: boolean; fxDefaults?: Record<string, number>; config?: TenantConfig; today: string }) {
  const router = useRouter();
  const [f, setF] = useState({
    brand_name: settings?.brand_name ?? "MICE&Travel",
    tagline: settings?.tagline ?? "Incoming DMC · Azerbaijan & Georgia",
    contact_email: settings?.contact_email ?? "",
    contact_phone: settings?.contact_phone ?? "",
    emergency_contact: settings?.emergency_contact ?? "",
    address: settings?.address ?? "",
    website: settings?.website ?? "",
    bank_details: settings?.bank_details ?? "",
    invoice_notes: settings?.invoice_notes ?? "",
    logo_url: settings?.logo_url ?? "",
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<ScreenMessage | null>(null);
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v });
  // SET-02 — ONE sentence, and it is chosen, not composed here: the notice module owns the words
  // and this screen owns neither the role matrix nor the copy.
  const permissionNotice = settingsPermissionNotice({ canEdit, canEditBlackout });

  async function save() {
    setBusy(true); setMsg(null);
    try { setMsg(settingsWriteScreenMessage(await saveSettings(f), SUBJECT)); router.refresh(); }
    catch { setMsg(settingsUnconfirmedMessage(SUBJECT)); } finally { setBusy(false); }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Settings" }]}
          title="Settings — brand & requisites"
          description="These appear on every generated document (itineraries, invoices, vouchers)."
        />

        <ScreenMessageBox message={msg} />
        {permissionNotice && <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">{permissionNotice}</div>}

        <fieldset disabled={!canEdit} className="space-y-4">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Brand</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <L label="Company / brand name"><input value={f.brand_name} onChange={(e) => set("brand_name", e.target.value)} className={inp} /></L>
              <L label="Tagline"><input value={f.tagline} onChange={(e) => set("tagline", e.target.value)} className={inp} /></L>
              <L label="Website"><input value={f.website} onChange={(e) => set("website", e.target.value)} className={inp} /></L>
              <L label="Address"><input value={f.address} onChange={(e) => set("address", e.target.value)} className={inp} /></L>
              <L label="Logo URL (shown on documents)"><input value={f.logo_url} onChange={(e) => set("logo_url", e.target.value)} placeholder="https://…/logo.png" className={inp} /></L>
            </div>
            {f.logo_url && <img src={f.logo_url} alt="logo preview" className="mt-3 h-12 object-contain" />}
            <div className="hidden">
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Contacts</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <L label="Sales email"><input value={f.contact_email} onChange={(e) => set("contact_email", e.target.value)} className={inp} /></L>
              <L label="Phone"><input value={f.contact_phone} onChange={(e) => set("contact_phone", e.target.value)} className={inp} /></L>
              <L label="Emergency / 24-7 ops contact"><input value={f.emergency_contact} onChange={(e) => set("emergency_contact", e.target.value)} className={inp} /></L>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Invoice defaults</h2>
            <L label="Bank details (shown on invoices)"><textarea value={f.bank_details} onChange={(e) => set("bank_details", e.target.value)} rows={3} className={inp} /></L>
            <div className="mt-3"><L label="Default invoice notes / payment terms"><textarea value={f.invoice_notes} onChange={(e) => set("invoice_notes", e.target.value)} rows={2} className={inp} /></L></div>
          </section>

          {canEdit && <button onClick={save} disabled={busy} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{busy ? "Saving…" : "Save settings"}</button>}
        </fieldset>

        <FxDefaultsManager fxDefaults={fxDefaults ?? {}} canEdit={canEdit} />
        {config && (
          <QuoteDocDefaultsManager
            validityDays={config.quoteDefaults.validityDays}
            childPolicy={config.documentDefaults.childPolicy}
            packageExcludes={config.documentDefaults.packageExcludes}
            canEdit={canEdit}
          />
        )}
        {config && (
          <CommercialDefaultsManager leaders={config.quoteDefaults.leaders} tiers={config.quoteDefaults.tiers} canEdit={canEdit} />
        )}
        {config && (
          <NumberingManager reservation={config.numbering.reservation} quotation={config.numbering.quotation} canEdit={canEdit} today={today} />
        )}
        <BrandsManager brands={brands} canEdit={canEdit} />
        <BlackoutManager blackouts={blackouts} canEdit={canEditBlackout} />
      </div>
    </main>
  );
}

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">{label}</div>{children}</label>;
}
