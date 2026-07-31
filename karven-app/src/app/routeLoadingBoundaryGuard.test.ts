import { describe, it, expect } from "vitest";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * DIRECT-LOAD HYDRATION GUARD
 *
 * A route-level `loading.tsx` makes Next.js wrap that route in a streamed Suspense
 * boundary. On this deployment that boundary does NOT complete on a direct fresh URL
 * load: the server streams the real page into a staging `<div hidden id="S:0">`, emits
 * the `<template id="B:0">` placeholder — and the matching `$RC("B:0","S:0")` completion
 * call never fires. The user is left looking at the skeleton forever, the real markup
 * stays off-screen, and nothing in the route ever hydrates. Measured in production on
 * `6db29fa`: `/reservations` still showed the skeleton with 0/22 links hydrated and the
 * real <main> (202 descendants) parked inside the hidden div 143 s after navigation.
 * `/partners` reproduced it identically (0/6 interactive, <main> with 72 descendants
 * hidden) — an out-of-sample confirmation, that route was never part of the report.
 *
 * The reverse direction was demonstrated too: PR #83 added a ROOT `src/app/loading.tsx`
 * and every route immediately went dead on direct load (`/dashboard` 0/23, `/reports`
 * 0/18); PR #86 removed it and every route recovered (23/23, 18/18). Routes that never
 * had a `loading.tsx` — `/dashboard`, `/reports`, `/quotations`, `/login` — render in a
 * single buffered pass and have always worked.
 *
 * So: no `loading.tsx` anywhere under src/app until the streaming completion itself is
 * understood and fixed. Instant-skeleton feedback is not worth a page that never comes
 * alive. If you want to bring skeletons back, prove a direct fresh load of the route
 * hydrates first — count `__reactFiber$` keys on real elements, do not trust a screenshot.
 */

const APP_DIR = join(process.cwd(), "src", "app");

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

describe("route-level loading.tsx is forbidden (direct-load hydration)", () => {
  it("has no loading.tsx anywhere under src/app", () => {
    expect(collectLoadingFiles(APP_DIR)).toEqual([]);
  });

  it("has no ROOT loading.tsx — the PR #83 regression that killed every route", () => {
    expect(collectLoadingFiles(APP_DIR).filter((p) => !p.includes("/"))).toEqual([]);
  });

  it("has no loading.tsx on the routes the direct-load bug was measured on", () => {
    const measured = [
      "reservations/loading.tsx",
      "reservations/[id]/loading.tsx",
      "reservations/[id]/final-itinerary/loading.tsx",
      "reservations/[id]/rooming-list/loading.tsx",
      "partners/loading.tsx",
      "partners/[id]/loading.tsx",
    ];
    const present = collectLoadingFiles(APP_DIR);
    for (const route of measured) expect(present).not.toContain(route);
  });
});
