// A-008 MONEY-02 — the service-line panel's outcomes, EXECUTED.
//
// Two defects are closed here and this file proves both by CALLING the code, not by reading it:
//
//   1. TRANSPORT. Every deliberate refusal was thrown with a `KARVEN_REFUSED:` marker. In a
//      production build Next replaces a thrown server-action message with a generic sentence plus
//      a digest, so the marker never arrived and the panel painted every refusal AMBER — "this may
//      already be on the record" over guards that ran before the RPC was called. Refusals are now
//      RETURNED and the browser re-throws them locally, where nothing rewrites them.
//
//   2. NO CODE GATE. `serviceLineActions` treated EVERY rpc error as proof of rollback. supabase-js
//      does not throw on transport failure — postgrest-js returns a dropped socket in the same
//      `error` field a constraint violation arrives in, and never retries the write. Since
//      `upsert_reservation_service_line` writes a service line AND its linked supplier cost row in
//      one transaction, a false "nothing was written" is an instruction to enter both twice.
//
// The source scans below exist only to keep the executed simulations honest — a simulation of code
// that is not there proves nothing — and every one of them is paired with a behavioural claim.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AUTHORED_DB_CODES, AUTHORED_SENTENCE_MAX, isAuthoredOperatorSentence, authoredOrNeutral,
  classifyServiceLineRpcError, contextRefusalText, isUuid,
  checkServiceName, checkQuantities, resolveServiceCategory, checkSupplierId, checkFullEcho,
  SERVICE_LINE_REFUSAL_MESSAGES, SERVICE_LINE_NOT_FOUND, QUOTE_BASED_RESERVATION,
  TOUR_STARTED_SERVICE_LINE, SERVICE_NAME_REQUIRED, PER_PERSON_QTY_POSITIVE,
  UNKNOWN_SERVICE_CATEGORY, SUPPLIER_NOT_VISIBLE, FULL_ECHO_REQUIRED,
  SERVICE_LINE_LOST_ANSWER, CONTEXT_REFUSED_FALLBACK, type ServiceLineInput,
} from "../../lib/reservation/serviceLineWriteOutcome";
import {
  DB_REFUSAL_TEXT, classifySaveError, refusalMessage, asRefusal, isDatabaseInternalMessage,
  UNCONFIRMED_SERVICE_LINE,
} from "../../lib/ui/saveOutcome";
import { isSaveResult, saved, deny } from "../../lib/ui/saveResult";

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW = (rel: string) => readFileSync(resolve(HERE, rel), "utf8");
/** Guards must read CODE, never the prose that explains it — a comment quoting a rule would keep
 *  every scan below green after the rule itself was deleted. */
const code = (s: string) =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/gm, (m, lead) => (lead ?? ""));

const actions = code(RAW("./serviceLineActions.ts"));
const panel = code(RAW("./[id]/DirectServicesPanel.tsx"));
const outcome = code(RAW("../../lib/reservation/serviceLineWriteOutcome.ts"));
const migration = RAW("../../../supabase/migrations/0073_direct_reservation_service_lines.sql");
const archivedLock = RAW("../../../supabase/migrations/0037_archived_financial_lock.sql");

/** Every sentence 0073's two RPCs and 0037's archived lock can raise on this path, pulled OUT OF
 *  THE MIGRATION FILES rather than retyped — a hand-copied list would keep passing after the
 *  migration's wording changed, which is exactly the drift the allow-list exists to survive. */
const raisedSentences = (sql: string): string[] =>
  [...sql.matchAll(/raise\s+exception\s+'((?:[^']|'')*)'/gi)].map((m) => m[1].replace(/''/g, "'"));

describe("the instruments are not vacuous", () => {
  it("all four sources are found, are what they claim to be, and survived comment-stripping", () => {
    expect(RAW("./serviceLineActions.ts")).toMatch(/^\s*["']use server["']/);
    expect(actions.length).toBeGreaterThan(2000);
    expect(panel).toContain("upsertServiceLine(");
    expect(outcome.length).toBeGreaterThan(1500);
    // the comment stripper actually stripped something, and did not eat the code
    expect(RAW("./serviceLineActions.ts").length).toBeGreaterThan(actions.length + 1000);
    expect(actions).toContain("export async function upsertServiceLine(");
  });

  it("the migrations really do raise the sentences this file reasons about", () => {
    const all = [...raisedSentences(migration), ...raisedSentences(archivedLock)];
    expect(all.length, "0073 + 0037 raise a substantial set").toBeGreaterThanOrEqual(20);
    expect(all).toContain("Not found or not permitted.");
    expect(all).toContain("Supplier not found or not visible.");
    expect(all.some((s) => s.startsWith("Reservation is archived")), "0037's lock is in there").toBe(true);
  });
});

describe("EXECUTED — the database-code allow-list, re-derived rather than copied", () => {
  it("only the two codes KARVEN raises under on THIS path let a sentence through", () => {
    expect([...AUTHORED_DB_CODES].sort(), "read out of 0073 and 0037, not assumed")
      .toEqual(["23514", "P0001"]);
  });

  it("0073's own sentences survive the trip verbatim — all of them", () => {
    for (const message of raisedSentences(migration))
      expect(authoredOrNeutral({ code: "P0001", message }), message.slice(0, 40)).toBe(message);
  });

  it("0037's archived lock survives too, and it arrives under 23514 — not P0001", () => {
    // Allowing only P0001 (the first version of this list on the cost sheet) silenced 0037
    // entirely: Finance correcting money on an archived reservation was told "check the values and
    // try again", a loop no value change can leave, instead of the one instruction that works.
    const [locked] = raisedSentences(archivedLock);
    expect(locked).toContain("Reservation is archived");
    expect(authoredOrNeutral({ code: "23514", message: locked })).toBe(locked);
    expect(authoredOrNeutral({ code: "42501", message: locked }), "a code we do not raise under")
      .toBe(DB_REFUSAL_TEXT);
  });

  it("every other code is neutralised, including a missing one", () => {
    for (const c of ["42501", "23505", "23503", "PGRST116", "22003", "", undefined, null])
      expect(authoredOrNeutral({ code: c as string, message: "Not found or not permitted." }),
        `code ${String(c)} must not be trusted`).toBe(DB_REFUSAL_TEXT);
    expect(authoredOrNeutral(null)).toBe(DB_REFUSAL_TEXT);
    expect(authoredOrNeutral(undefined)).toBe(DB_REFUSAL_TEXT);
    expect(authoredOrNeutral({ code: "P0001" }), "a code with no message at all").toBe(DB_REFUSAL_TEXT);
  });
});

describe("EXECUTED — the SHAPE gate, which is what the code alone cannot do", () => {
  /** The tokens other migrations raise under the SAME two codes. If reachability ever changes —
   *  a new trigger, a new RPC, a shared helper — the code gate alone would hand one of these to an
   *  operator as an authored sentence. Reachability today is not a defence, because it rots. */
  const TOKENS = [
    "ROLE_NOT_ALLOWED", "ASSIGNMENT_NOT_FOUND", "CATEGORY_IS_NA", "INVALID_CATEGORY_STATE",
    "CITY_REQUEST_NOT_PENDING", "PARTNER_PAYMENT_STALE_SHAPE", "OFFICE_TREE_TOO_DEEP",
    "PARTNER_NOT_FOUND: partner does not exist in this tenant",
    "UNKNOWN_LANGUAGE_CODE: %", "CORE3A: cannot set category % to N/A while active assignments exist",
    "S1 SEED INTEGRITY: % ambiguous country aliases",
  ];

  it("rejects every SCREAMING_SNAKE token, even under an allowed code", () => {
    for (const t of TOKENS) {
      expect(isAuthoredOperatorSentence(t), `${t} is a token, not a sentence`).toBe(false);
      expect(authoredOrNeutral({ code: "P0001", message: t })).toBe(DB_REFUSAL_TEXT);
      expect(authoredOrNeutral({ code: "23514", message: t })).toBe(DB_REFUSAL_TEXT);
    }
  });

  it("rejects PostgreSQL's own text — which is why the shape gate is load-bearing, not decorative", () => {
    // A GENUINE check-constraint violation on this very table (`sell_qty > 0`, `cost_unit_price
    // >= 0`, the category CHECK) raises 23514 — the same SQLSTATE as 0037's authored lock. The
    // code cannot separate them. The shape can: Postgres server messages begin lowercase by its
    // own style guide, and no authored sentence in this app does.
    for (const raw of [
      'new row for relation "reservation_service_line" violates check constraint "reservation_service_line_sell_qty_check"',
      'null value in column "name" of relation "reservation_service_line" violates not-null constraint',
      "canceling statement due to statement timeout",
      "numeric field overflow",
    ]) {
      expect(isAuthoredOperatorSentence(raw), raw.slice(0, 40)).toBe(false);
      expect(authoredOrNeutral({ code: "23514", message: raw })).toBe(DB_REFUSAL_TEXT);
    }
  });
});

describe("EXECUTED — the shape gate is TOTAL, and it accepts what it must", () => {
  it("accepts every sentence 0073 and 0037 actually raise, including the one-letter opener", () => {
    for (const s of [...raisedSentences(migration), ...raisedSentences(archivedLock)])
      expect(isAuthoredOperatorSentence(s), s.slice(0, 45)).toBe(true);
    // "A cancelled service line cannot be reactivated" opens with a capital followed by a SPACE.
    // A naive /^[A-Z][a-z]/ would have silenced 0073's own tamper guard, so the case is named.
    expect(isAuthoredOperatorSentence("A cancelled service line cannot be reactivated — add a new line instead.")).toBe(true);
  });

  it("is asked about DATABASE prose only — KARVEN's own sentences never go through it", () => {
    // Worth naming, because the first version of this test asserted the opposite and failed.
    // Three of KARVEN's own sentences open with the product name — "KARVEN could not confirm…" —
    // and a capital followed by a capital is exactly the shape a token has. They are not affected:
    // the gate is reached only from `authoredOrNeutral`, i.e. only for text the DATABASE sent.
    // Widening it to admit "KARVEN could" would also admit "CORE3A: reservation % not found",
    // which is the whole class it exists to stop. The strictness is the feature.
    for (const own of [CONTEXT_REFUSED_FALLBACK, SERVICE_LINE_LOST_ANSWER, DB_REFUSAL_TEXT])
      if (own.startsWith("KARVEN"))
        expect(isAuthoredOperatorSentence(own), "not a database sentence, and never tested as one")
          .toBe(false);
    // …and no migration on this path raises anything shaped like that, which is why it is safe
    for (const s of [...raisedSentences(migration), ...raisedSentences(archivedLock)])
      expect(s.startsWith("KARVEN"), s.slice(0, 30)).toBe(false);
    // the sentences the module shows are still all clean prose — asserted by their own rules below
    expect(SERVICE_LINE_REFUSAL_MESSAGES.length).toBeGreaterThanOrEqual(10);
  });

  it("answers false for every non-string and every degenerate string", () => {
    for (const junk of [undefined, null, 0, 1, true, false, {}, [], () => {}, NaN])
      expect(isAuthoredOperatorSentence(junk as unknown), String(junk)).toBe(false);
    expect(isAuthoredOperatorSentence(""), "empty").toBe(false);
    expect(isAuthoredOperatorSentence("   "), "blank").toBe(false);
    expect(isAuthoredOperatorSentence("Locked."), "one word — no sentence").toBe(false);
    expect(isAuthoredOperatorSentence("not signed in."), "lowercase opener").toBe(false);
    expect(isAuthoredOperatorSentence("Line one\nline two"), "multi-line dump").toBe(false);
    expect(isAuthoredOperatorSentence("A " + "x".repeat(AUTHORED_SENTENCE_MAX)), "over the cap").toBe(false);
  });

  it("the cap is comfortably above the longest sentence the migrations actually raise", () => {
    const longest = Math.max(...[...raisedSentences(migration), ...raisedSentences(archivedLock)]
      .map((s) => s.length));
    expect(longest).toBeLessThan(AUTHORED_SENTENCE_MAX);
    expect(AUTHORED_SENTENCE_MAX).toBeGreaterThan(longest + 100);
  });
});

describe("EXECUTED — decision vs lost answer: the rule that stops duplicate money", () => {
  it("a CODED error is a decision — nothing was written, and saying so is safe", () => {
    const r = classifyServiceLineRpcError({ code: "P0001", message: "Not found or not permitted." });
    expect(r).not.toBeNull();
    expect(r).toEqual({ ok: false, code: "WRITE_REFUSED", message: "Not found or not permitted." });
  });

  it("a CODELESS error is NOT a decision — the classifier declines to answer", () => {
    // These are what a dropped socket, an aborted request and a non-JSON 5xx look like coming out
    // of postgrest-js: a message, no SQLSTATE. The transaction may already have committed.
    for (const err of [
      { message: "TypeError: fetch failed" },
      { message: "The operation was aborted." },
      { message: "<html>504 Gateway Time-out</html>", code: "" },
      { message: null, code: null },
      {},
    ]) expect(classifyServiceLineRpcError(err), JSON.stringify(err)).toBeNull();
    expect(classifyServiceLineRpcError(null)).toBeNull();
    expect(classifyServiceLineRpcError(undefined)).toBeNull();
  });

  it("a coded error with UNSAFE text still refuses — but in neutral words", () => {
    const r = classifyServiceLineRpcError({
      code: "42501", message: "new row violates row-level security policy for table \"reservation_cost\"",
    });
    expect(r?.ok).toBe(false);
    expect(r?.code).toBe("WRITE_REFUSED");
    expect(r?.message).toBe(DB_REFUSAL_TEXT);
    expect(isDatabaseInternalMessage(r?.message), "no policy or table name reaches the screen").toBe(false);
  });

  it("the lost-answer sentence never claims a rollback — the one claim that is false there", () => {
    expect(SERVICE_LINE_LOST_ANSWER).not.toContain("Nothing was written");
    expect(DB_REFUSAL_TEXT, "…which is exactly what the refusal text does say").toContain("Nothing was written");
    expect(SERVICE_LINE_LOST_ANSWER).toContain("may or may not");
    expect(SERVICE_LINE_LOST_ANSWER, "and it says where to look").toContain("Services list");
    // thrown unmarked, it reads AMBER — the whole point of not marking it
    expect(classifySaveError(new Error(SERVICE_LINE_LOST_ANSWER))).toBe("unconfirmed");
  });
});

describe("EXECUTED — the input rules, out of `use server` and into a place a test can call", () => {
  it("a blank name is refused, and only a blank name", () => {
    for (const bad of ["", "   ", "\t", undefined, null, 0, {}])
      expect(checkServiceName(bad as unknown)?.message, String(bad)).toBe(SERVICE_NAME_REQUIRED);
    expect(checkServiceName("Airport transfer")).toBeNull();
    expect(checkServiceName(" x ")).toBeNull();
  });

  it("a zero or negative per-person quantity is refused — never coerced to 1", () => {
    // A coerced quantity would invent revenue out of a caller mistake, silently.
    for (const [s, c] of [[0, 1], [1, 0], [0, 0], [-1, 1], [1, -0.5]] as const)
      expect(checkQuantities(s, c)?.message, `${s}/${c}`).toBe(PER_PERSON_QTY_POSITIVE);
    expect(checkQuantities(1, 1)).toBeNull();
    expect(checkQuantities(0.5, 12)).toBeNull();
  });

  it("an unknown category is refused; absent means 'other'; known categories pass through", () => {
    expect(resolveServiceCategory(null)).toEqual({ ok: true, category: "other" });
    expect(resolveServiceCategory(undefined)).toEqual({ ok: true, category: "other" });
    expect(resolveServiceCategory("")).toEqual({ ok: true, category: "other" });
    expect(resolveServiceCategory("hotel")).toEqual({ ok: true, category: "hotel" });
    expect(resolveServiceCategory("av_equipment")).toEqual({ ok: true, category: "av_equipment" });
    for (const bad of ["Hotel", "hotels", "flight", "OTHER", " hotel"])
      expect(resolveServiceCategory(bad), bad)
        .toEqual({ ok: false, code: "INVALID_INPUT", message: UNKNOWN_SERVICE_CATEGORY });
    // and the RPC agrees: the same list is CHECKed in the migration
    expect(migration).toContain("'gala','entertainment','av_equipment','decor','photography','permit','other'");
  });

  it("a supplier id that is not a uuid is refused before Postgres can complain about syntax", () => {
    expect(isUuid("11111111-2222-3333-4444-555555555555")).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
    expect(checkSupplierId("11111111-2222-3333-4444-555555555555")).toBeNull();
    expect(checkSupplierId(null), "no supplier is legitimate on a zero-cost line").toBeNull();
    expect(checkSupplierId(undefined)).toBeNull();
    expect(checkSupplierId(""), "empty is 'none', not 'invalid'").toBeNull();
    expect(checkSupplierId("../../etc/passwd")?.message).toBe(SUPPLIER_NOT_VISIBLE);
  });
});

describe("EXECUTED — the full-echo rule, which is the one that moves money when it fails", () => {
  const whole = {
    name: "Gala dinner", sellBasis: "total", costBasis: "total",
    sellUnitPrice: 100, costUnitPrice: 60,
  } as const;

  it("a CREATE may omit the cost fields — a zero-cost line is legitimate", () => {
    expect(checkFullEcho(null, { name: "Own guide service" })).toBeNull();
    expect(checkFullEcho(null, whole)).toBeNull();
  });

  it("an UPDATE missing ANY of the four money fields is refused", () => {
    expect(checkFullEcho("id-1", whole)).toBeNull();
    for (const missing of ["sellBasis", "costBasis", "sellUnitPrice", "costUnitPrice"] as const) {
      const partial = { ...whole } as Record<string, unknown>;
      delete partial[missing];
      expect(checkFullEcho("id-1", partial as unknown as ServiceLineInput)?.message, `${missing} omitted`)
        .toBe(FULL_ECHO_REQUIRED);
    }
  });

  it("a zero is a VALUE, not an omission — the rule must not confuse them", () => {
    // `sellUnitPrice: 0` is a real free service. A truthiness check here would refuse it and,
    // worse, a truthiness check on the other side would re-default it.
    expect(checkFullEcho("id-1", { ...whole, sellUnitPrice: 0, costUnitPrice: 0 })).toBeNull();
    expect(checkFullEcho("id-1", { ...whole, sellBasis: "", costBasis: "" }),
      "an empty basis is present, and the RPC is the one that judges its value").toBeNull();
  });
});

/* ── THE PANEL, SIMULATED ────────────────────────────────────────────────────────────────────
 * `panelSaveLike` is the panel's own sequence — the total guard, the re-throw, the three-state
 * catch — written out so it can be RUN against every answer an action can give. It is a fiction
 * unless the panel really contains those lines, so the test below pins each one first. */
interface Shown { text: string; tone: "ok" | "warn" | "err"; refreshed: boolean; cleared: boolean }
function panelSaveLike(action: () => unknown): Shown {
  try {
    const res = action();
    if (!isSaveResult(res)) throw new Error(UNCONFIRMED_SERVICE_LINE);
    if (!res.ok) throw asRefusal(res.message);
    return { text: "Service added.", tone: "ok", refreshed: true, cleared: true };
  } catch (e) {
    const refused = classifySaveError(e) === "refused";
    return {
      text: refused ? refusalMessage(e) : UNCONFIRMED_SERVICE_LINE,
      tone: refused ? "err" : "warn",
      refreshed: !refused,
      cleared: false,
    };
  }
}

describe("the panel simulation is faithful — every line of it is really in the file", () => {
  it("both call sites carry the total guard and the local re-throw", () => {
    expect((panel.match(/if \(!isSaveResult\(res\)\) throw new Error\(UNCONFIRMED_SERVICE_LINE\);/g) ?? []).length,
      "save() and cancelLine(), both").toBe(2);
    expect((panel.match(/if \(!res\.ok\) throw asRefusal\(res\.message\);/g) ?? []).length).toBe(2);
    expect(panel).toContain("const res = await upsertServiceLine(props.reservationId, isNew ? null : editingId, {");
    expect(panel).toContain("const res = await cancelServiceLine(props.reservationId, id);");
    // the three-state catch it feeds is unchanged by this slice
    expect(panel).toContain("setMsg(refused ? refusalMessage(e) : UNCONFIRMED_SERVICE_LINE);");
    expect((panel.match(/if \(!refused\) router\.refresh\(\);/g) ?? []).length).toBe(2);
  });
});

describe("EXECUTED — what the operator actually sees, for every answer an action can give", () => {
  it("a RETURNED refusal reads RED, in the authored words — the whole point of the slice", () => {
    for (const message of [SERVICE_LINE_NOT_FOUND, QUOTE_BASED_RESERVATION, TOUR_STARTED_SERVICE_LINE,
      SERVICE_NAME_REQUIRED, PER_PERSON_QTY_POSITIVE, UNKNOWN_SERVICE_CATEGORY,
      SUPPLIER_NOT_VISIBLE, FULL_ECHO_REQUIRED, CONTEXT_REFUSED_FALLBACK, DB_REFUSAL_TEXT]) {
      const shown = panelSaveLike(() => deny("NOT_PERMITTED", message));
      expect(shown.tone, message.slice(0, 35)).toBe("err");
      expect(shown.text, "verbatim, not a digest and not amber").toBe(message);
      expect(shown.refreshed, "a refusal must not refresh — the editor still holds the typing").toBe(false);
      expect(shown.cleared, "and it clears nothing").toBe(false);
    }
  });

  it("a LOST ANSWER reads AMBER and refreshes — it may already be on the reservation", () => {
    const shown = panelSaveLike(() => { throw new Error(SERVICE_LINE_LOST_ANSWER); });
    expect(shown.tone).toBe("warn");
    expect(shown.text).toBe(UNCONFIRMED_SERVICE_LINE);
    expect(shown.text, "and it names the cost of pressing again").toContain("pressing twice");
    expect(shown.refreshed, "re-reading the list is how the operator finds out").toBe(true);
    expect(shown.cleared).toBe(false);
  });

  it("a MALFORMED answer is amber, never a green 'saved' over a write that may not have happened", () => {
    // `if (res.ok === false)` alone would read each of these as SUCCESS and clear the editor.
    for (const junk of [undefined, null, "ok", 0, {}, { ok: false }, { ok: false, code: "" },
      { ok: false, code: "X", message: "  " }, [{ ok: true }]]) {
      const shown = panelSaveLike(() => junk);
      expect(shown.tone, JSON.stringify(junk)).toBe("warn");
      expect(shown.cleared, "nothing is cleared on an answer we do not understand").toBe(false);
    }
  });

  it("re-throwing WITHOUT the marker would turn every refusal amber again, silently", () => {
    // Why `asRefusal` and not `new Error` at the call site. Both compile, both throw, and the
    // difference is invisible until an operator is told to go and check for a row that was never
    // written. This is the regression the whole slice exists to prevent, so it is stated directly.
    expect(classifySaveError(asRefusal(TOUR_STARTED_SERVICE_LINE))).toBe("refused");
    expect(classifySaveError(new Error(TOUR_STARTED_SERVICE_LINE)), "the mutant this pins")
      .toBe("unconfirmed");
    expect(refusalMessage(asRefusal(TOUR_STARTED_SERVICE_LINE))).toBe(TOUR_STARTED_SERVICE_LINE);
  });

  it("a SUCCESS is the only thing that clears the editor and refreshes", () => {
    const shown = panelSaveLike(() => saved("new-line-id"));
    expect(shown.tone).toBe("ok");
    expect(shown.cleared).toBe(true);
    expect(shown.refreshed).toBe(true);
  });
});

describe("EXECUTED — actionContext's refusal reaches the screen, sanitised", () => {
  it("its authored sentences pass through and read red", () => {
    for (const s of ["Not signed in.", "Your account has no office assigned."]) {
      expect(contextRefusalText(new Error(s))).toBe(s);
      expect(panelSaveLike(() => deny("NOT_PERMITTED", contextRefusalText(new Error(s)))).tone).toBe("err");
    }
  });

  it("anything that is not an Error, or that leaks internals, falls back", () => {
    for (const junk of [0, "", null, undefined, {}, [], "Not signed in."])
      expect(contextRefusalText(junk as unknown), String(junk)).toBe(CONTEXT_REFUSED_FALLBACK);
    expect(contextRefusalText(new Error("   "))).toBe(CONTEXT_REFUSED_FALLBACK);
    expect(contextRefusalText(new Error('relation "profile" does not exist')))
      .toBe(CONTEXT_REFUSED_FALLBACK);
    expect(contextRefusalText(new Error("JWT expired"))).toBe(CONTEXT_REFUSED_FALLBACK);
  });
});

describe("no sentence this module can show names an internal object", () => {
  it("every one of them is non-empty, redaction-clean, and says what to do next", () => {
    for (const m of [...SERVICE_LINE_REFUSAL_MESSAGES, SERVICE_LINE_LOST_ANSWER]) {
      expect(m.trim(), "not empty").not.toBe("");
      expect(isDatabaseInternalMessage(m), `${m.slice(0, 30)} is not database internals`).toBe(false);
      expect(m, "no marker leaks into a returned message").not.toContain("KARVEN_REFUSED");
    }
    expect(QUOTE_BASED_RESERVATION).toContain("direct reservations");
    expect(TOUR_STARTED_SERVICE_LINE, "names the same three roles the lock banner names")
      .toMatch(/Finance.*Master.*Admin/);
    expect(CONTEXT_REFUSED_FALLBACK).toContain("Sign in again");
    expect(FULL_ECHO_REQUIRED).toContain("complete line");
  });
});

describe("the validation ORDER is the contract, and it is unchanged", () => {
  const at = (needle: string) => {
    const i = actions.indexOf(needle);
    expect(i, `${needle} is present`).toBeGreaterThan(-1);
    return i;
  };

  it("upsert asks the questions in the same order it always did", () => {
    // context → name → direct+money gate → quantities → category → supplier → full echo → RPC.
    // The order is not cosmetic: the money gate must run before anything is built from the input,
    // and the RPC must be the last thing that happens.
    const upsert = actions.slice(at("export async function upsertServiceLine("));
    const seq = [
      "const ctx = await saveContext();",
      "const named = checkServiceName(input.name);",
      "const editable = await checkDirectAndMoneyEditable(supabase, role, reservationId);",
      "const built = rpcParams(reservationId, id, input);",
      'supabase.rpc("upsert_reservation_service_line"',
    ];
    let last = -1;
    for (const s of seq) {
      const i = upsert.indexOf(s);
      expect(i, `${s} is present in upsertServiceLine`).toBeGreaterThan(last);
      last = i;
    }
    const build = actions.slice(at("function rpcParams("), at("export async function upsertServiceLine("));
    expect(build.indexOf("checkQuantities(")).toBeLessThan(build.indexOf("resolveServiceCategory("));
    expect(build.indexOf("resolveServiceCategory(")).toBeLessThan(build.indexOf("checkSupplierId("));
    expect(build.indexOf("checkSupplierId(")).toBeLessThan(build.indexOf("checkFullEcho("));
  });

  it("cancel keeps its two gates, in order, before the RPC", () => {
    const cancel = actions.slice(at("export async function cancelServiceLine("));
    expect(cancel.indexOf("const ctx = await saveContext();"))
      .toBeLessThan(cancel.indexOf("await checkDirectAndMoneyEditable("));
    expect(cancel.indexOf("await checkDirectAndMoneyEditable("))
      .toBeLessThan(cancel.indexOf('supabase.rpc("cancel_reservation_service_line"'));
  });
});

describe("nothing else moved — this is a transport slice, not a behaviour slice", () => {
  it("the RPC payload is byte-for-byte the argument list 0073 declares", () => {
    for (const k of ["p_id", "p_reservation_id", "p_name", "p_category", "p_supplier_id",
      "p_service_date", "p_sell_basis", "p_sell_qty", "p_sell_unit_price", "p_cost_basis",
      "p_cost_qty", "p_cost_unit_price", "p_cost_currency", "p_note"])
      expect(actions, `${k} still sent`).toContain(`${k}:`);
    expect(actions).toContain("p_name: cap(input.name, 160),");
    expect(actions).toContain("p_service_date: input.serviceDate || null,");
    expect(actions).toContain('p_cost_currency: (cap(input.costCurrency, 8) || "USD").toUpperCase(),');
    expect(actions).toContain("p_note: cap(input.note, 1000) || null,");
  });

  it("no new write, no retry, no revalidate, no hard delete", () => {
    expect(actions).not.toContain("revalidatePath");
    expect(actions).not.toMatch(/\.delete\(/);
    expect(actions).not.toMatch(/\.insert\(|\.update\(|\.upsert\(/);
    expect((actions.match(/supabase\.rpc\(/g) ?? []).length, "still exactly two RPC calls").toBe(2);
    expect(actions, "no retry loop was introduced").not.toMatch(/for \(|while \(|retry/i);
  });

  it("the phase gate and the business day are untouched", () => {
    expect(actions).toContain("const today = operationalToday();");
    expect(actions).toContain("if (!canEditMoney(role, r.status as string, r.start_date as string | null, today))");
    expect(actions).toContain('.select("quotation_id, status, start_date").eq("id", reservationId).single();');
    expect(actions, "the source rule still goes through the one helper").toContain("isDirectReservation(r)");
    expect(actions).not.toMatch(/quotation_id\s*[!=]==?\s*null/);
  });

  it("the outcome module is PURE — no server runtime, no React, no driver", () => {
    for (const forbidden of ["use server", "use client", "react", "next/", "supabase", "actionContext"])
      expect(outcome.toLowerCase(), `${forbidden} has no business in a pure module`)
        .not.toContain(forbidden.toLowerCase());
    // and it is reachable from vitest, which is the reason the imports are relative
    expect(RAW("../../lib/reservation/serviceLineWriteOutcome.ts")).not.toContain('from "@/');
  });
});
