// Alpha Repair Pack 3 — alpha re-entry blocker fixes (NO migration). Source-pin style
// (matches alphaRepairPack*.test.ts / quoteBuilderVisibilityHardening.test.ts). RP3 removes
// current alpha re-entry blockers + confusing logic from the live workflow:
//   item 2 (FIT/Individual): hide the group-only lifecycle panel for individual bookings;
//   item 5 (return-home): a clear card-level reminder + an EXPLICIT "Use tour end date" prefill
//     (no auto-derive on load — LEG-004 blank-stays-blank preserved).
// Items 1 (partner language save) and 3 (Final Itinerary render) did NOT reproduce from source
// (already resolved by S1/0069 + S4); these are REGRESSION PINS locking the correct behavior.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
const stripComments = (src: string) => src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, "");

describe("RP3 item 2 — Individual/FIT hides the group-lifecycle truth panel", () => {
  const src = stripComments(read("./reservations/[id]/ReservationDetailClient.tsx"));
  it("gates TruthPanel on market and shows a de-emphasized note for individual bookings", () => {
    expect(src).toContain('r.market === "individual"');
    expect(src).toContain("Individual / FIT");
    // TruthPanel is still rendered for the group (non-individual) branch — not deleted.
    expect(src).toContain("<TruthPanel reservationId={r.id}");
  });
  it("is conservative — operational controls stay for individual bookings", () => {
    expect(src).toContain("SupplierAssignmentPanelConnected"); // supplier readiness kept
    expect(src).toContain("PaymentScheduleCard");               // payment schedule kept
    expect(src).toContain("Travelers &amp; rooming");           // rooming roster kept
  });
});

describe("RP3 addendum — individual/FIT keep hotel-hold controls but drop the group-threshold noise", () => {
  const src = stripComments(read("./reservations/[id]/ReservationDetailClient.tsx"));
  it("keeps the hotel-hold deadline block + Hotel holds (live-status-gated, valid for an individual hotel booking)", () => {
    // the whole block is gated on reservation STATUS + tour phase, never on market — it stays for
    // individual bookings (S3e-4b: the shared actionability test, so all four surfaces agree)
    expect(src).toContain("const deadlineLive = holdDeadlineActionable(r.status, r.start_date, today);");
    // S3e-4b: the literal heading moved into HOLD_DEADLINE_HEADING — an option still reads
    // "Option release deadline", a confirmed booking reads "Hotel hold deadline".
    expect(src).toContain("{deadlineHeading}");
    expect(src).toContain("Hotel holds");
    expect(src).toContain("+ Add hold"); // hold-management controls remain available to individual bookings
  });
  it("suppresses only the 10-room GROUP threshold warning for individual/FIT", () => {
    expect(src).toContain('holdSum.belowThreshold && r.market !== "individual"');
    expect(src).toContain("below the 10-room group threshold"); // warning text unchanged (still shown for group)
  });
});

describe("RP3 item 5 — return-home reminder + explicit tour-end helper (LEG-004 preserved)", () => {
  const src = stripComments(read("./reservations/[id]/PaymentScheduleCard.tsx"));
  const parent = stripComments(read("./reservations/[id]/ReservationDetailClient.tsx"));
  it("takes the tour end date and exposes an explicit one-click prefill", () => {
    expect(src).toContain("endDate: string | null;");
    expect(src).toContain("Use tour end date");
    expect(src).toContain("canUseTourEnd");
    expect(parent).toContain("endDate={r.end_date}");
  });
  it("shows a card-level unresolved reminder when a term needs the date but it is blank", () => {
    expect(src).toContain("needsReturnHome");
    expect(src).toContain("return home date");
  });
  it("NEVER auto-derives on load — tour-end reaches the field ONLY via the button onClick", () => {
    expect(src).toContain("onClick={() => { if (props.endDate) setHomeDate(props.endDate); }}");
    expect(src).not.toMatch(/useEffect\([^)]*setHomeDate/);
    expect(src).not.toContain("useState(props.returnHomeDate ?? props.endDate");
    // the initial field value is the persisted return-home date only (or blank)
    expect(src).toContain('useState(props.returnHomeDate ?? "")');
  });
});

describe("RP3 item 1 — partner language save→load round-trip is wired (regression pin)", () => {
  const geoCard = stripComments(read("./partners/GeographyCard.tsx"));
  const actions = stripComments(read("./partners/actions.ts"));
  const detailPage = stripComments(read("./partners/[id]/page.tsx"));
  const detailClient = stripComments(read("./partners/[id]/PartnerDetailClient.tsx"));
  it("save path: card passes languageCodes → savePartnerGeography → set_partner_languages RPC", () => {
    expect(geoCard).toContain("languageCodes: langs");
    expect(geoCard).toContain("savePartnerGeography(props.partnerId");
    expect(actions).toContain('supabase.rpc("set_partner_languages"');
  });
  it("load path: page reads partner_language and passes languageCodes to the card", () => {
    expect(detailPage).toContain('from("partner_language").select("language_code")');
    expect(detailPage).toContain("languageCodes={(langRows ?? []).map");
    expect(detailClient).toContain("languageCodes={props.languageCodes}");
  });
});

describe("RP3 item 3 — Final Itinerary render is faithful + client-safe (regression pin)", () => {
  const src = stripComments(read("./reservations/[id]/final-itinerary/page.tsx"));
  it("renders actual itinerary_day rows and shows [TBC] only when confirmed", () => {
    expect(src).toContain('.from("itinerary_day")');
    expect(src).toContain('confirmed ? "[TBC]" : ""');
  });
  it("the client document never queries sale/cost/supplier data", () => {
    expect(src).toContain('id="finaldoc"');
    // direct-reservation services: name/category/date/status ONLY (no sale/cost/supplier columns)
    expect(src).toContain('.select("name, category, service_date, status")');
    // menus: dish content only, never cost/currency/internal-name
    expect(src).toContain('.select("id, content")');
    // internal readiness pre-check is screen-only and excluded from the exported doc
    expect(src).toContain("Service readiness — internal");
    expect(src).toContain("no-print");
  });
});
