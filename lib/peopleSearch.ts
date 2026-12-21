/**
 * Purpose: the recipient picker's search over the Teams employees (GET /api/people), pure and unit-tested in
 * lib/peopleSearch.test.ts: by name (words starting with the text first, then containing it), email or IB code (starting with it),
 * never the signed-in person, at most `limit` results, best matches first. Fewer than two characters finds nobody.
 */
import type { Employee } from "./teamsClient";

export type PersonHit = { name: string; email: string; ibCode: string | null; role: string | null };

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

export function searchPeople(employees: readonly Employee[], query: string, selfEmail: string, limit = 10): PersonHit[] {
  const q = norm(query);
  if (q.length < 2) return [];
  const self = norm(selfEmail);
  const scored: { hit: PersonHit; rank: number }[] = [];
  for (const e of employees) {
    if (norm(e.email) === self) continue;
    const name = norm(e.name);
    let rank = 0;
    if (name.startsWith(q)) rank = 1;
    else if (name.split(" ").some((w) => w.startsWith(q))) rank = 2;
    else if (norm(e.email).startsWith(q) || norm(e.ibCode).startsWith(q)) rank = 3;
    else if (name.includes(q)) rank = 4;
    if (rank > 0) scored.push({ hit: { name: e.name, email: e.email, ibCode: e.ibCode, role: e.role }, rank });
  }
  return scored
    .sort((a, b) => a.rank - b.rank || a.hit.name.localeCompare(b.hit.name, "en", { sensitivity: "base" }))
    .slice(0, limit)
    .map((s) => s.hit);
}
