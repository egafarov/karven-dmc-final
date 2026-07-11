// CORE-2B B3 — pure UI helpers for Constructor-origin indication in the Quote Builder. PURE
// (no React / Next / Supabase / DB / server). Centralises the lineage-free origin COPY and the
// import route so the Constructor list, the Constructor builder, and the Quote Builder all render
// identical, ID-free text and link the same way. Tested in constructorOriginUi.test.ts.

export type QuoteLoadKind = "constructor" | "version" | "template" | undefined;

export interface ConstructorOriginInput {
  kind: QuoteLoadKind;              // Loaded.kind
  title?: string | null;           // Loaded.title (draft name) - used ONLY for the initial import
  persistedSource?: string | null; // snapshot.tourDuration.source on a saved/version load
}

export interface ConstructorOriginUi {
  label: string;
  description: string | null;
}

const IMPORT_DESCRIPTION =
  "Independent quotation draft — changes here do not affect the Constructor draft.";

/**
 * Origin UI for the Quote Builder header, or null when there is nothing to show:
 *   - initial import (kind "constructor")         -> "Imported from Constructor: <title>" + description
 *   - saved version with persisted "constructor"  -> generic "Constructor origin" (no title, no lineage)
 *   - manual / template / legacy / new / other    -> null
 * Never exposes a Constructor ID and never claims a live link.
 */
export function constructorOriginUi(input: ConstructorOriginInput): ConstructorOriginUi | null {
  if (input.kind === "constructor") {
    const title = (input.title ?? "").trim();
    return {
      label: title ? `Imported from Constructor: ${title}` : "Imported from Constructor",
      description: IMPORT_DESCRIPTION,
    };
  }
  if (input.kind === "version" && input.persistedSource === "constructor") {
    return { label: "Constructor origin", description: null };
  }
  return null;
}

/**
 * The safe same-tab import route for a persisted Constructor draft (id is URL-encoded).
 * CORE-2B B4 fix: canonical param is `constructorId` — NEVER `constructor`, which collides with
 * Object.prototype.constructor when destructured from Next's searchParams and 404s the route.
 */
export function constructorQuoteHref(id: string): string {
  return `/quote?constructorId=${encodeURIComponent(id ?? "")}`;
}
