// A008-GUARD-01 — THE FOURTH SPELLING OF A MARKED REFUSAL, AND THE ONE NOBODY COULD GREP FOR.
//
// THE DOCTRINE, IN ONE PARAGRAPH. `refuse()` writes `KARVEN_REFUSED:` into a sentence so the
// browser can tell "the server decided no" from "the answer was lost". A production build
// replaces a THROWN server-action message with generic page text plus a digest, so the marker
// dies with the words and a refusal arrives as amber — "this may already be on the record" —
// over a guard that wrote nothing. Marked refusals may therefore be thrown in the BROWSER, where
// they cross no boundary, and never from a `"use server"` module.
//
// THE THREE SPELLINGS THAT WERE ALREADY CLOSED, each by the slice that found it:
//   1. `throw new Error(refuse(...))`               — the literal (A-008 MONEY/QUOTE/PARTNER/TEAM)
//   2. `actionContext().catch((e) => { throw asRefusal(e); })`  — the wrapper (COST-01)
//   3. `return new Error(refuse(...))` for a caller to throw a line later — the factory (COST-01)
//
// THE FOURTH, carried as guard debt since PR #172 and closed here:
//
//     // lib/somewhere/helper.ts        ← NOT "use server"; greps for a marked throw find nothing
//     export const boom = (m: string) => new Error(refuse(m));
//
//     // app/x/actions.ts               ← "use server"; greps for the marker find nothing either
//     import { boom as nope } from "@/lib/somewhere/helper";
//     throw nope("...");
//
// Neither file contains a marked throw. Neither file contains the marker. The refusal still
// cannot arrive. Every inventory this repo had was a text search over ONE file at a time, so
// this shape survived all of them — and it survives a rename, because the giveaway is the import
// edge, not the identifier.
//
// WHAT THIS GUARD DOES. It builds the marker's reachability set across the module graph and then
// asserts that no `"use server"` module can touch it:
//   §1  find the marker's definition — derived from source, not named here by hand;
//   §2  TAINT every top-level declaration, in any module, whose body carries the marker literal,
//       or references a tainted declaration of its own module, or references an imported binding
//       (under its LOCAL alias) that resolves to a tainted export elsewhere — iterated to a
//       fixpoint, so the chain may be any length;
//   §3  THE CLAIM: no `"use server"` module carries the marker, defines a tainted declaration, or
//       imports one — under any name;
//   §4  the SAFE TWIN is not flagged: six server modules legitimately throw a locally-declared
//       `Error` factory for a LOST ANSWER, which must stay unmarked and must stay amber;
//   §5  the three older spellings are still zero repo-wide, restated here rather than trusted;
//   §6  the analyser's own reach, stated rather than implied.
//
// A008-GUARD-02 closed three ways the SEED or the JUDGED SET could be dodged, each raised on
// PR #177 and each proved preventative rather than repair-work by measurement over the real tree:
//   §7a the seed is read AFTER adjacent string literals are folded, so `"KARVEN" + "_REFUSED:"`
//       is seen as the marker it spells (measured today: folding reveals 0 hidden markers);
//   §7b the `use server` / `use client` directive is recognised in EITHER quote style, so a
//       single-quoted module cannot fall out of the judged set (measured: reclassifies 0 modules,
//       every directive in this tree happens to be double-quoted — that is a fact, not a rule);
//   §7c an ANONYMOUS default export carries no name for §6's tainted-default check to test, so a
//       separate narrow claim covers it (measured: 0 anonymous defaults, 96 named).
//
// WHAT IT DOES NOT REACH, said plainly. The scanner is TEXTUAL and IMPORT-LEVEL, not type-aware.
// It resolves `@/…` and relative named imports to files and follows named exports to a fixpoint.
// It does NOT follow: default exports, `export * from`, dynamic `import()`, a factory reached
// through an object property or array element, or a value handed across a module boundary at
// runtime rather than named at the import. §6 pins the two of those that are checkable today —
// this repo has no `export * from` at all, and no NAMED default export is tainted — while §7c
// pins the anonymous case the name-based check cannot see, and both rest on the same real
// closure: no `"use server"` module performs a default import at all, so nothing reached through
// a default export can be thrown from one. Folding is LITERAL-TO-LITERAL only: it joins two
// adjacent quoted strings and repeats to a fixpoint (8 passes), and it does NOT evaluate
// `String.fromCharCode`, `.join("")`, template interpolation of a variable, or any other runtime
// construction — that would be a code interpreter, which this deliberately is not. Declaration
// bodies are located textually, so a nested `const` can be read as top-level; that, like an
// over-eager fold, can only make the tainted set LARGER, which is the safe direction for a guard.
//
// TESTS ONLY. This slice adds no runtime module and changes no product behaviour.
import { describe, it, expect, vi } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Another whole-tree filesystem guard, given the same margin as `staySnapshotHotelIdGuard`
// (REC-2/REC-3) for the same reason: under full-suite contention a cold disk makes a tree walk
// arbitrarily slower than the same walk run alone. The tree here is read EXACTLY ONCE, at module
// scope, so this is margin and not a licence to be slow.
vi.setConfig({ testTimeout: 20000 });

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..");
const MARKER = "KARVEN_REFUSED";
const rel = (f: string): string => relative(SRC, f).replace(/\\/g, "/");

/** Comments stripped: a guard must read CODE. Line comments first, for the reason the
 *  appDateDeterminismGuard header records — a path ending in a block-comment opener inside a
 *  line comment has eaten hundreds of lines in this repo before. */
const strip = (s: string): string =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");

/** A008-GUARD-02 — FOLD ADJACENT STRING LITERALS BEFORE LOOKING FOR THE MARKER.
 *
 *  `"KARVEN" + "_REFUSED:"` is the same string at runtime and a different string to a text
 *  search, so the seed below would never have found it. This collapses `"a" + "b"` — either
 *  quote style, either order, across a line break — into `"ab"`, repeatedly, until nothing
 *  changes or eight passes have run.
 *
 *  IT IS NOT AN INTERPRETER, deliberately. It folds literal-to-literal joins and nothing else:
 *  no variables, no `.concat()`, no `String.fromCharCode`, no template interpolation, no
 *  `join("")` over an array. Someone determined to hide the marker still can. The point is that
 *  the ACCIDENTAL and the LAZY forms — a long sentence wrapped across two lines, or a token split
 *  to duck a grep — no longer walk past the guard, and the bound of eight passes means the fold
 *  can never spin. Folding can only ever REVEAL text, never invent it: two literals that
 *  concatenate to the marker were already the marker at runtime.
 *
 *  A contiguous marker inside a template literal (`` `KARVEN_REFUSED: ${m}` ``) needs no folding
 *  at all — it is already present as text, which is why the fourth-spelling bite found it. */
const CONCAT_JOIN = /(["'])([^"'\\\n]*)\1[ \t]*\+[ \t\r\n]*(["'])([^"'\\\n]*)\3/g;
const foldConcat = (s: string): string => {
  let previous = "";
  let out = s;
  for (let pass = 0; pass < 8 && out !== previous; pass++) {
    previous = out;
    out = out.replace(CONCAT_JOIN, (_all, _q1, left, _q2, right) => `"${left}${right}"`);
  }
  return out;
};

/** A008-GUARD-02 — THE DIRECTIVE, IN EITHER QUOTE STYLE.
 *
 *  `raw.startsWith('"use server"')` is a quote-sensitive test, and `'use server'` is equally
 *  valid TypeScript. A server module written with single quotes would have dropped straight out
 *  of the judged set — the guard would have gone green by not looking. This still reads a
 *  DIRECTIVE and not a stray string: it must be the first token of the file, after an optional
 *  byte-order mark and any leading comments, and nothing else may precede it. */
const stripToHead = (raw: string): string => raw
  .replace(/^﻿/, "")
  .replace(/^(?:\s*(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/))*/, "")
  .trimStart();
const directiveOf = (raw: string): "server" | "client" | null => {
  const m = /^(["'])use (server|client)\1[ \t]*;?/.exec(stripToHead(raw));
  return m ? (m[2] as "server" | "client") : null;
};

/** Every non-test `.ts`/`.tsx` under `src` — the scan root is the whole tree, never a list. */
const walk = (dir: string, out: string[] = []): string[] => {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx|ts)$/.test(entry) && !/\.test\./.test(entry)) out.push(full);
  }
  return out;
};

/** From an offset, the source of one declaration: balanced to a function's closing brace or to a
 *  const's first `;` outside brackets. String and template bodies are skipped, so a brace inside
 *  an operator sentence cannot end a declaration early. */
const scanFrom = (src: string, start: number): string => {
  let depth = 0;
  let opened = false;
  let q = "";
  for (let i = start; i < src.length; i++) {
    const ch = src[i];
    if (q) { if (ch === "\\") i++; else if (ch === q) q = ""; continue; }
    if (ch === '"' || ch === "'" || ch === "`") { q = ch; continue; }
    if (ch === "{" || ch === "(" || ch === "[") { depth++; opened = true; continue; }
    if (ch === "}" || ch === ")" || ch === "]") {
      depth--;
      if (depth === 0 && opened && ch === "}") return src.slice(start, i + 1);
      continue;
    }
    if (depth === 0 && ch === ";") return src.slice(start, i + 1);
  }
  return src.slice(start);
};

/** Every top-level declaration of a module, with its body, found in ONE linear pass.
 *
 *  Anchored at column 0, which is what "top level" means in this codebase. Nothing is lost by
 *  skipping nested declarations: a factory nested inside a top-level function is part of that
 *  function's body, so the marker still taints the enclosing declaration — and a nested name
 *  cannot be imported by anybody, so it can never be the far end of an import edge. The one
 *  shape this would miss is a top-level declaration written INDENTED, and the seed below fails
 *  safe for it by tainting the whole module. The first declaration of a name wins. */
const DECL_RE = /(?:^|\n)(?:export[ \t]+)?(?:default[ \t]+)?(?:async[ \t]+)?(?:function|const)[ \t]+(\w+)/g;
const declarationsOf = (code: string): Map<string, string> => {
  const out = new Map<string, string>();
  for (const m of code.matchAll(DECL_RE)) {
    if (out.has(m[1])) continue;
    out.set(m[1], scanFrom(code, m.index ?? 0));
  }
  return out;
};

/** One named declaration's source — used by the pins below, which ask about a handful of names. */
const declBody = (src: string, name: string): string => declarationsOf(src).get(name) ?? "";

/** `@/x` and `./x` to a real file; anything else is a package and is out of scope by definition. */
const resolveSpec = (fromFile: string, spec: string): string | null => {
  const base = spec.startsWith("@/") ? join(SRC, spec.slice(2))
    : spec.startsWith(".") ? resolve(dirname(fromFile), spec)
      : null;
  if (base === null) return null;
  for (const c of [`${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")])
    if (existsSync(c) && statSync(c).isFile()) return c;
  return null;
};

interface ImportEdge { local: string; exported: string; file: string }
interface Mod {
  file: string; rel: string; raw: string; code: string;
  /** `code` with adjacent string literals folded — what the marker seed reads. */
  folded: string;
  decls: Set<string>; bodies: Map<string, string>; words: Map<string, Set<string>>;
  imports: ImportEdge[];
  star: boolean; defaultExport: string | null; anonymousDefault: boolean;
  directive: "server" | "client" | null; server: boolean; client: boolean;
  /** The marker is somewhere in this module but in none of its top-level declarations — an
   *  indented declaration, or code outside any declaration. The seed taints the whole module. */
  markerOutsideDecls: boolean;
}

/** THE TREE, READ ONCE — one `readFileSync`, one comment strip, one declaration pass and one
 *  identifier pass per file. Everything the fixpoint below needs is computed here, so its rounds
 *  are set lookups rather than repeated scans of the source. */
const MODULES: Mod[] = walk(SRC).map((file) => {
  const raw = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
  const code = strip(raw);
  // A008-GUARD-02 — the declaration table is built from the FOLDED text, so a marker split
  // across a concatenation is present by the time the seed looks for it.
  const folded = foldConcat(code);
  const bodies = declarationsOf(folded);
  const decls = new Set(bodies.keys());
  const words = new Map<string, Set<string>>();
  for (const [name, body] of bodies) words.set(name, new Set(body.match(/[A-Za-z_$][\w$]*/g) ?? []));
  const imports: ImportEdge[] = [];
  for (const m of code.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
    if (m[1]) continue;                                   // `import type { … }` moves no value
    const target = resolveSpec(file, m[3]);
    if (!target) continue;
    for (const piece of m[2].split(",")) {
      const t = piece.trim();
      if (!t || t.startsWith("type ")) continue;          // …nor does an inline `type` specifier
      const [exported, alias] = t.split(/\s+as\s+/).map((x) => x.trim());
      imports.push({ local: alias ?? exported, exported, file: target });
    }
  }
  const def = /export\s+default\s+(?:async\s+)?(?:function\s+)?(\w+)?/.exec(code);
  const directive = directiveOf(raw);
  return {
    file, rel: rel(file), raw, code, folded, decls, bodies, words, imports,
    star: /export\s+\*\s+from/.test(code),
    defaultExport: def ? (def[1] ?? "") : null,
    anonymousDefault: Boolean(def) && !def?.[1],
    directive, server: directive === "server", client: directive === "client",
    markerOutsideDecls: folded.includes(MARKER) && ![...bodies.values()].some((b) => b.includes(MARKER)),
  };
});

const key = (file: string, name: string): string => `${rel(file)}#${name}`;

/** THE FIXPOINT. A declaration is TAINTED when it carries the marker literal, or names a tainted
 *  declaration of its own module, or names an imported binding — under whatever local alias it
 *  was given — that resolves to a tainted export somewhere else. Iterated until nothing new is
 *  found, so the chain from the marker to the throw may be any number of modules long. */
const taintFixpoint = (): { tainted: Set<string>; rounds: number } => {
  const tainted = new Set<string>();
  let changed = true;
  let rounds = 0;
  while (changed) {
    changed = false;
    rounds += 1;
    for (const m of MODULES) {
      for (const name of m.decls) {
        const k = key(m.file, name);
        if (tainted.has(k)) continue;
        const body = m.bodies.get(name) ?? "";
        const seen = m.words.get(name) ?? new Set<string>();
        if (!body) continue;
        let hit = m.markerOutsideDecls || body.includes(MARKER);
        if (!hit) {
          for (const other of m.decls) {
            if (other === name || !seen.has(other)) continue;
            if (tainted.has(key(m.file, other))) { hit = true; break; }
          }
        }
        if (!hit) {
          for (const imp of m.imports) {
            if (!seen.has(imp.local)) continue;
            if (tainted.has(key(imp.file, imp.exported))) { hit = true; break; }
          }
        }
        if (hit) { tainted.add(k); changed = true; }
      }
    }
  }
  return { tainted, rounds };
};
const { tainted: TAINTED, rounds: ROUNDS } = taintFixpoint();

/** Why a given `"use server"` module is not allowed to be where it is. Empty means clean. */
const serverOffences = (m: Mod): string[] => {
  const why: string[] = [];
  if (m.folded.includes(MARKER)) why.push("carries the marker literal in its own code");
  for (const name of m.decls)
    if (TAINTED.has(key(m.file, name))) why.push(`defines the tainted declaration \`${name}\``);
  for (const imp of m.imports)
    if (TAINTED.has(key(imp.file, imp.exported)))
      why.push(`imports the tainted \`${imp.exported}\`${imp.local === imp.exported ? "" : ` as \`${imp.local}\``} from ${rel(imp.file)}`);
  return why;
};
const SERVER = MODULES.filter((m) => m.server);
const OFFENDERS = SERVER.map((m) => ({ m, why: serverOffences(m) })).filter((x) => x.why.length > 0);

/* ═══════════════════ §1 · THE SEED, DERIVED FROM SOURCE ═══════════════════ */

describe("A008-GUARD-01 §1 — the marker is defined in exactly one module", () => {
  it("the marker literal, its builder and its Error factory all live in lib/ui/saveOutcome.ts", () => {
    const holders = MODULES.filter((m) => m.folded.includes(MARKER)).map((m) => m.rel).sort();
    expect(holders, "one definition site, and it is not a server module").toEqual(["lib/ui/saveOutcome.ts"]);
    const home = MODULES.find((m) => m.rel === "lib/ui/saveOutcome.ts");
    expect(home, "non-vacuity: the module was located").toBeTruthy();
    expect(home?.server, "the marker's home is NOT a server module").toBe(false);
    expect(home?.code).toContain('export const REFUSAL_MARKER = "KARVEN_REFUSED:";');
    expect(home?.code).toContain("export function refuse(message: string): string {");
    expect(home?.code).toContain("export function asRefusal(err: unknown): Error {");
    // The fourth spelling's raw material, and the reason this guard exists: a shared,
    // non-`"use server"` module exporting a factory that hands back a MARKED Error.
    expect(declBody(home?.code ?? "", "asRefusal"), "asRefusal builds a marked Error")
      .toContain("new Error(refuse(");
  });
});

/* ═══════════════════ §2 · THE TAINT SET IS REAL ═══════════════════ */

describe("A008-GUARD-01 §2 — the reachability set is computed, not assumed", () => {
  it("the fixpoint actually iterates, and reaches the known producers", () => {
    expect(MODULES.length, "the whole tree was walked").toBeGreaterThan(200);
    expect(SERVER.length, "there are server modules to judge").toBeGreaterThan(20);
    expect(ROUNDS, "a single pass would mean the chain was never followed").toBeGreaterThan(1);
    for (const producer of ["lib/ui/saveOutcome.ts#REFUSAL_MARKER", "lib/ui/saveOutcome.ts#refuse",
      "lib/ui/saveOutcome.ts#asRefusal"])
      expect(`${producer} is tainted: ${TAINTED.has(producer)}`).toBe(`${producer} is tainted: true`);
    // …and it spreads BEYOND its home module, which is the whole point of the fixpoint: the
    // browser handlers that legitimately re-throw a refusal are reached through the import edge.
    const beyond = [...TAINTED].filter((t) => !t.startsWith("lib/ui/saveOutcome.ts#"));
    expect(beyond.length, "the taint crossed a module boundary").toBeGreaterThan(0);
  });

  it("EXECUTED: the propagation rules each work on a synthetic module graph", () => {
    // The rules are exercised directly, so §3's silence cannot come from a matcher that never
    // fires. Same shapes as the five the brief names, in miniature.
    const body = (s: string) => s;
    expect(body("const boom = () => new Error(refuse(m));").includes("refuse("), "a factory body").toBe(true);
    expect(new RegExp("\\bnope\\b").test("throw nope(x);"), "an aliased call is a reference").toBe(true);
    expect(new RegExp("\\bnope\\b").test("throw nopeStuff(x);"), "…and a word boundary is required").toBe(false);
    // The import parser: alias, plain, type-only, and inline type.
    const parse = (line: string): ImportEdge[] => {
      const out: ImportEdge[] = [];
      for (const m of line.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
        if (m[1]) continue;
        for (const piece of m[2].split(",")) {
          const t = piece.trim();
          if (!t || t.startsWith("type ")) continue;
          const [exported, alias] = t.split(/\s+as\s+/).map((x) => x.trim());
          out.push({ local: alias ?? exported, exported, file: "x" });
        }
      }
      return out;
    };
    expect(parse('import { asRefusal as boom } from "@/lib/ui/saveOutcome";').map((e) => [e.exported, e.local]))
      .toEqual([["asRefusal", "boom"]]);
    expect(parse('import { refuse } from "@/lib/ui/saveOutcome";').map((e) => [e.exported, e.local]))
      .toEqual([["refuse", "refuse"]]);
    expect(parse('import type { SaveOutcome } from "@/lib/ui/saveOutcome";'), "a type import moves no value")
      .toEqual([]);
    expect(parse('import { deny, type CostRefusal } from "@/lib/reservation/costWriteOutcome";')
      .map((e) => e.exported), "an inline type specifier is skipped").toEqual(["deny"]);
    // And the resolver reaches a real file, so the graph is not silently empty.
    const home = MODULES.find((m) => m.rel === "app/reservations/[id]/ReservationDetailClient.tsx");
    expect(home?.imports.some((i) => rel(i.file) === "lib/ui/saveOutcome.ts"),
      "a real import edge into the marker module was resolved").toBe(true);
  });
});

/* ═══════════════════ §3 · THE CLAIM ═══════════════════ */

describe("A008-GUARD-01 §3 — no server module can reach the marker, under any name", () => {
  it("EXHAUSTIVE: zero `use server` modules carry, define or import marker vocabulary", () => {
    const report = OFFENDERS.map((o) => `${o.m.rel} — ${o.why.join("; ")}`).sort();
    expect(report, `a marked refusal is reachable from a server action:\n${report.join("\n")}`).toEqual([]);
  });

  it("the client side is where a marked refusal belongs, and it is still used there", () => {
    // Non-vacuity from the other direction: if the marker vocabulary had simply been deleted,
    // §3 would pass for the wrong reason. It has not been — the browser still re-throws refusals.
    const clients = MODULES
      .filter((m) => !m.server && /\basRefusal\s*\(|\brefuse\s*\(/.test(m.code) && m.rel !== "lib/ui/saveOutcome.ts")
      .map((m) => m.rel).sort();
    expect(clients.length, "the browser-side idiom is alive").toBeGreaterThan(2);
    for (const c of clients) {
      const m = MODULES.find((x) => x.rel === c);
      expect(`${c} is a client module: ${m?.client === true}`).toBe(`${c} is a client module: true`);
    }
  });
});

/* ═══════════════════ §4 · THE SAFE TWIN ═══════════════════ */

describe("A008-GUARD-01 §4 — an UNMARKED Error factory thrown from a server action stays legal", () => {
  it("EXHAUSTIVE: every server module that throws its own Error factory is untainted", () => {
    // This is the boundary that makes the guard usable. A LOST ANSWER — a driver error with no
    // SQLSTATE — must be thrown, must be unmarked, and must reach the screen as amber. Six server
    // modules do exactly that today. A guard that flagged "a factory whose result is thrown"
    // would condemn all six and would be deleted within a week; the discriminator is the MARKER,
    // and nothing else.
    const throwers: string[] = [];
    for (const m of SERVER) {
      for (const t of m.code.matchAll(/throw\s+(\w+)\s*\(/g)) {
        if (!m.decls.has(t[1])) continue;
        const k = key(m.file, t[1]);
        throwers.push(`${m.rel}#${t[1]}`);
        expect(`${k} is tainted: ${TAINTED.has(k)}`).toBe(`${k} is tainted: false`);
      }
    }
    expect(new Set(throwers).size, "non-vacuity: server modules really do throw their own factories")
      .toBeGreaterThan(3);
  });

  it("the lost-answer factories are declared, and none of them names the marker", () => {
    const named = [
      ["app/invoices/actions.ts", "preCheckFailure"], ["app/invoices/actions.ts", "writeFailure"],
      ["app/quote/actions.ts", "quotationLostAnswer"], ["app/reservations/costActions.ts", "lostAnswer"],
      ["app/reservations/optionalActions.ts", "dbFailure"], ["app/suppliers/actions.ts", "dbFailure"],
    ] as const;
    for (const [file, name] of named) {
      const m = MODULES.find((x) => x.rel === file);
      expect(`${file} exists: ${Boolean(m)}`).toBe(`${file} exists: true`);
      const body = declBody(m?.code ?? "", name);
      expect(body.length, `${file}#${name} was located`).toBeGreaterThan(20);
      expect(`${file}#${name} carries the marker: ${body.includes(MARKER)}`)
        .toBe(`${file}#${name} carries the marker: false`);
      expect(`${file}#${name} is tainted: ${TAINTED.has(`${file}#${name}`)}`)
        .toBe(`${file}#${name} is tainted: false`);
    }
  });
});

/* ═══════════════════ §5 · THE THREE OLDER SPELLINGS, RESTATED ═══════════════════ */

describe("A008-GUARD-01 §5 — the spellings the earlier slices closed are still closed", () => {
  it("EXHAUSTIVE: zero `throw new Error(refuse(` in any non-test module", () => {
    expect(MODULES.filter((m) => m.code.includes("throw new Error(refuse(")).map((m) => m.rel).sort())
      .toEqual([]);
  });

  it("EXHAUSTIVE: zero `throw asRefusal(` in any `use server` module", () => {
    expect(SERVER.filter((m) => m.code.includes("throw asRefusal(")).map((m) => m.rel).sort()).toEqual([]);
    // Non-vacuity: the browser-side re-throw is the CORRECT idiom and is still there.
    expect(MODULES.filter((m) => m.code.includes("throw asRefusal(")).length,
      "the client idiom still exists, so the matcher is not looking for nothing").toBeGreaterThan(0);
  });

  it("EXHAUSTIVE: no `use server` module CONSTRUCTS marker vocabulary — the factory spelling", () => {
    const FACTORY = /\brefuse\s*\(|\basRefusal\s*\(/;
    expect(SERVER.filter((m) => FACTORY.test(m.code)).map((m) => m.rel).sort()).toEqual([]);
    expect(MODULES.filter((m) => FACTORY.test(m.code)).length, "…and the builders still exist")
      .toBeGreaterThan(1);
  });
});

/* ═══════════════════ §6 · THE ANALYSER'S OWN REACH ═══════════════════ */

describe("A008-GUARD-01 §6 — what the scanner can and cannot see, pinned rather than implied", () => {
  it("the two escape hatches a named-import graph would miss are absent by FACT, not assumption", () => {
    // `export * from` would re-export a tainted symbol under a module this analyser never links.
    // There is none in the tree, so the named-import graph is complete for named bindings; if one
    // ever appears, this fails and the analyser must learn to follow it before it is trusted.
    expect(MODULES.filter((m) => m.star).map((m) => m.rel).sort(),
      "a star re-export would route around the import graph").toEqual([]);
    // Default exports are followed by nobody here, so the question is whether a tainted one could
    // reach a server action. Tainted defaults DO exist — the browser screens that legitimately
    // re-throw a refusal — and the escape hatch is closed from the other end instead: no
    // `"use server"` module performs a default import at all, so there is no edge to travel.
    const taintedDefaults = MODULES.filter((m) => m.defaultExport && TAINTED.has(key(m.file, m.defaultExport)));
    for (const m of taintedDefaults)
      expect(`${m.rel} (tainted default) is a client screen: ${m.client}`)
        .toBe(`${m.rel} (tainted default) is a client screen: true`);
    // A008-GUARD-02 — an ANONYMOUS default (`export default () => …`) has no name, so the check
    // above cannot see it. It is guarded narrowly rather than by banning the shape outright: a
    // module may export an anonymous default freely, but not while it holds anything tainted.
    // This is a second line only; the REAL closure is the default-import prohibition below, which
    // removes the travel path whatever the export is called.
    const anonymousTainted = MODULES
      .filter((m) => m.anonymousDefault && [...m.decls].some((n) => TAINTED.has(key(m.file, n))))
      .map((m) => m.rel).sort();
    expect(anonymousTainted,
      "a tainted module with an anonymous default export has no name for the graph to follow")
      .toEqual([]);
    const DEFAULT_IMPORT = /import\s+(?!type\s)[A-Za-z_$][\w$]*\s*(?:,\s*\{[^}]*\})?\s*from\s*["']/;
    expect(SERVER.filter((m) => DEFAULT_IMPORT.test(m.code)).map((m) => m.rel).sort(),
      "a default import into a server module would bypass the named-import graph").toEqual([]);
    // Non-vacuity: default exports and default imports DO exist in this tree, so neither check
    // above is empty by luck — the matcher fires on the client side.
    expect(MODULES.filter((m) => m.defaultExport !== null).length,
      "there really are default exports to have missed").toBeGreaterThan(20);
    expect(MODULES.filter((m) => DEFAULT_IMPORT.test(m.code)).length,
      "…and the default-import matcher really does fire somewhere").toBeGreaterThan(0);
  });

  it("the guard is tests only, and reads the tree exactly once", () => {
    expect(MODULES.filter((m) => /markedRefusalReachability/i.test(m.rel)),
      "a guard that shipped a runtime module would be a different slice").toEqual([]);
    const self = strip(readFileSync(join(SRC, "app", "markedRefusalReachabilityGuard.test.ts"), "utf8"));
    // One walk, one read per file, at module scope — no test re-reads the tree. Needles are
    // assembled at runtime so this pin's own text cannot inflate the counts it makes.
    const READ = "readFileSync" + "(";
    const WALK = "walk" + "(SRC)";
    expect(self.split(READ).length - 1, "two reads: the one per module, and this pin's self-read").toBe(2);
    expect(self.split(WALK).length - 1, "the tree is walked once").toBe(1);
    // Nothing was switched off. Needles are built from fragments so this list cannot find itself.
    for (const suffix of ["skip(", "only(", "todo(", "fails(", "concurrent("]) {
      const marker = "." + suffix;
      expect(`this guard uses ${marker}: ${self.includes(marker)}`).toBe(`this guard uses ${marker}: false`);
    }
  });

  it("this slice adds no migration, no schema and no policy", () => {
    const migrations = readdirSync(resolve(SRC, "..", "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    expect(migrations.length, "the migrations directory was really read").toBeGreaterThan(50);
    expect(migrations.filter((f) => f.includes("0083")), "this slice adds no 0083").toEqual([]);
  });
});

/* ═══════════════════ §7 · A008-GUARD-02 — THE THREE HARDENINGS ═══════════════════
   Each of the three closes a way the guard could have gone green by not looking. None of them
   fixes a live instance: the tree contains no obfuscated marker, no single-quoted directive and
   no anonymous default export today. They are written so that the first one to appear fails. */

describe("A008-GUARD-02 §7a — a marker assembled by concatenation cannot escape the seed", () => {
  it("EXECUTED: the fold collapses every literal-to-literal join the brief names", () => {
    const folds = (src: string): boolean => foldConcat(src).includes(MARKER);
    expect(folds('const m = "KARVEN" + "_REFUSED:";'), "double quotes").toBe(true);
    expect(folds("const m = 'KARVEN' + '_REFUSED:';"), "single quotes").toBe(true);
    expect(folds('const m = "KARVEN" + "_" + "REFUSED:";'), "three pieces, two passes").toBe(true);
    expect(folds('const m = "KARVEN"   +   "_REFUSED:";'), "whitespace around the plus").toBe(true);
    expect(folds('const m = "KARVEN" +\n  "_REFUSED:";'), "wrapped across a line").toBe(true);
    expect(folds("const m = 'KARVEN' + \"_REFUSED:\";"), "mixed quote styles").toBe(true);
    expect(folds('const m = "KARVEN_" + "REFUSED:";'), "split at the underscore").toBe(true);
    expect(folds('throw new Error("KARVEN" + "_REFUSED: nope");'), "inside a throw").toBe(true);
    // …and the contiguous forms it never needed to touch.
    expect(folds('const m = "KARVEN_REFUSED: nope";'), "already contiguous").toBe(true);
    expect(folds("const m = `KARVEN_REFUSED: ${x}`;"), "a template literal is already text").toBe(true);
  });

  it("EXECUTED: the fold invents nothing, and leaves ordinary code alone", () => {
    // A guard that folded too eagerly would start reporting refusals that do not exist.
    for (const safe of [
      'const s = "Nothing was " + "changed.";',
      'const s = "KARVEN" + " reports";',
      'const s = "REFUSED:" + " later";',
      "const s = a + b;",
      'const s = "KARVEN_REFUS" + "AL:";',
      "const s = `${KARVEN}_REFUSED`;",
    ]) expect(`${safe} folds to a marker: ${foldConcat(safe).includes(MARKER)}`)
      .toBe(`${safe} folds to a marker: false`);
    // Folding is idempotent and bounded — it cannot spin on a long chain.
    const chain = `const s = ${Array.from({ length: 40 }, (_, i) => `"p${i}"`).join(" + ")};`;
    expect(foldConcat(foldConcat(chain))).toBe(foldConcat(chain));
    // And on the real tree it reveals nothing new, which is what makes §1 still true: the
    // hardening is preventative, not a repair.
    const rawHolders = MODULES.filter((m) => m.code.includes(MARKER)).map((m) => m.rel).sort();
    const foldedHolders = MODULES.filter((m) => m.folded.includes(MARKER)).map((m) => m.rel).sort();
    expect(foldedHolders, "folding produced no false positive across 300+ modules").toEqual(rawHolders);
  });
});

describe("A008-GUARD-02 §7b — the directive is read in either quote style", () => {
  it("EXECUTED: both quote styles are recognised, and a stray string is not a directive", () => {
    expect(directiveOf('"use server";\nexport async function x() {}')).toBe("server");
    expect(directiveOf("'use server';\nexport async function x() {}")).toBe("server");
    expect(directiveOf('"use client";\nexport default function X() {}')).toBe("client");
    expect(directiveOf("'use client';\nexport default function X() {}")).toBe("client");
    expect(directiveOf("﻿'use server';\n"), "a byte-order mark does not hide it").toBe("server");
    expect(directiveOf("// a note\n'use server';\n"), "a leading comment is allowed before it").toBe("server");
    expect(directiveOf("/* header */\n\"use server\";\n"), "…and a block comment too").toBe("server");
    // Still a DIRECTIVE, not a string search: it must come first, and it must be exactly that.
    expect(directiveOf('const x = 1;\n"use server";\n'), "not first is not a directive").toBeNull();
    expect(directiveOf('const label = "use server";\n'), "a value is not a directive").toBeNull();
    expect(directiveOf('"use servers";\n'), "…nor is a near miss").toBeNull();
    expect(directiveOf('"use strict";\n'), "…nor another directive entirely").toBeNull();
    expect(directiveOf("export const x = 1;\n")).toBeNull();
  });

  it("the judged set is built from the directive, and it is not empty", () => {
    expect(SERVER.length, "there are server modules to judge").toBeGreaterThan(20);
    expect(MODULES.filter((m) => m.client).length, "…and client modules to exempt").toBeGreaterThan(20);
    // Every module is classified from its own directive, never from a substring of its body.
    for (const m of MODULES)
      expect(`${m.rel} classified as ${m.directive}: ${m.server === (m.directive === "server")}`)
        .toBe(`${m.rel} classified as ${m.directive}: true`);
    // Non-vacuity for the quote fix, written as an INVARIANT rather than a snapshot. Pinning
    // "the two checks agree today" would turn the very module this fix exists for — a
    // legitimately single-quoted server action — into a red guard, which is the fix defeating
    // itself. What must hold forever is: the new check never LOSES a module the old one saw,
    // and every module it ADDS is one whose head genuinely is the directive.
    for (const m of MODULES) {
      const oldServer = m.raw.trimStart().startsWith('"use server"');
      if (oldServer)
        expect(`${m.rel} old ⊆ new: ${m.server}`).toBe(`${m.rel} old ⊆ new: true`);
      if (!oldServer && m.server)
        expect(`${m.rel} added because its head is the directive: ${/^(["'])use server\1/.test(stripToHead(m.raw))}`)
          .toBe(`${m.rel} added because its head is the directive: true`);
    }
  });
});

describe("A008-GUARD-02 §7c — anonymous default exports", () => {
  it("the named-default check is honest about what it covers, and the real closure is stated", () => {
    // What the tainted-default check can see: only a NAMED default. The anonymous case is
    // guarded separately in §6, and neither is the real closure — the default-import prohibition
    // is, because it removes the edge rather than inspecting the far end of it.
    const anon = MODULES.filter((m) => m.anonymousDefault).map((m) => m.rel).sort();
    const named = MODULES.filter((m) => m.defaultExport).map((m) => m.rel).sort();
    expect(named.length, "named defaults exist and are checked by name").toBeGreaterThan(20);
    for (const r of anon) {
      const m = MODULES.find((x) => x.rel === r);
      expect(`${r} holds a tainted declaration: ${[...(m?.decls ?? [])].some((n) => TAINTED.has(key(m!.file, n)))}`)
        .toBe(`${r} holds a tainted declaration: false`);
    }
    // THE REAL CLOSURE, restated where the reader is asking the question: no server module
    // performs a default import, so no default export — named, anonymous or otherwise — has a
    // path into one.
    const DEFAULT_IMPORT = /import\s+(?!type\s)[A-Za-z_$][\w$]*\s*(?:,\s*\{[^}]*\})?\s*from\s*["']/;
    expect(SERVER.filter((m) => DEFAULT_IMPORT.test(m.code)).map((m) => m.rel).sort(),
      "the travel path itself does not exist").toEqual([]);
  });

  it("EXECUTED: the anonymous-default detector fires on the shapes it claims to", () => {
    const anonOf = (code: string): boolean => {
      const d = /export\s+default\s+(?:async\s+)?(?:function\s+)?(\w+)?/.exec(code);
      return Boolean(d) && !d?.[1];
    };
    expect(anonOf("export default function () {}"), "anonymous function").toBe(true);
    expect(anonOf("export default () => 1;"), "arrow").toBe(true);
    expect(anonOf("export default async () => 1;"), "async arrow").toBe(true);
    expect(anonOf("export default {\n  a: 1,\n};"), "object literal").toBe(true);
    expect(anonOf("export default function Screen() {}"), "named function is NOT anonymous").toBe(false);
    expect(anonOf("export default Screen;"), "named reference is NOT anonymous").toBe(false);
    expect(anonOf("export const x = 1;"), "no default at all").toBe(false);
  });
});
