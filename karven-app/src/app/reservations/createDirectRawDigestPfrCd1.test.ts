// PFR-CD1 — CREATING A DIRECT RESERVATION, PINNED AT SOURCE.
//
// The third and last raw path on this line. PR #144 took `Discard draft`, PR #145 took
// `Finalize reservation`, and this takes the form that starts them both:
// `createDirectReservation` reported nine authored refusals by throwing plus one bare
// `error.message` from the insert, and `NewDirectReservationForm` ended
// `catch (e) { setErr(e instanceof Error ? e.message : String(e)) }`.
//
// TWO HONEST QUALIFICATIONS, so nobody reads this file as a bigger claim than it is.
//
// 1. The client MIRROR already caught most of these before the action was called
//    (`validateDirectCreate` — partner-or-company, dates, order, pax, currency). The server's
//    copies are defence-in-depth, reachable by a tampered payload or by mirror/server drift. The
//    everyday defects were the last two: a database refusal and a lost answer.
// 2. The action could CRASH, not merely mis-report. It ended `return res.id as string`, and
//    `as string` is a lie the compiler cannot catch: an insert that reported success with no row
//    back was a TypeError inside a server action — the digest again, by another road.
//
// AND THE LOST ANSWER MATTERS MORE HERE THAN ANYWHERE ELSE IN THIS FAMILY. Discard, finalize and
// status are idempotent or guarded; pressing "Create reservation" twice makes TWO bookings. A red
// "nothing was created" on an answer nobody has is the instruction that produces the duplicate.
//
// Behaviour is EXECUTED in lib/reservation/createDirectOutcome.test.ts. This file pins the two
// files no test can import — a "use server" module and a "use client" component.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

const ACT = () => code(RAW("app/reservations/directActions.ts"));
const FORM = () => code(RAW("app/reservations/new/NewDirectReservationForm.tsx"));
const MOD = () => code(RAW("lib/reservation/createDirectOutcome.ts"));
const MIRROR = () => code(RAW("lib/reservation/directUi.ts"));

/** One function's body, entered past its PARAMETER LIST so an inline object type in the parameters
 *  cannot be mistaken for the body, and closed by brace matching so an assertion about THIS
 *  function cannot be satisfied by the next one. */
const body = (src: string, signature: string): string => {
  const at = src.indexOf(signature);
  expect(at, `signature present: ${signature}`).toBeGreaterThan(-1);
  let i = src.indexOf("(", at);
  let paren = 0;
  for (; i < src.length; i++) {
    if (src[i] === "(") paren++;
    else if (src[i] === ")") { paren--; if (paren === 0) { i++; break; } }
  }
  const open = src.indexOf("{", i);
  expect(open, `body brace found for ${signature}`).toBeGreaterThan(-1);
  let depth = 0;
  for (let k = open; k < src.length; k++) {
    if (src[k] === "{") depth++;
    else if (src[k] === "}") { depth--; if (depth === 0) return src.slice(open, k + 1); }
  }
  throw new Error(`unbalanced braces after ${signature}`);
};

const createAction = () => body(ACT(), "export async function createDirectReservation(");
const finalizeAction = () => body(ACT(), "export async function finalizeDirectReservation(");
const discardAction = () => body(ACT(), "export async function discardDirectDraft(");
const submitHandler = () => body(FORM(), "async function submit(");

describe("§0 the scans are not vacuous", () => {
  it("every file loads and every extracted region really is the function it claims", () => {
    expect(RAW("app/reservations/directActions.ts")).toMatch(/^\s*["']use server["']/);
    expect(RAW("app/reservations/new/NewDirectReservationForm.tsx")).toMatch(/^\s*["']use client["']/);
    expect(RAW("lib/reservation/createDirectOutcome.ts"), "the module is pure — no directive")
      .not.toMatch(/^\s*["']use (server|client)["']/);
    expect(createAction()).toContain('from("reservation").insert({');
    // PFR-CD3 RESTATED — a non-vacuity check: the extracted region really is the submit handler,
    // recognised by the mirror call it opens with. The mirror is now `directCreateProblem`.
    expect(submitHandler()).toContain("directCreateProblem(");
    expect(code(createAction()), "comment stripping really ran").not.toContain("PFR-CD1");
  });

  it("the three action bodies are pairwise disjoint", () => {
    const src = ACT();
    const spans = [createAction(), finalizeAction(), discardAction()]
      .map((b) => [src.indexOf(b), src.indexOf(b) + b.length] as const);
    for (const [a] of spans) expect(a, "each region was found").toBeGreaterThan(-1);
    for (let i = 0; i < spans.length; i++)
      for (let j = i + 1; j < spans.length; j++)
        expect(spans[i][1] <= spans[j][0] || spans[j][1] <= spans[i][0],
          `regions ${i} and ${j} must not overlap`).toBe(true);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE INVENTORY — every server action in directActions, classified
   ────────────────────────────────────────────────────────────────────────── */

type ActionRow = { action: string; transport: "answers" | "throws"; slice: string };
const DIRECT_ACTIONS: readonly ActionRow[] = [
  { action: "createDirectReservation", transport: "answers", slice: "PFR-CD1 — this one" },
  { action: "finalizeDirectReservation", transport: "answers", slice: "PFR-FD1 / PR #145" },
  { action: "discardDirectDraft", transport: "answers", slice: "PFR-DD1 / PR #144" },
];

describe("§1 the inventory is complete and honest", () => {
  it("this file exports exactly these three actions, and every one of them ANSWERS", () => {
    const a = ACT();
    const exported = [...a.matchAll(/export async function (\w+)\(/g)].map((m) => m[1]).sort();
    expect(exported, "a fourth action would be an unclassified path")
      .toEqual([...DIRECT_ACTIONS].map((r) => r.action).sort());
    expect(DIRECT_ACTIONS.filter((r) => r.transport !== "answers"),
      "no raw path is left in this file").toHaveLength(0);
    expect(a, "and NOTHING in it throws any more").not.toContain("throw new Error");
  });

  it("NO raw-message debt is claimed fixed outside this slice", () => {
    // PFR-TPL1 INVERTED, with the reason named. This pin used to assert that `deleteTemplate` was
    // STILL THROWING, because PFR-CD1 deliberately did not own the Templates screen. It was
    // written to fail the moment somebody fixed it, and it did exactly that: the PFR-TPL1 slice
    // converted it. The pin is inverted rather than deleted, so the fact it was recording is
    // preserved and the stronger fact replaces it — this file's slice still did not touch it.
    const del = body(code(RAW("app/quote/actions.ts")), "export async function deleteTemplate(");
    expect(del, "deleteTemplate answers now, since PFR-TPL1").not.toContain("throw new Error");
    expect(del, "…over its own union, not one this slice owns").toContain("templateDeleteRefused(");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE ACTION ANSWERS — no throw, no echoed driver text, same rules
   ────────────────────────────────────────────────────────────────────────── */
describe("§2 createDirectReservation", () => {
  it("has NO throw left in it — every exit is a returned outcome", () => {
    const c = createAction();
    expect(c, "the whole defect in one word").not.toContain("throw");
    expect(c, "and it never constructs an Error either").not.toMatch(/new Error\(/);
    expect(RAW("app/reservations/directActions.ts"), "its return type says so")
      .toContain("createDirectReservation(input: CreateDirectReservationInput): Promise<CreateDirectOutcome>");
    // Exactly ten, matching the ten rows of the §"maps EVERY refusal" checklist below. An exact
    // count rather than a floor: a floor lets a rule be dropped as long as another is duplicated.
    expect((c.match(/return createDirectRefused\(/g) ?? []).length,
      "one refusal per rule the action enforces").toBe(10);
  });

  it("SUCCESS returns the id, and only when there is one to return", () => {
    const c = createAction();
    // `return res.id as string` is gone. The compiler could not catch that cast, and an insert
    // that answered with no row was a TypeError inside a server action.
    expect(c, "the cast that could crash the action").not.toContain("res.id as string");
    expect(c).toContain('const newId = typeof res?.id === "string" ? res.id : "";');
    expect(c).toContain("if (!newId) return createDirectUnconfirmed(CREATE_NO_ID);");
    // The success is the LAST statement of the body — a bare `toContain` would also match a
    // `created` written anywhere else, which is exactly how a mutant survived PFR-FD1's first pass.
    expect((c.match(/return createDirectCreated\(/g) ?? []).length, "exactly one success exit").toBe(1);
    expect(c, "…and it is the last thing the body does")
      .toMatch(/safeRevalidate\([^\n]*\);\s*return createDirectCreated\(newId\);\s*\}$/);
  });

  it("never echoes the database's own words", () => {
    const c = createAction();
    expect(c, "the driver's sentence is classified, not forwarded").not.toContain("error.message");
    expect(c, "the ONE unprovable branch defers to the pure rule").toContain("if (error) return createDirectFailure(error);");
  });

  it("maps EVERY refusal this action can reach, each to its own sentence", () => {
    const c = createAction();
    const REQUIRED: ReadonlyArray<readonly [string, string]> = [
      ["not signed in / no profile / no office", "if (!ctx) return createDirectRefused(CREATE_NOT_PERMITTED);"],
      ["finance read-only", 'if (role === "finance") return createDirectRefused(CREATE_FINANCE_READ_ONLY);'],
      ["may not link a partner", "if (input.partnerId && !mayLink) return createDirectRefused(CREATE_PARTNER_LINK_DENIED);"],
      ["partner required", "if (!input.partnerId) return createDirectRefused(CREATE_PARTNER_REQUIRED);"],
      ["partner not visible", "if (!partner) return createDirectRefused(CREATE_PARTNER_NOT_VISIBLE);"],
      ["partner in another office", "if (partner.office_id !== officeId) return createDirectRefused(CREATE_PARTNER_OTHER_OFFICE);"],
      ["company name required", "if (!typed) return createDirectRefused(CREATE_COMPANY_REQUIRED);"],
      ["dates required", "return createDirectRefused(CREATE_DATES_REQUIRED);"],
      ["end before start", "if (input.endDate < input.startDate) return createDirectRefused(CREATE_DATES_ORDER);"],
      ["pax below 1", "if (!Number.isFinite(pax) || pax < 1) return createDirectRefused(CREATE_PAX_REQUIRED);"],
    ];
    expect(REQUIRED).toHaveLength(10);
    for (const [what, line] of REQUIRED) expect(c, `${what} is still mapped`).toContain(line);
  });

  it("HONEST LIMIT: sale currency is COERCED here, so it has no refusal to map", () => {
    // The ticket lists "invalid sale currency" among the cases to cover. On the CREATE path it is
    // not reachable as a refusal and never was: the action calls `saleCcy(...)`, which normalises
    // anything that is not USD/EUR rather than rejecting it, and the mirror blocks the operator
    // first. Inventing a server refusal here would have been new behaviour dressed as a fix.
    // Written down rather than left silent, so the gap is a decision and not an oversight.
    const c = createAction();
    expect(c).toContain("const sale = saleCcy(input.saleCurrency);");
    expect(c, "no currency refusal exists on this path").not.toContain("CREATE_SALE_CURRENCY");
    expect(MIRROR(), "the browser is where an operator meets that rule")
      .toContain('export const SALE_CURRENCY_FOR_DIRECT = "Sale currency must be USD or EUR.";');
    // …and finalize DOES refuse it, on the frozen snapshot, which is where it becomes checkable.
    expect(finalizeAction()).toContain("return reservationRefused(FINALIZE_SALE_CURRENCY);");
  });

  it("THE RULES THEMSELVES are untouched — same conditions, same order", () => {
    const c = createAction();
    expect(c).toContain("const mayLink = canLinkPartner(role);");
    expect(c).toContain("partner_id: partnerId, partner_name: partnerName,");
    expect(c).toContain('status: "draft", snapshot,');
    expect(c).toContain("const pax = Math.round(Number(input.pax));");
    expect(c).toContain("const foc = Math.max(0, Math.round(Number(input.foc) || 0));");
    expect(c, "the frozen snapshot is unchanged")
      .toContain("const snapshot = { direct: true, saleCurrency: sale, fx, startDate: input.startDate };");
    expect(c, "the R-code still comes from the tenant numbering pattern")
      .toContain("const code = renderNumber(cfg.numbering.reservation);");
    expect(c, "and the payment-policy snapshot still rides along").toContain("...paymentSnapshot,");
    const order = ["CREATE_NOT_PERMITTED", "CREATE_FINANCE_READ_ONLY", "CREATE_PARTNER_LINK_DENIED",
      "CREATE_PARTNER_REQUIRED", "CREATE_PARTNER_NOT_VISIBLE", "CREATE_PARTNER_OTHER_OFFICE",
      "CREATE_COMPANY_REQUIRED", "CREATE_DATES_REQUIRED", "CREATE_DATES_ORDER", "CREATE_PAX_REQUIRED"];
    const at = order.map((k) => c.indexOf(k));
    for (let i = 1; i < at.length; i++)
      expect(at[i], `${order[i]} comes after ${order[i - 1]}`).toBeGreaterThan(at[i - 1]);
  });

  it("cannot throw on the way IN or on the way OUT either", () => {
    const c = createAction();
    expect(c).toContain("const ctx = await safeActionContext();");
    expect(c, "actionContext must not be called bare here").not.toContain("await actionContext()");
    expect(c).toContain('safeRevalidate("/reservations");');
    expect(c).toContain("if (partnerId) safeRevalidate(`/partners/${partnerId}`);");
    expect(c, "the bare form is gone from this action").not.toContain("revalidatePath(");
    expect(ACT(), "…and from the whole file: nothing here imports it any more")
      .not.toContain('from "next/cache"');
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE FORM READS THE ANSWER — and navigates for exactly one of them
   ────────────────────────────────────────────────────────────────────────── */
describe("§3 the submit handler", () => {
  it("reads the ANSWER through the pure reaction, and reads nothing else", () => {
    const h = submitHandler();
    expect(h).toContain("const r = createDirectReaction(await createDirectReservation({");
    expect(h, "no error is bound at all").not.toMatch(/catch\s*\(/);
    expect(h, "nothing reads .message off anything").not.toContain("e.message");
    expect(h, "and String(e) is gone with it").not.toContain("String(e)");
    expect(FORM(), "the reaction is imported from the pure module, not re-implemented here")
      .toContain('from "@/lib/reservation/createDirectOutcome"');
  });

  it("navigates ONLY on a real creation, and to the id the SERVER returned", () => {
    const h = submitHandler();
    expect(h).toContain('if (r.done) { router.push(`/reservations/${r.reservationId}`); return; }');
    expect((h.match(/router\.push/g) ?? []).length, "exactly one navigation").toBe(1);
    expect(h, "the old bare-id navigation is gone").not.toContain("router.push(`/reservations/${id}`)");
    // PFR-CD3 RESTATED — same claim, same path, one word different. `setErr(r.message);
    // setErrTone(r.tone);` is now `announce(r.message, r.tone, null)`: one function that sets the
    // sentence, sets the tone AND counts the attempt, so a message can no longer be put on screen
    // without being re-announced. `null` is the field, and null is correct here — a server refusal
    // is a decision about the booking, not about one box. The claim this test makes is unchanged:
    // the message is set on every path that did not navigate.
    expect(h, "the message is set on every path that did NOT navigate")
      .toMatch(/if \(r\.done\)[\s\S]{0,400}announce\(r\.message, r\.tone, null\); setBusy\(false\);/);
  });

  it("the browser's own last resort names no error, and is AMBER", () => {
    // PFR-CD3 RESTATED — the same sentence, the same amber, through the one announcer.
    expect(submitHandler())
      .toContain('announce(CREATE_ACTION_UNCONFIRMED, "warn", null); setBusy(false);');
  });

  it("the mirror still runs FIRST, and still paints red", () => {
    // PFR-CD3 RESTATED. `validateDirectCreate` returned the sentence only, so the screen knew WHAT
    // was wrong and not WHERE. `directCreateProblem` returns both from the one set of rules, and
    // the form now focuses the box it names. Every claim this test has always made survives word
    // for word — the mirror runs first, the failure is red, and it RETURNS, so no request leaves
    // the screen for a problem the screen can already see. What is added is the third claim the
    // slice exists for: the same failure, twice, is announced twice.
    const h = submitHandler();
    expect(h).toContain("const problem = directCreateProblem(d, canPickPartner);");
    expect(h, "the mirror's own sentence, painted red").toContain('announce(problem.message, "err", problem.field);');
    expect(h, "…and it still returns before anything is sent").toMatch(/announce\(problem\.message, "err", problem\.field\);[\s\S]{0,400}return;\s*\n\s*\}/);
    expect(h, "…before the action is called")
      .toMatch(/directCreateProblem\(d, canPickPartner\)[\s\S]*createDirectReservation\(\{/);
    expect(h, "and the double-submit guard still opens it").toContain("if (busy) return; // double-submit guard");
  });

  it("the past-dates confirmation and every field are exactly what they were", () => {
    const h = submitHandler();
    expect(h).toContain('if (d.startDate < today && !window.confirm("These dates are in the past. Create anyway?")) return;');
    expect(h, "the operational day still comes from the server prop").toContain("const today = props.today;");
    expect(h, "PCL-01's one-identity-field rule is untouched")
      .toContain("...(canPickPartner ? { partnerId: d.partnerId } : { partnerName: d.partnerName }),");
    for (const field of ["title: d.title || undefined, market: d.market,",
      "startDate: d.startDate, endDate: d.endDate,",
      "pax: Math.round(d.pax), foc: Math.round(d.foc) || 0,",
      "saleCurrency: d.saleCurrency, paxNote: d.paxNote || undefined,"])
      expect(h, `the payload still carries: ${field}`).toContain(field);
    const f = FORM();
    for (const control of ['<option value="USD">USD</option>', '<option value="EUR">EUR</option>',
      'type="number" min={1}', "Create reservation", "Creating…"])
      expect(f, `the form still renders: ${control}`).toContain(control);
    expect(f, "no dialog, modal or portal was introduced").not.toMatch(/Dialog|Modal|createPortal/);
  });

  it("THE BOX HAS A TONE, and no branch of it is green", () => {
    const f = FORM();
    expect(f).toContain('const [errTone, setErrTone] = useState<ScreenTone>("err");');
    expect(f).toContain('import { type ScreenTone } from "@/lib/ui/saveOutcome";');
    expect(f, "amber only for a lost answer").toContain('errTone === "warn"');
    expect(f, "red is still red for a decision").toContain("border-red-200 bg-red-50 text-red-700");
    expect(f, "both interrupt — the announcement was never downgraded").toContain('role="alert"');
    expect(f, "there is no success colour on this form").not.toMatch(/bg-(green|emerald)-/);
    expect(f, "…because a successful creation leaves the page").not.toMatch(/errTone === "ok"/);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · NO RAW DATABASE OR FRAMEWORK TEXT CAN REACH THIS SCREEN
   ────────────────────────────────────────────────────────────────────────── */
describe("§4 nothing raw survives on the creation path", () => {
  const BANNED = ["digest", "application error", "client-side exception", "server components",
    "omitted in production", "pgrst", "42501", "23505", "sqlstate", "row-level security",
    "permission denied"];

  it("neither the action nor the form authors any of it", () => {
    for (const [name, src] of [["directActions", ACT()], ["NewDirectReservationForm", FORM()]] as const) {
      const low = src.toLowerCase();
      for (const bad of BANNED) expect(low, `${name} must not author "${bad}"`).not.toContain(bad);
    }
  });

  it("the module names those words nowhere, and imports the shared rules", () => {
    const m = MOD();
    for (const bad of BANNED) expect(m.toLowerCase(), `the module must not carry "${bad}"`).not.toContain(bad);
    expect(m, "the answered/lost rule is imported, not restated").toContain("databaseAnswered(err?.code)");
    expect(m, "and the mirrored sentences are BUILT from the mirror's constants")
      .toContain("PARTNER_REQUIRED_FOR_DIRECT + NOTHING_CREATED");
    expect(m, "not retyped beside them").not.toMatch(/"Partner is required for a direct reservation\./);
  });

  it("the WHOLE form reads no error message on any path", () => {
    const f = FORM();
    expect(f).not.toMatch(/e instanceof Error \? e\.message/);
    expect([...f.matchAll(/catch\s*\(/g)], "no catch binds its error").toHaveLength(0);
    expect((f.match(/catch \{/g) ?? []).length, "…and the one catch is still there").toBe(1);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   5 · THE NEIGHBOURS DID NOT MOVE
   ────────────────────────────────────────────────────────────────────────── */
describe("§5 everything this slice was told to preserve", () => {
  it("PR #145's finalize is exactly as PR #145 left it", () => {
    const f = finalizeAction();
    expect(f).toContain("const ctx = await safeActionContext();");
    expect(f).toContain("if (!ctx) return reservationRefused(FINALIZE_NOT_PERMITTED);");
    expect(f).toContain("if (e2) return finalizeWriteFailure(e2);");
    expect(f).toContain("if (!upd?.length) return reservationRefused(FINALIZE_NOT_FOUND);");
    expect(f, "the optimistic draft guard").toContain('.eq("id", reservationId).eq("status", "draft")');
    expect(f, "and the idempotent shortcut").toContain('if (r.status !== "draft") return reservationSaved();');
    expect(f, "it must not have grown the CREATE vocabulary").not.toContain("createDirectRefused");
  });

  it("PR #144's discard is exactly as PR #144 left it", () => {
    const d = discardAction();
    expect(d).toContain('rpc("discard_direct_draft_reservation", { p_reservation_id: reservationId })');
    expect(d).toContain("return discardDraftFailure(error);");
    expect(d).toContain("return discardDiscarded();");
    expect(d, "still no raw delete").not.toMatch(/\.delete\(/);
    expect(d, "it must not have grown the CREATE vocabulary").not.toContain("createDirectRefused");
  });

  it("the draft bar's three handlers were untouched by THIS slice", () => {
    const bar = code(RAW("app/reservations/[id]/DirectDraftBar.tsx"));
    expect(bar).toContain("finalizeDraftReaction(await finalizeDirectReservation(props.reservationId))");
    expect(bar).toContain("discardDraftReaction(await discardDirectDraft(props.reservationId))");
    // PFR-DD2 RESTATED. This line pinned the cancel handler's hand-written unwrap
    // (`const out = await setReservationStatus(…)`), which was the shape PFR-CD1 found and left
    // alone. The PFR-DD2 slice replaced it with a typed reaction of its own — so the pin is
    // updated to the new shape rather than deleted, and it still says exactly what this file is
    // entitled to say: the CREATE slice did not touch this bar.
    expect(bar).toContain('cancelDraftReaction(await setReservationStatus(props.reservationId, "cancelled"))');
    expect(bar).toContain("if (r.offerCancel) setServerSaysData(true);");
    expect(bar, "no handler on the bar reads an error").not.toMatch(/e instanceof Error \? e\.message/);
    expect(bar, "and none of them speaks the CREATE vocabulary").not.toContain("CREATE_");
  });

  it("the mirror's return values are byte-for-byte what they always were", () => {
    // PFR-CD1 replaced five inline literals inside `validateDirectCreate` with named constants so
    // the server could quote them. If that refactor had changed a single character, every screen
    // that shows those sentences would have changed with it.
    const m = MIRROR();
    expect(m).toContain('export const PARTNER_REQUIRED_FOR_DIRECT = "Partner is required for a direct reservation.";');
    expect(m).toContain('export const DATES_REQUIRED_FOR_DIRECT = "Start and end dates are required.";');
    expect(m).toContain('export const DATE_ORDER_FOR_DIRECT = "End date must not be before the start date.";');
    expect(m).toContain('export const PAX_REQUIRED_FOR_DIRECT = "Pax must be at least 1.";');
    expect(m).toContain('export const DIRECT_COMPANY_NAME_REQUIRED = "Company name is required for a direct reservation.";');
    // PFR-CD3 RESTATED — the sentences are still RETURNED rather than retyped, and they are still
    // the same five constants; what each branch returns is now the sentence AND the control it is
    // about, because a screen that says "partner is required" and then focuses the pax box would
    // be worse than one that focuses nothing. `validateDirectCreate` is DERIVED from this one
    // decision rather than being a second copy of it, so the two can never disagree — the claim
    // this test makes, that the mirror's return values are byte-for-byte what they were, is
    // checked directly by executing both in directValidationReannouncePfrCd3.test.ts.
    expect(m, "and the mirror now RETURNS them rather than literals")
      .toContain("if (!d.partnerId) return { message: PARTNER_REQUIRED_FOR_DIRECT, field: \"partner\" };");
    expect(m, "…and the sentence-only reader is derived from it, never re-implemented")
      .toContain("return directCreateProblem(d, canPickPartner)?.message ?? null;");
    expect(m, "the validation ORDER is unchanged")
      .toMatch(/PARTNER_REQUIRED_FOR_DIRECT[\s\S]*DIRECT_COMPANY_NAME_REQUIRED[\s\S]*DATES_REQUIRED_FOR_DIRECT[\s\S]*DATE_ORDER_FOR_DIRECT[\s\S]*PAX_REQUIRED_FOR_DIRECT[\s\S]*SALE_CURRENCY_FOR_DIRECT/);
  });

  it("no invoice, payment, document, email, partner-write, cost, hold or quote path rode along", () => {
    const c = createAction();
    for (const t of ["invoice", "payment", "guide_cash", "reservation_cost", "reservation_hold",
      "reservation_service_line", "document", "traveler", "quotation", "audit_log"])
      expect(c, `the create action must not touch ${t}`).not.toContain(`from("${t}")`);
    expect([...c.matchAll(/from\("([a-z_]+)"\)/g)].map((m) => m[1]).sort(),
      "it reads partner and tenant_settings, and writes reservation — nothing else")
      .toEqual(["partner", "reservation", "tenant_settings"]);
    expect(c, "and it still only READS the partner row").not.toMatch(/from\("partner"\)[\s\S]{0,200}\.(insert|update|upsert|delete)\(/);
    expect(FORM(), "the form triggers nothing else").not.toMatch(/createInvoiceForReservation|recordPayment|sendEmail|saveQuotation/);
  });
});
