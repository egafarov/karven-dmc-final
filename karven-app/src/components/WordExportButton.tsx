"use client";

// Downloads a printable article as a Word-openable .doc (HTML payload with a Word MIME wrapper).
// Word opens HTML .doc files natively — gives a real editable document without a heavy converter.

export default function WordExportButton({ targetId, filename }: { targetId: string; filename: string }) {
  function download() {
    const el = document.getElementById(targetId);
    if (!el) return;
    const html =
      `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">` +
      `<head><meta charset="utf-8"><style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#1c2433} table{border-collapse:collapse} td,th{border:1px solid #ccc;padding:4px}</style></head>` +
      `<body>${el.innerHTML}</body></html>`;
    const blob = new Blob(["﻿", html], { type: "application/msword" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename.endsWith(".doc") ? filename : `${filename}.doc`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
  return (
    <button onClick={download} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-[#16a9c7]">
      Word ↓
    </button>
  );
}
