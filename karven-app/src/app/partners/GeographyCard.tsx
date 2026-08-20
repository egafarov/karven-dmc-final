"use client";
// S1 / LEG-001 — Partner geography card: controlled Country (required, searchable by
// name/alias/alpha-2/alpha-3), City (tenant catalogue filtered by Country; missing city
// is REQUESTED, never typed into storage), Languages (controlled ISO 639-1 multi-select).
// Changing Country while a City is selected asks for explicit inline confirmation
// (existing S3 confirm-chip convention) — cancel preserves both, confirm clears City.
// Pending city requests stay visibly pending and are NEVER treated as canonical.
import { useState } from "react";
import { useRouter } from "next/navigation";
import SearchableSelect from "@/components/ui/SearchableSelect";
import { COUNTRIES, countryName, searchCountries } from "@/lib/geo/countries";
import { languageName, searchLanguages } from "@/lib/geo/languages";
import { geoNormalize } from "@/lib/geo/normalize";
import { savePartnerGeography, requestCity } from "./actions";
import ScreenMessageBox from "@/components/ui/ScreenMessageBox";
import type { ScreenMessage } from "@/lib/ui/saveOutcome";
import {
  type PartnerWriteResult, type PartnerWriteSubject, PARTNER_WRITE_SUBJECTS,
  partnerWriteScreenMessage, partnerWriteMessage, partnerUnconfirmedMessage,
  PARTNER_COUNTRY_REQUIRED, CITY_REQUEST_COUNTRY_FIRST,
} from "@/lib/partner/writeOutcome";

export interface CityOpt { id: string; countryCode: string; name: string }
export interface PendingCityReq { id: string; countryCode: string; requestedName: string }
export interface ReviewNote { field: string; legacyValue: string }

export default function GeographyCard(props: {
  partnerId: string;
  countryCode: string | null;
  cityId: string | null;
  cities: CityOpt[];
  languageCodes: string[];
  pendingRequests: PendingCityReq[];
  reviewNotes: ReviewNote[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // PARTNER-WRITE-01 — text and tone as ONE value. The colour used to be decided by asking
  // whether the sentence contained "✓" or the word "pending", so a PostgREST refusal that
  // happened to mention neither rendered green, and one that happened to mention "pending"
  // rendered green as a success.
  const [msg, setMsg] = useState<ScreenMessage | null>(null);
  const [country, setCountry] = useState<string | null>(props.countryCode);
  const [city, setCity] = useState<string | null>(props.cityId);
  const [langs, setLangs] = useState<string[]>(props.languageCodes);
  const [confirmCountry, setConfirmCountry] = useState<string | null>(null); // pending new country
  const [reqOpen, setReqOpen] = useState(false);
  const [reqName, setReqName] = useState("");

  const cityOpts = props.cities.filter((c) => country !== null && c.countryCode === country);
  const cityById = new Map(props.cities.map((c) => [c.id, c]));
  const pendingHere = props.pendingRequests.filter((r) => country === null || r.countryCode === country);

  /** PARTNER-WRITE-01 — the one place this card decides what an outcome looks like. `after` runs
   *  ONLY on a confirmed save, so nothing the operator typed is cleared and no form is closed on
   *  the strength of an answer that never came back.
   *
   *  The MINOR-1 addendum gave the partner screen's copy of this wrapper a `rollback` for the one
   *  control that shows a STORED FACT instead of a draft. This card has no such control — country,
   *  city and languages are all a draft until Save is pressed — so it passes none, and the two
   *  wrappers stay the same shape rather than drifting into two dialects of one idea. */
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

  /** A rule this card enforces itself, before any request leaves the browser. It is a DECISION —
   *  red, and it says how to fix it — so it wears the same clothes as a server refusal. */
  const localInvalid = (subject: PartnerWriteSubject, message: string) =>
    setMsg(partnerWriteMessage({ kind: "invalid", message }, subject));

  function onCountryPick(next: string | null) {
    if (next === country) return;
    if (next === null) { localInvalid(PARTNER_WRITE_SUBJECTS.saveGeography, PARTNER_COUNTRY_REQUIRED); return; }
    if (city !== null) { setConfirmCountry(next); return; } // explicit confirmation first
    setCountry(next);
  }

  async function save() {
    if (!country) { localInvalid(PARTNER_WRITE_SUBJECTS.saveGeography, PARTNER_COUNTRY_REQUIRED); return; }
    await run(PARTNER_WRITE_SUBJECTS.saveGeography,
      () => savePartnerGeography(props.partnerId, { countryCode: country, cityId: city, languageCodes: langs }));
  }

  // FINAL / Blocker A: requests are RPC-only and require the partner's SAVED country —
  // requesting is gated on props.countryCode (DB state), never on the unsaved selection.
  const canRequestCity = props.countryCode !== null && country === props.countryCode;

  async function submitRequest() {
    const country0 = props.countryCode;
    if (!canRequestCity || !country0) { localInvalid(PARTNER_WRITE_SUBJECTS.requestCity, CITY_REQUEST_COUNTRY_FIRST); return; }
    await run(PARTNER_WRITE_SUBJECTS.requestCity,
      () => requestCity({ countryCode: country0, name: reqName, partnerId: props.partnerId }),
      // Closed and cleared ONLY when a request was actually FILED. Before this slice the box was
      // closed and the typed city name discarded BEFORE the answer arrived, so a refused request
      // left the operator with nothing to correct. "That city already exists" is `noted`, not
      // `saved` — amber, box stays open, because the operator's next move is to pick it from the
      // City list above rather than to type it again.
      () => { setReqOpen(false); setReqName(""); });
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Geography &amp; languages</h2>
      <p className="mb-3 text-xs text-slate-500">Country is required and controlled (search by name, alias or ISO code). City comes from the approved catalogue — request missing cities below. Languages are a controlled multi-select.</p>

      {props.reviewNotes.length > 0 && (
        <div className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <span className="font-bold uppercase">Migration review needed:</span>{" "}
          {props.reviewNotes.map((n) => `${n.field}: “${n.legacyValue}”`).join(" · ")} — the legacy value could not be
          mapped automatically; pick the correct controlled value and save.
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <L label="Country *">
          <SearchableSelect
            value={country} selectedLabel={countryName(country)} ariaLabel="Partner country"
            placeholder="Search country…"
            onChange={onCountryPick}
            search={(q) => searchCountries(q).map((c) => ({ value: c.code, label: c.name, hint: c.code }))}
            browse={() => COUNTRIES.slice(0, 12).map((c) => ({ value: c.code, label: c.name, hint: c.code }))}
          />
        </L>
        <L label="City">
          <SearchableSelect
            value={city} selectedLabel={city ? (cityById.get(city)?.name ?? "") : ""} ariaLabel="Partner city"
            placeholder={country ? "Search approved city…" : "Pick a country first"} disabled={!country} clearable
            onChange={(v) => setCity(v)}
            search={(q) => {
              const n = geoNormalize(q);
              return cityOpts.filter((c) => !n || geoNormalize(c.name).includes(n)).slice(0, 12)
                .map((c) => ({ value: c.id, label: c.name }));
            }}
            browse={() => cityOpts.slice(0, 12).map((c) => ({ value: c.id, label: c.name }))}
          />
        </L>
        <L label={`Languages${langs.length ? ` (${langs.length})` : ""}`}>
          <div>
            <div className="mb-1 flex flex-wrap gap-1.5">
              {langs.map((code) => (
                <span key={code} className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700">
                  {languageName(code)}
                  <button type="button" aria-label={`Remove ${languageName(code)}`} onClick={() => setLangs((l) => l.filter((x) => x !== code))}
                    className="text-sky-400 hover:text-red-600">✕</button>
                </span>
              ))}
              {langs.length === 0 && <span className="text-xs text-slate-400">None selected.</span>}
            </div>
            <SearchableSelect
              value={null} selectedLabel="" ariaLabel="Add language" placeholder="Add language…"
              onChange={(code) => { if (code) setLangs((l) => (l.includes(code) ? l : [...l, code].sort())); }}
              search={(q) => searchLanguages(q).filter((l) => !langs.includes(l.code))
                .map((l) => ({ value: l.code, label: l.name, hint: l.code }))}
            />
            <p className="mt-1 text-xs text-slate-500">Pick a language from the list to add it. Typing alone is not saved.</p>
          </div>
        </L>
      </div>

      {confirmCountry && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-xs text-amber-800">
          Change country to <b>{countryName(confirmCountry)}</b>? The selected city “{city ? cityById.get(city)?.name : ""}” will be cleared.
          <button type="button" disabled={busy} onClick={() => { setCountry(confirmCountry); setCity(null); setConfirmCountry(null); }}
            className="rounded bg-amber-600 px-2 py-0.5 font-semibold text-white hover:bg-amber-700 disabled:opacity-50">Change &amp; clear city</button>
          <button type="button" disabled={busy} onClick={() => setConfirmCountry(null)}
            className="rounded border border-amber-300 bg-white px-2 py-0.5 font-semibold text-amber-800">Cancel</button>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={save} disabled={busy || !country}
          className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">
          {busy ? "Saving…" : "Save geography"}
        </button>
        {!reqOpen && (
          <button type="button" onClick={() => setReqOpen(true)} disabled={busy || !canRequestCity}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[#16a9c7] disabled:opacity-50">
            Request missing city
          </button>
        )}
        {!canRequestCity && !reqOpen && (
          <span className="text-xs text-slate-500">Save the Partner Country first, then request a missing City.</span>
        )}
        <ScreenMessageBox message={msg} className="w-full" />
      </div>

      {reqOpen && (
        <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
          <span className="text-xs font-semibold text-slate-600">New city in {countryName(props.countryCode)}:</span>
          <input value={reqName} onChange={(e) => setReqName(e.target.value)} maxLength={120} placeholder="City name"
            className="rounded-lg border border-slate-300 px-2 py-1 text-sm focus:border-[#16a9c7] focus:outline-none" />
          <button type="button" onClick={submitRequest} disabled={busy || !reqName.trim()}
            className="rounded bg-[#16a9c7] px-2 py-1 text-xs font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">Submit request</button>
          <button type="button" onClick={() => { setReqOpen(false); setReqName(""); }} disabled={busy}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-600">Cancel</button>
        </div>
      )}

      {pendingHere.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {pendingHere.map((r) => (
            <span key={r.id} className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-700"
              title="Pending approval — not yet a canonical city">
              Pending: {r.requestedName} ({r.countryCode})
            </span>
          ))}
        </div>
      )}
    </section>
  );
}

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="text-sm text-slate-700"><div className="mb-1 text-xs font-semibold uppercase text-slate-500">{label}</div>{children}</label>;
}
