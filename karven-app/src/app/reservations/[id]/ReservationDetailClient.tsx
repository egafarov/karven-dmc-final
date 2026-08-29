"use client";

import { useState, useRef, useTransition, type ReactNode, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { tourStarted } from "@/lib/reservation/phase";
import { sumCostUSD, reservationPL, supplierBalances, apByOffice, type FxTable } from "@/lib/reservation/pl";
// MONEYCURR-04 — every USD cell on this screen is now a TRANSLATED figure, and a row this screen
// cannot value says so in words instead of printing a number that is not dollars.
import {
  EMPTY_USD_TOTAL, mergeUsdTotals, rowUSD, untranslatedNote, untranslatedWarning, usdTotal,
  type UntranslatedBucket, type UsdTotal,
} from "@/lib/money/usdTotals";
import { releaseCountdown } from "@/lib/reservation/option";
import { HOLD_DEADLINE_HEADING, holdAlertVocabulary, holdAlertText, holdDeadlineActionable } from "@/lib/reservation/holdAlerts";
import { holdsSummary, holdIsActive, deriveOptionRelease } from "@/lib/reservation/holds";
import { draftedNotYetVisible, holdsDraftPendingText } from "@/lib/reservation/holdsDraftPending";
// DFB-DIRECT-02 — whether `Draft from booking` may be offered at all, and what the empty holds
// row says when it may not. One decision, read by the button and by the sentence, so the two
// cannot invite the operator to press something that is not there.
import { canOfferDraftFromBooking, holdsEmptyStateText } from "@/lib/reservation/holdsDraftOffer";
import { draftHoldsMessage, draftHoldsSeededCount } from "@/lib/reservation/draftHoldsResult";
// A-008 COST-01 — the total guard joins the translator. An action that stops answering, or answers
// with a shape this screen does not recognise, must degrade to amber rather than be read as one of
// the four decisions: on a money screen a confident sentence about rows that may or may not exist
// is the expensive mistake.
import { draftCostLinesMessage, isDraftCostLinesResult } from "@/lib/reservation/draftCostLinesResult";
// DR-B — the cost table follows the server again. See lib/reservation/costLineSync.ts for why it
// is a MERGE and not a plain re-seed (the freeze was also what protected unsaved typed amounts).
import { costRowsSignature, mergeCostLines, costRowDirtyFields } from "@/lib/reservation/costLineSync";
// COST-DIALOG-01 — the authored words for the two questions the cost sheet has to ask. The module
// holds the sentences and the one validation rule; this file holds the dialogs that say them.
import {
  DELETE_COST_LINE_TITLE, deleteCostLineQuestion, DELETE_COST_LINE_BODY,
  DELETE_COST_LINE_CONFIRM, DELETE_COST_LINE_CANCEL,
  CORRECTION_REASON_TITLE, correctionReasonQuestion, CORRECTION_REASON_HINT,
  CORRECTION_REASON_SUBMIT, CORRECTION_REASON_CANCEL, CORRECTION_REASON_CANCELLED,
  correctionReasonRefusal, correctionReasonValue,
} from "@/lib/reservation/costLineDialogs";
import { canHoldAction, stayDatesInverted, STAY_DATES_INVERTED, STAY_DATES_INVERTED_HINT } from "@/lib/reservation/holdGuards";
// S3e-3 — every operator-facing word for a hold (room type, status, per-hold clock, partial
// release) lives in one pure module, so this screen and its tests read the same vocabulary.
import { HOLD_ROOM_TYPE_OPTIONS, HOLD_DEFAULT_ROOM_TYPE, holdRoomTypeLabel, holdRoomTypeValue, holdStatusLabel, holdStatusTone, holdDeadlineStatus, holdRoomsCaption, holdBinds, readRoomsInput } from "@/lib/reservation/holdDisplay";
import { optionalEcon, optionalsTotals } from "@/lib/reservation/optionals";
import { pickCatalogOptional, pickLandmark, noteWithWarnings, type CatalogOptional, type CatalogOptionalCost, type CatalogLandmark, type PickResult } from "@/lib/reservation/optionalPick";
// Country on a catalogue row is ORDERING ONLY - this module states that as its invariant and
// deliberately provides no hard filter, so a cross-border optional stays selectable.
import { sortByCountryRelevance, resolveCatalogCountryCode, catalogCountryLabel } from "@/lib/catalog/countryScope";
import { blackoutPlace, type Blackout } from "@/lib/blackout";
import { formatDMYRange } from "@/lib/format/date";
import { lineRecon, reconcileBySupplier, reconTotals, REASON_LABEL, VARIANCE_REASONS } from "@/lib/reservation/costsheet";
import { guideBalances } from "@/lib/reservation/guidecash";
import { settlement, type Segment as CoSeg } from "@/lib/reservation/segments";
import { createDefaultCostLines, addCostLine, updateCostLine, deleteCostLine, setOptionReleaseDate, addCommission, updateCommission, deleteCommission } from "../costActions";
import { asRefusal, classifySaveError, refusalMessage, type SaveOutcome } from "@/lib/ui/saveOutcome";
// COST-EMPTY-01 — the SAME rule the server enforces, not a second copy of it. See costWriteOutcome.
import { costLineShapeRefusal } from "@/lib/reservation/costWriteOutcome";
import { createDefaultHolds, addHold, updateHold, deleteHold, releaseHold, cancelHold } from "../holdActions";
import { type HoldWriteOutcome, isHoldWriteOutcome } from "@/lib/reservation/holdOutcome";
import {
  CELL_STATE_SPOKEN, CELL_STATE_TEXT, cellKey, cellState, clearCell, holdOutcomeState,
  isSaveKey, isTabKey, markCell, restoresServerValue, saveOutcomeState,
  type RowSaveMap, type RowSaveState,
} from "@/lib/reservation/rowSaveState";
import { TAB_STOP_SELECTOR, nextTabStop } from "@/lib/ui/tabStop";
import { stayLabel, stayNights, sortHoldsByStay, currentStayValue, STAY_UNKNOWN } from "@/lib/reservation/holdStay";
import { addOptional, updateOptional, deleteOptional } from "../optionalActions";
import { addGuideCash, updateGuideCash, deleteGuideCash } from "../guideCashActions";
import { addSegment, updateSegment, deleteSegment } from "../segmentActions";
import { setReservationBrand } from "../../settings/brandActions";
import { inp } from "@/components/ui";
import PageHeader from "@/components/nav/PageHeader";
import { addSupplierPayment, voidReservationPayment } from "../paymentActions";
import { addTraveler, updateTraveler, deleteTraveler } from "../travelerActions";
import { generateDaysFromSnapshot, addDay, updateDay, deleteDay } from "../dayActions";
import { DAY_PLAN_UNCONFIRMED } from "@/lib/reservation/dayPlanSpan";
import { roomingList } from "@/lib/reservation/rooming";
import NotesActivity, { type NoteRow, type AuditRow } from "./NotesActivity";
import ReservationHeader, { type HeaderData } from "./ReservationHeader";
import TruthPanel, { type TruthData } from "./TruthPanel";
import PaymentScheduleCard from "./PaymentScheduleCard";
import SupplierAssignmentPanelConnected from "./SupplierAssignmentPanel.connected";
import type { SupplierPanelData } from "./supplierAssignmentPanelModel";
import type { TierOption } from "@/lib/reservation/truth";

type Comm = { id: string; source: string; description: string; amount: number; currency: string; status: string };
type Day = { id: string; day_no: number; day_date: string | null; title: string | null; summary: string | null; hotel: string | null; guide: string | null; transport: string | null; meals: string | null; notes: string | null };

// CC-26 — the amber sentences for a cost-line / commission save whose answer never came back.
//
// SEVERAL of them, not one, and the reason is that "check the row" is only true for an EDIT. After
// an ADD there is no row yet — the operator must scan the table for a duplicate. After a DELETE the
// row should be GONE, so telling them to look at it points at the opposite of the truth. One
// sentence covering all of them would be wrong on most.
//
// They say "RELOAD THE PAGE", not "refresh", and DR-B leaves that alone on purpose. It was written
// when the cost table was frozen at mount; DR-B unfroze it, so the table now follows a successful
// refresh. But these sentences are for the case where NO ANSWER CAME BACK — and a lost answer means
// the refresh that rides in the same `finally` may equally have died. "Reload" is still the only
// instruction that can actually settle the question, so amber keeps saying it.
//
// Each one ends with the CONSEQUENCE, like its siblings in lib/ui/saveOutcome.ts. That clause is
// the whole value of amber: "try again" without it is how the duplicate gets created. They live
// here rather than in that module only because CC-26 is scoped not to change it — consolidating
// them beside the service-line and quotation sentences is a worthwhile follow-up.

// Each names the BUTTON the operator would actually press next. "Press Add again" under a button
// labelled "Draft from quotation" sends them to the OTHER button on the same screen — the one that
// creates a stray line. A duplicated commission inflates INCOME, not cost, so a cost-worded warning
// makes the operator check a total that is correctly unchanged and conclude nothing duplicated. The
// word "hold" is avoided throughout: on this screen a hold is a block of hotel rooms.
//
// Each also names the table PRINTED ON THE SCREEN ("Supplier cost lines", "Commissions"), never a
// "cost table" that appears nowhere; and the object is always a COST LINE, never a bare "line" —
// on this screen a "service line" is a different thing the operator is told elsewhere not to touch.
// The instruction that can lose typed work comes FIRST, because under time pressure only the first
// and last clause get read.

/** DR-B — the table DOES update now, so the old sentence ("does not update by itself — reload the
 *  page to see it") became a lie in the other direction, and a false instruction on a money screen
 *  is not better for pointing the safe way. What survives from CC-26 is the part that was never
 *  about the freeze: `router.refresh()` reports nothing back, so a refresh can still fail on its
 *  own leg and leave a green line above a table that did not move — the false CONFIRMATION half of
 *  W3-004. The sentence therefore states what the screen now does, and names the safe move if it
 *  did not: RELOAD, never press the button again. It is the cost-table twin of
 *  SAVED_BUT_VERIFY_LIST, which the direct-services panel beside it already prints under every
 *  save; the wording differs only because it must name this table and this screen's buttons. */
export const COST_TABLE_VERIFY =
  "The Supplier cost lines table above updates by itself — if it does not show this, reload the page rather than pressing the button again.";

/** DR-B — the same guarantee-plus-escape-hatch for the hold row, in the hold block's own words.
 *  The Confirmed box is drawn from the SERVER's `h.confirmed`, so it can only ever show what the
 *  record says — it cannot be left ticked by a save that did not land. What it cannot do is prove
 *  the refresh arrived, so the sentence points at the row and names the safe move. "Held" is the
 *  word printed in the Status column for a confirmed hold, so the operator is told to look for the
 *  thing they will actually see. */
export const HOLD_ROW_VERIFY =
  "If the hold row above does not show it, reload the page rather than ticking the box again.";

/** HHR-01 — what the release-date cell says instead of being a date box nobody can use.
 *  Moving a release deadline is `extend` in the hold matrix (Supervisor and above); a role without
 *  it got a disabled input, which is a control that accepts the click and then does nothing at all
 *  — the one genuinely silent no-op on this row. Short, because it sits in a table column. */
export const HOLD_RELEASE_READ_ONLY = "Supervisor or above can move this date.";
/** …and the reason a CLOSED row (released or cancelled) shows the date as a fact, not a field. */
export const HOLD_RELEASE_CLOSED = "This hold is closed — its date is kept as a record.";

/** EDIT of a cost line (amount, description, office, variance reason). */
export const UNCONFIRMED_COST_LINE =
  "Write down anything you typed but did not save. The save may have completed — the screen may not show what was saved. Reload the page and check the cost line in the Supplier cost lines table before you save it again.";

/** SAVE of a NEW cost line — and COST-EMPTY-01 inverted what this sentence has to say.
 *
 *  It used to belong to `+ Add cost line`, which INSERTED `$0.00 New cost` on the first press. A
 *  duplicate of that row could not move the total, so the sentence was written to warn about "a
 *  stray empty line" and was forbidden from claiming the cost was added twice — claiming it would
 *  have sent the operator to a number guaranteed not to move.
 *
 *  `+ Add cost line` writes nothing now. It opens a draft row in the browser, and the write is
 *  the SAVE on that row, carrying the operator's own figure. A duplicate therefore DOES move the
 *  total, and the warning that used to be false here is the only true one. The sentence names the
 *  control that writes (Save on the new line), not the one that opened it. */
export const UNCONFIRMED_COST_LINE_ADD =
  "Write down the amount you typed. The save may have completed — the cost line may already be on the reservation. Reload the page and check the Supplier cost lines table before you press Save on the new line again, or the cost is added twice.";

/** COST-OFFICE-01 — SAID AFTER AN INLINE SINGLE-FIELD SAVE THAT LEFT OTHER EDITS BEHIND.
 *
 *  The Office and Variance-reason dropdowns save ONE field and refresh. Since COST-OFFICE-01 the
 *  operator's unsaved description or amount on that row SURVIVES the refresh — but survival on
 *  screen is not storage, and the operator has just been shown a success message. Without this
 *  sentence they would reasonably read "Office saved" as "the line is saved", navigate away, and
 *  lose the typing the merge went to the trouble of keeping.
 *
 *  It is appended ONLY when something else on that row really is dirty. A warning printed after
 *  every office change is a warning operators stop reading, and then it is worth nothing on the
 *  day it is true. */
export const COST_LINE_OTHER_EDITS_UNSAVED =
  "Your other changes on that line are still unsaved — press save on the row to store them.";

/** DRAFT FROM QUOTATION — names its own button. It does NOT claim a retry costs money:
 *  createDefaultCostLines is idempotent and fails closed, so a second press is safe. */
export const UNCONFIRMED_COST_DRAFT =
  "The draft may have completed — the cost lines may already be on the reservation. Reload the page and look at the Supplier cost lines table before you press Draft from quotation again.";

/** ADD of a commission — INCOME, not cost. Saying "the total cost becomes wrong" would send the
 *  operator to a total that is correctly unchanged, and they would add the duplicate. The typed
 *  figures are the only money on this form, and a reload destroys them, so that warning leads. */
export const UNCONFIRMED_COMMISSION_ADD =
  "Write down the amount you typed. The save may have completed — the commission may already be on the reservation. Reload the page and check the Commissions table before you press + Add commission again, or the income is added twice.";

/** EDIT of a commission status. The Commissions table renders from a server prop, so it DOES
 *  refresh — but the value the operator is looking at may still not be the stored one. */
export const UNCONFIRMED_COMMISSION_EDIT =
  "The save may have completed — the status on screen may not be the status that was saved. Reload the page and check the Commissions table before you change it again.";

/** DELETE of a cost line. The deleted row STAYS on screen until a reload (client state), so the
 *  operator who presses ✕ again gets a zero-row refusal on a delete that already succeeded. */
export const UNCONFIRMED_COST_LINE_DELETE =
  "The delete may have completed — the cost line may already be gone, but it stays on screen until you reload. Reload the page and check the Supplier cost lines table before you press that row's Remove button again, or you may delete the wrong cost line.";

/** DELETE of a commission — its own sentence: a different table, and one that DOES refresh. */
export const UNCONFIRMED_COMMISSION_DELETE =
  "The delete may have completed — the commission may already be gone. Reload the page and check the Commissions table before you press that row's Remove button again, or you may delete the wrong one.";

/** Appended to a REFUSAL on the two controls whose on-screen value CANNOT be put back.
 *
 *  A refused inline edit leaves the operator looking at the value they typed while the database
 *  still holds the old one — and red says "nothing was written", which they read as being about the
 *  DATABASE, not about the box in front of them. On a cost amount or a commission status that is
 *  how a figure nobody ever saved gets read back off a money screen an hour later and copied into
 *  a supplier statement.
 *
 *  It is NOT added to the office and variance-reason selects: those revert themselves on a refusal
 *  (see the `res === "refused"` callbacks below), so telling their operator the screen is stale
 *  would be false. Nor to add/draft/delete, where there is no edited-in-place value to be stale.
 *
 *  Why the two edit paths cannot simply revert like the selects do: the cost-line fields are free
 *  text in `lines`, and putting a value back mid-typing fights the operator's cursor; the
 *  commission status select is UNCONTROLLED (`defaultValue`), so nothing this screen can set will
 *  move it. Re-seeding `lines` from props — the separate slice already named above — would let both
 *  revert properly and make this sentence unnecessary. */
/** D1-A - the OPTIONAL TOURS block joins the CC-26 vocabulary. Three sentences, not one, for the
 *  same reason the cost sheet needed three: what the operator should go and look at differs per
 *  action, and "check the row" is false after an add (there is no row yet) or after a remove.
 *
 *  Why this block needed it at all: it used `wrap`, the HOLD wrapper, which reads any unrecognised
 *  error as a hard failure because the hold server can still say "it landed, but". optionalActions
 *  says no such thing - it either answers or it does not - so a lost answer was shown in red as
 *  "it failed", and the operator pressed Add again. An optional feeds the operational P&L, so the
 *  second row does not just look wrong, it moves the profit.
 *
 *  Unlike the cost table, this table renders straight from the server props, so a refresh really
 *  does put it right; the sentences say "reload" only where reloading is what actually helps. */
export const UNCONFIRMED_OPTIONAL_ADD =
  "The optional may already be saved. Reload the page and look at the Optional tours & extras table before you add it again, or the same optional may be counted twice in the profit.";

/** EDIT of one field. The row's inputs are uncontrolled, so a refresh does NOT put the box back to
 *  the stored value - the operator keeps looking at what they typed, saved or not. */
export const UNCONFIRMED_OPTIONAL_EDIT =
  "The change may already be saved, and the value in the box may not be the saved one. Reload the page and check the Optional tours & extras table before you change it again.";

/** REMOVE. This table does refresh from the server, so the row really does go - which is exactly
 *  why the sentence must not repeat the cost sheet's "it stays on screen until you reload". */
export const UNCONFIRMED_OPTIONAL_DELETE =
  "The optional may already be removed. Reload the page and check the Optional tours & extras table before you press Remove again, or you may remove a different one.";

export const REFUSED_SCREEN_VALUE_STALE =
  "The value on screen was not saved — reload the page to see the saved value.";

/* ── A-008 SLICE 1 — the two money adds that were still on the red wrapper ─────────────────────
 *
 * `payment` and `guide_cash` have NO unique constraint and no idempotent probe, and both add
 * buttons ran through `wrap`, which paints any failure red. A lost answer therefore said "it
 * failed" beside a form that still held every typed value — and the operator's next move creates
 * the second row. These sentences are what the money wrapper shows instead.
 *
 * Each one obeys the same three rules as its siblings above: it does NOT say the row was created,
 * it does NOT say nothing was written, and it does NOT say "try again". It names the list to look
 * at and the consequence of pressing again, because "go and check" is only useful when it says
 * what at. */

/** The sharpest of the three: a duplicated supplier payment is real money paid twice on paper. */
export const UNCONFIRMED_SUPPLIER_PAYMENT =
  "Write down the amount you typed. The payment may already be recorded on this reservation. Reload the page and check the Supplier payments table before you press Record again, or the same payment may be counted twice.";

/** Guide cash is a float the guide is accountable for, so a doubled row misstates what they hold. */
export const UNCONFIRMED_GUIDE_CASH =
  "Write down the amount you typed. The cash entry may already be on this reservation. Reload the page and check the Guide cash table before you add it again, or the same entry may be counted twice.";

type Reservation = { id: string; code: string; title: string; partner_name: string | null; market: string; status: string; start_date: string | null; end_date: string | null; option_release_date: string | null; brand_id: string | null; office_id: string;
  // S1 / LEG-002..004 (0070): immutable payment-policy snapshot + independent return-home date
  payment_term_code: string | null; payment_method: string | null; prepayment_days_before_arrival: number | null; credit_days: number | null; return_home_date: string | null };
type BrandOpt = { id: string; name: string };
type Cost = { id: string; supplier_id: string | null; office_id: string; category: string; description: string; amount: number; expected_amount: number; currency: string; status: string; cost_date: string | null; variance_reason: string | null };
/** COST-EMPTY-01 — a cost line that exists only in the browser. It is NOT a `Cost`: it has no
 *  `id` (nothing has been written, so there is nothing to identify), and `amount` is a STRING
 *  because a number input bound to a number rewrites a half-typed "1." under the operator's
 *  fingers — the same reason the Commission and Guide-cash Add forms on this screen hold theirs
 *  as strings. `expected_amount` is absent on purpose: the server sets it from `amount` for a
 *  manually added line, and a second box for it on the Add row would invite two figures where the
 *  operator has only one. */
type CostDraft = { category: string; office_id: string; description: string; amount: string; currency: string; status: string };

type SupPay = { id: string; supplier_id: string | null; office_id: string | null; amount: number; currency: string; paid_on: string; method: string | null; reference: string | null; voided: boolean };
type Trav = { id: string; full_name: string | null; kind: string; room_no: string | null; room_type: string | null; nationality: string | null };
// 0078 added the lifecycle and room-type columns; they arrive through the page's select("*").
// Optional so legacy rows (and any caller that has not been widened yet) still type-check.
// DR-1 — check_in / check_out join the type. 0078 added the columns, addHold writes them and
// updateHold patches them, and the page has always fetched them through select("*") — they were
// simply never typed here, so nothing could render them.
type Hold = { id: string; hotel_name: string; rooms: number; release_date: string | null; confirmed: boolean; note: string | null; status?: string | null; rooms_released?: number | null; room_type?: string | null; check_in?: string | null; check_out?: string | null; created_at?: string | null };
type Optional = { id: string; name: string; channel: string; price_pp: number; cost_pp: number; currency: string; min_pax: number; pax: number; guide_pct: number; tl_pct: number; note: string | null };
type GCash = { id: string; guide_name: string; kind: string; amount: number; currency: string; spent_on: string | null; note: string | null };
type RSeg = { id: string; office_id: string; country: string | null; label: string; segment_sell: number; currency: string; is_lead: boolean };
type OfficeOpt = { id: string; code: string; name: string };

const CATS = ["hotel", "transport", "restaurant", "guide", "entrance", "penalty", "other"];
const STATUSES = ["pending", "confirmed", "cancelled"];

export default function ReservationDetailClient(props: { reservation: Reservation; header?: HeaderData; truth?: TruthData; tierOptions?: TierOption[]; costs: Cost[]; supplierPayments: SupPay[]; supplierNames: Record<string, string>; travelers: Trav[]; commissions: Comm[]; days: Day[]; fx: FxTable; revenueUSD: number; revenueSource: string;
  /** REVTIER01 — true when the tier agreed at conversion cannot be resolved in the quotation.
   *  The card then prints no revenue figure and no profit, because both would be invented. */
  revenueUnavailable?: boolean;
  /** MONEYCURR-04 — true when the revenue figure is missing because its currency has no rate,
   *  rather than because the agreed tier could not be resolved. Two causes, two sentences. */
  revenueUntranslated?: boolean;
  /** What the SERVER could not translate on this reservation (the invoice total and the client
   *  payments behind the AR figures). Merged into the P&L gap so one warning covers the screen. */
  serverMoneyGap?: { buckets: UntranslatedBucket[]; untranslatedRows: number; complete: boolean };
  /** REVTIER02 — true when the figure IS shown but is the historical largest-tier estimate,
   *  because no tier was recorded at conversion. The profit built on it is labelled as such. */
  revenueEstimated?: boolean;
  moneyEditable?: boolean; holds?: Hold[];
  /** DFB-DIRECT-02 — does the frozen booking snapshot name a hotel the seeder could draft?
   *  Computed once on the server (the snapshot never reaches this component). REQUIRED, not
   *  optional: an optional flag would default to one answer for every screen that forgot to
   *  pass it, and either default is wrong for half the reservations in the system. */
  bookingNamesHotel: boolean;
  optionals?: Optional[]; guideCash?: GCash[]; optionalCatalog?: CatalogOptional[]; optionalCatalogCosts?: CatalogOptionalCost[]; landmarks?: CatalogLandmark[]; activeCountryCode?: string | null; catalogUnavailable?: boolean; brands?: BrandOpt[]; blackouts?: Blackout[]; offices?: OfficeOpt[]; segments?: RSeg[]; showProfit?: boolean; notes?: NoteRow[]; audit?: AuditRow[]; canSeeAudit?: boolean; canDeleteAny?: boolean; amf?: boolean; role?: string; supplierAssignment?: SupplierPanelData;
  // PR-2 (direct reservations): server-rendered Services panel slot. Provided ONLY for direct
  // reservations (quotation_id NULL); quote-based pages pass nothing and render exactly as before.
  directServices?: ReactNode;
  // cost rows OWNED by service lines (two-writer contract): tagged in the cost sheet; the
  // hard delete is blocked in the UI because the FK (ON DELETE RESTRICT) refuses it anyway.
  linkedCostLineIds?: string[];
  // Direct DRAFT lifecycle bar (finalize / discard) — provided ONLY for direct drafts;
  // quote-based reservations pass nothing and render exactly as before.
  directDraftBar?: ReactNode;
  // S3e-5 — advisory rooming-vs-holds panel (server-rendered; display only, no actions).
  roomingAdvisory?: ReactNode;
  /** The operational day in Baku, computed ONCE on the server for this request. Required, not
   *  optional: a default would silently reintroduce the client-side clock this prop exists to
   *  remove, and the mismatch it causes is invisible until a badge changes under an operator. */
  today: string }) {
  const router = useRouter();
  const r = props.reservation;
  const lock = props.moneyEditable === false; // tour started → only Master/Admin may edit prices/costs
  const amf = props.amf === true; // B2.3.4.2 — Admin/Master/Finance: payment void + guide-cash delete (D4/D5)
  const showProfit = props.showProfit === true; // fail-closed — a missing prop hides profit, never shows it (profit/margin: Admin/Master/Finance only)
  const linkedCost = new Set(props.linkedCostLineIds ?? []); // service-line-owned cost rows (direct reservations)
  // After the tour starts, financial corrections by privileged roles require a reason (recorded in
  // audit_log.reason). Asked once per session and reused, so edits aren't interrupted repeatedly.
  //
  // COST-DIALOG-01 — THIS FUNCTION NO LONGER ASKS. It used to open `window.prompt` on the spot,
  // which is why it could be called from inside an already-running write: a native prompt is
  // synchronous, so the reason arrived before the request did. An in-page dialog cannot be, so the
  // asking moved OUT of here and in front of the write, into `withCorrectionReason` below.
  //
  // What is left is the cache and nothing else: a pure read that answers "what reason has this
  // session already given?". Its signature is unchanged on purpose — every existing call site still
  // passes `correctionReason()` to its action exactly as before, and by the time any of them runs,
  // the gate has already made sure the answer is there.
  const started = tourStarted(r.status, r.start_date, props.today);
  const correctionReasonRef = useRef<string | null>(null);
  function correctionReason(): string | undefined {
    if (!started) return undefined;
    return correctionReasonRef.current ?? undefined;
  }
  /** Does this write have to stop and ask first? Only after the tour has started, and only until
   *  the session has given a reason once. */
  function needsCorrectionReason(): boolean {
    return started && !correctionReasonRef.current;
  }
  const [lines, setLines] = useState<Cost[]>(() => props.costs.map((c) => ({ ...c, amount: Number(c.amount), expected_amount: Number(c.expected_amount) })));
  // DR-B — …and now it FOLLOWS the server, which it did not before.
  //
  // `costSeed` is the last thing the server told us. Comparing its signature with the incoming one
  // answers "has the record changed since we looked?" without an effect and without a wasted
  // frame — React's documented "adjust state during render" pattern, the same one `optDate`
  // fifteen lines up already uses for the stored deadline. An effect would paint the stale table
  // first, which on a money screen is exactly the false picture this slice exists to remove.
  //
  // `mergeCostLines` keeps a locally-typed amount on any row the server has NOT moved, so the
  // refresh that runs in `wrap`'s `finally` after EVERY action on this screen can no longer wipe
  // an edit in progress. The loop terminates because `setCostSeed(incoming)` makes the next
  // render's signatures equal.
  const [costSeed, setCostSeed] = useState<Cost[]>(() => props.costs.map((c) => ({ ...c, amount: Number(c.amount), expected_amount: Number(c.expected_amount) })));
  const incomingCosts = props.costs.map((c) => ({ ...c, amount: Number(c.amount), expected_amount: Number(c.expected_amount) }));
  if (costRowsSignature(costSeed) !== costRowsSignature(incomingCosts)) {
    setCostSeed(incomingCosts);
    setLines((current) => mergeCostLines(costSeed, current, incomingCosts));
  }
  // DR-B — `busy` is now TWO facts, and the second one is the whole point.
  //
  // `saving` is "the server action is in flight". It used to be the only one, and it cleared in
  // `finally` — beside a `router.refresh()` that returns void and is therefore never waited for.
  // The controls re-enabled the instant the action resolved, while the refreshed table was still
  // on its way, so `+ Add cost line` was clickable again above a table that still showed the old
  // rows. That is the double-click that produced the stray empty line.
  //
  // `refreshing` closes that window: `startRefresh` wraps the refresh in a transition, so React
  // reports it pending until the new server render actually commits. Every existing
  // `disabled={busy …}` on this screen therefore now also covers the refresh, with no change at
  // any of those call sites — `busy` stayed a boolean and only its definition moved.
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const busy = saving || refreshing;
  const [msg, setMsg] = useState<string | null>(null);
  // Successes and refusals shared one neutral grey box, so "Finance may not change hotel holds."
  // looked exactly like "Generated 7-day skeleton." A refusal has to READ as a refusal.
  const [msgErr, setMsgErr] = useState(false);
  // …and a THIRD tone, because two are not enough. Server actions are not transactional, so a
  // recompute failure arrives as a THROWN error even though the hold itself already COMMITTED.
  // In a two-tone world that landed in the red ⛔ refusal box — beside a form still holding the
  // values — which reads as "rejected, try again" and produces exactly the duplicate row the
  // server's own message was written to prevent. Saved-but-incomplete is amber, never red.
  const [msgWarn, setMsgWarn] = useState(false);

  /* ── COST-DIALOG-01 — the in-page dialogs: state, focus, and the gate ─────────────────────────
   *
   * Declared HERE — after `setMsg`, which cancelling now uses, and long before the segment editor,
   * which is the earliest caller. The delete dialog's own runner stays beside the cost table
   * because it needs `wrapMoney`, which is declared further down. */
  const [deleteDialog, setDeleteDialog] = useState<{ id: string; what: string } | null>(null);
  /** `revert` is OPTIONAL, and the addendum turns on that being visible. A call site that can put
   *  its control back supplies one; the uncontrolled commission select and the free-text segment
   *  fields cannot and supply nothing. Cancelling has to say something different in those two
   *  cases, so "was a revert supplied?" has to be a fact this state can answer. */
  const [reasonDialog, setReasonDialog] = useState<{ what: string; run: () => void; revert?: () => void } | null>(null);
  const [reasonText, setReasonText] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  /** The control that opened whichever dialog is showing, so focus can go back where it came from.
   *  A keyboard operator who cancels must land on the ✕ or the select they pressed, not at the top
   *  of a 2000-line page. */
  const dialogOpenerRef = useRef<HTMLElement | null>(null);
  const rememberOpener = () => {
    dialogOpenerRef.current = typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
  };
  /** Hand focus back. If the opener is gone — which is exactly what a successful delete does to the
   *  ✕ that opened the dialog — fall back to the heading of the table the operator was working in,
   *  which is focusable for this one purpose and adds no tab stop. */
  const restoreOpenerFocus = () => {
    const el = dialogOpenerRef.current;
    dialogOpenerRef.current = null;
    if (typeof document === "undefined") return;
    if (el && typeof el.focus === "function" && document.contains(el)) { el.focus(); return; }
    const fallback = document.getElementById("supplier-cost-lines-heading");
    if (fallback) fallback.focus();
  };
  /** A minimal, local focus trap. `aria-modal` tells a screen reader the rest of the page is inert;
   *  it does not stop Tab. Without this a keyboard operator tabs straight out of a dialog and onto
   *  the live money controls behind it, with a pending write still stashed and invisible. */
  const trapDialogTab = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const root = e.currentTarget;
    const items = Array.from(root.querySelectorAll<HTMLElement>(
      'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    ));
    if (items.length === 0) { e.preventDefault(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    const active = typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
    // COST-ESC-01 — THE ROOT ITSELF COUNTS AS OUTSIDE. A backdrop click now parks focus on the
    // backdrop (see the dialogs at the bottom of this file), and the backdrop is a legal `root`
    // for this trap. `root.contains(active)` is then TRUE while `active` is not one of the ring's
    // stops at all, so the arithmetic below would read "somewhere in the middle" and let the
    // browser move — forwards into the card, which is harmless, but BACKWARDS onto the live money
    // controls behind the dialog, which is the thing this trap exists to prevent. Stated as its
    // own clause because `contains` answers a different question and cannot be made to answer
    // this one. Dead when the trap runs from a dialog CARD: a card is not focusable.
    const outside = !active || active === root || !root.contains(active);
    if (e.shiftKey ? (outside || active === first) : (outside || active === last)) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  };
  /** THE GATE. Asks BEFORE the write instead of during it, which is the whole reason an in-page
   *  reason dialog can exist at all: it cannot answer synchronously the way `prompt` did.
   *
   *  `run` is the original intended change, untouched and unre-derived — the same closure that
   *  would have run had no reason been needed, so submitting cannot send a different edit from the
   *  one the operator made.
   *
   *  ADDENDUM — A SECOND PENDING CHANGE IS REFUSED, NOT QUEUED AND NOT SWAPPED IN. Overwriting
   *  `reasonDialog` would silently drop the first `run` AND its `revert`, leaving one control
   *  showing a value nobody will ever write and no record that it was ever attempted. The focus
   *  trap makes this unreachable by keyboard and the backdrop makes it unreachable by mouse; this
   *  is the third lock, and it is the one that holds if either of those is ever changed. The new
   *  attempt reverts its own control and the FIRST dialog stays exactly as it was. */
  const withCorrectionReason = (what: string, run: () => void, revert?: () => void) => {
    if (!needsCorrectionReason()) { run(); return; }
    if (reasonDialog) { revert?.(); return; }
    rememberOpener();
    setReasonText("");
    setReasonError(null);
    setReasonDialog({ what, run, revert });
  };
  /** Cancel writes NOTHING. There is no action call in here, and — deliberately — not so much as
   *  the word for one: the stashed change is dropped by closing the dialog, never invoked, aliased,
   *  extracted or reached through a bracket. A guard pins that this function contains no `run` at
   *  all, because `d.run()`, `d?.run()`, `d?.["run"]()` and `const g = d?.run; g?.call(d)` are the
   *  same bug wearing four spellings.
   *
   *  ADDENDUM — AND IT SAYS SO. Closing in silence was defensible only on the two selects, which
   *  snap back where the operator can see it. Everywhere else the control keeps displaying a value
   *  that was never written, so those call sites get the cost sheet's existing stale-screen
   *  sentence appended rather than a new one invented for them.
   *
   *  COST-TONE-01 — AND THE TWO OUTCOMES ARE NOT THE SAME OUTCOME, SO THEY STOP SHARING A COLOUR.
   *  Both branches used to land in the neutral box, which is the box this screen uses for "done,
   *  nothing to see". That is honest for a revertible site: the select snapped back, the screen and
   *  the record agree, and the sentence is a receipt. It is NOT honest for the other one. There the
   *  control is still displaying a number nobody stored — an uncontrolled commission select keeps
   *  the option that was picked, a segment field keeps the text that was typed — and the operator
   *  is being told, in the same grey as a success, that the screen in front of them is wrong. That
   *  is the definition of the amber box: something needs your attention before you trust this.
   *
   *  AMBER, NEVER RED, and the words do not change. Red is this screen's decided-refusal colour —
   *  it means the server said no. Nobody said no here; the operator declined to give a reason and
   *  the edit was dropped, which is a normal, chosen outcome. Painting it red would teach operators
   *  that a cancelled edit is an error, and the next real refusal would read as more of the same.
   *
   *  BOTH FLAGS ARE SET ON BOTH BRANCHES, and that is the actual fix rather than a decoration.
   *  `setMsg` alone changes the words and leaves the colour of whatever was in the box before — so
   *  cancelling right after a red refusal painted the cancel sentence RED, and cancelling right
   *  after an amber lost-answer painted it amber, both of them already, in production. Every other
   *  writer of this box goes through `wrap`, which opens by clearing both flags; cancel never
   *  touches `wrap`, so it has to clear them itself or inherit a tone that belongs to an earlier
   *  action. The tone of this box is now a statement, not a leftover.
   *
   *  The BOX ITSELF is untouched: the role/aria-live expression, the two colour classes and the
   *  glyph line are pinned verbatim by the S3e-2/S3e-3 hold guards and are not this slice's to
   *  edit. Amber's existing screen-reader word, "Not confirmed.", is reached as-is — it lands
   *  immediately before "Cancelled — no reason was given, so nothing was written.", which says
   *  exactly what happened, so the pair reads as a warning followed by its explanation. Giving the
   *  stale-screen case a word of its own would mean editing that pinned expression, and that is a
   *  slice which may edit it. */
  const cancelReasonDialog = () => {
    const d = reasonDialog;
    setReasonDialog(null);
    setReasonText("");
    setReasonError(null);
    restoreOpenerFocus();
    if (!d) return;
    if (d.revert) { d.revert(); setMsg(CORRECTION_REASON_CANCELLED); setMsgErr(false); setMsgWarn(false); return; }
    setMsg(`${CORRECTION_REASON_CANCELLED} ${REFUSED_SCREEN_VALUE_STALE}`);
    setMsgErr(false);
    setMsgWarn(true);
  };
  /** Submit. Refuses locally on an empty reason and STAYS OPEN — the thing `prompt` could not do.
   *
   *  THE ORDERING IS LOAD-BEARING and pinned by a source guard, because a mutant that moved the
   *  cache assignment below `d.run()` survived the first mutation round: `correctionReason()` reads
   *  the ref SYNCHRONOUSLY from inside `run`, so an assignment that happens afterwards arrives
   *  after the action has already been called with `undefined` — and the server refuses the edit
   *  citing a missing reason the operator just typed. Refuse, then cache, then run. */
  const submitReasonDialog = () => {
    const d = reasonDialog;
    if (!d) return;
    const bad = correctionReasonRefusal(reasonText);
    if (bad) { setReasonError(bad); return; }
    correctionReasonRef.current = correctionReasonValue(reasonText);
    setReasonDialog(null);
    setReasonText("");
    setReasonError(null);
    restoreOpenerFocus();
    d.run();
  };

  /** Lift a helper's three gap fields into the shared total shape. Declared here because the
   *  totals above the render need it too, and one converter is the point. */
  const asGapRaw = (g: { buckets: UntranslatedBucket[]; untranslatedRows: number; complete: boolean }): UsdTotal =>
    ({ usd: 0, translatedRows: 0, buckets: g.buckets, untranslatedRows: g.untranslatedRows, complete: g.complete });
  const activeLines = lines.filter((l) => l.status !== "cancelled");
  // MONEYCURR-04 — the cost total is now the TRANSLATED total, and it carries what it left out.
  const costTotal = sumCostUSD(activeLines, props.fx);
  const costUSD = costTotal.usd;
  const coWork = (props.offices?.length ?? 0) > 1;
  const apOffices = apByOffice(activeLines, props.supplierPayments, props.fx, r.office_id);
  const recon = reconcileBySupplier(lines, props.fx);
  const reconT = reconTotals(lines, props.fx);
  const activeComm = props.commissions.filter((c) => c.status !== "cancelled");
  const commTotal = sumCostUSD(activeComm as { amount: number; currency: string }[], props.fx);
  const commUSD = commTotal.usd;
  const cancelledRes = r.status === "cancelled";
  const optionals = props.optionals ?? [];
  // D1-A - the two catalogues, and what a pick could not bring across. `pickNotes` is the whole
  // point of the feature: a prefill that stays silent about a group-basis cost or a fixed
  // commission it could not convert hands the operator a margin that looks decided and is not.
  const optionalCatalog = props.optionalCatalog ?? [];
  const optionalCatalogCosts = props.optionalCatalogCosts ?? [];
  const landmarkCatalog = props.landmarks ?? [];
  const catalogueEmpty = optionalCatalog.length === 0 && landmarkCatalog.length === 0;
  // D1-A - country here LABELS and ORDERS, it never filters. sortByCountryRelevance floats the
  // booking own country to the top and leaves every other row exactly where it was, so an
  // optional in the neighbouring country is one scroll away instead of gone. `country` on these
  // two catalogues is FREE TEXT - 0077 excluded optionals/landmarks from the controlled
  // country_code - so it is resolved with the same deterministic rule the S2 backfill used, and
  // anything unrecognised resolves to null rather than to a guess.
  const withCountry = <T extends { country?: string | null }>(rows: T[]) =>
    rows.map((row) => ({ ...row, country_code: resolveCatalogCountryCode(row.country) }));
  const pickOptionals = sortByCountryRelevance(withCountry(optionalCatalog), props.activeCountryCode);
  const pickLandmarkRows = sortByCountryRelevance(withCountry(landmarkCatalog), props.activeCountryCode);
  /** "Baku, Azerbaijan" / "Baku" / "Azerbaijan" / "" - never a stray comma. Falls back to the raw
   *  free text when the country is not one the code list recognises, so nothing is hidden. */
  const placeLabel = (city?: string | null, code?: string | null, raw?: string | null) =>
    [(city ?? "").trim(), catalogCountryLabel(code) || (raw ?? "").trim()].filter(Boolean).join(", ");
  const [pickId, setPickId] = useState("");
  const [pickNotes, setPickNotes] = useState<string[]>([]);
  // Conversions that DID happen, kept apart from `pickNotes` on purpose: folding "this is fine,
  // and here is the arithmetic" into the amber warning list is how an operator learns to skim it.
  const [pickConverted, setPickConverted] = useState<string[]>([]);
  // Which optional the warnings still on screen were SAVED with. Empty while the operator is
  // still choosing; set at Add, so the warnings do not vanish at the moment they start to matter.
  const [addedFor, setAddedFor] = useState("");
  // Derived fields the OPERATOR has typed over. A pick computes Cost/pp, Guide% and TL%, but the
  // moment a human sets one of them by hand it is theirs: a later price or currency correction
  // must recompute AROUND it, never over it. Reset whenever a new pick takes charge of the row.
  const [touched, setTouched] = useState<{ cost_pp?: boolean; guide_pct?: boolean; tl_pct?: boolean }>({});
  // The catalogue's own words. Kept out of the visible form on purpose - the form has no Note box,
  // and adding one is a wider change than this slice - but shown read-only below the picker so the
  // operator sees exactly the text the save will store.
  const [pickNote, setPickNote] = useState("");
  const optTotals = optionalsTotals(optionals, props.fx);
  const optProfitUSD = cancelledRes ? 0 : optTotals.profitUSD; // optionals' net DMC profit = operational income
  // Everything the P&L card's three figures could not convert, merged once. The supplier-payment
  // total is included because it is what turns a cost into an outstanding balance on this screen.
  const supPaidTotal = usdTotal(props.supplierPayments.filter((p) => !p.voided) as { amount: number; currency: string }[], props.fx);
  const optGap: UsdTotal = cancelledRes ? EMPTY_USD_TOTAL
    : { usd: 0, translatedRows: 0, buckets: optTotals.buckets, untranslatedRows: optTotals.untranslatedRows, complete: optTotals.complete };
  const serverGap: UsdTotal = props.serverMoneyGap ? asGapRaw(props.serverMoneyGap) : EMPTY_USD_TOTAL;
  const plGap = mergeUsdTotals(costTotal, commTotal, supPaidTotal, optGap, serverGap);
  const pl = reservationPL(props.revenueUSD, costUSD, commUSD + optProfitUSD, plGap.complete);
  const usd = (x: number) => "USD " + x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  /** MONEYCURR-04 — what a USD cell says when the row has no rate. Not "$0" (a claim the line cost
   *  nothing) and not the face value (a claim it is dollars): the words for what actually happened. */
  const NOT_TRANSLATED_CELL = "Not translated";
  /** One USD cell for one row: the converted integer, or the refusal. */
  const usdCell = (amount: number, currency: string) => {
    const v = rowUSD({ amount, currency }, props.fx);
    return v === null
      ? <span className="text-amber-700" title={`No exchange rate on file for ${String(currency || "").trim().toUpperCase() || "this currency"}.`}>{NOT_TRANSLATED_CELL}</span>
      : <>{v.toLocaleString("en-US", { maximumFractionDigits: 0 })}</>;
  };
  /** Every helper on this screen reports its gap with the SAME three fields; this lifts them into
   *  the shared total shape so exactly one function decides how a gap is worded. */
  const asGap = asGapRaw;
  /** The amber line printed under a total that left money out. */
  const gapLine = (g: UsdTotal) => (g.complete ? null : (
    <span className="mt-0.5 block text-[10px] font-semibold leading-tight text-amber-700">{untranslatedNote(g)}</span>
  ));

  const supName = (k: string) => (k === "unassigned" ? "Unassigned" : props.supplierNames[k] ?? k.slice(0, 8));
  const balances = supplierBalances(activeLines, props.supplierPayments, props.fx);
  const supplierOptions = [...new Set(activeLines.map((l) => l.supplier_id).filter(Boolean))] as string[];
  // MONEYCURR-04 — was `Number(p.amount) / (props.fx[p.currency] ?? 1)`: a supplier payment in an
  // unrateable currency was reported as having settled that many DOLLARS of a supplier balance.
  const totalPaidSup = supPaidTotal.usd;

  // S3e-4 — the operational day in Baku, not the UTC day: the hold clocks and the archive
  // countdown must turn the page when Baku does, not four hours later.
  // HYDRATION: `today` arrives from the SERVER and is never recomputed here.
  //
  // This is a "use client" component, so it renders TWICE for a fresh load: once on the server
  // into the HTML, then again in the browser to hydrate. Calling the shared operational-day helper here meant
  // asking TWO DIFFERENT MACHINES' CLOCKS what day it is in Baku. The helper is correctly
  // hardened — explicit "en-CA", explicit Asia/Baku — so it is not a timezone bug; it is that the
  // two answers come from different clocks, and any disagreement (a browser clock off by enough
  // to cross Baku midnight, or a load that straddles 20:00 UTC) changes the relative-day text and
  // React reports a hydration mismatch, React #418.
  //
  // Data-dependent by construction, which is exactly what was observed: only a reservation whose
  // badges are DERIVED from `today` can mismatch. R-260723-FB4A renders a live release countdown
  // ("release overdue 1d") off this value and failed deterministically; R-260729-136D is a draft
  // with no release deadline, renders no countdown from it, and was clean on the same build.
  //
  // page.tsx already computes exactly this value for its own badges, so passing it down also makes
  // the server header and the client body agree with each other — one operational day per request
  // instead of two. It does NOT freeze: every navigation and router.refresh() is a new request.
  const today = props.today;
  // `optDate` is only a DRAFT of the stored deadline, so it must be re-seeded whenever a refresh
  // brings a different stored value. Without this it keeps whatever was there at mount: release the
  // last binding hold and the manual editor reappears showing the pre-hold date, and pressing Save
  // silently writes that stale date back over the current one. (React's documented "adjust state
  // during render" pattern — no effect, and no frame that renders the stale value.)
  const [optSeed, setOptSeed] = useState(r.option_release_date ?? "");
  const [optDate, setOptDate] = useState(r.option_release_date ?? "");
  if (optSeed !== (r.option_release_date ?? "")) {
    setOptSeed(r.option_release_date ?? "");
    setOptDate(r.option_release_date ?? "");
  }
  // S3e-4b — the deadline block is live exactly while the deadline is still ACTIONABLE: a live
  // status whose tour has not started. It is deliberately the SAME test the holds board and the
  // dashboard use, so the four surfaces cannot disagree about one reservation — an earlier draft
  // of this slice gated the block on the status alone and left its amber chips shouting on a
  // running tour while every other screen stayed silent. `deadlineVocab` decides the WORDS: only
  // a true option may say "option"; a confirmed booking speaks about the hotel's deadline instead.
  const deadlineLive = holdDeadlineActionable(r.status, r.start_date, today);
  const deadlineVocab = holdAlertVocabulary(r.status);
  const deadlineHeading = deadlineVocab === "option" ? HOLD_DEADLINE_HEADING.option : HOLD_DEADLINE_HEADING.operational;
  /** The same heading inside a sentence — every confirm dialog must name the deadline the way
   *  this reservation's own status names it, never "option" on a confirmed booking. */
  const deadlineWord = deadlineHeading.toLowerCase();
  const opt = deadlineLive ? releaseCountdown(r.option_release_date, today) : { state: "none" as const, daysLeft: null };

  // DR-1 — rendered in the order the group TRAVELS. The page already orders by check_in /
  // check_out / release_date, and this repeats the same rule client-side so the rendered order is
  // deterministic and provable in a unit test regardless of what the caller passes in.
  const holds = sortHoldsByStay(props.holds ?? []);
  const holdSum = holdsSummary(holds);
  // S3e-2 — the SAME matrix the server actions enforce (lib/reservation/holdGuards). The UI only
  // hides what the action would refuse anyway; the server remains the authority. Fail-closed: a
  // missing role prop grants nothing (the page always supplies one).
  const holdRole = props.role ?? "";
  // S3e-3 — a cancelled or archived reservation is history. Its holds are still SHOWN (they explain
  // what was blocked and what became of it) but nothing on them may be changed, whatever the role.
  // Folding the reservation state into the six flags HERE turns every control, caption and
  // confirmation below read-only from one place — and it mirrors assertReservationOpen, so the
  // screen never offers a click the server action would refuse.
  const holdsReadOnly = r.status === "cancelled" || r.status === "archived";
  const mayAddHold = canHoldAction(holdRole, "create") && !holdsReadOnly;
  const mayEditHold = canHoldAction(holdRole, "edit") && !holdsReadOnly;
  const mayExtendHold = canHoldAction(holdRole, "extend") && !holdsReadOnly;   // move a release deadline — Supervisor+
  const mayReleaseHold = canHoldAction(holdRole, "release") && !holdsReadOnly; // give the space back — Supervisor+
  const mayCancelHold = canHoldAction(holdRole, "cancel") && !holdsReadOnly;
  const mayDeleteHold = canHoldAction(holdRole, "delete") && !holdsReadOnly;   // physical delete — Admin/Master
  // The manual deadline is editable whenever no hold binds one — a derived value never silently
  // takes the field away, and it is never overwritten with an empty value.
  const manualDeadline = holdSum.derivedRelease === null;
  // …but "kept as it is" has a second face the screen used to hide. Release or cancel the LAST
  // binding hold and recomputeOptionRelease deliberately keeps the stored date (it must never write
  // null), so the reservation goes on showing a deadline that NO hold stands behind — and if that
  // date is still in the future, the calm green "N day(s) left" chip is the only thing on the row.
  // The divergence chip below cannot catch it: that one only renders while something binds.
  // Deliberately NOT gated on `holds.length > 0`. The question this flag answers is "does anything
  // hold rooms behind this date", and the answer is no in BOTH shapes of the state: the holds were
  // all closed, or there never were any. Counting rows made the very worst case — an Admin deleting
  // the last line, so the table is empty and the date survives — flip the warning OFF and hand the
  // calm green "N day(s) left" chip back. That is precisely backwards.
  const unbackedDeadline = manualDeadline && !!r.option_release_date;
  // Holds bind a date that is NOT the one on the record — a recompute that failed, or a hold saved
  // while the reservation row was not writable. Both cases are stale-deadline states, so neither
  // may sit under a reassuring chip.
  const deadlineDiverged = !manualDeadline && (holdSum.derivedRelease ?? "") !== (r.option_release_date ?? "");
  const [hd, setHd] = useState({ hotelName: "", rooms: "", roomType: String(HOLD_DEFAULT_ROOM_TYPE), releaseDate: "", checkIn: "", checkOut: "" });
  // PFR-F2 — DERIVED, never stored. The add row has to answer while the operator is still looking
  // at the two boxes, so the question "does this pair read backwards?" is asked on every render
  // from the values themselves. A useState mirror would need clearing in four places (both date
  // onChanges, the clear-on-landed reset, and the unconfirmed branch that deliberately does NOT
  // clear) and the first one forgotten leaves a red sentence standing over a stay that is now fine.
  // The same pure predicate the click guard and the row editor already use — one reading, three
  // callers, so they cannot drift.
  const addStayInverted = stayDatesInverted(hd.checkIn, hd.checkOut);
  // Clear the form when the row LANDED — not when the action merely resolved. A recompute failure
  // rejects the promise while the hold is already in the table, so clearing inside the wrapped
  // callback (the pattern every other add-form here uses) left the values on screen under a message
  // that says the opposite, and the row was entered a second time. A genuine refusal — a role guard,
  // a validation message, a closed reservation — keeps the values so they can be corrected.
  const addHd = async () => {
    // Rooms is the one field on this form with no safe default, and the reader it used to have (parse
    // the box, fall back to nought) gave it one anyway: leave the box empty, press Add, and a 0-room
    // hold lands in the table looking like a hold while holding nothing at the hotel. It refuses
    // instead of guessing — and, exactly as the note above promises for a refusal, the typed values
    // stay so the number can be filled in. The old expression is described here rather than quoted
    // because the structural guard bans it as a literal string on this screen, comments included.
    const got = readRoomsInput(hd.rooms);
    if (got.problem !== null) return refuse(got.problem);
    // ALPHA FIX A — an inverted stay is refused HERE, in the screen's own words, before the action
    // is called at all. It used to travel to the server, where parseStayDates THREW the sentence,
    // and Next replaced a thrown server-action message in a production build with "An error
    // occurred in the Server Components render..." plus a digest — which is what the alpha tester
    // saw. Refusing first is the same shape PR #116/#117 settled on for money, reached the cheaper
    // way: nothing is written, so there is nothing to report an outcome about. The server keeps
    // throwing the identical sentence as the backup a bypassed screen cannot get past.
    if (stayDatesInverted(hd.checkIn, hd.checkOut)) return refuse(STAY_DATES_INVERTED);
    // Pack A left this form the only add-form on the screen with no success line, for two reasons:
    // the success could not be set inside the callback (the guards pin the bare thunk and ban the
    // async wrapper), and setting it after `wrap` would have painted over the amber saved-but-
    // incomplete warning — LANDED is true in that case too. Pack C keeps both shapes and answers
    // the second problem with `clean`, set by a `.then` on the action's OWN promise. It has to be a
    // local of this call, not shared screen state: the hold-row cells write on blur and are not
    // disabled while busy, so a row edit started before this one can finish first, and a shared
    // flag would carry ITS outcome into this message — printing "Hold added." over the very
    // warning it exists to protect. So: clean write → "Hold added."; saved-but-incomplete →
    // wrap's amber sentence survives untouched; refusal → red, and the typed values stay.
    //   A-008 SLICE 1 adds one more outcome to that list. `addHold` now RETURNS its lost-answer
    // sentence instead of throwing it, so `wrap` sees no error, reports LANDED, and this branch
    // must tell the two apart itself. `unconfirmed` holds that sentence when the database never
    // answered; the shape of the call is unchanged, because the guards pin `wrap(() => addHold(`
    // as a bare thunk and the amber it protects — RECOMPUTE_FAILED — still arrives by throwing.
    let outcome: HoldWriteOutcome | null = null;
    if (await wrap(() => addHold(r.id, { hotelName: hd.hotelName || "Hotel", rooms: got.rooms, roomType: hd.roomType, releaseDate: hd.releaseDate || null, checkIn: hd.checkIn || null, checkOut: hd.checkOut || null }).then((o) => { outcome = o; return o; }))) {
      // The `.then` RETURNS the outcome as well as capturing it: `wrap` renders the amber for both
      // of its two amber kinds, and this branch decides only what happens to the FORM.
      const kind: HoldWriteOutcome["kind"] | null = outcome === null ? null : (outcome as HoldWriteOutcome).kind;
      if (kind === "unconfirmed") {
        // NOT cleared: the hold may or may not be there, so the typed values are the operator's only
        // copy until they have looked. Clearing here is what puts a second hold on a table with no
        // unique constraint — `wrap` has already set the amber sentence that says so.
      } else {
        // LANDED — clean or saved-but-incomplete. The hold is on the record either way, so the form
        // is cleared and must not invite a second add.
        setHd({ hotelName: "", rooms: "", roomType: String(HOLD_DEFAULT_ROOM_TYPE), releaseDate: "", checkIn: "", checkOut: "" });
        // Only a CLEAN save prints "Hold added." — writing it on a saved-but-incomplete would paint
        // over the very warning that slice exists to deliver.
        if (kind === "saved") setMsg("Hold added.");
      }
    }
  };
  // "Draft from the booking" seeds one WAITING line per hotel named in the snapshot, and it used to
  // report nothing at all — so on a booking that names no hotel the button looked broken. It now
  // answers, in the same shape as the cost-line drafter beside it, and the answer names the one
  // reachable cause: the button only exists while this reservation has no holds, so "it already has
  // holds" is not a thing an operator can be looking at.
  //   The seeded lines carry ZERO rooms and no hotel confirmation on purpose — they are a checklist
  // of hotels to go and ask about, not held space. That has to be said in the same breath as the
  // count, because every other surface reads a hold as space that is actually standing, and the add
  // form beside this button refuses a 0-room hold outright.
  //   PFR-E1-B — the count is REMEMBERED, so the table below cannot go on claiming to be empty over
  // a draft that has already landed. Only rows that were actually seeded count: neither "the
  // booking names no hotel" nor "it already has holds" is a row on its way. (PFR-E1-C: those two
  // are now distinguishable answers rather than a shared 0 — see draftHoldsSeededCount below.)
  // Set INSIDE the callback, so a throw — a refusal, a lost answer — never reaches it and the empty
  // state stays honest on every path that is not a confirmed success. `wrap` clears it again at the
  // start of the next action, which is what stops a later delete-all from inheriting this state.
  const [draftedHolds, setDraftedHolds] = useState<number | null>(null);
  //   PFR-E1-C — the seeder now says WHICH of its three decisions it reached, and this branches on
  // that `kind` rather than on a count's truthiness. The count was 0 for both "already has holds"
  // and "the booking names no hotel", so a retry after a reload told the operator their booking has
  // no hotels while the hotels sat in the table in front of them. `already_has_holds` is amber, in
  // the same shape the day-plan lost answer uses: nothing failed and nothing was written, so it is
  // neither a success to celebrate nor a refusal to correct — it is a "look at this".
  const draftHolds = () => wrap(async () => {
    const res = await createDefaultHolds(r.id);
    const said = draftHoldsMessage(res);
    setMsg(said.text);
    if (said.tone === "notice") { setMsgErr(false); setMsgWarn(true); }
    // Only a `seeded` answer put rows on the record, so only a `seeded` answer may light PR #133's
    // pending state. Feeding it anything else would put "Drafted 0 hold line(s)…" under a table
    // that is empty for a completely different reason.
    const n = draftHoldsSeededCount(res);
    if (n > 0) setDraftedHolds(n);
  });
  /** True only in the impossible-looking state this slice exists to remove: a confirmed draft, and
   *  a table still showing nothing. Derived every render from the two live values, never stored. */
  const holdsDraftPending = draftedNotYetVisible(draftedHolds, holds.length);
  // DFB-DIRECT-02 — ONE decision for the button and for the empty row's sentence. It now also
  // asks whether the booking names a hotel at all: a direct reservation's snapshot never carries
  // stays, so the seeder could only ever answer "nothing to draft", and offering the press was
  // asking the operator to discover that by pressing it.
  const canDraftFromBooking = canOfferDraftFromBooking({
    bookingNamesHotel: props.bookingNamesHotel,
    mayAddHold,
    visibleHolds: holds.length,
    draftPending: holdsDraftPending,
  });

  const [cm, setCm] = useState({ source: "restaurant", description: "", amount: "", currency: "USD" });
  const addCm = () => wrapMoney(async () => { const res = await addCommission(r.id, { source: cm.source, description: cm.description || "Commission", amount: parseFloat(cm.amount) || 0, currency: cm.currency }); if (!res.ok) throw asRefusal(res.message); setCm({ source: "restaurant", description: "", amount: "", currency: "USD" }); setMsg("Commission added."); }, UNCONFIRMED_COMMISSION_ADD);

  const [op, setOp] = useState({ name: "", channel: "on_site", price_pp: "", cost_pp: "", currency: "USD", min_pax: "", pax: "", guide_pct: "", tl_pct: "" });
  // D1-A - wrapMoney, not wrap. An optional feeds the operational P&L, optionalActions marks no
  // refusal, and a lost answer read as "it failed" is how the same optional gets added twice.
  // D1-A - the warnings a pick produced are SAVED WITH THE ROW (noteWithWarnings) and stay on
  // screen under the name of the optional they belong to. They are unfinished work - "this cost
  // is for the whole group, divide it yourself" - so dropping them at Add is exactly how a wrong
  // Cost/pp becomes permanent. optional_tour is read by no partner document, so carrying them in
  // the note leaks nothing; the note is capped server-side and the description yields first.
  const addOp = () => { const addName = (op.name || "Optional").slice(0, 60); const addWarnings = pickId ? pickNotes : []; return wrapMoney(async () => { await addOptional(r.id, { name: op.name || "Optional", channel: op.channel, price_pp: parseFloat(op.price_pp) || 0, cost_pp: parseFloat(op.cost_pp) || 0, currency: op.currency, min_pax: parseInt(op.min_pax) || 0, pax: parseInt(op.pax) || 0, guide_pct: parseFloat(op.guide_pct) || 0, tl_pct: parseFloat(op.tl_pct) || 0, note: noteWithWarnings(pickNote, addWarnings) || undefined }); setOp({ name: "", channel: "on_site", price_pp: "", cost_pp: "", currency: "USD", min_pax: "", pax: "", guide_pct: "", tl_pct: "" }); setPickId(""); setPickNote(""); setPickConverted([]); setTouched({}); setAddedFor(addWarnings.length ? addName : ""); setMsg(`Optional added: ${addName}.`); }, UNCONFIRMED_OPTIONAL_ADD); };
  /** Everything a pick PRODUCED - not the selection itself, which applyPick owns. */
  function clearPickOutput() { setPickNotes([]); setPickConverted([]); setPickNote(""); setAddedFor(""); }
  /** D1-A - fill the add row from a catalogue entry. PREFILL ONLY: nothing is written until the
   *  operator presses Add, and everything the catalogue could not express is put on screen instead
   *  of being dropped. The value is "o:<id>" or "l:<id>" so one select can offer both lists
   *  without the two id spaces ever colliding. */
  function applyPick(value: string) {
    setPickId(value);
    if (!value) { clearPickOutput(); return; }
    const kind = value.slice(0, 1);
    const id = value.slice(2);
    let res: PickResult | null = null;
    if (kind === "l") { const l = landmarkCatalog.find((x) => x.id === id); if (l) res = pickLandmark(l); }
    else { const c = optionalCatalog.find((x) => x.id === id); if (c) res = pickCatalogOptional(c, optionalCatalogCosts); }
    if (!res) { clearPickOutput(); return; }
    const d = res.draft;
    setOp({ name: d.name, channel: d.channel, price_pp: String(d.price_pp), cost_pp: String(d.cost_pp), currency: d.currency, min_pax: String(d.min_pax), pax: String(d.pax), guide_pct: String(d.guide_pct), tl_pct: String(d.tl_pct) });
    setPickNote(d.note);
    setPickConverted(res.converted);
    setPickNotes(res.notCarried);
    setTouched({});
  }
  /** A hand edit of a PLAIN field. With no pick active, whatever a previous pick left on screen
   *  is not about the row being typed now - so it goes, rather than being saved onto the next
   *  optional. That leak is exactly how one optional's warning ended up on a different row. */
  function editOp(patch: Partial<typeof op>) {
    setOp({ ...op, ...patch });
    if (!pickId) clearPickOutput();
  }
  /** A hand edit of a field a pick DERIVES. Marked as the operator's, so a later price or
   *  currency correction recomputes around it instead of quietly replacing their number. */
  function editOpDerived(field: "cost_pp" | "guide_pct" | "tl_pct", value: string) {
    setTouched((prev) => ({ ...prev, [field]: true }));
    editOp({ [field]: value } as Partial<typeof op>);
  }
  /** D1-A - the operator may correct the price or the currency AFTER picking, and both feed the
   *  arithmetic: a FIXED catalogue commission becomes a percentage OF THE PRICE, and catalogue
   *  cost lines are only summed when their currency matches the row. Leaving the old percentages
   *  and the old sentences in place would describe a price that is no longer on the form - the
   *  screen would show one number and the saved row would pay another. So the SAME catalogue row
   *  is recomputed against what the operator now says.
   *
   *  Only DERIVED fields move, and never one the operator has typed over themselves (`touched`).
   *  Cost/pp additionally follows a CURRENCY change only, because which catalogue cost lines
   *  qualify depends on the currency and not on the price. If the catalogue row has since gone,
   *  the pick is dropped rather than left half-true. */
  function repick(next: typeof op, changed: "price" | "currency") {
    if (!pickId) { setOp(next); clearPickOutput(); return; }
    const kind = pickId.slice(0, 1);
    const id = pickId.slice(2);
    const override = { price_pp: parseFloat(next.price_pp) || 0, currency: next.currency };
    let res: PickResult | null = null;
    if (kind === "l") { const l = landmarkCatalog.find((x) => x.id === id); if (l) res = pickLandmark(l, override); }
    else { const c = optionalCatalog.find((x) => x.id === id); if (c) res = pickCatalogOptional(c, optionalCatalogCosts, override); }
    if (!res) { setOp(next); setPickId(""); clearPickOutput(); return; }
    const d = res.draft;
    // Never write over a field the operator has taken charge of. Cost/pp additionally follows a
    // CURRENCY change only - which catalogue cost lines qualify is a currency question, never a
    // price one - and when it is not recomputed the dropped lines are still reported below.
    const derived: Partial<typeof op> = {};
    if (!touched.guide_pct) derived.guide_pct = String(d.guide_pct);
    if (!touched.tl_pct) derived.tl_pct = String(d.tl_pct);
    if (changed === "currency" && !touched.cost_pp) derived.cost_pp = String(d.cost_pp);
    setOp({ ...next, ...derived });
    setPickNote(d.note);
    setPickConverted(res.converted);
    setPickNotes(res.notCarried);
    setAddedFor("");
  }
  const optField = (id: string, patch: Record<string, unknown>) => wrapMoney(() => updateOptional(id, r.id, patch), UNCONFIRMED_OPTIONAL_EDIT, true);

  /* ── DR-C — THE ROW CELLS STOP SAVING IN SILENCE ──────────────────────────────────────────────
   *
   * Both tables below edit IN PLACE: an uncontrolled box, a blur, a server action, and — until
   * this slice — not one word from the cell itself. Four different outcomes looked identical at
   * the row (saved · never sent · refused · lost answer), and two of them leave the typed value
   * sitting there looking exactly like a saved one. On a money screen that value is read back an
   * hour later as if it were the record.
   *
   * The vocabulary, the rules and the wording live in `lib/reservation/rowSaveState.ts`. What
   * lives here is only WHEN they are applied. The message box above keeps its job unchanged: the
   * cell mark says what happened to THIS field, the box says what happened to the reservation.
   *
   * Keyed by row id and field name, never by position: both tables re-render from server props
   * after every action on this screen, and a positional key would carry one booking's outcome —
   * including a refusal that puts a value back — onto a different row the moment a hold is
   * released or an optional removed.
   *
   * No effect, no timer, no clock. A mark is set by the save that earned it and cleared when the
   * operator returns to that cell. The boxes stay uncontrolled, so an unrelated refresh can
   * neither wipe an edit in progress nor disturb a mark.
   */
  type CellBox = { value: string };
  /* HHR-01 — THE STAY GUARD HAS TO LOOK AT THE SCREEN, NOT AT THE PROPS.
   *
   * The check-in and check-out boxes on an existing hold row are uncontrolled and commit on blur,
   * and the guard between them compared the date being blurred with the OTHER date AS THE SERVER
   * LAST SENT IT. Retype a stay in one pass and the second blur is judged against a value that is
   * no longer on the screen — so the pair the guard exists to refuse went straight through it, and
   * the only thing left to stop it was the server, which stopped it by throwing: a digest, not the
   * red sentence the operator was supposed to read. That is the alpha's B2 in one mechanism.
   *
   * These refs are the two boxes themselves, per hold id, so the guard can ask what is on screen
   * NOW. The rule for reading them is pure and lives in lib/reservation/holdStay (currentStayValue)
   * — a ref that is not mounted reads `undefined` and the stored value is used instead, which is
   * exactly the old behaviour and the right answer for a row whose stay cell is read-only. */
  const stayBoxes = useRef<Record<string, { in: HTMLInputElement | null; out: HTMLInputElement | null }>>({});
  const stayBox = (id: string) => (stayBoxes.current[id] ??= { in: null, out: null });
  /** What the two boxes of THIS row show right now, falling back to the stored values. */
  const liveStayIn = (h: Hold) => currentStayValue(stayBoxes.current[h.id]?.in?.value, h.check_in);
  const liveStayOut = (h: Hold) => currentStayValue(stayBoxes.current[h.id]?.out?.value, h.check_out);
  const [cellStates, setCellStates] = useState<RowSaveMap>({});
  const cellSaving = (key: string) => setCellStates((m) => markCell(m, key, "saving"));
  const cellForget = (key: string) => setCellStates((m) => clearCell(m, key));
  /** Record the outcome and — on a DECIDED refusal only — put the last confirmed server value
   *  back in the box. `restoresServerValue` owns that decision so no call site can re-decide it:
   *  an amber "we do not know" must never overwrite the operator's only copy of what they typed. */
  const cellSettle = (key: string, el: CellBox | null, previous: string, state: RowSaveState) => {
    setCellStates((m) => markCell(m, key, state));
    if (el && restoresServerValue(state)) el.value = previous;
    return state;
  };
  /** A HOLD cell. The write still goes through `wrap`, which keeps the message box, the tone
   *  rules and the refresh exactly as they were. The cell reads the outcome the way `wrap` reads
   *  it: the RETURNED hold outcome when there is one, otherwise its boolean — `false` means the
   *  action threw, and holdActions throws only when the server DECIDED against the write; a lost
   *  answer is returned as `unconfirmed`, never thrown. */
  const holdCell = (key: string, el: CellBox | null, previous: string, run: () => Promise<unknown>) => {
    cellSaving(key);
    let reported: RowSaveState | null = null;
    return wrap(async () => { const out = await run(); reported = holdOutcomeState(out); return out; })
      .then((landed) => cellSettle(key, el, previous, reported ?? (landed ? "saved" : "refused")));
  };
  /** An OPTIONAL cell. `optField` is untouched — it is the money wrapper, and it already returns
   *  the three-state outcome this needs. optionalActions carries no refusal marker by
   *  construction, so an optional cell can only ever be saved or unconfirmed, and is therefore
   *  never put back. A block that cannot prove a refusal must not act as though it had one. */
  const optCell = (id: string, field: string, el: CellBox | null, previous: string, patch: Record<string, unknown>) => {
    const key = cellKey(id, field);
    cellSaving(key);
    return optField(id, patch).then((outcome) => cellSettle(key, el, previous, saveOutcomeState(outcome)));
  };
  /** Enter commits, by BLURRING the box — so it travels the same onBlur path as every other
   *  commit and adds no second write path that could drift from it. */
  const saveOnEnter = (ev: { key: string; currentTarget: { blur: () => void } }) => { if (isSaveKey(ev.key)) ev.currentTarget.blur(); };
  /** PFR-HH2 (option B) — A DATE BOX'S KEY HANDLER. IT NEVER WRITES.
   *
   *  Enter is untouched: it commits by BLURRING, exactly as `saveOnEnter` does for every other
   *  box, so there is still one write path and nothing to drift from.
   *
   *  Tab is TAKEN BACK FROM THE BROWSER. A `<input type="date">` is a composite of day / month /
   *  year segments and native Tab walks between them, which in a grid is the wrong contract and
   *  which produced no blur — so the cell never committed and the edit sat on screen looking
   *  saved. Here Tab means what it means in every other cell of this table: I am done, take me to
   *  the next field. Focus moves; the input blurs for real; the existing blur commit runs ONCE.
   *
   *  IT MUST NOT COMMIT HERE, and this is the whole review finding. Editing the month of a stored
   *  `2026-09-10` makes Chromium expose a COMPLETE, VALID `2026-10-10` at once — a key-time write
   *  would record a date the operator never chose, could recompute the option release from it, and
   *  could fire a stay-inversion refusal that restores the old value while they are still typing.
   *  So no branch of this function calls a commit, and none may ever be added.
   *
   *  IF IT CANNOT NAME THE NEXT STOP IT DOES NOTHING — no preventDefault, no focus call. Better to
   *  leave the operator with the native behaviour than to trap them in a table. */
  const dateTabTarget = (from: HTMLElement, backwards: boolean): HTMLElement | null => {
    if (typeof document === "undefined") return null;
    const stops = Array.from(document.querySelectorAll<HTMLElement>(TAB_STOP_SELECTOR))
      .filter((n) => !n.hasAttribute("disabled") && n.tabIndex >= 0 && n.offsetParent !== null);
    return nextTabStop(stops, from, backwards);
  };
  const commitOnKey = (ev: React.KeyboardEvent<HTMLInputElement>) => {
    if (isSaveKey(ev.key)) { ev.currentTarget.blur(); return; }
    if (!isTabKey(ev.key)) return;
    const to = dateTabTarget(ev.currentTarget, ev.shiftKey);
    if (!to) return;
    ev.preventDefault();
    to.focus();
  };
  const CELL_MARK_TONE: Record<RowSaveState, string> = { saving: "text-slate-500", saved: "text-emerald-700", refused: "text-red-700", unconfirmed: "text-amber-700" };
  /** The mark under one cell. Nothing at all until that cell has been saved this session, so a
   *  table nobody has touched stays exactly as quiet as it is today. */
  const cellMark = (key: string, what?: string) => {
    const state = cellState(cellStates, key);
    if (state === null) return null;
    return (
      <span className={`mt-0.5 block text-[10px] font-semibold leading-tight ${CELL_MARK_TONE[state]}`}>
        <span className="sr-only">{what ? `${what}: ` : ""}{CELL_STATE_SPOKEN[state]}</span>
        <span aria-hidden="true">{what ? `${what} ` : ""}{CELL_STATE_TEXT[state]}</span>
      </span>
    );
  };

  const guideCash = props.guideCash ?? [];
  const gBalances = guideBalances(guideCash, props.fx);
  const [gc, setGc] = useState({ guideName: "", kind: "advance", amount: "", currency: "USD" });
  // A-008 SLICE 1 — same reasoning as the supplier payment below: `guide_cash` has no unique
  // constraint, so a lost answer must not be painted red. Decided refusals stay red.
  //
  // TRANSPORT FIX 1 — the decided refusal is RETURNED and re-thrown HERE, in the browser, which
  // is the same shape `genDays` uses below and for the same reason: a sentence thrown on the
  // SERVER is replaced by Next in production, so the marker never survived and every decided
  // refusal reached `wrapMoney` unmarked and read amber. Thrown from the browser it crosses no
  // boundary, so `classifySaveError` sees the marker and paints it red with the authored words.
  // The reset and the success line stay AFTER the throw: neither may run on a refusal, and
  // neither may run on an unconfirmed save either — the typed amount has to stay on screen.
  const addGc = () => wrapMoney(async () => { const res = await addGuideCash(r.id, { guideName: gc.guideName || "Guide", kind: gc.kind, amount: parseFloat(gc.amount) || 0, currency: gc.currency }); if (!res.ok) throw asRefusal(res.message); setGc({ guideName: "", kind: "advance", amount: "", currency: "USD" }); setMsg("Cash movement recorded."); }, UNCONFIRMED_GUIDE_CASH);
  const gcField = (id: string, patch: Record<string, unknown>) => wrap(() => updateGuideCash(id, r.id, patch));

  const offices = props.offices ?? [];
  const officeName = (id: string) => { const o = offices.find((x) => x.id === id); return o ? (o.code || o.name) : id.slice(0, 6); };
  const rsegs = props.segments ?? [];
  const settle = settlement(rsegs.map((s) => ({ officeId: s.office_id, label: s.label, segmentSell: Number(s.segment_sell), isLead: s.is_lead } as CoSeg)), props.revenueUSD);
  const [sg, setSg] = useState({ officeId: "", label: "", segmentSell: "", isLead: false });
  const addSg = () => wrap(async () => { await addSegment(r.id, { officeId: sg.officeId, label: sg.label || "Segment", segmentSell: parseFloat(sg.segmentSell) || 0, isLead: sg.isLead, currency: "USD" }); setSg({ officeId: "", label: "", segmentSell: "", isLead: false }); setMsg("Co-work segment added."); });
  const sgField = (id: string, patch: Record<string, unknown>) => withCorrectionReason("this itinerary segment", () => wrap(() => updateSegment(id, r.id, patch, correctionReason())));

  // A-006 — the refusal is RETURNED by the action and re-thrown HERE, one frame later, on purpose.
  // A sentence thrown on the server is replaced by Next in production with a generic message plus a
  // digest, so the authored "add the end date" wording never reached the operator: they saw a red
  // "could not complete" and no idea what to fix. dayActions.ts documented that limit and said the
  // fix "needs a change in the CALLER" — this is that change. Thrown from the browser, the string
  // crosses no boundary, so `wrap` prints it verbatim in its red box.
  //
  // ADDENDUM (Revisor MINOR-1) — a LOST ANSWER on the insert is amber, not red.
  // `generateDaysFromSnapshot` throws when the INSERT came back with no SQLSTATE, which means the
  // rows MAY be on the record. `wrap`'s only amber path is the hold-specific `SAVED_BUT` prefix,
  // so every throw used to arrive RED — "this failed" for a case where days may well have been
  // created, which is how an operator is taught to press the button again. Reusing `SAVED_BUT`
  // would put hold vocabulary on a day plan, and widening `wrap` would retone every other panel
  // that shares it. So this one case is caught HERE and the amber state is set directly; the
  // function then returns normally, because re-throwing would hand `wrap` its red branch back.
  // `wrap` clears the message box before calling this and never writes to it except in its own
  // catch, so what is set here survives — and its `finally` still refreshes the route.
  const genDays = () => wrap(async () => {
    let res: Awaited<ReturnType<typeof generateDaysFromSnapshot>>;
    try {
      res = await generateDaysFromSnapshot(r.id);
    } catch {
      setMsg(DAY_PLAN_UNCONFIRMED); setMsgErr(false); setMsgWarn(true);
      return;
    }
    if (res.refusal) throw new Error(res.refusal);
    setMsg(res.created ? `Generated ${res.created}-day skeleton from the booking.` : "Day plan already exists.");
  });
  const dayField = (id: string, field: string, val: string) => wrap(() => updateDay(id, r.id, { [field]: val || null }));

  const rooming = roomingList(props.travelers);
  const [tv, setTv] = useState({ fullName: "", kind: "adult", roomNo: "", roomType: "" });
  const addTrav = () => wrap(async () => { await addTraveler(r.id, { fullName: tv.fullName || null, kind: tv.kind, roomNo: tv.roomNo || null, roomType: tv.roomType || null }); setTv({ fullName: "", kind: "adult", roomNo: "", roomType: "" }); setMsg("Traveler added."); });

  const [sp, setSp] = useState({ supplierId: "", amount: "", currency: "USD", paidOn: props.today, method: "bank", reference: "" });
  // A-008 SLICE 1 — MONEY. `payment` has no unique constraint, so a red "it failed" on a lost
  // answer is how the same payment gets recorded twice. On `wrapMoney` a DECIDED refusal still
  // reads red (paymentActions marks those), and only "we do not know" turns amber. The form clears
  // and the success line prints INSIDE the callback, so neither runs unless the insert resolved —
  // an unconfirmed save keeps the typed amount on screen, which is what the amber sentence asks
  // the operator to write down.
  //
  // TRANSPORT FIX 1 — "paymentActions marks those" was true of the SOURCE and false of what the
  // operator saw. Next replaces a thrown server-action message in a production build, so the
  // marker was gone before `classifySaveError` looked for it and a DECIDED refusal — including
  // the authorization guard — arrived amber, telling the operator a payment they were refused
  // "may already be recorded". The action now RETURNS the decision and it is re-thrown HERE, in
  // the browser, where nothing can rewrite it. A lost answer is still THROWN by the server and
  // still lands amber, which is correct: that one really is "we do not know".
  const recordSupPay = () => wrapMoney(async () => {
    const res = await addSupplierPayment(r.id, { supplierId: sp.supplierId || null, amount: parseFloat(sp.amount) || 0, currency: sp.currency, paidOn: sp.paidOn, method: sp.method, reference: sp.reference });
    if (!res.ok) throw asRefusal(res.message);
    setSp({ supplierId: "", amount: "", currency: "USD", paidOn: props.today, method: "bank", reference: "" });
    setMsg("Supplier payment recorded.");
  }, UNCONFIRMED_SUPPLIER_PAYMENT);

  const setField = (i: number, patch: Partial<Cost>) => setLines((ls) => ls.map((l, k) => (k === i ? { ...l, ...patch } : l)));

  /** The server's marker for "your write COMMITTED, a follow-up step did not". Matched as a PREFIX
   *  because every such message appends its own cause (`${RECOMPUTE_FAILED}: ${e.message}`), and
   *  pinned against holdActions.ts by s3e2StructuralGuard so the two can never drift apart. */
  const SAVED_BUT = "The hold was saved, but";

  /** A hold write returns what happened rather than throwing it. Two of its three outcomes are
   *  AMBER and they are NOT the same thing, which is why they stay separate all the way here:
   *    `saved_but`   the hold IS on the record; the option-release recompute after it failed.
   *                  The caller may reset its form exactly as for a success — the write landed.
   *    `unconfirmed` the database never answered the write itself. The caller must NOT reset.
   *  A clean `saved` says nothing here: the call sites own their own success wording.
   *
   *  HHR-01 — and the fourth outcome, `refused`, is RED. The line this replaces said "a DECIDED
   *  refusal never reaches this — those still throw, and `wrap` still paints them red", which was
   *  true of the code and false of the screen: a thrown sentence never survives a production build,
   *  so what the operator actually met on a refused hold row was a Next error page and a digest.
   *  It arrives here as data now, and it is the one hold outcome that is NOT amber — the server
   *  DECIDED, nothing was written, and `holdOutcomeState` maps it to the single cell state that is
   *  allowed to put the stored value back in the box.
   *
   *  Returns whether the write LANDED, which is what `wrap` reports to its callers. */
  const renderHoldOutcome = (out: unknown): boolean => {
    if (!isHoldWriteOutcome(out) || out.kind === "saved") return true;
    if (out.kind === "refused") { setMsg(out.message); setMsgErr(true); setMsgWarn(false); return false; }
    setMsg(out.message); setMsgErr(false); setMsgWarn(true);
    return true;
  };

  /** Returns true when the action did NOT throw — which is not the same as "the write landed".
   *
   *  It WAS the same, and this docblock was exact when it was written. Before A-008 the only
   *  non-throwing outcome was a clean success, and a saved-but-incomplete failure arrived as a
   *  throw carrying the SAVED_BUT prefix, which the catch below recognised and still reported as
   *  landed. "LANDED" described the boolean precisely.
   *
   *  It stopped being precise when hold writes began REPORTING their outcome instead of throwing
   *  it. `true` now covers three of them: `saved` and `saved_but` — both of which really did land
   *  — and `unconfirmed`, which did not, or may not have. The TONE is right in every case, because
   *  `renderHoldOutcome` paints both amber kinds amber before this returns. The hazard is a caller
   *  that decides to CLEAR ITS FORM on this boolean alone: on a lost answer that wipes the
   *  operator's only copy of what they typed and invites exactly the duplicate the amber warns
   *  about. The add form therefore asks the returned OUTCOME's kind, never this boolean.
   *
   *  So: false means "it threw" — a decided refusal, painted red. True means "it did not throw",
   *  and nothing more; ask the outcome what actually happened. */
  //  PFR-E1-B — the drafted-count memory is cleared on the line below, with the message it belongs
  //  to. Every action on this screen that can change the hold table runs through `wrap` (delete
  //  goes through confirmWrap, which calls it), so an operator who drafts and later removes every
  //  line gets "No holds yet." back rather than a pending sentence about a draft that is long gone.
  //  This note sits ABOVE the signature on purpose: DR-B's guard reads the first 260 characters
  //  after each wrapper opener to prove the message is cleared before anything runs, and four lines
  //  of prose inside the body pushed that statement out of the window it inspects.
  async function wrap(fn: () => Promise<unknown>): Promise<boolean> {
    setSaving(true); setMsg(null); setMsgErr(false); setMsgWarn(false); setDraftedHolds(null);
    let landed = true;
    // REFRESH IN `finally`, not after a successful await. Server actions are not transactional, so a
    // failure can arrive AFTER the row was already written — a hold saves, then the reservation-level
    // recompute fails. Refreshing only on success left that message sitting beside a stale table that
    // did not show the saved row, and it was entered a second time. Unsaved edits survive: DR-B's
    // `mergeCostLines` keeps a typed amount on any row the server has not moved, and the deadline
    // draft re-seeds only when the STORED value changes.
    // A-008 HOLD TRANSPORT — a hold write REPORTS its outcome instead of throwing it, so the
    // resolved value is inspected as well as the thrown one. `renderHoldOutcome` is type-guarded
    // and returns immediately for anything that is not a hold outcome, so every other panel that
    // shares this wrapper is untouched — widening the tone rules for all of them is exactly what
    // earlier slices refused to do, and this does not do it either.
    // HHR-01 — the returned value now decides `landed` as well as the tone: a hold that answers
    // `refused` did NOT land, and a wrapper that reported it as true would tell every caller the
    // opposite of what the server just said.
    try { landed = renderHoldOutcome(await fn()); }
    // The catch is UNCHANGED, deliberately. It no longer receives the hold SAVED_BUT sentence —
    // that now arrives above, as data — but it stays as written because `wrap` is shared, and
    // because it remains the correct reading of any message that does still carry the prefix.
    catch (e) { const m = e instanceof Error ? e.message : String(e); landed = m.startsWith(SAVED_BUT); setMsg(m); setMsgErr(!landed); setMsgWarn(landed); }
    // DR-B — the refresh runs INSIDE a transition so `refreshing` stays true until the new server
    // render commits, and `busy` therefore keeps every control on this screen disabled until the
    // screen actually shows the result. `setSaving(false)` alone re-enabled them a beat too early.
    finally { startRefresh(() => { router.refresh(); }); setSaving(false); }
    return landed;
  }

  /** A refusal the SCREEN decided, BEFORE any server action ran. Red, like every other refusal:
   *  `wrap` owns the amber tone, and amber means "it landed, something after it did not" — never
   *  true here, because nothing was called, so there is nothing half-done to warn about and nothing
   *  to refresh. Kept as one helper so a client-side refusal cannot be tinted differently in one
   *  place and read as a success in another. */
  const refuse = (m: string) => { setMsg(m); setMsgErr(true); setMsgWarn(false); };

  /** CC-26 — the MONEY-SCREEN wrapper. Same shape as `wrap`, different reading of a failure.
   *
   *  `wrap` is deliberately left untouched: it serves the hold block and every other panel here,
   *  where the server can still say "it landed, but the follow-up failed" through the SAVED_BUT
   *  sentinel, and where an unrecognised error is therefore genuinely a failure. costActions.ts
   *  emits NO such sentinel — it either marks a refusal or it never answers — so on a cost line the
   *  two possible failures are "we decided no" and "we do not know", and they need different tones.
   *
   *  Hence: marked → RED with the authored guard sentence (marker stripped, and never raw database
   *  text). Anything else, INCLUDING an unknown error, → AMBER "may have completed, go and look".
   *  Amber-by-default is the whole point. A refusal shown as amber costs the operator one refresh;
   *  a lost answer shown as red costs a duplicate cost line, because the operator presses save
   *  again. The cheap mistake is the one this chooses. */
  async function wrapMoney(fn: () => Promise<unknown>, unconfirmed = UNCONFIRMED_COST_LINE, staleOnRefusal = false): Promise<SaveOutcome> {
    setSaving(true); setMsg(null); setMsgErr(false); setMsgWarn(false);
    let outcome: SaveOutcome = "saved";
    try { await fn(); }
    catch (e) {
      // Returns the OUTCOME, not a boolean. A boolean collapsed "refused" and "unconfirmed" into
      // one false, and the callers that undo an optimistic edit then rolled the screen back on an
      // UNCONFIRMED save — a write that may well have committed. Putting the old value back there
      // tells the operator the opposite of the truth, on the one field (co-work office) that
      // decides which office owes the supplier.
      outcome = classifySaveError(e);
      // `staleOnRefusal` is set only where the screen CANNOT put the old value back, so the red
      // "nothing was written" is followed by the one thing it does not otherwise say: that the box
      // the operator is looking at is now the only place that number exists.
      if (outcome === "refused") { setMsg(staleOnRefusal ? `${refusalMessage(e)} ${REFUSED_SCREEN_VALUE_STALE}` : refusalMessage(e)); setMsgErr(true); setMsgWarn(false); }
      else { setMsg(unconfirmed); setMsgErr(false); setMsgWarn(true); }
    }
    // Same reason as `wrap`: refresh in `finally`, because a committed write can still be followed
    // by a failed answer, and the operator must not be left reading a message beside a stale table.
    // DR-B: inside a transition, so the cost buttons stay disabled until the refreshed table lands.
    finally { startRefresh(() => { router.refresh(); }); setSaving(false); }
    return outcome;
  }

  // PFR-E1-D — the server now says WHICH decision it reached, and this branches on that `kind`,
  // never on the count. A count of 0 meant two different things and this line printed the wrong one
  // of them at an operator whose cost sheet was empty. The three sentences, and the proof that the
  // mapping over the union is total, live in lib/reservation/draftCostLinesResult.ts — so a fourth
  // answer has to be worded there before it can reach this screen at all.
  // A-008 COST-01 — the drafter's REFUSALS arrive as data now. Three of them used to be thrown
  // with a `refuse()` marker, which a production build destroys along with the sentence, so a
  // sign-in refusal and both fail-closed pre-checks reached this screen as amber "the draft may
  // have completed, go and look" — over paths that had written nothing at all.
  //
  // The three-line idiom every other money button on this screen already uses: guard the shape
  // totally, re-throw a decided refusal IN THE BROWSER (where it crosses no boundary and
  // `wrapMoney` can paint it red), and let a rejection stay amber.
  const generate = () => wrapMoney(async () => {
    const res = await createDefaultCostLines(r.id);
    if (!isDraftCostLinesResult(res)) throw new Error(UNCONFIRMED_COST_DRAFT);
    if (res.kind === "refused") throw asRefusal(res.message);
    setMsg(draftCostLinesMessage(res, COST_TABLE_VERIFY));
  }, UNCONFIRMED_COST_DRAFT);
  // The echo names what the SERVER will store, not what is in the box: a blank description is saved
  // as "Cost" (costActions caps and defaults it), and an unbounded one would drag the whole page
  // down when a supplier note is pasted in.
  const saveLine = (l: Cost) => withCorrectionReason(`the cost line "${(l.description || "Cost").slice(0, 60)}"`, () => wrapMoney(async () => { const res = await updateCostLine(l.id, r.id, { category: l.category, description: l.description, amount: Number(l.amount) || 0, expected_amount: Number(l.expected_amount) || 0, currency: l.currency, status: l.status, cost_date: l.cost_date, variance_reason: l.variance_reason }, correctionReason()); if (!res.ok) throw asRefusal(res.message); setMsg(`Cost line saved: ${(l.description || "Cost").slice(0, 60)}. ${COST_TABLE_VERIFY}`); }, UNCONFIRMED_COST_LINE, true));
  /* COST-EMPTY-01 — `+ Add cost line` NO LONGER WRITES ANYTHING.
   *
   * It used to be one `wrapMoney` around the add action, called with a hardcoded placeholder
   * description and an amount of zero, so a real row appeared on the reservation the instant the
   * button was pressed — the row the operator would later find reading "$0.00". An operator who
   * was interrupted between pressing Add and typing — a phone call, a closed tab, a change of mind
   * — left "$0.00 New cost" behind, and that row is not decoration: the cost sheet totals it,
   * supplier reconciliation lists it, and AP by office counts it against an office.
   *
   * Add now opens a draft in component state and stops. `saveDraft` is the only path to the
   * database, and `cancelDraft` is a `setState(null)` with no action call in it at all — there is
   * no write to undo because there was never a write.
   *
   * This is not a new pattern on this screen; it is the one the neighbours already use. The
   * Commission and Guide-cash Add forms have always held their fields locally (`cm`, `gc`) and
   * written only when their own Add button was pressed. The cost table was the outlier. */
  const [costDraft, setCostDraft] = useState<CostDraft | null>(null);
  const add = () => setCostDraft({ category: "other", office_id: r.office_id, description: "", amount: "", currency: "USD", status: "pending" });
  const setDraftField = (patch: Partial<CostDraft>) => setCostDraft((d) => (d ? { ...d, ...patch } : d));
  /** Discard. Deliberately the whole implementation: no action, no await, nothing to roll back. */
  const cancelDraft = () => setCostDraft(null);
  /** The one write. The shape rule is checked HERE first so the operator is answered without a
   *  round trip, and thrown as a MARKED refusal in the browser — where it crosses no boundary and
   *  `wrapMoney` can paint it red, the idiom `generate` above documents. It is a courtesy, not the
   *  authority: `addCostLine` runs the same rule from the same module and refuses again. */
  const saveDraft = () => wrapMoney(async () => {
    const d = costDraft;
    if (!d) return;
    const bad = costLineShapeRefusal(d.description, d.amount);
    if (bad) throw asRefusal(bad);
    const res = await addCostLine(r.id, { description: d.description.trim(), amount: Number(d.amount || 0), currency: d.currency.trim() || "USD", category: d.category, officeId: d.office_id || null, status: d.status });
    if (!res.ok) throw asRefusal(res.message);
    setCostDraft(null);
    setMsg(`Cost line added: ${d.description.trim().slice(0, 60)}. ${COST_TABLE_VERIFY}`);
  }, UNCONFIRMED_COST_LINE_ADD);
  const confirmWrap = (message: string, fn: () => Promise<unknown>) => { if (typeof window === "undefined" || window.confirm(message)) wrap(fn); };
  /** Confirm-then-save for MONEY rows — the cost/commission twin of `confirmWrap`.
   *
   *  `typeof window === "undefined" ||` SKIPS the dialog rather than blocking, and that is only
   *  defensible because this branch is unreachable by any real caller: the ✕ buttons exist solely
   *  in a browser, and the branch is here so the module still renders during SSR and under a
   *  jsdom-less test. DO NOT COPY THIS SHAPE anywhere a server can invoke the callback — there it
   *  deletes money with no confirmation at all and looks deliberate. It is also not a guard: the
   *  authority to delete a cost line lives in assertCanEditMoney and in RLS. This dialog is a
   *  last-chance prompt for a human, and nothing on the server may rely on it having been shown. */
  const confirmWrapMoney = (message: string, fn: () => Promise<unknown>, unconfirmed = UNCONFIRMED_COST_LINE) => { if (typeof window === "undefined" || window.confirm(message)) wrapMoney(fn, unconfirmed); };
  // The deleted row now disappears from the table on the refresh, but saying only "deleted" still
  // invites a second ✕ during the beat before it does — which lands on a row that is already gone
  // and answers with a red "not found or not permitted". `busy` covers that beat now (DR-B).
  // DR-B — the row now DISAPPEARS on the refresh, so "it stays on screen until you reload" became
  // the false half of the same problem: an operator told the row would remain, seeing it remain,
  // learns nothing about whether the delete landed. The success says what it did and, like its
  // siblings, names the safe move if the table does not show it.
  /* ── COST-DIALOG-01 — THE TWO QUESTIONS THE COST SHEET ASKS IN THE PAGE ───────────────────────
   *
   * Neither of these is new behaviour. Both questions were already being asked; they were asked by
   * `window.confirm` and `window.prompt`, which blocked the renderer, spoke in the browser's voice
   * instead of KARVEN's, could be switched off entirely by the operator's own browser, and — in
   * the prompt's case — had no way to say "that reason is empty" without throwing the answer away.
   * See lib/reservation/costLineDialogs.ts for the full reasoning and for every sentence they say.
   *
   * What is deliberately UNCHANGED: the server rules. Deleting still goes through deleteCostLine
   * and assertCanEditMoney and RLS; a correction reason is still required by the server, which
   * refuses with CORRECTION_REASON_REQUIRED when it is missing. These dialogs are a last-chance
   * question asked of a human, and nothing on the server relies on them having been shown. */
  // The deleted row now disappears from the table on the refresh, but saying only "deleted" still
  // invites a second ✕ during the beat before it does — which lands on a row that is already gone
  // and answers with a red "not found or not permitted". `busy` covers that beat now (DR-B).
  const runDeleteCostLine = (id: string, what: string) => wrapMoney(async () => { const res = await deleteCostLine(id, r.id); if (!res.ok) throw asRefusal(res.message); setMsg(`Cost line deleted: ${(what || "Cost").slice(0, 60)}. ${COST_TABLE_VERIFY}`); }, UNCONFIRMED_COST_LINE_DELETE);
  /** ✕ on a cost row. It OPENS THE DIALOG and stops — no action call, no await, nothing to undo.
   *  The write lives in `runDeleteCostLine` and only the dialog's own Delete button reaches it. */
  const del = (id: string, what: string) => { rememberOpener(); setDeleteDialog({ id, what }); };
  /** Cancel and Escape both land here: close, and put focus back on the ✕ that opened it. */
  const closeDeleteDialog = () => { setDeleteDialog(null); restoreOpenerFocus(); };
  /** After a CONFIRMED delete the opener is about to stop existing, so focus deliberately skips it
   *  and takes the fallback — the heading of the table the row was in. Focusing a ✕ that vanishes a
   *  frame later drops focus to `body`, which is where keyboard operators get lost. */
  const focusAfterDelete = () => { dialogOpenerRef.current = null; restoreOpenerFocus(); };
  // S3e-2 — ticking "Confirmed" is a Regular-level operational fact (the hotel came back to us) and
  // it STAYS one. But a confirmed hold BINDS its release date, and the earliest binding date becomes
  // the reservation's option deadline — so the tick can MOVE a deadline that the same role is told
  // one line below it may not move. The rule is unchanged; it simply stops being silent.
  //
  // PREDICT, don't guess. The first version asked only while `manualDeadline` was true, so the
  // commonest replacement of all — a second hold confirmed with an EARLIER date, overriding the
  // deadline a first hold had already set — passed in silence, and un-ticking (which can push the
  // deadline out, or strand it entirely) never asked at all. This runs the SAME deriveOptionRelease
  // the server runs, over the holds as they will be AFTER this write, and asks only when the answer
  // actually differs from the standing date. Nothing binds afterwards → the server keeps the stored
  // date (recomputeOptionRelease never writes null), which is why `?? standing` is the fallback.
  //
  // The state prediction mirrors normalizeHoldState exactly: confirmed → status "held";
  // un-confirmed → "requested" ONLY when the row is currently "held" (a legacy row with no status
  // keeps none). The prompt names the date by WHERE IT LIVES, never by who put it there — the
  // standing value may equally have come from an import, a seed, or a hold since released.
  const tickConfirmed = (h: Hold, next: boolean) => {
    // DR-B — A CLEAN SUCCESS USED TO SAY NOTHING AT ALL.
    //
    // `wrap` clears the message box, and `renderHoldOutcome` returns immediately for `saved`
    // because "the call sites own their own success wording" — but this call site owned none. So
    // the single most consequential tick on the screen (it decides whether rooms are held, and it
    // can move the reservation's deadline) produced an empty message area. The checkbox is
    // controlled by `h.confirmed`, which comes from the server props, so it also snapped back to
    // its old value for the beat before the refresh landed. Nothing said saved; something looked
    // un-saved; the operator ticked again. That is the reported symptom, and this is the sentence.
    //
    // It is set INSIDE the action and BEFORE `wrap` inspects the outcome, so both amber kinds still
    // overwrite it: `saved_but` and `unconfirmed` are painted by `renderHoldOutcome` afterwards and
    // a lost answer therefore never shows this green line. The hold amber / SAVED_BUT discipline is
    // untouched — nothing here reads, re-tones or bypasses it.
    const save = async () => {
      const out = await updateHold(h.id, r.id, { confirmed: next });
      if (isHoldWriteOutcome(out) && out.kind === "saved") {
        setMsg(next
          ? `Hold confirmed with ${h.hotel_name}. ${HOLD_ROW_VERIFY}`
          : `Hold set back to waiting with ${h.hotel_name}. ${HOLD_ROW_VERIFY}`);
      }
      return out;
    };
    const standing = r.option_release_date ?? "";
    const after = deriveOptionRelease(holds.map((x) => (x.id === h.id
      ? { ...x, confirmed: next, status: next ? "held" : (x.status === "held" ? "requested" : x.status) }
      : x))) ?? standing;
    if (standing === "" || after === standing) return wrap(save);
    confirmWrap(`${next ? "Confirming" : "Un-confirming"} this hold moves the ${deadlineWord} for this reservation from ${standing} to ${after}. Continue?`, save);
  };
  // Clearing is the one deadline edit that cannot be undone by looking at the screen — the previous
  // value is simply gone, and an option with no deadline shows nothing to release against. Saving a
  // NEW date is not confirmed (it is visible and re-editable); emptying a stored one is.
  //   Pack C: this button wrote the single date every hold alert on four screens derives from, and
  // said nothing at all. The stored value is re-read from the server, so the box below looks the
  // same before and after — pressing Save and seeing no change reads as "it did not take". The
  // heading is status-aware, so a confirmed booking is told about its HOTEL HOLD deadline and never
  // about an "option".
  const saveOptDate = () => {
    const save = async () => {
      await setOptionReleaseDate(r.id, optDate || null);
      setMsg(optDate ? `${deadlineHeading} saved: ${optDate}.` : `${deadlineHeading} cleared.`);
    };
    if (optDate !== "" || !r.option_release_date) return wrap(save);
    confirmWrap(`Clear the ${deadlineWord} (${r.option_release_date})? This reservation will then show no deadline at all until one is set again.`, save);
  };

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-5xl space-y-5">
        <PageHeader
          breadcrumbs={[{ label: "Dashboard", href: "/dashboard" }, { label: "Reservations", href: "/reservations" }, { label: r.code }]}
          title={<>{r.title} <span className="font-mono text-sm text-slate-500">{r.code}</span></>}
          description={<>{r.partner_name ?? "—"} · {r.market} · {formatDMYRange(r.start_date, r.end_date)} · {r.status === "draft" ? <span>Draft setup</span> : <span className="capitalize">{r.status}</span>}</>}
          actions={
            r.status === "draft" ? (
              /* Drafts (0074): documents unlock after finalize — the doc routes refuse drafts
                 server-side too; this just keeps the dead links out of the header. Plain text
                 (no button grammar) so it does not read as clickable. */
              <span className="px-1 py-1.5 text-sm font-semibold text-amber-700" title="Finalize in the draft bar below">
                Documents unlock after finalize
              </span>
            ) : (
              <>
                <Link href={`/reservations/${r.id}/voucher`} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Voucher</Link>
                <Link href={`/reservations/${r.id}/rooming-list`} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Rooming</Link>
                <Link href={`/reservations/${r.id}/guide-sheet`} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Guide sheet</Link>
                <Link href={`/reservations/${r.id}/final-itinerary`} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Final itinerary</Link>
              </>
            )
          }
        />

        {/* P0-2 — operational summary header (additive; nothing below moved or removed) */}
        {props.header && <ReservationHeader h={props.header} />}

        {/* Direct DRAFT lifecycle (finalize / discard) — undefined for everything except direct drafts */}
        {props.directDraftBar}

        {/* P2-CORE-1 — group lifecycle truth panel (selected/expected/actual pax, held rooms,
            rooming status, room mix, sales stage). Never shows an unselected quote tier. */}
        {/* S1 / LEG-003/004 — return home date + derived payment schedule (read-only summary;
            derives from THIS reservation's snapshot; duration/status/invoices untouched) */}
        <PaymentScheduleCard
          reservationId={r.id}
          status={r.status}
          startDate={r.start_date}
          endDate={r.end_date}
          returnHomeDate={r.return_home_date}
          termCode={r.payment_term_code}
          method={r.payment_method}
          prepaymentDays={r.prepayment_days_before_arrival}
          creditDays={r.credit_days}
        />

        {props.truth && (r.market === "individual" ? (
          // RP3 — Individual / FIT bookings: the group-lifecycle truth panel (held rooms, rooming
          // status & mix, expected/actual group pax & FOC, quoted tier, released rooms) is group-only
          // and irrelevant here. De-emphasize to a short note; pax & rooming live in Travelers & rooming
          // below. Conservative: service lines, documents, supplier readiness, finance and invoice/payment
          // are untouched (they stay relevant to individual bookings).
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Group lifecycle</h2>
            <p className="text-xs text-slate-500">This is an <b>Individual / FIT</b> booking — group-only tracking (sales stage, held rooms, rooming status &amp; mix, expected/actual group pax &amp; FOC, quoted tier, released rooms) doesn&apos;t apply. Pax and rooming are managed in <b>Travelers &amp; rooming</b> below.</p>
          </section>
        ) : (
          <TruthPanel reservationId={r.id} t={props.truth} tierOptions={props.tierOptions ?? []}
            editable={props.header?.editable ?? (r.status !== "cancelled" && r.status !== "archived")} />
        ))}

        {/* CORE-3A B3 — operational supplier assignment & readiness (additive section; no financial data,
            per-reservation scope). Write-path is the B2 RPC-backed actions; RLS/0065 remain the boundary. */}
        {props.supplierAssignment && (
          <SupplierAssignmentPanelConnected
            reservationId={r.id}
            role={props.role ?? "regular"}
            archived={r.status === "archived"}
            cancelled={r.status === "cancelled"}
            data={props.supplierAssignment}
          />
        )}

        {(props.brands?.length ?? 0) > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Document brand</span>
            <select value={r.brand_id ?? ""} disabled={busy} onChange={(e) => wrap(() => setReservationBrand(r.id, e.target.value || null))} className={inp + " w-60"}>
              <option value="">Default (partner / tenant)</option>
              {props.brands!.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <span className="text-xs text-slate-500">Overrides which brand appears on this reservation&apos;s documents.</span>
          </div>
        )}

        {/* A refusal is announced assertively and coloured as a refusal; a success stays polite and
            neutral. Without this a screen-reader user got no announcement at all, and a sighted user
            saw a guard message ("Finance may not change hotel holds.") in the same grey box as a
            success — the one place this slice's whole value is communicated. */}
        {msg && (
          // CC-26: `aria-atomic` and a SPOKEN tone word. Red and amber both interrupt, so the
          // channel alone cannot tell them apart — and they demand opposite reactions. The glyph is
          // the only tone marker a screen reader had, and several synthesizers drop it. The
          // always-mounted two-region pattern PR #82 gave the direct-services panel is the better fix,
          // but the role/aria-live expression and the glyph line below are pinned verbatim by the
          // S3e-2/S3e-3 hold guards, so that restructure belongs to a slice that may edit them.
          <div role={msgErr || msgWarn ? "alert" : "status"} aria-live={msgErr || msgWarn ? "assertive" : "polite"} aria-atomic="true"
            className={`rounded-lg border px-3 py-2 text-sm ${msgErr ? "border-red-300 bg-red-50 font-semibold text-red-800" : msgWarn ? "border-amber-300 bg-amber-50 font-semibold text-amber-900" : "border-slate-200 bg-white text-slate-700"}`}>
            <span className="sr-only">{msgErr ? "Refused. " : msgWarn ? "Not confirmed. " : ""}</span>
            {msgErr ? "⛔ " : msgWarn ? "⚠️ " : ""}{msg}
          </div>
        )}

        {/* HOTEL HOLD DEADLINE (while the reservation is live) + HOTEL HOLDS (whenever any exist) */}
        {/* S3e-3 — the whole section used to vanish the moment the reservation left `option`, and it
            took the hold history with it: a cancelled or archived booking showed no trace of what had
            been blocked, at which hotel, or of what became of it. The HOLDS half stands on its own
            whenever there is anything to show. Nothing becomes editable by this: the six role flags
            above already fold cancelled/archived to read-only.
            S3e-4b (owner 2026-07-29) — the DEADLINE half was option-only on the reasoning that "a
            booking that is no longer on option has no option to release". The owner overruled it: a
            confirmed or in-operation group still sits on hotel rooms with a real release date, so the
            block is live for option / confirmed / in_operation and only its WORDS change with status. */}
        {(deadlineLive || holds.length > 0) && (
          <section className={`rounded-2xl border p-4 shadow-sm ${opt.state === "overdue" ? "border-red-300 bg-red-50" : opt.state === "due_soon" ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}>
            {deadlineLive && (
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{deadlineHeading}</div>
                {/* Role-aware: the field below is Supervisor+, so promising "edit or clear it here"
                    to a Regular described a control they cannot see. The CONDITION is the same for
                    everyone; only the offer to act on it is not. */}
                <p className="text-sm text-slate-600">{manualDeadline ? `No hotel hold below binds a date, so this deadline is kept as it is${mayExtendHold ? " — edit or clear it here." : "."}` : "Derived automatically — the earliest binding hotel hold below."}</p>
              </div>
              {/* S3e-2: while nothing binds a date the field stays reachable, so a hand-entered deadline
                  can always be corrected or cleared on purpose — it is never taken away silently.
                  Moving a deadline is the `extend` action, so it needs the same Supervisor+ authority as
                  the per-hold release date below; the server action enforces it as well. */}
              {manualDeadline && mayExtendHold ? (
                <>
                  <input type="date" aria-label={deadlineHeading} value={optDate} onChange={(e) => setOptDate(e.target.value)} className={inp} />
                  <button onClick={saveOptDate} disabled={busy} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:opacity-50">Save deadline</button>
                </>
              ) : (
                /* ONE source of truth. This box used to show the CLIENT-DERIVED date while the
                   overdue/due-soon chips beside it read the STORED one, so a recompute that failed
                   put two different deadlines side by side and the calmer of the two was the lie.
                   Show what is actually on the record — and say so plainly when the holds have since
                   moved past it. */
                <div className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-bold text-[#1b2c46]">{r.option_release_date || "—"}</div>
              )}
              {manualDeadline && !mayExtendHold && <span className="text-xs text-slate-500">Supervisor or above can change this deadline.</span>}
              {/* `?? "no date"` is unreachable by construction — this branch only runs while
                  something binds, and a binding hold always carries a date. The genuinely dateless
                  case is `unbackedDeadline` on the next line, which used to render nothing. */}
              {deadlineDiverged && <span className="rounded bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800">⚠ Holds now point to {holdSum.derivedRelease} — re-save a hold to apply it</span>}
              {/* Release or cancel the last binding hold and the stored deadline SURVIVES by design
                  (the recompute must never write null). Nothing on the screen said so: the date sat
                  there looking derived, under a green "N day(s) left" chip, backed by nothing.
                  Worded WITHOUT "any more" on purpose: the same sentence has to be true of an option
                  that carries a date and has no holds at all, and of one whose last hold was closed
                  or deleted a minute ago. Both mean the identical thing to an operator — nobody is
                  holding these rooms — and the wording must not quietly pick one of them. */}
              {unbackedDeadline && <span className="rounded bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800">⚠ No held rooms behind this deadline. Confirm a hold, or set the date deliberately.</span>}
              {/* "On option with no deadline at all" had no signal whatsoever: none of the three chips
                  below render without a date, so the riskiest state on this screen looked like the
                  calmest one. */}
              {/* …and on a SOLD booking the same emptiness is not a warning at all unless rooms are
                  actually standing at a hotel: a confirmed group with no holds has no reason to own
                  a release date, and a permanent amber chip about one would be pure noise. The board
                  requires a binding line for its own "No deadline" flag, so the two agree. */}
              {!r.option_release_date && (deadlineVocab === "option" || holds.some(holdBinds)) && <span className="rounded bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800">{deadlineVocab === "option" ? "⚠ No release deadline set for this option" : "⚠ No hotel hold deadline set"}</span>}
              {/* The clock chips speak the status's own vocabulary. "release or confirm now" is an
                  OPTION instruction — telling an already-confirmed booking to confirm is the exact
                  thing S3e-4b forbids, so the operational form names the hotel and stops there. */}
              {opt.state === "overdue" && <span className="rounded bg-red-100 px-2 py-1 text-xs font-bold text-red-700">{deadlineVocab === "option" ? `⛔ Overdue by ${Math.abs(opt.daysLeft ?? 0)} day(s) — release or confirm now` : `⛔ ${holdAlertText(deadlineVocab).overdue} by ${Math.abs(opt.daysLeft ?? 0)} day(s)`}</span>}
              {opt.state === "due_soon" && <span className="rounded bg-amber-100 px-2 py-1 text-xs font-bold text-amber-800">{deadlineVocab === "option" ? `⚠ Due in ${opt.daysLeft} day(s)` : `⚠ Hotel release in ${opt.daysLeft} day(s)`}</span>}
              {/* …and the calm chip must not win the row. "12 day(s) left" beside a deadline no hold
                  backs, or one the holds have already moved past, is the reassuring half of a
                  contradiction — the amber chip above is the true half. Overdue/due-soon still
                  render either way: those are warnings, and two warnings do not mislead. */}
              {opt.state === "ok" && !unbackedDeadline && !deadlineDiverged && <span className="rounded bg-emerald-100 px-2 py-1 text-xs font-bold text-emerald-700">{opt.daysLeft} day(s) left</span>}
            </div>
            )}

            {/* HOTEL HOLDS — deadline is derived from the earliest confirmed hold */}
            <div className={deadlineLive ? "mt-4 border-t border-slate-200/70 pt-3" : ""}>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {/* An <h2> like every other panel on this screen, and for the same reason: a
                      screen-reader user navigating by heading skipped the whole hold table, because
                      a styled <div> is not a heading to anything but the eye. Same classes, so
                      nothing moves visually. */}
                  <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Hotel holds</h2>
                  {/* S3e-3 — greyed-out fields and an empty actions column read as a fault unless the
                      screen says why. Two different reasons deserve two different words: the ROLE may
                      only look (Finance), or the RESERVATION itself is closed and nobody may change it. */}
                  {!mayEditHold && <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{holdsReadOnly ? `Read-only — reservation ${r.status}` : "Read-only — your role"}</span>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {/* RP3 addendum — the 10-room GROUP threshold is a group concept; suppress this warning for
                      individual/FIT bookings (the hold-management controls themselves stay: they are valid for an
                      individual hotel booking on option).
                      S3e-3 — and it is an OPTION-time question. This card now also opens on a confirmed,
                      completed, cancelled or archived reservation that carries holds; "below the group
                      threshold" there is a permanent amber alarm about a decision nobody can take any
                      more. The Group and "rooms released" chips beside it are plain facts, so they stay. */}
                  {r.status === "option" && holdSum.belowThreshold && r.market !== "individual" && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">⚠ {holdSum.confirmedRooms} confirmed room(s) — below the 10-room group threshold</span>}
                  {holdSum.isGroup && <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">Group · {holdSum.confirmedRooms} rooms</span>}
                  {holdSum.releasedRooms > 0 && <span className="rounded bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{holdSum.releasedRooms} room(s) released</span>}
                  {/* PFR-E1-B — hidden while a confirmed draft is still on its way. The button used
                      to be safe to leave up because it only existed when the reservation had none;
                      once the table can be empty over holds that DO exist, that stops being true.
                      Pressing it again writes nothing (createDefaultHolds is idempotent) but it
                      answers "the booking does not name a hotel yet" — a second false sentence, on
                      a booking that just named two. Nothing is lost by hiding it: the row below now
                      says what happened, and the button returns the moment the rows do. */}
                  {/* DFB-DIRECT-02 — the gate moved into canOfferDraftFromBooking so the button
                      and the empty row read ONE decision. It still contains everything it did:
                      an empty table, the right to add, and no draft in flight — plus the new
                      question, whether the booking names a hotel the seeder could use. */}
                  {canDraftFromBooking && <button onClick={draftHolds} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">Draft from booking</button>}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  {/* DR-1 — "Stay" sits immediately after the hotel, because that is the question an operator
                        is answering when they read this table: which hotel, which nights. "Release" keeps its
                        own column further right and its own word: it is the deadline for giving the rooms
                        back, not the day the group checks out, and the two must never read as one field. */}
                  <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600"><th className="py-1" scope="col">Hotel</th><th scope="col">Stay</th><th className="text-right" scope="col">Rooms</th><th scope="col">Room type</th><th scope="col">Release date</th><th scope="col">Confirmed</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {/* S3e-2 — the row controls mirror the server matrix in lib/reservation/holdGuards. The UI only
                        hides what the action would refuse anyway; the server action stays the authority. A released
                        or cancelled line is history: it is shown, struck through, and no longer editable. */}
                    {holds.map((h) => {
                      const active = holdIsActive(h);
                      // S3e-3 — everything the row SAYS is computed once, from the shared vocabulary.
                      // `binds` is the same test the deadline uses, so the line and the date above it
                      // can never tell two different stories.
                      const binds = holdBinds(h);
                      // Per-hold clock, run on the RESERVATION's own status so it goes quiet the moment
                      // the option does. A confirmed booking owns its rooms and the release date is
                      // spent; a cancelled or archived one is history. Neither may carry "⛔ Overdue"
                      // beside a live button while the deadline box above it says nothing at all.
                      // It CLASSIFIES ONLY: an overdue hold keeps standing exactly as it is until a
                      // person acts on it — nothing here cancels or releases anything.
                      const hStat = holdDeadlineStatus(r.status, h, today, undefined, r.start_date);
                      const tone = holdStatusTone(h);
                      // Which hold is actually holding the reservation-level deadline in place.
                      const setsDeadline = binds && !!h.release_date && h.release_date === holdSum.derivedRelease;
                      const roomsCaption = holdRoomsCaption(h);
                      // S3e-3 — what closing THIS line does to the reservation-level deadline,
                      // predicted with the SAME deriveOptionRelease the server runs (exactly as
                      // tickConfirmed already does for the Confirmed tick). Only the line that
                      // actually sets the deadline can move it, so every other row stays silent.
                      // The middle case is the one the screen used to hide: when the last binding
                      // hold goes, recomputeOptionRelease deliberately keeps the stored date (it
                      // must never write null), so the reservation goes on showing a deadline with
                      // no rooms behind it. That is said out loud, before the click, not after.
                      const standingDate = r.option_release_date ?? "";
                      const afterClose = setsDeadline ? (deriveOptionRelease(holds.filter((x) => x.id !== h.id)) ?? "") : "";
                      const closeNote = !setsDeadline || standingDate === "" ? ""
                        : afterClose === "" ? `\n\nCareful: this is the only hold behind the ${deadlineWord} ${standingDate}. That date stays on the reservation, but no rooms will be held behind it any more.`
                        : afterClose === standingDate ? ""
                        : `\n\nThe ${deadlineWord} then moves from ${standingDate} to ${afterClose}.`;
                      // DR-C — every mark on this row is addressed by the hold's OWN id, so a
                      // released or re-sorted table can never move one onto a different booking.
                      const hKey = (f: string) => cellKey(h.id, f);
                      /* PFR-HH2 — THE THREE DATE COMMITS, NAMED ONCE AND REACHED FROM BOTH DOORS.
                       *
                       * These bodies are what used to sit inline in each `onBlur`, moved out with
                       * every line intact — the same equality check, the same inversion guard,
                       * the same restore, the same `holdCell`, the same `updateHold`, the same
                       * cell key, and `e.target` still named exactly as it was. Not a new write
                       * path: what changed is only that Tab can now reach the one that exists.
                       *
                       * THERE IS EXACTLY ONE DOOR: the real blur. Tab reaches these only by moving
                       * focus out of the box, which is what makes the blur happen — see
                       * `commitOnKey`. Nothing writes from a key event, so a value that is merely
                       * VISIBLE mid-edit can never be recorded, and no guard here has to try to
                       * tell a finished date from an unfinished one. That question is answered by
                       * focus, which is the only thing that actually knows. */
                      const commitCheckIn = (e: { target: HTMLInputElement }) => {
                        const v = e.target.value || null;
                        if (v === (h.check_in ?? null)) return;
                        if (stayDatesInverted(v, liveStayOut(h))) { e.target.value = h.check_in ?? ""; cellSettle(hKey("check_in"), null, "", "refused"); return refuse(STAY_DATES_INVERTED_HINT); }
                        holdCell(hKey("check_in"), e.target, h.check_in ?? "", () => updateHold(h.id, r.id, { check_in: v }));
                      };
                      const commitCheckOut = (e: { target: HTMLInputElement }) => {
                        const v = e.target.value || null;
                        if (v === (h.check_out ?? null)) return;
                        if (stayDatesInverted(liveStayIn(h), v)) { e.target.value = h.check_out ?? ""; cellSettle(hKey("check_out"), null, "", "refused"); return refuse(STAY_DATES_INVERTED_HINT); }
                        holdCell(hKey("check_out"), e.target, h.check_out ?? "", () => updateHold(h.id, r.id, { check_out: v }));
                      };
                      const commitRelease = (e: { target: HTMLInputElement }) => {
                        const v = e.target.value || null;
                        if (v === (h.release_date ?? null)) return;
                        holdCell(hKey("release_date"), e.target, h.release_date ?? "", () => updateHold(h.id, r.id, { release_date: v }));
                      };
                      return (
                      <tr key={h.id} className={`border-t border-slate-100 ${!active ? "text-slate-600 line-through decoration-slate-400" : h.confirmed ? "" : "text-slate-500"}`}>
                        {/* Blur fires on every tab-through, not only after an edit, so an untouched cell
                            used to fire a full round-trip — and on the rooms cell that round-trip now
                            runs the release check. Comparing against the row first makes leaving a
                            field alone cost nothing and, more to the point, never look like a refusal. */}
                        <td className="py-1 pr-2"><input aria-label="Hotel name" defaultValue={h.hotel_name} disabled={!mayEditHold || !active} onFocus={() => cellForget(hKey("hotel_name"))} onKeyDown={saveOnEnter} onBlur={(e) => { if (e.target.value === h.hotel_name) return; holdCell(hKey("hotel_name"), e.target, h.hotel_name, () => updateHold(h.id, r.id, { hotel_name: e.target.value })); }} className={inp + " w-44 disabled:bg-slate-50 disabled:text-slate-500"} />{cellMark(hKey("hotel_name"))}</td>
                        {/* Blank is not zero. The reader this cell used to have (parse the box, fall back to
                            nought) read an emptied box as a deliberate 0, so clearing the cell and merely
                            tabbing out handed the whole allotment back — a hold still on the table, holding
                            nothing. An unreadable value now puts the stored number straight back in the box
                            and says what is standing there; updateHold is never called, so there is nothing
                            to undo. The raw compare comes FIRST because a 0-room draft row would otherwise
                            refuse a keyboard walk across it — untouched must always cost nothing, valid or
                            not. The old expression is described rather than quoted for the same reason as in
                            addHd: the structural guard bans it as a literal string, comments included. */}
                        {/* DR-1 — the stay, editable in place. Both fields are ordinary `edit` rights in
                            holdGuards (check_in / check_out : "edit"), and they travel through the SAME
                            updateHold action as every other cell — no new write path. onBlur, not
                            onChange, for the reason the release cell already documents: a date input
                            fires change on every keystroke, so typing a year would save four times.
                            The label above each input is the operator's word, not the column name. */}
                        <td className="whitespace-nowrap py-1 pr-2">
                          {/* ALPHA FIX B — the cross-field `max`/`min` that used to sit on these two
                              inputs are GONE, and the sentence they were added under ("hints, not a
                              gate: a typed out-of-range value still reaches the action") was wrong in
                              the way that mattered. A native date picker GREYS OUT everything past
                              `max`: the operator clicks the day they want, nothing is selected, the
                              picker closes and the field still holds the old value. Blur then fires,
                              `v` equals the stored value, the equality check one line down returns
                              early — and the attempted edit vanishes with no request, no error and no
                              change. That is precisely the alpha report: "works the first time" (with
                              one side still blank there IS no constraint) and then silently refuses to
                              persist once both dates are set.

                              Both constraints had to go, not one: `min` on check-out blocks moving a
                              stay EARLIER in exactly the same silent way if the operator starts with
                              the check-out. What replaces them refuses OUT LOUD instead — the pair is
                              checked here, the field is put back to the value that is actually stored
                              so the screen never shows an unsaved date, and the message names the
                              order to use. Inversion still cannot be written: this check, then
                              parseStayDates on the server, then 0078's own CHECK. */}
                          <div className="flex items-center gap-1">
                            <input type="date" aria-label="Hold check-in" title="Check-in" ref={(el) => { stayBox(h.id).in = el; }} defaultValue={h.check_in ?? ""} disabled={!mayEditHold || !active} onFocus={() => cellForget(hKey("check_in"))} onKeyDown={commitOnKey} onBlur={(e) => commitCheckIn(e)} className={inp + " w-[8.5rem] disabled:bg-slate-50 disabled:text-slate-500"} />
                            <span aria-hidden="true" className="text-slate-400">&rarr;</span>
                            <input type="date" aria-label="Hold check-out" title="Check-out" ref={(el) => { stayBox(h.id).out = el; }} defaultValue={h.check_out ?? ""} disabled={!mayEditHold || !active} onFocus={() => cellForget(hKey("check_out"))} onKeyDown={commitOnKey} onBlur={(e) => commitCheckOut(e)} className={inp + " w-[8.5rem] disabled:bg-slate-50 disabled:text-slate-500"} />
                          </div>
                          {/* The written stay, under the inputs: "10 Sep → 12 Sep · 2 nights". This is the
                              line that makes a split stay readable at a glance without reading two date
                              pickers. Nights are REPORTED from the two dates, never assumed — a half
                              written stay says so instead of counting. */}
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {stayLabel(h)}{stayNights(h) !== null && <span> · {stayNights(h)} night{stayNights(h) === 1 ? "" : "s"}</span>}
                          </div>
                          {/* DR-C — one mark per date, NAMED, because two boxes share this cell and an
                              unlabelled tick under them would not say which of the two it belongs to. */}
                          <div className="flex flex-wrap gap-x-3">{cellMark(hKey("check_in"), "Check-in")}{cellMark(hKey("check_out"), "Check-out")}</div>
                        </td>
                        <td className="text-right"><input type="number" aria-label="Rooms held" min={1} step={1} defaultValue={h.rooms} disabled={!mayEditHold || !active} onFocus={() => cellForget(hKey("rooms"))} onKeyDown={saveOnEnter} onBlur={(e) => { const raw = e.target.value; if (raw === String(h.rooms)) return; const got = readRoomsInput(raw, h.rooms); if (got.problem !== null) { e.target.value = String(h.rooms); cellSettle(hKey("rooms"), null, "", "refused"); refuse(got.problem); return; } const v = got.rooms; if (v === h.rooms) return; holdCell(hKey("rooms"), e.target, String(h.rooms), () => updateHold(h.id, r.id, { rooms: v })); }} className={inp + " w-16 text-right disabled:bg-slate-50 disabled:text-slate-500"} />{cellMark(hKey("rooms"))}</td>
                        {/* S3e-3 — SNG / DBL / TWN / DBL+EXB / TRPL is what an operator actually says to
                            a hotel, so it belongs on the line rather than buried in a note. The picker is
                            built from the SAME list the server validates against, so it can never offer a
                            value the action would reject; and it does not write when nothing changed, so
                            opening and closing the list costs nothing.
                            Read-only rows show the WORD, not a greyed-out dropdown: a disabled control
                            still reads as something you might be able to use. The word also keeps any
                            unexpected stored value visible instead of folding it into "Other". */}
                        <td className="pr-2 no-underline">
                          {mayEditHold && active ? (
                            <select aria-label="Hold room type" defaultValue={holdRoomTypeValue(h.room_type)} onChange={(e) => { if (e.target.value === holdRoomTypeValue(h.room_type)) return; holdCell(hKey("room_type"), e.target, holdRoomTypeValue(h.room_type), () => updateHold(h.id, r.id, { room_type: e.target.value })); }} className={inp + " w-[5.5rem]"}>
                              {HOLD_ROOM_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                            </select>
                          ) : (
                            <span className="text-xs font-semibold">{holdRoomTypeLabel(h.room_type)}</span>
                          )}
                          {cellMark(hKey("room_type"))}
                        </td>
                        {/* onBlur, NOT onChange. A date input fires `change` on EVERY keystroke once its three
                            segments are filled, so typing the year 2026 would save four holds updates in a row —
                            0002, 0020, 0202, then 2026 — and roll each garbage deadline up to the reservation.
                            The two cells to the left already commit on blur; this one now matches them.
                            No `title` here either: HHR-01 replaced the disabled box with words, so the
                            reason is now READ, not hovered — and a tooltip on the live box would only
                            repeat the column heading. */}
                        {/* HHR-01 — A DEAD BOX IS NOT A REFUSAL.
                            Moving a release date is `extend` (Supervisor+), so for everyone below it
                            this was a DISABLED date input — a control that looks like a control,
                            accepts a click, opens nothing, sends nothing and says nothing. That is
                            the one place on this row where "the edit made no request at all" was
                            real, and it is indistinguishable from a save that quietly failed.
                            It now reads as what it is: the stored date as TEXT, with the reason
                            beside it, exactly the way the room-type cell already drops its dropdown
                            for a reader. The caption under the table keeps the fuller rule. */}
                        <td>{mayExtendHold && active ? (
                          <input type="date" aria-label="Hold release date" defaultValue={h.release_date ?? ""} onFocus={() => cellForget(hKey("release_date"))} onKeyDown={commitOnKey} onBlur={(e) => commitRelease(e)} className={inp} />
                        ) : (
                          <span className="block text-xs font-semibold">{h.release_date ?? STAY_UNKNOWN}<span className="block font-normal text-[10px] leading-tight text-slate-500">{active ? HOLD_RELEASE_READ_ONLY : HOLD_RELEASE_CLOSED}</span></span>
                        )}{cellMark(hKey("release_date"))}</td>
                        {/* Un-ticking a hold the hotel has ALREADY confirmed is a release wearing a
                            checkbox: holdGuards.unholdAction maps {confirmed:false} on a binding row to
                            the `release` right, so the server bounces it for a Regular. A live-looking
                            box whose save is then refused is exactly what this slice exists to stop, so
                            the box carries that right too — but only while the hold actually BINDS.
                            Ticking a Waiting hold up to Held stays an ordinary edit and stays theirs. */}
                        <td><input type="checkbox" aria-label="Hotel hold confirmed" checked={h.confirmed} disabled={busy || !mayEditHold || !active || (binds && !mayReleaseHold)} onChange={(e) => tickConfirmed(h, e.target.checked)} className="h-4 w-4 accent-[#16a9c7]" /></td>
                        {/* S3e-3 — ONE word per state, taken from the shared vocabulary, so the table,
                            the confirmations and the tests cannot drift apart. The per-hold clock only
                            appears on a hold that actually BINDS, and only while the RESERVATION's
                            deadline is still ACTIONABLE (S3e-4b: a live status whose tour has not
                            started): counting days on a Waiting, Released or Cancelled line — or on any
                            line of a closed booking, or of a tour already under way — would invent
                            urgency that does not exist, because no room is standing behind it and
                            nothing can be released any more. The chip takes its WORDS from the same
                            vocabulary as the deadline above it, so one reservation cannot be told
                            "Overdue" here and "Hotel release overdue" three lines higher. And an overdue
                            chip is a WARNING and nothing else — no hold is ever released or cancelled
                            automatically, however late it is. */}
                        <td className="whitespace-nowrap pr-2 text-xs no-underline">
                          <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${tone === "held" ? "bg-emerald-100 text-emerald-700" : tone === "waiting" ? "bg-amber-50 text-amber-900" : "bg-slate-100 text-slate-500"}`}>{holdStatusLabel(h)}</span>
                          {hStat.state === "overdue" && <span className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-bold text-red-700">{deadlineVocab === "option" ? `⛔ Overdue by ${Math.abs(hStat.daysLeft ?? 0)} day(s)` : `⛔ ${holdAlertText(deadlineVocab).overdue} by ${Math.abs(hStat.daysLeft ?? 0)} day(s)`}</span>}
                          {hStat.state === "due_soon" && <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-bold text-amber-800">{deadlineVocab === "option" ? `⚠ Due in ${hStat.daysLeft} day(s)` : `⚠ Hotel release in ${hStat.daysLeft} day(s)`}</span>}
                          {setsDeadline && <span className="ml-1 text-[11px] font-semibold text-slate-500">sets the deadline above</span>}
                          {roomsCaption && <span className="ml-1 text-[11px] text-slate-500">{roomsCaption}</span>}
                        </td>
                        <td className="whitespace-nowrap text-right no-underline">
                          {/* Release and Cancel were one-way streets on screen: a mis-click, or a hotel that
                              changes its mind an hour later, left the line frozen with nothing but ✕ (Admin
                              only) beside it — so the real recovery was "delete the history and retype it".
                              The server has always allowed the way back (assertHoldNotClosed lets exactly the
                              role that could close it re-open it); only the button was missing. The gate here
                              mirrors that function branch for branch — released needs `release`, cancelled
                              needs `cancel` — so the screen never offers a click the action would refuse.
                              It returns the hold to Waiting, never straight to Held: the hotel has to say yes
                              again, and Waiting binds no date, so no deadline moves behind the user's back. */}
                          {!active && (h.status === "cancelled" ? mayCancelHold : mayReleaseHold) && <button onClick={() => confirmWrap("Re-open this hold? It goes back to Waiting — confirm it again once the hotel does.", () => updateHold(h.id, r.id, { status: "requested" }))} disabled={busy} className="mr-2 text-xs font-semibold text-slate-600 hover:text-[#16a9c7] disabled:opacity-50">Re-open</button>}
                          {/* S3e-3 — RELEASE and CANCEL both close a line, and on screen they read as
                              the same button twice. They are not the same fact:
                                Release — the hotel DID hold the rooms and we hand them back.
                                Cancel  — the hold is dead: never granted, or no longer valid.
                              Each question now names its own case first, then names the OTHER button,
                              so a wrong click is caught before it lands rather than after. Short lines
                              on purpose: the people reading this work in their second or third
                              language. Neither one erases anything — only ✕ removes the history. */}
                          {active && mayReleaseHold && <button onClick={() => confirmWrap(`Release — give the rooms back to the hotel.\n\nUse this when the hotel really held the rooms and we do not need them any more.\nIf the rooms were never given, use Cancel instead.\n\nThe line stays on the reservation, so the history is kept.${closeNote}\n\nRelease this hold?`, () => releaseHold(h.id, r.id))} disabled={busy} title="The hotel held the rooms — hand them back" className="mr-2 text-xs font-semibold text-slate-600 hover:text-[#16a9c7] disabled:opacity-50">Release</button>}
                          {active && mayCancelHold && <button onClick={() => confirmWrap(`Cancel — this hold is no longer valid.\n\nUse this when the hotel never gave the rooms, or the request is dead.\nIf the hotel did hold rooms for us, use Release instead.\n\nThe line stays on the reservation, so the history is kept.${closeNote}\n\nCancel this hold?`, () => cancelHold(h.id, r.id))} disabled={busy} title="Never granted, or no longer valid" className="mr-2 text-xs font-semibold text-slate-600 hover:text-amber-700 disabled:opacity-50">Cancel</button>}
                          {mayDeleteHold && <button onClick={() => confirmWrap(`Delete this hold for good?\n\nThe line and its history disappear from the reservation.\nRelease (rooms given back) or Cancel (hold not valid) keep the record — almost always the better choice.${closeNote}\n\nDelete?`, () => deleteHold(h.id, r.id))} disabled={busy} title="Delete permanently — Release or Cancel keeps the history" className="text-xs text-slate-500 hover:text-red-600 disabled:opacity-50" aria-label="Delete permanently">✕</button>}
                        </td>
                      </tr>
                      );
                    })}
                    {/* colSpan follows the EIGHT headers above (Room type joined them in S3e-3,
                        Stay in DR-1);
                        a short row would leave a ragged gap where the table ought to be empty.
                        "yet" belongs to a booking that still has a future — on a cancelled or
                        archived one the honest statement is that none was ever recorded. */}
                    {/* PFR-E1-B — the empty state may not assert emptiness over a draft it has been
                        told succeeded. `holdsDraftPending` is true only in that one state, and the
                        sentence it swaps in says what happened, that it is saved, and what to do if
                        the rows still do not arrive. It is not an error: nothing failed, so it wears
                        the amber "not yet confirmed on screen" tone this screen already uses for
                        landed-but-unshown, never the red of a refusal. */}
                    {/* DFB-DIRECT-02 — the plain sentence is built from the SAME decision the
                        button is rendered from, so the row cannot offer "Draft from the booking"
                        on a reservation where that button does not exist. On a direct booking it
                        points at the only route that works: the Add form directly below. */}
                    {holds.length === 0 && <tr><td colSpan={8} className="py-2 text-center text-slate-500">{holdsDraftPending
                      ? <span role="status" className="font-semibold text-amber-800">{holdsDraftPendingText(draftedHolds ?? 0)}</span>
                      : holdsEmptyStateText({ holdsReadOnly, mayAddHold, canDraftFromBooking })}</td></tr>}
                  </tbody>
                </table>
              </div>
              {mayAddHold && (
                <>
                <div className="mt-2 flex flex-wrap items-end gap-2">
                  <input aria-label="New hold hotel" placeholder="Hotel" value={hd.hotelName} onChange={(e) => setHd({ ...hd, hotelName: e.target.value })} className={inp + " w-44"} />
                  {/* DR-1 — the stay is asked for HERE, next to the hotel, because the hotel's answer
                      ("we can hold you 10th to 12th") arrives as one sentence. addHold has accepted
                      checkIn / checkOut since 0078; the form simply never offered them, so every hold
                      was born with no stay and somebody had to go back and fill it in. Both are
                      optional: a hold whose dates are not settled yet is still worth writing down. */}
                  <label className="text-[11px] text-slate-600">Check-in<input type="date" aria-label="New hold check-in" value={hd.checkIn} onChange={(e) => setHd({ ...hd, checkIn: e.target.value })} className={inp + " block w-[9rem]"} /></label>
                  <label className="text-[11px] text-slate-600">Check-out<input type="date" aria-label="New hold check-out" value={hd.checkOut} onChange={(e) => setHd({ ...hd, checkOut: e.target.value })} className={inp + " block w-[9rem]"} /></label>
                  <input type="number" aria-label="New hold rooms" min={1} step={1} placeholder="Rooms" value={hd.rooms} onChange={(e) => setHd({ ...hd, rooms: e.target.value })} className={inp + " w-20"} />
                  {/* S3e-3 — the room type is asked for HERE, while the hold is being written down,
                      because that is the moment the operator has the hotel's answer in front of them.
                      Same list as the row picker and as the server's own check, so nothing offered
                      here can be refused on save. It never starts empty: "Other" is the default the
                      server would apply anyway, so an operator who does not know yet is not blocked. */}
                  <select aria-label="New hold room type" value={hd.roomType} onChange={(e) => setHd({ ...hd, roomType: e.target.value })} className={inp + " w-[5.5rem]"}>
                    {HOLD_ROOM_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                  {/* Choosing a deadline is an `extend`, so the create form offers it to the same
                      roles the server does — otherwise the field would simply be rejected on save. */}
                  {mayExtendHold
                    ? <input type="date" aria-label="New hold release date" value={hd.releaseDate} onChange={(e) => setHd({ ...hd, releaseDate: e.target.value })} className={inp} />
                    /* NOT "suggested automatically": the suggestion is anchored on the booking's own
                       start date and is deliberately withheld when that anchor has already passed,
                       because inventing an already-overdue deadline is worse than none. */
                    : <span className="text-xs text-slate-500">Release date is suggested from the booking dates where one can be — Supervisor or above can set it explicitly.</span>}
                  <button onClick={addHd} disabled={busy || !hd.hotelName.trim() || addStayInverted} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:opacity-50">+ Add hold</button>
                </div>
                {/* PFR-F2 — THE REASON, beside the controls, the moment the pair reads backwards.
                    A grey button is not an explanation. Worse, disabling it makes the refusal that
                    `addHd` already carries unreachable: it is written for the click, and there is
                    no click. The alpha tester met exactly that — a dead button and no cause.
                    So the sentence is rendered from STATE, not from an event, and it is the HINT
                    rather than the bare refusal, because a message that only says "no" leaves the
                    operator to work out unaided which end of the stay to move. It is the same
                    sentence the row editor above already shows, taken from the same constant, so
                    the two doors into the same mistake cannot start saying different things.
                    role="alert" so it is announced when it appears — a disabled button cannot take
                    focus, so aria-describedby on the button would never be read out. */}
                {addStayInverted && (
                  <p role="alert" className="mt-1 text-xs font-semibold text-red-700">⛔ {STAY_DATES_INVERTED_HINT}</p>
                )}
                </>
              )}
              {/* S3e-3 — ONE idea per line. This was a single paragraph of six sentences, and the
                  people who have to act on it are reading English as a second or third language;
                  they stopped at the second sentence. Nothing here is watered down — the same rules,
                  cut where they were already separate thoughts. */}
              <p className="mt-2 text-xs text-slate-500">Deadline = earliest release date among <b>binding</b> holds. A hold binds once it is confirmed (Held); Waiting, Released and Cancelled holds never bind. When nothing binds, the deadline above is left exactly as it stands — it is not cleared, and no rooms stand behind it.</p>
              {/* The two words must be separable BEFORE the dialog opens, not only inside it. */}
              <p className="mt-1 text-xs text-slate-500"><b>Release</b> = the hotel held the rooms and we give them back. <b>Cancel</b> = the hold is not valid — never granted, or dead. Both keep the line on the reservation and both ask first; only ✕ removes a line for good.</p>
              <p className="mt-1 text-xs text-slate-500">Ticking <b>or un-ticking</b> Confirmed changes which date is derived — you are asked first whenever that would move the deadline already on the reservation, and the question names the date it would move to. A hold that is due or overdue is <b>never</b> released or cancelled by the system; the warning waits for a person.</p>
              <p className="mt-1 text-xs text-slate-500">Raising the room count is an ordinary allotment change; cutting it on a hold that binds gives hotel space back, so it needs the same authority as Release. Released and Cancelled lines can be re-opened to Waiting by whoever could have closed them.</p>
              {/* Two different reasons for a read-only table deserve two different sentences.
                  Telling a Supervisor "your role cannot" on an archived booking is simply untrue,
                  and it sends them to an administrator to fix a permission that is not the cause. */}
              {holdsReadOnly && <p className="mt-1 text-xs text-slate-500">This reservation is <b>{r.status}</b>. Its hotel holds are kept as a record and can no longer be changed — by any role.</p>}
              {!holdsReadOnly && !mayEditHold && <p className="mt-1 text-xs text-slate-500">Your role can view hotel holds but not change them.</p>}
              {/* Why the actions column is empty for a Regular — an unexplained blank reads as a bug. */}
              {mayEditHold && !mayReleaseHold && <p className="mt-1 text-xs text-slate-500">Releasing, cancelling and moving a release date are Supervisor-and-above actions. Confirming a hold stays yours — but because a confirmed hold binds its date, you are asked before that moves the deadline already on the reservation. Un-ticking Confirmed on a hold that is already Held gives the rooms back, so that box closes to you once the hotel has confirmed it — a Supervisor un-ticks it, or uses Release. Cutting the rooms on a hold that binds hands that space back, so it needs the same authority as Release; raising them does not.</p>}
            </div>
          </section>
        )}

        {/* S3e-5 — advisory rooming-vs-holds comparison, server-rendered by the page.
            Renders nothing when the page passes nothing. Display only: it blocks no
            document and releases nothing — see RoomingHoldsAdvisory.tsx. */}
        {props.roomingAdvisory}

        {/* P&L — finance roles only (Admin/Master/Finance) */}
        {showProfit && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Reservation P&amp;L (USD)</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {/* REVTIER01 — "not shown" reads as a state, the way "Profit not calculated" already
                does two lines down. A dash would read as zero, and zero is a claim. */}
            {props.revenueUnavailable
              ? <Stat label="Revenue" value="Revenue not shown" hint={props.revenueUntranslated ? "the sale currency has no exchange rate on file, so the sale cannot be valued in USD" : props.revenueSource} hintColor={props.revenueUntranslated ? "text-amber-700" : undefined} />
              : <Stat label="Revenue" value={usd(pl.revenue)} hint={props.revenueSource} hintColor={props.revenueEstimated ? "text-amber-700" : undefined} />}
            <Stat label="Supplier cost" value={usd(pl.cost)} hint={costTotal.complete ? `${activeLines.length} lines` : `${activeLines.length} lines · ${untranslatedNote(costTotal)}`} hintColor={costTotal.complete ? undefined : "text-amber-700"} />
            <Stat label="Commission" value={usd(pl.commission)} hint={commTotal.complete ? undefined : untranslatedNote(commTotal)} hintColor={commTotal.complete ? "text-emerald-700" : "text-amber-700"} />
            {props.revenueUnavailable
              ? <Stat label="Profit" value="Profit not calculated" hint={props.revenueUntranslated ? "the sale currency has no exchange rate on file" : "revenue is not known for this reservation"} />
              : activeLines.length === 0
              ? <Stat label="Profit" value="Profit not calculated" hint="no supplier costs entered yet" />
              : props.revenueEstimated
              ? <Stat label="Provisional profit" value={usd(pl.profit)} hint="based on an estimated revenue — no tier was recorded at conversion" hintColor={pl.profit < 0 ? "text-red-600" : "text-amber-700"} />
              /* MONEYCURR-04 — a profit computed from a cost total that left money out is not the
                 profit. It keeps its figure, because the translated part is real, and it stops
                 presenting itself as a finished one. */
              : !pl.complete
              ? <Stat label="Incomplete profit" value={usd(pl.profit)} hint="some amounts have no exchange rate on file and are excluded — see the note below" hintColor="text-amber-700" />
              : <Stat label="Provisional profit" value={usd(pl.profit)} hintColor={pl.profit < 0 ? "text-red-600" : "text-emerald-700"} />}
          </div>
          {!plGap.complete && (
            <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800">{untranslatedWarning(plGap)}</p>
          )}
          <p className="mt-2 text-xs text-slate-500">Profit = revenue − supplier cost + commissions, in USD at the quotation&apos;s FX snapshot. Includes penalties: supplier penalty as a cost line, partner penalty/retention as an income line. Cancelled bookings show revenue 0 (retained charges only).</p>
        </section>
        )}

        {(props.blackouts?.length ?? 0) > 0 && (
          <div className={`rounded-xl border px-4 py-2.5 text-sm ${props.blackouts!.some((b) => b.kind === "hard") ? "border-red-300 bg-red-50 text-red-800" : "border-amber-300 bg-amber-50 text-amber-800"}`}>
            <div className="font-semibold">⚠ Blackout dates overlap this tour</div>
            <ul className="mt-1 space-y-0.5">
              {props.blackouts!.map((b, i) => (
                <li key={i}>{b.kind === "hard" ? "⛔" : "•"} <b>{b.name}</b> — {blackoutPlace(b)} · {b.from_date} → {b.to_date}{b.note ? ` (${b.note})` : ""}</li>
              ))}
            </ul>
          </div>
        )}

        {lock && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
            🔒 Tour has started — prices and costs are locked for your role. Only <b>Finance</b>, <b>Master</b> or <b>Admin</b> can edit them now.
          </div>
        )}

        {/* Direct reservations (PR-2): Services panel — undefined for quote-based reservations,
            so the quote layout is byte-identical. Sits right above the cost sheet it mirrors into. */}
        {props.directServices}

        {/* COST LINES */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            {/* COST-DIALOG-01 addendum — the focus FALLBACK. After a successful delete the ✕ that
                opened the dialog no longer exists, so there is nothing to hand focus back to. This
                heading is the sane landing place: it names the table the operator was working in,
                and `tabIndex={-1}` makes it focusable programmatically without adding a tab stop. */}
            <h2 id="supplier-cost-lines-heading" tabIndex={-1} className="text-sm font-bold uppercase tracking-wide text-[#1b2c46] outline-none">Supplier cost lines</h2>
            {/* direct reservations have no quotation to draft from — the panel above feeds this sheet */}
            {/* PFR-AC2 — the `lines.length === 0` gate is GONE, and removing it is the whole reason
                this button still has a job. Conversion now writes the HOTEL cost lines by itself,
                so an empty table stopped meaning "nothing has been drafted from the quotation" —
                after a conversion it is never empty. Left as it was, the one control that drafts
                the meals, entrances and guide fees would have vanished the instant the booking was
                converted, and the operator would have typed every one of them by hand: more manual
                work than before the automation, on the screen the automation was built for.
                It is NOT replaced by a cleverer client-side test. Deciding what is still draftable
                means reading the snapshot and applying the top-up rule, which is the server's job;
                a second copy of that rule here is exactly the drift this project refuses. The
                button asks and `createDefaultCostLines` answers — and one of its three authored
                answers is "already has cost lines, so nothing was drafted". A press when nothing
                is missing is therefore safe, self-explaining, and never a duplicate. */}
            {!props.directServices && <button onClick={generate} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">Draft from quotation</button>}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-1.5" scope="col">Category</th>{coWork && <th scope="col">Office</th>}<th scope="col">Description</th><th className="text-right" scope="col">Amount</th><th scope="col">Cur</th><th className="text-right" scope="col">USD</th><th scope="col">Status</th><th></th></tr></thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={l.id} className={`border-t border-slate-100 ${l.status === "cancelled" ? "opacity-50" : ""}`}>
                    <td className="py-1.5 pr-2"><select value={l.category} onChange={(e) => setField(i, { category: e.target.value })} className={inp + " w-28"}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></td>
                    {coWork && <td className="pr-2"><select value={l.office_id} disabled={busy || lock} onChange={(e) => { const prev = l.office_id; const next = e.target.value; const seedRow = costSeed.find((s) => s.id === l.id); const otherEdits = seedRow ? costRowDirtyFields(seedRow, l).filter((f) => f !== "office_id") : []; setField(i, { office_id: next }); withCorrectionReason(`the cost line "${(l.description || "Cost").slice(0, 60)}"`, () => { wrapMoney(async () => { const res = await updateCostLine(l.id, r.id, { office_id: next }, correctionReason()); if (!res.ok) throw asRefusal(res.message); setMsg(`Office saved for cost line: ${(l.description || "Cost").slice(0, 60)}.${otherEdits.length ? " " + COST_LINE_OTHER_EDITS_UNSAVED : ""}`); }).then((res) => { if (res === "refused") setField(i, { office_id: prev }); }); }, () => setField(i, { office_id: prev })); }} className={inp + " w-24 disabled:opacity-60"}>{(props.offices ?? []).map((o) => <option key={o.id} value={o.id}>{o.code || o.name}</option>)}</select></td>}
                    <td className="pr-2">
                      {linkedCost.has(l.id) && <div className="text-[10px] font-bold uppercase tracking-wide text-[#0c6f84]" title="Created by a service line — edit the sale/net in the Services panel; Finance may adjust the actual amount here.">from service line</div>}
                      <input value={l.description} onChange={(e) => setField(i, { description: e.target.value })} className={inp + " w-full"} />
                    </td>
                    <td><input type="number" step="any" value={l.amount} onChange={(e) => setField(i, { amount: parseFloat(e.target.value) || 0 })} className={inp + " w-24 text-right tabular-nums"} /></td>
                    <td><input value={l.currency} onChange={(e) => setField(i, { currency: e.target.value })} className={inp + " w-16"} /></td>
                    <td className="text-right tabular-nums text-slate-500">{usdCell(Number(l.amount), l.currency)}</td>
                    <td><select value={l.status} onChange={(e) => setField(i, { status: e.target.value })} className={inp + " w-28"}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></td>
                    <td className="whitespace-nowrap text-right">
                      <button onClick={() => saveLine(l)} disabled={busy || lock} className="rounded px-1.5 py-0.5 text-xs font-semibold text-[#0c6f84] hover:underline disabled:opacity-50">save</button>
                      <button onClick={() => del(l.id, l.description)} disabled={busy || lock || linkedCost.has(l.id)} title={linkedCost.has(l.id) ? "Owned by a service line — cancel the service line in the panel above instead." : undefined} className="ml-1 text-xs text-slate-500 hover:text-red-600 disabled:opacity-50" aria-label="Remove">✕</button>
                    </td>
                  </tr>
                ))}
                {/* COST-EMPTY-01 — THE UNSAVED ROW. It sits in the same table, in the same
                    columns, because an operator who has just pressed Add is looking at the table
                    and a form somewhere else is a form they will not find. What separates it from
                    a real row is stated three ways rather than left to a colour: the tinted band,
                    the "not saved yet" label where the "from service line" label goes on a real
                    row, and the note under the table. The two controls are the two things that can
                    happen to it — save writes it, ✕ throws it away — and neither is a delete, so
                    there is no confirm dialog: nothing exists to confirm the loss of. */}
                {costDraft && (
                  <tr className="border-t border-slate-100 bg-[#e8f7fa]">
                    <td className="py-1.5 pr-2"><select value={costDraft.category} onChange={(e) => setDraftField({ category: e.target.value })} disabled={busy || lock} className={inp + " w-28"}>{CATS.map((c) => <option key={c}>{c}</option>)}</select></td>
                    {coWork && <td className="pr-2"><select value={costDraft.office_id} onChange={(e) => setDraftField({ office_id: e.target.value })} disabled={busy || lock} className={inp + " w-24"}>{(props.offices ?? []).map((o) => <option key={o.id} value={o.id}>{o.code || o.name}</option>)}</select></td>}
                    <td className="pr-2">
                      <div className="text-[10px] font-bold uppercase tracking-wide text-[#0c6f84]">not saved yet</div>
                      <input value={costDraft.description} onChange={(e) => setDraftField({ description: e.target.value })} disabled={busy || lock} placeholder="What is this cost for? (supplier or service)" className={inp + " w-full"} aria-label="New cost line description" />
                    </td>
                    <td><input type="number" step="any" value={costDraft.amount} onChange={(e) => setDraftField({ amount: e.target.value })} disabled={busy || lock} className={inp + " w-24 text-right tabular-nums"} aria-label="New cost line amount" /></td>
                    <td><input value={costDraft.currency} onChange={(e) => setDraftField({ currency: e.target.value })} disabled={busy || lock} className={inp + " w-16"} aria-label="New cost line currency" /></td>
                    <td className="text-right tabular-nums text-slate-500">{usdCell(parseFloat(costDraft.amount) || 0, costDraft.currency)}</td>
                    <td><select value={costDraft.status} onChange={(e) => setDraftField({ status: e.target.value })} disabled={busy || lock} className={inp + " w-28"}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></td>
                    <td className="whitespace-nowrap text-right">
                      <button onClick={saveDraft} disabled={busy || lock} className="rounded px-1.5 py-0.5 text-xs font-semibold text-[#0c6f84] hover:underline disabled:opacity-50">save</button>
                      <button onClick={cancelDraft} disabled={busy} title="Discard this line. Nothing has been written to the reservation." className="ml-1 text-xs text-slate-500 hover:text-red-600 disabled:opacity-50" aria-label="Discard unsaved cost line">✕</button>
                    </td>
                  </tr>
                )}
                {lines.length === 0 && !costDraft && <tr><td colSpan={coWork ? 8 : 7} className="py-4 text-center text-slate-500">{props.directServices ? "No cost lines yet — a line appears automatically when a service above has a supplier cost; add lines manually only for internal expenses." : "No cost lines yet. Draft from the quotation or add manually."}</td></tr>}
              </tbody>
              <tfoot><tr className="border-t-2 border-slate-300"><td colSpan={coWork ? 5 : 4} className="py-2 text-right font-bold uppercase text-slate-500">Total cost (USD)</td><td className="py-2 text-right font-extrabold text-[#1b2c46] tabular-nums">{usd(costUSD)}{gapLine(costTotal)}</td><td colSpan={2}></td></tr></tfoot>
            </table>
          </div>
          <button onClick={add} disabled={busy || lock || costDraft !== null} title={costDraft ? "Save or discard the new cost line first." : undefined} className="mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7] disabled:opacity-50">+ Add cost line</button>
          {costDraft && <p className="mt-2 text-xs text-slate-600">This line is <b>not on the reservation yet</b>. Press <b>save</b> on the row to add it, or ✕ to discard it — nothing has been written.</p>}
          {coWork && showProfit && apOffices.length > 0 && (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
              <div className="mb-1 font-semibold uppercase tracking-wide text-slate-500">Supplier AP by office (co-work)</div>
              <div className="flex flex-wrap gap-2">
                {apOffices.map((o) => (
                  <div key={o.officeId} className="rounded-lg border border-slate-200 bg-white px-3 py-1.5">
                    <div className="font-semibold text-slate-700">{officeName(o.officeId)}</div>
                    <div className="text-slate-500">cost {usd(o.cost)} · paid {usd(o.paid)} · <span className={Math.abs(o.ap) < 0.01 ? "text-slate-500" : "font-semibold text-red-600"}>AP {usd(o.ap)}</span></div>
                    {/* MONEYCURR-04 — each office carries ONLY its own untranslatable money, so a
                        gap on one office can never appear under another. */}
                    {gapLine(asGap(o))}
                  </div>
                ))}
              </div>
              <p className="mt-1 text-slate-500">Each operating office&apos;s own supplier payables (incl. a virtual office). Assign a cost line&apos;s office in the table above.</p>
            </div>
          )}
        </section>

        {/* COST-SHEET RECONCILIATION */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-1 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Cost-sheet reconciliation</h2>
            {reconT.unexplained > 0 && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">⚠ {reconT.unexplained} variance(s) need a reason</span>}
          </div>
          <p className="mb-3 text-xs text-slate-500">Expected = the sold/calculated cost; Actual = what the supplier charged (the amount above). Set a reason for any variance.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-1" scope="col">Line</th><th className="text-right" scope="col">Expected</th><th className="text-right" scope="col">Actual</th><th className="text-right" scope="col">Variance (USD)</th><th scope="col">Reason</th></tr></thead>
              <tbody>
                {activeLines.map((l) => {
                  const i = lines.findIndex((x) => x.id === l.id);
                  const rc = lineRecon(l, props.fx);
                  // MONEYCURR-04 — an untranslatable line used to reconcile to EXACTLY 0.00, because
                  // expected and actual were both its face value. A variance of zero is a clean bill
                  // of health, and it was being issued to money nobody could price.
                  const off = rc.varianceUSD !== null && Math.abs(rc.varianceUSD) >= 0.01;
                  return (
                    <tr key={l.id} className="border-t border-slate-100">
                      <td className="py-1 pr-2 text-slate-700">{l.description}</td>
                      <td className="text-right"><input type="number" step="any" value={l.expected_amount} disabled={busy || lock} onChange={(e) => setField(i, { expected_amount: parseFloat(e.target.value) || 0 })} onBlur={() => saveLine(lines[i])} className={inp + " w-24 text-right tabular-nums disabled:opacity-60"} /> <span className="text-[11px] text-slate-500">{l.currency}</span></td>
                      <td className="text-right tabular-nums text-slate-600">{Number(l.amount).toLocaleString("en-US")} {l.currency}</td>
                      <td className={`text-right tabular-nums font-semibold ${!off ? "text-slate-500" : (rc.varianceUSD ?? 0) > 0 ? "text-red-600" : "text-emerald-700"}`}>{rc.varianceUSD === null ? <span className="font-normal text-amber-700">{NOT_TRANSLATED_CELL}</span> : off ? (rc.varianceUSD > 0 ? "+" : "") + rc.varianceUSD.toLocaleString("en-US") : "—"}</td>
                      <td><select value={l.variance_reason ?? "none"} disabled={busy || lock} onChange={(e) => { const prev = l.variance_reason; const next = e.target.value; const seedRow = costSeed.find((s) => s.id === l.id); const otherEdits = seedRow ? costRowDirtyFields(seedRow, l).filter((f) => f !== "variance_reason") : []; setField(i, { variance_reason: next }); withCorrectionReason(`the cost line "${(l.description || "Cost").slice(0, 60)}"`, () => { wrapMoney(async () => { const res = await updateCostLine(l.id, r.id, { variance_reason: next }, correctionReason()); if (!res.ok) throw asRefusal(res.message); setMsg(`Variance reason saved for cost line: ${(l.description || "Cost").slice(0, 60)}.${otherEdits.length ? " " + COST_LINE_OTHER_EDITS_UNSAVED : ""}`); }).then((res) => { if (res === "refused") setField(i, { variance_reason: prev }); }); }, () => setField(i, { variance_reason: prev })); }} className={inp + " w-36 disabled:opacity-60"}>{VARIANCE_REASONS.map((rs) => <option key={rs} value={rs}>{REASON_LABEL[rs]}</option>)}</select></td>
                    </tr>
                  );
                })}
                {activeLines.length === 0 && <tr><td colSpan={5} className="py-3 text-center text-slate-500">No cost lines to reconcile.</td></tr>}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 font-bold text-[#1b2c46]">
                  <td className="py-2">Total (USD)</td>
                  <td className="text-right tabular-nums">{usd(reconT.expectedUSD)}</td>
                  <td className="text-right tabular-nums">{usd(reconT.actualUSD)}</td>
                  <td className={`text-right tabular-nums ${Math.abs(reconT.varianceUSD) < 0.01 ? "" : reconT.varianceUSD > 0 ? "text-red-600" : "text-emerald-700"}`}>{usd(reconT.varianceUSD)}{gapLine(asGap(reconT))}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
          {recon.length > 0 && (
            <div className="mt-3">
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">By supplier (USD)</div>
              <div className="flex flex-wrap gap-2">
                {recon.map((s) => (
                  <div key={s.supplierId} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs">
                    <div className="font-semibold text-slate-700">{supName(s.supplierId)}</div>
                    <div className="text-slate-500">exp {usd(s.expectedUSD)} · act {usd(s.actualUSD)} · <span className={Math.abs(s.varianceUSD) < 0.01 ? "text-slate-500" : s.varianceUSD > 0 ? "font-semibold text-red-600" : "font-semibold text-emerald-700"}>var {usd(s.varianceUSD)}</span></div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* SUPPLIER PAYMENTS / AP */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Supplier payments (AP)</h2>
            <span className="text-xs text-slate-500">Total paid to suppliers: <b>{usd(Math.round(totalPaidSup * 100) / 100)}</b></span>
          </div>

          {/* per-supplier balance summary */}
          <div className="mb-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600"><th className="py-1.5" scope="col">Supplier</th><th className="text-right" scope="col">Cost (USD)</th><th className="text-right" scope="col">Paid (USD)</th><th className="text-right" scope="col">Balance (USD)</th></tr></thead>
              <tbody>
                {balances.map((b) => (
                  <tr key={b.key} className="border-t border-slate-100">
                    <td className="py-1.5">{supName(b.key)}{gapLine(asGap(b))}</td>
                    <td className="text-right tabular-nums">{usd(b.cost)}</td>
                    <td className="text-right tabular-nums text-emerald-700">{usd(b.paid)}</td>
                    <td className={`text-right font-semibold tabular-nums ${b.balance > 0 ? "text-[#1b2c46]" : "text-emerald-700"}`}>{usd(b.balance)}</td>
                  </tr>
                ))}
                {balances.length === 0 && <tr><td colSpan={4} className="py-3 text-center text-slate-500">No supplier costs yet.</td></tr>}
              </tbody>
            </table>
          </div>

          {/* payment history */}
          {props.supplierPayments.length > 0 && (
            <div className="mb-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600"><th className="py-1" scope="col">Date</th><th scope="col">Supplier</th><th scope="col">Method</th><th scope="col">Ref</th><th className="text-right" scope="col">Amount</th><th></th></tr></thead>
              <tbody>
                {props.supplierPayments.map((p) => (
                  <tr key={p.id} className={`border-t border-slate-100 ${p.voided ? "text-slate-500 line-through" : "text-slate-800"}`}>
                    <td className="py-1.5">{p.paid_on}</td>
                    <td>{supName(p.supplier_id ?? "unassigned")}</td>
                    <td>{p.method ?? "—"}</td>
                    <td className="text-xs">{p.reference ?? "—"}</td>
                    <td className="text-right tabular-nums">{p.currency} {Number(p.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
                    <td className="text-right">{!p.voided && amf && <button onClick={() => confirmWrap("Void this supplier payment?", () => voidReservationPayment(p.id, r.id))} disabled={busy} className="text-xs text-slate-500 hover:text-red-600">void</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}

          {/* record supplier payment */}
          <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <label className="text-xs text-slate-600">Supplier<select value={sp.supplierId} onChange={(e) => setSp({ ...sp, supplierId: e.target.value })} className={inp + " block w-44"}><option value="">Unassigned</option>{supplierOptions.map((id) => <option key={id} value={id}>{supName(id)}</option>)}</select></label>
            <label className="text-xs text-slate-600">Amount<input type="number" step="any" value={sp.amount} onChange={(e) => setSp({ ...sp, amount: e.target.value })} className={inp + " block w-28 text-right tabular-nums"} /></label>
            <label className="text-xs text-slate-600">Cur<input value={sp.currency} onChange={(e) => setSp({ ...sp, currency: e.target.value })} className={inp + " block w-16"} /></label>
            <label className="text-xs text-slate-600">Date<input type="date" value={sp.paidOn} onChange={(e) => setSp({ ...sp, paidOn: e.target.value })} className={inp + " block"} /></label>
            <label className="text-xs text-slate-600">Method<select value={sp.method} onChange={(e) => setSp({ ...sp, method: e.target.value })} className={inp + " block w-24"}><option>bank</option><option>cash</option><option>card</option><option>other</option></select></label>
            <label className="text-xs text-slate-600">Ref<input value={sp.reference} onChange={(e) => setSp({ ...sp, reference: e.target.value })} className={inp + " block w-32"} /></label>
            {/* B2.3.4.2 (D1) — payment INSERT is phase-gated like costs: disabled post-start for non-AMF */}
            <button onClick={recordSupPay} disabled={busy || lock || !(parseFloat(sp.amount) > 0)} title={lock ? "Tour has started — only Admin/Master/Finance can record payments now." : undefined} className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">Record</button>
          </div>
        </section>

        {/* DAY PLAN */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Day-by-day plan</h2>
            {props.days.length === 0 && <button onClick={genDays} disabled={busy} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab] disabled:opacity-50">Generate skeleton</button>}
          </div>
          <div className="space-y-3">
            {props.days.map((d) => (
              <div key={d.id} className="rounded-xl border border-slate-200 p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="rounded bg-[#1b2c46] px-2 py-0.5 text-xs font-bold text-white">Day {d.day_no}</span>
                  <input type="date" defaultValue={d.day_date ?? ""} onBlur={(e) => dayField(d.id, "day_date", e.target.value)} className={inp + " w-36"} />
                  <input defaultValue={d.title ?? ""} placeholder="Title (e.g. Baku city tour)" onBlur={(e) => dayField(d.id, "title", e.target.value)} className={inp + " flex-1 min-w-[12rem]"} />
                  <button onClick={() => confirmWrap("Delete this day?", () => deleteDay(d.id, r.id))} disabled={busy} className="text-slate-500 hover:text-red-600" aria-label="Remove">✕</button>
                </div>
                <textarea defaultValue={d.summary ?? ""} placeholder="Programme / activities for the day…" rows={2} onBlur={(e) => dayField(d.id, "summary", e.target.value)} className={inp + " w-full"} />
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="text-xs text-slate-500">Hotel<input defaultValue={d.hotel ?? ""} onBlur={(e) => dayField(d.id, "hotel", e.target.value)} className={inp + " w-full"} /></label>
                  <label className="text-xs text-slate-500">Guide<input defaultValue={d.guide ?? ""} onBlur={(e) => dayField(d.id, "guide", e.target.value)} className={inp + " w-full"} /></label>
                  <label className="text-xs text-slate-500">Transport<input defaultValue={d.transport ?? ""} onBlur={(e) => dayField(d.id, "transport", e.target.value)} className={inp + " w-full"} /></label>
                  <label className="text-xs text-slate-500">Meals<input defaultValue={d.meals ?? ""} onBlur={(e) => dayField(d.id, "meals", e.target.value)} className={inp + " w-full"} /></label>
                </div>
              </div>
            ))}
            {props.days.length === 0 && <p className="py-3 text-center text-sm text-slate-500">No day plan yet. Generate a skeleton from the booking or add days.</p>}
          </div>
          <button onClick={() => wrap(() => addDay(r.id, {}))} disabled={busy} className="mt-3 rounded-lg border border-dashed border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:border-[#16a9c7] disabled:opacity-50">+ Add day</button>
        </section>

        {/* COMMISSIONS — income surface (commission + partner charges): Admin/Master/Finance
            only. Supervisor/Regular must never see commercial income (ROLE-009 / INF-002 / D-A). */}
        {showProfit && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Commissions &amp; partner charges (income)</h2>
            <span className="text-xs text-slate-500">Total: <b className="text-emerald-700">{usd(commUSD)}</b>{gapLine(commTotal)}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600"><th className="py-1.5" scope="col">Source</th><th scope="col">Description</th><th className="text-right" scope="col">Amount</th><th scope="col">Cur</th><th className="text-right" scope="col">USD</th><th scope="col">Status</th><th></th></tr></thead>
              <tbody>
                {props.commissions.map((c) => (
                  <tr key={c.id} className={`border-t border-slate-100 ${c.status === "cancelled" ? "opacity-50" : ""}`}>
                    <td className="py-1.5 capitalize">{c.source}</td>
                    <td>{c.description}</td>
                    <td className="text-right tabular-nums">{Number(c.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}</td>
                    <td>{c.currency}</td>
                    <td className="text-right tabular-nums text-slate-500">{usdCell(Number(c.amount), c.currency)}</td>
                    <td><select defaultValue={c.status} disabled={busy || lock} onChange={(e) => { const next = e.target.value; withCorrectionReason(`the commission "${(c.description || "Commission").slice(0, 60)}"`, () => wrapMoney(async () => { const res = await updateCommission(c.id, r.id, { status: next }, correctionReason()); if (!res.ok) throw asRefusal(res.message); setMsg(`Commission status saved: ${(c.description || "Commission").slice(0, 60)}.`); }, UNCONFIRMED_COMMISSION_EDIT, true)); }} className={inp + " w-28 disabled:opacity-50"}>{["expected", "received", "cancelled"].map((s) => <option key={s}>{s}</option>)}</select></td>
                    <td className="text-right"><button onClick={() => confirmWrapMoney(`Delete the commission "${(c.description || "Commission").slice(0, 60)}"?`, async () => { const res = await deleteCommission(c.id, r.id); if (!res.ok) throw asRefusal(res.message); setMsg(`Commission deleted: ${(c.description || "Commission").slice(0, 60)}.`); }, UNCONFIRMED_COMMISSION_DELETE)} disabled={busy || lock} className="text-xs text-slate-500 hover:text-red-600 disabled:opacity-50" aria-label="Remove">✕</button></td>
                  </tr>
                ))}
                {props.commissions.length === 0 && <tr><td colSpan={7} className="py-3 text-center text-slate-500">No commissions yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <label className="text-xs text-slate-600">Source<select value={cm.source} onChange={(e) => setCm({ ...cm, source: e.target.value })} className={inp + " block w-36"}>{["restaurant", "shop", "guide", "transport", "partner_penalty", "other"].map((s) => <option key={s}>{s}</option>)}</select></label>
            <label className="text-xs text-slate-600">Description<input value={cm.description} onChange={(e) => setCm({ ...cm, description: e.target.value })} className={inp + " block w-48"} /></label>
            <label className="text-xs text-slate-600">Amount<input type="number" step="any" value={cm.amount} onChange={(e) => setCm({ ...cm, amount: e.target.value })} className={inp + " block w-24 text-right"} /></label>
            <label className="text-xs text-slate-600">Cur<input value={cm.currency} onChange={(e) => setCm({ ...cm, currency: e.target.value })} className={inp + " block w-16"} /></label>
            <button onClick={addCm} disabled={busy || lock || !(parseFloat(cm.amount) > 0)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:opacity-50">+ Add commission</button>
          </div>
        </section>
        )}

        {/* OPTIONAL TOURS */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-1 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Optional tours &amp; extras</h2>
            {showProfit && <span className="text-xs text-slate-500">Net profit: <b className="text-emerald-700">{usd(optTotals.profitUSD)}</b>{gapLine(asGap(optTotals))}</span>}
          </div>
          <p className="mb-3 text-xs text-slate-500">On-site (guide collects cash, off the partner invoice) or operator-sold (on the invoice). Net profit = sell − cost − guide/TL commission, added to this reservation&apos;s operational P&amp;L. Sells count only when uptake reaches min pax.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-1" scope="col">Name</th><th scope="col">Channel</th><th className="text-right" scope="col">Price/pp</th><th className="text-right" scope="col">Cost/pp</th><th scope="col">Cur</th><th className="text-right" scope="col">Min</th><th className="text-right" scope="col">Pax</th><th className="text-right" scope="col">Guide%</th><th className="text-right" scope="col">TL%</th><th className="text-right" scope="col">Profit</th><th></th></tr></thead>
              <tbody>
                {optionals.map((o) => {
                  const e = optionalEcon(o);
                  // DR-C — by the optional's OWN id. This table is re-rendered straight from server
                  // props after every action on the screen, so a positional key would slide a mark
                  // onto a neighbouring optional the moment one is removed.
                  const oKey = (f: string) => cellKey(o.id, f);
                  return (
                    <tr key={o.id} className={`border-t border-slate-100 ${e.runs ? "" : "text-slate-500"}`}>
                      {/* DR-C — the eight editable cells report their own outcome. `optField` is
                          unchanged and still does the writing; `optCell` only names the cell, marks it
                          and reads the outcome back. There is no refused branch here on purpose:
                          optionalActions carries no refusal marker by construction, so this block can
                          only ever be saved or unconfirmed — and an unconfirmed save must leave the
                          typed value exactly where the operator can still see it. */}
                      <td className="py-1 pr-2"><input defaultValue={o.name} onFocus={() => cellForget(oKey("name"))} onKeyDown={saveOnEnter} onBlur={(ev) => optCell(o.id, "name", ev.target, String(o.name ?? ""), { name: ev.target.value })} className={inp + " w-40"} />{cellMark(oKey("name"))}</td>
                      <td><select defaultValue={o.channel} onChange={(ev) => optField(o.id, { channel: ev.target.value })} className={inp + " w-32"}><option value="on_site">On-site (cash)</option><option value="operator_sold">Operator-sold</option></select></td>
                      <td><input type="number" step="any" defaultValue={o.price_pp} onFocus={() => cellForget(oKey("price_pp"))} onKeyDown={saveOnEnter} onBlur={(ev) => optCell(o.id, "price_pp", ev.target, String(o.price_pp), { price_pp: parseFloat(ev.target.value) || 0 })} className={inp + " w-20 text-right"} />{cellMark(oKey("price_pp"))}</td>
                      <td><input type="number" step="any" defaultValue={o.cost_pp} onFocus={() => cellForget(oKey("cost_pp"))} onKeyDown={saveOnEnter} onBlur={(ev) => optCell(o.id, "cost_pp", ev.target, String(o.cost_pp), { cost_pp: parseFloat(ev.target.value) || 0 })} className={inp + " w-20 text-right"} />{cellMark(oKey("cost_pp"))}</td>
                      <td><input defaultValue={o.currency} onFocus={() => cellForget(oKey("currency"))} onKeyDown={saveOnEnter} onBlur={(ev) => optCell(o.id, "currency", ev.target, String(o.currency ?? ""), { currency: ev.target.value })} className={inp + " w-14"} />{cellMark(oKey("currency"))}</td>
                      <td><input type="number" defaultValue={o.min_pax} onFocus={() => cellForget(oKey("min_pax"))} onKeyDown={saveOnEnter} onBlur={(ev) => optCell(o.id, "min_pax", ev.target, String(o.min_pax), { min_pax: parseInt(ev.target.value) || 0 })} className={inp + " w-14 text-right"} />{cellMark(oKey("min_pax"))}</td>
                      <td><input type="number" defaultValue={o.pax} onFocus={() => cellForget(oKey("pax"))} onKeyDown={saveOnEnter} onBlur={(ev) => optCell(o.id, "pax", ev.target, String(o.pax), { pax: parseInt(ev.target.value) || 0 })} className={inp + " w-14 text-right"} />{cellMark(oKey("pax"))}</td>
                      <td><input type="number" step="any" defaultValue={o.guide_pct} onFocus={() => cellForget(oKey("guide_pct"))} onKeyDown={saveOnEnter} onBlur={(ev) => optCell(o.id, "guide_pct", ev.target, String(o.guide_pct), { guide_pct: parseFloat(ev.target.value) || 0 })} className={inp + " w-14 text-right"} />{cellMark(oKey("guide_pct"))}</td>
                      <td><input type="number" step="any" defaultValue={o.tl_pct} onFocus={() => cellForget(oKey("tl_pct"))} onKeyDown={saveOnEnter} onBlur={(ev) => optCell(o.id, "tl_pct", ev.target, String(o.tl_pct), { tl_pct: parseFloat(ev.target.value) || 0 })} className={inp + " w-14 text-right"} />{cellMark(oKey("tl_pct"))}</td>
                      <td className="text-right font-semibold tabular-nums text-[#1b2c46]">{showProfit ? (e.runs ? `${o.currency} ${e.profit.toLocaleString("en-US", { maximumFractionDigits: 0 })}` : "below min") : "—"}</td>
                      <td className="text-right"><button onClick={() => confirmWrapMoney(`Remove the optional "${(o.name || "Optional").slice(0, 60)}"?`, () => deleteOptional(o.id, r.id), UNCONFIRMED_OPTIONAL_DELETE)} disabled={busy} className="text-xs text-slate-500 hover:text-red-600" aria-label="Remove">✕</button></td>
                    </tr>
                  );
                })}
                {optionals.length === 0 && <tr><td colSpan={11} className="py-3 text-center text-slate-500">No optional tours yet.</td></tr>}
              </tbody>
            </table>
          </div>
          {/* D1-A - pick from the catalogue instead of retyping. Two lists in one select, because
              they mean different things and the operator must see which they took: a catalogue
              optional already has a SELLING price; a landmark has only an entrance fee, which is a
              COST. The pure mapping and its refusals live in lib/reservation/optionalPick.ts. */}
          {props.catalogUnavailable ? (
            <p role="status" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-800">
              The catalogue could not be read just now, so there is nothing to pick from. That is <b>not</b> the same as an empty catalogue: reload the page before you decide anything, and type the optional in by hand meanwhile.
            </p>
          ) : catalogueEmpty ? (
            <p className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
              Nothing to pick from yet. Fill in your <Link href="/optionals" className="font-semibold text-[#0c6f84] underline">optional tours catalogue</Link> and your <Link href="/landmarks" className="font-semibold text-[#0c6f84] underline">landmark list</Link> once, and every reservation after that can take the prices from them instead of typing them again.
            </p>
          ) : (
          <div className="mt-3 flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
            <label className="text-xs text-slate-600">
              <span className="mb-1 block font-semibold uppercase tracking-wide text-slate-500">Fill from the catalogue</span>
              {/* No aria-label: this <label> already names the select, and an aria-label would
                  REPLACE the visible words with slightly different ones (WCAG 2.5.3 Label in
                  Name) - which breaks voice control, where people say what they can see. */}
              <select value={pickId} onChange={(e) => applyPick(e.target.value)} className={inp + " w-72"}>
                <option value="">- type it in by hand -</option>
                {optionalCatalog.length > 0 && (
                  <optgroup label="Optional tours and meals">
                    {pickOptionals.map((c) => { const where = placeLabel(c.city, c.country_code, c.country); return <option key={`o:${c.id}`} value={`o:${c.id}`}>{c.name}{where ? ` - ${where}` : ""}</option>; })}
                  </optgroup>
                )}
                {landmarkCatalog.length > 0 && (
                  <optgroup label="Landmark entrance fees">
                    {pickLandmarkRows.map((l) => { const where = placeLabel(l.city, l.country_code, l.country); return <option key={`l:${l.id}`} value={`l:${l.id}`}>{l.name}{where ? ` - ${where}` : ""}</option>; })}
                  </optgroup>
                )}
              </select>
            </label>
            <p className="max-w-xl text-xs leading-relaxed text-slate-600">
              Picking only fills the boxes below. Nothing is saved until you press <b>+ Add optional</b>. Check the numbers first: the catalogue is a starting point, not a decision.
            </p>
          </div>
          )}
          {/* ONE always-mounted live region for everything a pick produced. Always-mounted is
              the whole trick: a region that appears at the same moment as its first sentence
              is announced unreliably, so the ELEMENT stays and only its CONTENT is gated.
              aria-atomic re-reads all of it, which is right here - one pick replaces all
              three parts at once, and half of a money warning is worse than none. */}
          <div role="status" aria-live="polite" aria-atomic="true">
            {pickNote && (
              <p className="mt-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs leading-relaxed text-slate-600">
                <b>This note will be saved with the optional:</b> {pickNote}
              </p>
            )}
            {/* Neutral, not amber: these DID come across. They are shown because the
                arithmetic changed shape on the way in, and the operator is owed the working. */}
            {pickConverted.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs leading-relaxed text-slate-700">
                {pickConverted.map((t, i) => <li key={i}>{t}</li>)}
              </ul>
            )}
            {addedFor && pickNotes.length > 0 && (
              <p className="mt-2 text-xs font-semibold text-amber-800">Saved in the note of <b>{addedFor}</b> - still to do:</p>
            )}
            {pickNotes.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 rounded-lg border border-amber-300 bg-amber-50 py-2 pl-8 pr-3 text-xs leading-relaxed text-amber-800">
                {pickNotes.map((t, i) => <li key={i}>{t}</li>)}
              </ul>
            )}
          </div>
          <div className="mt-2 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <input placeholder="Name" value={op.name} onChange={(e) => editOp({ name: e.target.value })} className={inp + " w-40"} />
            <select value={op.channel} onChange={(e) => editOp({ channel: e.target.value })} className={inp + " w-32"}><option value="on_site">On-site (cash)</option><option value="operator_sold">Operator-sold</option></select>
            <input type="number" step="any" placeholder="Price/pp" value={op.price_pp} onChange={(e) => repick({ ...op, price_pp: e.target.value }, "price")} className={inp + " w-20 text-right"} />
            <input type="number" step="any" placeholder="Cost/pp" value={op.cost_pp} onChange={(e) => editOpDerived("cost_pp", e.target.value)} className={inp + " w-20 text-right"} />
            <input placeholder="Cur" value={op.currency} onChange={(e) => repick({ ...op, currency: e.target.value }, "currency")} className={inp + " w-14"} />
            <input type="number" placeholder="Min" value={op.min_pax} onChange={(e) => editOp({ min_pax: e.target.value })} className={inp + " w-14 text-right"} />
            <input type="number" placeholder="Pax" value={op.pax} onChange={(e) => editOp({ pax: e.target.value })} className={inp + " w-14 text-right"} />
            <input type="number" step="any" placeholder="Guide%" value={op.guide_pct} onChange={(e) => editOpDerived("guide_pct", e.target.value)} className={inp + " w-16 text-right"} />
            <input type="number" step="any" placeholder="TL%" value={op.tl_pct} onChange={(e) => editOpDerived("tl_pct", e.target.value)} className={inp + " w-14 text-right"} />
            <button onClick={addOp} disabled={busy || !op.name.trim()} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:opacity-50">+ Add optional</button>
          </div>
        </section>

        {/* GUIDE CASH FLOAT */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Guide cash float</h2>
          <p className="mb-3 text-xs text-slate-500">Operational cash the guide holds — <b>advance</b> (company→guide) and on-site <b>collection</b> add to the hand; <b>expense</b> and <b>return</b> reduce it. Settled when held = 0. Separate from P&amp;L.</p>
          {gBalances.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-2">
              {gBalances.map((b) => (
                <div key={b.guide} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs">
                  <div className="font-semibold text-slate-700">{b.guide}</div>
                  <div className="text-slate-500">adv {usd(b.advancesUSD)} · coll {usd(b.collectionsUSD)} · exp {usd(b.expensesUSD)} · ret {usd(b.returnsUSD)}</div>
                  <div className={Math.abs(b.heldUSD) < 0.01 ? "font-semibold text-emerald-700" : "font-semibold text-red-600"}>holds {usd(b.heldUSD)}{!b.complete ? " — not settled" : Math.abs(b.heldUSD) < 0.01 ? " ✓ settled" : " — to settle"}</div>
                  {/* MONEYCURR-04 — a float can only be called SETTLED when every entry was valued.
                      "0.00 ✓ settled" beside an entry nobody could convert is the worst sentence on
                      this screen: it tells a guide to go home while the company is still owed. */}
                  {gapLine(asGap(b))}
                </div>
              ))}
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-1" scope="col">Guide</th><th scope="col">Type</th><th className="text-right" scope="col">Amount</th><th scope="col">Cur</th><th scope="col">Note</th><th></th></tr></thead>
              <tbody>
                {guideCash.map((e) => (
                  <tr key={e.id} className="border-t border-slate-100">
                    <td className="py-1 pr-2"><input defaultValue={e.guide_name} onBlur={(ev) => gcField(e.id, { guide_name: ev.target.value })} className={inp + " w-32"} /></td>
                    <td><select defaultValue={e.kind} onChange={(ev) => gcField(e.id, { kind: ev.target.value })} className={inp + " w-28"}>{["advance", "collection", "expense", "return"].map((k) => <option key={k} value={k}>{k}</option>)}</select></td>
                    <td><input type="number" step="any" defaultValue={e.amount} onBlur={(ev) => gcField(e.id, { amount: parseFloat(ev.target.value) || 0 })} className={inp + " w-24 text-right"} /></td>
                    <td><input defaultValue={e.currency} onBlur={(ev) => gcField(e.id, { currency: ev.target.value })} className={inp + " w-14"} /></td>
                    <td><input defaultValue={e.note ?? ""} onBlur={(ev) => gcField(e.id, { note: ev.target.value })} className={inp + " w-40"} /></td>
                    {/* B2.3.4.2 (D5) — guide-cash DELETE is AMF-only; add/update stay operational */}
                    <td className="text-right"><button onClick={() => confirmWrap("Remove this cash entry?", () => deleteGuideCash(e.id, r.id))} disabled={busy || !amf} title={!amf ? "Only Admin/Master/Finance can delete guide cash entries." : undefined} className="text-xs text-slate-500 hover:text-red-600 disabled:opacity-40" aria-label="Remove">✕</button></td>
                  </tr>
                ))}
                {guideCash.length === 0 && <tr><td colSpan={6} className="py-3 text-center text-slate-500">No cash movements yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <input placeholder="Guide" value={gc.guideName} onChange={(e) => setGc({ ...gc, guideName: e.target.value })} className={inp + " w-32"} />
            <select value={gc.kind} onChange={(e) => setGc({ ...gc, kind: e.target.value })} className={inp + " w-28"}>{["advance", "collection", "expense", "return"].map((k) => <option key={k} value={k}>{k}</option>)}</select>
            <input type="number" step="any" placeholder="Amount" value={gc.amount} onChange={(e) => setGc({ ...gc, amount: e.target.value })} className={inp + " w-24 text-right"} />
            <input placeholder="Cur" value={gc.currency} onChange={(e) => setGc({ ...gc, currency: e.target.value })} className={inp + " w-14"} />
            <button onClick={addGc} disabled={busy || !(parseFloat(gc.amount) > 0)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:opacity-50">+ Add cash entry</button>
          </div>
        </section>

        {/* CO-WORK SEGMENTS (inter-office settlement) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-1 text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Co-work segments &amp; inter-office settlement</h2>
          <p className="mb-3 text-xs text-slate-500">Split a multi-office tour into segments. The <b>lead</b> office invoices the partner{showProfit ? ` (revenue ${usd(props.revenueUSD)})` : ""} and owes each other office its segment selling price. Each office&apos;s own costs/margins stay private.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600">
                <th className="py-1" scope="col">Office</th><th scope="col">Label / country</th><th className="text-right" scope="col">Segment sell</th><th scope="col">Lead</th><th></th></tr></thead>
              <tbody>
                {rsegs.map((s) => (
                  <tr key={s.id} className="border-t border-slate-100">
                    <td className="py-1 pr-2"><select defaultValue={s.office_id} onChange={(e) => sgField(s.id, { office_id: e.target.value })} className={inp + " w-28"}>{offices.map((o) => <option key={o.id} value={o.id}>{o.code || o.name}</option>)}</select></td>
                    <td className="pr-2"><input defaultValue={s.label} onBlur={(e) => sgField(s.id, { label: e.target.value })} className={inp + " w-40"} /></td>
                    <td className="text-right"><input type="number" step="any" defaultValue={s.segment_sell} onBlur={(e) => sgField(s.id, { segment_sell: parseFloat(e.target.value) || 0 })} className={inp + " w-24 text-right"} /></td>
                    <td><input type="checkbox" aria-label="Lead office" checked={s.is_lead} onChange={(e) => sgField(s.id, { is_lead: e.target.checked })} className="h-4 w-4 accent-[#16a9c7]" /></td>
                    <td className="text-right"><button onClick={() => confirmWrap("Remove this segment?", () => deleteSegment(s.id, r.id))} disabled={busy} className="text-xs text-slate-500 hover:text-red-600" aria-label="Remove">✕</button></td>
                  </tr>
                ))}
                {rsegs.length === 0 && <tr><td colSpan={5} className="py-3 text-center text-slate-500">No co-work segments — single-office reservation.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <select value={sg.officeId} onChange={(e) => setSg({ ...sg, officeId: e.target.value })} className={inp + " w-32"}><option value="">Office…</option>{offices.map((o) => <option key={o.id} value={o.id}>{o.code || o.name}</option>)}</select>
            <input placeholder="Label / country" value={sg.label} onChange={(e) => setSg({ ...sg, label: e.target.value })} className={inp + " w-40"} />
            <input type="number" step="any" placeholder="Segment sell" value={sg.segmentSell} onChange={(e) => setSg({ ...sg, segmentSell: e.target.value })} className={inp + " w-28 text-right"} />
            <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={sg.isLead} onChange={(e) => setSg({ ...sg, isLead: e.target.checked })} className="h-4 w-4 accent-[#16a9c7]" /> lead</label>
            <button onClick={addSg} disabled={busy || !sg.officeId} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:opacity-50">+ Add segment</button>
          </div>
          {rsegs.length > 0 && showProfit && (
            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Settlement (USD)</div>
              {settle.owes.length > 0
                ? <ul className="space-y-0.5">{settle.owes.map((o) => <li key={o.officeId}>Lead owes <b>{officeName(o.officeId)}</b>: {usd(o.amount)}</li>)}</ul>
                : <p className="text-slate-500">No other offices to settle.</p>}
              <div className="mt-1 border-t border-slate-200 pt-1">
                <span className="text-slate-600">Lead retains: </span><b className="text-[#1b2c46]">{usd(settle.leadRetains)}</b>
                <span className="ml-3 text-slate-600">Segments total: </span>{usd(settle.segmentsTotal)}
                {Math.abs(settle.unbalanced) >= 0.01 && <span className={`ml-3 ${settle.unbalanced < 0 ? "font-semibold text-red-600" : "text-emerald-700"}`}>{settle.unbalanced > 0 ? "Lead markup" : "Shortfall"}: {usd(Math.abs(settle.unbalanced))}</span>}
              </div>
            </div>
          )}
        </section>

        {/* TRAVELERS / ROOMING */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Travelers &amp; rooming</h2>
            <span className="text-xs text-slate-500">{rooming.totals.pax} pax ({rooming.totals.adults} ad / {rooming.totals.children} ch) · {rooming.totals.rooms} rooms{Object.keys(rooming.totals.byType).length ? " · " + Object.entries(rooming.totals.byType).map(([t, n]) => `${n}×${t.toUpperCase()}`).join(", ") : ""}</span>
          </div>
          <p className="mb-2 text-xs text-slate-500">Names are optional — leave blank for a no-name placeholder; fill in later.</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left text-[11px] uppercase tracking-wide text-slate-600"><th className="py-1.5" scope="col">Name</th><th scope="col">Type</th><th scope="col">Room</th><th scope="col">Room type</th><th scope="col">Nationality</th><th></th></tr></thead>
              <tbody>
                {props.travelers.map((t) => (
                  <tr key={t.id} className="border-t border-slate-100">
                    <td className="py-1.5 pr-2"><input defaultValue={t.full_name ?? ""} placeholder="(no name)" onBlur={(e) => e.target.value !== (t.full_name ?? "") && wrap(() => updateTraveler(t.id, r.id, { full_name: e.target.value || null }))} className={inp + " w-44"} /></td>
                    <td><select defaultValue={t.kind} onChange={(e) => wrap(() => updateTraveler(t.id, r.id, { kind: e.target.value }))} className={inp + " w-24"}><option value="adult">adult</option><option value="child">child</option></select></td>
                    <td><input defaultValue={t.room_no ?? ""} onBlur={(e) => e.target.value !== (t.room_no ?? "") && wrap(() => updateTraveler(t.id, r.id, { room_no: e.target.value || null }))} className={inp + " w-20"} /></td>
                    <td><select defaultValue={t.room_type ?? ""} onChange={(e) => wrap(() => updateTraveler(t.id, r.id, { room_type: e.target.value || null }))} className={inp + " w-24"}><option value="">—</option>{["sgl", "dbl", "twin", "trpl", "exb"].map((x) => <option key={x}>{x}</option>)}</select></td>
                    <td><input defaultValue={t.nationality ?? ""} onBlur={(e) => e.target.value !== (t.nationality ?? "") && wrap(() => updateTraveler(t.id, r.id, { nationality: e.target.value || null }))} className={inp + " w-28"} /></td>
                    <td className="text-right"><button onClick={() => confirmWrap("Remove this traveler?", () => deleteTraveler(t.id, r.id))} disabled={busy} className="text-xs text-slate-500 hover:text-red-600" aria-label="Remove">✕</button></td>
                  </tr>
                ))}
                {props.travelers.length === 0 && <tr><td colSpan={6} className="py-3 text-center text-slate-500">No travelers yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
            <label className="text-xs text-slate-600">Name<input value={tv.fullName} onChange={(e) => setTv({ ...tv, fullName: e.target.value })} placeholder="(optional)" className={inp + " block w-44"} /></label>
            <label className="text-xs text-slate-600">Type<select value={tv.kind} onChange={(e) => setTv({ ...tv, kind: e.target.value })} className={inp + " block w-24"}><option value="adult">adult</option><option value="child">child</option></select></label>
            <label className="text-xs text-slate-600">Room<input value={tv.roomNo} onChange={(e) => setTv({ ...tv, roomNo: e.target.value })} className={inp + " block w-20"} /></label>
            <label className="text-xs text-slate-600">Room type<select value={tv.roomType} onChange={(e) => setTv({ ...tv, roomType: e.target.value })} className={inp + " block w-24"}><option value="">—</option>{["sgl", "dbl", "twin", "trpl", "exb"].map((x) => <option key={x}>{x}</option>)}</select></label>
            <button onClick={addTrav} disabled={busy} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:opacity-50">+ Add traveler</button>
          </div>
        </section>

        <NotesActivity
          reservationId={r.id}
          notes={props.notes ?? []}
          audit={props.audit ?? []}
          canSeeAudit={props.canSeeAudit ?? false}
          canDeleteAny={props.canDeleteAny ?? false}
        />
      </div>

      {/* ── COST-DIALOG-01 — the two in-page dialogs ────────────────────────────────────────────
          Rendered LAST and fixed to the viewport, so neither can be clipped by the scrolling
          panel that opened it. Both are deliberately plain: a bordered card, a question, the two
          things that can happen. This is an operational money control, not a marketing surface —
          no illustration, no colour beyond the one destructive verb, nothing to look at twice. */}
      {/* THE BACKDROP carries Escape, not the dialog card. It carries NO onClick: dismissing a
          money dialog by clicking near it is how a delete gets cancelled — or worse, how a pending
          correction gets dropped — by a misplaced click nobody remembers making. The two named
          buttons and Escape are the ways out, and they are the only ways out.

          COST-ESC-01 — AND NOW ESCAPE ACTUALLY SURVIVES A BACKDROP CLICK. This comment used to
          assert that clicking the dark area "moves focus to the backdrop". It did not. A bare
          `<div role="presentation">` is not focusable, so the click left `document.activeElement`
          on `<body>`, one level ABOVE this handler — and a keydown on `<body>` never travels down
          into a subtree it is not inside. The result was a dialog that no key could dismiss: the
          production smoke for #183 reproduced it and recorded `Escape->BODY` with the dialog still
          open. Two attributes close it, and neither changes what the dialog DOES:

            tabIndex={-1}   makes the backdrop a legal focus host. -1 and not 0 on purpose: this is
                            programmatic focus only and adds NO tab stop to the page, the same
                            device already used by the Supplier cost lines heading above.
            onMouseDown     puts focus there, deterministically, instead of trusting each browser's
                            own mousedown-focus behaviour. Guarded by `e.target === e.currentTarget`
                            so a press INSIDE the card never steals focus from the control pressed.

          `outline-none` because a focus ring around the whole viewport is not a signal anyone
          asked for, and this element can never be reached by keyboard to need one.

          The same guard hands a Tab that starts ON the backdrop to `trapDialogTab`: focus that sits
          on the backdrop is focus that is one Shift+Tab away from the money controls behind the
          dialog. A press inside the card is already trapped by the card's own handler, and the
          guard is what stops the two from both firing on one key. */}
      {deleteDialog && (
        <div role="presentation" tabIndex={-1} onMouseDown={(e) => { if (e.target === e.currentTarget) e.currentTarget.focus(); }} onKeyDown={(e) => { if (e.key === "Escape") closeDeleteDialog(); else if (e.target === e.currentTarget) trapDialogTab(e); }} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 outline-none">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cost-line-delete-title"
            aria-describedby="cost-line-delete-body"
            onKeyDown={trapDialogTab}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
          >
            <h2 id="cost-line-delete-title" className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{DELETE_COST_LINE_TITLE}</h2>
            <p className="mt-2 text-sm text-slate-800">{deleteCostLineQuestion(deleteDialog.what)}</p>
            <p id="cost-line-delete-body" className="mt-1 text-xs text-slate-600">{DELETE_COST_LINE_BODY}</p>
            <div className="mt-4 flex justify-end gap-2">
              {/* The SAFE action holds the focus. Enter therefore keeps the line; deleting takes a
                  deliberate Tab or a deliberate click, which is the point of asking at all. */}
              <button type="button" autoFocus onClick={closeDeleteDialog} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-slate-400">{DELETE_COST_LINE_CANCEL}</button>
              <button type="button" onClick={() => { const d = deleteDialog; setDeleteDialog(null); focusAfterDelete(); runDeleteCostLine(d.id, d.what); }} disabled={busy || lock} className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">{DELETE_COST_LINE_CONFIRM}</button>
            </div>
          </div>
        </div>
      )}

      {reasonDialog && (
        <div role="presentation" tabIndex={-1} onMouseDown={(e) => { if (e.target === e.currentTarget) e.currentTarget.focus(); }} onKeyDown={(e) => { if (e.key === "Escape") cancelReasonDialog(); else if (e.target === e.currentTarget) trapDialogTab(e); }} className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 outline-none">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cost-correction-reason-title"
            aria-describedby={reasonError ? "cost-correction-reason-hint cost-correction-reason-error" : "cost-correction-reason-hint"}
            onKeyDown={trapDialogTab}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-4 shadow-xl"
          >
            <h2 id="cost-correction-reason-title" className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">{CORRECTION_REASON_TITLE}</h2>
            <p className="mt-2 text-sm text-slate-800">{correctionReasonQuestion(reasonDialog.what)}</p>
            <p id="cost-correction-reason-hint" className="mt-1 text-xs text-slate-600">{CORRECTION_REASON_HINT}</p>
            <textarea
              autoFocus
              rows={3}
              value={reasonText}
              aria-label="Reason for this correction"
              aria-invalid={reasonError ? true : undefined}
              onChange={(e) => { setReasonText(e.target.value); if (reasonError) setReasonError(null); }}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submitReasonDialog(); } }}
              className="mt-3 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm outline-none focus:border-[#16a9c7]"
            />
            {reasonError && <p id="cost-correction-reason-error" role="alert" className="mt-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{reasonError}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" onClick={cancelReasonDialog} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-slate-400">{CORRECTION_REASON_CANCEL}</button>
              <button type="button" onClick={submitReasonDialog} className="rounded-lg bg-[#16a9c7] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#1391ab]">{CORRECTION_REASON_SUBMIT}</button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function Stat({ label, value, hint, hintColor }: { label: string; value: string; hint?: string; hintColor?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`text-lg font-bold tabular-nums ${hintColor ?? "text-[#1b2c46]"}`}>{value}</div>
      {hint && <div className="text-[11px] text-slate-500">{hint}</div>}
    </div>
  );
}
