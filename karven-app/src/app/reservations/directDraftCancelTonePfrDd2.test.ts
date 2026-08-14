// PFR-DD2 — THE DRAFT BAR'S LAST UNTONED HANDLER, PINNED.
//
// Three slices named this debt in writing before anyone paid it. PR #143 converted
// `setReservationStatus` to answer and its ticket forbade touching this bar's colours; PR #144
// wrote "`cancelDraft` still writes 'err' on every path — named debt, not an oversight" into the
// component and pinned it; PR #145 carried the same pin forward rather than dropping it.
//
// What was wrong, in the order it matters:
//   1. `unconfirmed` was painted RED. On this bar red means "the server decided against you", and
//      for an answer that never came back that is a claim nobody can stand behind.
//   2. The browser's catch printed a sentence whose entire content is "it cannot tell whether
//      anything changed" — in that same red. Words and colour contradicted each other.
//   3. `isReservationWriteOutcome(out) && out.kind !== "saved"` let an UNRECOGNISED answer fall
//      through to `router.refresh()`. A stale bundle or a swallowed payload would have been read
//      as "cancelled", with the refresh offered as proof. Nobody had named that one.
//
// Behaviour is EXECUTED in lib/reservation/cancelDraftOutcome.test.ts. This file pins the "use
// client" component no runner can import.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CANCEL_SENTENCES } from "../../lib/reservation/cancelDraftOutcome";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");
/** REC-1 (PR #147) — normalised at the source: a Windows working tree is CRLF while the repository
 *  stores LF, so a needle spanning a line break would pass in CI and fail on the owner's machine. */
const RAW = (p: string) => readFileSync(join(SRC, p), "utf8").split(/\r?\n/).join("\n");
const code = (s: string) =>
  s.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");

const BAR = () => code(RAW("app/reservations/[id]/DirectDraftBar.tsx"));

/** One function's body, entered past its PARAMETER LIST and closed by brace matching, so an
 *  assertion about THIS handler cannot be satisfied by the next one. */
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

const cancelHandler = () => body(BAR(), "async function cancelDraft(");
const discardHandler = () => body(BAR(), "async function discard(");
const finalizeHandler = () => body(BAR(), "async function finalize(");

describe("§0 the scans are not vacuous", () => {
  it("the component loads and each extracted handler really is the one it claims", () => {
    expect(RAW("app/reservations/[id]/DirectDraftBar.tsx")).toMatch(/^\s*["']use client["']/);
    for (const [name, h] of [["cancelDraft", cancelHandler()], ["discard", discardHandler()],
      ["finalize", finalizeHandler()]] as const) {
      expect(h.length, `${name} body is not empty`).toBeGreaterThan(200);
    }
    expect(cancelHandler(), "cancel is not finalize").not.toContain("finalizeDirectReservation");
    expect(cancelHandler(), "cancel is not discard").not.toContain("discardDirectDraft");
    // The comment stripper must really strip, or every "the file does not say X" below is a lie:
    // this component's own comments quote the very text the assertions ban.
    expect(RAW("app/reservations/[id]/DirectDraftBar.tsx")).toContain("digest");
    expect(BAR(), "…only inside a comment").not.toContain("digest");
  });
});

describe("§1 cancelDraft reads a typed reaction, and picks no colour by hand", () => {
  it("the hand-written unwrap is gone from the whole component", () => {
    const b = BAR();
    expect(b, "the guard-and-fall-through that could refresh on an unknown answer")
      .not.toContain("isReservationWriteOutcome");
    expect(b, "and no handler sets a tone by hand any more").not.toMatch(/setMsgTone\("err"\);\s*return;/);
    expect(b).toContain('import { cancelDraftReaction, CANCEL_ACTION_UNCONFIRMED } from "@/lib/reservation/cancelDraftOutcome";');
    expect(b, "the list's own last-resort sentence is no longer imported here")
      .not.toContain("RESERVATION_ACTION_UNCONFIRMED");
  });

  it("it reads the answer, and refreshes ONLY when the answer says so", () => {
    const c = cancelHandler();
    expect(c).toContain('const r = cancelDraftReaction(await setReservationStatus(props.reservationId, "cancelled"));');
    expect(c).toContain("if (r.done) { router.refresh(); return; }");
    expect(c, "the sentence and its tone travel together").toContain("setMsg(r.message); setMsgTone(r.tone);");
    expect((c.match(/router\.refresh\(\)/g) ?? []).length, "exactly one refresh").toBe(1);
    expect(c, "and it is inside the done branch").toMatch(/if \(r\.done\) \{ router\.refresh\(\); return; \}/);
  });

  it("THE FIX: the browser's own lost answer is AMBER, not red", () => {
    expect(cancelHandler()).toContain('catch { setMsg(CANCEL_ACTION_UNCONFIRMED); setMsgTone("warn"); }');
    expect(cancelHandler(), "no error is bound, so there is nothing to print").not.toMatch(/catch\s*\(/);
    expect(cancelHandler(), "busy is still cleared on every path").toContain("finally { setBusy(false); }");
  });

  it("NO raw technical text can reach this bar, in any spelling", () => {
    const b = BAR();
    for (const bad of ["e.message", "String(e)", "instanceof Error", "digest", "Application error",
      "Server Components", "PGRST", "42501", "permission denied", "row-level", "TypeError",
      "Failed to fetch", "safeDatabaseMessage", "REFUSAL_MARKER"])
      expect(b, `the bar must not be able to render "${bad}"`).not.toContain(bad);
    expect(b, "no catch anywhere on this bar binds what it caught").not.toMatch(/catch\s*\(/);
    // Every sentence it can show for a lost cancel comes from the module, whose own test bans
    // database and framework text across both of them.
    expect(CANCEL_SENTENCES).toHaveLength(2);
  });
});

describe("§2 what cancelDraft SENDS is unchanged — this is a report fix, not a behaviour change", () => {
  it("same action, same status, same single call", () => {
    expect(cancelHandler()).toContain('setReservationStatus(props.reservationId, "cancelled")');
    expect((BAR().match(/setReservationStatus\(/g) ?? []).length,
      "only cancelDraft uses the status action").toBe(1);
    expect(cancelHandler(), "it still writes nothing directly").not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
  });

  it("the native confirmation is untouched, word for word", () => {
    const c = cancelHandler();
    expect(c).toContain('if (!window.confirm(`Mark reservation ${props.code} as CANCELLED? Its data and history are kept, but a cancelled reservation cannot be reopened. Press OK to confirm.`)) return;');
    expect(c, "the terminality warning survives").toContain("cannot be reopened");
    expect(c, "and the double-submit guard is still first").toMatch(/^\{\s*if \(busy\) return;/);
  });

  it("the button's disabled/aria/read-only behaviour is exactly as earlier slices left it", () => {
    const b = BAR();
    expect(b).toContain('<button onClick={cancelDraft} disabled={busy || props.readOnly} title={roTitle}');
    expect(b).toContain('const roTitle = props.readOnly ? "Finance is read-only for reservation authoring." : undefined;');
    expect(b, "the box still interrupts rather than politely announcing").toContain('role="alert"');
    expect(b, "amber").toContain('"border-amber-500 bg-amber-100 text-amber-900"');
    expect(b, "red").toContain('"border-red-200 bg-red-50 text-red-700"');
    expect(b, "and the tone still defaults to the one that cannot claim success")
      .toContain('const [msgTone, setMsgTone] = useState<ScreenTone>("err");');
  });
});

describe("§3 the two neighbouring buttons are untouched", () => {
  it("PR #144's discard is exactly as PR #144 left it, stale-delete guarantees included", () => {
    const d = discardHandler();
    expect(d).toContain("const r = discardDraftReaction(await discardDirectDraft(props.reservationId));");
    expect(d, "a real discard still leaves the page").toContain('if (r.done) { router.push("/reservations"); return; }');
    expect(d, "the Cancel exit still travels on the outcome, not on prose")
      .toContain("if (r.offerCancel) setServerSaysData(true);");
    expect(d).toContain('catch {\n      setMsg(DISCARD_ACTION_UNCONFIRMED); setMsgTone("warn"); setBusy(false);');
    expect(d, "the permanent-delete confirmation is untouched")
      .toContain("permanently delete reservation ${props.code}? This cannot be undone.");
  });

  it("PR #145's finalize is exactly as PR #145 left it", () => {
    const f = finalizeHandler();
    expect(f).toContain("const r = finalizeDraftReaction(await finalizeDirectReservation(props.reservationId));");
    expect(f).toContain("if (r.done) { router.refresh(); return; }");
    expect(f).toContain('catch { setMsg(FINALIZE_ACTION_UNCONFIRMED); setMsgTone("warn"); }');
    expect(f, "the past-dated money-lock warning survives").toContain("prices and costs will lock for editing");
  });

  it("each button still calls its OWN action and reads its OWN module", () => {
    const b = BAR();
    for (const pair of [
      ["cancelDraftReaction", "setReservationStatus"],
      ["discardDraftReaction", "discardDirectDraft"],
      ["finalizeDraftReaction", "finalizeDirectReservation"],
    ]) expect(b, `${pair[0]} reads ${pair[1]}`).toContain(`${pair[0]}(await ${pair[1]}(`);
    expect(cancelHandler(), "cancel did not borrow the discard vocabulary").not.toContain("DISCARD_");
    expect(cancelHandler(), "…nor the finalize one").not.toContain("FINALIZE_");
    expect(discardHandler(), "and discard did not borrow this slice's").not.toContain("CANCEL_");
    expect(finalizeHandler(), "nor did finalize").not.toContain("CANCEL_");
  });
});
