"use client";

/**
 * Purpose: the footer under a paged table: "1–25 of 1,904", a "Rows" selector and the page buttons (lib/teamTable.ts has the maths).
 * Shared by the Profile Hub team table and the shared-profiles table. The parent owns the page and the page size.
 */
import { PAGE_SIZES, pageList } from "@/lib/teamTable";

const fmt = (n: number) => n.toLocaleString("en-IN");

type Props = {
  /** Index of the first row on this page, and how many rows it shows. */
  from: number;
  shown: number;
  total: number;
  page: number;
  pages: number;
  pageSize: number;
  onPage: (page: number) => void;
  onPageSize: (size: number) => void;
};

const edge = "h-8 border border-gray-300 bg-white px-2.5 text-sm text-ink-dark hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-white";

export default function Pager({ from, shown, total, page, pages, pageSize, onPage, onPageSize }: Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border border-t-0 border-gray-200 bg-white px-3 py-2 text-xs text-ink-light" data-team-pager>
      <span aria-live="polite">
        <span className="font-medium text-ink-dark">
          {fmt(from + 1)}–{fmt(from + shown)}
        </span>{" "}
        of {fmt(total)}
      </span>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex items-center gap-2">
          Rows
          <select
            value={pageSize}
            onChange={(e) => onPageSize(Number(e.target.value))}
            className="h-8 border border-gray-300 bg-white px-2 text-sm text-ink-dark focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus"
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {pages > 1 && (
          <nav aria-label="Pages" className="flex items-center gap-1">
            <button type="button" onClick={() => onPage(page - 1)} disabled={page === 1} aria-label="Previous page" className={edge}>
              ‹
            </button>
            {pageList(page, pages).map((p, i) =>
              p === "gap" ? (
                <span key={`g${i}`} className="px-1" aria-hidden="true">
                  …
                </span>
              ) : (
                <button
                  key={p}
                  type="button"
                  onClick={() => onPage(p)}
                  aria-label={`Page ${p}`}
                  aria-current={p === page ? "page" : undefined}
                  className={`h-8 min-w-8 border px-2 text-sm ${p === page ? "border-brand-500 bg-brand-500 font-medium text-white" : "border-gray-300 bg-white text-ink-dark hover:bg-gray-50"}`}
                >
                  {p}
                </button>
              ),
            )}
            <button type="button" onClick={() => onPage(page + 1)} disabled={page === pages} aria-label="Next page" className={edge}>
              ›
            </button>
          </nav>
        )}
      </div>
    </div>
  );
}
