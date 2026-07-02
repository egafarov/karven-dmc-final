"use client";

// Downloads a server-serialized CSV string (already role-gated + BOM-prefixed).
// No computation happens here — the CSV arrives ready from the server component,
// mirroring the Blob-download pattern of WordExportButton.

export default function ReportExportButton({ csv, filename, label, disabled, disabledHint }: {
  csv: string;
  filename: string;
  label: string;
  disabled?: boolean;
  disabledHint?: string;
}) {
  function download() {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
  return (
    <button
      onClick={download}
      disabled={disabled}
      title={disabled ? (disabledHint ?? "No data in this period") : undefined}
      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-slate-300"
    >
      {label}
    </button>
  );
}
