"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createBrand, updateBrand, setDefaultBrand, deleteBrand, type BrandInput } from "./brandActions";

export type BrandRow = BrandInput & { id: string; is_default: boolean };

const FIELDS: { key: keyof BrandInput; label: string; area?: boolean }[] = [
  { key: "name", label: "Brand name" },
  { key: "tagline", label: "Tagline" },
  { key: "contact_email", label: "Contact email" },
  { key: "contact_phone", label: "Contact phone" },
  { key: "emergency_contact", label: "Emergency contact" },
  { key: "address", label: "Address" },
  { key: "website", label: "Website" },
  { key: "logo_url", label: "Logo URL (http/https)" },
  { key: "bank_details", label: "Bank details (invoice)", area: true },
  { key: "invoice_notes", label: "Default invoice notes", area: true },
];

const inp = "w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]";

function BrandForm({ initial, onSubmit, submitLabel, busy }: { initial: BrandInput; onSubmit: (v: BrandInput) => void; submitLabel: string; busy: boolean }) {
  const [v, setV] = useState<BrandInput>(initial);
  const stampUrl = (v.stamp_url ?? "").trim();
  const stampLooksValid = /^https?:\/\//i.test(stampUrl) || (/^\//.test(stampUrl) && !/^\/\//.test(stampUrl));
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {FIELDS.map((f) => (
        <label key={String(f.key)} className={`text-xs text-slate-600 ${f.area ? "sm:col-span-2" : ""}`}>
          {f.label}
          {f.area
            ? <textarea value={(v[f.key] as string) ?? ""} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} rows={2} className={inp + " mt-0.5"} />
            : <input value={(v[f.key] as string) ?? ""} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} className={inp + " mt-0.5"} />}
        </label>
      ))}
      {/* P1-A4.1 — stamp/signature settings (rendering on Invoice + Voucher arrives in A4.2/A4.3) */}
      <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
        <label className="text-xs text-slate-600">
          Stamp image URL (https or /path)
          <input value={v.stamp_url ?? ""} onChange={(e) => setV({ ...v, stamp_url: e.target.value })} placeholder="https://…/stamp.png or /stamps/brand.png" className={inp + " mt-0.5"} aria-label="Stamp image URL" />
        </label>
        <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-slate-700">
          <input type="checkbox" checked={v.show_stamp === true} onChange={(e) => setV({ ...v, show_stamp: e.target.checked })} className="h-4 w-4 accent-[#16a9c7]" aria-label="Print stamp on documents" />
          <span className="font-semibold">Print stamp/signature on Invoice + Voucher</span>
        </label>
        <p className="mt-1 text-[11px] text-slate-500">Used later on Invoice and Voucher only. Leave disabled until the final stamp image is ready.</p>
        {v.show_stamp === true && !stampUrl && (
          <p className="mt-1 rounded bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-800">⚠ Stamp is enabled but no image URL is set — documents will print without a stamp.</p>
        )}
        {stampUrl && stampLooksValid && /^https?:\/\//i.test(stampUrl) && (
          <img src={stampUrl} alt="stamp preview" className="mt-2 h-16 object-contain" />
        )}
      </div>
      <div className="sm:col-span-2">
        <button onClick={() => onSubmit(v)} disabled={busy || !(v.name ?? "").trim()} className="rounded-lg bg-[#16a9c7] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">{submitLabel}</button>
      </div>
    </div>
  );
}

export default function BrandsManager({ brands, canEdit }: { brands: BrandRow[]; canEdit: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const run = (fn: () => Promise<void>) => async () => {
    setBusy(true); setMsg(null);
    try { await fn(); setAdding(false); setOpenId(null); router.refresh(); }
    catch (e) { setMsg(e instanceof Error ? e.message : "Error"); }
    finally { setBusy(false); }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-1 flex items-center justify-between">
        <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Brands (white-label)</h2>
        {canEdit && !adding && <button onClick={() => { setAdding(true); setOpenId(null); }} className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-700 hover:border-[#16a9c7]">+ New brand</button>}
      </div>
      <p className="mb-3 text-xs text-slate-500">Each document uses, in order: the reservation&apos;s brand override → the partner&apos;s default brand → the tenant default brand below.</p>
      {msg && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</div>}

      {adding && (
        <div className="mb-4 rounded-xl border border-dashed border-slate-300 p-3">
          <div className="mb-2 text-xs font-semibold uppercase text-slate-500">New brand</div>
          <BrandForm initial={{ name: "" }} submitLabel="Create brand" busy={busy} onSubmit={(v) => run(() => createBrand(v))()} />
          <button onClick={() => setAdding(false)} className="mt-2 text-xs text-slate-500 hover:text-slate-700">Cancel</button>
        </div>
      )}

      <div className="space-y-2">
        {brands.map((b) => (
          <div key={b.id} className="rounded-xl border border-slate-200">
            <div className="flex items-center justify-between px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[#1b2c46]">{b.name}</span>
                {b.is_default && <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">Default</span>}
              </div>
              {canEdit && (
                <div className="flex items-center gap-2 text-xs">
                  {!b.is_default && <button onClick={run(() => setDefaultBrand(b.id))} disabled={busy} className="font-semibold text-[#0c6f84] hover:underline disabled:opacity-50">Set default</button>}
                  <button onClick={() => setOpenId(openId === b.id ? null : b.id)} className="font-semibold text-slate-600 hover:underline">{openId === b.id ? "Close" : "Edit"}</button>
                  {!b.is_default && <button onClick={run(() => deleteBrand(b.id))} disabled={busy} className="text-slate-500 hover:text-red-600 disabled:opacity-50">Delete</button>}
                </div>
              )}
            </div>
            {openId === b.id && canEdit && (
              <div className="border-t border-slate-100 p-3">
                <BrandForm initial={b} submitLabel="Save brand" busy={busy} onSubmit={(v) => run(() => updateBrand(b.id, v))()} />
              </div>
            )}
          </div>
        ))}
        {brands.length === 0 && <p className="py-3 text-center text-sm text-slate-500">No brands yet.</p>}
      </div>
    </section>
  );
}
