"use client";

// W3-003 — Payable suppliers screen. Two jobs, in this order:
//   1. explain what a supplier IS (a company or person KARVEN pays), because the whole reason
//      the supplier picker looked broken is that "catalogue entry" and "payee" are different
//      things and nothing on screen ever said so;
//   2. let an operator register one, deliberately, one at a time — and correct it afterwards.
//
// Written for a fluent-but-not-native reader (AZ / RU / TR): short sentences, no idiom, no
// phrasal verbs, and the consequence in the same sentence as the act. Two words are avoided on
// purpose. "Offer" means a price proposal to a client in this industry, so a supplier is
// "hidden" or "shown", never "offered". "Picker" is developer vocabulary, so the screen says
// "supplier lists". "Payable" survives in the title because it is the owner's term — which is
// exactly why the first line under the title defines it.

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PageHeader from "@/components/nav/PageHeader";
import { inp } from "@/components/ui";
import {
  PAYABLE_SUPPLIER_CATEGORIES,
  PAYABLE_SUPPLIER_CATEGORY_LABEL,
  PAYABLE_SUPPLIER_CATEGORY_RULE,
  normalizeSupplierName,
  cleanSupplierName,
  type PayableSupplierCategory,
} from "@/lib/supplier/payable";
import { registerPayableSupplier, updatePayableSupplier, setPayableSupplierActive } from "./actions";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import {
  HIDE_SUPPLIER_TITLE, hideSupplierQuestion, HIDE_SUPPLIER_BODY,
  HIDE_SUPPLIER_CONFIRM, HIDE_SUPPLIER_CANCEL,
} from "@/lib/ui/catalogueDialogs";

export interface PayableSupplierRow {
  id: string;
  name: string;
  category: string;
  city: string | null;
  active: boolean;
  office_id: string | null;
}
export interface CatalogName { name: string; city: string | null }
export interface CatalogNames { transport: CatalogName[]; restaurant: CatalogName[]; guide: CatalogName[] }

const LABEL: Record<string, string> = { ...PAYABLE_SUPPLIER_CATEGORY_LABEL, hotel: "Hotel" };
const labelOf = (c: string) => LABEL[c] ?? c;

const TONE: Record<string, string> = {
  transport: "bg-sky-100 text-sky-800",
  restaurant: "bg-amber-100 text-amber-800",
  guide: "bg-emerald-100 text-emerald-800",
  entrance: "bg-purple-100 text-purple-800",
  other: "bg-slate-100 text-slate-700",
  hotel: "bg-slate-100 text-slate-700",
};

const ROW_ACTION =
  "min-h-6 rounded px-1.5 py-0.5 text-xs font-semibold text-[#0c6f84] underline underline-offset-2 hover:bg-white disabled:opacity-50";

export default function PayableSuppliersClient(props: {
  suppliers: PayableSupplierRow[];
  catalogNames: CatalogNames;
  officeLabels: Record<string, string>;
  myOfficeId: string | null;
  /** null = admin (every visible office). Otherwise the exact offices this user may write in. */
  manageableOfficeIds: string[] | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [warn, setWarn] = useState<string | null>(null);

  const [cat, setCat] = useState<PayableSupplierCategory>("transport");
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [pick, setPick] = useState("");
  /** The review step. An in-page panel, not window.confirm: a browser that has been told to
   *  block extra dialogs makes confirm() return false forever, and the button would then do
   *  nothing at all, silently — during exactly the bulk registration that provokes the block. */
  const [pending, setPending] = useState<{ name: string; city: string; category: PayableSupplierCategory } | null>(null);

  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editCat, setEditCat] = useState<string>("other");
  const [editOriginal, setEditOriginal] = useState({ name: "", city: "", category: "" });
  const editRef = useRef<HTMLInputElement | null>(null);

  const [q, setQ] = useState("");
  const [fCat, setFCat] = useState("");

  // Opening the editor unmounts the button that had focus, so a keyboard operator would be
  // dropped back to the top of the document. Move focus to the field they came to change.
  useEffect(() => { if (editId) editRef.current?.focus(); }, [editId]);

  const myOfficeLabel = (props.myOfficeId && props.officeLabels[props.myOfficeId]) || null;

  /** Mirrors the server's rule exactly: a hotel is never editable here, and everything else is
   *  editable only where the database would actually accept the write. A button that always
   *  fails is worse than no button — it looks like a bug in the row, not a limit on the role. */
  const canManage = (row: PayableSupplierRow) =>
    row.category !== "hotel" &&
    (props.manageableOfficeIds === null || (!!row.office_id && props.manageableOfficeIds.includes(row.office_id)));

  /** Names already registered ANYWHERE in this office, with the category they are filed under —
   *  the same cross-category rule the server enforces. Empty when the profile has no office:
   *  claiming "already registered" from another office's rows would be a lie. */
  const registeredInMyOffice = useMemo(() => {
    const m = new Map<string, string>();
    if (!props.myOfficeId) return m;
    for (const s of props.suppliers) {
      if (s.office_id !== props.myOfficeId) continue;
      m.set(normalizeSupplierName(s.name), s.category);
    }
    return m;
  }, [props.suppliers, props.myOfficeId]);

  /** Name+city pairs only — the catalogue ids were never sent to the browser, so choosing one
   *  can only ever prefill two text boxes. It creates no link between the two records. */
  const catalogList: CatalogName[] =
    cat === "transport" ? props.catalogNames.transport
    : cat === "restaurant" ? props.catalogNames.restaurant
    : cat === "guide" ? props.catalogNames.guide
    : [];

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const s of props.suppliers) if (s.active) m[s.category] = (m[s.category] ?? 0) + 1;
    return m;
  }, [props.suppliers]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return props.suppliers.filter((s) => {
      if (fCat && s.category !== fCat) return false;
      if (needle && !`${s.name} ${s.city ?? ""}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [props.suppliers, q, fCat]);

  const clearMessages = () => { setErr(null); setOk(null); setWarn(null); };

  function applyPick(v: string) {
    setPick(v);
    // "" is the "type the name yourself" option. Without this guard `Number("")` is 0 and the
    // form would silently fill with the FIRST catalogue company — a wrong payee on a screen
    // that still looks hand-typed.
    if (v === "") return;
    const c = catalogList[Number(v)];
    if (!c) return;
    setName(c.name);
    setCity(c.city ?? "");
  }

  function changeCat(v: string) {
    setCat(v as PayableSupplierCategory);
    setPick("");
    setPending(null);
  }

  function reviewRegistration() {
    if (busy) return;
    const clean = cleanSupplierName(name);
    clearMessages();
    if (!clean) {
      setErr("Write the supplier name exactly as it appears on their invoice.");
      return;
    }
    setPending({ name: clean, city: city.trim(), category: cat });
  }

  async function confirmRegistration() {
    if (busy || !pending) return;
    setBusy(true); clearMessages();
    try {
      const r = await registerPayableSupplier({
        category: pending.category,
        name: pending.name,
        city: pending.city || undefined,
      });
      if (r.created) {
        setOk(`“${r.name}” is now a supplier. You can choose it when you enter a supplier cost on a reservation.`);
      } else if (!r.active) {
        // A green "already registered" here would be the cruellest message on the screen: the
        // operator goes back to the reservation and the supplier is still not in the list.
        setWarn(
          `“${r.name}” already exists in this office, but it is hidden from the supplier lists. ` +
            `Find it in the list below and press “show again” before you use it.`,
        );
      } else if (r.category === pending.category) {
        setWarn(`“${r.name}” already exists in this office. KARVEN kept the first record and did not create a second one.`);
      } else {
        setWarn(
          `“${r.name}” already exists in this office under ${labelOf(r.category)}. KARVEN keeps one record per name, ` +
            `so nothing was created. On a ${PAYABLE_SUPPLIER_CATEGORY_LABEL[pending.category]} service line, turn on the ` +
            `“show all” box in the supplier list to choose it — or change its category in the list below.`,
        );
      }
      setName(""); setCity(""); setPick(""); setPending(null);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function openEdit(row: PayableSupplierRow) {
    // Switching rows mid-edit would throw away a correction the operator already typed.
    if (
      editId &&
      editId !== row.id &&
      (editName !== editOriginal.name || editCity !== editOriginal.city || editCat !== editOriginal.category)
    ) {
      setErr("Finish the change you started: press save or cancel on the other supplier first.");
      return;
    }
    clearMessages();
    setEditId(row.id);
    setEditName(row.name);
    setEditCity(row.city ?? "");
    setEditCat(row.category);
    setEditOriginal({ name: row.name, city: row.city ?? "", category: row.category });
  }

  async function saveEdit() {
    if (busy || !editId) return;
    const clean = cleanSupplierName(editName);
    clearMessages();
    if (!clean) {
      setErr("Write the supplier name exactly as it appears on their invoice.");
      return;
    }
    setBusy(true);
    try {
      await updatePayableSupplier({ id: editId, name: clean, city: editCity.trim() || undefined, category: editCat });
      setOk(
        `Saved. This supplier is now “${clean}”${editCity.trim() ? `, ${editCity.trim()}` : ""}, ` +
          `and KARVEN pays it for ${labelOf(editCat)}. All costs and payments already saved for this supplier now show the new name.`,
      );
      setEditId(null);
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  /** The row awaiting confirmation. null = no dialog, and no write has been started. */
  const [hideDialog, setHideDialog] = useState<PayableSupplierRow | null>(null);

  /* NATIVE-CATALOGUE-DIALOGS-01 — hiding now asks IN THE PAGE. Showing again still does not ask
     at all: the old native confirm was guarded by `row.active` too, because making a supplier
     choosable again is not destructive and interrupting it would be noise. */
  function toggle(row: PayableSupplierRow) {
    if (busy) return;
    if (row.active) { setHideDialog(row); return; }
    void runToggle(row);
  }

  async function runToggle(row: PayableSupplierRow) {
    if (busy) return;
    setBusy(true); clearMessages();
    try {
      await setPayableSupplierActive(row.id, !row.active);
      setOk(
        row.active
          ? `“${row.name}” is now hidden. It cannot be chosen on new service lines.`
          : `“${row.name}” can be chosen again on service lines.`,
      );
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-6xl space-y-4">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Payable suppliers" }]}
          title="Payable suppliers"
          description="A supplier is a company or a person that KARVEN pays. Only the companies and people on this page can be chosen when you enter a supplier cost on a reservation."
        />

        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm leading-relaxed text-sky-900">
          <p className="font-bold">Register a company or a person here only when KARVEN pays them money.</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5">
            <li>Transport company or restaurant — register it when KARVEN pays that company.</li>
            <li>
              Guide — register the person only when KARVEN pays that person directly. If KARVEN pays a
              guide agency, register the agency here and choose the category <b>Guide</b>; the individual
              guide stays in the{" "}
              <Link href="/guides" className="font-semibold underline">Guides catalogue</Link>.
            </li>
          </ul>
          <p className="mt-1.5">
            The{" "}
            <Link href="/transport" className="font-semibold underline">Transport</Link>,{" "}
            <Link href="/restaurants" className="font-semibold underline">Restaurants</Link> and Guides
            catalogues are working lists for planning a tour. A company in those lists is not a supplier.
            KARVEN never copies it here for you — you register it on this page.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
          Hotels are suppliers too, but they are registered on{" "}
          <Link href="/hotels" className="font-semibold text-[#0c6f84] underline">Hotels &amp; Rates</Link>{" "}
          together with their rates. They are shown in the list below, but you cannot change them here.
        </div>

        <div role="status" aria-live="polite" aria-atomic="true">
          {ok && (
            <div className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">
              {ok}
            </div>
          )}
          {warn && (
            <div className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-900">{warn}</div>
          )}
        </div>
        <div role="alert">
          {err && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">{err}</div>
          )}
        </div>

        <div>
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
            Can be chosen on a service line (not hidden) · all offices you can see
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[...PAYABLE_SUPPLIER_CATEGORIES, "hotel"].map((c) => (
              <div key={c} className="rounded-xl border border-slate-200 bg-white p-3">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">{labelOf(c)}</div>
                <div className="text-lg font-bold text-[#1b2c46]">{counts[c] ?? 0}</div>
              </div>
            ))}
          </div>
        </div>

        <section className="rounded-2xl border border-[#16a9c7] bg-white p-5 shadow-sm">
          <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">
            Register a payable supplier
          </h2>
          <p className="mb-3 text-xs text-slate-600">
            One company or person at a time, in your office{myOfficeLabel ? ` (${myOfficeLabel})` : ""}. Write the
            name exactly as it appears on their invoice — every payment to this supplier will be recorded under
            this name. All three boxes below are needed except the city.
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-600">
                What we pay them for
              </span>
              <select value={cat} onChange={(e) => changeCat(e.target.value)} className={inp + " w-full"}>
                {PAYABLE_SUPPLIER_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{PAYABLE_SUPPLIER_CATEGORY_LABEL[c]}</option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-600">
                Name on their invoice
              </span>
              <input
                value={name}
                onChange={(e) => { setName(e.target.value); setPending(null); }}
                className={inp + " w-full"}
                placeholder={cat === "guide" ? "e.g. Rashad Aliyev" : "e.g. Baku Transfer LLC"}
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-600">
                City (optional)
              </span>
              <input value={city} onChange={(e) => { setCity(e.target.value); setPending(null); }} className={inp + " w-full"} placeholder="e.g. Baku" />
            </label>
          </div>

          <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
            {PAYABLE_SUPPLIER_CATEGORY_RULE[cat]}
          </p>

          {catalogList.length > 0 && (
            <label className="mt-3 block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-600">
                Copy a name from the {PAYABLE_SUPPLIER_CATEGORY_LABEL[cat]} catalogue (optional)
              </span>
              <select value={pick} onChange={(e) => applyPick(e.target.value)} className={inp + " w-full"}>
                <option value="">— type the name yourself —</option>
                {catalogList.map((c, i) => {
                  const already = registeredInMyOffice.get(normalizeSupplierName(c.name));
                  return (
                    <option key={`${c.name}-${i}`} value={String(i)} disabled={!!already}>
                      {already ? `[already a supplier · ${labelOf(already)}] ` : ""}
                      {c.name}{c.city ? ` · ${c.city}` : ""}
                    </option>
                  );
                })}
              </select>
              <span className="mt-1 block text-[11px] text-slate-600">
                This fills only the name and city boxes. The catalogue entry and the supplier stay separate
                records — changing one never changes the other.
              </span>
            </label>
          )}

          {pending ? (
            <div className="mt-4 rounded-xl border border-[#16a9c7] bg-sky-50 p-4">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#1b2c46]">Check before you register</h3>
              <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 text-sm text-slate-800 sm:grid-cols-2">
                <div className="flex gap-2"><dt className="text-slate-600">Name:</dt><dd className="font-semibold">{pending.name}</dd></div>
                <div className="flex gap-2"><dt className="text-slate-600">City:</dt><dd className="font-semibold">{pending.city || "—"}</dd></div>
                <div className="flex gap-2"><dt className="text-slate-600">We pay them for:</dt><dd className="font-semibold">{PAYABLE_SUPPLIER_CATEGORY_LABEL[pending.category]}</dd></div>
                <div className="flex gap-2"><dt className="text-slate-600">Office:</dt><dd className="font-semibold">{myOfficeLabel ?? "—"}</dd></div>
              </dl>
              <p className="mt-2 text-xs leading-relaxed text-sky-900">
                {PAYABLE_SUPPLIER_CATEGORY_RULE[pending.category]} Register it only if KARVEN pays this company
                or person money.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  onClick={confirmRegistration}
                  disabled={busy}
                  className="rounded-lg bg-[#0c6f84] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0a5b6c] disabled:opacity-50"
                >
                  {busy ? "Saving…" : "Yes, register this supplier"}
                </button>
                <button
                  onClick={() => setPending(null)}
                  disabled={busy}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-[#0c6f84] disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                onClick={reviewRegistration}
                disabled={busy}
                className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50"
              >
                Register as payable supplier
              </button>
              <span className="text-xs text-slate-600">
                If you register the same name twice, KARVEN keeps the first record — it does not create a second
                one. You can correct the name, the city and the category later in the list below.
              </span>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-3">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="⌕ Search name or city…" className={inp + " w-56"} aria-label="Search suppliers by name or city" />
            <select value={fCat} onChange={(e) => setFCat(e.target.value)} className={inp} aria-label="Show only one category">
              <option value="">What we pay for: all</option>
              {[...PAYABLE_SUPPLIER_CATEGORIES, "hotel"].map((c) => (
                <option key={c} value={c}>{labelOf(c)}</option>
              ))}
            </select>
            <span className="ml-auto text-xs text-slate-600">{rows.length} of {props.suppliers.length}</span>
          </div>

          <div tabIndex={0} className="overflow-x-auto">
            <table aria-label="Suppliers KARVEN pays" className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-[11px] uppercase tracking-wide text-slate-600">
                  <th className="px-3 py-2" scope="col">Supplier</th>
                  <th className="px-3 py-2" scope="col">What we pay them for</th>
                  <th className="px-3 py-2" scope="col">City</th>
                  <th className="px-3 py-2" scope="col">Office</th>
                  <th className="px-3 py-2" scope="col">In supplier lists</th>
                  <th className="px-3 py-2" scope="col"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id} className="border-t border-slate-200 align-top text-slate-800 hover:bg-sky-50 focus-within:bg-sky-50">
                    <td className="px-3 py-2 font-semibold text-[#1b2c46]">
                      {editId === s.id ? (
                        <input ref={editRef} value={editName} onChange={(e) => setEditName(e.target.value)} className={inp + " w-full"} aria-label={`Name on the invoice of ${s.name}`} />
                      ) : (
                        s.name
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {editId === s.id ? (
                        <select value={editCat} onChange={(e) => setEditCat(e.target.value)} className={inp + " w-full"} aria-label={`What we pay ${s.name} for`}>
                          {PAYABLE_SUPPLIER_CATEGORIES.map((c) => (
                            <option key={c} value={c}>{PAYABLE_SUPPLIER_CATEGORY_LABEL[c]}</option>
                          ))}
                        </select>
                      ) : (
                        <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${TONE[s.category] ?? TONE.other}`}>
                          {labelOf(s.category)}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-600">
                      {editId === s.id ? (
                        <input value={editCity} onChange={(e) => setEditCity(e.target.value)} className={inp + " w-28"} aria-label={`City of ${s.name}`} />
                      ) : (
                        s.city ?? "—"
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">
                        {(s.office_id && props.officeLabels[s.office_id]) || "—"}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      {s.active ? (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">Yes</span>
                      ) : (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700">Hidden</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {s.category === "hotel" ? (
                        <Link href="/hotels" className="text-xs font-semibold text-[#0c6f84] underline underline-offset-2">
                          change on Hotels &amp; Rates
                        </Link>
                      ) : editId === s.id ? (
                        <span className="inline-flex gap-2">
                          <button onClick={saveEdit} disabled={busy} className={ROW_ACTION}>save</button>
                          <button onClick={() => { setEditId(null); clearMessages(); }} disabled={busy} className={ROW_ACTION.replace("text-[#0c6f84]", "text-slate-700")}>cancel</button>
                        </span>
                      ) : canManage(s) ? (
                        <span className="inline-flex gap-2">
                          <button onClick={() => openEdit(s)} disabled={busy} className={ROW_ACTION}>change</button>
                          <button onClick={() => toggle(s)} disabled={busy} className={ROW_ACTION}>
                            {s.active ? "hide" : "show again"}
                          </button>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-600">
                          {s.office_id
                            ? `Belongs to office ${props.officeLabels[s.office_id] ?? "—"} — you cannot change it here.`
                            : "No office — ask your administrator."}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-sm text-slate-600">
                      {props.suppliers.length === 0
                        ? "No suppliers registered yet. Register the first company or person KARVEN pays, using the form above."
                        : "No supplier matches the search box and the category filter. Clear the search, or set the category to “all”."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
      {hideDialog && (
        <ConfirmDialog
          id="payable-supplier-hide"
          title={HIDE_SUPPLIER_TITLE}
          question={hideSupplierQuestion(hideDialog.name)}
          body={HIDE_SUPPLIER_BODY}
          confirmLabel={HIDE_SUPPLIER_CONFIRM}
          cancelLabel={HIDE_SUPPLIER_CANCEL}
          busy={busy}
          onCancel={() => setHideDialog(null)}
          onConfirm={() => { const r = hideDialog; setHideDialog(null); void runToggle(r); }}
        />
      )}
    </main>
  );
}
