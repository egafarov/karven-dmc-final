// Route-level loading skeleton (PR-C) — rooming list document. Purely presentational.
export default function Loading() {
  return (
    <div className="mx-auto max-w-3xl animate-pulse px-4 py-8" aria-busy="true" aria-label="Loading rooming list…">
      <div className="mb-2 h-6 w-40 rounded bg-slate-200" />
      <div className="mb-6 h-8 w-64 rounded bg-slate-200" />
      <div className="space-y-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-12 rounded-lg border border-slate-200 bg-slate-100" />
        ))}
      </div>
    </div>
  );
}
