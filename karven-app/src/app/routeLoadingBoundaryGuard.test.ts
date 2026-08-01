import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * ROUTE LOADING BOUNDARY ALLOWLIST
 *
 * A route-level `loading.tsx` makes Next.js wrap that route in a streamed Suspense boundary.
 * On this deployment such a boundary has been observed NOT to complete on a direct fresh URL
 * load: the server streams the real page into a staging `<div hidden id="S:0">`, emits the
 * `<template id="B:0">` placeholder — and the matching `$RC("B:0","S:0")` completion call
 * never fires. The operator is left on the fallback, the real markup stays off-screen, and
 * nothing in the route ever hydrates.
 *
 * Measured on production `6db29fa` — a build that had NO root `src/app/loading.tsx`:
 *   /reservations  143 s after navigation: fallback on screen, real <main> (202 descendants,
 *                  all 22 links) parked inside div[hidden] id="S:0", 0/22 hydrated,
 *                  window.$RC defined but never called for B:0, zero console errors.
 *   /partners      identical shape (0/6 interactive, <main> with 72 descendants hidden) —
 *                  predicted before it was measured, never part of the original report.
 * Both routes carried only their OWN route-level loading.tsx. So a route-level boundary is
 * sufficient on its own to produce the failure; the root loading.tsx PR #83 added was an
 * amplifier that spread the same failure to every other route (/dashboard 0/23, /reports
 * 0/18), not the sole cause. PR #86 removed it and those routes recovered; PR #87 removed
 * the route-level ones and /reservations and /reservations/[id] recovered.
 *
 * Therefore: allowlist, not a blanket ban. A route gets a `loading.tsx` only after a direct
 * fresh load of that route has been PROVEN to hydrate — by counting `__reactFiber$` keys on
 * real elements and confirming no leftover `<template id="B:n">` / `<div hidden id="S:n">`,
 * not by looking at a screenshot. Adding an entry below without that proof is how the
 * operator ends up staring at a page that never arrives.
 *
 * The ROOT `src/app/loading.tsx` is never allowlisted. It is the one file that took the whole
 * application down at once.
 */

const APP_DIR = join(process.cwd(), "src", "app");

/** Routes proven safe to carry a route-level loading boundary. Paths are relative to src/app. */
const ALLOWED_LOADING_FILES = ["reservations/[id]/loading.tsx"];

function collectLoadingFiles(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      collectLoadingFiles(full, found);
    } else if (/^loading\.(tsx|ts|jsx|js)$/.test(entry)) {
      found.push(full.slice(APP_DIR.length + 1).replace(/\\/g, "/"));
    }
  }
  return found;
}

describe("route-level loading.tsx allowlist (direct-load hydration)", () => {
  it("has no ROOT loading.tsx — the PR #83 regression that killed every route", () => {
    expect(collectLoadingFiles(APP_DIR).filter((p) => !p.includes("/"))).toEqual([]);
  });

  it("carries no loading.tsx outside the allowlist", () => {
    const present = collectLoadingFiles(APP_DIR);
    expect(present.filter((p) => !ALLOWED_LOADING_FILES.includes(p))).toEqual([]);
  });

  it("keeps the routes whose direct-load failure was measured free of a boundary", () => {
    const measured = [
      "reservations/loading.tsx",
      "reservations/[id]/final-itinerary/loading.tsx",
      "reservations/[id]/rooming-list/loading.tsx",
      "partners/loading.tsx",
      "partners/[id]/loading.tsx",
    ];
    const present = collectLoadingFiles(APP_DIR);
    for (const route of measured) expect(present).not.toContain(route);
  });

  it("allowlists reservation detail, and only reservation detail", () => {
    expect(ALLOWED_LOADING_FILES).toEqual(["reservations/[id]/loading.tsx"]);
    expect(collectLoadingFiles(APP_DIR)).toEqual(["reservations/[id]/loading.tsx"]);
  });

  it("keeps the reservation-detail fallback presentational — no client directive, no data", () => {
    // A fallback that itself suspends, reads request state or ships client JS is a second
    // failure surface inside the very boundary we are trying to prove safe.
    const file = join(APP_DIR, "reservations", "[id]", "loading.tsx");
    const src = readFileSync(file, "utf8");
    expect(src).not.toMatch(/["']use client["']/);
    expect(src).not.toMatch(/\buseState\b|\buseEffect\b|\bcookies\(|\bheaders\(|\bcreateClient\b/);
    expect(src).toMatch(/aria-busy="true"/);
  });
});
