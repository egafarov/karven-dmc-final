// SLICE-01B1 — canonical page-shell rollout across the reference-catalogue pages.
// Source-pin (these client pages use hooks, so no react-dom/server render): each adopts the
// shared PageHeader (breadcrumb Dashboard -> section), drops its ad-hoc header strip, and
// keeps all actions/behaviour. Mirrors the SLICE-01A source-assertion convention.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const APP = resolve(HERE, "../../app");
const read = (rel: string) => readFileSync(resolve(APP, rel), "utf8");

const MIGRATED: ReadonlyArray<readonly [string, string, string]> = [
  ["partners", "partners/PartnersClient.tsx", "Partners"],
  ["restaurants", "restaurants/RestaurantsClient.tsx", "Restaurants"],
  ["guides", "guides/GuidesClient.tsx", "Guides"],
  ["landmarks", "landmarks/LandmarksClient.tsx", "Landmarks"],
  ["optionals", "optionals/OptionalsClient.tsx", "Optionals"],
  ["extra-services", "extra-services/ExtraServicesClient.tsx", "Extra services"],
];

describe("SLICE-01B1 — catalogue page-shell rollout", () => {
  for (const [name, rel, crumb] of MIGRATED) {
    describe(name, () => {
      const src = read(rel);
      it("imports the shared PageHeader", () => {
        expect(src).toContain('import PageHeader from "@/components/nav/PageHeader"');
      });
      it("renders a PageHeader with the Dashboard breadcrumb + its section crumb", () => {
        expect(src).toContain("<PageHeader");
        expect(src).toContain('{ label: "Dashboard", href: "/dashboard" }');
        expect(src).toContain(`{ label: "${crumb}" }`);
      });
      it("no longer renders an ad-hoc <h1> header (title moved into PageHeader)", () => {
        expect(src).not.toContain("<h1");
      });
      it("no longer renders a per-page karven-logo header", () => {
        expect(src).not.toContain("karven-logo");
      });
    });
  }

  it("the five swapped catalogues no longer import next/link (dead import removed)", () => {
    for (const rel of [
      "restaurants/RestaurantsClient.tsx", "guides/GuidesClient.tsx", "landmarks/LandmarksClient.tsx",
      "optionals/OptionalsClient.tsx", "extra-services/ExtraServicesClient.tsx",
    ]) {
      expect(read(rel).includes('import Link from "next/link"'), `${rel} still imports Link`).toBe(false);
    }
  });

  it("Partners keeps its next/link import (still used in the table)", () => {
    expect(read("partners/PartnersClient.tsx")).toContain('import Link from "next/link"');
  });
});
