// Direct Reservation DRAFT lifecycle — status-machine tests + static source pins.
// What must stay true:
//   * a DIRECT reservation is CREATED as 'draft'; quote conversion still creates 'option';
//   * finalize (draft → option) is a dedicated validated server action with an optimistic
//     .eq(status,'draft') guard — the bare status machine only allows draft → cancelled;
//   * discard is the ONLY delete path in the app: table-level DELETE is revoked (0074) and
//     the RPC re-checks direct + still-draft + ZERO child rows with owner eyes;
//   * finalized / quote-based / non-empty reservations can never be discarded — a draft
//     WITH data is steered to a confirmed Cancel instead (both bar exits confirm);
//   * the migration also CLOSES the legacy hole: reservation_write (FOR ALL, delete included
//     with cascade) is split into insert/update; DELETE privilege is gone entirely;
//   * drafts are DIRECT-only (DB CHECK) and never date-lock money edits (backfill rule,
//     DB helper + phase.ts twins);
//   * drafts raise no cockpit urgency/KPIs, no one-click transitions, and no documents
//     (links hidden AND all four doc routes refuse server-side);
//   * past dates warn (confirm) on create but are never hard-blocked;
//   * quote flow, cockpit and detail render unchanged for every existing status.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  RESERVATION_STATUSES, RESERVATION_LABEL, nextReservationStatuses,
  isValidReservationTransition, convertQuotation, shouldArchive,
} from "../../lib/quote/status";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");

const directActions = read("./directActions.ts");
const draftBar = read("./[id]/DirectDraftBar.tsx");
const detailPage = read("./[id]/page.tsx");
const detailClient = read("./[id]/ReservationDetailClient.tsx");
const cockpit = read("./ReservationsClient.tsx");
const newForm = read("./new/NewDirectReservationForm.tsx");
const invoiceActions = read("../invoices/actions.ts");
const statusLib = read("../../lib/quote/status.ts");
const phaseLib = read("../../lib/reservation/phase.ts");
/** PFR-DD1 — where the discard's Cancel-exit coupling moved to. */
const discardOutcome = read("../../lib/reservation/discardDraftOutcome.ts");
/** PFR-FD1 — where finalize's eleven authored refusals moved to. */
const finalizeOutcome = read("../../lib/reservation/finalizeDraftOutcome.ts");
/** PFR-CD1 — the ONE place the create rules are spelled, for the form and the server alike. */
const mirrorUi = read("../../lib/reservation/directUi.ts");
const cockpitLib = read("../../lib/reservation/cockpit.ts");
const voucherDoc = read("./[id]/voucher/page.tsx");
const finalItinDoc = read("./[id]/final-itinerary/page.tsx");
const roomingDoc = read("./[id]/rooming-list/page.tsx");
const guideSheetDoc = read("./[id]/guide-sheet/page.tsx");
const migration = read("../../../supabase/migrations/0074_direct_draft_discard.sql");

describe("status machine — draft is additive, everything else byte-identical", () => {
  it("draft exists with a distinct label and ONLY cancel as a machine transition", () => {
    expect([...RESERVATION_STATUSES]).toContain("draft");
    expect(RESERVATION_LABEL.draft).toBe("Draft setup");
    expect(nextReservationStatuses("draft")).toEqual(["cancelled"]);
    expect(isValidReservationTransition("draft", "cancelled")).toBe(true);
    expect(isValidReservationTransition("draft", "confirmed")).toBe(false);
    // no cockpit shortcut around the validated finalize action:
    expect(isValidReservationTransition("draft", "option")).toBe(false);
  });
  it("existing transitions unchanged; nothing transitions INTO draft", () => {
    expect(nextReservationStatuses("option")).toEqual(["confirmed", "cancelled"]);
    expect(nextReservationStatuses("confirmed")).toEqual(["in_operation", "cancelled"]);
    expect(nextReservationStatuses("completed")).toEqual(["archived"]);
    for (const s of RESERVATION_STATUSES) expect(isValidReservationTransition(s, "draft")).toBe(false);
  });
  it("quote conversion still creates OPTION (quote flow unchanged) and drafts never auto-archive", () => {
    expect(convertQuotation("sent")).toEqual({ quotationStatus: "won", reservationStatus: "option" });
    expect(shouldArchive("draft", "2026-01-01", "2026-12-31")).toBe(false);
  });
});

describe("create + finalize — draft first, validated finalize second", () => {
  it("createDirectReservation inserts status 'draft' (not option)", () => {
    expect(directActions).toContain('status: "draft", snapshot,');
    expect(directActions).not.toContain('status: "option", snapshot,');
  });
  it("finalize re-validates the basics and flips draft → option with an optimistic guard", () => {
    expect(directActions).toContain("export async function finalizeDirectReservation");
    // PCL-01 — a draft must still name WHO it is for before it can be finalized, but the shape of
    // that identity now depends on the author's role: Admin/Master link a partner record,
    // Supervisor/Regular type the company. The sentence was widened to say both, and the check
    // below is the same check it always was — one of the two must be present.
    expect(directActions).toContain('if (!r.partner_id && !String(r.partner_name ?? "").trim())');
    expect(directActions).toContain('.update({ status: "option", updated_at: new Date().toISOString() })');
    expect(directActions).toContain('.eq("id", reservationId).eq("status", "draft")');
    expect(directActions).toContain("if (!isDirectReservation(r))"); // single-source discriminator
    // RESTATED BY PFR-FD1. Five of this pin's assertions quoted the finalize SENTENCES and the
    // `throw new Error(...)` that carried them — "A partner or company name is required…",
    // "Sale currency must be USD or EUR.", the zero-rows "Not found or not permitted.", the
    // finance block and the cancelled-draft block. Those sentences never reached an operator in
    // production: a THROWN sentence is replaced by Next with its page text plus a `digest`, so
    // eleven carefully written refusals were being destroyed on the way out. They are re-homed in
    // lib/reservation/finalizeDraftOutcome, where they are RETURNED — and where a test can execute
    // them instead of matching them as strings.
    //
    // The CONDITIONS above are untouched and still pinned here; what follows pins that each one
    // now answers, and that the answer carries the sentence this pin used to quote.
    expect(directActions).toContain("if (!upd?.length) return reservationRefused(FINALIZE_NOT_FOUND);"); // zero-rows race → answered
    expect(directActions).toContain('if (role === "finance") return reservationRefused(FINALIZE_FINANCE_READ_ONLY);');
    // stale-tab parity with the discard RPC: cancelled says so instead of silently no-opping
    expect(directActions).toContain('if (r.status === "cancelled") return reservationRefused(FINALIZE_ALREADY_CANCELLED);');
    expect(directActions).toContain("return reservationRefused(FINALIZE_PARTNER_REQUIRED);");
    expect(directActions).toContain('if (sc !== "USD" && sc !== "EUR") return reservationRefused(FINALIZE_SALE_CURRENCY);');
    expect(directActions).toContain("if (!Number.isFinite(pax) || pax < 1) return reservationRefused(FINALIZE_PAX_REQUIRED);");
    // …and the sentences themselves still say what they always said, in their new home.
    expect(finalizeOutcome).toContain("A partner or company name is required before this draft can be finalized.");
    expect(finalizeOutcome).toContain("must be USD or EUR");
    expect(finalizeOutcome).toContain("This reservation is already cancelled, so it cannot be finalized.");
    // RESTATED BY PFR-CD1. This line read "createDirectReservation still throws its own copies",
    // and it was true: create carried hand-typed duplicates of the same sentences. PFR-CD1 removed
    // the duplication itself — the rules are spelled ONCE in lib/reservation/directUi, the mirror
    // returns those constants and the create action's refusals are built from them. So the
    // sentence is no longer IN directActions at all, by design, and the pin follows it home.
    expect(directActions, "create no longer carries its own copy").not.toContain("Pax must be at least 1.");
    expect(mirrorUi, "the one place that rule is spelled")
      .toContain('export const PAX_REQUIRED_FOR_DIRECT = "Pax must be at least 1.";');
    expect(directActions, "and create quotes it through the shared constant")
      .toContain("return createDirectRefused(CREATE_PAX_REQUIRED);");
  });
});

describe("discard — RPC-only, guarded, strongly confirmed", () => {
  it("the app's ONLY delete path is the 0074 RPC (no raw .delete anywhere in the flow)", () => {
    expect(directActions).toContain('rpc("discard_direct_draft_reservation", { p_reservation_id: reservationId })');
    for (const src of [directActions, draftBar, cockpit, detailClient]) {
      expect(src).not.toMatch(/\.delete\(/);
    }
  });
  it("the bar demands the strong confirmation naming the reservation code", () => {
    expect(draftBar).toContain("Are you sure you want to permanently delete reservation ${props.code}? This cannot be undone.");
    expect(draftBar).toContain("Finalize reservation");
    expect(draftBar).toContain("Discard draft");
    expect(draftBar).toContain("if (busy) return; // double-submit guard");
  });
  it("finalize confirms with its consequences; a NON-empty draft offers confirmed Cancel instead of Discard", () => {
    expect(draftBar).toContain("It becomes a normal reservation and cannot be returned to draft.");
    expect(draftBar).toContain("This draft has no services yet. Finalize reservation ${props.code} anyway?");
    // past-dated (backfill) drafts are warned about the money-edit lock BEFORE finalizing
    expect(draftBar).toContain("prices and costs will lock for editing right after finalizing");
    // cancel confirm names terminality (cancelled cannot be reopened)
    expect(draftBar).toContain("Mark reservation ${props.code} as CANCELLED?");
    expect(draftBar).toContain("cannot be reopened");
    expect(draftBar).toContain('setReservationStatus(props.reservationId, "cancelled")');
    expect(draftBar).toContain("showCancel ? (");           // button swap
    // NO dead end: when the server refuses a discard (hidden cross-office data), the bar
    // learns it and swaps in the Cancel button.
    //
    // RESTATED BY PFR-DD1. This used to read "the recognition is a STRING COUPLING with the RPC's
    // refusal text — if either side rewords it, this pin fails instead of the operators", and the
    // coupling really was in the component: `m.includes("Cancel it instead")` on the text of a
    // THROWN error. Production smoke then proved the throw itself was the defect (a stale second
    // discard printed Next's `digest` page text), so the action answers now and that sentence
    // never reaches the browser at all. The dead-end guarantee is unchanged and the coupling is
    // unchanged in KIND — it is still an exact match against 0074's own sentence — but it now
    // lives in lib/reservation/discardDraftOutcome, where it is executed rather than sniffed, and
    // arrives at the bar as a typed `offerCancel` field.
    expect(draftBar).toContain("if (r.offerCancel) setServerSaysData(true);");
    expect(draftBar, "the substring sniff is gone from the component")
      .not.toContain('m.includes("Cancel it instead")');
    expect(discardOutcome, "…and the coupling it replaced is asserted where it can be executed")
      .toContain('raised: "This reservation already has operational or financial data. Cancel it instead."');
    expect(migration).toContain("data. Cancel it instead.'");
    expect(draftBar).toContain("props.hasData || serverSaysData");
    // finance is read-only — buttons disabled up front, server still re-checks
    expect(draftBar).toContain("busy || props.readOnly");
    // the page computes the hint from its OWN loads; server guard stays authoritative
    expect(detailPage).toContain("const draftHasData = direct &&");
    expect(detailPage).toContain("hasData={draftHasData}");
    expect(detailPage).toContain('readOnly={role === "finance"}');
  });
  it("the bar is passed ONLY for direct drafts; the shared client just renders the slot", () => {
    expect(detailPage).toContain('directDraftBar={direct && r.status === "draft" ? (');
    expect(detailClient).toContain("directDraftBar?: ReactNode");
    expect(detailClient).toContain("{props.directDraftBar}");
    expect(detailClient).not.toContain("DirectDraftBar"); // slot pattern — no import in the shared client
  });
});

describe("0074 migration — the guard rails are IN the database", () => {
  it("status CHECK gains draft, keeps every existing value, and self-asserts", () => {
    expect(migration).toContain(
      "check (status in ('draft','option','confirmed','in_operation','completed','cancelled','archived'))",
    );
    // no IF EXISTS — if prod's constraint name ever drifted, the apply fails LOUDLY
    expect(migration).toContain("alter table public.reservation drop constraint reservation_status_check;");
    // the assert is NAME-exact: a '%status%' substring match would false-positive on the
    // table's other checks (0061 reservation_rooming_status_chk) and abort the apply
    expect(migration).toContain("conname = 'reservation_status_check'");
    expect(migration).toContain("0074 assert: expected exactly 1 reservation_status_check");
    // …and a second, pattern-based count catches a stale DIFFERENTLY-NAMED status-enum CHECK
    // (leading '(' keeps rooming_status and the draft_direct_only CHECK out of the match)
    expect(migration).toContain("like '%(status = ANY%'");
    expect(migration).toContain("0074 assert: expected exactly 1 status-enum CHECK");
    expect(migration).toContain("set local lock_timeout = '5s';");
  });
  it("write policy split reproduces the LIVE 0066 office-tree semantics EXACTLY (not the flat 0009 predicate)", () => {
    expect(migration).toContain("drop policy if exists reservation_write on public.reservation;");
    expect(migration).toContain("create policy reservation_insert on public.reservation for insert");
    expect(migration).toContain("create policy reservation_update on public.reservation for update");
    // office scope = the LIVE 0066 helper on INSERT with-check AND UPDATE using+with-check (3×),
    // asserted on the policy STATEMENTS only (slice excludes the rollback comment and the RPC).
    const pol = migration.slice(
      migration.indexOf("drop policy if exists reservation_write"),
      migration.indexOf("revoke delete on public.reservation"),
    );
    expect((pol.match(/and private\.auth_can_manage_office\(office_id\)/g) ?? []).length).toBe(3);
    // the superseded flat 0009 predicate must be GONE everywhere (prod pre-apply gate finding)
    expect(migration).not.toContain("auth_office_id() or private.auth_role() in ('admin','master')");
    expect(migration).toContain("revoke delete on public.reservation from public, authenticated, anon;");
    expect(migration).not.toContain("create policy reservation_delete"); // delete is RPC-only by privilege
  });
  it("emptiness runs with OWNER eyes across ALL 14 child tables (caller RLS cannot blind it)", () => {
    const TABLES = [
      "reservation_service_line", "reservation_cost", "invoice", "payment", "traveler",
      "itinerary_day", "reservation_hold", "optional_tour", "guide_cash", "reservation_commission",
      "reservation_segment", "reservation_note", "reservation_supplier_category", "reservation_supplier_assignment",
    ];
    const start = migration.indexOf("create or replace function private.reservation_has_children");
    const end = migration.indexOf("revoke all on function private.reservation_has_children");
    expect(start).toBeGreaterThan(-1);
    const helper = migration.slice(start, end);
    for (const t of TABLES) expect(helper).toContain(`from public.${t} `);
    expect((helper.match(/exists \(select 1 from public\./g) ?? []).length).toBe(TABLES.length);
    expect(helper).toContain("returns boolean language sql stable security definer");
    expect(migration).toContain("if private.reservation_has_children(p_reservation_id) then");
    expect(migration).toContain("This reservation already has operational or financial data. Cancel it instead.");
  });
  it("draft is DIRECT-only at the DB level; money-phase helper + phase.ts both exempt drafts (backfill)", () => {
    expect(migration).toContain("add constraint reservation_draft_direct_only");
    expect(migration).toContain("check (status <> 'draft' or quotation_id is null)");
    expect(migration).toContain("create or replace function private.auth_can_edit_money");
    expect(migration).toContain("or (r.status <> 'draft' and coalesce(r.start_date <= current_date, false))");
    expect(phaseLib).toContain('if (status === "draft") return false;'); // app twin
  });
  it("discard RPC: definer-by-necessity, caller-scope re-checks, 0073 lock key, friendly errors, tight ACLs", () => {
    expect(migration).toContain("security definer set search_path = public");
    expect(migration).toContain("if auth.uid() is null then raise exception");
    expect(migration).toContain("v_r.tenant_id is distinct from private.auth_tenant_id()");
    // office check MIRRORS the live 0066 write policy exactly (auth_can_manage_office), NOT a flat check
    // NULL-SAFE deny-by-default: `is not true` refuses on FALSE and NULL alike — the naive
    // `if not (...)` / `= 'finance'` forms would FAIL OPEN for NULL office/role sessions
    expect(migration).toContain("if private.auth_can_manage_office(v_r.office_id) is not true then");
    expect(migration).toContain("(private.auth_role() <> 'finance') is not true");
    expect(migration).not.toContain("if not (v_r.office_id");
    expect(migration).not.toContain("v_r.office_id = private.auth_office_id()");
    expect(migration).toContain("pg_advisory_xact_lock(hashtextextended('reservation_service_line:' || p_reservation_id::text, 0))");
    expect(migration).toContain("Quote-based reservations cannot be discarded — cancel them instead.");
    expect(migration).toContain("This reservation is already cancelled."); // stale-tab friendliness
    expect(migration).toContain("This reservation is finalized — cancel it instead of discarding.");
    expect(migration).toContain("revoke all on function public.discard_direct_draft_reservation(uuid) from public, anon;");
    expect(migration).toContain("grant execute on function public.discard_direct_draft_reservation(uuid) to authenticated;");
    expect(migration).toContain("revoke all on function private.reservation_has_children(uuid) from public, anon, authenticated;");
  });
});

describe("surroundings — cockpit, docs, invoice gate, past-date warning", () => {
  it("cockpit renders draft distinctly and offers it in the status filter", () => {
    expect(cockpit).toContain("border-dashed border-amber-500");
    expect(cockpit).toContain('"draft", "option", "confirmed"');
  });
  it("cockpit: drafts get NO one-click status buttons, no doc shortcuts, a neutral countdown", () => {
    expect(cockpit).toContain('const isDraft = r.status === "draft";');
    expect(cockpit).toContain("const nexts = isDraft ? [] : nextReservationStatuses(r.status);");
    expect(cockpit).toContain('title="Invoice — unlocks after finalize"');
    expect(cockpit).toContain('title="Guide Sheet — unlocks after finalize"');
    expect(cockpit).toContain('{isDraft ? "in setup" :');
    // drafts carry NO payment/release/invoice urgency — but an imminent/passed departure on
    // an unfinalized draft DOES flag, so forgotten drafts cannot rot silently
    expect(cockpitLib).toContain('if (r.status === "draft") {');
    expect(cockpitLib).toContain("draft — finalize before departure");
    expect(cockpitLib).toContain("unfinalized draft — dates passed");
  });
  it("detail header hides doc links for drafts; ALL four doc routes refuse drafts server-side", () => {
    expect(detailClient).toContain("Documents unlock after finalize");
    for (const doc of [voucherDoc, finalItinDoc, roomingDoc, guideSheetDoc]) {
      expect(doc).toContain('if (isDirectReservation(r) && r.status === "draft") {');
      expect(doc).toContain("Finalize it before generating documents.");
    }
    // the two docs that did not previously load these columns now do (gate needs them)
    expect(roomingDoc).toContain("status,quotation_id");
    expect(guideSheetDoc).toContain("quotation_id,status");
  });
  it("a direct draft cannot receive an invoice (finalize first); quote path untouched", () => {
    expect(invoiceActions).toContain('if (direct && r.status === "draft") throw new Error("Finalize the reservation before issuing an invoice.");');
  });
  it("past dates confirm-once on create, never hard-block; end >= start rule stays", () => {
    expect(newForm).toContain("These dates are in the past. Create anyway?");
    // PFR-CD3 RESTATED — this line's claim is "the end >= start rule is still enforced by the
    // shared mirror, not re-typed here". It is: `directCreateProblem` is that mirror, returning
    // the same authored sentence it always did plus the box to send the operator to.
    // `validateDirectCreate` is now derived from it, so neither reader can drift.
    expect(newForm).toContain("directCreateProblem(");
    expect(newForm, "and the order rule is still NOT re-typed on the screen")
      .not.toContain("d.endDate < d.startDate");
    expect(mirrorUi, "it lives in the mirror, once").toContain("if (d.endDate < d.startDate) return {");
    // honest copy: only an EMPTY draft is discardable
    expect(newForm).toContain("An empty draft can still be discarded");
  });
  it("status lib: conversion comment stays true — direct drafts never come from quotes", () => {
    expect(statusLib).toContain('draft: ["cancelled"]');
    expect(statusLib).toContain('option: ["confirmed", "cancelled"]');
  });
});
