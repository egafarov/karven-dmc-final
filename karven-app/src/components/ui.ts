// Shared UI primitives. The common text-input class (was duplicated verbatim across ~6 screens).
// Append widths/extras at the call site, e.g. `inp + " w-24"`. (Card/Stat/Sel/NumIn helpers
// remain per-screen for now — their signatures have drifted; consolidate under visual QA.)
export const inp =
  "rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-800 focus:border-[#16a9c7] focus:outline-none focus:ring-1 focus:ring-[#16a9c7]";
