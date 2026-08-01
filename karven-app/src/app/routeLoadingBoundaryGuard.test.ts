import { describe, it, expect } from "vitest";
import { readdirSync, statSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * NO ROUTE-LEVEL loading.tsx — and why the allowlist experiment was abandoned.
 *
 * A route-level `loading.tsx` makes Next.js wrap the route in a streamed Suspense boundary. On
 * this deployment that boundary does not complete on a direct fresh URL load: the server streams
 * the real page into a staging `<div hidden id="S:n">`, emits the `<template id="B:n">`
 * placeholder — and the matching `$RC(...)` completion call never fires. The operator is left on
 * the fallback while the finished page sits off-screen, and nothing in the route hydrates.
 *
 * Measured on production `6db29fa`, a build with NO root `src/app/loading.tsx`:
 *   /reservations  fallback on screen 143 s after navigation; real <main> (202 descendants, all
 *                  22 links) inside div[hidden] id="S:0"; 0/22 hydrated; window.$RC defined but
 *                  never called for B:0; zero console errors.
 *   /partners      identical shape (0/6 interactive, <main> with 72 descendants hidden) —
 *                  predicted before it was measured, never part of the original report.
 * PR #83 additionally added a ROOT loading.tsx and every other route went dead the same way
 * (/dashboard 0/23, /reports 0/18); PR #86 removed it and they recovered; PR #87 removed the
 * route-level ones and /reservations and /reservations/[id] recovered.
 *
 * ONE ROUTE WAS THEN RE-TRIED UNDER AN ALLOWLIST — reservations/[id] — and FAILED its preview
 * gate 3/3: React #418 fired every time, the real page was parked in <div hidden id="S:n"> with
 * 145 inputs / 69 buttons / 65 selects, on 2 of 3 attempts the only thing on screen was the
 * "Opening reservation…" fallback, and one screenshot froze for 30 s. The page sometimes
 * self-recovered, which is worse rather than better: an intermittent stall is the kind an
 * operator hits in front of a client and cannot reproduce for support.
 *
 * So the allowlist is closed and the ban is absolute again. Click feedback for the heavy
 * reservation-detail navigation is provided from the CLIENT instead — see OpeningIndicator.tsx,
 * which uses the router's own pending state and creates no boundary at all.
 *
 * If anyone reopens this: a route earns a `loading.tsx` only after a direct fresh load of that
 * route is PROVEN to hydrate — `__reactFiber$` counts on real elements, and no leftover
 * `<template id="B:n">` / `<div hidden id="S:n">` — not from a screenshot, and not from "it
 * worked when I tried it once".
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

  it("has not restored the reservation-detail boundary that failed its preview gate 3/3", () => {
    expect(collectLoadingFiles(APP_DIR)).not.toContain("reservations/[id]/loading.tsx");
  });

  it("keeps every other measured route free of a boundary", () => {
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
});

describe("reservation navigation click feedback (client-side, no boundary)", () => {
  const INDICATOR = join(APP_DIR, "reservations", "OpeningIndicator.tsx");
  const LIST = join(APP_DIR, "reservations", "ReservationsClient.tsx");

  it("ships an OpeningIndicator client component", () => {
    const src = readFileSync(INDICATOR, "utf8");
    expect(src).toMatch(/^"use client";/);
    expect(src).toMatch(/export default function OpeningIndicator/);
  });

  it("drives the feedback from the router's pending state, not from a Suspense boundary", () => {
    const src = readFileSync(INDICATOR, "utf8");
    expect(src).toMatch(/useLinkStatus/);
    expect(src).toMatch(/from "next\/link"/);
  });

  it("renders nothing at all when no navigation is pending — so a direct fresh load is untouched", () => {
    const src = readFileSync(INDICATOR, "utf8");
    expect(src).toMatch(/if \(!pending\) return null;/);
  });

  it("says one honest line and never draws a fake page skeleton", () => {
    const src = readFileSync(INDICATOR, "utf8");
    expect(src).toMatch(/Opening reservation/);
    // A skeleton is a block of empty placeholder shapes. The indicator has exactly one
    // spinner and one label; anything resembling a mocked-up page is the thing we banned.
    expect(src).not.toMatch(/\banimate-pulse\b/);
    expect(src).not.toMatch(/Array\.from\(\{\s*length/);
  });

  it("writes nothing and fires no request", () => {
    // Comments are stripped first: the file explains WHY router.push() was rejected, and that
    // prose must not be mistaken for the code doing it.
    const code = readFileSync(INDICATOR, "utf8")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    expect(code).not.toMatch(/\bfetch\(|createClient|useTransition\(|router\.(push|replace|refresh)|action=|onSubmit/);
  });

  it("is mounted inside the reservation row Link, so the feedback lands on the clicked row", () => {
    const src = readFileSync(LIST, "utf8");
    expect(src).toMatch(/import OpeningIndicator from "\.\/OpeningIndicator";/);
    expect(src).toMatch(/<Link href=\{`\/reservations\/\$\{r\.id\}`\}[\s\S]{0,240}<OpeningIndicator \/>[\s\S]{0,40}<\/Link>/);
  });

  it("keeps the row a real Link — middle-click and open-in-new-tab must survive", () => {
    const src = readFileSync(LIST, "utf8");
    // A router.push() button would have given feedback too, and taken every link affordance away.
    expect(src).toMatch(/<Link href=\{`\/reservations\/\$\{r\.id\}`\}/);
  });
});
