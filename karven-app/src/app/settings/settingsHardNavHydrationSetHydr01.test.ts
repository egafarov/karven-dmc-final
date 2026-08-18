// SET-HYDR-01 (2026-08-18) — /settings aborted hydration on every hard navigation.
//
// Symptom: opening https://…/settings directly (not via an in-app link) logged
// "Minified React error #418" 100% of the time, with args[]=text — React's wording for
// "the server rendered TEXT that didn't match the client". React then discards the
// server HTML and re-renders the whole route on the client. Navigating Dashboard →
// Settings inside the app was clean, because that path renders on the client only and
// there is no server HTML to compare against.
//
// Cause, proven on production before any code was written: the numbering editor drew its
// two pattern previews with renderNumber(), which mints a FRESH {RAND4} on every call and
// reads the wall clock. Two consecutive server renders of /settings came back
// byte-identical except for exactly those two strings (R-260818-AD2A vs R-260818-7FBC,
// Q-260818-9204 vs Q-260818-7A50), and the hydrated DOM held a third pair again. Nothing
// else on the page varied — so these two text nodes were the entire defect.
//
// Fix: previewNumber() — deterministic by construction. A fixed sample stands in for the
// random block, and the day arrives as a prop from the server render instead of each side
// reading its own clock (a clock-skewed operator machine would have mismatched too).
// renderNumber() itself is untouched: issued reservation codes and quotation numbers must
// stay random, and numbering.test.ts still pins them byte-equal to makeReservationCode.
//
// NumberingManager is a "use client" component with hooks and a "use server" import, so it
// cannot be imported here; its claims are pinned against COMMENT-STRIPPED source, so a
// sentence in a comment can never stand in for shipped code. The pure module is executed
// for real.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  previewNumber,
  renderNumber,
  isValidNumberPattern,
  DEFAULT_NUMBERING,
  PREVIEW_RAND4,
} from "../../lib/settings/numbering";
import { operationalToday } from "../../lib/time/operationalDay";

const read = (...p: string[]) =>
  readFileSync(join(process.cwd(), "src", ...p), "utf8").replace(/\r\n/g, "\n");

// Built from string sources on purpose: brace-heavy patterns as regex literals trip
// no-useless-escape on some configs, and this repo ships at a zero-new-warning baseline.
const JSX_COMMENT = new RegExp("\\{\\s*/\\*[\\s\\S]*?\\*/\\s*\\}", "g");
const BLOCK_COMMENT = new RegExp("/\\*[\\s\\S]*?\\*/", "g");
const LINE_COMMENT = new RegExp("(^|[^:])//[^\\n]*", "gm");
const stripComments = (src: string) =>
  src.replace(JSX_COMMENT, " ").replace(BLOCK_COMMENT, " ").replace(LINE_COMMENT, "$1");
const code = (...p: string[]) => stripComments(read(...p));

const MANAGER = code("app", "settings", "NumberingManager.tsx");
const CLIENT = code("app", "settings", "SettingsClient.tsx");
const PAGE = code("app", "settings", "page.tsx");

const count = (hay: string, needle: string) => hay.split(needle).length - 1;

const TODAY = "2026-08-18";
const RES = DEFAULT_NUMBERING.reservation;   // R-{YY}{MM}{DD}-{RAND4}
const QUO = DEFAULT_NUMBERING.quotation;     // Q-{YY}{MM}{DD}-{RAND4}

describe("SET-HYDR-01 — the defect: the old preview call was nondeterministic", () => {
  it("renderNumber with its default arguments returns a different string each call", () => {
    const drawn = new Set(Array.from({ length: 200 }, () => renderNumber(RES)));
    expect(drawn.size).toBeGreaterThan(1);
  });
  // Injected draws rather than two live calls: two live calls collide once in 65 536,
  // and a test that fails once a year is worse than no test at all.
  it("the same pattern and the same instant still produce two different strings", () => {
    const now = new Date("2026-08-18T09:00:00Z");
    expect(renderNumber(RES, now, () => 0.1)).not.toBe(renderNumber(RES, now, () => 0.9));
  });
  it("the disagreement is the {RAND4} block, not the date part", () => {
    const now = new Date("2026-08-18T09:00:00Z");
    const a = renderNumber(RES, now, () => 0.1).split("-");
    const b = renderNumber(RES, now, () => 0.9).split("-");
    expect(a[1]).toBe(b[1]);        // R-260818-…  date block agrees
    expect(a[2]).not.toBe(b[2]);    // …-AD2A vs …-7FBC  random block does not
  });
});

describe("SET-HYDR-01 — the cure: previewNumber is deterministic", () => {
  it("200 calls with the same inputs return one single string", () => {
    const drawn = new Set(Array.from({ length: 200 }, () => previewNumber(RES, TODAY)));
    expect(drawn.size).toBe(1);
  });
  it("the server render and the hydration render agree for every valid pattern", () => {
    for (const p of [RES, QUO, "KRV/{YYYY}-{RAND4}", "Q_{YY}{RAND4}", "{RAND4}"]) {
      expect(previewNumber(p, TODAY)).toBe(previewNumber(p, TODAY));
    }
  });
  it("Math.random cannot reach it — the result is identical with a hijacked generator", () => {
    const real = Math.random;
    const before = previewNumber(RES, TODAY);
    try {
      Math.random = () => 0.123456;
      expect(previewNumber(RES, TODAY)).toBe(before);
      Math.random = () => 0.987654;
      expect(previewNumber(RES, TODAY)).toBe(before);
    } finally {
      Math.random = real;
    }
  });
  it("the local clock cannot reach it — the day comes only from the argument", () => {
    expect(previewNumber(RES, "2026-08-18")).toBe("R-260818-1A2B");
    expect(previewNumber(RES, "2027-01-01")).toBe("R-270101-1A2B");
    expect(previewNumber("X-{YYYY}/{YY}{MM}{DD}-{RAND4}", "2026-07-02")).toBe("X-2026/260702-1A2B");
  });
});

describe("SET-HYDR-01 — the sample stays honest", () => {
  it("PREVIEW_RAND4 has the exact shape a real {RAND4} has: 4 uppercase hex chars", () => {
    expect(PREVIEW_RAND4).toMatch(/^[0-9A-F]{4}$/);
    expect(renderNumber("{RAND4}", new Date("2026-08-18T09:00:00Z"), () => 0.42)).toMatch(/^[0-9A-F]{4}$/);
  });
  it("the preview keeps the pattern's own literals, order and padding", () => {
    expect(previewNumber("KRV/{YYYY}-{RAND4}", TODAY)).toBe("KRV/2026-1A2B");
    expect(previewNumber(QUO, "2026-01-05")).toBe("Q-260105-1A2B");   // zero padding survives
  });
  it("an invalid pattern previews the built-in default, exactly as an invalid pattern issues it", () => {
    expect(isValidNumberPattern("{SEQ}-{RAND4}")).toBe(false);
    expect(previewNumber("{SEQ}-{RAND4}", TODAY)).toBe("R-260818-1A2B");
    expect(previewNumber("", TODAY)).toBe("R-260818-1A2B");
  });
  it("a malformed day degrades to a visibly-not-a-date preview and stays deterministic", () => {
    for (const bad of ["", "today", "18-08-2026", "2026-13-45", "2026-08-18T09:00:00Z"]) {
      const out = previewNumber(RES, bad);
      expect(out).toBe("R-000000-1A2B");
      expect(out).toBe(previewNumber(RES, bad));
    }
  });
});

describe("SET-HYDR-01 — issued numbers were not touched", () => {
  const NOW = new Date("2026-07-02T10:00:00Z");
  it("renderNumber still renders exactly what it rendered before this slice", () => {
    expect(renderNumber("X-{YYYY}/{YY}{MM}{DD}-{RAND4}", NOW, () => 0.5)).toBe("X-2026/260702-7FFF");
    expect(renderNumber(RES, NOW, () => 0.5)).toBe("R-260702-7FFF");
    expect(renderNumber(QUO, NOW, () => 0.5)).toBe("Q-260702-7FFF");
    expect(renderNumber("{SEQ}-{RAND4}", NOW, () => 0.5)).toBe("R-260702-7FFF");
  });
  it("renderNumber is still random — the preview's fixed sample never replaced the generator", () => {
    expect(new Set(Array.from({ length: 200 }, () => renderNumber(RES))).size).toBeGreaterThan(1);
    // The generator still decides the block; a live draw may of course happen to be 1A2B,
    // so this asks an injected draw, which may not.
    expect(renderNumber("{RAND4}", NOW, () => 0.5)).toBe("7FFF");
    expect(renderNumber("{RAND4}", NOW, () => 0.5)).not.toBe(PREVIEW_RAND4);
  });
});

// ── Source pins ────────────────────────────────────────────────────────────────
// Everything below reads COMMENT-STRIPPED source, so the prose that explains this fix
// can never be mistaken for the fix. Each block starts with a non-vacuity anchor: if a
// file is renamed, moved or emptied these pins must fail loudly rather than pass on an
// empty string.

describe("SET-HYDR-01 — the screen calls the deterministic renderer", () => {
  it("non-vacuity: the stripped sources still contain their anchors", () => {
    expect(MANAGER).toContain("function PatternField(");
    expect(MANAGER).toContain("export default function NumberingManager(");
    expect(CLIENT).toContain("export default function SettingsClient(");
    expect(PAGE).toContain("export default async function SettingsPage(");
  });
  it("NumberingManager no longer mentions renderNumber anywhere in shipped code", () => {
    expect(MANAGER).not.toContain("renderNumber");
  });
  it("the preview is previewNumber(value, today)", () => {
    expect(MANAGER).toContain("previewNumber(value, today)");
    expect(count(MANAGER, "previewNumber(")).toBe(1);
  });
  it("both pattern fields are handed the server day — neither is left to guess", () => {
    expect(count(MANAGER, "<PatternField ")).toBe(2);
    expect(count(MANAGER, "today={today}")).toBe(2);
    expect(MANAGER).toContain("ariaLabel: string; today: string");
    expect(MANAGER).toContain("canEdit: boolean; today: string");
  });
  it("the day is REQUIRED at every hop — an optional prop is how a second clock returns", () => {
    for (const [name, src] of [["NumberingManager", MANAGER], ["SettingsClient", CLIENT]] as const) {
      expect(`${name}: ${/today\?\s*:/.test(src)}`).toBe(`${name}: false`);
    }
  });
  it("SettingsClient accepts the day and forwards it to NumberingManager", () => {
    expect(CLIENT).toContain("config?: TenantConfig; today: string");
    expect(CLIENT).toContain("<NumberingManager ");
    expect(count(CLIENT, "today={today}")).toBe(1);
  });
  it("the server page computes it ONCE, from the shared operational-day helper", () => {
    expect(PAGE).toContain("const today = operationalToday();");
    expect(PAGE).toContain('from "@/lib/time/operationalDay"');
    expect(count(PAGE, "operationalToday()")).toBe(1);
    expect(PAGE).toContain("today={today}");
    expect(PAGE).toContain('export const dynamic = "force-dynamic";');
  });
  it("...and NOT from a bare wall clock, which Sweep C bans across app/**", () => {
    expect(PAGE).not.toMatch(/new Date\(\s*\)/);
    expect(PAGE).not.toContain("toISOString().slice(0, 10)");
  });
});

// The whole /settings client subtree is server-rendered and then hydrated, so anything
// that answers differently on the two sides re-opens exactly this defect. None of these
// files needs any of the APIs below today; if one ever legitimately does, it belongs in
// an effect or an event handler, and this pin should be changed deliberately, with the
// hydration question answered in the same commit.
const SETTINGS_CLIENT_FILES = [
  "SettingsClient.tsx",
  "NumberingManager.tsx",
  "BlackoutManager.tsx",
  "BrandsManager.tsx",
  "CommercialDefaultsManager.tsx",
  "FxDefaultsManager.tsx",
  "QuoteDocDefaultsManager.tsx",
] as const;

const HYDRATION_HAZARDS = [
  "Math.random",
  "Date.now(",
  "new Date(",
  "localStorage",
  "sessionStorage",
  "matchMedia",
  "toLocale",
  "crypto.randomUUID",
  "operationalToday(",   // the server's job; in a client body it is a second clock
] as const;

describe("SET-HYDR-01 — nothing else in the settings subtree can drift at hydration", () => {
  for (const file of SETTINGS_CLIENT_FILES) {
    it(`${file} renders from props and state only`, () => {
      const src = code("app", "settings", file);
      expect(src).toContain('"use client"');           // non-vacuity: the right file, read
      expect(src.length).toBeGreaterThan(500);
      for (const hazard of HYDRATION_HAZARDS) {
        expect(`${file}: ${src.includes(hazard)}`).toBe(`${file}: false`);
      }
    });
  }
});

describe("SET-HYDR-01 — the copy tells the operator what the sample is", () => {
  it("the preview is still labelled Preview and still shown in the mono face", () => {
    expect(MANAGER).toContain("Preview: <span className=\"font-mono text-slate-700\">");
  });
  it("it says the sample is for today and that the random block changes per document", () => {
    expect(MANAGER).toContain("a sample for today");
    expect(MANAGER).toContain("block is drawn fresh for each document.");
  });
  it("it promises nothing the system does not do", () => {
    // The preview is an illustration. It must not read as a number the system has just
    // taken out of circulation for this operator.
    for (const claim of ["reserved", "next number", "allocated", "guaranteed", "this number will be"]) {
      expect(`${claim}: ${MANAGER.toLowerCase().includes(claim)}`).toBe(`${claim}: false`);
    }
  });
  it("the invalid-pattern message is untouched", () => {
    expect(MANAGER).toContain("Invalid pattern — must contain ");
    expect(MANAGER).toContain("The built-in default will be used.");
  });
});

describe("SET-HYDR-01 — the day the preview shows is the operator's day", () => {
  // 21:30 UTC on 01 Aug is 01:30 on 02 Aug in Baku. The server page hands down
  // operationalToday(), so inside that four-hour band the preview shows the day the
  // operator is actually living in rather than the UTC one.
  const INSTANT = new Date("2026-08-01T21:30:00Z");

  it("the preview follows the operational day, not the UTC day, in the split band", () => {
    expect(operationalToday(INSTANT)).toBe("2026-08-02");
    expect(INSTANT.toISOString().slice(0, 10)).toBe("2026-08-01");
    expect(previewNumber(RES, operationalToday(INSTANT))).toBe("R-260802-1A2B");
  });

  it("outside the band the two agree, so this is a four-hour difference, not a new rule", () => {
    for (const iso of ["2026-08-01T09:00:00Z", "2026-12-15T06:00:00Z"]) {
      const d = new Date(iso);
      expect(previewNumber(RES, operationalToday(d))).toBe(previewNumber(RES, d.toISOString().slice(0, 10)));
    }
  });

  it("one instant gives one preview no matter what zone the host is in", () => {
    const before = process.env.TZ;
    const answers: string[] = [];
    for (const tz of ["UTC", "America/New_York", "Asia/Tokyo", "Asia/Baku"]) {
      process.env.TZ = tz;
      answers.push(previewNumber(RES, operationalToday(INSTANT)));
    }
    process.env.TZ = before;
    expect(new Set(answers).size, `got ${answers.join(", ")}`).toBe(1);
  });
});
