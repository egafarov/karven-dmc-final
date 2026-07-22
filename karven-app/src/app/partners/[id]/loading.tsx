// Route-level loading skeleton (PR-C) — partner detail. Purely presentational.
export default function Loading() {
  return (
    <div className="mx-auto max-w-5xl animate-pulse px-4 py-6" aria-busy="true" aria-label="Loading partner…">
      <div className="mb-4 h-7 w-56 rounded bg-slate-200" />
      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-40 rounded-xl border border-slate-200 bg-slate-100" />
        ))}
      </div>
    </div>
  );
}
