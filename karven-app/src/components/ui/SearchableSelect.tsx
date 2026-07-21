"use client";
// S1 / LEG-001 — minimal dependency-free searchable single-select (ARIA combobox).
// Controlled by VALUE (an opaque code); the consumer supplies ranked `search(query)`
// results and an optional `browse()` list for the empty query. Free text can never be
// "saved" — only picking an option calls onChange, so uncontrolled variants are
// impossible by construction. Keyboard: ArrowUp/Down, Enter, Escape; mouse: click.
// Small popover, full-width on mobile (375px), consistent with the kv design tokens.
import { useId, useRef, useState } from "react";
import { inp } from "@/components/ui";

export interface SearchOption { value: string; label: string; hint?: string }

export default function SearchableSelect(props: {
  value: string | null;
  selectedLabel: string;
  onChange: (value: string | null) => void;
  search: (query: string) => SearchOption[];
  browse?: () => SearchOption[];
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  ariaLabel: string;
  className?: string;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const options = open ? (query.trim() ? props.search(query) : (props.browse?.() ?? props.search(""))) : [];
  const clampedActive = options.length ? Math.min(active, options.length - 1) : 0;

  function openWith(q: string) { setQuery(q); setActive(0); setOpen(true); }
  function pick(v: string) { props.onChange(v); setOpen(false); setQuery(""); }
  function close() { setOpen(false); setQuery(""); }

  return (
    <div ref={rootRef} className={"relative " + (props.className ?? "")}
      onBlur={(e) => { if (!rootRef.current?.contains(e.relatedTarget as Node)) close(); }}>
      <div className="flex items-center gap-1">
        <input
          role="combobox" aria-expanded={open} aria-controls={listId} aria-label={props.ariaLabel}
          aria-autocomplete="list"
          aria-activedescendant={open && options.length ? `${listId}-${clampedActive}` : undefined}
          value={open ? query : props.selectedLabel}
          placeholder={props.placeholder ?? "Search…"}
          disabled={props.disabled}
          onFocus={() => openWith("")}
          onChange={(e) => openWith(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") { e.preventDefault(); close(); return; }
            if (!open && (e.key === "ArrowDown" || e.key === "Enter")) { e.preventDefault(); openWith(""); return; }
            if (!options.length) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, options.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
            else if (e.key === "Enter") { e.preventDefault(); pick(options[clampedActive].value); }
          }}
          className={inp + " w-full"}
        />
        {props.clearable && props.value && !props.disabled && (
          <button type="button" aria-label={`Clear ${props.ariaLabel}`} onMouseDown={(e) => e.preventDefault()}
            onClick={() => { props.onChange(null); close(); }}
            className="rounded px-1.5 py-0.5 text-xs font-bold text-slate-400 hover:text-red-600">✕</button>
        )}
      </div>
      {open && (
        <ul id={listId} role="listbox" aria-label={props.ariaLabel}
          className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {options.length === 0 && <li className="px-3 py-1.5 text-sm text-slate-400">No matches.</li>}
          {options.map((o, i) => (
            <li key={o.value} id={`${listId}-${i}`} role="option" aria-selected={o.value === props.value}
              onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o.value)} onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 py-1.5 text-sm ${i === clampedActive ? "bg-[#e7f6f9] text-[#0c6f84]" : "text-slate-700"}`}>
              {o.label}
              {o.hint && <span className="ml-2 text-xs text-slate-400">{o.hint}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
