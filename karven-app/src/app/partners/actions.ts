"use server";

import { revalidatePath } from "next/cache";
import { actionContext as context } from "@/lib/supabase/actionContext";
import { suggestPartnerCode, type Tier, type PartnerStatus, type ContactRole, type Channel } from "@/lib/partner/terms";
import { isValidPartnerCode } from "@/lib/invoice/partnerNumber";
import { validatePartnerPaxTiersInput } from "@/lib/pricing/paxTiers";
import type { Tier as PaxTier } from "@/lib/pricing/engine";
import { isValidCountryCode } from "@/lib/geo/countries";
import { isValidLanguageCode, normalizeLanguageCodes } from "@/lib/geo/languages";
import { validatePaymentPolicy, canSeePartnerPaymentTerms } from "@/lib/partner/payment";
import { type SaveResult, saved, refused } from "@/lib/ui/saveResult";
// A-008 PARTNER-01 — `refuse` is gone from this file. It was imported for exactly two sentences,
// both inside savePartnerPaxTiers, and both of those are RETURNED now. A marker only survives the
// server boundary in development, so marking a thrown refusal was always a half-cure; there is no
// thrown refusal left here to mark.
import { isDatabaseInternalMessage } from "@/lib/ui/saveOutcome";
import { canUsePartnerCatalogue, PARTNER_CATALOGUE_WRITE_DENIED } from "@/lib/partner/catalogueAccess";
// PARTNER-WRITE-01 — the SIX writes reachable from /partners/[id] answer instead of throwing.
// A returned value proves the request reached the server AND that the server decided; a thrown
// one proves neither, because a production build replaces the sentence with a digest. The three
// actions BELOW that are not on the detail screen keep their contracts on purpose:
//   createPartner already answers, with SaveResult, and belongs to the /partners LIST screen.
//   approveCityRequest / rejectCityRequest are pressed on the LIST screen's review panel, which
//   this slice does not own; changing them would alter a screen no test here covers.
//
// A-008 PARTNER-01 — that list said savePartnerPaxTiers too, because it is SHARED with the
// quotation builder and PARTNER-WRITE-01 could not change a screen it did not own. This slice
// owns both screens, so it is SEVEN writes now and the shared one is converted with its two
// callers together. The three LIST-screen actions are still out of scope and still throw.
import {
  type PartnerWriteResult,
  PARTNER_COUNTRY_REQUIRED, PARTNER_COUNTRY_UNKNOWN, PARTNER_CITY_UNKNOWN,
  PARTNER_CITY_COUNTRY_MISMATCH, PARTNER_CITY_NEEDS_COUNTRY, PARTNER_PAYMENT_ONE_UNIT,
  PARTNER_CONTACT_NAME_REQUIRED, PARTNER_LANGUAGE_UNKNOWN,
  CITY_REQUEST_COUNTRY_FIRST, CITY_REQUEST_COUNTRY_MISMATCH, CITY_REQUEST_NAME_INVALID,
  CITY_REQUEST_EXISTS, CITY_REQUEST_ALREADY_PENDING,
  PARTNER_PAX_TIERS_INVALID, classifyPaxTiersWriteError,
} from "@/lib/partner/writeOutcome";
import {
  insertWithFreeCode,
  PARTNER_CODE_TAKEN, PARTNER_CODE_EXHAUSTED, PARTNER_CREATE_REFUSED, PARTNER_CREATE_UNCONFIRMED,
} from "@/lib/partner/codeConflict";

// S1 / LEG-001 — Partner geography is CONTROLLED: country is a required ISO 3166-1 code,
// city is an approved tenant catalogue row (tenant-bound composite FK in 0069 makes a
// city/country mismatch impossible at the DB), languages are ISO 639-1 codes written only
// through the set_partner_languages RPC. Source market is REMOVED (LEG-001) — it must
// never reappear in inputs or allowlists. Free-text country/languages columns are gone.

// S1 / LEG-002/003 — payment policy is CONTROLLED after 0070: term codes + separate
// method + conditional day fields, validated by lib/partner/payment (mirror of the DB
// CHECKs + partner_payment_policy_guard). New partners start with NO policy (all NULL);
// the policy is configured on the detail Payment card. Free-text payment_terms is gone.

export interface CreatePartnerInput {
  name: string; code?: string; countryCode: string; tier?: Tier; status?: PartnerStatus;
  currency?: string; segmentFocus?: string;
  creditLimit?: number | null; defaultCommissionPct?: number; notes?: string;
}

export async function createPartner(input: CreatePartnerInput): Promise<SaveResult<string>> {
  const { supabase, userId, tenantId, officeId, role } = await context();
  // PCL-01 — FIRST statement after the context, before validation and before any read of the
  // existing codes. A refusal returned here can say "nothing was written" as a fact rather than
  // an inference, and the caller never learns whether the name or the code they typed was even
  // plausible. 0079 refuses the INSERT independently; this is the authored half.
  if (!canUsePartnerCatalogue(role)) return refused("NOT_PERMITTED", PARTNER_CATALOGUE_WRITE_DENIED);
  if (!input.name?.trim()) throw new Error("Partner name is required.");
  const countryCode = input.countryCode?.trim().toUpperCase();
  if (!countryCode) throw new Error("Country is required.");
  if (!isValidCountryCode(countryCode)) throw new Error("Unknown country — pick one from the list.");

  let code = input.code?.trim().toUpperCase();
  // P2.1C: the partner code doubles as the invoice prefix (WGN-2706-03) — a user-typed code
  // must be 2-5 chars A-Z/0-9. (Auto-suggested codes are unchanged; invoice issue re-validates.)
  if (code && !isValidPartnerCode(code))
    throw new Error("Partner code must be 2-5 characters, A-Z or 0-9 only — it is used as the invoice prefix (e.g. WGN → WGN-2706-03).");
  // PKGC-01 — the operator's own code is never rewritten; only a SUGGESTED one may be re-proposed.
  const codeWasTyped = !!code;
  // The visible codes are a first GUESS, not the authority. `partner_select` scopes this read to the
  // caller's office subtree (0053/0066) while the constraint is tenant-wide (0010), so a code that
  // looks free here can still be taken. The database settles it below; see lib/partner/codeConflict.
  const seen: string[] = [];
  if (!code) {
    const { data: existing } = await supabase.from("partner").select("code");
    for (const r of existing ?? []) seen.push(String(r.code).toUpperCase());
    code = suggestPartnerCode(input.name, seen);
  }
  // ADDENDUM (REVIZOR MINOR-1): the propose/confirm loop lives in the pure module, where a test can
  // execute the SHIPPED code instead of a transcript of it. This function keeps only what needs the
  // request: the row it writes, and how each outcome is reported to the operator.
  const outcome = await insertWithFreeCode<string>({
    firstCode: code, codeWasTyped, seen,
    nextCode: (taken) => suggestPartnerCode(input.name, taken),
    insert: async (candidate) => {
      const { data, error } = await supabase.from("partner").insert({
        tenant_id: tenantId, office_id: officeId, code: candidate, name: input.name.trim(),
        country_code: countryCode, tier: input.tier ?? "regular", status: input.status ?? "active",
        currency: input.currency || "USD",
        segment_focus: input.segmentFocus || null,
        // Owner decision (2026-07-24): only Admin/Master/Finance may set credit_limit (gated like the
        // commercial terms). A non-privileged creator's value is ignored (stored null); no create UI
        // exposes it today.
        credit_limit: canSeePartnerPaymentTerms(role) ? (input.creditLimit ?? null) : null,
        default_commission_pct: input.defaultCommissionPct ?? 0, notes: input.notes || null,
        created_by: userId, // commercial policy starts unset (0070 canonical: null term + null days)
      }).select("id").single();
      return { data: (data?.id as string) ?? null, error };
    },
  });
  if (outcome.kind === "created") {
    revalidatePath("/partners");
    return saved(outcome.data);
  }
  // A typed code is refused out loud rather than quietly replaced — it becomes the invoice prefix.
  if (outcome.kind === "typed_code_taken") return refused("INVALID_INPUT", PARTNER_CODE_TAKEN);
  if (outcome.kind === "exhausted") return refused("WRITE_REFUSED", PARTNER_CODE_EXHAUSTED);
  // The database DECIDED and rolled back — said in an authored sentence that names no table, column
  // or constraint. A LOST answer is not a decision: the row MAY exist, so it keeps THROWING and is
  // read as "we do not know" rather than "nothing was written" (saveResult.ts doctrine).
  if (outcome.kind === "write_refused") return refused("WRITE_REFUSED", PARTNER_CREATE_REFUSED);
  throw new Error(PARTNER_CREATE_UNCONFIRMED);
}

export async function updatePartner(id: string, patch: Record<string, unknown>): Promise<PartnerWriteResult> {
  const { supabase, role } = await context();
  // PCL-01 — before the allowlist is even applied. Every partner edit on the detail screen
  // funnels through here, including the geography and payment saves below, so this one line is
  // the choke point for "may this person change a partner at all". The finer-grained gates that
  // follow (credit_limit, payment terms) stay untouched: they answer a different question —
  // which FIELDS a permitted editor may change — and are still needed for Admin/Master.
  // PARTNER-WRITE-01 — the gate is unchanged; only its ANSWER is. It still runs first, before the
  // allowlist, and it still writes nothing.
  if (!canUsePartnerCatalogue(role)) return { kind: "not_permitted" };
  const allowed = ["name", "country_code", "city_id", "tier", "status", "currency",
    "segment_focus", "credit_limit", "default_commission_pct", "notes", "active",
    "payment_term_code", "payment_method", "prepayment_days_before_arrival", "credit_days"];
  const clean: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const k of allowed) if (k in patch) clean[k] = patch[k];

  // Owner decision (2026-07-24): credit_limit is a commercial figure gated EXACTLY like partner
  // payment terms (Admin/Master/Finance only). A non-privileged edit must NEVER change it — drop it
  // from the patch so their other profile edits still save while credit_limit stays untouched (no
  // clobber). Privileged roles keep full edit/save. Defense-in-depth: the loader also strips it and
  // the client hides the field for non-privileged.
  if ("credit_limit" in clean && !canSeePartnerPaymentTerms(role)) delete clean.credit_limit;

  // Controlled payment policy (LEG-002/003): whenever ANY payment field is patched, the
  // FULL four-field tuple is validated/normalized as one unit (shared lib = mirror of the
  // 0070 CHECKs + transition guard; contradictions are rejected with clear messages).
  const PAY_KEYS = ["payment_term_code", "payment_method", "prepayment_days_before_arrival", "credit_days"] as const;
  if (PAY_KEYS.some((k) => k in clean)) {
    // Owner decision (2026-07-22): only Admin/Master/Finance may view or edit partner payment
    // terms. Supervisor/Regular are rejected server-side (the card is also hidden for them).
    if (!canSeePartnerPaymentTerms(role)) return { kind: "not_permitted" };
    if (!PAY_KEYS.every((k) => k in clean)) return { kind: "invalid", message: PARTNER_PAYMENT_ONE_UNIT };
    // validatePaymentPolicy authors its own operator sentences (mirror of the 0070 CHECKs) and
    // THROWS them. They are ours, not a driver's, so they are relayed as `invalid` rather than
    // replaced — the whole value of that module is that it says which field contradicts which.
    let policy: ReturnType<typeof validatePaymentPolicy>;
    try {
      policy = validatePaymentPolicy({
        termCode: (clean.payment_term_code as string | null) ?? null,
        method: (clean.payment_method as string | null) ?? null,
        prepaymentDays: (clean.prepayment_days_before_arrival as number | string | null) ?? null,
        creditDays: (clean.credit_days as number | string | null) ?? null,
      });
    } catch (e) {
      const m = e instanceof Error ? (e.message ?? "").trim() : "";
      return { kind: "invalid", message: m && !isDatabaseInternalMessage(m) ? m : PARTNER_PAYMENT_ONE_UNIT };
    }
    clean.payment_term_code = policy.payment_term_code;
    clean.payment_method = policy.payment_method;
    clean.prepayment_days_before_arrival = policy.prepayment_days_before_arrival;
    clean.credit_days = policy.credit_days;
  }

  // Controlled geography rules (LEG-001). The 0069 composite FK is the DB authority;
  // these checks produce clear messages and forbid ANY silent behavior.
  if ("country_code" in clean) {
    const cc = typeof clean.country_code === "string" ? clean.country_code.trim().toUpperCase() : clean.country_code;
    if (!cc) return { kind: "invalid", message: PARTNER_COUNTRY_REQUIRED };
    if (!isValidCountryCode(cc as string)) return { kind: "invalid", message: PARTNER_COUNTRY_UNKNOWN };
    clean.country_code = cc;
  }
  if ("country_code" in clean || ("city_id" in clean && clean.city_id != null)) {
    const { data: cur, error: e0 } = await supabase.from("partner")
      .select("id, country_code, city_id").eq("id", id).single();
    // A READ that failed before the write. Nothing was attempted, which is exactly what
    // `not_saved` says — and the driver's sentence, which named the table, is not shown.
    if (e0 || !cur) return { kind: "not_saved" };
    const nextCountry = ("country_code" in clean ? clean.country_code : cur.country_code) as string | null;
    const nextCity = ("city_id" in clean ? clean.city_id : cur.city_id) as string | null;
    if (nextCity != null) {
      if (!nextCountry) return { kind: "invalid", message: PARTNER_CITY_NEEDS_COUNTRY };
      const { data: city, error: e1 } = await supabase.from("city")
        .select("id, country_code").eq("id", nextCity).maybeSingle();
      if (e1) return { kind: "not_saved" };
      if (!city) return { kind: "invalid", message: PARTNER_CITY_UNKNOWN };
      if (city.country_code !== nextCountry) return { kind: "invalid", message: PARTNER_CITY_COUNTRY_MISMATCH };
    }
  }

  const { data, error } = await supabase.from("partner").update(clean).eq("id", id).select("id");
  // The database DECIDED. Its text named a table, a column and a policy, and an operator can do
  // nothing with any of it — the authored neutral sentence says the one thing that matters:
  // nothing was written. A LOST answer never reaches here; it rejects, and the browser reads
  // that as amber "we do not know".
  if (error) return { kind: "not_saved" };
  if (!data?.length) return { kind: "not_found" };
  revalidatePath(`/partners/${id}`);
  revalidatePath("/partners");
  return { kind: "saved" };
}

/** S1 / LEG-001 — one-click geography save: country/city patch + controlled language set.
 *  Languages go through the set_partner_languages RPC (transactional full replacement,
 *  exact-key audit, DB-side role mirror of the partner-edit posture). Unknown codes are
 *  REJECTED loudly — never silently dropped. */
export async function savePartnerGeography(
  partnerId: string,
  input: { countryCode: string; cityId: string | null; languageCodes: string[] },
): Promise<PartnerWriteResult> {
  const { supabase, role } = await context();
  // PCL-01 — guarded here as well as inside updatePartner. This action ALSO calls the
  // set_partner_languages RPC, which updatePartner never reaches, so relying on the delegation
  // would leave the language half of a geography save ungated.
  if (!canUsePartnerCatalogue(role)) return { kind: "not_permitted" };
  // PARTNER-WRITE-01 — the rejected codes are NOT echoed back. They are the operator's own typed
  // input, but echoing a list into a message is how a sentence starts carrying data; the form
  // still shows exactly which chips are selected, which is where the fix is made.
  const unknown = (input.languageCodes ?? []).filter((c) => !isValidLanguageCode(c));
  if (unknown.length) return { kind: "invalid", message: PARTNER_LANGUAGE_UNKNOWN };
  const codes = normalizeLanguageCodes(input.languageCodes);
  // The country/city half is decided by updatePartner. Anything other than `saved` is its
  // decision, relayed unchanged — this action must not upgrade a refusal into a success just
  // because its own second half would have worked.
  const patched = await updatePartner(partnerId, { country_code: input.countryCode, city_id: input.cityId });
  if (patched.kind !== "saved") return patched;
  const { error } = await supabase.rpc("set_partner_languages", { p_partner_id: partnerId, p_codes: codes });
  if (error) {
    if (error.message.includes("PARTNER_LANGUAGES_FORBIDDEN")) return { kind: "not_permitted" };
    return { kind: "not_saved" };
  }
  revalidatePath(`/partners/${partnerId}`);
  return { kind: "saved" };
}

/** S1 / LEG-001 (FINAL, RPC-only) — employee requests a missing city through the 0069
 *  `request_city` DEFINER RPC. The client supplies ONLY partnerId + countryCode + name;
 *  actor/tenant/office/status/normalized-name are derived inside the database. Strict
 *  Country rules: the partner must already have a SAVED country and the request must
 *  match it exactly — the UI says "Save the Partner Country first, then request a
 *  missing City." A pending request is never canonical. */
/** The three answers the 0069 `request_city` RPC can give. PARTNER-WRITE-01 turned them into a
 *  `PartnerWriteResult` at the boundary, so nothing outside this file reads them any more — the
 *  `export` is dropped, the type stays, because the cast below still needs a name for them. */
type CityRequestResult = "exists" | "already_pending" | "requested";

export async function requestCity(input: { countryCode: string; name: string; partnerId: string }): Promise<PartnerWriteResult> {
  const { supabase, role } = await context();
  // PCL-01 — a city request names a PARTNER, and this UI lives on the partner detail screen that
  // is now Admin/Master only. The 0069 RPC still carries its own older role check ('admin',
  // 'master','finance') and is deliberately NOT rewritten by this slice: it is a write path that
  // returns no catalogue data, and reopening a DEFINER function to change one literal is a larger
  // risk than the gate it would close. This line closes it from the application side instead.
  if (!canUsePartnerCatalogue(role)) return { kind: "not_permitted" };
  const { data, error } = await supabase.rpc("request_city", {
    p_partner_id: input.partnerId,
    p_country_code: input.countryCode,
    p_name: input.name,
  });
  if (error) {
    // The 0069 RPC raises NAMED conditions, and those are decisions. Each one keeps the authored
    // sentence it already had; the difference is that the sentence now RETURNS, so a production
    // build cannot replace it with a digest. Anything the RPC did not name is a database answer
    // whose text is never shown.
    if (error.message.includes("PARTNER_COUNTRY_REQUIRED")) return { kind: "invalid", message: CITY_REQUEST_COUNTRY_FIRST };
    if (error.message.includes("CITY_REQUEST_COUNTRY_MISMATCH")) return { kind: "invalid", message: CITY_REQUEST_COUNTRY_MISMATCH };
    if (error.message.includes("CITY_REQUEST_NAME_INVALID")) return { kind: "invalid", message: CITY_REQUEST_NAME_INVALID };
    if (error.message.includes("CITY_REQUEST_FORBIDDEN")) return { kind: "not_permitted" };
    if (error.message.includes("PARTNER_NOT_FOUND")) return { kind: "not_found" };
    return { kind: "not_saved" };
  }
  const answered = ((data as { kind?: string } | null)?.kind ?? "requested") as CityRequestResult;
  revalidatePath(`/partners/${input.partnerId}`);
  revalidatePath("/partners");
  // Two of the three answers wrote NOTHING and are still not failures — `noted` exists for
  // exactly this. Painting them green would claim a request that was never filed; painting them
  // red would claim a refusal the database never made.
  if (answered === "exists") return { kind: "noted", message: CITY_REQUEST_EXISTS };
  if (answered === "already_pending") return { kind: "noted", message: CITY_REQUEST_ALREADY_PENDING };
  return { kind: "saved" };
}

/** Admin (tenant-global) / Master (own office tree) approve: links or creates the
 *  canonical City under the request's country — enforced inside the 0069 DEFINER RPC. */
export async function approveCityRequest(requestId: string, partnerId?: string | null): Promise<string> {
  const { supabase, role } = await context();
  if (!canUsePartnerCatalogue(role)) throw new Error(PARTNER_CATALOGUE_WRITE_DENIED);
  const { data, error } = await supabase.rpc("approve_city_request", { p_request_id: requestId });
  if (error) {
    if (error.message.includes("CITY_APPROVAL_FORBIDDEN")) throw new Error("Only Admin or the office-tree Master may approve city requests.");
    if (error.message.includes("CITY_REQUEST_NOT_PENDING")) throw new Error("This request has already been reviewed.");
    if (error.message.includes("CITY_REQUEST_NOT_FOUND")) throw new Error("Request not found.");
    throw new Error(error.message);
  }
  if (partnerId) revalidatePath(`/partners/${partnerId}`);
  revalidatePath("/partners");
  return data as string;
}

/** S1 owner contract: a rejection ALWAYS carries a meaningful reason — trimmed,
 *  1..300 characters. Validated here for a clear message AND enforced by the 0069 RPC
 *  (CITY_REJECTION_REASON_REQUIRED / CITY_REJECTION_REASON_TOO_LONG) + durable CHECKs:
 *  the database stays authoritative; nothing is silently truncated. */
export async function rejectCityRequest(requestId: string, reason: string, partnerId?: string | null): Promise<void> {
  const clean = (reason ?? "").trim();
  if (clean === "") throw new Error("A rejection reason is required (1–300 characters).");
  if (clean.length > 300) throw new Error("The rejection reason must be at most 300 characters.");
  const { supabase, role } = await context();
  if (!canUsePartnerCatalogue(role)) throw new Error(PARTNER_CATALOGUE_WRITE_DENIED);
  const { error } = await supabase.rpc("reject_city_request", { p_request_id: requestId, p_reason: clean });
  if (error) {
    if (error.message.includes("CITY_REJECTION_REASON_REQUIRED")) throw new Error("A rejection reason is required (1–300 characters).");
    if (error.message.includes("CITY_REJECTION_REASON_TOO_LONG")) throw new Error("The rejection reason must be at most 300 characters.");
    if (error.message.includes("CITY_APPROVAL_FORBIDDEN")) throw new Error("Only Admin or the office-tree Master may reject city requests.");
    if (error.message.includes("CITY_REQUEST_NOT_PENDING")) throw new Error("This request has already been reviewed.");
    if (error.message.includes("CITY_REQUEST_NOT_FOUND")) throw new Error("Request not found.");
    throw new Error(error.message);
  }
  if (partnerId) revalidatePath(`/partners/${partnerId}`);
  revalidatePath("/partners");
}

/** A-008 PARTNER-01 — the sentence thrown when the pax-tier write got no usable answer.
 *
 *  NOBODY READS IT. Both callers map any rejection to their OWN authored amber — the partner card
 *  to `partnerUnconfirmedMessage(savePaxTiers)`, the quotation builder to
 *  `UNCONFIRMED_PARTNER_TIERS`, which names a different screen to go and look at. That is
 *  deliberate: a production build would replace this text anyway, so a transport that depended on
 *  it would be the very defect this slice removes. It exists so the throw is not anonymous in a
 *  server log, and it is UNMARKED — a lost answer is not a decision and must never classify as
 *  one. */
const PAX_TIERS_LOST_ANSWER =
  "KARVEN did not get an answer from the database while saving this partner's default tiers.";

/** S3 / LEG-009/010 — replace (or remove, with null) a partner's COMPLETE pax-tier setup.
 *  Full replacement in ONE update (transactional); row order + duplicates stored verbatim.
 *  Role matrix: Admin (global) or Master (office tree) — enforced here for a clean message AND
 *  authoritatively in the DB by the 0067 column-guard trigger (F1 helpers; never client role).
 *  Finance / Supervisor / Regular are rejected. Saved quotations are NEVER touched by this. */
export async function savePartnerPaxTiers(partnerId: string, tiers: PaxTier[] | null): Promise<PartnerWriteResult> {
  const { supabase, role } = await context();
  // PCL-01 — this gate predates the slice and already named exactly Admin/Master. It now asks
  // the shared predicate instead of repeating the two literals, so the catalogue role set can
  // never drift apart across the nine actions in this file.
  //
  // A-008 PARTNER-01 — HISTORICAL NOTE, because this line has now been rewritten twice and the
  // reasons matter. PARTNER-WRITE-01's MINOR-3 addendum MARKED this refusal with `refuse()` and
  // deliberately kept it THROWING, on the ground that QuoteClient's PFR-AH4 handler classifies a
  // rejection and could not be changed by that slice. Its own comment named the flaw in that
  // compromise: in a PRODUCTION build Next replaces a thrown server-action sentence with generic
  // page text plus a digest, marker and all — so `classifySaveError` found no marker, and this
  // refusal was painted AMBER ("this may already be saved — go and check") over a gate that runs
  // before any database call at all. That is a false statement about the record.
  //
  // The marker is gone because the transport is gone. This RETURNS, like the six actions above,
  // and BOTH of its callers were converted in the same slice — there are exactly two, and the
  // quotation builder is one of them. The `not_permitted` sentence is now derived from the shared
  // subject, so the partner screen and the quote screen cannot drift into two spellings of one
  // rule.
  if (!canUsePartnerCatalogue(role)) return { kind: "not_permitted" };
  // The shared row validator authors its own operator sentences and THROWS them. They are ours,
  // not a driver's, so they are relayed as `invalid` rather than replaced — exactly the shape
  // `validatePaymentPolicy` already has inside updatePartner above. Every one of them is decided
  // before the update statement is built, so "nothing was changed" is a fact here.
  let clean: ReturnType<typeof validatePartnerPaxTiersInput>;
  try {
    clean = validatePartnerPaxTiersInput(tiers);
  } catch (e) {
    const m = e instanceof Error ? (e.message ?? "").trim() : "";
    return { kind: "invalid", message: m && !isDatabaseInternalMessage(m) ? m : PARTNER_PAX_TIERS_INVALID };
  }
  const { data, error } = await supabase.from("partner")
    .update({ default_pax_tiers: clean, updated_at: new Date().toISOString() })
    .eq("id", partnerId).select("id");
  if (error) {
    // The named 0067 condition and the answered/lost rule live together in lib/partner/writeOutcome,
    // where the allow-list derivation for this exact statement is written down and a test can
    // execute it. `null` means the database said nothing usable — that is not a decision, so it
    // is not returned as one.
    const decided = classifyPaxTiersWriteError(error);
    if (decided) return decided;
    throw new Error(PAX_TIERS_LOST_ANSWER);
  }
  // PRESERVED, DELIBERATELY. Zero rows back from an UPDATE does not distinguish "the row is not
  // yours" from "the row is not there any more", and PARTNER-WRITE-01 chose amber for it — go and
  // look — as the cheap mistake. The six sibling actions answer `not_found` for the same shape,
  // which is a real divergence inside one screen; converging them is a behaviour change and
  // belongs to its own slice, not to a transport fix. It stays a THROW because amber is what a
  // rejection already means to both callers, and nothing reads the thrown text.
  if (!data?.length) throw new Error(PAX_TIERS_LOST_ANSWER);
  revalidatePath(`/partners/${partnerId}`);
  revalidatePath("/partners");
  return { kind: "saved" };
}

export interface AddContactInput {
  partnerId: string; name: string; role?: ContactRole; email?: string; phone?: string;
  channel?: Channel | null; language?: string; isDecisionMaker?: boolean; isEmergency?: boolean; notes?: string;
}
export async function addContact(input: AddContactInput): Promise<PartnerWriteResult> {
  const { supabase, userId, tenantId, officeId, role } = await context();
  // PCL-01 — contacts are catalogue detail (names, direct emails and phones of the partner's
  // decision makers). Same gate as the partner row itself, and 0079 tightens partner_contact's
  // own policies to match.
  if (!canUsePartnerCatalogue(role)) return { kind: "not_permitted" };
  if (!input.name?.trim()) return { kind: "invalid", message: PARTNER_CONTACT_NAME_REQUIRED };
  const { error } = await supabase.from("partner_contact").insert({
    tenant_id: tenantId, office_id: officeId, partner_id: input.partnerId, name: input.name.trim(),
    role: input.role ?? "other", email: input.email || null, phone: input.phone || null,
    channel: input.channel || null, language: input.language || null,
    is_decision_maker: !!input.isDecisionMaker, is_emergency: !!input.isEmergency, notes: input.notes || null,
    created_by: userId,
  });
  if (error) return { kind: "not_saved" };
  revalidatePath(`/partners/${input.partnerId}`);
  return { kind: "saved" };
}

/** Never hard-delete — deactivate. */
export async function setContactActive(id: string, partnerId: string, active: boolean): Promise<PartnerWriteResult> {
  const { supabase, role } = await context();
  if (!canUsePartnerCatalogue(role)) return { kind: "not_permitted" };
  const { data, error } = await supabase.from("partner_contact").update({ active }).eq("id", id).select("id");
  if (error) return { kind: "not_saved" };
  if (!data?.length) return { kind: "not_found" };
  revalidatePath(`/partners/${partnerId}`);
  return { kind: "saved" };
}
