// Route-level loading skeleton (PR-C) — reservations list. Purely presentational.
export default function Loading() {
  return (
    <div className="mx-auto max-w-6xl animate-pulse px-4 py-6" aria-busy="true" aria-label="Loading reservations…">
      <div className="mb-4 h-7 w-48 rounded bg-slate-200" />
      <div className="mb-4 h-10 w-full rounded bg-slate-100" />
      <div className="space-y-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-14 rounded-lg border border-slate-200 bg-slate-100" />
        ))}
      </div>
    </div>
  );
}
