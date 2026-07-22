// Route-level loading skeleton (PR-C) — final itinerary document. Purely presentational.
export default function Loading() {
  return (
    <div className="mx-auto max-w-3xl animate-pulse px-4 py-8" aria-busy="true" aria-label="Loading document…">
      <div className="mb-2 h-6 w-40 rounded bg-slate-200" />
      <div className="mb-6 h-8 w-72 rounded bg-slate-200" />
      <div className="space-y-3">
        {Array.from({ length: 7 }).map((_, i) => (
          <div key={i} className="h-16 rounded-lg border border-slate-200 bg-slate-100" />
        ))}
      </div>
    </div>
  );
}
