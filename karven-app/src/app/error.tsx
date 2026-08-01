"use client";

// ROOT ERROR BOUNDARY — what an operator sees when a screen fails to render.
//
// Until now a client render failure produced a bare browser failure page: no heading, no wording,
// no way back except the address bar. To an operator mid-shift that reads as "the system is dead",
// which is both frightening and wrong — the usual cause is one screen, and the usual cure is
// pressing the button below.
//
// THREE RULES THIS FILE FOLLOWS.
//
// 1. NOTHING TECHNICAL REACHES THE SCREEN. No message, no digest, no stack. Those are written to
//    the browser console for whoever is debugging, and nowhere else. `error.message` in production
//    is a masked framework sentence anyway, and a digest on screen is a number an operator cannot
//    act on — it just makes a scary page scarier.
//
// 2. IT DOES NOT PROMISE THE DATA IS SAFE. This is the same discipline as lib/ui/saveOutcome.ts:
//    a render that failed tells us NOTHING about whether a save committed. "Don't worry, nothing
//    was lost" would be a guess, and on a money screen the wrong guess puts a second cost line on
//    a reservation. So the operator is told to go and check — the one instruction that is always
//    true and always safe.
//
// 3. IT IMPORTS ALMOST NOTHING. This component runs precisely when something else has already
//    broken, so every import is another thing that can take the recovery screen down with it. No
//    design-system helpers, no next/link, no data. React and plain markup only. The secondary way
//    out is a real <a>, not a router link, because a full document load is the more reliable escape
//    when the client router may itself be in a bad state.
//
// Scope note: this catches failures in the route segments below the root layout. A failure IN the
// root layout needs global-error.tsx, which is deliberately NOT part of this slice.

import { useEffect, useRef } from "react";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // The whole object, to the console only. This is the ONLY place the technical detail goes.
    console.error("KARVEN screen failed to render:", error);
  }, [error]);

  useEffect(() => {
    // Swapping the page for this one is invisible to a screen reader — no navigation happened and
    // the heading is not focused by default, so the user is left on a page that silently changed
    // under them. Moving focus to the heading makes it announce, and puts the keyboard user one
    // Tab away from the button rather than back at the top of the document.
    headingRef.current?.focus();
  }, []);

  return (
    <main className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-xl">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="text-xl font-bold text-[#1b2c46] outline-none focus-visible:ring-2 focus-visible:ring-[#16a9c7]"
          >
            This screen could not be opened
          </h1>

          <p className="mt-3 text-sm text-slate-700">
            Something went wrong while KARVEN was drawing this page. It is a fault in the system,
            not something you did — and it usually affects only this one screen.
          </p>

          {/* The honest half. A failed render says nothing about whether a save landed, so this
              must not reassure; it must point at the check. Same reasoning, and deliberately the
              same shape of sentence, as the unconfirmed-save wording elsewhere in the app. */}
          <p className="mt-3 text-sm text-slate-700">
            If you were saving something when this appeared, this message cannot tell you whether it
            was saved. Open the record again and look before you enter it a second time.
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {/* Primary action. Named for what it does to the OPERATOR's screen — "Try again" alone
                reads as "retry my save", which is exactly the wrong thing to imply here. */}
            <button
              type="button"
              onClick={() => reset()}
              className="rounded-lg bg-[#16a9c7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1391ab] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16a9c7] focus-visible:ring-offset-2"
            >
              Reload this screen
            </button>
            {/* A plain anchor on purpose: a full document load is the more reliable way out when
                the client router may be part of the problem. */}
            <a
              href="/dashboard"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-[#0c6f84] hover:border-[#16a9c7] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#16a9c7] focus-visible:ring-offset-2"
            >
              Go to the dashboard
            </a>
          </div>

          <p className="mt-5 border-t border-slate-100 pt-4 text-xs text-slate-500">
            If this keeps happening on the same screen, tell your administrator what you were doing
            just before it appeared — that is the detail that finds the cause.
          </p>
        </div>
      </div>
    </main>
  );
}
