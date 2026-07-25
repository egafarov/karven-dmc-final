"use client";

// Spec Pack S2 — shared controlled country picker for the catalogs.
// Native <select> for robustness + built-in type-ahead + accessibility. Value is the
// CONTROLLED alpha-2 code (or "" for not-set). A small "Region" optgroup surfaces the
// DMC's common countries first — this is CONVENIENCE ORDERING ONLY; the full ISO list is
// always present below it, so any current/future country (TR, Central Asia, …) is
// selectable. Never hardcode the operating region as a restriction.
import { COUNTRIES } from "@/lib/geo/countries";
import { inp } from "@/components/ui";

const PRIORITY = ["AZ", "GE", "TR"] as const; // convenience only — NOT an allow-list
const BY_NAME = [...COUNTRIES].sort((a, b) => a.name.localeCompare(b.name, "en"));
const REGION = PRIORITY.map((code) => BY_NAME.find((c) => c.code === code)).filter((c): c is (typeof BY_NAME)[number] => !!c);
const REST = BY_NAME.filter((c) => !PRIORITY.includes(c.code as (typeof PRIORITY)[number]));

export default function CountrySelect({
  value,
  onChange,
  id,
  className,
  "aria-label": ariaLabel,
  blankLabel = "— (not set)",
}: {
  value: string | null | undefined;
  onChange: (code: string | null) => void;
  id?: string;
  className?: string;
  "aria-label"?: string;
  blankLabel?: string;
}) {
  const v = (value ?? "").toUpperCase();
  return (
    <select
      id={id}
      aria-label={ariaLabel}
      value={v}
      onChange={(e) => onChange(e.target.value ? e.target.value : null)}
      className={className ?? inp + " w-full"}
    >
      <option value="">{blankLabel}</option>
      <optgroup label="Region">
        {REGION.map((c) => (
          <option key={c.code} value={c.code}>{c.name}</option>
        ))}
      </optgroup>
      <optgroup label="All countries">
        {REST.map((c) => (
          <option key={c.code} value={c.code}>{c.name}</option>
        ))}
      </optgroup>
    </select>
  );
}
