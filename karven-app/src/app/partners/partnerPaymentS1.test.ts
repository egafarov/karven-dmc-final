// S1 Phase B — source pins for payment terms & return-home schedules (LEG-002/003/004;
// FINAL discovery). Pins the 0070 contracts (CHECKs, transition guard, reservation audit
// split incl. the SNAPSHOT-INCLUSIVE mixed guard, capture v2 events, ACLs), the action
// surfaces (one-unit payment patch, conversion snapshot, return-home-only writes) and the
// UI rules (conditional fields, no release-date options, home-vs-tour-end helper text).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// PARTNER-WRITE-01 — relative, because the `@/` alias is not resolvable under vitest.
import { PARTNER_PAYMENT_ONE_UNIT } from "../../lib/partner/writeOutcome";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const m70 = readFileSync(join(process.cwd(), "supabase", "migrations", "0070_partner_payment_return_home.sql"), "utf8");
const partnerActions = read("app", "partners", "actions.ts");
const paymentCard = read("app", "partners", "PaymentCard.tsx");
const partnerDetail = read("app", "partners", "[id]", "PartnerDetailClient.tsx");
const quoteActions = read("app", "quote", "actions.ts");
const rhActions = read("app", "reservations", "paymentPolicyActions.ts");
const scheduleCard = read("app", "reservations", "[id]", "PaymentScheduleCard.tsx");
const resDetail = read("app", "reservations", "[id]", "ReservationDetailClient.tsx");
const resDetailPage = read("app", "reservations", "[id]", "page.tsx");
const paymentLib = read("lib", "partner", "payment.ts");

describe("0070 — durable CHECKs + transition guard (FINAL §4)", () => {
  it("canonical term shapes are CHECK-enforced on partner AND reservation", () => {
    for (const c of ["partner_payment_term_chk", "reservation_payment_term_chk"]) expect(m70).toContain(c);
    expect(m70).toMatch(/when 'credit'\s+then credit_days is not null and credit_days > 0 and prepayment_days_before_arrival is null/);
    expect(m70).toContain("else false end));"); // unknown codes rejected
    for (const c of ["partner_credit_days_positive_chk", "partner_prepay_days_nonneg_chk", "partner_payment_method_len_chk",
      "reservation_credit_days_positive_chk", "reservation_prepay_days_nonneg_chk", "reservation_payment_method_len_chk"]) {
      expect(m70).toContain(c);
    }
  });
  it("transition guard: byte-equal grandfather escape + stale-shape rejection + Cash default", () => {
    expect(m70).toContain("create or replace function private.partner_payment_policy_guard()");
    expect(m70).toContain("PARTNER_PAYMENT_STALE_SHAPE");
    expect(m70).toMatch(/is not distinct from\s+\(old\.payment_term_code, old\.payment_method, old\.prepayment_days_before_arrival, old\.credit_days\)/);
    expect(m70).toMatch(/new\.payment_term_code = 'upon_arrival' and new\.payment_method is null/);
    expect(m70).toContain("new.payment_method := 'Cash'");
  });
  it("legacy migration is deterministic: 0->NULL credit days, evidence-first, exact maps, column dropped", () => {
    expect(m70).toContain("update public.partner set credit_days = null where credit_days = 0;");
    expect(m70).toContain("'payment_terms', p.payment_terms, 'ambiguous'");
    expect(m70).toContain("('PREPAID', 'full_prepayment')");
    expect(m70).toContain("('50AFTERDEPARTURE', 'split_50_50')");
    expect(m70).toMatch(/\^CREDIT\(\[0-9\]\+\)\(DAYS\)\?\$/);
    expect(m70).not.toMatch(/'DEPOSIT'/); // deposit stays ambiguous — never auto-mapped
    expect(m70).toContain("alter table public.partner drop column if exists payment_terms;");
  });
  it("return_home_date is added nullable and NEVER backfilled from anything", () => {
    expect(m70).toContain("add column if not exists return_home_date date");
    expect(m70).not.toMatch(/set\s+return_home_date/i); // no migration write touches it
    expect(m70).not.toMatch(/return_home_date\s*=\s*(r\.|q\.|p\.)?end_date/i);
  });
});

describe("0070 — reservation audit split + snapshot-inclusive mixed guard (FINAL §4/corr.3)", () => {
  it("reservation-dedicated capture strips snapshot AND payment_method text", () => {
    expect(m70).toContain("create or replace function private.reservation_audit_capture()");
    expect(m70).toMatch(/to_jsonb\(old\) - 'snapshot' - 'payment_method'/);
    expect(m70).toContain("'payment_method_changed', true");
  });
  it("return-home capture payload is EXACTLY the three mandated keys (no audit_event)", () => {
    expect(m70).toMatch(/jsonb_build_object\('reservation_id', new\.id,\s*'old_return_home_date', old\.return_home_date,\s*'new_return_home_date', new\.return_home_date\)/);
    const rh = m70.slice(m70.indexOf("create or replace function private.reservation_return_home_audit_capture"),
      m70.indexOf("create or replace function private.reservation_return_home_mixed_guard"));
    expect(rh.length).toBeGreaterThan(100);
    expect(rh).not.toContain("audit_event");
  });
  it("mixed guard excludes ONLY updated_at — snapshot is NOT excluded (audit-bypass closed)", () => {
    expect(m70).toMatch(/\(to_jsonb\(old\) - 'return_home_date' - 'updated_at'\)\s*is distinct from\s*\(to_jsonb\(new\) - 'return_home_date' - 'updated_at'\)/);
    const guard = m70.slice(m70.indexOf("create or replace function private.reservation_return_home_mixed_guard"),
      m70.indexOf("4d. trigger split"));
    expect(guard.length).toBeGreaterThan(100);
    expect(guard).not.toContain("- 'snapshot'");
    expect(m70).toContain("RESERVATION_RETURN_HOME_MIXED_UPDATE");
  });
  it("trigger split: WHEN-narrowed generic update + UPDATE OF return-home + guard; 0036 untouched", () => {
    expect(m70).toMatch(/create trigger audit_reservation_update\s+after update on public\.reservation\s+for each row\s+when \(old\.return_home_date is not distinct from new\.return_home_date\)/);
    expect(m70).toContain("after update of return_home_date on public.reservation");
    expect(m70).toContain("create trigger reservation_return_home_guard");
    expect(m70).not.toContain("replace function private.audit_capture()");
  });
});

describe("0070 — partner capture v2 (strict superset) + ACLs", () => {
  it("adds payment/profile events while lifecycle+geography stay byte-identical", () => {
    for (const e of ["partner_created", "partner_deleted", "partner_geography_changed", "partner_payment_changed", "partner_profile_changed"]) {
      expect(m70).toContain(`'${e}'`);
    }
    expect(m70).toContain("'payment_method_changed', new.payment_method is distinct from old.payment_method");
    expect(m70).toContain("'geography_changed', true, 'payment_changed', true");
    expect(m70).toMatch(/after insert or delete or update of\s+country_code, city_id, payment_term_code, payment_method, prepayment_days_before_arrival, credit_days/);
    // allowlists, not row-minus-keys: the ONLY to_jsonb(...) - '…' uses are the reservation
    // capture strips (snapshot/payment_method) and the mixed-guard comparison (return_home_date)
    expect(m70).not.toMatch(/to_jsonb\((new|old)\)\s*-\s*'(?!snapshot|payment_method|return_home_date)/);
  });
  it("all four new functions are trigger-/internal-only", () => {
    for (const fn of ["partner_payment_policy_guard()", "reservation_audit_capture()", "reservation_return_home_audit_capture()", "reservation_return_home_mixed_guard()"]) {
      expect(m70).toContain(`revoke all on function private.${fn} from public, anon, authenticated;`);
    }
  });
});

describe("actions — one-unit payment policy + conversion snapshot + return-home-only writes", () => {
  it("updatePartner validates the FULL payment tuple as one unit; payment_terms is gone", () => {
    expect(partnerActions).toContain("validatePaymentPolicy({");
    // HISTORICAL GUARD, RESTATED — PARTNER-WRITE-01 moved this sentence out of a `throw` and into
    // lib/partner/writeOutcome, because a thrown sentence is replaced by a digest in a production
    // build. The rule is unchanged: patch all four payment fields or none.
    expect(partnerActions).toContain('return { kind: "invalid", message: PARTNER_PAYMENT_ONE_UNIT };');
    expect(PARTNER_PAYMENT_ONE_UNIT).toContain("Payment policy is saved as one unit");
    const allowed = partnerActions.slice(partnerActions.indexOf("const allowed"), partnerActions.indexOf("];", partnerActions.indexOf("const allowed")));
    expect(allowed).toContain('"payment_term_code"');
    expect(allowed).not.toContain('"payment_terms"');
  });
  it("createPartner starts partners with NO policy (no credit_days/payment_terms insert)", () => {
    const create = partnerActions.slice(partnerActions.indexOf("export async function createPartner"), partnerActions.indexOf("export async function updatePartner"));
    expect(create).not.toContain("credit_days");
    expect(create).not.toContain("payment_terms");
  });
  it("conversion snapshots the partner policy read-only and never sets return_home_date", () => {
    expect(quoteActions).toContain('select("payment_term_code, payment_method, prepayment_days_before_arrival, credit_days")');
    // PFR-AH4 RESTATED — the payment snapshot is built inside the guard that turns a preparation
    // failure into an answer instead of a digest, so it reaches the insert off the `prep` object.
    // What this pin owns is unchanged: the whole policy is spread onto the reservation as ONE unit.
    expect(quoteActions).toContain("...prep.paymentSnapshot");
    // PFR-AH4 — the window is anchored on the DECLARATION rather than on the first appearance of
    // the word. The preparation block is now typed (`paymentSnapshot: Record<string, unknown>` in
    // the `prep` shape), so "first occurrence" started matching a type annotation above the
    // explanatory comment and the window swallowed the very sentence that says return_home_date is
    // never set here. The claim is unchanged: from where the snapshot is built to the insert, this
    // action must not write that column.
    const conv = quoteActions.slice(quoteActions.indexOf("let paymentSnapshot"), quoteActions.indexOf("reservation_one_per_quotation"));
    expect(conv.length).toBeGreaterThan(100);
    expect(conv).not.toContain("return_home_date");
  });
  it("conversion copies ONLY a canonical policy (owner correction: no stale null-term leak)", () => {
    // the raw inline copy is gone; the shared canonical normalizer is the only path
    expect(quoteActions).toContain("paymentSnapshot = normalizePaymentSnapshot(pp);");
    expect(quoteActions).toContain('import { normalizePaymentSnapshot } from "@/lib/partner/payment";');
    expect(quoteActions).not.toMatch(/pp\?\.payment_term_code/);
    expect(paymentLib).toContain("export function normalizePaymentSnapshot");
    expect(paymentLib).toContain("if (!pp || !pp.payment_term_code || !isValidPaymentTermCode(pp.payment_term_code)) return {};");
  });
  it("reservation CHECK is the complete canonical rule — NO grandfather escape (owner correction)", () => {
    const resAnchor = "conname = 'reservation_payment_term_chk'";
    const resChk = m70.slice(m70.indexOf(resAnchor), m70.indexOf("conname = 'reservation_prepay_days_nonneg_chk'"));
    expect(resChk).toContain("when payment_term_code is null");
    expect(resChk).toContain("then credit_days is null and prepayment_days_before_arrival is null");
    expect(resChk).toContain("else false");
    // the lax partner-style prefix must NOT guard the reservation constraint
    expect(resChk).not.toContain("payment_term_code is null or (case");
    // the PARTNER constraint legitimately keeps its grandfather-compatible shape
    const pChk = m70.slice(m70.indexOf("conname = 'partner_payment_term_chk'"), m70.indexOf("conname = 'partner_prepay_days_nonneg_chk'"));
    expect(pChk).toContain("payment_term_code is null or (case payment_term_code");
  });
  it("setReturnHomeDate writes EXACTLY return_home_date + updated_at with the status guard", () => {
    expect(rhActions).toMatch(/\.update\(\{ return_home_date: clean, updated_at: new Date\(\)\.toISOString\(\) \}\)/);
    expect(rhActions).toContain('r.status === "cancelled" || r.status === "archived"');
    expect(rhActions).toContain("RESERVATION_RETURN_HOME_MIXED_UPDATE");
    expect(rhActions).not.toContain("end_date"); // never derived from local tour end
  });
});

describe("UI — payment card + schedule card (LEG-003/004)", () => {
  it("payment card: conditional term fields, editable Cash, no release-date options", () => {
    expect(paymentCard).toContain('term === "full_prepayment" || term === "split_50_50"');
    expect(paymentCard).toContain('term === "credit"');
    expect(paymentCard).toMatch(/upon_arrival" && method\.trim\(\) === ""\) setMethod\("Cash"\)/);
    expect(paymentCard).not.toMatch(/release/i);
    // Legacy column is GONE as a form field/payload key; the ONLY remaining literal is the
    // review-note marker (partner_migration_review.field = 'payment_terms') routing notes
    // to the PaymentCard instead of the GeographyCard.
    expect(partnerDetail).toContain('n.field !== "payment_terms"');
    expect(partnerDetail).toContain('n.field === "payment_terms"');
    expect(partnerDetail).not.toMatch(/payment_terms\s*:/);
    expect(partnerDetail).not.toContain("credit_days:");
  });
  it("schedule card: home-vs-tour-end helper, unresolved warnings, no fabricated dates", () => {
    expect(scheduleCard).toContain("not the local tour end");
    expect(scheduleCard).toContain("unresolved — needs return home date");
    expect(scheduleCard).toContain("derivePaymentSchedule({");
    // the payment-schedule DERIVATION anchors to start_date (arrival) + return home ONLY (never end_date)
    expect(scheduleCard).toContain("arrivalDate: props.startDate");
    // RP3 — the card now offers an EXPLICIT one-click "Use tour end date" prefill (user-chosen),
    // so endDate is referenced; the LEG-004 invariant is that it is NEVER auto-derived on load.
    expect(scheduleCard).toContain("Use tour end date");
    expect(scheduleCard).toContain('useState(props.returnHomeDate ?? "")'); // initial = persisted value only
    expect(scheduleCard).not.toMatch(/useEffect\([^)]*setHomeDate/); // never auto-fills via an effect
    expect(scheduleCard).not.toContain("useState(props.returnHomeDate ?? props.endDate"); // not seeded from tour end
    expect(resDetail).toContain("<PaymentScheduleCard");
    expect(resDetailPage).toContain("return_home_date");
  });
});
