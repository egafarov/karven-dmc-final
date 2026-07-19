// SLICE-01A — Canonical shared page header (LEG-006 / LEG-026 foundation; LEG-007 polish).
// PURE presentational shell: a breadcrumb trail (Dashboard link -> ancestors -> current text),
// a page title, an optional right-aligned action slot, an optional section-nav slot, and an
// optional description. No hooks, no data, no navigation side effects -> safe inside BOTH server
// and client trees. Breadcrumbs are supplied explicitly (no pathname dependency), so this shell
// never imports the Itineraries sub-nav and never duplicates route literals.
import Link from "next/link";
import type { ReactNode } from "react";
import { type Breadcrumb, isCurrentCrumb } from "../../lib/nav/pageHeader";

export interface PageHeaderProps {
  /** Big page title. Retained at every screen size (wraps rather than disappearing). */
  title: ReactNode;
  /** Optional breadcrumb trail; the last node is the current page (rendered as inert text). */
  breadcrumbs?: readonly Breadcrumb[];
  /** Optional right-aligned actions (buttons / links supplied by the page). */
  actions?: ReactNode;
  /** Optional section navigation rendered below the title row (e.g. a module sub-nav). */
  sectionNav?: ReactNode;
  /** Optional one-line description under the title. */
  description?: ReactNode;
  className?: string;
}

/** Breadcrumb trail. Ancestors are links; the current (last) node is inert text with aria-current. */
export function PageHeaderBreadcrumbs({ items }: { items: readonly Breadcrumb[] }) {
  if (items.length === 0) return null;
  const lastIndex = items.length - 1;
  return (
    <nav aria-label="Breadcrumb" className="mb-1 text-xs text-slate-500">
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
        {items.map((b, i) => {
          const isLast = i === lastIndex;
          const asText = isLast || isCurrentCrumb(b);
          return (
            <li key={`${b.label}-${i}`} className="flex min-w-0 items-center gap-x-1">
              {asText ? (
                <span
                  aria-current={isLast ? "page" : undefined}
                  className={`max-w-[52vw] truncate sm:max-w-xs ${isLast ? "font-semibold text-[#0c6f84]" : "text-slate-500"}`}
                >
                  {b.label}
                </span>
              ) : (
                <Link
                  href={b.href as string}
                  className="max-w-[40vw] truncate text-slate-500 hover:text-[#0c6f84] hover:underline sm:max-w-none"
                >
                  {b.label}
                </Link>
              )}
              {!isLast && <span aria-hidden="true" className="text-slate-300">/</span>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export default function PageHeader({
  title, breadcrumbs = [], actions, sectionNav, description, className,
}: PageHeaderProps) {
  return (
    <header className={`mb-1 ${className ?? ""}`.trimEnd()}>
      <PageHeaderBreadcrumbs items={breadcrumbs} />
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight text-kv-ink">{title}</h1>
          {description && <p className="mt-0.5 max-w-3xl text-sm text-slate-600">{description}</p>}
        </div>
        {actions && <div className="flex flex-shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {sectionNav && <div className="mt-3">{sectionNav}</div>}
    </header>
  );
}
