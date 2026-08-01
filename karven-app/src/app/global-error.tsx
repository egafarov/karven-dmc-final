"use client";

// GLOBAL ERROR BOUNDARY — the last net, for a failure in the ROOT LAYOUT itself.
//
// error.tsx (PR #89) catches failures in the route segments BELOW the root layout. It cannot
// catch a failure IN that layout, because it renders inside it. When the layout is the thing that
// broke, Next.js discards the whole tree and renders THIS file in its place — which is why it has
// to supply its own <html> and <body>. Nothing else in the app is mounted at that moment.
//
// FOUR RULES THIS FILE FOLLOWS.
//
// 1. INLINE STYLES, NOT CLASSES. The root layout is what imports globals.css, and the root layout
//    is precisely what failed — so Tailwind utilities may never have loaded. A recovery screen
//    styled with classes that do not exist is an unstyled wall of text at the worst possible
//    moment. Every rule here is inline and self-sufficient.
//
// 2. NOTHING TECHNICAL REACHES THE SCREEN. No message, no digest, no stack. Those go to the
//    browser console for whoever is debugging, and nowhere else.
//
// 3. IT DOES NOT PROMISE THE DATA IS SAFE. Same discipline as lib/ui/saveOutcome.ts and error.tsx:
//    a failed render tells us NOTHING about whether a save committed. "Nothing was lost" would be
//    a guess, and on a money screen the wrong guess puts a second cost line on a reservation.
//
// 4. IT IMPORTS ALMOST NOTHING. This runs when the application shell is already broken, so every
//    import is another thing that can take the recovery screen down with it. React only — no
//    design system, no next/link, no data, no cookies, no headers, no browser-only values read
//    during render. The escape is a real <a>: a full document load is the reliable way out when
//    the client router may itself be part of the problem.

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // The whole object, to the console only. The ONLY place the technical detail goes.
    console.error("KARVEN failed to start this page:", error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, backgroundColor: "#f8fafc", fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif" }}>
        <main style={{ minHeight: "100vh", padding: "24px" }}>
          <div style={{ maxWidth: "36rem", margin: "0 auto" }}>
            <div style={{ backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "16px", padding: "24px", boxShadow: "0 1px 2px rgba(15,23,42,0.06)" }}>
              <h1 style={{ margin: 0, fontSize: "20px", lineHeight: 1.3, fontWeight: 700, color: "#1b2c46" }}>
                KARVEN could not open
              </h1>

              <p style={{ marginTop: "12px", marginBottom: 0, fontSize: "14px", lineHeight: 1.6, color: "#334155" }}>
                Something went wrong before the page could be drawn. It is a fault in the system, not
                something you did.
              </p>

              {/* The honest half. A failed render says nothing about whether a save landed, so this
                  must not reassure; it must point at the check. Deliberately the same shape of
                  sentence as the unconfirmed-save wording elsewhere in the app. */}
              <p style={{ marginTop: "12px", marginBottom: 0, fontSize: "14px", lineHeight: 1.6, color: "#334155" }}>
                If you were saving something when this appeared, this message cannot tell you whether
                it was saved. Open the record again and look before you enter it a second time.
              </p>

              <div style={{ marginTop: "20px", display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center" }}>
                {/* Named for what it does to the OPERATOR'S SCREEN. "Try again" alone reads as
                    "retry my save", which is exactly the wrong thing to imply here. */}
                <button
                  type="button"
                  onClick={() => reset()}
                  style={{ appearance: "none", border: "none", cursor: "pointer", borderRadius: "8px", backgroundColor: "#16a9c7", color: "#ffffff", padding: "8px 16px", fontSize: "14px", fontWeight: 600, fontFamily: "inherit" }}
                >
                  Reload KARVEN
                </button>
                <a
                  href="/dashboard"
                  style={{ display: "inline-block", borderRadius: "8px", border: "1px solid #cbd5e1", backgroundColor: "#ffffff", color: "#0c6f84", padding: "8px 16px", fontSize: "14px", fontWeight: 600, textDecoration: "none" }}
                >
                  Go to the dashboard
                </a>
              </div>

              <p style={{ marginTop: "20px", marginBottom: 0, borderTop: "1px solid #f1f5f9", paddingTop: "16px", fontSize: "12px", lineHeight: 1.6, color: "#64748b" }}>
                If this keeps happening, tell your administrator what you were doing just before it
                appeared — that is the detail that finds the cause.
              </p>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
