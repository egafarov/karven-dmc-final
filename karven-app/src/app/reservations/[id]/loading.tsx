// Route-level loading skeleton (PR-C) — instant feedback while the server renders the heavy,
// force-dynamic reservation detail. Purely presentational: no data, no business logic.
export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl animate-pulse px-4 py-6" aria-busy="true" aria-label="Loading reservation…">
      <div className="mb-4 h-7 w-64 rounded bg-slate-200" />
      <div className="mb-6 flex flex-wrap gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-8 w-24 rounded bg-slate-200" />
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-28 rounded-xl border border-slate-200 bg-slate-100" />
        ))}
      </div>
      <div className="mt-6 h-64 rounded-xl border border-slate-200 bg-slate-100" />
    </div>
  );
}
