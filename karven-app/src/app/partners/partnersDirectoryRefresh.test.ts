// ALPHA-002 — the Partners directory must reflect a newly-created partner without a manual reload.
// Server side is already correct: createPartner() calls revalidatePath("/partners") and the list
// page is force-dynamic. This source-pins the client-side complement: after a successful
// createPartner, PartnersClient calls router.refresh() (dropping the stale /partners Router Cache
// entry) before navigating to the new partner. Mirrors the source-pin style of
// partnerPaymentVisibility.test.ts (these are large client components, so we pin the wiring).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const client = readFileSync(resolve(HERE, "PartnersClient.tsx"), "utf8");
const actions = readFileSync(resolve(HERE, "actions.ts"), "utf8");
const listPage = readFileSync(resolve(HERE, "page.tsx"), "utf8");

describe("Partners directory refreshes after creating a partner — ALPHA-002", () => {
  it("PartnersClient wires the App Router and refreshes after createPartner", () => {
    expect(client).toContain('from "next/navigation"');
    expect(client).toContain("const router = useRouter();");
    expect(client).toContain("router.refresh();");
  });

  it("router.refresh() runs after the create resolves and before the push to the new partner", () => {
    const createIdx = client.indexOf("await createPartner(");
    const refreshIdx = client.indexOf("router.refresh()");
    const pushIdx = client.indexOf("router.push(");
    expect(createIdx).toBeGreaterThan(-1);
    expect(refreshIdx).toBeGreaterThan(createIdx);
    expect(pushIdx).toBeGreaterThan(refreshIdx);
  });

  it("server side stays correct: action revalidates the list and the page is force-dynamic", () => {
    expect(actions).toContain('revalidatePath("/partners")');
    expect(listPage).toContain('export const dynamic = "force-dynamic"');
  });
});
