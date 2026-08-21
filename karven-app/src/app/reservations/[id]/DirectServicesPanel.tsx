"use client";

// Direct Reservations PR-2 — the Services panel. Rendered ONLY for direct reservations
// (quotation_id NULL); quote-based reservations never see this surface.
// MUTATIONS go through the PR-1 server actions only (atomic 0073 RPCs underneath):
// upsertServiceLine / cancelServiceLine — no raw table writes, no hard delete (cancel-only).
// Role rule (owner-approved): every working role sees and enters the RAW line sale and net
// values; no computed per-line difference columns exist here; the reservation-level P&L
// card stays behind its existing canSeeProfit gate elsewhere.
// Review-round fixes: cancel confirmation; quick-pick maps catalog type→category, clamps
// off-list currencies and warns on per-item/day units; editor honours the lock live; the
// save-to-catalog convenience is offered only to catalog-editor roles.

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { inp } from "@/components/ui";
import { upsertServiceLine, cancelServiceLine, type ServiceLineRow } from "../serviceLineActions";
import { saveExtra } from "../../extra-services/actions";
import {
  SERVICE_CATEGORY_OPTIONS, categoryLabel, categoryFromLabel, supplierFilterCategory,
  supplierBucketLabel, lineTotal, effectiveQty, emptyServiceLineDraft, validateServiceLineDraft,
  COST_CURRENCIES, type ServiceLineDraft,
} from "@/lib/reservation/directUi";
import { mealTbaDraft, typicalMealOptionLabel, type TypicalMealOption } from "@/lib/reservation/typicalMealTba";
import { classifySaveError, refusalMessage, safeDatabaseMessage, asRefusal, UNCONFIRMED_SERVICE_LINE, SAVED_BUT_VERIFY_LIST } from "@/lib/ui/saveOutcome";
// A-008 MONEY-02 — the two service-line actions now RETURN their decided refusals instead of
// throwing them (a thrown message is replaced by Next in production, marker and all). Nothing
// below this line changes tone logic: the returned refusal is re-thrown HERE, in the browser,
// where it crosses no boundary, so the existing three-state catch reads it exactly as before.
import { isSaveResult } from "@/lib/ui/saveResult";

/** W3-004-A — three tones for one box.
 *  red ⛔   = the server refused; nothing was written; fix it and press again.
 *  amber ⚠️ = saved-but-incomplete, or no answer at all; check the record before pressing again.
 *  slate    = NEUTRAL — a catalog prefill hint: advice about a field, not an outcome. It is also
 *             the safe default, so a future caller that forgets a tone cannot silently borrow red
 *             or amber. It is announced POLITELY; the two loud tones interrupt (see MSG_ASSERTIVE).
 *  The glyph matters as much as the colour: the hold panel already carries one (s3e2 pins it),
 *  and colour alone is not a channel for a colour-blind operator.
 *
 *  NOTE the deliberate difference from the hold panel: there, an UNRECOGNISED error is red,
 *  because its server says explicitly when a write landed (the SAVED_BUT sentinel), so silence
 *  means it did not. Here the server cannot say — the answer itself is what went missing — so an
 *  unrecognised error is amber. Same three tones, opposite default, because the two panels know
 *  different things. Getting this backwards is what produced the duplicate service line. */
const MSG_TONE = (isErr: boolean, isWarn: boolean) =>
  isErr
    ? "border-red-300 bg-red-50 text-red-800"
    : isWarn
      ? "border-amber-300 bg-amber-50 text-amber-800"
      : "border-slate-300 bg-slate-50 text-slate-700";
const MSG_GLYPH = (isErr: boolean, isWarn: boolean) => (isErr ? "⛔ " : isWarn ? "⚠️ " : "");
/** A11Y-DIRECT-SERVICE-MSG-TONE — the tone decides the CHANNEL too, not only the colour.
 *  A screen-reader user gets neither the colour nor the glyph. Announce all three tones the same
 *  way and the three collapse back into one for exactly the operator who can least afford it.
 *
 *  err  (refusal)     → ASSERTIVE. Nothing was written and the screen did not change; the operator
 *                       is about to act on stale evidence. Interrupting is the whole point.
 *  warn (unconfirmed) → ASSERTIVE too, deliberately. This is the "it may already be on the
 *                       reservation" line. Queued politely behind the current phrase it arrives
 *                       AFTER the operator has pressed Add again — which is precisely the duplicate
 *                       service line W3-004-A exists to prevent. Politeness here costs money.
 *  neutral (a hint)   → POLITE. A catalog prefill note is advice about a field, not an outcome.
 *                       Interrupting for it teaches the operator to tune out the very channel that
 *                       later has to carry a refusal. */
const MSG_ASSERTIVE = (isErr: boolean, isWarn: boolean) => isErr || isWarn;
/** The tone in WORDS, for the reader that gets neither the colour nor the glyph. Red and amber both
 *  interrupt, so the channel alone cannot tell them apart — and they demand opposite reactions:
 *  a refusal is safe to retry, an unconfirmed write is the one you must NOT retry. */
const MSG_SR_PREFIX = (isErr: boolean, isWarn: boolean) => (isErr ? "Refused. " : isWarn ? "Not confirmed. " : "");

export interface DirectSupplierOpt { id: string; name: string; category: string; city: string | null; active: boolean }
/** Meal defaults reduced to a NAME picker — no price, no currency; see lib/reservation/typicalMealTba. */
export type DirectMealOpt = TypicalMealOption;
export interface ExtraCatalogOpt { id: string; name: string; supplier: string | null; city: string | null; type: string | null; unit: string; cost: number; currency: string }

export default function DirectServicesPanel(props: {
  reservationId: string;
  saleCurrency: string;
  expectedPax: number | null;
  /** Typical-meal LABELS for the TBA quick-add. Deliberately price-free (see typicalMealTba). */
  mealDefaults?: DirectMealOpt[];
  lines: ServiceLineRow[];
  suppliers: DirectSupplierOpt[];
  catalog: ExtraCatalogOpt[];
  canSaveCatalog: boolean;      // admin/master/supervisor — the roles that edit the extra-services catalog
  locked: boolean;              // money gate: canEditMoney phase rule + cancelled/archived status
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  // A11Y-DIRECT-SERVICE-MSG-TONE round 2 (WCAG 4.1.3) - the same sentence twice was announced
  // ONCE. `setMsg(x)` while the state already holds x is a no-op in React: no state change, no
  // re-render, no DOM mutation - and a live region announces DOM mutations, not intentions.
  // The server-error path escapes this by accident, because save() clears the box with
  // setMsg(null) before it calls the server, so an identical refusal still crosses null on the
  // way back. The CLIENT-side validation path does not: it returns early, ABOVE that reset.
  // Repro: open the editor, leave `Service name` empty, press Add - "Refused. Service name is
  // required." is announced. Press Add again without changing anything - total silence, while
  // the button stays enabled and nothing on screen moves. A blind operator reads that as a dead
  // button and starts looking for a different way to save. `seq` gives every push a distinct
  // `key`, so the region sees a real replacement and speaks again. Call sites keep the plain
  // `setMsg(value)` shape on purpose: three test files pin them, and a message channel is the
  // wrong place to make every caller remember a second argument.
  // `ok` deliberately does NOT need this. Every path that sets it passes through setOk(null)
  // first - save() resets it beside setMsg(null), and openNew/openEdit clear it - so a repeated
  // "Service added." always crosses null and is announced each time.
  const [msgState, setMsgState] = useState<{ text: string | null; seq: number }>({ text: null, seq: 0 });
  const msg = msgState.text;
  const setMsg = (text: string | null) => setMsgState((prev) => ({ text, seq: prev.seq + 1 }));
  // Pack C — a SECOND, green channel, separate from the amber `msg` box above. Saving used to be
  // silent: the editor closed and nothing else happened, so an edit that changed a note or a date
  // looked exactly like a click that did nothing, and operators re-saved to be sure. `msg` could
  // not carry the good news — it is the amber `role="alert"` box that reports refusals, validation
  // and catalog warnings, and dressing a success in it teaches people to read amber as "fine".
  const [ok, setOk] = useState<string | null>(null);
  // Which success `ok` is carrying: a SAVE (the verify-the-list line belongs under it) or a
  // CANCEL (it does not - see the note in save()). A11Y round 2.
  const [okVerify, setOkVerify] = useState(false);
  // W3-004-A — the amber box had to carry two different meanings: "we refused this" and
  // "this may already be saved". They demand opposite reactions, so they get opposite colours.
  // Red = the server decided against it, nothing was written, correct it and press again.
  // Amber = no answer came back; it may already be on the reservation — look before you retry.
  // Same three-tone vocabulary the hold panel already uses (ReservationDetailClient msgErr/msgWarn).
  const [msgErr, setMsgErr] = useState(false);
  const [msgWarn, setMsgWarn] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null); // null = closed, "" = new line
  const [d, setD] = useState<ServiceLineDraft>(emptyServiceLineDraft(props.expectedPax));
  const [showAllSuppliers, setShowAllSuppliers] = useState(false);
  const [supplierSearch, setSupplierSearch] = useState("");
  const [pickId, setPickId] = useState("");
  const [mealPickId, setMealPickId] = useState("");
  const [saveToCatalog, setSaveToCatalog] = useState(false);
  const set = <K extends keyof ServiceLineDraft>(k: K, v: ServiceLineDraft[K]) => setD((p) => ({ ...p, [k]: v }));

  // the editor renders below the table — bring it into view so "edit" visibly reacts
  const editorRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (editingId !== null) editorRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [editingId]);

  const supplierName = useMemo(() => {
    const m = new Map(props.suppliers.map((s) => [s.id, s.name]));
    return (id: string | null) => (id ? m.get(id) ?? "(unknown supplier)" : "—");
  }, [props.suppliers]);

  // W3-003 — the same three filters as before, split into named stages so the empty state can
  // say WHICH emptiness the operator is looking at: nothing registered for this category,
  // nothing registered at all, or a search term hiding a list that does exist. One flat
  // "no suppliers" line for all three sends an operator hunting for a bug that is really an
  // empty payable-supplier directory. Stages 1 and 2 keep `s.id === d.supplierId`, so a supplier
  // already chosen on this line survives going inactive and survives a category change — losing
  // it there would silently blank a saved AP reference. The search stage has no such carve-out
  // (unchanged from before): a non-matching search term hides the selected row from the list
  // while `d.supplierId` itself is untouched, so the save still writes the right supplier.
  const supplierPool = useMemo(
    () => props.suppliers.filter((s) => s.active || s.id === d.supplierId),
    [props.suppliers, d.supplierId],
  );
  const bucketSuppliers = useMemo(() => {
    const cat = supplierFilterCategory(d.category);
    return supplierPool.filter((s) => s.category === cat || s.id === d.supplierId);
  }, [supplierPool, d.category, d.supplierId]);
  const filteredSuppliers = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    return (showAllSuppliers ? supplierPool : bucketSuppliers)
      .filter((s) => !q || s.name.toLowerCase().includes(q) || (s.city ?? "").toLowerCase().includes(q));
  }, [supplierPool, bucketSuppliers, showAllSuppliers, supplierSearch]);

  const supplierSearchTerm = supplierSearch.trim();
  const pickerEmpty = filteredSuppliers.length === 0;
  // A search that hides everything is NOT an empty directory — saying "register a supplier"
  // there would send the operator to create a duplicate of a payee they already have.
  const searchHidesAll =
    pickerEmpty && supplierSearchTerm !== "" && (showAllSuppliers ? supplierPool.length : bucketSuppliers.length) > 0;
  const otherCategoriesHaveSuppliers = !showAllSuppliers && supplierPool.length > bucketSuppliers.length;
  // Hotels are the one bucket /suppliers cannot register — they live on /hotels with their rates
  // and contract. Sending an operator to the wrong screen is a small thing that costs a whole
  // support call, so the empty state routes the hotel bucket to where the work actually is.
  const hotelBucket = supplierFilterCategory(d.category) === "hotel";
  // A11Y round 3 - what the live region says, and deliberately NOT the paragraph itself. Round 2
  // put the whole ~60-word explanation inside an `aria-atomic` polite region; because that text
  // interpolates the search term, EVERY keystroke in the search box re-spoke all of it, and every
  // arrow on the Category select did the same. Eight characters typed = eight full
  // re-announcements over the operator's own typing echo, which made supplier search unusable by
  // ear - for exactly the operator round 2 was written for. This summary is keyed on the REASON,
  // not on the term, so re-typing says nothing new. The full paragraph stays on screen and stays
  // reachable through the select's `aria-describedby` and the normal reading order.
  // A11Y round 4 - also empty while the editor is closed. The region that speaks this now lives at
  // section level and is mounted for the whole life of the panel, so the value has to carry the
  // "is there even an editor" condition itself. Written out rather than reusing `editorOpen`,
  // which is declared further down, next to the render.
  const pickerEmptySummary = !pickerEmpty || props.locked || editingId === null
    ? ""
    : searchHidesAll
      ? "No supplier matches your search."
      : showAllSuppliers
        ? "No payable suppliers are registered yet."
        : `No payable suppliers are registered for ${supplierBucketLabel(d.category)} yet.`;

  const active = props.lines.filter((l) => l.status !== "cancelled");
  const cancelled = props.lines.filter((l) => l.status === "cancelled");
  const totalSale = active.reduce((s, l) => s + lineTotal(l.sell_basis, Number(l.sell_qty), Number(l.sell_unit_price)), 0);
  const money = (x: number) => x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // ADDENDUM — `setMealPickId("")` sits beside `setPickId("")` in BOTH reset paths, and its absence
  // was not cosmetic. A native <select> fires `change` only when the value CHANGES, so a selector
  // left showing the meal that was just saved cannot re-emit that same meal: the operator picks it,
  // nothing happens, and the control looks broken. It also lied about an empty draft — the row it
  // named had already been saved and cleared away.
  function openNew() {
    setEditingId(""); setD(emptyServiceLineDraft(props.expectedPax));
    setPickId(""); setMealPickId(""); setSaveToCatalog(false); setShowAllSuppliers(false); setSupplierSearch(""); setMsg(null); setOk(null); setMsgErr(false); setMsgWarn(false);
  }
  function openEdit(l: ServiceLineRow) {
    setEditingId(l.id);
    setD({
      name: l.name, category: l.category, supplierId: l.supplier_id ?? "", serviceDate: l.service_date ?? "",
      sellBasis: (l.sell_basis as "pp" | "total") ?? "total", sellQty: Number(l.sell_qty) || 1, sellUnitPrice: Number(l.sell_unit_price) || 0,
      costBasis: (l.cost_basis as "pp" | "total") ?? "total", costQty: Number(l.cost_qty) || 1, costUnitPrice: Number(l.cost_unit_price) || 0,
      costCurrency: l.cost_currency || "USD", note: l.note ?? "",
    });
    setPickId(""); setMealPickId(""); setSaveToCatalog(false); setShowAllSuppliers(false); setSupplierSearch(""); setMsg(null); setOk(null); setMsgErr(false); setMsgWarn(false);
  }

  /** Quick-pick from the extra-services catalog: prefills name, category (when the catalog's
   *  free-text type matches) and the cost side. The catalog's supplier is TEXT, so a real
   *  supplier must still be chosen from the directory. Off-list currencies clamp to USD. */
  function applyPick(id: string) {
    setPickId(id);
    const c = props.catalog.find((x) => x.id === id);
    if (!c) return;
    const cat = categoryFromLabel(c.type);
    const rawCcy = (c.currency || "USD").toUpperCase();
    const ccyOk = (COST_CURRENCIES as readonly string[]).includes(rawCcy);
    setD((p) => ({
      ...p,
      name: c.name,
      category: cat ?? p.category,
      costBasis: c.unit === "PP" ? "pp" : "total",
      costQty: c.unit === "PP" ? (props.expectedPax && props.expectedPax > 0 ? props.expectedPax : 1) : 1,
      costUnitPrice: Number(c.cost) || 0,
      costCurrency: ccyOk ? rawCcy : "USD",
    }));
    const hints: string[] = [];
    if (c.supplier) hints.push(`Catalog says the supplier is “${c.supplier}” — pick the matching supplier from the directory below.`);
    if (c.unit !== "PP" && c.unit !== "PG") hints.push(`Catalog price is per ${c.unit} — the prefill is a one-off total, adjust it for your count.`);
    if (!ccyOk) hints.push(`Catalog currency ${rawCcy} is not in the picker — set to USD, correct it if needed.`);
    // A11Y-DIRECT-SERVICE-MSG-TONE — a prefill hint is NEITHER of the two loud tones. It used to
    // borrow amber, which in this panel means "your save may already be on the reservation, look
    // before you press again" — a sentence about a currency prefill has no business wearing it, and
    // wearing it twice teaches the operator that amber is background noise. Neutral slate + the
    // polite channel: it must still never inherit the red of a refusal left in the box.
    //
    // And a hint must never SILENTLY evict an outcome. Arrowing this closed <select> with a keyboard
    // fires `change` on every key, so a catalog row with nothing to say used to wipe the refusal or
    // the "may already be saved" line and announce NOTHING in its place — a live region does not
    // announce a removal, so the sentence simply vanished. ROUND 3 widened this: NO hint may
    // replace an outcome, not just a hint that has nothing of its own to say - the guard below
    // says why, and what that costs. The draft prefill above still runs in every case.
    // A11Y round 3 - WIDENED again, reversing the round-1 narrowing, on evidence the earlier
    // reviewer did not have: a CLOSED native <select> fires `change` on every arrow key and on
    // every type-ahead letter, so arrowing PAST a row is not a deliberate pick at all. Under the
    // narrow guard one incidental arrow key deleted the amber "this may already be on the
    // reservation - do not press Add again" sentence and put a polite currency note in its place.
    // That sentence is the only thing on screen preventing a duplicate service line, and the path
    // to losing it is reachable by keyboard alone.
    // The trade is explicit, not overlooked: while an outcome is showing, a prefill hint is now
    // suppressed, so a "catalog price is per DAY" note can be missed. The prefilled numbers stay
    // visible in the fields; the lost outcome sentence would not be anywhere. The real fix is an
    // explicit Apply button beside the catalog select, so the keyboard and the mouse do the same
    // thing - that changes the interaction and is an owner decision, not a silent edit.
    if (msgErr || msgWarn) return;
    setMsgErr(false); setMsgWarn(false);
    setMsg(hints.length ? hints.join(" ") : null);
  }

  async function save() {
    if (busy) return; // double-submit guard
    const problem = validateServiceLineDraft(d);
    // A refusal the screen decided by itself: the server was never called, so nothing can have
    // landed. Red, and the editor keeps what the operator typed.
    if (problem) { setMsg(problem); setMsgErr(true); setMsgWarn(false); return; }
    // Read once for readability — `editingId` is a closure-stable binding within this call, so
    // `setEditingId(null)` below cannot change it. Named because the success line has to say what
    // actually happened, and "Added" on an edit (or the reverse) is worse than saying nothing.
    const isNew = editingId === "";
    setBusy(true); setMsg(null); setOk(null); setMsgErr(false); setMsgWarn(false);
    try {
      const res = await upsertServiceLine(props.reservationId, isNew ? null : editingId, {
        name: d.name, category: d.category, supplierId: d.supplierId || null,
        serviceDate: d.serviceDate || null,
        sellBasis: d.sellBasis, sellQty: d.sellQty, sellUnitPrice: d.sellUnitPrice,
        costBasis: d.costBasis, costQty: d.costQty, costUnitPrice: d.costUnitPrice,
        costCurrency: d.costCurrency, note: d.note || undefined,
      });
      // An answer we do not recognise is NOT a decision. `if (!res.ok)` alone would read
      // `undefined.ok` and crash; `if (res.ok === false)` alone would read a malformed answer as
      // SUCCESS and clear the editor over a write that may never have happened. Amber is the only
      // honest thing to say about a shape we do not understand.
      if (!isSaveResult(res)) throw new Error(UNCONFIRMED_SERVICE_LINE);
      if (!res.ok) throw asRefusal(res.message);
      // optional convenience — reuses the existing extra-services action; failure here
      // must not fail the already-saved line, so it only reports.
      let catalogProblem: string | null = null;
      if (isNew && saveToCatalog && props.canSaveCatalog) {
        try {
          await saveExtra(null, {
            name: d.name, supplier: d.supplierId ? supplierName(d.supplierId) : undefined,
            type: categoryLabel(d.category), unit: d.costBasis === "pp" ? "PP" : "PG",
            cost: d.costUnitPrice, currency: d.costCurrency,
          });
        } catch (e) {
          // `saveExtra` still throws raw Postgres text; sanitise it here rather than show an
          // operator a policy or constraint name inside the amber sentence.
          catalogProblem = `Catalog save failed: ${safeDatabaseMessage(e instanceof Error ? e.message : String(e))}`;
        }
      }
      setEditingId(null);
      // One outcome, one box. A green line beside an amber "catalog save failed" would invite the
      // reader to take the green half and stop, so a half-landed save stays amber and says both
      // parts in one sentence — the line IS on the reservation, the catalog copy is not.
      // A11Y round 2 (WCAG 3.3.1) - SAVED_BUT_VERIFY_LIST reads "If you do not see it in the list
      // above, reload the page - do not add it again." That is true after a SAVE. Under a CANCEL
      // success it is exactly backwards: NOT seeing the line in the active list is the success
      // condition, and "do not add it again" describes an action the operator never took. The
      // green box is `aria-atomic`, so a screen-reader operator heard the cancel confirmation and
      // that contradiction as one sentence, with no table to glance at.
      setOkVerify(true);
      setMsgWarn(!!catalogProblem);
      if (catalogProblem) setMsg(`Service saved. ${catalogProblem}`);
      else setOk(isNew ? "Service added." : "Service saved.");
      router.refresh();
    } catch (e) {
      // W3-004-A — the whole point of this slice. A thrown error used to mean "it failed", and the
      // operator pressed Add again. But the write commits BEFORE the response comes back, so an
      // answer that never arrives says nothing about whether the line exists. Only a refusal the
      // server MARKED is proof that nothing was written.
      const outcome = classifySaveError(e);
      const refused = outcome === "refused";
      setMsg(refused ? refusalMessage(e) : UNCONFIRMED_SERVICE_LINE);
      setMsgErr(refused);
      setMsgWarn(!refused);
      // A refusal must NOT refresh: the editor still holds what the operator typed and a refresh
      // would look like something happened. An unconfirmed write MUST refresh — re-reading the
      // list is exactly how the operator finds out whether it landed, and the message says so.
      if (!refused) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function cancelLine(id: string) {
    if (busy) return;
    // A11Y round 2 - the last checkpoint before an action the dialog itself calls irreversible.
    // On a reservation with eight lines the buttons read "cancel, cancel, cancel" and the dialog
    // said "this service line", so an operator navigating by button list had no way to catch a
    // mis-targeted row. Naming it costs nothing and is the only place left to catch the mistake.
    if (!window.confirm(`Cancel the service line "${props.lines.find((x) => x.id === id)?.name ?? "this service"}"? It cannot be reactivated — its supplier cost row is cancelled with it.`)) return;
    setBusy(true); setMsg(null); setOk(null); setMsgErr(false); setMsgWarn(false);
    try {
      const res = await cancelServiceLine(props.reservationId, id);
      // Same total guard as save(): an unrecognised answer is amber, never a green "cancelled".
      if (!isSaveResult(res)) throw new Error(UNCONFIRMED_SERVICE_LINE);
      if (!res.ok) throw asRefusal(res.message);
      setOkVerify(false); setOk("Service cancelled — it is kept in the cancelled list below."); router.refresh();
    }
    catch (e) {
      // Same three-state rule as save(): a cancel that was never confirmed may already have gone
      // through, and pressing cancel again on a line that is already cancelled is not harmless —
      // it reads as "it did not work" and sends the operator hunting.
      const refused = classifySaveError(e) === "refused";
      setMsg(refused ? refusalMessage(e) : UNCONFIRMED_SERVICE_LINE);
      setMsgErr(refused);
      setMsgWarn(!refused);
      if (!refused) router.refresh();
    }
    finally { setBusy(false); }
  }

  // A11Y-DIRECT-SERVICE-MSG-TONE — one element, rendered into whichever live region its tone
  // belongs to. The SECTION-LEVEL pair at the very end of this file is mounted always and starts
  // empty. The pair INSIDE the editor is not - it lives and dies with the editor, which is a known
  // limitation recorded beside it below. A live region that first appears
  // already holding its text is treated as initial content by several screen readers and is never
  // announced at all — the same trap the success region below already documents. Two fixed regions
  // rather than one region whose `role` switches, because a role changed after mount is not
  // reliably picked up either. The visible box is identical in both, so nothing moves on screen.
  const msgAssertive = MSG_ASSERTIVE(msgErr, msgWarn);
  // The editor's own mount condition, named once. The message regions below the table must be the
  // exact complement of it: gating them on `editingId === null` alone left the state
  // `locked && editingId !== null` covered by NEITHER pair, and `locked` is time-based, so a
  // refresh during a hanging save can flip it while the editor is open. The unconfirmed
  // "this may already be on the reservation" line then rendered nowhere at all — the one message
  // whose loss costs a duplicate service line.
  /** TYPICAL MEAL / TBA quick-add. Fills the OPEN draft and stops there: no save, no second line,
   *  no bulk seeding. The operator still presses Save like any other service line, which is what
   *  keeps this a planning aid rather than a way to mint rows nobody reviewed.
   *  It writes a NAME and a category. It cannot write a price: the option it receives has none —
   *  see lib/reservation/typicalMealTba for why copying one would redenominate money. */
  function applyMealPick(id: string) {
    setMealPickId(id);
    const o = (props.mealDefaults ?? []).find((m) => m.id === id);
    if (!o) return;
    setD((cur) => mealTbaDraft(cur, o));
    setOkVerify(false); setOk(null); setMsgErr(false); setMsgWarn(false);
    setMsg("Planned meal added to the form. Enter the sale price, then Save — the restaurant stays unassigned.");
  }

  const editorOpen = !props.locked && editingId !== null;
  const msgBox = msg ? (
    <div key={msgState.seq} className={`mt-3 rounded-lg border px-3 py-2 text-sm ${MSG_TONE(msgErr, msgWarn)}`}>
      {/* The glyph is decoration for the eye: emoji speech depends on the synthesizer and NVDA's
          symbol level, and eSpeak-NG drops ⛔ and ⚠️ outright — which would leave red and amber
          arriving as the SAME assertive sentence with the same prefix. The screen reader gets a
          word instead, because "refused" (safe to retry) and "not confirmed" (retry duplicates
          money) demand opposite reactions. */}
      <span aria-hidden="true">{MSG_GLYPH(msgErr, msgWarn)}</span>
      <span className="sr-only">{MSG_SR_PREFIX(msgErr, msgWarn)}</span>
      {msg}
    </div>
  ) : null;

  const qtyCell = (basis: string, qty: number, unit: number, ccy: string) =>
    basis === "pp" ? `${effectiveQty(basis, qty)} × ${money(unit)} = ${ccy} ${money(lineTotal(basis, qty, unit))}` : `${ccy} ${money(lineTotal(basis, qty, unit))}`;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Services (direct reservation)</h2>
        <span className="rounded-md bg-cyan-50 px-2 py-0.5 text-[11px] font-bold text-[#16a9c7]">no quotation — priced by service lines</span>
        <div className="flex-1" />
        {!props.locked && editingId === null && (
          <button onClick={openNew} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">+ Add service</button>
        )}
      </div>

      {active.length === 0 && cancelled.length === 0 && (
        <p className="text-sm text-slate-400">
          {props.locked ? "No services on this reservation." : "No services yet — add the first service line (transfer, hotel, tickets, gala…)."}
        </p>
      )}

      {active.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">
                <th className="py-1.5 pr-2">Service</th>
                <th className="py-1.5 pr-2">Date</th>
                <th className="py-1.5 pr-2">Supplier</th>
                <th className="py-1.5 pr-2">Sale ({props.saleCurrency})</th>
                <th className="py-1.5 pr-2">Net cost</th>
                <th className="py-1.5 pr-2" />
              </tr>
            </thead>
            <tbody>
              {active.map((l) => (
                <tr key={l.id} className="border-b border-slate-100 align-top">
                  <td className="py-2 pr-2">
                    <div className="font-semibold text-slate-800">{l.name}</div>
                    <div className="text-[11px] text-slate-400">{categoryLabel(l.category)}{l.note ? ` · ${l.note}` : ""}</div>
                  </td>
                  <td className="py-2 pr-2 text-slate-600">{l.service_date ?? "—"}</td>
                  <td className="py-2 pr-2 text-slate-600">{supplierName(l.supplier_id)}</td>
                  <td className="py-2 pr-2 tabular-nums text-slate-800">{qtyCell(l.sell_basis, Number(l.sell_qty), Number(l.sell_unit_price), l.sell_currency)}</td>
                  <td className="py-2 pr-2 tabular-nums text-slate-600">{Number(l.cost_unit_price) > 0 ? qtyCell(l.cost_basis, Number(l.cost_qty), Number(l.cost_unit_price), l.cost_currency) : "—"}</td>
                  <td className="py-2 text-right">
                    {!props.locked && editingId === null && (
                      <span className="inline-flex gap-2">
                        <button onClick={() => openEdit(l)} disabled={busy} aria-label={`edit ${l.name}`} className="text-xs font-semibold text-[#16a9c7] hover:underline disabled:opacity-50">edit</button>
                        <button onClick={() => cancelLine(l.id)} disabled={busy} aria-label={`cancel ${l.name}`} className="text-xs font-semibold text-red-600 hover:underline disabled:opacity-50">cancel</button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3} className="py-2 pr-2 text-right text-xs font-bold uppercase tracking-wide text-slate-500">Total sale</td>
                <td className="py-2 pr-2 font-bold tabular-nums text-slate-800">{props.saleCurrency} {money(totalSale)}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {cancelled.length > 0 && (
        <div className="mt-3 text-[12px] text-slate-400">
          Cancelled: {cancelled.map((l) => `${l.name} (${l.sell_currency} ${money(lineTotal(l.sell_basis, Number(l.sell_qty), Number(l.sell_unit_price)))})`).join(" · ")}
        </div>
      )}

      {/* A11Y round 2 (WCAG 4.1.3) - `locked` is time-based and a router.refresh() can flip it
          while the operator is working; the `editorOpen` note above already depends on that being
          reachable. When it flips true, in ONE commit the editor unmounts with whatever was typed
          in it, "+ Add service" disappears, every row loses its edit/cancel pair, and this
          sentence appears - silently. The operator mid-entry was told nothing about why the
          fields went away. Always-mounted wrapper: a page that LOADS locked mounts the region
          already holding the text and correctly stays silent, because no status changed. */}
      <div role="status" aria-live="polite" aria-atomic="true">
      {props.locked && <p className="mt-3 text-xs text-slate-400">Editing is locked — the tour has started, or the reservation is cancelled/archived. After start only Finance, Master or Admin may edit prices/costs.</p>}
      </div>

      {!props.locked && editingId !== null && (
        <div ref={editorRef} aria-busy={busy} className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <div className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">{editingId === "" ? "New service" : "Edit service"}</div>

          {editingId === "" && props.catalog.length > 0 && (
            <label className="mb-3 block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">Quick-pick from catalog (optional)</span>
              {/* A11Y round 4 (WCAG 3.3.2) - nothing warned that choosing a row REPLACES typed work:
                  applyPick overwrites the service name, the category and the whole net-cost block.
                  A sighted operator at least watches the fields change; a screen-reader operator was
                  told nothing. */}
              <span id="direct-quickpick-note" className="sr-only">Choosing a row replaces the service name, the category and the whole net cost block.</span>
              <select value={pickId} onChange={(e) => applyPick(e.target.value)} className={inp + " w-full"} aria-describedby="direct-quickpick-note">
                <option value="">— type manually or pick a catalog service —</option>
                {props.catalog.map((c) => <option key={c.id} value={c.id}>{c.name}{c.city ? ` · ${c.city}` : ""} ({c.currency} {money(Number(c.cost) || 0)}/{c.unit})</option>)}
              </select>
            </label>
          )}

          {editingId === "" && (props.mealDefaults ?? []).length > 0 && (
            <label className="mb-3 block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">Planned meal · restaurant not chosen yet (optional)</span>
              <span id="direct-mealpick-note" className="sr-only">
                Choosing a meal replaces the service name and sets the category to Restaurant. It does not choose a
                restaurant and does not set any price — enter the sale price yourself before saving.
              </span>
              <select value={mealPickId} onChange={(e) => applyMealPick(e.target.value)} className={inp + " w-full"} aria-describedby="direct-mealpick-note">
                <option value="">— add a typical meal as “… - TBA” —</option>
                {/* ADDENDUM — the label now carries the country when the catalogue row has one
                    (`Local set lunch · AZ`). A tenant running Azerbaijan AND Georgia can hold two
                    defaults whose labels are word-for-word identical, and this dropdown gave the
                    operator nothing to choose between them by. The country only DISAMBIGUATES: the
                    list is still unfiltered, and the country never reaches the saved service name —
                    see typicalMealOptionLabel for why those are two separate functions. */}
                {(props.mealDefaults ?? []).map((m) => (
                  <option key={m.id} value={m.id}>{typicalMealOptionLabel(m)}</option>
                ))}
              </select>
              <span className="mt-1 block text-[11px] text-slate-500">
                Adds a named placeholder line only. No restaurant is assigned and no price is filled in, so Restaurants
                stays unresolved until a real restaurant is assigned and confirmed.
              </span>
            </label>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">Service name *</span>
              {/* A11Y round 2 (WCAG 3.3.2) - the visible label carries a "*" that NVDA and JAWS do
                  not speak at their default punctuation level, so the field announced as a plain
                  "Service name, edit" and the operator learned it was mandatory only by being
                  refused. */}
              <input value={d.name} onChange={(e) => set("name", e.target.value)} className={inp + " w-full"} aria-required="true" placeholder="e.g. Airport transfer, F1 tickets, Gala dinner" />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">Category</span>
              <select value={d.category} onChange={(e) => set("category", e.target.value)} className={inp + " w-full"}>
                {SERVICE_CATEGORY_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">Service date</span>
              <input type="date" value={d.serviceDate} onChange={(e) => set("serviceDate", e.target.value)} className={inp + " w-full"} />
            </label>

            {/* A11Y round 4 (WCAG 3.3.2 / 2.5.3) - the visible label was an orphan <span>: not a
                <label>, not referenced by anything, so the whole conditional instruction
                "(optional - no supplier cost)" reached no assistive-tech user, and the "show all"
                checkbox announced with no context at all - show all WHAT. Naming the group with
                that same span delivers the parenthetical on entry and keeps the pinned
                `aria-label="Supplier"` on the select untouched, because a NAME that changes after
                mount is the thing round 2 deliberately avoided. */}
            <div role="group" aria-labelledby="direct-supplier-heading" className="sm:col-span-2">
              <span id="direct-supplier-heading" className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">Supplier {lineTotal(d.costBasis, d.costQty, d.costUnitPrice) > 0 ? "*" : "(optional — no supplier cost)"}</span>
              <div className="flex flex-wrap items-center gap-2">
                {/* A11Y round 2 (WCAG 3.3.2 / 4.1.2) - this is the one field whose requirement is
                    DYNAMIC: the visible label flips to "*" the moment a net cost is entered, and
                    the validator then refuses the save without it. Assistive tech was told neither
                    state. Exposed as `aria-required` and NOT as a changed accessible NAME on
                    purpose - a name that changes after mount is not reliably re-announced, the
                    same trap the fixed region roles above are built around. */}
                <select value={d.supplierId} onChange={(e) => set("supplierId", e.target.value)} className={inp + " min-w-[220px] flex-1"} aria-label="Supplier"
                  aria-required={lineTotal(d.costBasis, d.costQty, d.costUnitPrice) > 0}
                  aria-describedby={pickerEmpty ? "direct-supplier-empty" : undefined}>
                  <option value="">— no supplier —</option>
                  {filteredSuppliers.map((s) => <option key={s.id} value={s.id}>{s.name}{s.city ? ` · ${s.city}` : ""}</option>)}
                </select>
                {/* A11Y round 5 (WCAG 3.3.2) - the placeholder was the only visible instruction and
                    it disappears on the first keystroke; nothing anywhere said what the box matches
                    or how wide it reaches. It searches name AND city, and only inside the current
                    category unless "show all" is on - which is exactly why an operator can type a
                    supplier they know exists and get nothing back. */}
                <span id="direct-supplier-search-note" className="sr-only">Searches supplier name and city. Only the current category unless the show all box is ticked.</span>
                <input value={supplierSearch} onChange={(e) => setSupplierSearch(e.target.value)} placeholder="search…" aria-label="Search suppliers" aria-describedby="direct-supplier-search-note" className={inp + " w-32"} />
                <label className="flex items-center gap-1 text-xs text-slate-600">
                  <input type="checkbox" checked={showAllSuppliers} onChange={(e) => setShowAllSuppliers(e.target.checked)} />
                  show all
                </label>
              </div>
              {/* W3-003 — an empty picker used to look like a broken screen. It is almost always an
                  empty payable-supplier directory: a transport company in the Transport catalogue is
                  an operational record, and only becomes selectable here once someone registers it as
                  the payee. Saying that, with the way out, costs one line and saves a support call —
                  and the line total above already makes a supplier MANDATORY once a cost is entered. */}
              {/* A11Y round 2 (WCAG 4.1.3) - this explanation was drawn and never announced. It is
                  the `aria-describedby` of the select, which is read only when the SELECT takes
                  focus - but every action that empties the picker happens with focus somewhere
                  else: the search box, the Category select, the "show all" checkbox. A description
                  that changes while its own element is not focused is announced by no screen
                  reader. So an operator who typed a search term matching nothing heard only their
                  own keystrokes, then found one option in the combo box and no reason for it -
                  exactly the "hunting for a bug that is really an empty payable-supplier
                  directory" this text exists to prevent, prevented for sighted operators only.
                  The region that ANNOUNCES it is deliberately not here - see the section-level
                  regions at the end of this file, and the round 4 note beside them. The
                  `aria-describedby` below still covers the on-focus path. */}
              {pickerEmpty && (
                <p id="direct-supplier-empty" className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
                  {searchHidesAll ? (
                    // "Clear the search to see the whole list" would be false while `show all` is
                    // off: clearing it returns the CATEGORY list, not every supplier. An operator
                    // who then sees 3 of 40 rows concludes the screen is broken — the very failure
                    // this empty state exists to prevent.
                    showAllSuppliers ? (
                      <>No supplier matches “{supplierSearchTerm}”. Clear the search box to see the whole list.</>
                    ) : (
                      <>
                        No supplier matches “{supplierSearchTerm}”. Clear the search box to see the{" "}
                        {supplierBucketLabel(d.category)} list again, or turn on the “show all” box to search
                        every category.
                      </>
                    )
                  ) : (
                    <>
                      <b>
                        {showAllSuppliers
                          ? "No payable suppliers registered yet."
                          : `No payable suppliers registered for ${supplierBucketLabel(d.category)} yet.`}
                      </b>{" "}
                      A supplier is a company or a person that KARVEN pays. Entries in the Transport,
                      Restaurants and Guides catalogues are not suppliers until someone registers them.{" "}
                      {hotelBucket ? (
                        <>
                          <Link href="/hotels" className="font-semibold text-[#0c6f84] underline">
                            Add the hotel on Hotels &amp; Rates
                          </Link>{" "}
                          before selecting it here.
                        </>
                      ) : (
                        <>
                          <Link href="/suppliers" className="font-semibold text-[#0c6f84] underline">
                            Register the company or person as a payable supplier
                          </Link>{" "}
                          before selecting it here.
                        </>
                      )}
                      {otherCategoriesHaveSuppliers && <> Other categories already have suppliers — turn on the “show all” box to use one of those instead.</>}
                    </>
                  )}
                </p>
              )}
            </div>

            {/* A11Y round 3 - "Sale price basis" and "Net cost basis" are four near-identical
                controls in two piles. Naming each pile as a group means a screen reader announces
                which side of the money the operator is in when they enter it. */}
            <div role="group" aria-labelledby="direct-sale-heading" className="rounded-lg border border-slate-200 bg-white p-3">
              <div id="direct-sale-heading" className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Sale to client · {props.saleCurrency} <span className="font-normal normal-case text-slate-400">(reservation currency)</span></div>
              <div className="flex flex-wrap items-center gap-2">
                {/* A11Y round 5 (WCAG 3.3.2 / 3.2.2) - choosing "total" REMOVES the quantity input
                    from the form. A sighted operator watches it go; a screen-reader operator finds
                    a field missing on the next tab with nothing having been said. The description
                    warns before the choice instead of reporting after it. */}
                <span id="direct-basis-note" className="sr-only">Choosing total removes the quantity field; the line is then priced as one amount.</span>
                <select value={d.sellBasis} onChange={(e) => set("sellBasis", e.target.value as "pp" | "total")} className={inp} aria-label="Sale price basis" aria-describedby="direct-basis-note">
                  <option value="pp">per person</option>
                  <option value="total">total</option>
                </select>
                {/* A11Y round 4 (WCAG 3.3.2 / 3.3.3) - two defects in the quantity input below.
                      `min={0}` was announced by NVDA and JAWS as "minimum 0" while
                      validateServiceLineDraft refuses anything that is not greater than zero, and
                      there is no <form> here so nothing enforced it either: the only instruction
                      available before pressing Add was actively wrong.
                      And the refusal reads "Sale: per-person quantity must be greater than zero."
                      while the field announced as "Sale: number of people" - the message named a
                      control that did not exist in the accessibility tree, so the operator it was
                      written for could not find it in the form-field list. `title` is dropped: it
                      loses to aria-label for the name and only produced a mouse tooltip saying
                      something different from the spoken one. */}
                {d.sellBasis === "pp" && (
                  <input type="number" min={1} value={d.sellQty} onChange={(e) => set("sellQty", Number(e.target.value))} className={inp + " w-20"} aria-label="Sale: per-person quantity" aria-describedby="direct-sale-total" />
                )}
                <span aria-hidden="true" className="text-slate-400">×</span>
                <input type="number" min={0} step="0.01" value={d.sellUnitPrice} onChange={(e) => set("sellUnitPrice", Number(e.target.value))} className={inp + " w-28"} aria-label="Sale price per unit" aria-describedby="direct-sale-total" />
                {/* A11Y round 2 (WCAG 1.3.1) - the "=" and the visual adjacency were the ONLY thing
                    saying this number is the product of the three controls beside it. A screen
                    reader in forms mode never reaches it, so an operator could leave the pax-
                    prefilled quantity at 40, type 25 meaning a 25 total, and commit a 40x error
                    with no verification step available to them. Naming it as the description of
                    both inputs means tabbing into either one reads the current total. */}
                {/* A11Y round 4 - round 2 wired this span onto four inputs as their description but
                    left it nameless: tabbing in announced "Sale price per unit, edit, 50, USD
                    2,000.00" - an unlabelled number in a form full of numbers. The "=" carried the
                    meaning visually and is not spoken at NVDA's default punctuation level, so it
                    goes to the eye only and a word carries it for everyone else. */}
                <span id="direct-sale-total" className="text-sm font-semibold tabular-nums text-slate-700"><span aria-hidden="true">= </span><span className="sr-only">Sale line total: </span>{props.saleCurrency} {money(lineTotal(d.sellBasis, d.sellQty, d.sellUnitPrice))}</span>
              </div>
            </div>

            <div role="group" aria-labelledby="direct-cost-heading" className="rounded-lg border border-slate-200 bg-white p-3">
              <div id="direct-cost-heading" className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">Net cost to supplier</div>
              <div className="flex flex-wrap items-center gap-2">
                <select value={d.costBasis} onChange={(e) => set("costBasis", e.target.value as "pp" | "total")} className={inp} aria-label="Net cost basis" aria-describedby="direct-basis-note">
                  <option value="pp">per person</option>
                  <option value="total">total</option>
                </select>
                {d.costBasis === "pp" && (
                  <input type="number" min={1} value={d.costQty} onChange={(e) => set("costQty", Number(e.target.value))} className={inp + " w-20"} aria-label="Net cost: per-person quantity" aria-describedby="direct-cost-total" />
                )}
                <span aria-hidden="true" className="text-slate-400">×</span>
                <input type="number" min={0} step="0.01" value={d.costUnitPrice} onChange={(e) => set("costUnitPrice", Number(e.target.value))} className={inp + " w-28"} aria-label="Net cost per unit" aria-describedby="direct-cost-total" />
                <select value={d.costCurrency} onChange={(e) => set("costCurrency", e.target.value)} className={inp} aria-label="Net cost currency">
                  {!(COST_CURRENCIES as readonly string[]).includes(d.costCurrency) && <option value={d.costCurrency}>{d.costCurrency}</option>}
                  {COST_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <span id="direct-cost-total" className="text-sm font-semibold tabular-nums text-slate-700"><span aria-hidden="true">= </span><span className="sr-only">Net cost line total: </span>{d.costCurrency} {money(lineTotal(d.costBasis, d.costQty, d.costUnitPrice))}</span>
              </div>
            </div>

            {/* RP4 §6 — direct pricing is manual sale + manual net; there is NO automatic markup rule
                (owner-approved money model B). The reservation P&L stays on the gated P&L card; the
                visible text avoids the computed-difference words the money-separation guard bans. */}
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] leading-snug text-slate-500 sm:col-span-2">
              Enter the client <b>sale</b> and the supplier <b>net</b> directly — there is no automatic markup.
              Working roles here set the sale &amp; net; the reservation P&amp;L is shown on the P&amp;L card
              (Finance / Master / Admin).
            </p>

            <label className="block sm:col-span-2">
              <span className="mb-1 block text-[11px] font-bold uppercase tracking-wide text-slate-500">Note</span>
              {/* A11Y round 5 (WCAG 3.3.2) - "optional" lived only in a placeholder, which is not in
                  the accessible name and vanishes on the first keystroke. Every other field in this
                  editor states its requirement; this one left the operator guessing. */}
              <span id="direct-note-optional" className="sr-only">Optional.</span>
              <input value={d.note} onChange={(e) => set("note", e.target.value)} className={inp + " w-full"} aria-describedby="direct-note-optional" placeholder="optional" />
            </label>

            {editingId === "" && props.canSaveCatalog && (
              <label className="flex items-center gap-2 text-xs text-slate-600 sm:col-span-2">
                <input type="checkbox" checked={saveToCatalog} onChange={(e) => setSaveToCatalog(e.target.checked)} />
                also save to the Extra services catalog for reuse
              </label>
            )}
          </div>

          <div role="alert" aria-live="assertive" aria-atomic="true">{msgAssertive ? msgBox : null}</div>
          <div role="status" aria-live="polite" aria-atomic="true">{msgAssertive ? null : msgBox}</div>

          <div className="mt-4 flex items-center gap-2">
            <button onClick={save} disabled={busy}
              className="rounded-lg bg-[#16a9c7] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">
              {busy ? "Saving…" : editingId === "" ? "Add service" : "Save changes"}
            </button>
            <button onClick={() => { setEditingId(null); setMsg(null); setMsgErr(false); setMsgWarn(false); }} disabled={busy}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:opacity-50">
              Close
            </button>
          </div>
        </div>
      )}

      {/* Pack C — the success line lands where the editor was, which is where the eyes already
          are after pressing Save; a banner at the top of the card would scroll off unseen. It is
          `status`/polite, never `alert`: a screen reader should hear it after the current phrase,
          not interrupt for good news. It stays until the next action rather than fading, because a
          message that disappears on its own is a message an interrupted operator never saw.
          The live region is mounted ALWAYS and starts empty — a region that appears already
          holding its text is treated as initial content by several screen readers and is never
          announced at all, which is the one failure that would leave a blind operator pressing
          Save a second time. */}
      <div role="status" aria-live="polite" aria-atomic="true">
        {ok && editingId === null && (
          <div className="mt-3 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-800">
            {ok}
            {/* W3-004-A — the documented production repro is a false CONFIRMATION, not a false
                failure: the action resolved, this green line appeared, and the refresh that
                should have brought the new row back failed on its own leg. The operator read the
                stale table as proof it had not saved and pressed Add again. `router.refresh()`
                returns nothing we can test, so the honest move is to stop this line implying the
                table below is evidence, and to name the safe recovery. */}
            {okVerify && <span className="mt-1 block font-normal text-emerald-900">{SAVED_BUT_VERIFY_LIST}</span>}
          </div>
        )}
      </div>
      {/* A11Y round 2 (WCAG 4.1.3) - the in-flight save and cancel were completely silent.
          `disabled={busy}` drops focus from the pressed button to <body> in every browser, so the
          "Saving..." label swap cannot be announced: the element carrying it is neither focused
          nor inside a live region. Between pressing Add and the answer arriving - the 5-30s of the
          very 503 this panel exists to survive - a screen-reader operator heard nothing and could
          not tell whether the press had registered. Always mounted and empty, so it announces the
          transition and not its own arrival; POLITE, so the assertive refusal that may follow
          still interrupts it. Screen-reader only - the visible button already reads "Saving...".
          It covers cancelLine() too, which has no visible busy text of its own at all. */}
      {/* A11Y round 4 - ROUND 3 GOT THIS WRONG. It put this region inside the editor grid and its
          comment claimed it was always mounted; the test suite then pinned that claim. It was not:
          it mounted and unmounted with the editor. A new line starts with category "other", and on
          a tenant with no supplier filed under Other the region appeared ALREADY holding "No
          payable suppliers are registered for Other yet." - text present at mount, which several
          screen readers treat as initial content and never announce. The operator reached the
          Supplier combo box, found one option, and was given no reason: exactly the failure the
          sentence exists to prevent. Here it outlives the editor, so opening one is a real change
          from empty to text. */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{pickerEmptySummary}</div>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{busy ? "Working - waiting for the server. Do not press again." : ""}</div>
      {/* KNOWN LIMITATION, deliberately not changed in this slice: this pair is always mounted,
          but the pair inside the editor is not. If `props.locked` flips while a message is on
          screen the box migrates between the two pairs, which can announce it twice (locked ON)
          or, in the other direction, mount a region already holding text and announce it never
          (locked OFF). Both fixes - one channel with the visible box moved out of the editor, or
          an aria-hidden visible box plus one sr-only channel - change either the layout or which
          element assistive tech reads, so they are an owner decision, not a silent refactor. */}
      <div role="alert" aria-live="assertive" aria-atomic="true">{!editorOpen && msgAssertive ? msgBox : null}</div>
      <div role="status" aria-live="polite" aria-atomic="true">{!editorOpen && !msgAssertive ? msgBox : null}</div>
    </section>
  );
}
