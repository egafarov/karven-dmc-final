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
//   §1  an INVENTORY — every file that touches `hotelId` is named and classified, so a new
//       reader cannot appear unnoticed;
//   §2  a SINK SCAN — any file combining a supplier lookup with `hotelId` must carry a proof,
//       and no expression may pass a raw `…hotelId` into one;
//   §3  NAMED PINS — the five live normalisations, each pinned where it lives, plus the two
//       truthiness readers pinned at their CALLER boundary rather than pretended safe.
//
// This slice changes no behaviour: no writer normalisation, no data migration, no UI change.
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { draftSupplierId } from "../lib/reservation/draftCostRows";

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
const ALL = [join(SRC, "app"), join(SRC, "lib"), join(SRC, "components")]
  .flatMap((d) => walk(d));
const read = (f: string) => code(readFileSync(join(SRC, f), "utf8"));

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
  const touching = ALL.filter((f) => /\bhotelId\b/.test(code(readFileSync(f, "utf8")))).map(rel).sort();

  it("the scan is not vacuous — it walks real source and finds real readers", () => {
    expect(ALL.length, "app + lib + components were walked").toBeGreaterThan(200);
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
    const DANGER: Array<[string, RegExp]> = [
      ["supplier_id assigned straight from a hotelId", /supplier_id:\s*[^,\n}]*\bhotelId\b[^,\n}]*/g],
      ['.eq("id", …hotelId)', /\.eq\(\s*["']id["']\s*,\s*[^)]*\bhotelId\b[^)]*\)/g],
      ['.in("id", …hotelId…)', /\.in\(\s*["']id["']\s*,\s*[^)]*\bhotelId\b[^)]*\)/g],
    ];
    const offenders: string[] = [];
    for (const f of ALL) {
      const src = code(readFileSync(f, "utf8"));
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
      .filter((f) => /\bbuildQuoteHotels\s*\(/.test(code(readFileSync(f, "utf8"))))
      .map(rel).sort();
    expect(callers, "a server-side caller would hand it raw snapshot stays")
      .toEqual(["app/quote/QuoteClient.tsx", "lib/quote/build.ts"]);
  });

  it("the pricing-range readers decide by truthiness, and have the same single caller", () => {
    expect(read("lib/pricing-range/buildDerivationInput.ts")).toContain("if (!s.hotelId) continue;");
    expect(read("lib/pricing-range/rangeHotelCost.ts")).toContain("if (!s.hotelId) continue;");
    const callers = ALL
      .filter((f) => /\bbuildItineraryHotelRates\s*\(/.test(code(readFileSync(f, "utf8"))))
      .map(rel).sort();
    expect(callers).toEqual(["app/quote/QuoteClient.tsx", "lib/pricing-range/buildDerivationInput.ts"]);
  });

  it("findDuplicateOptions treats hotelId as an identity, and has the same single caller", () => {
    expect(read("lib/quote/hotelOptions.ts")).toContain("push(stay.hotelId, stay.hotelName);");
    const callers = ALL
      .filter((f) => /\bfindDuplicateOptions\s*\(/.test(code(readFileSync(f, "utf8"))))
      .map(rel).sort();
    expect(callers).toEqual(["app/quote/QuoteClient.tsx", "lib/quote/hotelOptions.ts"]);
  });

  it("routeFromStays is only ever given a list its caller already filtered", () => {
    const callers = ALL
      .filter((f) => /\brouteFromStays\s*\(/.test(code(readFileSync(f, "utf8"))))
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
    const files = readdirSync(join(process.cwd(), "supabase", "migrations")).filter((f) => f.endsWith(".sql"));
    expect(files.length, "82 migrations, no 0083").toBe(82);
    expect(files.filter((f) => f.includes("0083"))).toEqual([]);
  });

  it("this guard is tests only — it ships no runtime module of its own", () => {
    const mine = ALL.filter((f) => /staySnapshotHotelId/i.test(rel(f)));
    expect(mine, "a guard that shipped runtime code would be a different slice").toEqual([]);
  });
});
