// Word export safety: strip internal `.no-print` content before serializing a document container into the
// `.doc` payload. `@media print { .no-print { display:none } }` only hides such panels for BROWSER PRINT;
// WordExportButton serializes innerHTML directly, so without this they would leak into the client's Word
// document (e.g. the operations-only "Service readiness" / museum-check panels). Operates on a CLONE — it
// never mutates the live DOM, so on-screen and print behaviour are unchanged. Client-side DOM util; the
// behaviour is tested against a real DOM (happy-dom) in stripNoPrint.test.ts.

export const NO_PRINT_SELECTOR = ".no-print";

/** Remove every `.no-print` element (and its whole subtree) from `root`, in place. Idempotent, and safe on
 *  nested `.no-print`: removing an ancestor detaches its descendants, and a later remove() on an already
 *  detached node is a harmless no-op. */
export function stripNoPrint(root: Element): void {
  root.querySelectorAll(NO_PRINT_SELECTOR).forEach((n) => n.remove());
}

/** innerHTML of `el` with all `.no-print` subtrees removed. Clones first, so `el` (the live document
 *  container being exported) is never mutated — only the produced string is affected. */
export function innerHtmlWithoutNoPrint(el: Element): string {
  const clone = el.cloneNode(true) as Element;
  stripNoPrint(clone);
  return clone.innerHTML;
}
