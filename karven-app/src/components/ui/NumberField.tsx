"use client";
// Shared numeric input (alpha Repair Pack 1, backlog P0.3). Fixes the reported "overwrite /
// can't clear / stale leading digit" data-entry bug: the common `value={x ?? 0}` +
// `onChange={parseFloat(e.target.value) || 0}` pattern snaps an emptied field straight back to
// 0 (so you cannot delete the 0 to retype) and can leave a stale leading zero ("025"). NumberField
// keeps the raw text locally so the field can be emptied and retyped, emits a parsed number (or
// null) to the parent, and re-syncs from the parent ONLY when the value changed for a reason other
// than this field's own edit (a load / reset / another control) — never clobbering live typing.
import { useEffect, useRef, useState, type InputHTMLAttributes } from "react";
import { numberToText, parseNumberInput, normalizeNumberText } from "@/lib/ui/number";

type NumberFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> & {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  /** Blank settles to 0 (kept numeric) instead of null — for required numeric fields. */
  emptyAsZero?: boolean;
};

export default function NumberField({ value, onChange, emptyAsZero = false, onBlur, ...rest }: NumberFieldProps) {
  const [text, setText] = useState<string>(() => numberToText(value));
  const lastEmitted = useRef<number | null>(value == null || Number.isNaN(value) ? null : Number(value));

  useEffect(() => {
    const ext = value == null || Number.isNaN(value) ? null : Number(value);
    if (ext !== lastEmitted.current) {
      lastEmitted.current = ext;
      setText(numberToText(ext));
    }
  }, [value]);

  return (
    <input
      {...rest}
      type="number"
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        const raw = e.target.value;
        setText(raw);
        if (raw.trim() === "") {
          const next = emptyAsZero ? 0 : null;
          lastEmitted.current = next;
          onChange(next);
          return;
        }
        const n = parseNumberInput(raw, emptyAsZero);
        if (n !== null) { lastEmitted.current = n; onChange(n); }
      }}
      onBlur={(e) => {
        setText((t) => normalizeNumberText(t, emptyAsZero));
        onBlur?.(e);
      }}
    />
  );
}
