// ROLE-NAV-OFFICES-01 — the authored refusal panel for /offices.
//
// A refusal screen is still a screen: it says what the reader CAN do, names who to ask, and gives
// them a way out of the dead end. It never says "forbidden", never names a policy, a table or a
// role check, and never renders an office row — the page returns this INSTEAD of loading the
// offices, so there is nothing here to leak.
//
// Modelled deliberately on TeamDenied and CatalogueDenied: three refusals that look and read the
// same are one thing an operator has to learn, not three.
import Link from "next/link";
import { OFFICE_SECTION_DENIED, OFFICE_SECTION_DENIED_TITLE } from "@/lib/office/manageAccess";

export default function OfficesDenied() {
  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-2xl">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5">
                <path fillRule="evenodd" d="M10 1a4 4 0 00-4 4v2H5.5A1.5 1.5 0 004 8.5v8A1.5 1.5 0 005.5 18h9a1.5 1.5 0 001.5-1.5v-8A1.5 1.5 0 0014.5 7H14V5a4 4 0 00-4-4zm2.5 6V5a2.5 2.5 0 10-5 0v2h5z" clipRule="evenodd" />
              </svg>
            </span>
            <div>
              <h1 className="text-lg font-bold text-[#1b2c46]">{OFFICE_SECTION_DENIED_TITLE}</h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{OFFICE_SECTION_DENIED}</p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Link href="/dashboard" className="rounded-lg bg-[#16a9c7] px-3 py-2 text-sm font-semibold text-white hover:bg-[#1391ab]">Back to dashboard</Link>
                <Link href="/reservations" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">Reservations</Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
