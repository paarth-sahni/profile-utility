/**
 * Purpose: the Profile Hub team list's filters, pure (unit-tested in lib/teamList.test.ts): scope (my team / all team
 * members), delivery unit, department, role, experience range, technology, and a search by name, IB code, role or technology. The
 * employees come from the Teams data at request time (lib/teamsClient.ts); experience and technology come from each person's
 * primary profile (lib/profileFacets.ts, read by lib/db/teamProfiles.ts). Nothing here is stored.
 *
 * Role and technology are pick-or-type: a value picked from the list matches exactly, anything else typed matches as "contains".
 * A person without a primary profile has no experience or technology, so those filters leave them out.
 */
import { experienceBucketOf, isExperienceBucket, type ExperienceBucket } from "./experience";
import type { ProfileFacet } from "./profileFacets";
import type { Employee } from "./teamsClient";

/** "shared": profiles other people shared with me (the Profile Hub's "Shared with you"; not a list of the team). */
export type TeamScope = "mine" | "all" | "shared";
export type TeamFilters = {
  scope: TeamScope;
  deliveryUnit: string;
  department: string;
  role: string;
  /** "" (any) or an ExperienceBucket id. */
  experience: string;
  technology: string;
  q: string;
};

/** The filters that need the profile data (experience and technology). */
export const needsProfileData = (f: Pick<TeamFilters, "experience" | "technology">): boolean => f.experience !== "" || f.technology.trim() !== "";

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] : v)?.trim().slice(0, 100) ?? "";

/**
 * The filters from the page's query string (?scope=, ?du=, ?dept=, ?role=, ?exp=, ?tech=, ?q=); anything unexpected becomes the
 * default. `fallbackScope` is the scope when the address names none (the first visit): "mine", or "all" for a People Partner.
 */
export function parseTeamFilters(sp: Record<string, string | string[] | undefined>, fallbackScope: TeamScope = "mine"): TeamFilters {
  const experience = one(sp.exp);
  const scope = one(sp.scope);
  return {
    scope: scope === "all" || scope === "mine" || scope === "shared" ? scope : fallbackScope,
    deliveryUnit: one(sp.du),
    department: one(sp.dept),
    role: one(sp.role),
    experience: isExperienceBucket(experience) ? experience : "",
    technology: one(sp.tech),
    q: one(sp.q),
  };
}

/** The Profile Hub address for these filters (the scope is always written, so a role's default scope never overrides a choice). */
export function teamHref(f: TeamFilters): string {
  const p = new URLSearchParams({ tab: "team", scope: f.scope });
  if (f.deliveryUnit) p.set("du", f.deliveryUnit);
  if (f.department) p.set("dept", f.department);
  if (f.role.trim()) p.set("role", f.role.trim());
  if (f.experience) p.set("exp", f.experience);
  if (f.technology.trim()) p.set("tech", f.technology.trim());
  if (f.q.trim()) p.set("q", f.q.trim());
  return `/manage?${p.toString()}`;
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim();

/** The profile details by email (lower case), for filterTeam. */
export const facetsByEmail = (facets: readonly ProfileFacet[]): Map<string, ProfileFacet> => new Map(facets.map((f) => [f.email, f]));

/** The distinct roles in the list (Teams "Designation"), sorted, for the Role filter. */
export function roleOptions(employees: readonly Employee[]): string[] {
  const roles = new Map<string, string>();
  for (const e of employees) if (e.role && !roles.has(norm(e.role))) roles.set(norm(e.role), e.role);
  return [...roles.values()].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}

/** The technologies named in these profiles, most common first (then A-Z), at most `limit`, for the Technology filter. */
export function technologyOptions(facets: readonly ProfileFacet[], limit = 300): string[] {
  const counts = new Map<string, { name: string; n: number }>();
  for (const f of facets) {
    for (const t of new Set(f.technologies.map(norm))) {
      const name = f.technologies.find((x) => norm(x) === t) ?? t;
      const hit = counts.get(t);
      if (hit) hit.n++;
      else counts.set(t, { name, n: 1 });
    }
  }
  return [...counts.values()]
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "en", { sensitivity: "base" }))
    .slice(0, limit)
    .map((c) => c.name);
}

/** How many of these profiles state an experience line the parser cannot read (they are listed under "Not stated / unreadable"). */
export const unreadableExperienceCount = (facets: readonly ProfileFacet[]): number => facets.filter((f) => experienceBucketOf(f.experienceSummary) === "unknown").length;

/** Picked value (a known one) = exact match, typed text = contains. `values` are the person's values, `known` all values on offer. */
function matchesPickOrType(values: readonly string[], query: string, known: ReadonlySet<string>): boolean {
  const q = norm(query);
  if (!q) return true;
  return known.has(q) ? values.some((v) => norm(v) === q) : values.some((v) => norm(v).includes(q));
}

/**
 * The employees that match the filters, sorted by name. Delivery unit and department are exact; role and technology are
 * pick-or-type; experience is a range of the profile's experience line; the search matches a name (contains), an IB code
 * (starts with), a role, a job title or a technology (contain). `facets` are the primary profiles by email; null = they could not
 * be read, then the experience and technology filters are not applied (the page says so).
 */
export function filterTeam(
  employees: Employee[],
  f: Pick<TeamFilters, "deliveryUnit" | "department" | "q"> & Partial<Pick<TeamFilters, "role" | "experience" | "technology">>,
  facets: ReadonlyMap<string, ProfileFacet> | null = new Map(),
): Employee[] {
  const q = norm(f.q);
  const knownRoles = new Set(employees.map((e) => norm(e.role)).filter(Boolean));
  const knownTech = new Set<string>();
  for (const p of facets?.values() ?? []) for (const t of p.technologies) knownTech.add(norm(t));
  const experience = f.experience && isExperienceBucket(f.experience) ? (f.experience as ExperienceBucket) : "";
  return employees
    .filter((e) => !f.deliveryUnit || e.deliveryUnit === f.deliveryUnit)
    .filter((e) => !f.department || e.department === f.department)
    .filter((e) => !norm(f.role) || matchesPickOrType(e.role ? [e.role] : [], f.role ?? "", knownRoles))
    .filter((e) => !experience || facets === null || (facets.has(e.email) && experienceBucketOf(facets.get(e.email)?.experienceSummary) === experience))
    .filter((e) => !norm(f.technology) || facets === null || matchesPickOrType(facets.get(e.email)?.technologies ?? [], f.technology ?? "", knownTech))
    .filter((e) => {
      if (!q) return true;
      const p = facets?.get(e.email);
      return norm(e.name).includes(q) || norm(e.ibCode).startsWith(q) || norm(e.role).includes(q) || norm(p?.jobTitle).includes(q) || !!p?.technologies.some((t) => norm(t).includes(q));
    })
    .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}
