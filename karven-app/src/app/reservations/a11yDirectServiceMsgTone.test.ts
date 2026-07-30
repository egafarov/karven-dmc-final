// A11Y-DIRECT-SERVICE-MSG-TONE — the direct-services message box speaks in three tones (red
// refusal / amber unconfirmed / neutral hint). A screen-reader user gets neither the colour nor the
// glyph, so the tone must also choose the ANNOUNCEMENT CHANNEL. Before this slice every message —
// including a catalog prefill note about a currency — went out through one hardcoded
// `role="alert"`, which meant a benign hint interrupted like a failure and wore the amber that this
// panel reserves for "your save may already be on the reservation".
//
// Source-pinned, per the repo's structural-guard convention: this is render-shape and channel
// wiring, and the pins name the failure each one prevents.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (...p: string[]) => readFileSync(join(process.cwd(), "src", ...p), "utf8");
const PANEL = read("app", "reservations", "[id]", "DirectServicesPanel.tsx");

/** The panel body from the shared message element down to the end — every live region lives here. */
const RENDER = PANEL.slice(PANEL.indexOf("const msgAssertive ="));

describe("A11Y — the tone chooses the channel, not one channel for everything", () => {
  it("isolates a real region to inspect (the slice can never go vacuous)", () => {
    expect(PANEL.indexOf("const msgAssertive =")).toBeGreaterThan(-1);
    expect(RENDER.length).toBeGreaterThan(400);
  });

  it("derives assertiveness from the tone, and says WHY amber is assertive too", () => {
    expect(PANEL).toContain("const MSG_ASSERTIVE = (isErr: boolean, isWarn: boolean) => isErr || isWarn;");
    expect(PANEL).toContain("const msgAssertive = MSG_ASSERTIVE(msgErr, msgWarn);");
    // NB deliberately no assertions on comment prose here: the sibling suite strips comments before
    // pinning, and a guard that fails on a reworded sentence is a guard someone deletes.
  });

  it("no message box is hardcoded to alert any more — the old fixed channel is gone", () => {
    expect(PANEL).not.toContain('{msg && <div role="alert"');
    expect(PANEL).not.toContain('{msg && editingId === null && <div role="alert"');
  });

  it("routes the SAME visible box into an assertive or a polite region by tone", () => {
    // one element, so the box can never drift between the two channels
    expect(PANEL).toContain("const msgBox = msg ? (");
    // editor location
    expect(RENDER).toContain('<div role="alert" aria-live="assertive" aria-atomic="true">{msgAssertive ? msgBox : null}</div>');
    expect(RENDER).toContain('<div role="status" aria-live="polite" aria-atomic="true">{msgAssertive ? null : msgBox}</div>');
    // below-table location — the exact complement of the editor, so every state renders somewhere
    expect(RENDER).toContain('<div role="alert" aria-live="assertive" aria-atomic="true">{!editorOpen && msgAssertive ? msgBox : null}</div>');
    expect(RENDER).toContain('<div role="status" aria-live="polite" aria-atomic="true">{!editorOpen && !msgAssertive ? msgBox : null}</div>');
  });

  it("mounts every live region ALWAYS and empty — a region that appears holding text is silent", () => {
    // 2 message locations x 2 channels + the pre-existing success region = 5 always-mounted regions
    const alertRegions = PANEL.match(/<div role="alert" aria-live="assertive" aria-atomic="true">/g) ?? [];
    const politeRegions = PANEL.match(/<div role="status" aria-live="polite" aria-atomic="true">/g) ?? [];
    expect(alertRegions).toHaveLength(2);
    expect(politeRegions).toHaveLength(3);
    // the region wrapper must NOT itself be behind `msg &&` — that is the trap being closed
    expect(PANEL).not.toMatch(/\{msg && <div role="(alert|status)"/);
  });

  it("keeps the two channels mutually exclusive, so nothing is announced twice", () => {
    // the assertive slot takes `msgAssertive`, the polite slot takes its exact negation
    expect(RENDER).toContain("{msgAssertive ? msgBox : null}");
    expect(RENDER).toContain("{msgAssertive ? null : msgBox}");
    expect(RENDER).toContain("{!editorOpen && msgAssertive ? msgBox : null}");
    expect(RENDER).toContain("{!editorOpen && !msgAssertive ? msgBox : null}");
  });
});

describe("A11Y — a catalog prefill hint is neutral and polite, not a warning", () => {
  it("the quick-pick hints clear BOTH loud tones", () => {
    // CRLF-tolerant: the two lines must sit together, in this order, in applyPick
    expect(PANEL).toMatch(/setMsgErr\(false\); setMsgWarn\(false\);\s*\r?\n\s*setMsg\(hints\.length \? hints\.join\(" "\) : null\);/);
  });

  it("the old amber-for-hints wiring is gone", () => {
    expect(PANEL).not.toContain("setMsgWarn(hints.length > 0)");
    expect(PANEL).not.toContain("setMsgWarn(hints.length");
  });

  it("still never inherits the red of a refusal left in the box", () => {
    const pick = PANEL.slice(PANEL.indexOf("function applyPick("), PANEL.indexOf("async function save()"));
    expect(pick).toContain("setMsgErr(false)");
    expect(pick).not.toContain("setMsgErr(true)");
  });

  it("the neutral slate tone is a REACHED state, not a dead default", () => {
    expect(PANEL).toContain('"border-slate-300 bg-slate-50 text-slate-700"');
    // reached because applyPick is the one caller that sets neither loud flag
    const pick = PANEL.slice(PANEL.indexOf("function applyPick("), PANEL.indexOf("async function save()"));
    expect(pick).toContain("setMsgErr(false); setMsgWarn(false);");
  });
});

describe("A11Y — the loud tones and the success channel are unchanged", () => {
  it("a refusal is still red, and a validation refusal still never sets amber", () => {
    expect(PANEL).toContain("if (problem) { setMsg(problem); setMsgErr(true); setMsgWarn(false); return; }");
    expect(PANEL).toContain("setMsgErr(refused);");
    expect(PANEL).toContain("setMsgWarn(!refused);");
  });

  it("the green success line stays polite and stays always-mounted (Pack C guarantee)", () => {
    expect(PANEL).toContain('<div role="status" aria-live="polite" aria-atomic="true">');
    expect(PANEL).toContain("{ok && editingId === null && (");
    expect(PANEL).toContain("border-emerald-300 bg-emerald-50");
  });

  it("no message wiring reads a raw error or a database string", () => {
    expect(PANEL).not.toContain("setMsg(e instanceof Error ? e.message : String(e));");
    expect(PANEL).toContain("classifySaveError");
    expect(PANEL).toContain("safeDatabaseMessage");
  });

  it("this slice touches nothing outside the panel — no server action, no DB, no policy", () => {
    // NB deliberately not "policy"/"grant" as bare words — the panel's own prose explains that it
    // sanitises database text so an operator never reads "a policy or constraint name", and a guard
    // that trips on a comment is a guard someone deletes.
    for (const forbidden of ["supabase", "createClient", ".insert(", ".upsert(", "service_role", "createAdminClient"]) {
      expect(PANEL, `panel must not contain "${forbidden}"`).not.toContain(forbidden);
    }
  });
});

describe("A11Y review round — the three findings fixed in-scope", () => {
  it("the message regions are the exact COMPLEMENT of the editor, so no state renders it nowhere", () => {
    // `locked` is time-based; a refresh during a hanging save can flip it while the editor is open.
    // Gating the outer regions on `editingId === null` alone left `locked && editingId !== null`
    // covered by neither pair, and the unconfirmed line - the one whose loss costs a duplicate -
    // rendered nowhere at all.
    expect(PANEL).toContain("const editorOpen = !props.locked && editingId !== null;");
    expect(PANEL).toContain("{!editorOpen && msgAssertive ? msgBox : null}");
    expect(PANEL).toContain("{!editorOpen && !msgAssertive ? msgBox : null}");
    // the editor block itself must still use that same condition, or the two can drift apart
    expect(PANEL).toContain("{!props.locked && editingId !== null && (");
    // the old gate is gone from the message regions
    expect(PANEL).not.toContain('aria-atomic="true">{editingId === null && msgAssertive');
    expect(PANEL).not.toContain('aria-atomic="true">{editingId === null && !msgAssertive');
  });

  it("a prefill hint can never EVICT a refusal or an unconfirmed warning", () => {
    // arrowing the closed catalog <select> fires change on every keypress; a hint-less row used to
    // wipe the outcome, and a live region does not announce a removal, so it went silently
    const pick = PANEL.slice(PANEL.indexOf("function applyPick("), PANEL.indexOf("async function save()"));
    // ONLY the silent case is held back: a row with nothing to say cannot wipe an outcome, but a
    // row that DOES have something to say still replaces the box - that replacement is announced.
    expect(pick).toContain("if (hints.length === 0 && (msgErr || msgWarn)) return;");
    expect(pick).not.toContain("if (msgErr || msgWarn) return;"); // the too-broad first attempt
    // the guard must sit BEFORE the message is written, and AFTER the draft prefill
    expect(pick.indexOf("if (hints.length === 0 && (msgErr || msgWarn)) return;")).toBeLessThan(pick.indexOf("setMsg(hints.length"));
    expect(pick.indexOf("setD((p) => ({")).toBeLessThan(pick.indexOf("if (hints.length === 0 && (msgErr || msgWarn)) return;"));
  });

  it("red and amber are distinguishable WITHOUT colour and WITHOUT emoji speech", () => {
    // both tones interrupt, so the channel cannot tell them apart; eSpeak-NG drops the glyphs
    expect(PANEL).toContain('const MSG_SR_PREFIX = (isErr: boolean, isWarn: boolean) => (isErr ? "Refused. " : isWarn ? "Not confirmed. " : "");');
    expect(PANEL).toContain('<span className="sr-only">{MSG_SR_PREFIX(msgErr, msgWarn)}</span>');
    // the glyph is decoration once a word carries the meaning
    expect(PANEL).toContain('<span aria-hidden="true">{MSG_GLYPH(msgErr, msgWarn)}</span>');
    // the neutral tone deliberately gets no word - politeness is its signal
    expect(PANEL).toMatch(/isWarn \? "Not confirmed\. " : ""/);
  });
});
