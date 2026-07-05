/**
 * F6.1 — hidden QA harness DETAIL page: the ONLY place the F5 UI is wired.
 * Layers before ANY data access: hard production-ref block + QA_HARNESS=on →
 * notFound(). Loaders use the USER-SESSION RLS client only (no service role,
 * no bypass): contributions the persona may not see simply don't load, and
 * every action stays gated by the F4 guards + 0059 DB machine.
 * NO money fields are selected anywhere on this page.
 */
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { qaHarnessAllowed } from "../../harnessGuard";
import { ConnectedOwnerContributionsFlow } from "@/components/itinerary-contributions/OwnerContributionsFlow.connected";
import { ConnectedParticipantContributionEditor } from "@/components/itinerary-contributions/ParticipantContributionEditor.connected";
import { ConnectedItineraryReadviewPanel } from "@/components/itinerary-contributions/ItineraryReadviewPanel.connected";
import { ContributionReadinessWidget } from "@/components/itinerary-contributions/ContributionReadinessWidget";
import { ContributionWarnBanner } from "@/components/itinerary-contributions/ContributionWarnBanner";
import type { OwnerFlowItem } from "@/components/itinerary-contributions/OwnerContributionsFlow";
import type { ContributionStage, ContributionStatus } from "@/lib/itinerary/contributionTypes";

export const dynamic = "force-dynamic";

const fmt = (ts: string | null | undefined): string | null => (ts ? String(ts).slice(0, 16).replace("T", " ") : null);

export default async function QaItineraryCollabDetail({
  params,
}: { params: Promise<{ objectType: string; objectId: string }> }) {
  if (!qaHarnessAllowed({
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    qaFlag: process.env.QA_HARNESS,
  })) notFound();

  const { objectType, objectId } = await params;
  if (objectType !== "quotation" && objectType !== "reservation") notFound();

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: profile }, { data: offices }, { data: contributions }] = await Promise.all([
    supabase.from("profile").select("office_id").eq("id", user.id).single(),
    supabase.from("office").select("id, name"),
    supabase.from("itinerary_contribution")
      .select("id, object_type, object_id, stage, office_id, status, days, note, returned_reason, requested_at, ready_at, approved_at, updated_at")
      .eq("object_type", objectType).eq("object_id", objectId)
      .order("requested_at", { ascending: true }),
  ]);

  const officeLabel = new Map((offices ?? []).map((o) => [o.id as string, o.name as string]));
  const officeLabels = Object.fromEntries(officeLabel);
  const myOfficeId = (profile?.office_id as string) ?? "";

  const rows: OwnerFlowItem[] = (contributions ?? []).map((c) => ({
    id: c.id as string,
    officeLabel: officeLabel.get(c.office_id as string) ?? (c.office_id as string),
    stage: c.stage as ContributionStage,
    status: c.status as ContributionStatus,
    note: (c.note as string) ?? null,
    returnedReason: (c.returned_reason as string) ?? null,
    requestedAt: fmt(c.requested_at as string), readyAt: fmt(c.ready_at as string), approvedAt: fmt(c.approved_at as string),
    days: c.days,
    updatedAt: c.updated_at as string,
  }));
  const statuses = rows.map((r) => r.status);
  const myRows = (contributions ?? []).filter((c) => c.office_id === myOfficeId);
  const allowedStages: ContributionStage[] = objectType === "quotation" ? ["sales"] : ["sales", "final"];

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-6">
      <p className="rounded border-2 border-red-500 bg-red-50 px-4 py-2 text-sm font-bold text-red-700">
        STAGING QA ONLY — {objectType} {objectId}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] uppercase tracking-wide text-slate-400">Readiness:</span>
        <ContributionReadinessWidget
          items={rows.map((r) => ({ officeLabel: r.officeLabel, status: r.status }))} />
      </div>
      <ContributionWarnBanner stage="sales" statuses={statuses.length ? statuses : []} />
      {objectType === "reservation" ? <ContributionWarnBanner stage="final" statuses={statuses} /> : null}

      <ConnectedOwnerContributionsFlow
        objectType={objectType} objectId={objectId}
        offices={(offices ?? []).filter((o) => o.id !== myOfficeId).map((o) => ({ id: o.id as string, label: o.name as string }))}
        allowedStages={allowedStages}
        contributions={rows}
      />

      {myRows.map((c) => (
        <ConnectedParticipantContributionEditor
          key={c.id as string}
          contributionId={c.id as string}
          objectLabel={`${objectType} · my part (${officeLabel.get(c.office_id as string) ?? "office"})`}
          stage={c.stage as ContributionStage}
          status={c.status as ContributionStatus}
          returnedReason={(c.returned_reason as string) ?? null}
          note={(c.note as string) ?? null}
          days={c.days}
          updatedAt={c.updated_at as string}
        />
      ))}

      <ConnectedItineraryReadviewPanel
        objectType={objectType} objectId={objectId} officeLabels={officeLabels} />
    </main>
  );
}
