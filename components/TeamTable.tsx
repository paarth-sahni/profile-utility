"use client";

/**
 * Purpose: the Profile Hub team list's table. It gets every person who matches the filters and does the rest in the browser:
 * Name and IB code sort with arrows in their headers (click to sort, click again to reverse; Name A-Z by default), the rows are
 * paged (10 / 25 / 50 / 100 per page), and a checkbox per person lets several be picked for a later action (sending by email is a
 * later phase: its button is shown disabled). Only people who have a primary profile can be picked: there is nothing to send for
 * the others. The sort and the page size are kept while the filters change; the page goes back to 1 (`resetKey` changes with the
 * filters). The selection lives in this component's memory ONLY (never in the address or in storage: emails are personal data),
 * works across pages ("Select all N" in the bar picks everyone who matches and has a profile), and survives filter changes, also
 * when a filter matches nobody (`empty` is shown instead of the table). Picked people no longer in the list are counted as
 * "hidden by the filters" and stay picked until Clear. Sorting and paging maths: lib/teamTable.ts.
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DEFAULT_PAGE_SIZE, PAGE_SIZES, pageCount, pageList, sortRows, type SortDir, type SortKey, type TeamRow } from "@/lib/teamTable";

export type { TeamRow } from "@/lib/teamTable";

const fmt = (n: number) => n.toLocaleString("en-IN");

function SortHeader({ label, sortKey, sort, onSort }: { label: string; sortKey: SortKey; sort: { key: SortKey; dir: SortDir }; onSort: (key: SortKey) => void }) {
  const active = sort.key === sortKey;
  const state = active ? (sort.dir === "asc" ? "ascending" : "descending") : "none";
  return (
    <th scope="col" aria-sort={state} className="px-4 py-2.5 font-medium">
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        aria-label={`Sort by ${label}${active ? `, now ${state}` : ""}`}
        className={`inline-flex items-center gap-1.5 uppercase tracking-wide hover:text-ink-dark ${active ? "text-ink-dark" : ""}`}
        data-team-sort={sortKey}
      >
        {label}
        <svg viewBox="0 0 8 12" className="h-3 w-2" aria-hidden="true">
          <path d="M4 1L7.2 5H0.8z" fill="currentColor" className={active && sort.dir === "asc" ? "text-ink-dark" : "text-gray-300"} />
          <path d="M4 11L0.8 7H7.2z" fill="currentColor" className={active && sort.dir === "desc" ? "text-ink-dark" : "text-gray-300"} />
        </svg>
      </button>
    </th>
  );
}

export default function TeamTable({ rows, caption, empty, resetKey }: { rows: TeamRow[]; caption: string; empty: ReactNode; resetKey: string }) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "name", dir: "asc" });
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [page, setPage] = useState(1);
  const [seenKey, setSeenKey] = useState(resetKey);
  const headerBox = useRef<HTMLInputElement>(null);

  // new filters: back to the first page
  if (seenKey !== resetKey) {
    setSeenKey(resetKey);
    setPage(1);
  }

  const sorted = useMemo(() => sortRows(rows, sort.key, sort.dir), [rows, sort]);
  const pages = pageCount(sorted.length, pageSize);
  const current = Math.min(page, pages);
  const from = (current - 1) * pageSize;
  const visible = sorted.slice(from, from + pageSize);

  const selectable = sorted.filter((r) => r.hasProfile === true);
  const selectableHere = visible.filter((r) => r.hasProfile === true);
  const selectedHere = selectableHere.filter((r) => selected.has(r.email)).length;
  const allHere = selectableHere.length > 0 && selectedHere === selectableHere.length;
  const selectedInList = selectable.filter((r) => selected.has(r.email)).length;
  const hidden = selected.size - sorted.filter((r) => selected.has(r.email)).length;

  useEffect(() => {
    if (headerBox.current) headerBox.current.indeterminate = selectedHere > 0 && !allHere;
  }, [selectedHere, allHere]);

  const onSort = (key: SortKey) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
    setPage(1);
  };
  const toggle = (email: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(email)) next.add(email);
      return next;
    });
  const toggleAllHere = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const r of selectableHere) allHere ? next.delete(r.email) : next.add(r.email);
      return next;
    });
  const selectEveryone = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const r of selectable) next.add(r.email);
      return next;
    });

  return (
    <>
      {rows.length === 0 ? (
        empty
      ) : (
        <>
          <div className="overflow-x-auto border border-gray-200 bg-white">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{caption}</caption>
              <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wide text-ink-light">
                <tr>
                  <th scope="col" className="w-10 px-4 py-2.5">
                    <input
                      ref={headerBox}
                      type="checkbox"
                      checked={allHere}
                      disabled={selectableHere.length === 0}
                      onChange={toggleAllHere}
                      aria-label={allHere ? "Deselect everyone on this page" : "Select everyone on this page who has a profile"}
                      className="h-4 w-4 accent-brand-500"
                      data-team-select-all
                    />
                  </th>
                  <SortHeader label="Name" sortKey="name" sort={sort} onSort={onSort} />
                  <SortHeader label="IB code" sortKey="ibCode" sort={sort} onSort={onSort} />
                  {["Role", "Delivery unit", "Department", "Profile"].map((h) => (
                    <th key={h} scope="col" className="px-4 py-2.5 font-medium">
                      {h}
                    </th>
                  ))}
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {visible.map((e) => {
                  const canView = e.hasProfile === true && e.ibCode !== null;
                  const pickable = e.hasProfile === true;
                  return (
                    <tr key={e.email} data-team-row={e.ibCode ?? ""} className={selected.has(e.email) ? "bg-brand-50" : undefined}>
                      <td className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          checked={selected.has(e.email)}
                          disabled={!pickable}
                          onChange={() => toggle(e.email)}
                          title={pickable ? undefined : e.hasProfile === null ? "Whether this person has a profile could not be checked" : "No profile yet: nothing to select"}
                          aria-label={pickable ? `Select ${e.name}` : `Select ${e.name} (${e.hasProfile === null ? "profile could not be checked" : "no profile yet"})`}
                          className="h-4 w-4 accent-brand-500 disabled:opacity-40"
                          data-team-select
                        />
                      </td>
                      <th scope="row" className="px-4 py-2.5 font-medium text-ink-dark">
                        {e.name}
                      </th>
                      <td className="px-4 py-2.5">{e.ibCode ?? "—"}</td>
                      <td className="px-4 py-2.5">{e.role ?? "—"}</td>
                      <td className="px-4 py-2.5">{e.deliveryUnit ?? "—"}</td>
                      <td className="px-4 py-2.5">{e.department ?? "—"}</td>
                      <td className="px-4 py-2.5">{e.hasProfile === null ? "—" : e.hasProfile ? "Yes" : "No"}</td>
                      <td className="px-4 py-2.5 text-right">
                        {canView ? (
                          <Link href={`/profile/${encodeURIComponent(e.ibCode as string)}`} className="inline-block border border-gray-300 px-3 py-1.5 text-xs font-medium text-ink hover:bg-gray-50" aria-label={`View ${e.name}'s profile`}>
                            View
                          </Link>
                        ) : (
                          <button type="button" disabled className="border border-gray-200 px-3 py-1.5 text-xs font-medium text-ink-light opacity-60" aria-label={`View ${e.name}'s profile (${e.ibCode ? "no profile yet" : "no IB code"})`}>
                            View
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border border-t-0 border-gray-200 bg-white px-3 py-2 text-xs text-ink-light" data-team-pager>
            <span aria-live="polite">
              <span className="font-medium text-ink-dark">
                {fmt(from + 1)}–{fmt(from + visible.length)}
              </span>{" "}
              of {fmt(sorted.length)}
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <label className="flex items-center gap-2">
                Rows
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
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
                  <button type="button" onClick={() => setPage(current - 1)} disabled={current === 1} aria-label="Previous page" className="h-8 border border-gray-300 bg-white px-2.5 text-sm text-ink-dark hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-white">
                    ‹
                  </button>
                  {pageList(current, pages).map((p, i) =>
                    p === "gap" ? (
                      <span key={`g${i}`} className="px-1" aria-hidden="true">
                        …
                      </span>
                    ) : (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPage(p)}
                        aria-label={`Page ${p}`}
                        aria-current={p === current ? "page" : undefined}
                        className={`h-8 min-w-8 border px-2 text-sm ${p === current ? "border-brand-500 bg-brand-500 font-medium text-white" : "border-gray-300 bg-white text-ink-dark hover:bg-gray-50"}`}
                      >
                        {p}
                      </button>
                    ),
                  )}
                  <button type="button" onClick={() => setPage(current + 1)} disabled={current === pages} aria-label="Next page" className="h-8 border border-gray-300 bg-white px-2.5 text-sm text-ink-dark hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-white">
                    ›
                  </button>
                </nav>
              )}
            </div>
          </div>
        </>
      )}

      {selected.size > 0 && (
        <div role="status" aria-live="polite" data-team-selection className="sticky bottom-0 z-20 mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-ink-dark shadow-sm">
          <span className="font-medium">
            {fmt(selected.size)} selected
            {hidden > 0 ? <span className="font-normal text-ink-light"> · {fmt(hidden)} hidden by the filters</span> : null}
          </span>
          {selectable.length > selectedInList && (
            <button type="button" onClick={selectEveryone} className="font-medium text-brand-600 hover:underline" data-team-select-everyone>
              Select all {fmt(selectable.length)}
            </button>
          )}
          <button type="button" onClick={() => setSelected(new Set())} className="font-medium text-brand-600 hover:underline">
            Clear
          </button>
          <button type="button" disabled title="Coming soon" className="ml-auto border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-ink-light opacity-60">
            Send by email
          </button>
        </div>
      )}
    </>
  );
}
