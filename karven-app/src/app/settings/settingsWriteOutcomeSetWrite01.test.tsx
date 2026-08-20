/**
 * SET-WRITE-01 — what /settings says after a write, and what it must never say.
 *
 * THE DEBT PR #153 LEFT. That slice fixed how /settings HYDRATES and deliberately did not touch
 * how it ANSWERS. The answer was the oldest defect in the codebase, in twelve places at once:
 * every settings action returned `Promise<void>` and reported failure by throwing
 * `new Error(error.message)` — where `error` is PostgREST — and every handler printed it with
 * `catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }`. On a good day the Admin
 * read Postgres; in a production build Next replaced the sentence with its own page text plus a
 * `digest`, which says nothing. Two managers then chose the COLOUR by sniffing the sentence
 * (`msg.startsWith("Saved")`), so a database refusal went red by accident and a lost answer went
 * red as though the server had decided. The blackout manager printed nothing at all on success.
 *
 * WHAT IS HELD HERE:
 *   the RULE — an action RETURNS its decision; a REJECTION is never a refusal, it is amber, and
 *   amber sends the operator to look rather than to press again;
 *   the SENTENCES — every kind, for every one of the twelve paths, is authored, and carries none
 *   of the eleven technical fragments an operator can do nothing with;
 *   the INVENTORY — the subject table and the exported actions are the same set, so a thirteenth
 *   settings write cannot ship with a raw catch;
 *   the HANDLERS — no settings client reads the error object at all, and none picks its colour
 *   from the words;
 *   and PR #153's guarantee, re-checked here rather than assumed: the numbering preview is still
 *   deterministic and still on the Baku operational day.
 *
 * Source assertions read COMMENT-STRIPPED code. The tone assertions RENDER the box.
 */
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ScreenMessageBox from "../../components/ui/ScreenMessageBox";
import { DB_REFUSAL_TEXT, type ScreenMessage } from "../../lib/ui/saveOutcome";
import {
  SETTINGS_WRITE_SUBJECTS, SETTINGS_WRITE_PATHS, SETTINGS_WRITE_KINDS, SETTINGS_INVALID_MESSAGES,
  SETTINGS_NOT_FOUND_TEXT, settingsWriteMessage, settingsWriteTone, settingsUnconfirmedMessage,
  settingsWriteScreenMessage, isSettingsWriteResult,
  type SettingsWriteResult, type SettingsWriteSubject,
} from "../../lib/settings/writeOutcome";
import { previewNumber, DEFAULT_NUMBERING } from "../../lib/settings/numbering";
import { operationalToday } from "../../lib/time/operationalDay";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..", "..");

/** Line comments BEFORE block comments — the order this repo settled on after a path ending in
 *  a slash-star pair once ate hundreds of lines. One extra rule beyond the usual pair: a line
 *  comment must OPEN at the start of a line or after whitespace or an opener. Without that rule
 *  this file's first run silently deleted `!/^https?:\/\//i.test(logo)` — the closing delimiter
 *  of a regular expression, immediately after an escaped slash, reads as `//` — and with it the
 *  only `invalid` refusal saveSettings can raise. A guard that eats the code it is guarding
 *  passes for the wrong reason, which is worse than failing. */
const strip = (s: string): string =>
  s.replace(/(^|[\s;{(=,])\/\/[^\n]*|\/\*[\s\S]*?\*\//gm, (_m, p1) => (p1 === undefined ? "" : p1));
const raw = (...p: string[]): string => readFileSync(join(SRC, ...p), "utf8").replace(/\r\n/g, "\n");
const code = (...p: string[]): string => strip(raw(...p));
const count = (h: string, n: string): number => h.split(n).length - 1;

const ACTION_FILES = ["actions.ts", "blackoutActions.ts", "brandActions.ts"] as const;
const CLIENT_FILES = [
  "SettingsClient.tsx", "FxDefaultsManager.tsx", "QuoteDocDefaultsManager.tsx",
  "CommercialDefaultsManager.tsx", "NumberingManager.tsx", "BlackoutManager.tsx", "BrandsManager.tsx",
] as const;

/** The two exported writes that live in a settings file but are NOT settings writes. Listed with
 *  their reason so the exclusion is a decision, not an oversight — and the two reasons are NOT
 *  the same. The first draft of this map said both screens "own their outcome transport", which
 *  was true of one of them and wishful about the other; the pins below hold the difference. */
const NOT_SETTINGS_WRITES: Readonly<Record<string, string>> = {
  setPartnerDefaultBrand:
    "called from /partners/[id] and from nowhere else. It writes a PARTNER row, so PARTNER-WRITE-01 "
    + "gave it that screen's vocabulary: it answers Promise<PartnerWriteResult> and the select "
    + "handler routes it through the partner screen's own run(). The debt this entry used to "
    + "record is PAID; it stays out of the settings inventory because it is not a settings write",
  setReservationBrand:
    "called from /reservations/[id], which routes it through that screen's shared wrap() — three "
    + "tones and a landed answer. What that wrapper does with a thrown message is that screen's "
    + "own slice, not this one",
};

/** Fragments an operator can do nothing with. Nine come straight from the slice brief; the last
 *  two are the shapes a broken mapper produces instead of a sentence. */
const BANNED = [
  "digest", "Application error", "PGRST", "42501", "permission denied", "row-level security",
  "violates", "constraint", "foreign key", "TypeError", "Failed to fetch",
  "server exception", "client exception", "e.message", "[object Object]", "undefined",
] as const;

const bannedIn = (text: string): string[] =>
  BANNED.filter((b) => text.toLowerCase().includes(b.toLowerCase()));

/** Every decided result a settings write can produce, for exhaustive sweeps. */
const ALL_RESULTS: SettingsWriteResult[] = [
  { kind: "saved" },
  { kind: "not_permitted" },
  ...SETTINGS_INVALID_MESSAGES.map((message) => ({ kind: "invalid", message }) as SettingsWriteResult),
  { kind: "not_found" },
  { kind: "not_saved" },
];

const SUBJECTS: SettingsWriteSubject[] = SETTINGS_WRITE_PATHS.map((p) => SETTINGS_WRITE_SUBJECTS[p]);

/** The body of `export async function NAME(`, brace-matched and quote-aware. */
function actionBody(src: string, name: string): string {
  const at = src.indexOf(`export async function ${name}(`);
  expect(at, `${name} not found`).toBeGreaterThan(-1);
  const from = src.indexOf("{", src.indexOf(")", at));
  let depth = 0;
  let quote: string | null = null;
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (quote) { if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'" || c === "`") { quote = c; continue; }
    if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) return src.slice(from, i + 1); }
  }
  throw new Error(`${name} body never closed`);
}

/** Every `export async function NAME(...): Promise<X>` in a settings action file. */
function exportedWrites(src: string): { name: string; returns: string }[] {
  return [...src.matchAll(/export async function (\w+)\([\s\S]*?\): (Promise<[^>]*>+)\s*\{/g)]
    .map((m) => ({ name: m[1], returns: m[2] }));
}

describe("SET-WRITE-01 — the vocabulary is total and the sweeps are not vacuous", () => {
  it("there are twelve settings write paths, each with its own subject", () => {
    expect(SETTINGS_WRITE_PATHS).toHaveLength(12);
    expect(new Set(SETTINGS_WRITE_PATHS).size).toBe(12);
  });

  it("every decided kind is covered by the results this file sweeps", () => {
    expect(new Set(ALL_RESULTS.map((r) => r.kind))).toEqual(new Set(SETTINGS_WRITE_KINDS));
    expect(ALL_RESULTS.length).toBeGreaterThan(SETTINGS_WRITE_KINDS.length);
  });

  it("no two paths claim the same thing happened", () => {
    expect(new Set(SUBJECTS.map((s) => s.saved)).size).toBe(SUBJECTS.length);
  });

  it("comment stripping removes prose and keeps code — including a regular expression", () => {
    const a = code("app", "settings", "actions.ts");
    expect(a, "the narrative really is gone").not.toContain("SET-WRITE-01 —");
    expect(a, "…and the code it explains really is still here")
      .toContain('if (logo && !/^https?:\\/\\//i.test(logo)) return { kind: "invalid", message: LOGO_URL_INVALID };');
    expect(a.length).toBeGreaterThan(2000);
  });

  it("the banned-fragment matcher would actually catch one", () => {
    expect(bannedIn("new row violates row-level security policy")).not.toEqual([]);
    expect(bannedIn("Saved — documents will use these details.")).toEqual([]);
  });
});

describe("SET-WRITE-01 — tone follows the kind, never the words", () => {
  it("only a save is green; every decided refusal is red", () => {
    for (const r of ALL_RESULTS) {
      expect(settingsWriteTone(r), r.kind).toBe(r.kind === "saved" ? "ok" : "err");
    }
  });

  it("a lost answer is amber for every path — never green, never red", () => {
    for (const s of SUBJECTS) expect(settingsUnconfirmedMessage(s).tone).toBe("warn");
  });

  it("a sentence that merely starts with the word Saved cannot buy the green", () => {
    const trap: SettingsWriteResult = { kind: "invalid", message: "Saved is not what happened." };
    expect(settingsWriteMessage(trap, SETTINGS_WRITE_SUBJECTS.saveSettings).tone).toBe("err");
  });
});

describe("SET-WRITE-01 — every sentence, on every path, is authored", () => {
  it("nothing an operator cannot act on reaches any of them", () => {
    const offenders: string[] = [];
    for (const s of SUBJECTS) {
      for (const r of ALL_RESULTS) {
        const bad = bannedIn(settingsWriteMessage(r, s).text);
        if (bad.length) offenders.push(`${s.what} / ${r.kind}: ${bad.join(", ")}`);
      }
      const bad = bannedIn(settingsUnconfirmedMessage(s).text);
      if (bad.length) offenders.push(`${s.what} / unconfirmed: ${bad.join(", ")}`);
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  it("every sentence is a real sentence — not empty, not a fragment", () => {
    for (const s of SUBJECTS) {
      for (const r of ALL_RESULTS) {
        const { text } = settingsWriteMessage(r, s);
        expect(text.trim().length, `${s.what}/${r.kind}`).toBeGreaterThan(15);
        expect(text.trim().endsWith("."), `${s.what}/${r.kind}`).toBe(true);
      }
    }
  });

  it("success says what the operator gained by it", () => {
    for (const p of SETTINGS_WRITE_PATHS) {
      const s = SETTINGS_WRITE_SUBJECTS[p];
      expect(settingsWriteMessage({ kind: "saved" }, s)).toEqual({ text: s.saved, tone: "ok" });
    }
  });

  it("a role refusal names who may do it and says nothing was changed", () => {
    for (const s of SUBJECTS) {
      const { text } = settingsWriteMessage({ kind: "not_permitted" }, s);
      expect(text).toContain(s.who);
      expect(text).toContain(s.what);
      expect(text).toContain("Nothing was changed.");
    }
  });

  it("a validation refusal keeps the sentence that says how to fix it", () => {
    for (const message of SETTINGS_INVALID_MESSAGES) {
      const { text, tone } = settingsWriteMessage({ kind: "invalid", message }, SUBJECTS[0]);
      expect(text.startsWith(message)).toBe(true);
      expect(tone).toBe("err");
    }
  });

  it("a missing row says so once, in one place, for every path", () => {
    for (const s of SUBJECTS) {
      expect(settingsWriteMessage({ kind: "not_found" }, s).text).toBe(SETTINGS_NOT_FOUND_TEXT);
    }
  });

  it("a database refusal shows the neutral sentence and never the database's own", () => {
    for (const s of SUBJECTS) {
      expect(settingsWriteMessage({ kind: "not_saved" }, s).text).toBe(DB_REFUSAL_TEXT);
    }
  });
});

describe("SET-WRITE-01 — a lost answer sends the operator to look, not to press again", () => {
  it("it says we could not confirm, and what to do about it", () => {
    for (const s of SUBJECTS) {
      const { text } = settingsUnconfirmedMessage(s);
      expect(text).toContain("could not confirm");
      expect(text).toContain(s.what);
      expect(text).toContain("Reload this page and check");
    }
  });

  it("where a second press could make a second row, it says so", () => {
    for (const s of SUBJECTS) {
      const { text } = settingsUnconfirmedMessage(s);
      expect(text.includes("create a second entry"), s.what).toBe(s.duplicates === true);
    }
    expect(SUBJECTS.filter((s) => s.duplicates), "the two create paths").toHaveLength(2);
  });

  it("it never claims the write failed, and never claims it landed", () => {
    for (const s of SUBJECTS) {
      const low = settingsUnconfirmedMessage(s).text.toLowerCase();
      for (const lie of ["was not saved", "failed", "nothing was changed", "saved —"]) {
        expect(low.includes(lie), `${s.what}: ${lie}`).toBe(false);
      }
    }
  });
});

describe("SET-WRITE-01 — an action that stops answering is not read as success", () => {
  const JUNK: unknown[] = [
    undefined, null, "", "saved", 0, [], {}, { kind: "nope" }, { kind: "saved", extra: 1 },
    { kind: "invalid" }, { kind: "invalid", message: "" }, { kind: "invalid", message: 7 },
  ];

  it("anything unrecognised becomes the amber sentence, never the green one", () => {
    for (const j of JUNK) {
      if (j && typeof j === "object" && (j as { kind?: string }).kind === "saved") continue;
      const shown = settingsWriteScreenMessage(j, SUBJECTS[0]);
      expect(shown.tone, JSON.stringify(j)).toBe("warn");
    }
  });

  it("the type guard accepts exactly the shapes the actions can return", () => {
    for (const r of ALL_RESULTS) expect(isSettingsWriteResult(r), r.kind).toBe(true);
    for (const j of JUNK) {
      if (j && typeof j === "object" && (j as { kind?: string }).kind === "saved") continue;
      expect(isSettingsWriteResult(j), JSON.stringify(j)).toBe(false);
    }
  });

  it("a real decided answer still comes through as itself", () => {
    const shown: ScreenMessage = settingsWriteScreenMessage({ kind: "not_permitted" }, SUBJECTS[0]);
    expect(shown.tone).toBe("err");
    expect(shown.text).toContain(SUBJECTS[0].who);
  });
});

describe("SET-WRITE-01 — the box paints the tone it is given", () => {
  const html = (m: ScreenMessage) => renderToStaticMarkup(<ScreenMessageBox message={m} />);

  it("renders nothing at all when there is nothing to say", () => {
    expect(renderToStaticMarkup(<ScreenMessageBox message={null} />)).toBe("");
  });

  it("green for a save, amber for a lost answer, red for a refusal", () => {
    expect(html({ text: "done", tone: "ok" })).toContain("emerald");
    expect(html({ text: "unsure", tone: "warn" })).toContain("amber");
    expect(html({ text: "no", tone: "err" })).toContain("red");
  });

  it("the three never overlap — a refusal cannot come out green", () => {
    expect(html({ text: "no", tone: "err" })).not.toContain("emerald");
    expect(html({ text: "unsure", tone: "warn" })).not.toContain("emerald");
    expect(html({ text: "done", tone: "ok" })).not.toContain("red");
  });

  it("it is announced, not only coloured", () => {
    expect(html({ text: "no", tone: "err" })).toContain('role="alert"');
    expect(html({ text: "no", tone: "err" })).toContain("no");
  });
});

describe("SET-WRITE-01 — the inventory and the code are the same set", () => {
  const writes = ACTION_FILES.flatMap((f) => exportedWrites(code("app", "settings", f)).map((w) => ({ ...w, f })));

  it("non-vacuity: the scan finds every exported write in the three action files", () => {
    expect(writes.length).toBe(14);
    expect(writes.filter((w) => w.f === "actions.ts")).toHaveLength(5);
    expect(writes.filter((w) => w.f === "blackoutActions.ts")).toHaveLength(3);
    expect(writes.filter((w) => w.f === "brandActions.ts")).toHaveLength(6);
  });

  it("every settings write answers with a SettingsWriteResult", () => {
    const settings = writes.filter((w) => !(w.name in NOT_SETTINGS_WRITES));
    expect(settings.map((w) => w.name).sort()).toEqual([...SETTINGS_WRITE_PATHS].sort());
    for (const w of settings) expect(w.returns, w.name).toBe("Promise<SettingsWriteResult>");
  });

  it("no settings write returns void, and the two exclusions are accounted for one by one", () => {
    // HISTORICAL GUARD, RESTATED — PARTNER-WRITE-01. When this was written both excluded writes
    // returned `Promise<void>`. One of them no longer does: setPartnerDefaultBrand answers with
    // the PARTNER screen's union now. The claim this test owns is unchanged — no SETTINGS write
    // returns void — and it is stated more precisely: the only remaining void is the reservation
    // one, and the partner one is proved to answer rather than merely proved not to be listed.
    const voids = writes.filter((w) => w.returns === "Promise<void>").map((w) => w.name).sort();
    expect(voids, "only the reservation brand write still throws its outcome").toEqual(["setReservationBrand"]);
    const partnerBrand = writes.find((w) => w.name === "setPartnerDefaultBrand");
    expect(partnerBrand?.returns, "cleaned by PARTNER-WRITE-01").toBe("Promise<PartnerWriteResult>");
    for (const w of writes.filter((x) => !(x.name in NOT_SETTINGS_WRITES)))
      expect(w.returns, w.name).toBe("Promise<SettingsWriteResult>");
    for (const [, why] of Object.entries(NOT_SETTINGS_WRITES)) expect(why.length).toBeGreaterThan(30);
  });

  it("no settings action throws — not for a role, not for a value, not for the database", () => {
    for (const p of SETTINGS_WRITE_PATHS) {
      const f = ACTION_FILES.find((file) => code("app", "settings", file).includes(`export async function ${p}(`));
      const body = actionBody(code("app", "settings", f!), p);
      expect(body, `${p} still throws`).not.toContain("throw");
      expect(body, `${p} still reads the driver's sentence`).not.toContain("error.message");
      expect(count(body, 'return { kind: "saved" };'), `${p} confirms once`).toBe(1);
      expect(body, `${p} lost its role gate`).toContain('return { kind: "not_permitted" };');
    }
  });

  it("...and every one of them still answers when the database says no", () => {
    for (const p of SETTINGS_WRITE_PATHS) {
      const f = ACTION_FILES.find((file) => code("app", "settings", file).includes(`export async function ${p}(`));
      expect(actionBody(code("app", "settings", f!), p)).toContain('return { kind: "not_saved" };');
    }
  });

  it("every `invalid` an action can return is one of the authored sentences", () => {
    for (const f of ACTION_FILES) {
      const src = code("app", "settings", f);
      for (const m of src.matchAll(/kind: "invalid", message: ([\w.]+)/g)) {
        expect(["LOGO_URL_INVALID", "STAMP_URL_INVALID", "BRAND_DEFAULT_UNDELETABLE", "c.message"], f).toContain(m[1]);
      }
      expect(src, "no sentence is inlined at the throw site").not.toMatch(/kind: "invalid", message: "/);
    }
  });

  it("...and every authored sentence is still reachable from an action", () => {
    // M10's shape: swapping an authored refusal for the generic database one loses the only
    // thing the operator could have acted on. An orphaned constant is that swap, seen from here.
    const all = ACTION_FILES.map((f) => code("app", "settings", f)).join("\n");
    for (const name of ["LOGO_URL_INVALID", "STAMP_URL_INVALID", "BRAND_DEFAULT_UNDELETABLE"]) {
      expect(all.includes(name), `${name} is authored but never raised`).toBe(true);
    }
    expect(code("lib", "settings", "writeOutcome.ts")).toContain("BLACKOUT_DATES_REQUIRED");
  });

  it("each decided refusal is raised in the action that owns it", () => {
    const d = code("app", "settings", "brandActions.ts");
    expect(actionBody(d, "deleteBrand"), "deleting the default brand is a decision, not a database no")
      .toContain('return { kind: "invalid", message: BRAND_DEFAULT_UNDELETABLE };');
    expect(actionBody(code("app", "settings", "actions.ts"), "saveSettings"))
      .toContain('return { kind: "invalid", message: LOGO_URL_INVALID };');
    for (const n of ["createBrand", "updateBrand"]) {
      expect(actionBody(d, n)).toContain('return { kind: "invalid", message: c.message };');
    }
    const b = code("app", "settings", "blackoutActions.ts");
    for (const n of ["createBlackout", "updateBlackout"]) {
      expect(actionBody(b, n)).toContain('return { kind: "invalid", message: c.message };');
    }
    expect(b, "the date rules stay authored, not thrown")
      .toContain("return { ok: false, message: BLACKOUT_DATES_ORDER };");
  });
});

describe("SET-WRITE-01 — no settings handler reads the error object", () => {
  for (const file of CLIENT_FILES) {
    it(`${file} answers from the outcome, not from the exception`, () => {
      const src = code("app", "settings", file);
      expect(src).toContain('"use client"');            // non-vacuity: the right file, read
      expect(src.length).toBeGreaterThan(500);
      for (const hazard of ["e.message", "String(e)", "catch (e)", ".digest", "alert(", "console."]) {
        expect(`${file}: ${src.includes(hazard)}`).toBe(`${file}: false`);
      }
      expect(src).toContain("settingsWriteScreenMessage(");
      expect(src).toContain("settingsUnconfirmedMessage(");
      expect(src).toContain("<ScreenMessageBox ");
      expect(src).toContain("useState<ScreenMessage | null>(null)");
    });

    it(`${file} does not choose its colour from the words`, () => {
      const src = code("app", "settings", file);
      expect(src, "colour by sniffing the sentence is the defect this replaces").not.toContain("msg.startsWith(");
      expect(src, "the message is handed to the box whole, never re-rendered here").not.toMatch(/\{msg &&/);
      expect(src, "and never re-coloured here").not.toMatch(/\$\{msg[^}]*\?/);
    });
  }
});

describe("SET-WRITE-01 — nothing else about /settings moved", () => {
  it("no permission was widened: the role gates are exactly the ones that were there", () => {
    const a = code("app", "settings", "actions.ts");
    const b = code("app", "settings", "blackoutActions.ts");
    const d = code("app", "settings", "brandActions.ts");
    expect(count(a, '["admin", "master"].includes(role)'), "five tenant-settings writes").toBe(5);
    expect(count(b, '["admin", "master", "supervisor"].includes(ctx.role)'), "one blackout gate").toBe(1);
    expect(count(d, '["admin", "master"].includes(ctx.role)'), "one brand gate").toBe(1);
    // Every role test in the three files, listed. A widened gate would add a list here, and a
    // NEW gate expression would change the count — neither can pass quietly.
    const gates = [a, b, d].flatMap((src) =>
      [...src.matchAll(/\[([^\]]*)\]\.includes\((?:ctx\.)?role\)/g)].map((m) => m[1]));
    expect(gates.sort()).toEqual([
      '"admin", "master"', '"admin", "master"', '"admin", "master"', '"admin", "master"',
      '"admin", "master"', '"admin", "master"', '"admin", "master", "supervisor"',
    ]);
  });

  it("PR #153 still holds: the preview is deterministic and takes the day as a prop", () => {
    const m = code("app", "settings", "NumberingManager.tsx");
    expect(count(m, "previewNumber(")).toBe(1);
    expect(m).toContain("previewNumber(value, today)");
    expect(m, "the random generator must never come back to the preview").not.toContain("renderNumber");
    expect(new Set(Array.from({ length: 200 }, () => previewNumber(DEFAULT_NUMBERING.reservation, "2026-08-18"))).size).toBe(1);
  });

  it("...and NUM-DAY-01 still holds: that day is the Baku operational day", () => {
    const SPLIT = new Date("2026-08-01T21:30:00Z");
    expect(operationalToday(SPLIT)).toBe("2026-08-02");
    expect(previewNumber(DEFAULT_NUMBERING.reservation, operationalToday(SPLIT))).toBe("R-260802-1A2B");
    expect(code("app", "settings", "page.tsx")).toContain("const today = operationalToday();");
  });

  it("the commercial defaults and the pax-tier ladder are saved exactly as before", () => {
    const c = code("app", "settings", "CommercialDefaultsManager.tsx");
    expect(c).toContain("saveCommercialDefaults({ leaders: parseInt(ldr, 10), tiers: tiersOut })");
    expect(code("app", "settings", "actions.ts")).toContain("const tiers = coerceConfigTiers(input.tiers);");
  });

  it("this slice did not reach into the reservation write, and the partner one was cleaned by its own", () => {
    // HISTORICAL GUARD, RESTATED — PARTNER-WRITE-01. Both excluded writes threw when this was
    // written. The reservation one still does, and that is what this pin now owns: this slice
    // must not reach into the reservation screen's transport. The partner one was cleaned by its
    // own slice, so it is asserted from the other side — it must NOT throw any more.
    const d = code("app", "settings", "brandActions.ts");
    expect(actionBody(d, "setReservationBrand"), "the reservation write keeps its own transport")
      .toContain("throw new Error");
    const partner = actionBody(d, "setPartnerDefaultBrand");
    expect(partner, "PARTNER-WRITE-01 removed every throw from the partner brand write").not.toContain("throw");
    expect(partner, "…and it never reads the driver's sentence").not.toContain("error.message");
    expect(partner).toContain('return { kind: "not_permitted" };');
    expect(partner).toContain('return { kind: "saved" };');
  });

  it("the shared box is presentational — it cannot drift at hydration", () => {
    const box = code("components", "ui", "ScreenMessageBox.tsx");
    expect(box).toContain("export default function ScreenMessageBox");
    for (const hazard of ["useState", "useEffect", "new Date(", "Math.random", "localStorage"]) {
      expect(`box: ${box.includes(hazard)}`).toBe("box: false");
    }
  });
});

// ── PR #159 ADDENDUM ───────────────────────────────────────────────────────────
// MINOR-1. The two row managers already cleared their forms only after a confirmed `ok`, and the
// review confirmed the behaviour by reading it — but removing that condition killed no test, so
// the behaviour was true by accident rather than held. A refusal that wipes what the operator
// typed is the cheapest way to make an honest red message feel like a punishment, and it is
// exactly the kind of thing a later refactor drops without noticing.
//
// The managers cannot be executed here: `run` is a closure over React state inside a component
// that imports server actions. So the guard is a SOURCE guard — but a specific one. It locates
// the `run` factory, brace-matches the `if (shown.tone === "ok")` branch inside it, and holds
// that every clear/close call sits in that branch and nowhere else in the factory, including the
// catch. What "ok" MEANS is held separately, by execution, in the first test below.

/** Brace-matched body starting at the first `{` at or after `from`, quote-aware. */
function blockAt(src: string, from: number): string {
  let depth = 0;
  let quote: string | null = null;
  for (let i = from; i < src.length; i++) {
    const c = src[i];
    if (quote) { if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'" || c === "`") { quote = c; continue; }
    if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) return src.slice(from, i + 1); }
  }
  throw new Error("block never closed");
}

/** The `run(...)` factory body of a settings row manager. */
function runFactory(file: string): string {
  const src = code("app", "settings", file);
  const at = src.indexOf("const run = (subject: SettingsWriteSubject");
  expect(at, `${file}: run factory not found`).toBeGreaterThan(-1);
  expect(src.indexOf("const run = (subject", at + 1), `${file}: one factory only`).toBe(-1);
  return blockAt(src, src.indexOf("{", src.indexOf("=> async () =>", at)));
}

/** The `if (shown.tone === "ok") { … }` branch inside a run factory. */
function successBranch(runSrc: string, file: string): string {
  const GUARD = 'if (shown.tone === "ok") {';
  const at = runSrc.indexOf(GUARD);
  expect(at, `${file}: the confirmed-only guard is gone`).toBeGreaterThan(-1);
  expect(runSrc.indexOf(GUARD, at + 1), `${file}: one guard only`).toBe(-1);
  return blockAt(runSrc, at + GUARD.length - 1);
}

/** The `catch { … }` body inside a run factory. */
function catchBranch(runSrc: string, file: string): string {
  const at = runSrc.indexOf("catch {");
  expect(at, `${file}: the catch is gone`).toBeGreaterThan(-1);
  return blockAt(runSrc, runSrc.indexOf("{", at + 5));
}

/** Every occurrence of `needle` in `file` that is NOT inside the run factory. */
function outsideRun(file: string, needle: string): number {
  const src = code("app", "settings", file);
  return count(src, needle) - count(runFactory(file), needle);
}

const CLEARERS: Readonly<Record<string, readonly string[]>> = {
  "BlackoutManager.tsx": ["setF(empty)"],
  "BrandsManager.tsx": ["setAdding(false)", "setOpenId(null)"],
};

describe("SET-WRITE-01 addendum — a refusal never costs the operator their typing", () => {
  it("`ok` can only mean the server confirmed the write — executed, not read", () => {
    // The source guards below say "clear only inside the ok branch". This says what ok IS, so
    // the pair together mean "clear only when the server said saved".
    for (const s of SUBJECTS) {
      for (const r of ALL_RESULTS) {
        expect(settingsWriteScreenMessage(r, s).tone === "ok", `${s.what}/${r.kind}`)
          .toBe(r.kind === "saved");
      }
      expect(settingsUnconfirmedMessage(s).tone, s.what).not.toBe("ok");
      for (const junk of [null, {}, { kind: "nope" }, { kind: "invalid" }]) {
        expect(settingsWriteScreenMessage(junk, s).tone, JSON.stringify(junk)).not.toBe("ok");
      }
    }
  });

  for (const [file, clearers] of Object.entries(CLEARERS)) {
    it(`${file}: the form is cleared only inside the confirmed branch`, () => {
      const run = runFactory(file);
      const ok = successBranch(run, file);
      expect(run.length, "non-vacuity: a real factory body").toBeGreaterThan(200);
      expect(ok.length, "non-vacuity: a real branch").toBeGreaterThan(10);
      for (const clear of clearers) {
        expect(count(ok, clear), `${clear} must be in the confirmed branch`).toBe(1);
        expect(count(run, clear), `${clear} must be nowhere else in run()`).toBe(1);
      }
    });

    it(`${file}: a lost answer clears nothing`, () => {
      const run = runFactory(file);
      const lost = catchBranch(run, file);
      expect(lost, "non-vacuity: the catch answers").toContain("settingsUnconfirmedMessage(subject)");
      for (const clear of clearers) {
        expect(lost.includes(clear), `${clear} must not run on a lost answer`).toBe(false);
      }
    });

    it(`${file}: the refresh happens either way, the clearing does not`, () => {
      const run = runFactory(file);
      const ok = successBranch(run, file);
      expect(count(run, "router.refresh();"), "one refresh, outside the branch").toBe(1);
      expect(ok.includes("router.refresh();"), "the refresh is not gated on the outcome").toBe(false);
    });
  }

  /** Every match of `re` outside the run factory must be driven by the operator, not by an
   *  outcome — i.e. it sits inside an `onChange=` or `onClick=` handler. */
  function everyOtherCallIsUserDriven(file: string, re: RegExp) {
    const src = code("app", "settings", file);
    const run = runFactory(file);
    const runAt = src.indexOf(run);
    let seen = 0;
    for (const m of src.matchAll(re)) {
      const at = m.index ?? 0;
      if (at >= runAt && at < runAt + run.length) continue;
      seen++;
      const before = src.slice(Math.max(0, at - 120), at);
      expect(/on(Change|Click)=/.test(before), `${file}: ${m[0]} at ${at} is not user-driven`).toBe(true);
    }
    return seen;
  }

  it("BlackoutManager: every other setF call is the operator's own typing", () => {
    expect(outsideRun("BlackoutManager.tsx", "setF(empty)"), "the reset lives only in run()").toBe(0);
    expect(everyOtherCallIsUserDriven("BlackoutManager.tsx", /setF\(/g), "the form's own fields")
      .toBeGreaterThan(3);
  });

  it("BrandsManager: every other close call is the operator's own button", () => {
    expect(outsideRun("BrandsManager.tsx", "setAdding(false)"), "the Cancel button").toBe(1);
    expect(outsideRun("BrandsManager.tsx", "setOpenId(null)"), "the New brand button").toBe(1);
    expect(everyOtherCallIsUserDriven("BrandsManager.tsx", /set(Adding|OpenId)\(/g)).toBeGreaterThan(2);
  });
});

// MINOR-2. The first version of this file, and the note in brandActions.ts, said both excluded
// brand writes were called from screens that "own their outcome transport". That was true of the
// reservation screen and wishful about the partner one. Leaving the two actions out of this slice
// is still the right call — cleaning either means changing a screen no test here covers — but the
// REASON has to be accurate, or the next reader treats /partners/[id] as already done.
//
// The pins below therefore hold the DEBT, not the absence of it. The partner one is deliberately
// written so that it FAILS THE DAY SOMEBODY FIXES IT: that is the moment this note, and the note
// in brandActions.ts, must be rewritten, and a green suite would let both go stale instead.

const PARTNER_CLIENT = ["app", "partners", "[id]", "PartnerDetailClient.tsx"] as const;
const RESERVATION_CLIENT = ["app", "reservations", "[id]", "ReservationDetailClient.tsx"] as const;

describe("SET-WRITE-01 addendum — the two writes left out, and the true reason for each", () => {
  it("non-vacuity: both screens exist and really do call these actions", () => {
    // RESTATED — PARTNER-WRITE-01 made the partner select CONTROLLED, so the pick is read from
    // state before the call instead of off the event inside it. Same call, same screen.
    expect(code(...PARTNER_CLIENT)).toContain("setPartnerDefaultBrand(p.id, next || null)");
    expect(code(...RESERVATION_CLIENT)).toContain("setReservationBrand(r.id, e.target.value || null)");
  });

  it("setReservationBrand goes through that screen's shared wrapper", () => {
    const r = code(...RESERVATION_CLIENT);
    expect(r).toContain("wrap(() => setReservationBrand(r.id, e.target.value || null))");
    expect(r).toContain("async function wrap(fn: () => Promise<unknown>): Promise<boolean> {");
  });

  it("setPartnerDefaultBrand now goes through the partner screen's own wrapper", () => {
    // HISTORICAL GUARD, RESTATED — PARTNER-WRITE-01 paid the debt this test was written to hold.
    // It was authored to FAIL the day somebody fixed it, and it did; the claim is inverted rather
    // than deleted, so a regression that put the raw catch back would fail here again.
    const p = code(...PARTNER_CLIENT);
    expect(p, "the raw catch is gone")
      .not.toContain('.catch((err) => setMsg(err instanceof Error ? err.message : "Error"))');
    expect(p, "the select routes its outcome through the screen's shared run()")
      .toContain("void run(PARTNER_WRITE_SUBJECTS.setDefaultBrand, () => setPartnerDefaultBrand(p.id, next || null),");
    // PARTNER-WRITE-01 MINOR-1 — and it hands that wrapper a ROLLBACK, so a pick the server
    // refused does not go on sitting in the box as though it were stored. What this settings
    // file owns is only that the call is wrapped at all; the rollback itself is proved in
    // partnerWriteOutcomePartnerWrite01.test.tsx.
    expect(p, "…with a rollback for the refused case").toContain("() => setBrandId(previous));");
  });

  it("the partner screen's raw catches are GONE, and cannot come back unseen", () => {
    // HISTORICAL GUARD, RESTATED — this was authored to fail the day the debt was paid, and
    // PARTNER-WRITE-01 paid it. The two scope notes it pointed at have been rewritten (see the
    // entry in NOT_SETTINGS_WRITES above and the header of brandActions.ts), so the counter is
    // inverted: ZERO raw reads, forever. Deleting it would let the raw catch come back unseen.
    const p = code(...PARTNER_CLIENT);
    const rawReads = count(p, "e.message") + count(p, "err.message");
    expect(rawReads, "a raw driver sentence is back on the partner screen").toBe(0);
  });

  it("the scope note in brandActions.ts no longer implies the partner screen is safe", () => {
    const d = raw("app", "settings", "brandActions.ts");   // the note IS a comment: read raw
    expect(d).toContain("PartnerDetailClient");
    // HISTORICAL GUARD, RESTATED — PARTNER-WRITE-01. The note used to have to say OPEN DEBT
    // because the partner screen was not safe. It is now, so the note must say WHICH slice
    // closed it and must NOT still be advertising a debt that no longer exists — a stale
    // "OPEN DEBT" is exactly the kind of wrong claim this describe block was written to stop.
    expect(d, "the debt is paid; the note must not still claim it is open").not.toContain("OPEN DEBT");
    expect(d, "the note must name the slice that closed it").toContain("PARTNER-WRITE-01");
    for (const claim of [
      "which have their own outcome handling",
      "the partner and reservation screens, which have their own",
      "already safe", "already cleaned", "both screens own",
    ]) {
      expect(d.includes(claim), `the note must not say: ${claim}`).toBe(false);
    }
  });

  it("the registry reason for each excluded write says what is actually true", () => {
    // HISTORICAL GUARD, RESTATED — PARTNER-WRITE-01. The reason for the partner exclusion is no
    // longer "it is unfixed"; it is "it is not a settings write". Both facts still have to be
    // stated, and the entry must not go on claiming a debt that has been paid.
    expect(NOT_SETTINGS_WRITES.setPartnerDefaultBrand).toMatch(/PartnerWriteResult/);
    expect(NOT_SETTINGS_WRITES.setPartnerDefaultBrand).toMatch(/PARTNER-WRITE-01/);
    expect(NOT_SETTINGS_WRITES.setPartnerDefaultBrand).not.toMatch(/NO wrapper/);
    expect(NOT_SETTINGS_WRITES.setReservationBrand).toMatch(/shared wrap\(\)/);
    expect(NOT_SETTINGS_WRITES.setPartnerDefaultBrand).not.toBe(NOT_SETTINGS_WRITES.setReservationBrand);
    for (const why of Object.values(NOT_SETTINGS_WRITES)) expect(why.length).toBeGreaterThan(60);
  });
});
