// S3e-5 — ADVISORY rooming-vs-holds panel. Server-rendered, display only: no actions, no
// forms, no writes; it blocks no document and releases nothing. The classification lives in
// lib/reservation/roomingReconciliation.ts (pure, tested); this file only puts it on screen.
// Internal operations surface — the partner-facing rooming list document never shows holds.
// The page gates this panel to LIVE reservations (option / confirmed / in operation): a
// cancelled or archived tour must not read imperative advice about rooms.
import {
  type RoomingReconciliation, NO_ROOMING_TEXT, NO_HOLDS_TEXT,
} from "@/lib/reservation/roomingReconciliation";

const toneOf = (s: "enough" | "shortage" | "extra"): string =>
  s === "shortage" ? "text-amber-800" : s === "extra" ? "text-sky-700" : "text-emerald-700";
const dotOf = (s: "enough" | "shortage" | "extra"): string =>
  s === "shortage" ? "bg-amber-500" : s === "extra" ? "bg-sky-400" : "bg-emerald-500";

export default function RoomingHoldsAdvisory({ recon }: { recon: RoomingReconciliation }) {
  // Nothing on either side — a panel would be noise, so there is none.
  if (recon.overall === "nothing") return null;
  const caveats: string[] = [
    ...recon.unrecognised.map((u) => `${u.rooms} named room(s) typed “${u.type}” have no hold equivalent — cannot compare them.`),
    ...recon.unrecognisedHeld.map((u) => `${u.rooms} held room(s) typed “${u.type}” have no comparable type — cannot compare them.`),
    ...(recon.untypedRooms > 0 ? [`${recon.untypedRooms} named room(s) carry no room type — cannot compare them.`] : []),
    ...(recon.mixedTypeRooms > 0 ? [`${recon.mixedTypeRooms} room(s) have occupants with different room types — the document types them by the first occupant; check DBL vs DBL+EXB by hand.`] : []),
    ...(recon.unassignedTravelers > 0 ? [`${recon.unassignedTravelers} traveler(s) have no room yet and are not counted.`] : []),
    ...(recon.unnamedHoldRows >= 2 ? ["Several hold lines carry no hotel name — they are grouped together and may mix hotels."] : []),
  ];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wide text-[#1b2c46]">Rooming vs held rooms</h2>
        <span className="text-xs font-semibold text-slate-500">Advisory only — it blocks nothing and releases nothing; a person decides.</span>
      </div>
      <p className="mb-3 text-xs text-slate-500">
        The named rooming list against what each hotel still holds. The need is shown in full for
        every hotel — a group normally needs its rooms in each one — so read with care where a tour
        returns to the same hotel twice, or the group splits across hotels for the same night.
        On a shortage: ask the hotel, or adjust the rooming. On an extra: consider a partial
        release before the deadline. Nothing happens until a person acts.
      </p>

      {recon.overall === "no_rooming" && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">{NO_ROOMING_TEXT}</p>
      )}
      {recon.overall === "untyped" && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          The rooming list names {recon.totalNamedRooms} room(s), but none carry a comparable room type yet — type the rooms to compare them against the holds.
        </p>
      )}
      {recon.overall === "no_holds" && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          {NO_HOLDS_TEXT} {recon.totalNamedRooms > 0 ? `The rooming list names ${recon.totalNamedRooms} room(s).` : ""}
        </p>
      )}

      {(recon.overall === "compared" || recon.overall === "no_holds") && recon.hotels.length > 0 && (
        <div className="mt-3 grid gap-3 md:grid-cols-2">
          {recon.hotels.map((h) => (
            <div key={h.hotel} className="rounded-xl border border-slate-100 bg-slate-50/50 p-3">
              <div className="mb-1 text-sm font-semibold text-[#1b2c46]">{h.hotel}</div>
              <ul className="space-y-0.5">
                {h.lines.map((l) => (
                  <li key={l.roomType} className={`flex items-center gap-2 text-sm ${toneOf(l.status)}`}>
                    <span aria-hidden className={`inline-block h-1.5 w-1.5 rounded-full ${dotOf(l.status)}`} />
                    <span>{l.text}</span>
                  </li>
                ))}
              </ul>
              {h.requestedNote && <p className="mt-1 text-xs text-slate-500">{h.requestedNote}</p>}
            </div>
          ))}
        </div>
      )}

      {caveats.length > 0 && (
        <div className="mt-3 space-y-0.5">
          {caveats.map((c, i) => <p key={i} className="text-xs text-slate-500">{c}</p>)}
        </div>
      )}
    </section>
  );
}
