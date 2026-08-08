import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { buildTours, type NormQuote, type TourRow } from "@/lib/library/tours";
import { canUsePartnerCatalogue } from "@/lib/partner/catalogueAccess";
import LibraryClient from "./LibraryClient";

export const dynamic = "force-dynamic";

type Snap = {
  nights?: number; saleCurrency?: string; savedAt?: string;
  stays?: { board?: string }[];
  results?: { sell?: number }[];
  optionals?: unknown[];
  countries?: string[]; halalFriendly?: boolean;
};

const nightsOf = (s: Snap): number => Number(s?.nights) || (Array.isArray(s?.stays) ? 0 : 0);
const fromPpOf = (s: Snap): number | null => {
  const r = s?.results; return Array.isArray(r) && r.length ? Math.min(...r.map((x) => Number(x.sell) || Infinity)) : null;
};
const mealOf = (s: Snap): string => {
  const boards = (s?.stays ?? []).map((x) => String(x?.board ?? "")).filter((b) => b && b !== "any");
  if (!boards.length) return "";
  // dominant board
  const count: Record<string, number> = {};
  for (const b of boards) count[b] = (count[b] ?? 0) + 1;
  return Object.entries(count).sort((a, b) => b[1] - a[1])[0][0];
};
const hasOptOf = (s: Snap): boolean => Array.isArray(s?.optionals) && s.optionals.length > 0;

export default async function LibraryPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // PCL-01 — the catalogue read is skipped for roles that may not browse it. Nothing is lost
  // that this page needed: the partner column already falls back to `q.partner_name`, the
  // snapshot taken when the quotation was saved. The live read exists only so a RENAMED partner
  // shows its current name, and a role without catalogue access is not the audience for that.
  const { data: prof } = await supabase.from("profile").select("role").eq("id", user.id).single();
  const catalogue = canUsePartnerCatalogue((prof?.role as string) ?? "regular");

  const [{ data: quotes }, { data: partners }, { data: templates }] = await Promise.all([
    supabase.from("quotation")
      .select("id, parent_quotation_id, version, title, status, partner_id, partner_name, countries, halal_friendly, template_id, snapshot, created_at, created_by")
      .order("created_at", { ascending: false }),
    catalogue
      ? supabase.from("partner").select("id, name") // S1/LEG-001: source market removed
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    supabase.from("program_template").select("id, name, market, countries, halal_friendly, version, snapshot, updated_at"),
  ]);

  const partnerMap = new Map((partners ?? []).map((p) => [p.id as string, p.name as string]));
  const tplMap = new Map((templates ?? []).map((t) => [t.id as string, t]));

  const norm: NormQuote[] = (quotes ?? []).map((q) => {
    const snap = (q.snapshot ?? {}) as Snap;
    const tplId = q.template_id as string | null;
    const tpl = tplId ? tplMap.get(tplId) : undefined;
    const root = tplId ? `tpl:${tplId}` : `q:${(q.parent_quotation_id as string | null) ?? q.id}`;
    const pInfo = q.partner_id ? partnerMap.get(q.partner_id as string) : undefined;
    const countries = ((q.countries as string[] | null)?.length ? (q.countries as string[]) : (tpl?.countries as string[] | null)) ?? [];
    return {
      id: q.id as string,
      root,
      tourName: (tpl?.name as string | undefined) ?? (q.title as string) ?? "Untitled tour",
      title: (q.title as string) ?? "Untitled",
      status: (q.status as string) ?? "draft",
      partner: pInfo ?? (q.partner_name as string | null) ?? null,
      version: Number(q.version) || 1,
      countries,
      halal: Boolean(q.halal_friendly) || Boolean(tpl?.halal_friendly),
      nights: nightsOf(snap),
      meal: mealOf(snap),
      fromPp: fromPpOf(snap),
      hasOpt: hasOptOf(snap),
      savedAt: (snap?.savedAt as string | undefined) ?? null,
      createdAt: q.created_at as string,
      createdBy: (q.created_by as string | null) ?? null,
    };
  });

  const now = new Date();
  const rows: TourRow[] = buildTours(norm, now);

  // seed template-only tours (a calculated tour that hasn't been sent to a partner yet)
  const present = new Set(rows.map((r) => r.key));
  for (const t of templates ?? []) {
    const key = `tpl:${t.id}`;
    if (present.has(key)) continue;
    const snap = (t.snapshot ?? {}) as Snap;
    const countries = (t.countries as string[] | null) ?? [];
    const halal = Boolean(t.halal_friendly);
    const nights = nightsOf(snap);
    const hasOpt = hasOptOf(snap);
    const savedAt = (snap?.savedAt as string | undefined) ?? (t.updated_at as string);
    const tags: string[] = [];
    if (countries.length >= 2) tags.push("Multi-country");
    if (nights > 0 && nights <= 4) tags.push("Short");
    if (halal) tags.push("Halal");
    if (hasOpt) tags.push("Optionals");
    rows.push({
      key, name: t.name as string, countries, halal, nights, meal: mealOf(snap),
      fromPp: fromPpOf(snap), status: "Draft",
      freshness: now.getTime() - Date.parse(savedAt) > 30 * 86400000 ? "old" : "cur",
      sendCount: 0, partnerCount: 0, versionCount: Number(t.version) || 1,
      hasOpt, updatedAt: t.updated_at as string, tags, sends: [],
    });
  }
  rows.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

  // map tour key → a representative id so "Use / Recalculate / Open" can route
  const routeMap: Record<string, { kind: "template" | "quote"; id: string }> = {};
  for (const r of rows) {
    if (r.key.startsWith("tpl:")) routeMap[r.key] = { kind: "template", id: r.key.slice(4) };
    else {
      // newest quotation in the group
      const newest = norm.filter((nq) => nq.root === r.key).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
      if (newest) routeMap[r.key] = { kind: "quote", id: newest.id };
    }
  }

  return <LibraryClient rows={rows} routeMap={routeMap} />;
}
