// QUOTEMULTIRES-UI-02 — one linked reservation on the quotation pipeline: a real link to its own
// screen, and its real status.
//
// WHAT WAS WRONG. QUOTEMULTIRES-UI-01 made the pipeline show every reservation linked to a
// quotation, but each one was a bare emerald phrase. Emerald is this app's success colour, so a
// CANCELLED reservation — which must stay in the quotation's history — read as a live, successful
// booking, and there was no way to open it without going to /reservations and hunting the code.
//
// WHAT THIS IS. The code is now a link, in the same `text-[#0c6f84]` the reservation code wears
// on the cockpit, the reports table, the dashboard and the holds board. Colour on this row now
// means the STATUS, and the status is the cockpit's own pill, from the shared module. So a
// cancelled reservation is unmistakably red and says "Cancelled", and nothing else on the row is
// pretending to be a success.
//
// It is deliberately a plain <Link>: no click handler, no row-level click target, nothing that
// breaks ctrl/cmd-click, middle-click or "open in new tab". The only interactive element is the
// anchor itself, so there is no nested-interactive violation inside the table cell.
//
// It lives in its own file, free of server actions, so a test can RENDER it (react-dom/server,
// the repo's component-test convention) instead of reading assertions off a source string.
import Link from "next/link";
import {
  linkedReservationAccessibleName, linkedReservationHref, linkedReservationLabel,
  type LinkedReservation,
  // Relative, not "@/": this component is RENDERED by a test, and vitest resolves no alias.
} from "../../lib/quote/linkedReservations";
import { reservationBadgeClass, reservationStatusLabel } from "../../lib/reservation/statusBadge";

/** The house focus treatment (`app/error.tsx`, `RestaurantsClient`). `outline-none` is only ever
 *  safe next to a ring that replaces it. */
const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16a9c7] focus-visible:ring-offset-1";

export function LinkedReservationLink({ linked }: { linked: LinkedReservation }) {
  const href = linkedReservationHref(linked);
  const label = linkedReservationLabel(linked);
  return (
    // flex-wrap, not nowrap: at 360px the pill drops under the code instead of pushing the table
    // wider. The cell keeps its place in the existing overflow-x-auto container either way.
    //
    // pr-1 is the FOCUS RING's room, and it was measured, not guessed. This is the last column of
    // a table inside `overflow-x-auto`, which is a clipping box: at 768px and below a long code
    // reached within 1px of that box's right edge, and the 2px ring at 1px offset was cut off — a
    // keyboard user would have seen a sliver. Four pixels of padding is 1px more than the ring
    // needs, and it also stops the column touching the card edge.
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 pr-1">
      <span aria-hidden="true" className="text-xs text-slate-400">&rarr;</span>
      {href ? (
        <Link
          href={href}
          prefetch={false}
          aria-label={linkedReservationAccessibleName(linked)}
          className={`rounded break-words text-xs font-semibold text-[#0c6f84] hover:underline ${FOCUS}`}
        >
          {label}
        </Link>
      ) : (
        // No id, no destination. Shown, never linked — see `linkedReservationHref`.
        <span className="break-words text-xs font-semibold text-slate-600">{label}</span>
      )}
      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${reservationBadgeClass(linked.status)}`}>
        {reservationStatusLabel(linked.status)}
      </span>
    </span>
  );
}

export default LinkedReservationLink;
