// MANUAL-HOTEL-02 — A SNAPSHOT STAY'S `hotelId` IS NOT PROOF OF A CATALOGUE HOTEL.
//
// THE FACT THIS GUARD EXISTS FOR. The quote builder stores the literal `"__manual__"` in
// `snapshot.stays[].hotelId` whenever an operator chooses "Manual / off-catalogue", and both
// snapshot writers — quotation save and template save — serialise the editor's stays verbatim.
// MANUAL-HOTEL-01 measured it on production: 10 quotations and 7 reservations carry the
// sentinel today (all alpha test data), 0 carry the `""` shape the code comments describe as
// the convention. Writer normalisation is deliberately POSTPONED, so this string keeps
// arriving in new snapshots.
//
// It is harmless today, and that is exactly the problem. It is harmless because five separate
// readers each happen to know about it — three by checking the SHAPE of a uuid, two by naming
// the literal. Nothing states the rule they are all obeying, so the next reader inherits none
// of it. `supplier.id` is a `uuid` column: handing it `"__manual__"` is not a soft failure, it
// is `invalid input syntax for type uuid` on a page load.
//
// THE INVARIANT THIS FILE ENFORCES:
//
//   A value that came from a snapshot stay's `hotelId` may reach a supplier/hotel lookup ONLY
//   after it has been proved to be a real uuid, or after the sentinel has been excluded by
//   name. Truthiness is NOT proof — `"__manual__"` is truthy.
//
// It is enforced three ways, because one way is not enough:
//   §1  an INVENTORY — every file in ALL of `src` that touches `hotelId` is named and
//       classified, so a new reader cannot appear unnoticed;
//   §2  a SINK SCAN — any file combining a supplier lookup with `hotelId` must carry a proof;
//       no expression may pass a raw `…hotelId` into an id-like column (`id`, `supplier_id`,
//       `hotel_id`, `hotel_supplier_id`); and no local variable derived from a `hotelId` may
//       reach one of those columns unless its derivation carried the proof. The dataflow
//       boundary — one hop, by name, within one file — is stated at `launderedIdentifiers`;
//   §3  NAMED PINS — the five live normalisations, each pinned where it lives, plus the two
//       truthiness readers pinned at their CALLER boundary rather than pretended safe.
//
// This slice changes no behaviour: no writer normalisation, no data migration, no UI change.
import { describe, it, expect, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { draftSupplierId } from "../lib/reservation/draftCostRows";

// REC-2 — THIS IS A FILESYSTEM-SCANNING GUARD, AND IT NEEDS MORE ROOM THAN THE 5000 ms DEFAULT.
//
// WHAT IT ACTUALLY SCANS, measured on the head this comment was written against (REC-3 corrects
// the first version of these figures, which conflated the counts):
//     679   directory entries visited by the walk — 83 directories and 596 files
//     308   of those files are non-test `.ts`/`.tsx` and go into `ALL`
//   2,841,334 bytes  of source in those 308 files (~2.71 MiB), stripped to 1,823,105
//
// WHAT IS DIRECTLY KNOWN about the timeouts, and no more than that. Run on its own this file is
// fast: 33/33 in well under a second on the machine that made this change. Under full-suite
// contention it is consistently the slowest guard here, and the REC-2 brief reported it hitting
// the 5000 ms default during the PR #169 and PR #172 verification runs. Those runs were NOT
// observed from this machine and the timeout was not reproduced here — what was recorded here is
// the file taking 457 / 497 / 528 / 697 ms inside four full-suite runs against roughly 60 ms of
// work in isolation, which is the same contention effect an order of magnitude short of the
// cliff. A false alarm during merge verification is worse than a slow test: it teaches the
// reader to distrust the suite.
//
// THE MEMO BELOW IS THE FIX; THIS LIMIT IS ONLY MARGIN. Scoped to this file — `vi.setConfig`
// affects only the current test file — and deliberately generous rather than marginal, because a
// marginal limit just moves the flake. Nothing in here should ever take twenty seconds, so if it
// does, the failure is real and worth seeing. No test is skipped, no scan narrowed, no assertion
// relaxed.
vi.setConfig({ testTimeout: 20000 });

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(HERE, "..");
const SENTINEL = "__manual__";

/** Comments stripped: a guard must read CODE. Line comments go first — a path ending in `/*`
 *  inside a line comment has eaten hundreds of lines in this repo before (see
 *  appDateDeterminismGuard's header). */
const code = (s: string) =>
  s.split(/\r?\n/).filter((l) => !l.trim().startsWith("//")).join("\n").replace(/\/\*[\s\S]*?\*\//g, "");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(tsx|ts)$/.test(entry) && !/\.test\./.test(entry)) out.push(full);
  }
  return out;
}
const rel = (f: string) => relative(SRC, f).replace(/\\/g, "/");
// MINOR-1 — the whole of `src`, not a hand-listed set of directories. The first version walked
// [app, lib, components] and would have missed a reader anywhere else; `src/proxy.ts` already
// sits outside those three, so the gap was not hypothetical. A guard whose scan root is a list
// someone has to remember to extend is a guard with a hole in it.
const ALL = walk(SRC);

// REC-2 — READ THE TREE ONCE. SEVEN separate passes each built their own read-and-strip over the
// whole of `ALL` — the §1 inventory, both §2 sink layers and the four §4 caller pins. At 308
// files that is 2,156 reads and 7 × 2,841,334 = 19,889,338 bytes (~19 MiB) pushed through the
// disk and the comment stripper to answer questions about 2.71 MiB of source. That volume is
// what makes this the guard that runs out of time first when the disk is cold.
//
// The memo is PURE: the same absolute path yields the same stripped text, and nothing writes to
// `src` while the suite runs. Scan root, file set, stripping and every assertion are untouched —
// only the number of reads changes, from 2,156 to 308.
//
// The existence probe in §1 ("every classified file exists and carries a real reason") is the one
// deliberate exception and does NOT go through here: it has to reach the disk in order to be able
// to fail when a classified file is deleted.
//
// REC-3 — `CODE_READS` counts MISSES ONLY, and it is the instrument the §6 pin measures instead
// of measuring elapsed time. A clock-based check would be exactly the kind of flake this slice
// exists to remove; a read counter says the same thing and says it deterministically.
const CODE_CACHE = new Map<string, string>();
let CODE_READS = 0;
const codeOf = (abs: string): string => {
  const hit = CODE_CACHE.get(abs);
  if (hit !== undefined) return hit;
  const text = code(readFileSync(abs, "utf8"));
  CODE_READS += 1;
  CODE_CACHE.set(abs, text);
  return text;
};
const read = (f: string) => codeOf(join(SRC, f));
/** karven-app/, reached from this file rather than from the process working directory (NIT-1). */
const APP_ROOT = resolve(SRC, "..");

/* ═══════════════════════════════════════════════════════════════════════════════
   §1 · THE INVENTORY — every file that touches `hotelId`, classified
   ═══════════════════════════════════════════════════════════════════════════════
   Two buckets, and the difference is where the value CAME FROM.

   SNAPSHOT readers take `hotelId` out of stored jsonb, so the sentinel can be in it.
   CATALOGUE files use `hotelId` as a parameter name for an id the hotels screen already
   holds — a real `supplier.id` that never passed through a snapshot. Both are listed, because
   a guard that quietly ignored the second bucket would be a guard nobody could trust. The
   lists may SHRINK freely; growing one is a deliberate edit of this file, which is the point. */

/** Files where `hotelId` may hold a value read out of a snapshot. */
const SNAPSHOT_READERS: Readonly<Record<string, string>> = Object.freeze({
  "app/quote/QuoteClient.tsx":
    "the editor itself — it MINTS the sentinel and normalises it before every pricing call (§3)",
  "app/reservations/holdActions.ts":
    "hold seeding — supplier_id goes through uuidOrNull, so a non-uuid becomes null",
  "app/reservations/[id]/page.tsx":
    "route derivation — the sentinel is filtered out by name before the supplier lookup",
  "lib/reservation/draftCostRows.ts":
    "cost-line seeding — supplier_id goes through draftSupplierId's uuid regex",
  "lib/quote/hotelOptions.ts":
    "conversion picks — the sentinel is excluded from the demoted lead by name",
  "lib/quote/snapshot.ts":
    "the typed parser — carries hotelId through as an opaque string, looks nothing up",
  "lib/quote/build.ts":
    "night resolution — TRUTHINESS reader, safe only via its caller (pinned in §3)",
  "lib/pricing-range/buildDerivationInput.ts":
    "range derivation — TRUTHINESS reader, safe only via its caller (pinned in §3)",
  "lib/pricing-range/rangeHotelCost.ts":
    "range cost — TRUTHINESS reader, safe only via its caller (pinned in §3)",
  "lib/pricing-range/deriveHotelDateRanges.ts":
    "range shaping — carries hotelId as an opaque key, looks nothing up",
  "lib/reservation/header.ts":
    "routeFromStays — reads hotelId only as a key into a map the caller already filtered",
  // MANUAL-HOTEL-HOLD-01 added this one. It is the SAFEST possible entry in this list: the field
  // is never read, only its PRESENCE is tested (an `in` check), so the sentinel's value
  // cannot reach a supplier lookup from here even in principle. Listed anyway, because the rule
  // this file enforces is that every mention is declared — an undeclared safe reader and an
  // undeclared unsafe one look identical from outside.
  "lib/reservation/holdsDraftOffer.ts":
    "isDraftableStay — tests only that the KEY exists; the value is never read or looked up",
});
// NOT listed, deliberately: lib/reservation/holdSeedStay.ts names `{ hotelId, hotelName, … }`
// in its header prose and never reads the field. Comment-stripping is what tells the two apart,
// and a guard that counted the prose would be reporting a reader that does not exist.

/** Files where `hotelId` is a catalogue id supplied by the hotels screen — never a snapshot. */
const CATALOGUE_ONLY: Readonly<Record<string, string>> = Object.freeze({
  "app/hotels/hotelActions.ts": "input.hotelId is the supplier row the operator opened",
  "app/hotels/HotelsManager.tsx": "h.id — the hotel being edited",
});

describe("MANUAL-HOTEL-02 §1 — the inventory of hotelId readers", () => {
  const touching = ALL.filter((f) => /\bhotelId\b/.test(codeOf(f))).map(rel).sort();

  it("the scan is not vacuous — it walks ALL of src and finds real readers", () => {
    expect(ALL.length, "the whole src tree was walked").toBeGreaterThan(200);
    // MINOR-1, pinned by example: a file that lives outside app/lib/components IS in the walk.
    // If the root is ever narrowed back to a directory list, this fails immediately.
    expect(ALL.map(rel), "a top-level src file is reachable").toContain("proxy.ts");
    expect(touching.length).toBeGreaterThan(8);
    expect(touching, "the editor that mints the sentinel").toContain("app/quote/QuoteClient.tsx");
    expect(touching, "the cost-line seeder").toContain("lib/reservation/draftCostRows.ts");
  });

  it("EXACTLY the classified files touch hotelId — a new reader fails here first", () => {
    const known = [...Object.keys(SNAPSHOT_READERS), ...Object.keys(CATALOGUE_ONLY)].sort();
    expect(touching).toEqual(known);
  });

  it("every classified file exists and carries a real reason, not a placeholder", () => {
    for (const [file, why] of [...Object.entries(SNAPSHOT_READERS), ...Object.entries(CATALOGUE_ONLY)]) {
      expect(() => readFileSync(join(SRC, file), "utf8"), `${file} is gone`).not.toThrow();
      expect(why.length, `${file} needs a reason`).toBeGreaterThan(25);
    }
  });

  it("the two buckets do not overlap", () => {
    for (const f of Object.keys(CATALOGUE_ONLY)) {
      expect(`${f} in snapshot bucket: ${f in SNAPSHOT_READERS}`).toBe(`${f} in snapshot bucket: false`);
    }
  });
});

/* ═══════════════════════════════════════════════════════════════════════════════
   §2 · THE SINK SCAN — a supplier lookup may not be fed an unproved hotelId
   ═══════════════════════════════════════════════════════════════════════════════
   Two layers, because either alone has a hole. The FILE layer catches a proof being deleted
   (the sanitising often happens through a local variable, so no single expression names it).
   The EXPRESSION layer catches an unsafe lookup ADDED to a file that already contains a proof
   somewhere else — which a file-level rule would wave through. */

/** A place where a value becomes a supplier identity in the database.
 *
 *  `supplier_id:` alone was too blunt and the guard caught it on its first run: a TYPE field
 *  (`supplier_id: string | null`) is a declaration, not a write, and it flagged QuoteClient —
 *  which declares `type RawRate = { … supplier_id: string }` and performs no supplier lookup
 *  at all. A sink is a `.from("supplier")` call, or a `supplier_id:` whose VALUE is an
 *  expression rather than a type. */
const TYPE_VALUE = /^(?:string|number|boolean|unknown|null)\b/;
const isSupplierSink = (src: string): boolean => {
  if (/\.from\(\s*["']supplier["']\s*\)/.test(src)) return true;
  // The value is EXTRACTED and inspected rather than excluded with a negative lookahead. The
  // first attempt here was `supplier_id:\s*(?!string\b|…)` and it silently passed everything:
  // `\s*` backtracks to zero width, so the lookahead was applied to the SPACE, which is not
  // "string". That is the same trap the PCL-02 and PFR-E1-B guards were bitten by, and the
  // reason this repo prefers a plain loop over a clever pattern.
  for (const hit of src.match(/supplier_id:[^,;\n}]*/g) ?? []) {
    if (!TYPE_VALUE.test(hit.slice(hit.indexOf(":") + 1).trim())) return true;
  }
  return false;
};

/** The three proofs this codebase accepts. Shape-based ones are the durable kind; the
 *  literal ones must be kept in step with the writer, which is why they are pinned in §3. */
const PROOF = /uuidOrNull\(|draftSupplierId\(|!==\s*["']__manual__["']|\[0-9a-f-\]\{36\}/i;

/** MINOR-2 — the columns a snapshot hotel id could be matched against. All three are uuid
 *  columns on `supplier`-shaped rows, so all three reject `"__manual__"` at the database, not
 *  in the application. `"id"` alone was too narrow. */
const ID_COLUMN = "id|supplier_id|hotel_id|hotel_supplier_id";

/** MINOR-2, the laundering layer.
 *
 *  A regex over a single expression cannot see `const ids = stays.map(s => s.hotelId)` followed
 *  fifteen lines later by `.in("id", ids)` — and that is not a hypothetical shape, it is exactly
 *  what `app/reservations/[id]/page.tsx` does (safely, because the sentinel is filtered inside
 *  the derivation). So the binding is followed by name: every `const NAME = …` whose initialiser
 *  mentions `hotelId` is collected together with that initialiser, and if NAME later turns up as
 *  an argument to `.in`/`.eq` on an id-like column, the initialiser must have carried a proof.
 *
 *  BOUNDARY, stated rather than implied: this follows ONE hop, by name, within ONE file. It does
 *  not track a value through a function parameter, a re-assignment, an object field or a module
 *  boundary — that needs a type-aware dataflow pass, not a scanner. Two things make the gap
 *  narrow rather than comfortable: the §1 inventory means any file that can hold such a value is
 *  named and reviewed, and the §2 file rule means a named file that reaches a supplier sink must
 *  carry a proof somewhere regardless of how the value travelled. */
function launderedIdentifiers(src: string): Map<string, string> {
  const out = new Map<string, string>();
  const decl = /\bconst\s+([A-Za-z_$][\w$]*)\s*=/g;
  let m: RegExpExecArray | null;
  while ((m = decl.exec(src))) {
    // Walk to the `;` that closes this declaration, tracking bracket depth so a multi-line
    // chain of .map/.filter is captured whole rather than cut at its first newline.
    let i = decl.lastIndex, depth = 0;
    while (i < src.length) {
      const ch = src[i];
      if ("([{".includes(ch)) depth++;
      else if (")]}".includes(ch)) depth--;
      else if (ch === ";" && depth <= 0) break;
      i++;
    }
    const init = src.slice(decl.lastIndex, i);
    if (/\bhotelId\b/.test(init)) out.set(m[1], init);
  }
  return out;
}

describe("MANUAL-HOTEL-02 §2 — no supplier lookup is fed an unproved snapshot hotelId", () => {
  const snapshotFiles = Object.keys(SNAPSHOT_READERS);

  it("the matchers are real — they flag the dangerous shapes and permit the safe ones", () => {
    // Non-vacuity in BOTH directions. A matcher that never fires would make everything below
    // pass for the wrong reason; one that always fires would make it unusable.
    expect(isSupplierSink('await supabase.from("supplier").select("id")')).toBe(true);
    expect(isSupplierSink("supplier_id: someValue,")).toBe(true);
    expect(isSupplierSink('supabase.from("partner").select("id")')).toBe(false);
    expect(isSupplierSink("type Row = { supplier_id: string | null };"), "a type is not a write").toBe(false);
    expect(PROOF.test("supplier_id: uuidOrNull(st.hotelId),")).toBe(true);
    expect(PROOF.test("supplier_id: draftSupplierId(st?.hotelId),")).toBe(true);
    expect(PROOF.test('.filter((id) => id && id !== "__manual__")')).toBe(true);
    expect(PROOF.test("return /^[0-9a-f-]{36}$/i.test(s) ? s : null;")).toBe(true);
    expect(PROOF.test("if (stay.hotelId) lookup(stay.hotelId)"), "truthiness is not a proof").toBe(false);
  });

  it("every snapshot reader that reaches a supplier sink carries a proof", () => {
    const unproved: string[] = [];
    for (const f of snapshotFiles) {
      const src = read(f);
      if (isSupplierSink(src) && !PROOF.test(src)) unproved.push(f);
    }
    expect(unproved, `supplier lookup with no uuid/sentinel proof:\n${unproved.join("\n")}`).toEqual([]);
  });

  it("…and the files that actually reach a sink are the three we expect", () => {
    // Pinned so the previous test cannot pass by the sinks quietly disappearing.
    const withSink = snapshotFiles.filter((f) => isSupplierSink(read(f))).sort();
    expect(withSink).toEqual([
      "app/reservations/[id]/page.tsx",
      "app/reservations/holdActions.ts",
      "lib/reservation/draftCostRows.ts",
    ]);
  });

  it("NO expression anywhere passes a raw `…hotelId` into a supplier identity", () => {
    // This is the layer that catches a new unsafe lookup inside an already-safe file.
    // MINOR-2 — the column list is ID_COLUMN, not just "id": `.eq("supplier_id", stay.hotelId)`
    // and `.eq("hotel_id", stay.hotelId)` reach the same uuid column by another name.
    const DANGER: Array<[string, RegExp]> = [
      ["supplier_id assigned straight from a hotelId", /supplier_id:\s*[^,\n}]*\bhotelId\b[^,\n}]*/g],
      [".eq(<id column>, …hotelId)", new RegExp(`\\.eq\\(\\s*["'](?:${ID_COLUMN})["']\\s*,\\s*[^)]*\\bhotelId\\b[^)]*\\)`, "g")],
      [".in(<id column>, …hotelId…)", new RegExp(`\\.in\\(\\s*["'](?:${ID_COLUMN})["']\\s*,\\s*[^)]*\\bhotelId\\b[^)]*\\)`, "g")],
    ];
    const offenders: string[] = [];
    for (const f of ALL) {
      const src = codeOf(f);
      const catalogue = rel(f) in CATALOGUE_ONLY;
      for (const [label, re] of DANGER) {
        for (const hit of src.match(re) ?? []) {
          if (catalogue) continue;              // a catalogue id, never a snapshot value (§1)
          if (/uuidOrNull\(|draftSupplierId\(/.test(hit)) continue;
          offenders.push(`${rel(f)} — ${label} — ${hit.replace(/\s+/g, " ").slice(0, 110)}`);
        }
      }
    }
    expect(offenders, `raw snapshot hotelId reaching a supplier identity:\n${offenders.join("\n")}`).toEqual([]);
  });

  it("NO laundered identifier reaches an id-like column without a proof in its derivation", () => {
    // The hop the expression scan cannot see: hotelId -> local -> .in("id", local).
    const LOOKUP = new RegExp(`\\.(?:in|eq)\\(\\s*["'](?:${ID_COLUMN})["']\\s*,\\s*([^)]*)\\)`, "g");
    const offenders: string[] = [];
    for (const f of ALL) {
      if (rel(f) in CATALOGUE_ONLY) continue;
      const src = codeOf(f);
      const laundered = launderedIdentifiers(src);
      if (laundered.size === 0) continue;
      for (const hit of src.matchAll(LOOKUP)) {
        for (const [name, init] of laundered) {
          if (!new RegExp(`\\b${name}\\b`).test(hit[1])) continue;
          if (PROOF.test(init)) continue;
          offenders.push(`${rel(f)} — ${name} carries a hotelId into ${hit[0].replace(/\s+/g, " ").slice(0, 80)}`);
        }
      }
    }
    expect(offenders, `laundered snapshot hotelId reaching an id column:\n${offenders.join("\n")}`).toEqual([]);
  });

  it("…and the laundering scan is real — it follows the hop and demands the proof", () => {
    // Non-vacuity, proved on both a safe and an unsafe sample rather than asserted.
    const SAFE = 'const stayIds = stays.map((s) => s.hotelId).filter((id) => id && id !== "__manual__");\n'
      + 'const { data } = await supabase.from("supplier").select("id").in("id", stayIds);';
    const UNSAFE = "const stayIds = stays.map((s) => s.hotelId);\n"
      + 'const { data } = await supabase.from("supplier").select("id").in("id", stayIds);';
    expect(launderedIdentifiers(SAFE).has("stayIds"), "the binding is found").toBe(true);
    expect(launderedIdentifiers(UNSAFE).has("stayIds")).toBe(true);
    expect(PROOF.test(launderedIdentifiers(SAFE).get("stayIds") ?? ""), "safe: proof present").toBe(true);
    expect(PROOF.test(launderedIdentifiers(UNSAFE).get("stayIds") ?? ""), "unsafe: no proof").toBe(false);
    // …and the multi-line, bracket-nested real shape is captured WHOLE, not cut at a newline.
    const REAL = "const stayIds = [...new Set(snapStays\n"
      + '      .map((s) => (typeof s?.hotelId === "string" ? s.hotelId.trim() : ""))\n'
      + '      .filter((id) => id && id !== "__manual__"))];';
    expect(PROOF.test(launderedIdentifiers(REAL).get("stayIds") ?? "")).toBe(true);
  });

  it("the id-column list covers the aliases, not just \"id\"", () => {
    const RE = new RegExp(`\\.eq\\(\\s*["'](?:${ID_COLUMN})["']\\s*,\\s*[^)]*\\bhotelId\\b[^)]*\\)`);
    for (const col of ["id", "supplier_id", "hotel_id", "hotel_supplier_id"]) {
      expect(`${col}: ${RE.test(`.eq("${col}", stay.hotelId)`)}`).toBe(`${col}: true`);
    }
    expect(RE.test('.eq("code", stay.hotelId)'), "a non-id column is not this rule's business").toBe(false);
  });

  it("…and that expression scan really does catch the shape it is looking for", () => {
    const DANGER = /supplier_id:\s*[^,\n}]*\bhotelId\b[^,\n}]*/;
    expect(DANGER.test("supplier_id: st.hotelId,"), "the mistake").toBe(true);
    expect(DANGER.test("supplier_id: uuidOrNull(st.hotelId),")).toBe(true);   // matched, then excused
    expect(/uuidOrNull\(|draftSupplierId\(/.test("supplier_id: uuidOrNull(st.hotelId),")).toBe(true);
    expect(/uuidOrNull\(|draftSupplierId\(/.test("supplier_id: st.hotelId,")).toBe(false);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════════
   §3 · THE NAMED PINS — the five live normalisations, one by one
   ═══════════════════════════════════════════════════════════════════════════════
   Named individually so that reverting any ONE of them fails here by name, not only inside
   the anonymous sweeps above. */

describe("MANUAL-HOTEL-02 §3a — the two shape proofs", () => {
  it("draftSupplierId refuses the sentinel — EXECUTED, not read", () => {
    // Pure and importable, so this is the real function the cost sheet calls.
    expect(draftSupplierId(SENTINEL)).toBeNull();
    expect(draftSupplierId("")).toBeNull();
    expect(draftSupplierId(null)).toBeNull();
    expect(draftSupplierId(undefined)).toBeNull();
    expect(draftSupplierId("Hilton Baku")).toBeNull();
    expect(draftSupplierId(42)).toBeNull();
    expect(draftSupplierId("3823b964-8761-4b88-8dd1-0b665e087451"))
      .toBe("3823b964-8761-4b88-8dd1-0b665e087451");
  });

  it("…and it is a SHAPE test, not a truthiness test — the distinction is the whole guard", () => {
    // If someone "simplifies" it to `s ? s : null`, the sentinel becomes a payable identity.
    for (const truthyButNotAnId of [SENTINEL, "Hilton Baku", "manual", "0", " ", "null"]) {
      expect(`${truthyButNotAnId}: ${draftSupplierId(truthyButNotAnId)}`)
        .toBe(`${truthyButNotAnId}: null`);
    }
  });

  it("the cost sheet still routes its hotel supplier id through it", () => {
    expect(read("lib/reservation/draftCostRows.ts"))
      .toContain('supplier_id: draftSupplierId(st?.hotelId), category: "hotel",');
    expect(read("lib/reservation/draftCostRows.ts"))
      .toContain('return /^[0-9a-f-]{36}$/i.test(s) ? s : null;');
  });

  it("hold seeding still routes its supplier id through uuidOrNull, which is uuid-shaped", () => {
    const h = read("app/reservations/holdActions.ts");
    expect(h).toContain("supplier_id: uuidOrNull(st.hotelId), hotel_name: parseHotelName(st.hotelName),");
    expect(h, "uuidOrNull is a shape test").toContain("const isUuid = (s: string) => /^[0-9a-f-]{36}$/i.test(s);");
    expect(h).toContain('return s !== "" && isUuid(s) ? s : null;');
  });
});

describe("MANUAL-HOTEL-02 §3b — the two sentinel exclusions, by name", () => {
  it("route derivation excludes the sentinel BEFORE the supplier lookup", () => {
    const p = read("app/reservations/[id]/page.tsx");
    expect(p).toContain('.filter((id) => id && id !== "__manual__"))];');
    expect(p, "and the lookup it protects is still there")
      .toContain('await supabase.from("supplier").select("id, city").in("id", stayIds);');
    // Order matters: sanitised, THEN queried. A guard after the query protects nothing.
    expect(p.indexOf('id !== "__manual__"')).toBeLessThan(p.indexOf('.select("id, city").in("id", stayIds)'));
  });

  it("conversion excludes the sentinel from the demoted lead", () => {
    expect(read("lib/quote/hotelOptions.ts"))
      .toContain('...(typeof stay.hotelId === "string" && stay.hotelId && stay.hotelId !== "__manual__" ? { hotelId: stay.hotelId as string } : {}),');
  });
});

describe("MANUAL-HOTEL-02 §3c — the editor normalises before every pricing call", () => {
  const ui = () => read("app/quote/QuoteClient.tsx");

  it("the sentinel is one constant, declared once", () => {
    expect(ui()).toContain('const MANUAL = "__manual__";');
    expect((ui().match(/const MANUAL = /g) ?? []).length, "one declaration").toBe(1);
  });

  it("both apiStays mappings replace it with the documented empty-string shape", () => {
    expect((ui().match(/hotelId: s\.hotelId === MANUAL \? "" : s\.hotelId,/g) ?? []).length).toBe(1);
    expect((ui().match(/hotelId: st\.hotelId === MANUAL \? "" : st\.hotelId,/g) ?? []).length).toBe(1);
  });

  it("the range-derivation input drops manual stays entirely", () => {
    expect(ui()).toContain("() => stays.filter((s) => !s.useManual && s.hotelId && s.hotelId !== MANUAL)");
  });

  it("the duplicate-option warning is given undefined, never the sentinel, as an identity", () => {
    expect(ui()).toContain("findDuplicateOptions({ hotelId: s.hotelId === MANUAL ? undefined : s.hotelId, hotelName: s.hotelName, alts: s.alts })");
  });

  it("the loader still round-trips the empty shape back to the editor's Manual selection", () => {
    // This is why writer normalisation can be postponed without breaking old or new snapshots.
    expect(ui()).toContain("hotelId: s.hotelId || MANUAL");
  });
});

/* ═══════════════════════════════════════════════════════════════════════════════
   §4 · TRUTHINESS IS NOT PROOF — pinned at the CALLER boundary
   ═══════════════════════════════════════════════════════════════════════════════
   Three modules decide "is this a catalogue hotel?" with `if (!s.hotelId) continue` or
   `stay.hotelId ? …`. Every one of them is safe TODAY, and not one of them is safe by itself:
   they are safe because their only caller is the editor, which normalises first (§3c). Saying
   "these are fine" would be the lie this guard exists to prevent. What is pinned instead is
   the boundary — WHO may call them — so a server-side caller handing over raw snapshot stays
   fails here rather than in production. */

describe("MANUAL-HOTEL-02 §4 — the truthiness readers are fenced by their callers", () => {
  it("the sentinel really is truthy — the reason these readers cannot self-defend", () => {
    expect(Boolean(SENTINEL)).toBe(true);
    expect(Boolean("")).toBe(false);
    // So `if (!s.hotelId) continue` skips a `""` manual stay and KEEPS a `"__manual__" `one.
  });

  it("build.ts still decides by truthiness — recorded, not pretended away", () => {
    const b = read("lib/quote/build.ts");
    expect(b).toContain("const res = stay.hotelId");
    expect(b).toContain('hotelId: string;        // supplier id; "" = manual-only stay');
  });

  it("buildQuoteHotels is called ONLY from the editor, which normalises first", () => {
    const callers = ALL
      .filter((f) => /\bbuildQuoteHotels\s*\(/.test(codeOf(f)))
      .map(rel).sort();
    expect(callers, "a server-side caller would hand it raw snapshot stays")
      .toEqual(["app/quote/QuoteClient.tsx", "lib/quote/build.ts"]);
  });

  it("the pricing-range readers decide by truthiness, and have the same single caller", () => {
    expect(read("lib/pricing-range/buildDerivationInput.ts")).toContain("if (!s.hotelId) continue;");
    expect(read("lib/pricing-range/rangeHotelCost.ts")).toContain("if (!s.hotelId) continue;");
    const callers = ALL
      .filter((f) => /\bbuildItineraryHotelRates\s*\(/.test(codeOf(f)))
      .map(rel).sort();
    expect(callers).toEqual(["app/quote/QuoteClient.tsx", "lib/pricing-range/buildDerivationInput.ts"]);
  });

  it("findDuplicateOptions treats hotelId as an identity, and has the same single caller", () => {
    expect(read("lib/quote/hotelOptions.ts")).toContain("push(stay.hotelId, stay.hotelName);");
    const callers = ALL
      .filter((f) => /\bfindDuplicateOptions\s*\(/.test(codeOf(f)))
      .map(rel).sort();
    expect(callers).toEqual(["app/quote/QuoteClient.tsx", "lib/quote/hotelOptions.ts"]);
  });

  it("routeFromStays is only ever given a list its caller already filtered", () => {
    const callers = ALL
      .filter((f) => /\brouteFromStays\s*\(/.test(codeOf(f)))
      .map(rel).sort();
    expect(callers).toEqual(["app/reservations/[id]/page.tsx", "lib/reservation/header.ts"]);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════════
   §5 · SCOPE — this slice enforces, it does not change
   ═══════════════════════════════════════════════════════════════════════════════ */

describe("MANUAL-HOTEL-02 §5 — nothing was normalised, migrated or moved", () => {
  it("the writers still persist the editor's stays verbatim — postponed, on purpose", () => {
    const ui = read("app/quote/QuoteClient.tsx");
    expect(ui, "quotation save").toContain("startDate, market, stays, checkIns,");
    expect(ui, "template save").toContain("const snapshot = { startDate, market, stays, checkIns, lines, fx, leaders, tiers, overrides, saleCurrency,");
  });

  it("the persisted shape is unchanged: hotelId is still a plain string in the type", () => {
    expect(read("lib/quote/snapshot.ts")).toContain("hotelId: string; hotelName: string; nights: number; board: string;");
    expect(read("lib/quote/snapshot.ts")).toContain("hotelId: str(o.hotelId),");
  });

  it("no migration came with this slice", () => {
    // NIT-1 — rooted at this file, not at process.cwd(), so the guard cannot pass or fail on
    // where the runner happened to be started from.
    // NIT-2 — the exact count is gone. Pinning "82" made every future migration break a guard
    // that has nothing to say about migrations in general; what this slice actually claims is
    // that IT added none. The absence of 0083 says that, and the floor below keeps the check
    // from passing on a directory it failed to read.
    const files = readdirSync(join(APP_ROOT, "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    expect(files.length, "the migrations directory was really read").toBeGreaterThan(50);
    // 0083 has now arrived (HOTEL-RLS-01), which is exactly the case NIT-2 above anticipated: the
    // absence check becomes a REGISTER, so a legitimate migration passes and an unnamed one fails.
    expect(files.filter((f) => Number(f.slice(0, 4)) > 82).sort(), "this slice adds no migration").toEqual([
      "0083_hotel_catalogue_role_write.sql", // HOTEL-RLS-01 — hotel catalogue write RLS. NOT MANUAL-HOTEL-02.
      "0084_hotel_catalogue_audit.sql", // HOTEL-AUDIT-01 — hotel catalogue audit trail. NOT MANUAL-HOTEL-02.
    ]);
  });

  it("this guard is tests only — it ships no runtime module of its own", () => {
    const mine = ALL.filter((f) => /staySnapshotHotelId/i.test(rel(f)));
    expect(mine, "a guard that shipped runtime code would be a different slice").toEqual([]);
  });
});

/* ═══════════════════════════════════════════════════════════════════════════════
   §6 · REC-3 — THE READ-ONCE MEMO IS LIVE, AND IT IS ON THE WHOLE-TREE PATH
   ═══════════════════════════════════════════════════════════════════════════════
   REC-2 made this guard read the tree once instead of seven times, and shipped with nothing to
   stop the memo being removed, bypassed or reduced to decoration. The saving was visible only as
   elapsed time, and elapsed time is precisely what this file must never assert on: a clock-based
   pin would reintroduce the flake the slice existed to remove.

   So the pin measures STRUCTURE and COUNTS, never duration:
     1. the guard's own passes have already filled the memo before any test runs — a Map that is
        declared but never consulted is empty here, and that is the decorative case;
     2. a controlled cold pass reads each file exactly once, and a warm pass reads nothing;
     3. the source itself says there is exactly ONE read-and-strip site (the memo body) and that
        the seven whole-tree call sites go through `codeOf`, while the §1 existence probe still
        reaches the disk directly.
   Any one of those three fails if the memo is taken out or routed around. */

describe("MANUAL-HOTEL-02 §6 — the read-once memo is live on the whole-tree scan path", () => {
  it("the guard's OWN passes filled the memo — every scanned file, one disk read each", () => {
    // Nothing is cleared or primed here on purpose. By the time any test body runs, §1 has
    // already walked the whole of `ALL` through `codeOf` while building `touching`. A populated
    // cache is therefore evidence that the memo sits ON the scan path rather than beside it.
    expect(CODE_CACHE.size, "a declared-but-unused Map would be empty here").toBeGreaterThan(0);
    const missing = ALL.filter((f) => !CODE_CACHE.has(f)).map(rel);
    expect(missing, "every file the guard scans was read through the memo").toEqual([]);
    // One read per entry: nothing was fetched twice, and nothing was cached without being read.
    expect(CODE_READS, "misses equal entries — no file was read more than once").toBe(CODE_CACHE.size);
  });

  it("EXECUTED: a cold pass reads each file once; a second pass reads nothing and adds nothing", () => {
    // The same call the guard makes, over the same complete set, through the same code path.
    CODE_CACHE.clear();
    const beforeCold = CODE_READS;
    const cold = ALL.map((abs) => codeOf(abs));
    expect(CODE_CACHE.size, "exactly one entry per source file").toBe(ALL.length);
    expect(CODE_READS - beforeCold, "exactly one disk read per source file").toBe(ALL.length);

    const beforeWarm = CODE_READS;
    const warm = ALL.map((abs) => codeOf(abs));
    expect(CODE_READS - beforeWarm, "a warm pass touches the disk zero times").toBe(0);
    expect(CODE_CACHE.size, "…and adds no entries").toBe(ALL.length);
    expect(warm, "…while returning byte-identical text").toEqual(cold);

    // Non-vacuity: the memo hands back the real stripped source, not empty strings. Measured on
    // this head the 308 files strip to 1,823,105 bytes; the floor is deliberately well below it
    // so ordinary edits do not move it, while an empty or truncated cache fails instantly.
    expect(cold.length).toBe(ALL.length);
    expect(cold.join("").length, "the cached text is source, not a placeholder").toBeGreaterThan(1_000_000);
    expect(cold.filter((t) => t.length === 0), "no file cached as empty").toEqual([]);
    // Left warm, exactly as the rest of the file found it.
    expect(CODE_CACHE.size).toBe(ALL.length);
  });

  it("SOURCE: one read-and-strip site, seven memoised scan sites, and the probe still on disk", () => {
    // Needles are assembled from fragments so that this test's own text cannot satisfy — or
    // inflate — the counts it makes about the file it lives in.
    const READ_STRIP = "code(" + "readFileSync(";
    const SCAN_SITE = "codeOf" + "(f)";
    const self = code(readFileSync(join(SRC, "app", "staySnapshotHotelIdGuard.test.ts"), "utf8"));

    // TWO read-and-strip expressions exist in this file and both are named below: the memo body,
    // and this pin reading its OWN source. The second is not a whole-tree scan and its file is
    // excluded from `ALL` by the walk's `.test.` filter, so it cannot benefit from the memo and
    // must not be counted as a bypass. A THIRD would be a scan site that had slipped past it.
    const IN_MEMO = `const text = ${READ_STRIP}abs, "utf8"));`;
    const IN_SELF_PIN = `const self = ${READ_STRIP}join(SRC, "app", "staySnapshotHotelIdGuard.test.ts"), "utf8"));`;
    expect(self.split(READ_STRIP).length - 1,
      "only the memo body and this pin's own self-read may read-and-strip").toBe(2);
    expect(self, "…and the first of the two is the memo").toContain(IN_MEMO);
    expect(self, "…and the second is this pin reading itself").toContain(IN_SELF_PIN);
    expect(self.split(SCAN_SITE).length - 1,
      "the seven whole-tree passes all call the memo").toBe(7);
    expect(self, "…and the relative-path helper routes through it too")
      .toContain("const read = (f: string) => codeOf(join(SRC, f));");
    expect(self, "the memo actually stores what it read").toContain("CODE_CACHE.set(abs, text);");
    expect(self, "…and counts the miss, which is what §6 measures").toContain("CODE_READS += 1;");

    // The ONE deliberate exception. It must reach the disk: a memoised existence probe would keep
    // answering "present" for a file that had just been deleted.
    expect(self, "the §1 existence probe still touches the disk directly")
      .toContain('expect(() => readFileSync(join(SRC, file), "utf8"), `${file} is gone`).not.toThrow();');
    const PROBE_VIA_MEMO = "expect(() => " + "codeOf(";
    expect(self, "…and is not routed through the memo").not.toContain(PROBE_VIA_MEMO);

    // Nothing was quietly switched off to make any of this pass. Assembled from fragments for the
    // same reason as the needles above: written whole, this list would find itself.
    for (const suffix of ["skip(", "only(", "todo(", "fails(", "concurrent("]) {
      const marker = "." + suffix;
      expect(`this guard uses ${marker}: ${self.includes(marker)}`).toBe(`this guard uses ${marker}: false`);
    }
    const RETRY = "retry" + ":";
    expect(`this guard uses ${RETRY}: ${self.includes(RETRY)}`).toBe(`this guard uses ${RETRY}: false`);
  });
});
