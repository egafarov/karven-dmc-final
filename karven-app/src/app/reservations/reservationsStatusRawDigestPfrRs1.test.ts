// PFR-RS1 — THE RESERVATIONS LIST'S STATUS TRANSPORT.
//
// PR #142 fixed the quotation screens and named two same-class debts it deliberately left behind:
// `deleteTemplate` on the Templates screen and `setReservationStatus` on this one. This slice
// takes the second. The Templates one is NOT touched, and §1 below names it so nobody reads this
// file as a claim that the class is finished.
//
// WHAT DISCOVERY FOUND. `setReservationStatus` reported all four of its outcomes by throwing —
// `e1.message` and `error.message` bare, `"Not found or not permitted."` authored but thrown, and
// `Invalid reservation transition ${from} → ${to}`, developer prose carrying the DATABASE spelling
// of two statuses onto a screen that renders every other status through RESERVATION_LABEL. In a
// production build Next replaces a thrown sentence with its generic page text plus a `digest`.
// `ReservationsClient.run` ended `catch (e) { setMsg(e.message) }`, raw.
//
// AND THE BOX WAS WORSE THAN THE QUOTATIONS ONE. It was `role="status" aria-live="polite"` — so a
// refusal was announced to a screen-reader user as a polite status update, in the same neutral
// white as a success. Both channels said "this went fine".
//
// THE THIRD CALLER. `DirectDraftBar.cancelDraft` calls the same action from reservation DETAIL.
// Changing the action's contract without changing that handler would have turned its refusal into
// a SILENT SUCCESS — the catch would never fire and the bar would refresh as if the cancel landed.
// It is included for that reason and no other; its two neighbours call different actions and are
// pinned below as untouched.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { RESERVATION_STATUSES, isValidReservationTransition } from "../../lib/quote/status";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8");
/** Comments are prose about the code, never the code. A pin that matches its own explanatory
 *  comment proves nothing — and every header in this slice necessarily writes down the very
 *  shapes it forbids. */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

const A = () => code(RAW("app/quote/actions.ts"));
const LIST = () => code(RAW("app/reservations/ReservationsClient.tsx"));
const BAR = () => code(RAW("app/reservations/[id]/DirectDraftBar.tsx"));
const MOD = () => code(RAW("lib/reservation/reservationWriteOutcome.ts"));

/** One exported action's body, entered past its PARAMETER LIST so an inline object type in the
 *  parameters cannot be mistaken for the body (the trap PFR-AH4's first version fell into). */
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

/** REVISOR MINOR-1. A `const foo = (…) => expr;` declaration, from its name to the semicolon that
 *  ends it. `body()` above cannot be used: `reservationWriteFailure` and its quotation sibling are
 *  EXPRESSION-bodied arrows with no block brace, so `body()` would run past them into the next
 *  function and the assertion would be about the wrong code entirely. */
const constDecl = (src: string, declaration: string): string => {
  const at = src.indexOf(declaration);
  expect(at, `declaration present: ${declaration}`).toBeGreaterThan(-1);
  const arrow = src.indexOf("=>", at);
  expect(arrow, `${declaration} is an arrow function`).toBeGreaterThan(at);
  const end = src.indexOf(";", arrow);
  expect(end, `${declaration} ends in a semicolon`).toBeGreaterThan(arrow);
  return src.slice(at, end + 1);
};

const status = () => body(A(), "export async function setReservationStatus(");

describe("§0 the scans are not vacuous", () => {
  it("every file loads, and the extracted region really is the action's body", () => {
    expect(RAW("app/quote/actions.ts")).toMatch(/^\s*["']use server["']/);
    expect(RAW("app/reservations/ReservationsClient.tsx")).toMatch(/^\s*["']use client["']/);
    expect(RAW("app/reservations/[id]/DirectDraftBar.tsx")).toMatch(/^\s*["']use client["']/);
    expect(status()).toContain("isValidReservationTransition");
    expect(status()).toContain('from("reservation")');
    expect(code(status()), "comment stripping really ran").not.toContain("PFR-RS1");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   1 · THE INVENTORY — every mutation the reservations LIST can trigger, classified
   ────────────────────────────────────────────────────────────────────────── */

/** Everything the reservations list screen can write. `returns` = answers over the union this
 *  slice added; `sanitised-text` = throws a sentence its own module has already sanitised, which
 *  the list re-checks at the boundary before printing. Nothing else is allowed. */
const LIST_MUTATIONS = [
  { call: "setReservationStatus(id, to)", transport: "returns" },
  { call: "createInvoiceForReservation(id)", transport: "sanitised-text" },
] as const;

/** PR #142 left two same-class debts behind; this slice took one of them. The other one, named
 *  here rather than hidden, was `deleteTemplate` on the Templates screen.
 *
 *  PFR-TPL1 — it is no longer owed. The comment that stood here said "if a later slice fixes the
 *  Templates screen, the pin below fails and this entry must go", and that is exactly what
 *  happened, so the entry moved rather than vanished: the list is empty and the row it used to
 *  hold is recorded below with the slice that paid it. Keeping both lists means the inventory
 *  still cannot be read as "app/quote/actions.ts was always clean" — it was not. */
const STILL_OWED = [] as const;

const FIXED_ELSEWHERE = [
  { fn: "deleteTemplate", screen: "/templates", slice: "PFR-TPL1", transport: "returns" },
] as const;

describe("§1 the inventory covers the reservations list, and says what it does not", () => {
  it("THE LIST WRITES EXACTLY THESE TWO THINGS, and a new one must be classified", () => {
    const list = LIST();
    // The head is matched with `[\w$.?[\]]+`, not a bare identifier, so a client-side
    // `await supabase.from("reservation").update(…)` — a write that bypasses the server action and
    // its role checks — cannot slip past by stopping the match at the first dot.
    const awaited = [...list.matchAll(/await\s+([\w$.?[\]]+)\s*\(/g)].map((m) => m[1]).sort();
    expect([...new Set(awaited)], "a new list mutation must be added to LIST_MUTATIONS")
      .toEqual(["createInvoiceForReservation", "setReservationStatus"]);
    for (const { call } of LIST_MUTATIONS) expect(list, `${call} must still be the call site`).toContain(call);
    expect(list, "and the list still writes nothing directly").not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
  });

  it("the status action ANSWERS — the transport this slice changed", () => {
    expect(A()).toContain("export async function setReservationStatus(id: string, to: ReservationStatus): Promise<ReservationWriteOutcome> {");
    expect(A()).toContain('} from "@/lib/reservation/reservationWriteOutcome";');
    expect(status(), "no throw survives").not.toContain("throw ");
    expect(status(), "and no driver message is echoed").not.toMatch(/\w+\.message/);
  });

  it("the three sentences that used to reach an operator are gone from the action file", () => {
    const a = A();
    expect(a, "the developer transition sentence").not.toContain("Invalid reservation transition");
    expect(status(), "the thrown not-found sentence").not.toContain('throw new Error("Not found or not permitted.")');
    expect(status()).not.toContain("e1.message");
    expect(status()).not.toContain("error.message");
  });

  it("the debt this slice named is now PAID, and still named rather than erased", () => {
    // PFR-TPL1 INVERTED. This used to walk STILL_OWED and assert each entry still threw a bare
    // `.message`, so that fixing one would break the pin rather than let a stale claim stand. It
    // broke, as designed. What replaces it is the stronger fact plus the SAME protection: nothing
    // in this file is owed any more, and every action that was on the list must now answer.
    expect(STILL_OWED, "PR #142's debt list is empty").toHaveLength(0);
    for (const { fn, transport } of FIXED_ELSEWHERE) {
      const b = body(A(), `export async function ${fn}(`);
      expect(transport, `${fn} is recorded as answering`).toBe("returns");
      expect(b, `${fn} no longer throws a bare .message`).not.toMatch(/throw new Error\(\s*\w+\.message\s*\)/);
      expect(b, `${fn} answers instead`).toContain("return template");
    }
    expect(FIXED_ELSEWHERE.map((s) => s.fn), "and this slice still did not touch it")
      .toEqual(["deleteTemplate"]);
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   2 · THE ACTION — four throws became four answers
   ────────────────────────────────────────────────────────────────────────── */
describe("§2 setReservationStatus answers instead of throwing", () => {
  it("an unusable session is a DECISION, and it writes nothing", () => {
    const s = status();
    expect(s).toContain("const ctx = await safeActionContext();");
    expect(s).toContain("if (!ctx) return reservationRefused(RESERVATION_NOT_PERMITTED);");
    // The shared helper swallows the throw WITHOUT reading it — the door the digest came through.
    expect(A()).toContain("try { return await actionContext(); } catch { return null; }");
  });

  it("the pre-check READ failure may promise nothing changed, because a read cannot write", () => {
    expect(status()).toContain("if (e1 || !cur) return reservationRefused(RESERVATION_READ_FAILED);");
  });

  it("a no-op stays a success — re-selecting the current status is not a failure", () => {
    expect(status()).toContain("if (from === to) return reservationSaved();");
  });

  it("THE TRANSITION GUARD IS UNTOUCHED; only its refusal travels differently", () => {
    const s = status();
    expect(s).toContain("if (!isValidReservationTransition(from, to)) return reservationRefused(reservationTransitionRefusedText(from, to));");
    expect(s.indexOf("isValidReservationTransition"), "still above the update")
      .toBeLessThan(s.indexOf(".update({ status: to"));
    // …and the graph itself is byte-identical. This is the pin the "remove the guard" mutant hits.
    const st = code(RAW("lib/quote/status.ts"));
    expect(st).toContain('draft: ["cancelled"],');
    expect(st).toContain('option: ["confirmed", "cancelled"],');
    expect(st).toContain('confirmed: ["in_operation", "cancelled"],');
    expect(st).toContain('in_operation: ["completed", "cancelled"],');
    expect(st).toContain('completed: ["archived"],');
  });

  it("the write failure is CLASSIFIED, not guessed — and zero rows is its own answer", () => {
    const s = status();
    expect(s).toContain("if (error) return reservationWriteFailure(error);");
    expect(s).toContain("if (!data?.length) return reservationRefused(RESERVATION_NOT_FOUND);");
  });

  it("REVISOR MINOR-1 — the classifier is pinned IN ITS OWN BODY, both branches", () => {
    // The first version of this pin asserted the helper's SIGNATURE and then checked the rule
    // file-wide. Both halves were too loose: the signature says nothing about which answer each
    // branch gives, and the file-wide check was already being satisfied by the quotation sibling.
    // Three mutants lived in that gap — every failure becomes `refused`, every failure becomes
    // `unconfirmed`, and the classification inverted. All three change which branch is taken, so
    // both branches are now named inside this declaration alone.
    const rf = constDecl(A(), "const reservationWriteFailure =");
    expect(rf, "a database CODE means it decided").toContain("databaseAnswered(err?.code)");
    expect(rf, "…so nothing was changed, and it is a refusal").toContain("? reservationRefused(RESERVATION_WRITE_REFUSED)");
    expect(rf, "…and no code means we never heard back").toContain(": reservationUnconfirmed(RESERVATION_WRITE_UNCONFIRMED)");
    // Order matters as much as presence: an inverted classifier contains both names.
    expect(rf.indexOf("? reservationRefused"), "refused is the CODE-PRESENT branch")
      .toBeLessThan(rf.indexOf(": reservationUnconfirmed"));
    // The sibling cannot satisfy this pin, and this pin cannot satisfy the sibling's.
    expect(rf, "the reservation helper never answers in the quotation's words").not.toMatch(/quotation/i);
    expect(rf.length, "the extract is the declaration, not half the file").toBeLessThan(400);
  });

  it("…and the two sister helpers are pinned SEPARATELY — neither covers for the other", () => {
    // The MINOR in one sentence: two declarations, same shared rule, same shape, different words.
    // A single file-wide assertion cannot tell them apart, so each gets its own extract and the
    // extracts are proved disjoint.
    const rf = constDecl(A(), "const reservationWriteFailure =");
    const qf = constDecl(A(), "const quotationWriteFailure =");
    expect(rf).not.toBe(qf);
    expect(qf, "the quotation helper is pinned in its own file too, and is checked here as well")
      .toContain("? quotationRefused(QUOTATION_WRITE_REFUSED)");
    expect(qf).toContain(": quotationUnconfirmed(QUOTATION_WRITE_UNCONFIRMED)");
    expect(rf.includes(qf), "neither extract contains the other").toBe(false);
    expect(qf.includes(rf), "neither extract contains the other").toBe(false);
    // Both defer to ONE shared rule — that is the thing worth keeping shared.
    for (const [name, decl] of [["reservation", rf], ["quotation", qf]] as const) {
      expect(decl, `${name} defers to the shared databaseAnswered`).toContain("databaseAnswered(err?.code)");
    }
    expect(code(RAW("lib/quote/convertOutcome.ts")), "and that rule is still the pure exported one")
      .toContain("export function databaseAnswered(code: unknown): boolean {");
  });

  it("WHAT IT WRITES IS UNCHANGED — this slice reports, it does not edit", () => {
    const s = status();
    expect(s).toContain('.update({ status: to, updated_at: new Date().toISOString() }).eq("id", id).select("id");');
    expect(s).toContain('await supabase.from("reservation").select("status").eq("id", id).single();');
    expect(s, "one write, and it is still the status column").not.toMatch(/\.(insert|delete|rpc)\(/);
  });

  it("a failed list refresh cannot report a committed status change as a failure", () => {
    expect(status()).toContain('safeRevalidate("/reservations");');
    expect(status(), "the bare call is gone from this action").not.toContain('revalidatePath("/reservations");');
    expect(status().indexOf('safeRevalidate("/reservations");'), "after the update")
      .toBeGreaterThan(status().indexOf(".update({ status: to"));
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   3 · THE SCREENS — the door the raw text came through is closed
   ────────────────────────────────────────────────────────────────────────── */
describe("§3 no reservations screen reads a message off an error any more", () => {
  it("the list's status catch prints an AUTHORED sentence and never touches the error", () => {
    const u = LIST();
    expect(u).toContain("const shown = reservationActionScreenMessage(await setReservationStatus(id, to), `Status → ${RESERVATION_LABEL[to]}`);");
    // FOUND BY A SURVIVING MUTANT. The first version of this pin was a bare `toContain` on
    // `setMsg(shown.text); setMsgTone(shown.tone);` — and BOTH handlers write that same line, so
    // dropping the tone from the status handler still matched the invoice one and the mutant
    // lived. Both call sites are counted now, and each is asserted with its own tail.
    expect((u.match(/setMsg\(shown\.text\); setMsgTone\(shown\.tone\);/g) ?? []).length,
      "both handlers set the text AND the tone").toBe(2);
    expect(u, "the status handler refreshes after showing the answer")
      .toMatch(/setMsg\(shown\.text\); setMsgTone\(shown\.tone\);\s*\r?\n\s*router\.refresh\(\);/);
    expect(u, "the invoice handler clears busy after showing it")
      .toContain("setMsg(shown.text); setMsgTone(shown.tone); setBusy(null);");
    expect(u).toContain('setMsg(RESERVATION_ACTION_UNCONFIRMED); setMsgTone("warn");');
  });

  it("THE LIST prints no raw error message anywhere", () => {
    expect(LIST(), "the list must not print a raw error message").not.toMatch(/setMsg\(e instanceof Error \? e\.message/);
    // The status path binds no error at all; the invoice path binds one on purpose and hands it
    // straight to the boundary rather than to setMsg.
    expect(LIST(), "the invoice path is the ONLY place an error is read").toContain("invoiceOpenFailureMessage(e)");
    expect([...LIST().matchAll(/catch\s*\(/g)], "exactly one catch binds its error").toHaveLength(1);
  });

  it("THE LIMIT IS GONE: no draft-bar handler prints raw any more", () => {
    // RESTATED TWICE, never deleted — and the history is the point.
    //
    // PFR-RS1 wrote this pin naming TWO handlers, `finalize` and `discard`, as still printing raw
    // and out of its scope. It was right about both. PFR-DD1 then took `discard` after production
    // smoke found Next's `digest` text in its box, and rewrote this pin to name `finalize` as the
    // LAST raw path. PFR-FD1 has now taken `finalize` too, so the honest limit this pin recorded no
    // longer exists and the assertion inverts one final time.
    //
    // What survives is the shape that made the pin worth writing: a POSITIVE, checkable claim
    // about every handler on this bar, which fails the moment somebody adds a raw path back.
    const b = BAR();
    expect(b, "no handler reads what it caught").not.toMatch(/e instanceof Error \? e\.message/);
    expect([...b.matchAll(/catch\s*\(/g)], "no catch on this bar binds its error").toHaveLength(0);
    expect((b.match(/catch \{/g) ?? []).length, "…and all three still HAVE a catch").toBe(3);
    expect(b, "the discard sniff PFR-DD1 removed has not come back")
      .not.toContain('if (m.includes("Cancel it instead")) setServerSaysData(true);');
    expect(b, "the hint travels on the outcome").toContain("if (r.offerCancel) setServerSaysData(true);");
    expect(b, "and finalize reads a typed answer")
      .toContain("finalizeDraftReaction(await finalizeDirectReservation(props.reservationId))");
  });

  it("neither SCREEN authors technical text of its own", () => {
    for (const [name, src] of [["reservations list", LIST()], ["direct draft bar", BAR()]] as const) {
      const low = src.toLowerCase();
      for (const bad of ["digest", "application error", "pgrst", "42501", "row-level security",
        "permission denied", "invalid reservation transition"])
        expect(low, `${name} must not author "${bad}"`).not.toContain(bad);
    }
  });

  it("…and the module names those words ONLY as things to detect, never as things to print", () => {
    const m = MOD();
    // The module must contain "digest" — it is what the boundary looks FOR. What it must never do
    // is put it in a sentence, which is asserted by executing every sentence in
    // lib/reservation/reservationWriteOutcome.test.ts §3.
    expect(m, "the framework fingerprints it detects").toContain('"digest", "server components", "application error", "client-side exception",');
    expect(m, "and the database detector it defers to").toContain("isDatabaseInternalMessage(text)");
    const sentences = [...m.matchAll(/"([^"]{45,})"/g)].map((x) => x[1]);
    expect(sentences.length, "the module really does declare its sentences here").toBeGreaterThan(4);
    for (const s of sentences) {
      for (const bad of ["digest", "pgrst", "row-level security", "42501"])
        expect(s.toLowerCase(), `a SENTENCE must not carry "${bad}"`).not.toContain(bad);
    }
  });

  it("THE BOX HAS A TONE, and the announcement follows it", () => {
    const u = LIST();
    expect(u).toContain('const [msgTone, setMsgTone] = useState<ScreenTone>("ok");');
    expect(u).toContain('import { type ScreenTone } from "@/lib/ui/saveOutcome";');
    expect(u, "red for a refusal").toContain('msgTone === "err"');
    expect(u, "amber for a lost answer").toContain('msgTone === "warn"');
    expect(u, "a success stays a polite status update…").toContain('role={msgTone === "ok" ? "status" : "alert"}');
    expect(u, "…and anything else interrupts").toContain('aria-live={msgTone === "ok" ? "polite" : "assertive"}');
    expect(u, "the neutral white box is gone")
      .not.toContain('className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"');
  });

  it("the draft bar's cancel reads the ANSWER — otherwise it would fail silently", () => {
    const b = BAR();
    // PFR-DD2 RESTATED, with the reason named. This pin recorded the hand-written unwrap
    // `if (isReservationWriteOutcome(out) && out.kind !== "saved") { … setMsgTone("err") … }` and
    // the red catch beside it, because PFR-RS1's ticket forbade touching this bar's colours. The
    // PFR-DD2 slice replaced both with a typed reaction. What this pin was FOR is unchanged and is
    // kept in full: the cancel path must read the ANSWER and must refresh ONLY on a real success —
    // and it is now a STRONGER claim, because an unrecognised answer no longer falls through to
    // the refresh either.
    expect(b).toContain('const r = cancelDraftReaction(await setReservationStatus(props.reservationId, "cancelled"));');
    expect(b, "and it only refreshes when the answer really was `saved`")
      .toContain("if (r.done) { router.refresh(); return; }");
    expect(b, "the sentence and its tone travel together, chosen by the module")
      .toContain("setMsg(r.message); setMsgTone(r.tone);");
    expect(b).toContain('catch { setMsg(CANCEL_ACTION_UNCONFIRMED); setMsgTone("warn"); }');
  });

  it("the draft bar's OTHER two handlers still call their own actions", () => {
    // RESTATED BY PFR-DD1 and again by PFR-FD1. The original said "untouched" of both neighbours;
    // both have since been converted by their own slices. The part that has always mattered to
    // THIS slice is what remains: each neighbour still calls its OWN action and reads its OWN
    // outcome module, and neither was folded into `setReservationStatus`. That is the claim which
    // would catch a slice quietly widening this one's blast radius.
    const b = BAR();
    expect(b).toContain("await finalizeDirectReservation(props.reservationId)");
    expect(b).toContain("await discardDirectDraft(props.reservationId)");
    expect(b, "discard reads its OWN outcome module, not this slice's")
      .toContain("discardDraftReaction(await discardDirectDraft(props.reservationId))");
    expect(b, "and finalize reads ITS own, not this slice's either")
      .toContain("finalizeDraftReaction(await finalizeDirectReservation(props.reservationId))");
    expect((b.match(/setReservationStatus\(/g) ?? []).length, "only cancelDraft uses the status action").toBe(1);
    // PFR-DD2 INVERTED. This asserted that exactly ONE handler unwrapped the status outcome by
    // hand — a true and useful count while the hand-unwrap existed. It does not any more: the
    // cancel path reads `cancelDraftReaction`, so NO handler on this bar interprets an outcome
    // itself. That is strictly the better fact, so the count is inverted rather than deleted.
    expect((b.match(/isReservationWriteOutcome\(/g) ?? []).length,
      "no handler unwraps the status action's outcome by hand any more").toBe(0);
    expect(b, "cancel reads its OWN outcome module too, since PFR-DD2")
      .toContain("cancelDraftReaction(await setReservationStatus(props.reservationId, \"cancelled\"))");
  });
});

/* ─────────────────────────────────────────────────────────────────────────────
   4 · NOTHING ELSE ON THIS SCREEN MOVED
   ────────────────────────────────────────────────────────────────────────── */
describe("§4 reservation behaviour is preserved", () => {
  it("the transition graph is untouched — the buttons offer exactly what they offered", () => {
    expect(LIST()).toContain("const nexts = isDraft ? [] : nextReservationStatuses(r.status);");
    expect(LIST()).toContain('const isDraft = r.status === "draft";');
    for (const from of RESERVATION_STATUSES) {
      expect(isValidReservationTransition(from, "draft"), `${from} → draft must stay impossible`).toBe(false);
    }
    expect(isValidReservationTransition("draft", "cancelled"), "the draft's one machine exit").toBe(true);
  });

  it("no invoice, payment, document, hold or cost-line semantics rode along", () => {
    const a = A();
    const s = status();
    for (const t of ["invoice", "payment", "guide_cash", "reservation_cost", "reservation_hold",
      "reservation_service_line", "document"]) {
      expect(s, `the status action must not touch ${t}`).not.toContain(`from("${t}")`);
    }
    // …and the list still routes to the same four documents.
    for (const route of ["final-itinerary", "voucher", "rooming-list", "guide-sheet"]) {
      expect(LIST(), `the ${route} route survives`).toContain(route);
    }
    expect(a, "and the invoice action is still imported by the list, not re-implemented")
      .not.toContain("createInvoiceForReservation(");
  });

  it("PR #137–#142 are still standing on the conversion path in this same file", () => {
    const c = body(A(), "export async function convertToReservation(");
    expect(c).toContain("try { await createDefaultHolds(res.id as string); } catch {");           // #137
    expect(c).toContain('return { kind: "already_converted", code: (existing?.code as string | null) ?? null };'); // #138
    expect(c).toContain('return databaseAnswered(er.code) ? { kind: "not_created" } : { kind: "creation_unconfirmed" };'); // #139
    expect(c).toContain('costLinesDrafted = (await createDefaultCostLines(res.id as string, "hotel")).kind === "seeded";'); // #141
    expect(c).toContain('if (!ctx) return { kind: "not_permitted" };');                            // #142
    expect(c).toContain('} catch { return { kind: "picks_invalid" }; }');                          // #142
    // PR #140's hold rows answer their refusals as data, and this slice did not go near them.
    expect(code(RAW("lib/reservation/holdOutcome.ts"))).toContain('| { readonly kind: "refused"; readonly message: string };');
  });

  it("the quotation list keeps its own vocabulary — the two modules are siblings, not one", () => {
    const q = code(RAW("lib/quote/quotationWriteOutcome.ts"));
    expect(q, "the quotation module still exists and is unchanged in kind").toContain("export const QUOTATION_WRITE_KINDS");
    expect(MOD(), "and the reservation module never mentions a quotation").not.toMatch(/quotation/i);
    expect(MOD(), "…and never tells anyone to convert something").not.toMatch(/\bconvert\b/i);
  });

  it("the partner catalogue lockdown is untouched by this slice", () => {
    // A-008 QUOTE-01 RESTATED — PCL-01's guard is unchanged: same predicate, same shared sentence,
    // same position before any write on both save paths. Only the transport moved, because a THROWN
    // refusal never reached the operator it was authored for.
    expect(A()).toContain('if (input.partnerId && !canLinkPartner(role)) return deny("NOT_PERMITTED", PARTNER_LINK_DENIED);');
    expect((A().match(/!canLinkPartner\(role\)/g) ?? []).length, "both save paths still ask").toBe(2);
  });

  it("nothing invisible was smuggled into the files this slice added", () => {
    for (const f of ["lib/reservation/reservationWriteOutcome.ts", "lib/reservation/reservationWriteOutcome.test.ts",
      "app/reservations/reservationsStatusRawDigestPfrRs1.test.ts"]) {
      const offenders = [...RAW(f)].filter((ch) =>
        /[\p{Cf}\p{Cc}\p{Co}\p{Cs}]/u.test(ch) && ch !== "\n" && ch !== "\r" && ch !== "\t");
      expect(offenders.map((c) => c.codePointAt(0)?.toString(16)).join(","), f).toBe("");
    }
  });

  it("no migration and no DDL rode along", () => {
    for (const f of ["app/quote/actions.ts", "lib/reservation/reservationWriteOutcome.ts"]) {
      expect(code(RAW(f)), `${f} must carry no DDL`).not.toMatch(/alter table|create table|create policy|drop column/i);
    }
  });
});
