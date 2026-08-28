"use server";

import { revalidatePath } from "next/cache";
// W3-002-A — deliberate refusals are MARKED so the builder can tell "we said no, nothing was
// written" (red, correct it and retry) apart from "we never answered you" (amber, the version may
// already exist — check the list before pressing Save again). `revalidatePath("/quotations")`
// below is intentionally KEPT in this slice; the honest classification is the fix.
// A-008 QUOTE-02 — the `refuse` / `asRefusal` / `safeDatabaseMessage` import is GONE from this
// file. The two template save paths were its last users, and with them converted no action here
// throws a decision any more: every refusal in `app/quote/actions.ts` is now a returned value, and
// the only throws left are LOST ANSWERS, which are unmarked on purpose so they read amber.
import { actionContext } from "@/lib/supabase/actionContext";
import { operationalToday } from "@/lib/time/operationalDay";
import {
  type QuotationStatus, type ReservationStatus,
  isValidQuotationTransition, isValidReservationTransition,
  canConvert, convertQuotation,
} from "@/lib/quote/status"; // makeReservationCode superseded by the A3 pattern renderer (default = same format)
import { nextVersion, snapshotHasStopSale } from "@/lib/quote/snapshot";
// QUOTEUNPRICED01 - the send/convert gate for unpriced hotel nights. It judges the SAVED snapshot,
// so a stale tab, a hidden control or a hand-made request cannot argue with it, and a quotation
// saved long before this slice is judged by the same rule as one saved a minute ago. It brings the
// RULE only: each refusal SENTENCE stays in its own screen's vocabulary module below, because
// convertOutcome is pinned to a single type-only import so none of its wording can be swapped at
// runtime. The two sentences are held identical by test rather than by a shared constant.
import { snapshotHasUnpricedNights } from "@/lib/quote/unpricedNightsGate";
// PFR-AH2 — the three answers conversion can give. A TYPE-ONLY import: this module builds the
// values, the quotations screen reads them, and neither owns the vocabulary alone.
// PFR-AH3 also imports the VALUE `databaseAnswered` — the rule that separates a database decision
// from a lost answer, kept pure so it is executed in tests instead of trusted in a server file.
import { type ConvertQuotationResult, databaseAnswered } from "@/lib/quote/convertOutcome";
// PFR-AH4 — the two OTHER mutations on the quotations list answer instead of throwing, over their
// own small union. Same cure as PFR-AH2/AH3 applied to the paths that slice did not reach: a
// sentence thrown from a server action is replaced by Next in a production build with generic page
// text plus a `digest`, so the only transport that survives is a RETURNED value.
import {
  type QuotationWriteOutcome, quotationSaved, quotationRefused, quotationUnconfirmed,
  quotationTransitionRefusedText, QUOTATION_NOT_PERMITTED, QUOTATION_READ_FAILED,
  QUOTATION_NOT_FOUND, QUOTATION_WRITE_REFUSED, QUOTATION_WRITE_UNCONFIRMED,
  QUOTATION_UNPRICED_NIGHTS,
} from "@/lib/quote/quotationWriteOutcome";
// PFR-RS1 — the reservations list learned the same three answers. A SIBLING module, not a reuse:
// the shape is identical on purpose, the vocabulary is not — a reservation must never be told to
// refresh a list of quotations, and a draft reservation refuses for a reason a quotation has no
// equivalent of. A test asserts the two tone mappings agree kind for kind.
import {
  type ReservationWriteOutcome, reservationSaved, reservationRefused, reservationUnconfirmed,
  reservationTransitionRefusedText, RESERVATION_NOT_PERMITTED, RESERVATION_READ_FAILED,
  RESERVATION_NOT_FOUND, RESERVATION_WRITE_REFUSED, RESERVATION_WRITE_UNCONFIRMED,
} from "@/lib/reservation/reservationWriteOutcome";
// PFR-TPL1 — the Templates screen learned the same three answers, and with them the LAST raw path
// PR #142 named. A fifth sibling module rather than a reuse: its header says why, and why the
// generalisation those headers keep promising is now overdue debt rather than a drive-by edit
// inside a slice whose scope is one broken button.
import {
  type DeleteTemplateOutcome, templateDeleted, templateDeleteRefused, deleteTemplateFailure,
  TEMPLATE_NOT_PERMITTED, TEMPLATE_ALREADY_GONE,
} from "@/lib/template/deleteTemplateOutcome";
import { assertCanApproveSaleRanges, stampSaleRangesApproval } from "@/lib/quote/saleRanges";
import { applyPicksToSnapshot, staysHaveAlts, type StayOptionsLite } from "@/lib/quote/hotelOptions";
import { buildTruthOnConvert } from "@/lib/reservation/truth";
// PFR-AH — the SAME seeder the manual "Draft from booking" button calls. Imported rather than
// re-implemented on purpose: the stay-date pairing, the release-date anchor, the row shape and the
// fail-closed idempotency probe exist in exactly one place, and a second copy here is the one thing
// that would let conversion and the button drift into disagreeing about a hotel's dates.
import { createDefaultHolds } from "../reservations/holdActions";
// PFR-AC2 — hotel-only draft cost lines on conversion. Same seeder the manual button uses; the
// second argument is the SCOPE, and "hotel" is what keeps the money side of this narrow.
import { createDefaultCostLines } from "../reservations/costActions";
import { normalizePaymentSnapshot } from "@/lib/partner/payment";
import { canLinkPartner, PARTNER_LINK_DENIED } from "@/lib/partner/catalogueAccess";
// A-008 QUOTE-01 — the two quotation SAVE paths answer instead of throwing. Same cure the four
// slices before it applied, and the same reason: a sentence THROWN from a server action is
// replaced by Next in a production build with generic page text plus a `digest`, so `refuse()`'s
// marker never arrived and the builder painted every refusal AMBER — "it may already be saved,
// check the list" — over guards that ran before anything was read.
// `saveTemplate` / `recalcTemplate` were deliberately NOT in that slice: different screen,
// different tables, their own amber sentence. A-008 QUOTE-02 has since converted them too, so this
// file now has no thrown decisions left at all — see the template preamble further down.
import { type SaveResult, saved, deny } from "@/lib/ui/saveResult";
import {
  type QuotationSaveRefusal,
  QUOTATION_PARTNER_NOT_FOUND, QUOTATION_PARTNER_OTHER_OFFICE, QUOTATION_SOURCE_UNREADABLE,
  QUOTATION_SAVE_LOST_ANSWER, checkQuotationAuthor, quotationContextRefusalText,
  classifyQuotationSaveError, QUOTATION_UNPRICED_NIGHTS_SAVE,
} from "@/lib/quote/quotationSaveOutcome";
// A-008 QUOTE-02 — the template screen's own vocabulary. A sibling of lib/template/
// deleteTemplateOutcome, deliberately not fused with it: see that module's header and this one's.
import {
  type TemplateSaveRefusal,
  TEMPLATE_NOT_FOUND_OR_PERMITTED, TEMPLATE_SOURCE_UNREADABLE,
  TEMPLATE_SAVE_LOST_ANSWER, TEMPLATE_HISTORY_UNCONFIRMED,
  checkTemplateName, templateContextRefusalText, classifyTemplateSaveError,
} from "@/lib/template/templateSaveOutcome";
import { coerceNumbering, renderNumber } from "@/lib/settings/numbering";
import { deriveNewQuoteDuration, deriveVersionDuration, normalizeSnapshotDuration, resolveNewQuoteOrigin } from "@/lib/quote/persistDuration";

/** P1-A3 — tenant numbering patterns (invalid/missing config → built-in defaults). */
async function tenantNumbering(supabase: Awaited<ReturnType<typeof actionContext>>["supabase"]) {
  const { data: ts } = await supabase.from("tenant_settings").select("config").maybeSingle();
  const cfg = (ts?.config && typeof ts.config === "object" && !Array.isArray(ts.config) ? ts.config : {}) as Record<string, unknown>;
  return coerceNumbering(cfg.numbering);
}

/** P1-A3 — a quotation number is assigned at SAVE (fresh and each version — D4) and
 *  frozen in the snapshot (option A, D3). Never trusts/overwrites a caller-supplied
 *  snapshot wholesale — only the quoteNumber key is added. Old quotes are untouched. */
function withQuoteNumber(snapshot: unknown, pattern: string): object {
  const base = (snapshot && typeof snapshot === "object" && !Array.isArray(snapshot))
    ? { ...(snapshot as Record<string, unknown>) }
    : {};
  base.quoteNumber = renderNumber(pattern);
  return base;
}

export interface SaveQuotationInput {
  partnerId?: string | null;
  partnerName?: string;
  title?: string;
  market: "group" | "individual";
  startDate?: string | null;
  endDate?: string | null;
  status?: QuotationStatus;
  snapshot: unknown;   // frozen calc (itinerary + inputs + results)
  countries?: string[];        // tour countries (Tour Library filter)
  halalFriendly?: boolean;     // halal-friendly tour (Tour Library filter)
  templateId?: string | null;  // tour identity across partners (links to program_template)
  constructorId?: string | null; // CORE-2B B2: source Constructor draft id, SERVER-verified before trust
  validUntil?: string | null;  // offer validity (Pipeline → Expired flag)
}
// PACK-C: `sent_at` is a business DAY, not an instant. It is written as YYYY-MM-DD, it sits
// beside valid_until / start_date / end_date, and the pipeline reads it as "the day this offer
// went out" - while `updated_at` on the same rows carries the instant. This file used to have
// its own module-local day factory reading the UTC clock, so a quotation sent at 01:00 Baku was
// filed under YESTERDAY on a partner-facing record. The factory is gone; the three call sites
// now use the one app-wide helper, so there is no second definition of "what day is it here".
//
// DELIBERATELY UNCHANGED: the seven full instants in this file - five `updated_at` stamps and
// the two sale-ranges approval `at:` values. Those are real points in time, and UTC is the
// correct way to record one. Narrowing them would corrupt the ordering they exist to provide.

const COUNTRY_CODES = ["AZ", "GE", "AM", "TR"] as const;
const cleanCountries = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.map((c) => String(c).toUpperCase()).filter((c) => (COUNTRY_CODES as readonly string[]).includes(c)))] : [];

/** S3 / LEG-010: Finance is READ-ONLY for quotation authoring (incl. pax tiers & markup).
 *  The office SCOPE of quotation writes stays with the RLS parent policy (F1 can_manage:
 *  Admin global · Master tree · Supervisor tree · Regular exact office).
 *
 *  A-008 QUOTE-01 — the RULE is untouched; it moved to `lib/quote/quotationSaveOutcome` as
 *  `checkQuotationAuthor`, where a test can run it over every role instead of matching the
 *  characters that express it, and it RETURNS its refusal instead of throwing one. */

/** W3-002-A — the two save paths' shared preamble.
 *  `actionContext` ("Not signed in.", "…no office assigned…") and `assertCanApproveSaleRanges`
 *  ("Only an owner-office Admin or Master can approve and save commercial date ranges.") are
 *  deterministic server decisions that write nothing — but they live in shared modules used by
 *  every screen, so they are handled HERE rather than at their definitions, which is what keeps
 *  this handling off every other screen in the app.
 *
 *  A-008 QUOTE-01 — W3-002-A marked them so the builder could tell a decision from a lost answer.
 *  The intent was right and the transport was not: the marker does not survive a production build,
 *  so those refusals reached the operator as amber "the quotation may already be saved" — false,
 *  reason hidden, and it loops them through a list that will never contain the row. The decision is
 *  RETURNED now. Same two guards, same order, same sentences. */
type QuoteCtx = Awaited<ReturnType<typeof actionContext>>;
async function quotationSaveContext(snapshot: unknown): Promise<{ ok: true; ctx: QuoteCtx } | QuotationSaveRefusal> {
  let ctx: QuoteCtx;
  try {
    ctx = await actionContext();
  } catch (e) {
    return deny("NOT_PERMITTED", quotationContextRefusalText(e));
  }
  const author = checkQuotationAuthor(ctx.role);
  if (author) return author;
  try {
    assertCanApproveSaleRanges(ctx.role, snapshot);
  } catch (e) {
    return deny("NOT_PERMITTED", quotationContextRefusalText(e));
  }
  return { ok: true, ctx };
}

/** The write may or may not have landed. NOT marked, on purpose: unmarked reads as amber, and
 *  amber — "check Quotations before you press Save again" — is the only honest thing to say when
 *  the answer itself went missing on a table with no unique constraint. */
const quotationLostAnswer = (): Error => new Error(QUOTATION_SAVE_LOST_ANSWER);

/* ─────────────────────────────────────────────────────────────────────────────
   A-008 QUOTE-02 — the TEMPLATE save paths' preamble and their two unmarked exits.
   Separate from the quotation preamble above on purpose: templates have no Finance gate and no
   sale-range approval (0023's RLS is the only authority on who may write one), so folding them
   together would invent a permission rule the database does not have.
   ────────────────────────────────────────────────────────────────────────── */

/** `actionContext` refuses deterministically and writes nothing, so its refusal is a DECISION and
 *  is RETURNED. Handled here rather than at its definition, which is shared by every screen. */
async function templateSaveContext(): Promise<{ ok: true; ctx: QuoteCtx } | TemplateSaveRefusal> {
  try {
    return { ok: true, ctx: await actionContext() };
  } catch (e) {
    return deny("NOT_PERMITTED", templateContextRefusalText(e));
  }
}

/** The write may or may not have landed — a codeless driver error on either template write.
 *  Unmarked, so the builder reads it as amber and names Templates as the place to look. */
const templateLostAnswer = (): Error => new Error(TEMPLATE_SAVE_LOST_ANSWER);

/** THE AFTER-WRITE CASE. The recalculation IS on the record; only its history row is in doubt.
 *  Also unmarked — amber — and deliberately never classified by code. See the outcome module. */
const templateHistoryUnconfirmed = (): Error => new Error(TEMPLATE_HISTORY_UNCONFIRMED);

/* ─────────────────────────────────────────────────────────────────────────────
   PFR-AH4 — the three helpers the quotations LIST actions share.
   ────────────────────────────────────────────────────────────────────────── */

/** `actionContext` refuses deterministically and writes nothing, so its refusal must reach the
 *  screen as a DECISION. It cannot be re-thrown here the way the save paths do it — a throw is
 *  what this slice is removing — so it becomes `null`, and every caller answers with the one
 *  authored sentence. Deliberately does NOT read `e.message`: that door is how the framework's
 *  generic text and its digest were arriving in the first place.
 *
 *  PFR-RS1 — renamed from `quotationListContext`. It was never quotation-specific, and PFR-RS1
 *  gave it a second caller on the reservations list; a name that says "quotation" in front of a
 *  reservation action is the kind of small lie that survives for years. */
async function safeActionContext(): Promise<Awaited<ReturnType<typeof actionContext>> | null> {
  try { return await actionContext(); } catch { return null; }
}

/** Turn a driver error into the right OUTCOME — the same rule costActions.dbFailure applies to a
 *  money row, and for the same reason. supabase-js returns a dropped socket and a constraint
 *  violation in the SAME `error` field, so "we got an error object" says nothing about whether the
 *  write landed. Only the CODE separates a decision from a lost answer:
 *    code present → the database answered no → "nothing was changed" is true.
 *    code absent  → we never heard back → say so, and send the operator to look.
 *  A status change cannot duplicate anything, so the cost of guessing here is smaller than it is on
 *  a cost sheet — but guessing "nothing was changed" and being wrong is still how a screen loses an
 *  operator's trust for good. */
const quotationWriteFailure = (err: { code?: string | null } | null | undefined): QuotationWriteOutcome =>
  databaseAnswered(err?.code)
    ? quotationRefused(QUOTATION_WRITE_REFUSED)
    : quotationUnconfirmed(QUOTATION_WRITE_UNCONFIRMED);

/** PFR-RS1 — the same rule, the reservation's own words. `databaseAnswered` is shared deliberately:
 *  "did the database decide, or did we never hear back" is one question with one answer, and two
 *  copies of it would eventually disagree on the screen where that difference matters most. */
const reservationWriteFailure = (err: { code?: string | null } | null | undefined): ReservationWriteOutcome =>
  databaseAnswered(err?.code)
    ? reservationRefused(RESERVATION_WRITE_REFUSED)
    : reservationUnconfirmed(RESERVATION_WRITE_UNCONFIRMED);

/** A revalidate runs AFTER the write has committed, and W3-002's production evidence is that these
 *  heavy `force-dynamic` list renders are exactly what fails inside an otherwise successful
 *  response. Letting that failure escape would report a committed change as a failure — the precise
 *  disease this project has been treating since W3-002. The write is on the record; a list that has
 *  not caught up is not a failed write, and the client calls `router.refresh()` regardless. */
function safeRevalidate(...paths: readonly string[]): void {
  for (const p of paths) {
    try { revalidatePath(p); } catch { /* the write is committed — a stale list is not a failure */ }
  }
}

export async function saveQuotation(input: SaveQuotationInput): Promise<SaveResult<string>> {
  // S3/LEG-010 (Finance read-only) + S3c-1 (owner-office approval of commercial date ranges)
  // are both checked inside quotationSaveContext, which RETURNS their refusals (A-008 QUOTE-01).
  const pre = await quotationSaveContext(input.snapshot);
  if (!pre.ok) return pre;
  const { supabase, userId, tenantId, officeId, role } = pre.ctx;
  // PCL-01 — LINKING IS READING. A role that may not open the catalogue may not attach a
  // partner_id to a quotation either: the id could only have come from a directory it is not
  // allowed to browse. Supervisor and Regular author against `partner_name` free text instead,
  // which this table has always supported (0009). The office check below is unchanged and now
  // runs only for callers whose partner_select still returns rows.
  if (input.partnerId && !canLinkPartner(role)) return deny("NOT_PERMITTED", PARTNER_LINK_DENIED);
  // A partner may only be linked if it belongs to this office (no cross-office attach).
  if (input.partnerId) {
    const { data: p } = await supabase.from("partner").select("office_id").eq("id", input.partnerId).single();
    if (!p) return deny("READ_FAILED", QUOTATION_PARTNER_NOT_FOUND);
    if (p.office_id !== officeId) return deny("NOT_PERMITTED", QUOTATION_PARTNER_OTHER_OFFICE);
  }
  const numbering = await tenantNumbering(supabase); // P1-A3
  // CORE-2B B1.3 — programme is the authoritative source of tour duration: derive end_date +
  // snapshot.tourDuration on the server; the client's endDate is never trusted (see persistDuration).
  // CORE-2B B2: a Constructor import may pass constructorId. The SERVER verifies the draft is
  // readable through the authenticated RLS client before trusting it; verified => origin
  // "constructor" + template_id null, else the existing template/manual flow. Client provenance
  // is never trusted, and a lost/deleted draft simply falls back to manual (the save still succeeds).
  const constructorVerified = input.constructorId
    ? Boolean((await supabase.from("itinerary_plan").select("id").eq("id", input.constructorId).maybeSingle()).data)
    : false;
  const origins = resolveNewQuoteOrigin({ constructorVerified, templateId: input.templateId });
  const duration = deriveNewQuoteDuration({ ...input, origin: origins.origin });
  // QUOTEUNPRICED01 ADDENDUM — THE SNAPSHOT THIS ACTION WILL PERSIST, named before it is judged.
  // Naming it is the point: the gate has to read the object that actually lands in the row, not a
  // near-copy of it. The three wrappers add a quote number, the tour duration and the sale-range
  // approval stamp and none of them touches `nights` — and feeding the SAME value to both the
  // guard and the insert is what keeps that true if one of them ever starts to.
  const persistedSnapshot = stampSaleRangesApproval(withQuoteNumber(normalizeSnapshotDuration(input.snapshot, duration.tourDuration), numbering.quotation), { userId, officeId, at: new Date().toISOString() });
  // …and the gate itself. PR #201 closed the pipeline's Send and the conversion; the builder's own
  // Status dropdown was the third door, and it wrote `sent` and stamped `sent_at` without ever
  // asking whether the nights were priced. This refuses ABOVE the insert — and therefore above the
  // `sent_at` expression inside it — so "nothing was saved" is a fact rather than a hope.
  // ONLY `sent` is refused. Draft, follow-up, revised, lost and expired are ordinary desk states
  // for a half-built quotation and must all still save; that is the difference between a gate on
  // the STATUS and a gate on Save, and this slice was told to build the first one.
  if ((input.status ?? "draft") === "sent" && snapshotHasUnpricedNights(persistedSnapshot)) {
    return deny("NOT_PERMITTED", QUOTATION_UNPRICED_NIGHTS_SAVE);
  }
  const { data, error } = await supabase.from("quotation").insert({
    tenant_id: tenantId, office_id: officeId,
    partner_id: input.partnerId || null,
    partner_name: input.partnerName?.trim() || null,
    title: input.title?.trim() || "Untitled quotation",
    market: input.market,
    start_date: duration.startDate,
    end_date: duration.endDate,
    status: input.status ?? "draft",
    snapshot: persistedSnapshot,
    countries: cleanCountries(input.countries),
    halal_friendly: Boolean(input.halalFriendly),
    template_id: origins.templateId,
    valid_until: input.validUntil || null,
    sent_at: (input.status ?? "draft") === "sent" ? operationalToday() : null,
    created_by: userId,
  }).select("id, partner_id").single();
  // A-008 QUOTE-01 — REPLACES "an insert error means nothing was written". It does not. supabase-js
  // returns a dropped socket in the SAME `error` field a constraint violation arrives in, and never
  // retries, so the row MAY already exist. `quotation` has no unique constraint of any kind, so a
  // false "nothing was written" here is exactly how a second quotation gets typed in.
  //   code present → the database answered no → returned refusal, red, "nothing was written" true.
  //   code absent  → we never heard back → thrown UNMARKED → amber, "go and check the list".
  // The TEXT is never the driver's: see lib/quote/quotationSaveOutcome — every message the triggers
  // on this table can raise is a SCREAMING_SNAKE token, and `safeDatabaseMessage` let one through.
  if (error) {
    const decided = classifyQuotationSaveError(error);
    if (decided) return decided;
    throw quotationLostAnswer();
  }
  revalidatePath("/quotations");
  if (input.partnerId) revalidatePath(`/partners/${input.partnerId}`);
  return saved(data.id as string);
}

/** Recalculate: save the edited calc as a NEW version in the same chain; keeps the old one.
 *  Office & tenant are INHERITED from the source quotation (not the actor) so co-work
 *  attribution is preserved. */
export async function saveQuotationVersion(parentId: string, input: SaveQuotationInput): Promise<SaveResult<string>> {
  // Same preamble as saveQuotation — Finance read-only + owner-office sale-range approval, both
  // RETURNED rather than thrown since A-008 QUOTE-01.
  const pre = await quotationSaveContext(input.snapshot);
  if (!pre.ok) return pre;
  const { supabase, userId, officeId, role } = pre.ctx;
  // PCL-01 — same rule as saveQuotation: a new VERSION may not introduce a partner link the
  // author could not have chosen. Asserted before the source row is read so nothing is written.
  if (input.partnerId && !canLinkPartner(role)) return deny("NOT_PERMITTED", PARTNER_LINK_DENIED);
  const { data: orig, error: e0 } = await supabase
    .from("quotation").select("id, parent_quotation_id, tenant_id, office_id, template_id, start_date, end_date, snapshot").eq("id", parentId).single();
  // A READ, and it runs before any insert — so "nothing was saved" is unconditionally true here and
  // this is ALWAYS a refusal, code or no code. The sentence is authored rather than a sanitised
  // driver message: a checked PostgREST sentence is still not one an operator can act on.
  if (e0) return deny("READ_FAILED", QUOTATION_SOURCE_UNREADABLE);
  const rootId = (orig.parent_quotation_id as string | null) ?? (orig.id as string);
  if (input.partnerId) {
    const { data: p } = await supabase.from("partner").select("office_id").eq("id", input.partnerId).single();
    if (!p) return deny("READ_FAILED", QUOTATION_PARTNER_NOT_FOUND);
    if (p.office_id !== orig.office_id) return deny("NOT_PERMITTED", QUOTATION_PARTNER_OTHER_OFFICE);
  }
  const { data: chain } = await supabase
    .from("quotation").select("version").or(`id.eq.${rootId},parent_quotation_id.eq.${rootId}`);
  const version = nextVersion((chain ?? []).map((r) => Number(r.version)));
  const numbering = await tenantNumbering(supabase); // P1-A3 — each version gets its own number (D4)
  // CORE-2B B1.3 — the server derives/preserves the authoritative duration from the immutable
  // SOURCE row + the new programme; client startDate/endDate are hints only (legacy no-op
  // preservation is server-side — see persistDuration.deriveVersionDuration).
  const duration = deriveVersionDuration(input, orig);
  // QUOTEUNPRICED01 ADDENDUM — the same two steps as the fresh save above, for the same reason: a
  // recalculated VERSION is a new row, and a version saved as Sent leaves the desk exactly as a
  // fresh quotation does. Named first so the guard judges the object that lands in the row.
  const persistedSnapshot = stampSaleRangesApproval(withQuoteNumber(normalizeSnapshotDuration(input.snapshot, duration.tourDuration), numbering.quotation), { userId, officeId, at: new Date().toISOString() });
  if ((input.status ?? "draft") === "sent" && snapshotHasUnpricedNights(persistedSnapshot)) {
    return deny("NOT_PERMITTED", QUOTATION_UNPRICED_NIGHTS_SAVE);
  }

  const { data, error } = await supabase.from("quotation").insert({
    tenant_id: orig.tenant_id, office_id: orig.office_id,
    parent_quotation_id: rootId, version,
    partner_id: input.partnerId || null,
    partner_name: input.partnerName?.trim() || null,
    title: input.title?.trim() || "Untitled quotation",
    market: input.market, start_date: duration.startDate, end_date: duration.endDate,
    status: input.status ?? "draft", snapshot: persistedSnapshot,
    countries: cleanCountries(input.countries),
    halal_friendly: Boolean(input.halalFriendly),
    template_id: (orig.template_id as string | null) ?? input.templateId ?? null,
    valid_until: input.validUntil || null,
    sent_at: (input.status ?? "draft") === "sent" ? operationalToday() : null,
    created_by: userId,
  }).select("id").single();
  // A-008 QUOTE-01 — REPLACES "only an insert error proves nothing was written". W3-002 was right
  // that the revalidate below must stay and that its failure must read UNCONFIRMED; it was wrong
  // that the insert error itself proves a rollback. A codeless driver error is a dropped socket,
  // and this is the very row W3-002 watched get duplicated in production when the operator was
  // told it had failed. Coded → returned refusal (red). Codeless → thrown unmarked (amber).
  // The `revalidatePath` below deliberately stays: if IT fails, the browser still gets an unmarked
  // error, reads it as UNCONFIRMED, and is told to check the list instead of pressing Save again.
  if (error) {
    const decided = classifyQuotationSaveError(error);
    if (decided) return decided;
    throw quotationLostAnswer();
  }
  revalidatePath("/quotations");
  return saved(data.id as string);
}

/** PFR-AH4 — every answer is RETURNED. This action used to report all four of its outcomes by
 *  throwing, and the quotations list ended its `run` helper with `catch (e) { setMsg(e.message) }`,
 *  raw. Two of those four were bare `error.message` — PostgREST text — and one was
 *  `Invalid quotation transition ${from} → ${to}`, developer prose carrying the DATABASE spelling
 *  of a status on a screen that renders every other status through QUOTATION_LABEL. In a
 *  production build none of them arrived anyway: Next replaces a thrown sentence with its generic
 *  page text plus a `digest`, which is what an operator actually read. Nothing about WHAT this
 *  action writes changes here; only the report does. */
export async function setQuotationStatus(id: string, to: QuotationStatus): Promise<QuotationWriteOutcome> {
  const ctx = await safeActionContext();
  if (!ctx) return quotationRefused(QUOTATION_NOT_PERMITTED);
  const { supabase } = ctx;
  // QUOTEUNPRICED01 - the snapshot comes back WITH the status, in the read this action already
  // made, because the gate below judges the saved quotation and never anything the browser sent.
  const { data: cur, error: e1 } = await supabase.from("quotation").select("status, snapshot").eq("id", id).single();
  // A READ cannot have written anything, so this may safely promise nothing changed — and it must
  // not echo the driver's sentence, which is where the raw PostgREST text was coming from.
  if (e1 || !cur) return quotationRefused(QUOTATION_READ_FAILED);
  const from = cur.status as QuotationStatus;
  // Unchanged: re-selecting the status a quotation already has is a no-op, not a failure. It stays
  // `saved` so the screen keeps printing the same confirmation it always has.
  if (from === to) return quotationSaved();
  // The state machine's refusal, in the operator's own vocabulary. `won` gets its own sentence:
  // Q_NEXT lists it as no one's target, so telling anybody to set it by hand would send them
  // hunting for a control the app does not have.
  if (!isValidQuotationTransition(from, to)) return quotationRefused(quotationTransitionRefusedText(from, to));
  // QUOTEUNPRICED01 - SENDING is the moment a quotation leaves the desk, and `sent` is the only
  // transition in Q_NEXT that means it (`won` is reached by conversion alone). A quotation with a
  // night nobody priced must not reach a customer, so this refuses ABOVE the update below - the
  // first and only write in this action - which is what lets the sentence say "nothing was changed"
  // as a fact rather than a hope. Everything else is left alone on purpose: parking a half-built
  // quotation as revised, lost or expired is ordinary desk work, and SAVING it is not gated at all.
  if (to === "sent" && snapshotHasUnpricedNights((cur as { snapshot?: unknown }).snapshot)) {
    return quotationRefused(QUOTATION_UNPRICED_NIGHTS);
  }
  const patch: Record<string, unknown> = { status: to, updated_at: new Date().toISOString() };
  // Stamps the Baku day the quotation was LAST moved into `sent`, not the first. `from === to`
  // returns above, so re-saving an already-sent quote changes nothing - but a round trip back
  // through the pipeline DOES overwrite the earlier date. The two routes the transition graph
  // actually allows are `sent -> follow_up -> sent` and `sent -> revised -> sent`; there is no
  // `sent -> draft` edge, and an earlier draft of this comment wrongly claimed one. Both real
  // routes are pinned against lib/quote/status.ts in quoteActionsSentAtBakuDay.test.ts, so this
  // sentence cannot drift from the graph again. The comment used to say "the first
  // time it is sent", which was never what this line did. Behaviour is UNCHANGED here on
  // purpose: whether a re-send should keep the original send date is a product decision, raised
  // with the owner in PR #105 and still open.
  if (to === "sent") patch.sent_at = operationalToday();
  const { data, error } = await supabase.from("quotation").update(patch).eq("id", id).select("id");
  if (error) return quotationWriteFailure(error);
  // Zero rows from a SUCCESSFUL update means the row is gone or RLS hides it — a decision.
  if (!data?.length) return quotationRefused(QUOTATION_NOT_FOUND);
  safeRevalidate("/quotations");
  return quotationSaved();
}

/** Pipeline inline edits: next follow-up date and/or offer validity. Pass null to clear.
 *  PFR-AH4 — same transport as the status action above, for the same reason: this one threw
 *  `error.message` raw into the same untoned message box. */
export async function setQuotationDates(id: string, dates: { followUpDate?: string | null; validUntil?: string | null }): Promise<QuotationWriteOutcome> {
  const ctx = await safeActionContext();
  if (!ctx) return quotationRefused(QUOTATION_NOT_PERMITTED);
  const { supabase } = ctx;
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if ("followUpDate" in dates) patch.follow_up_date = dates.followUpDate || null;
  if ("validUntil" in dates) patch.valid_until = dates.validUntil || null;
  const { data, error } = await supabase.from("quotation").update(patch).eq("id", id).select("id");
  if (error) return quotationWriteFailure(error);
  if (!data?.length) return quotationRefused(QUOTATION_NOT_FOUND);
  safeRevalidate("/quotations");
  return quotationSaved();
}

/** P0-1: `picks` (optional) = confirmed-hotel choice per stay index — 0 = lead (default),
 *  1..2 = alternate. Indexes are validated server-side against the quotation's OWN
 *  snapshot (client hotel names are never trusted). The quotation snapshot itself is
 *  never modified; the picked identity is applied only to the new reservation's copy. */
export async function convertToReservation(quotationId: string, picks?: Record<number, number>, tierIndex?: number | null): Promise<ConvertQuotationResult> {
  // PFR-AH4 — the LAST unguarded entry point. PR #139 converted the four throws it could see, but
  // this call was not one of them: an expired session or an account with no office left the action
  // by throwing, straight past the union, and the list printed Next's generic page text. Every
  // other answer this function gives is data; this one is now too.
  const ctx = await safeActionContext();
  if (!ctx) return { kind: "not_permitted" };
  const { supabase, userId } = ctx;
  const { data: q, error: eq } = await supabase
    .from("quotation").select("*").eq("id", quotationId).single();
  // PFR-AH3 — was `throw new Error(eq.message)`, which put raw PostgREST text (or, in a production
  // build, a Next failure page with a digest) in front of the operator. A READ cannot have created
  // anything, so this sentence may safely say nothing was created.
  if (eq) return { kind: "quotation_unreadable" };
  // PFR-AH2 — EXPECTED refusals are RETURNED, never thrown. A sentence thrown from a server action
  // is replaced by Next in a production build with a generic page carrying a `digest`, so the
  // operator who converted from a stale tab was shown framework text about a decision the server
  // had made perfectly well. Nothing about the DATA changes here: this branch wrote nothing before
  // and writes nothing now. Only the report becomes something a human can act on.
  if (!canConvert(q.status as QuotationStatus)) {
    // "Won" is the stale-tab case and the whole point of the slice — name the reservation that
    // already exists so the operator can go to it instead of pressing convert a third time. The
    // code read is best-effort: `maybeSingle` returns null WITHOUT an error when RLS hides the row,
    // and the sentence has a second form for exactly that.
    if ((q.status as QuotationStatus) === "won") {
      const { data: existing } = await supabase.from("reservation")
        .select("code").eq("quotation_id", quotationId).maybeSingle();
      return { kind: "already_converted", code: (existing?.code as string | null) ?? null };
    }
    return { kind: "not_convertible", status: String(q.status) };
  }
  // Stop-sale must block selling: refuse to confirm a quotation with any stopped night.
  // PFR-AH3 — the sentence was already authored; it was the THROW that Next replaced with a digest.
  // Returned now. The guard itself, and the fact that it runs before any write, are unchanged.
  if (snapshotHasStopSale(q.snapshot)) return { kind: "stop_sale" };
  // QUOTEUNPRICED01 - and the same for a night nobody priced. Placed HERE beside the stop-sale
  // guard deliberately: both read the stored snapshot, both run before `applyPicksToSnapshot` and
  // long before the reservation insert further down, so both may state that nothing was created.
  // A zero carried into a real booking's cost sheet stops reading as a hole and starts reading as
  // a price - and by then the fix is a credit note rather than an edit.
  if (snapshotHasUnpricedNights(q.snapshot)) return { kind: "unpriced_nights" };

  // PFR-AH4 — EVERYTHING BETWEEN HERE AND THE INSERT IS PREPARATION, and every line of it used to
  // be able to leave this action as a THROW: `applyPicksToSnapshot` does so BY DESIGN on an index
  // the quotation does not have, and the numbering renderer, the truth builder and the payment
  // normaliser can all be reached with a snapshot nobody anticipated. None of them writes anything
  // — the reservation insert is still below — so every failure here can honestly say that nothing
  // was created, which is the one claim that stops an operator converting a second time.
  //
  // The picks failure is caught SEPARATELY, and not by sniffing its message: it is the only one an
  // operator can actually fix (refresh, choose again), so it must not be flattened into the
  // generic "could not prepare" that leaves them nothing to do.
  let prep: {
    reservationStatus: ReservationStatus; code: string; resSnapshot: unknown;
    truth: ReturnType<typeof buildTruthOnConvert>; paymentSnapshot: Record<string, unknown>;
  };
  try {
    const { reservationStatus } = convertQuotation(q.status as QuotationStatus);
    // P1-A3 — reservation code from the configured pattern; empty/invalid config renders
    // the built-in default = byte-format-identical to the legacy makeReservationCode.
    const code = renderNumber((await tenantNumbering(supabase)).reservation);

    // Confirmed-hotel picks: applied to the reservation copy only. applyPicksToSnapshot
    // is pure, validates every index (throws on invalid) and retains the full option
    // set (former lead included) in the reservation snapshot for audit/history.
    const snapStays = ((q.snapshot ?? {}) as { stays?: StayOptionsLite[] }).stays;
    let resSnapshot: unknown;
    try {
      resSnapshot = (picks && Object.keys(picks).length) || staysHaveAlts(snapStays)
        ? applyPicksToSnapshot(q.snapshot, picks)
        : q.snapshot;
    } catch { return { kind: "picks_invalid" }; }

    // P2-CORE-1 (soft-A): tier selection is OPTIONAL and validated against the quotation's
    // OWN snapshot; skipping selects NOTHING — the card shows "not selected", never the
    // first/default tier. Expected pax/FOC default from a selected tier but stay editable.
    const truth = buildTruthOnConvert(q.snapshot, tierIndex ?? null);

    // S1 / LEG-002..004 (0070): snapshot the partner's CURRENT payment policy onto the
    // reservation at conversion time — financial deadlines must never depend on mutable
    // partner defaults. normalizePaymentSnapshot enforces the canonical Reservation rule:
    // the policy is copied as ONE unit only when the partner term is canonical; a
    // grandfathered/unset partner (term NULL, possibly with stale legacy credit_days)
    // contributes NOTHING — all four fields stay NULL, no term is ever manufactured, and
    // unrelated legacy conversions never fail on payment data. return_home_date is NEVER
    // set here — it is entered manually later (LEG-004; not derived from any tour date).
    //
    // PCL-01 — this read is now a FAST PATH, not the guarantee. `.maybeSingle()` returns null
    // WITHOUT an error when the row is not visible, and normalizePaymentSnapshot(null) returns {},
    // so after the catalogue lockdown a Supervisor converting an Admin's partner-linked quotation
    // would have written a reservation with all four payment fields NULL — indistinguishable from
    // a legitimately grandfathered one, and wrong in a way nothing would have reported. The
    // reservation_partner_payment_snapshot trigger (0079) fills exactly the same four fields, by
    // exactly the same canonical rule, inside the database. When this read succeeds the trigger
    // sees the values already set and returns the row untouched, so an Admin/Master conversion is
    // byte-identical to before; when it comes back empty the trigger is what makes the snapshot
    // true instead of silently absent.
    let paymentSnapshot: Record<string, unknown> = {};
    if (q.partner_id) {
      const { data: pp } = await supabase.from("partner")
        .select("payment_term_code, payment_method, prepayment_days_before_arrival, credit_days")
        .eq("id", q.partner_id).maybeSingle();
      paymentSnapshot = normalizePaymentSnapshot(pp);
    }
    prep = { reservationStatus, code, resSnapshot, truth, paymentSnapshot };
  } catch { return { kind: "not_prepared" }; }

  // office_id & tenant_id INHERITED from the source quotation (not the converting user).
  const { data: res, error: er } = await supabase.from("reservation").insert({
    tenant_id: q.tenant_id, office_id: q.office_id, code: prep.code,
    quotation_id: q.id, partner_id: q.partner_id, partner_name: q.partner_name, title: q.title, market: q.market,
    start_date: q.start_date, end_date: q.end_date, status: prep.reservationStatus,
    snapshot: prep.resSnapshot, created_by: userId, ...prep.truth, ...prep.paymentSnapshot,
  }).select("id").single();
  if (er) {
    // unique index reservation_one_per_quotation guards the double-convert race. PFR-AH2: this is
    // the SAME decision as the status guard above — two tabs pressing convert at the same instant
    // reach it instead — so it answers with the same authored result rather than a thrown sentence
    // Next would replace with a digest. The index is untouched and is still what makes the second
    // insert impossible; only the report changed.
    if (er.code === "23505") {
      const { data: existing } = await supabase.from("reservation")
        .select("code").eq("quotation_id", quotationId).maybeSingle();
      return { kind: "already_converted", code: (existing?.code as string | null) ?? null };
    }
    // PFR-AH3 — was `throw new Error(er.message)`, raw PostgREST text. The CODE is the only thing
    // that separates "the database refused" from "we never heard back", and the difference is the
    // whole point: claiming nothing was created when the row may exist is how a second booking gets
    // made. See lib/quote/convertOutcome.databaseAnswered for the rule.
    return databaseAnswered(er.code) ? { kind: "not_created" } : { kind: "creation_unconfirmed" };
  }

  // quotation becomes WON only if still convertible (defends the race).
  const { error: eu } = await supabase.from("quotation")
    .update({ status: "won", updated_at: new Date().toISOString() })
    .eq("id", q.id).neq("status", "won");
  // PFR-AH3 — was `throw new Error(eu.message)`, and it was the worst of the four: by this line the
  // reservation IS on the record, so reporting a failure sent the operator to convert again. It is
  // NOT a failed conversion — it is a converted booking whose quotation status did not move. The
  // answer names the booking and says so, and returns here WITHOUT seeding holds: the intended
  // success path was not reached, and the reservation still carries its own "Draft from booking"
  // button for whoever resolves the quotation afterwards.
  if (eu) {
    // NIT-2 — the reservation EXISTS on this path, so the partner page is as stale as the other
    // two. Same three revalidates as the success path below, for the same reason.
    revalidatePath("/quotations");
    revalidatePath("/reservations");
    if (q.partner_id) revalidatePath(`/partners/${q.partner_id}`);
    return { kind: "converted_not_marked_won", code: prep.code };
  }

  // PFR-AH — OWNER DECISION (2026-08-10). The quotation already names the hotels, so the
  // operational hold rows are prepared here instead of making the operator press "Draft from
  // booking" purely to copy data the system already holds. This supersedes the PFR-E1-B scope
  // fence ("do NOT implement automatic hold seeding during quote conversion in this PR"), which
  // was a boundary for that slice, not a permanent decision; the guard that pinned it has been
  // restated rather than deleted.
  //
  // The rows are DRAFTS, not commitments: rooms 0, status `requested`, confirmed false. They are a
  // checklist of hotels to go and confirm — createDefaultHolds writes nothing else, and the
  // quotation may say "or similar", so the operator can still change the hotel on any row.
  //
  // DELIBERATELY FAIL-SAFE, and this is the safety argument of the whole slice. The reservation and
  // the WON status are ALREADY COMMITTED above. Preparing draft rows is a convenience derived
  // entirely from the snapshot now stored on that reservation, and the manual button can redo it at
  // any time, idempotently. So a failure here must never turn a committed conversion into a
  // reported failure: that would send the operator to convert again, where the
  // reservation_one_per_quotation unique index would meet them with a flatly contradictory refusal.
  //
  // It also must not escalate privilege. createDefaultHolds keeps its own
  // assertHoldAction(role, "create"), so a Finance user converting simply gets no rows — the same
  // authority model as before, and the reservation still opens with its "Draft from booking"
  // button for somebody who may use it.
  try { await createDefaultHolds(res.id as string); } catch { /* convenience only — see above */ }

  // PFR-AC2 — OWNER DECISION (2026-08-11). The same quoted stays that just became draft hold rows
  // also become draft HOTEL cost lines, for the same reason: the booking already knows the hotel,
  // the nights and the frozen per-night rate, so making the operator copy them by hand is work the
  // system can do. This supersedes the PFR-AH scope fence ("No auto cost lines in this PR") and
  // the three guards that pinned it — restated with this decision named, not deleted.
  //
  // HOTEL ONLY, and the limit is the whole safety argument. Every hotel line carries a REAL
  // supplier id from the catalogue, an amount and a currency frozen at quotation time, and a
  // service date the snapshot already holds. The service lines are left to the manual button: a
  // per-person price would land in a total column, a museum combo double-counts its member lines,
  // and transport is not in the snapshot at all (PFR-AC1 discovery). Nothing from `results[]` is
  // ever read here — that is the SALE side, and writing it as cost would invert the P&L.
  //
  // THESE ROWS ARE VISIBLE MONEY, and the owner accepted that knowingly: a `pending` cost line
  // counts in the reservation P&L and in AP from the moment it is written (reports filter only
  // `status != 'cancelled'`). That is expected OPERATIONAL COST VISIBILITY. It is not supplier
  // confirmation, not payment approval and not an invoice — the row says so in its description and
  // in its note, and nothing here touches invoice, payment, guide-cash, document or readiness data.
  //
  // FAIL-SAFE, exactly as the hold seeder above and for the same reason: the reservation and the
  // WON status are already committed, so a failure here must never turn a committed conversion
  // into a reported failure. The manual "Draft from quotation" button can redo it at any time, and
  // after PFR-AC2 that button also TOPS UP whatever this did not create.
  // REVISOR MINOR-2 (PR #141) — FAIL-SAFE, BUT NO LONGER SILENT. Swallowing the failure is right;
  // letting the success sentence promise cost lines afterwards is not. The one case that makes
  // this concrete rather than theoretical: a converted reservation is created with status
  // `option`, and money RLS (0055, amended by 0074) permits a `reservation_cost` insert only for
  // admin/master/finance OR while the tour has not started. A Supervisor converting a tour that
  // starts today is therefore REFUSED by the database, the wrapper swallows it exactly as
  // designed, and the operator was then told to go and check draft cost lines that do not exist.
  //
  // The permission rule is untouched — this reports it. `seeded` is the only answer that proves
  // rows landed; `already_has_cost_lines` and `no_cost_lines_to_draft` wrote nothing, and a throw
  // tells us nothing at all, so all three leave the flag false and the screen prints the sentence
  // that names the recovery instead of a promise.
  //
  // A-008 COST-01 — the drafter gained a FOURTH kind, `refused`, and this line needed no change:
  // it is an allow-list of one, so a new answer can only ever make the flag false. That is exactly
  // right here, and it is the reason the Supervisor case above is reported rather than promised —
  // an RLS refusal on the cost insert is now a RETURNED `refused` instead of a swallowed throw,
  // and both leave `costLinesDrafted` false. The `try` stays: a LOST answer still rejects, and a
  // committed conversion must never be turned into a reported failure by a convenience seeder.
  //
  // Nothing here reads the refusal's sentence. The conversion result has no field for it, and
  // inventing one would change what conversion reports on a path that already succeeds. The
  // manual "Draft from quotation" button asks the same action and shows the same refusal in red,
  // which is where an operator can act on it.
  let costLinesDrafted = false;
  try {
    costLinesDrafted = (await createDefaultCostLines(res.id as string, "hotel")).kind === "seeded";
  } catch { /* convenience only — see above */ }

  revalidatePath("/quotations");
  revalidatePath("/reservations");
  if (q.partner_id) revalidatePath(`/partners/${q.partner_id}`);
  return { kind: "converted", reservationId: res.id as string, costLinesDrafted };
}

export interface SaveTemplateInput { name: string; market: "group" | "individual"; notes?: string; snapshot: unknown; countries?: string[]; halalFriendly?: boolean }
export async function saveTemplate(input: SaveTemplateInput): Promise<SaveResult<string>> {
  const pre = await templateSaveContext();
  if (!pre.ok) return pre;
  const { supabase, userId, tenantId, officeId } = pre.ctx;
  const named = checkTemplateName(input.name);
  if (named) return named;
  const { data, error } = await supabase.from("program_template").insert({
    tenant_id: tenantId, office_id: officeId, name: input.name.trim(),
    market: input.market, notes: input.notes || null, snapshot: input.snapshot as object,
    countries: cleanCountries(input.countries), halal_friendly: Boolean(input.halalFriendly),
    version: 1, created_by: userId,
  }).select("id, office_id").single();
  // A-008 QUOTE-02 — REPLACES a marked throw that claimed rollback for every error. It does not:
  // postgrest-js returns a dropped socket in the SAME `error` field a constraint violation arrives
  // in, and never retries. `program_template` has no unique constraint of any kind, so a false
  // "nothing was written" is exactly how a second template gets created.
  if (error) {
    const decided = classifyTemplateSaveError(error);
    if (decided) return decided;
    throw templateLostAnswer();
  }
  // seed version history v1 (so the full lineage is preserved from the start)
  // DELIBERATELY UNCHANGED BY THIS SLICE, including the fact that its error is never read. That is
  // a real gap — a template can be created with no v1 lineage and nothing says so — but closing it
  // changes what this action REPORTS on a path that currently succeeds, which is behaviour, not
  // transport. Named in the report rather than fixed in a transport slice.
  await supabase.from("program_template_version").insert({
    tenant_id: tenantId, office_id: data.office_id, template_id: data.id, version: 1,
    snapshot: input.snapshot as object, note: "initial", created_by: userId,
  });
  revalidatePath("/templates");
  return saved(data.id as string);
}

/** Recalculate a template at current rates: archive nothing destructively — bump the
 *  template version, store the NEW snapshot, and append it to version history. The prior
 *  versions stay in program_template_version (never deleted). */
export async function recalcTemplate(templateId: string, input: { snapshot: unknown; market?: "group" | "individual"; countries?: string[]; halalFriendly?: boolean; note?: string }): Promise<SaveResult<number>> {
  const pre = await templateSaveContext();
  if (!pre.ok) return pre;
  const { supabase, userId } = pre.ctx;
  const { data: tpl, error: e0 } = await supabase
    .from("program_template").select("id, tenant_id, office_id, version, market").eq("id", templateId).single();
  // A READ, and it runs before any update — so "nothing was changed" is unconditionally true here
  // and this is ALWAYS a refusal, code or no code. The sentence is authored rather than a sanitised
  // driver message: a checked PostgREST sentence is still not one an operator can act on.
  if (e0) return deny("READ_FAILED", TEMPLATE_SOURCE_UNREADABLE);
  const nextVer = (Number(tpl.version) || 1) + 1;
  const { data: upd, error: e1 } = await supabase.from("program_template").update({
    snapshot: input.snapshot as object, version: nextVer,
    market: input.market ?? tpl.market,
    countries: cleanCountries(input.countries),
    halal_friendly: Boolean(input.halalFriendly),
    updated_at: new Date().toISOString(),
  }).eq("id", templateId).select("id");
  // A-008 QUOTE-02 — CORRECTS "up to here nothing is written, so both are refusals". That was true
  // of the zero-rows case below and false of `e1`, which IS the write: a codeless driver error is a
  // dropped socket, and the update may have committed. Coded → returned refusal. Codeless → thrown
  // unmarked, so the builder says amber and sends the operator to look before recalculating again.
  if (e1) {
    const decided = classifyTemplateSaveError(e1);
    if (decided) return decided;
    throw templateLostAnswer();
  }
  // Zero rows from a SUCCESSFUL update: the template is gone or RLS hides it. Nothing was written,
  // so this may safely say so — and it must never be reported as a recalculation.
  if (!upd?.length) return deny("NOT_PERMITTED", TEMPLATE_NOT_FOUND_OR_PERMITTED);
  const { error: e2 } = await supabase.from("program_template_version").insert({
    tenant_id: tpl.tenant_id, office_id: tpl.office_id, template_id: templateId, version: nextVer,
    snapshot: input.snapshot as object, note: (input.note || "recalculated — current rates").slice(0, 300), created_by: userId,
  });
  // …but the template row is ALREADY updated by this point, so a history-insert failure is NOT a
  // refusal, and A-008 QUOTE-02 deliberately did NOT convert it into one. It stays an UNMARKED
  // throw, which the builder reads as amber — "it may already be saved, go and look" — which is
  // both what happened before this slice and the only honest thing to say when the recalculation
  // has landed and its history row may not have. It is NOT classified by code either: a SQLSTATE
  // here would prove the history row failed, never that the template did. See
  // lib/template/templateSaveOutcome.TEMPLATE_HISTORY_UNCONFIRMED for the full argument.
  // What changed is only that the Error no longer carries the driver's own sentence.
  if (e2) throw templateHistoryUnconfirmed();
  revalidatePath("/templates");
  revalidatePath(`/templates/${templateId}`);
  return saved(nextVer);
}
/** PFR-TPL1 — the last of the two same-class debts PR #142 named, and the same cure the four
 *  slices before it applied: every answer is RETURNED, because a sentence THROWN from a server
 *  action is replaced in a production build by Next's generic page text plus a `digest`.
 *
 *  NOTHING ABOUT WHAT THIS DELETES CHANGES. Same table, same single `eq("id", id)`, same
 *  `select("id")` so the row count is still the proof, same one revalidate target. RLS is still
 *  the only thing deciding whose template this is — the action adds no filter of its own and takes
 *  none away. Only the REPORT is different, plus two wrappers the file already owns:
 *  `safeActionContext` turns a signed-out session into a decision instead of a throw, and
 *  `safeRevalidate` stops a failed list refresh from reporting a completed deletion as a failure.
 *
 *  The DELETE can be refused by the database for a reason no sentence in this app had ever
 *  authored: 0049's `quotation.template_id` reference has no `on delete cascade`, so a template
 *  that has been used raises SQLSTATE 23503. `deleteTemplateFailure` reads that CODE — never the
 *  message, which names the constraint and the table. */
export async function deleteTemplate(id: string): Promise<DeleteTemplateOutcome> {
  const ctx = await safeActionContext();
  if (!ctx) return templateDeleteRefused(TEMPLATE_NOT_PERMITTED);
  const { supabase } = ctx;
  const { data, error } = await supabase.from("program_template").delete().eq("id", id).select("id");
  if (error) return deleteTemplateFailure(error);
  // Zero rows from a SUCCESSFUL delete means the row is already gone or RLS hides it — a decision,
  // and the one case that must never be reported as a deletion.
  if (!data?.length) return templateDeleteRefused(TEMPLATE_ALREADY_GONE);
  safeRevalidate("/templates");
  return templateDeleted();
}

/** PFR-RS1 — every answer is RETURNED, the same cure PFR-AH4 applied to the two quotation-list
 *  mutations. PR #142 named this action as the debt it left behind, and the shape of that debt was
 *  identical: four throws, two of them bare `error.message` and one the developer sentence
 *  `Invalid reservation transition ${from} → ${to}` carrying the DATABASE spelling of two statuses
 *  onto a screen that renders every other status through RESERVATION_LABEL. In a production build
 *  Next replaced all four with its generic page text plus a `digest`.
 *
 *  NOTHING ABOUT WHAT THIS WRITES CHANGES. Same guard, same arguments, same order, same patch,
 *  same single revalidate target. Only the report is different — and `safeRevalidate` keeps a
 *  failed list refresh from reporting a committed status change as a failure. */
export async function setReservationStatus(id: string, to: ReservationStatus): Promise<ReservationWriteOutcome> {
  const ctx = await safeActionContext();
  if (!ctx) return reservationRefused(RESERVATION_NOT_PERMITTED);
  const { supabase } = ctx;
  const { data: cur, error: e1 } = await supabase.from("reservation").select("status").eq("id", id).single();
  // A READ cannot have written anything, so this may safely promise nothing changed — and it must
  // not echo the driver's sentence, which is where the raw PostgREST text was coming from.
  if (e1 || !cur) return reservationRefused(RESERVATION_READ_FAILED);
  const from = cur.status as ReservationStatus;
  // Unchanged: re-selecting the status a reservation already has is a no-op, not a failure.
  if (from === to) return reservationSaved();
  // The state machine's refusal, in the operator's own vocabulary. A DRAFT gets its own sentence:
  // R_NEXT gives it only `cancelled`, because finalizing goes through finalizeDirectReservation
  // and never a bare status button — so telling anyone to move it from this list would send them
  // hunting for a control that does not exist.
  if (!isValidReservationTransition(from, to)) return reservationRefused(reservationTransitionRefusedText(from, to));
  const { data, error } = await supabase.from("reservation")
    .update({ status: to, updated_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error) return reservationWriteFailure(error);
  // Zero rows from a SUCCESSFUL update means the row is gone or RLS hides it — a decision.
  if (!data?.length) return reservationRefused(RESERVATION_NOT_FOUND);
  safeRevalidate("/reservations");
  return reservationSaved();
}
