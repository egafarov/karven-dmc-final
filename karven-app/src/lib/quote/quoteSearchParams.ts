// CORE-2B B4 blocker fix — pure, prototype-safe parser for the /quote route search params.
//
// The B4 staging blocker: quote/page.tsx destructured `constructor` out of the awaited
// searchParams object. Because an ordinary object inherits Object.prototype.constructor, a
// request WITHOUT an own `constructor` param still yielded the truthy `Object` function — which
// tripped the mutual-exclusion guard for ?from/?template and entered the constructor branch for
// plain /quote, 404-ing the entire route.
//
// This module reads ONLY own properties, accepts a single non-empty string per origin, and never
// lets an inherited prototype property (constructor, toString, __proto__, …) act as a route
// parameter. Framework-free; unit-tested in quoteSearchParams.test.ts.

export type QuoteRouteParams =
  | {
      ok: true;
      from: string | null;
      template: string | null;
      constructorId: string | null;
      recalc: boolean;
    }
  | {
      ok: false;
      reason: "ambiguous_origin" | "invalid_value" | "legacy_constructor_param";
    };

type RawParams = Record<string, unknown>;

/** Own-property test that ignores the whole prototype chain (Object.prototype.constructor, …). */
function hasOwn(obj: RawParams, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

type OriginRead =
  | { kind: "absent" }
  | { kind: "value"; value: string }
  | { kind: "invalid" };

// An origin parameter (from / template / constructorId) is valid ONLY as a single, non-empty,
// non-whitespace string. Arrays / repeated values, numbers, objects and functions are rejected
// rather than guessed. The original (untrimmed) string is returned to preserve pre-fix behaviour.
function readOrigin(obj: RawParams, key: string): OriginRead {
  if (!hasOwn(obj, key)) return { kind: "absent" };
  const raw = obj[key];
  if (typeof raw !== "string") return { kind: "invalid" };
  if (raw.trim().length === 0) return { kind: "invalid" };
  return { kind: "value", value: raw };
}

/**
 * Prototype-safe parser for the /quote search params. Returns sanitized, mutually-exclusive
 * origin values, or an invalid result the page answers with notFound(). Never mutates its input.
 */
export function parseQuoteSearchParams(raw: unknown): QuoteRouteParams {
  const obj: RawParams = raw !== null && typeof raw === "object" ? (raw as RawParams) : {};

  // Legacy, intentionally-unsupported `?constructor=` URL. An OWN `constructor` property (even
  // empty) is rejected so stale B2/B3 links resolve to not-found instead of silently opening a
  // blank new quotation. Inherited Object.prototype.constructor is NOT own → correctly ignored.
  if (hasOwn(obj, "constructor")) {
    return { ok: false, reason: "legacy_constructor_param" };
  }

  const fromRead = readOrigin(obj, "from");
  const templateRead = readOrigin(obj, "template");
  const constructorRead = readOrigin(obj, "constructorId");

  if (fromRead.kind === "invalid" || templateRead.kind === "invalid" || constructorRead.kind === "invalid") {
    return { ok: false, reason: "invalid_value" };
  }

  const from = fromRead.kind === "value" ? fromRead.value : null;
  const template = templateRead.kind === "value" ? templateRead.value : null;
  const constructorId = constructorRead.kind === "value" ? constructorRead.value : null;

  // Origin modes are mutually exclusive (from > template > constructorId > new).
  if ([from, template, constructorId].filter((v) => v !== null).length > 1) {
    return { ok: false, reason: "ambiguous_origin" };
  }

  // recalc: preserve the exact pre-fix semantics — Boolean() of the own raw value (only
  // meaningful alongside a template; the page still gates it with `template && recalc`).
  const recalc = hasOwn(obj, "recalc") ? Boolean(obj["recalc"]) : false;

  return { ok: true, from, template, constructorId, recalc };
}
