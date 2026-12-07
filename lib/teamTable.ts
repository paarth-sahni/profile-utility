/**
 * Purpose: the Profile Hub team table's sorting and paging, pure (unit-tested in lib/teamTable.test.ts). Sorting is by name
 * (A-Z, any case) or IB code (numbers inside the code compare as numbers: IB2 before IB10); a person without an IB code is
 * always last, whichever way the column is sorted, and ties are broken by name. Paging is by a page size the person chooses.
 */

export type TeamRow = {
  email: string;
  name: string;
  ibCode: string | null;
  role: string | null;
  deliveryUnit: string | null;
  department: string | null;
  /** true / false, or null when it could not be checked. */
  hasProfile: boolean | null;
};

export type SortKey = "name" | "ibCode";
export type SortDir = "asc" | "desc";

export const PAGE_SIZES = [10, 25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 25;

const byName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" });
const byCode = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base", numeric: true });

/** A sorted copy of the rows (the input is not changed). */
export function sortRows(rows: readonly TeamRow[], key: SortKey, dir: SortDir): TeamRow[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (key === "ibCode") {
      if (a.ibCode === null || b.ibCode === null) {
        if (a.ibCode === b.ibCode) return byName(a.name, b.name);
        return a.ibCode === null ? 1 : -1; // no code: last in both directions
      }
      const c = byCode(a.ibCode, b.ibCode);
      return c !== 0 ? sign * c : byName(a.name, b.name);
    }
    const c = byName(a.name, b.name);
    return c !== 0 ? sign * c : byCode(a.ibCode ?? "", b.ibCode ?? "");
  });
}

/** How many pages `total` rows make (at least 1, so an empty list still has "page 1"). */
export const pageCount = (total: number, pageSize: number): number => Math.max(1, Math.ceil(total / pageSize));

/**
 * The page buttons to show: all of them when there are few, otherwise the first, the last and the current page with its
 * neighbours, with "gap" where pages are left out.
 */
export function pageList(current: number, total: number): (number | "gap")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const wanted = [...new Set([1, 2, current - 1, current, current + 1, total - 1, total].filter((p) => p >= 1 && p <= total))].sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  wanted.forEach((p, i) => {
    if (i > 0 && p - wanted[i - 1] > 1) out.push("gap");
    out.push(p);
  });
  return out;
}
