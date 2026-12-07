/**
 * Purpose: the shape of what the Profile Hub filters need from a primary profile (job title, the experience line as written, the
 * technologies named in it) and the conversion of the rows that carry it: facetsFromRows for the managers' / admins' read of the
 * existing tables (lib/db/profilesCore.ts), parseFacetRows for the lead function team_profile_facets
 * (supabase/migrations/20261207120000_profile_facets.sql, read by lib/sync/adminClient.ts). Pure; unit-tested in
 * lib/profileFacets.test.ts. No profile content is logged.
 */
import { z } from "zod";

export type ProfileFacet = { email: string; jobTitle: string; experienceSummary: string; technologies: string[] };

const row = z.object({
  email: z.string(),
  job_title: z.string().nullable().optional(),
  experience_summary: z.string().nullable().optional(),
  technologies: z.array(z.string()).nullable().optional(),
});

/** The facets in the rows an RPC returned (emails lower case, technologies trimmed); null when the rows are not the expected shape. */
export function parseFacetRows(data: unknown): ProfileFacet[] | null {
  const parsed = z.array(row).safeParse(data ?? []);
  if (!parsed.success) return null;
  return parsed.data.map((r) => ({
    email: r.email.trim().toLowerCase(),
    jobTitle: (r.job_title ?? "").trim(),
    experienceSummary: (r.experience_summary ?? "").trim(),
    technologies: (r.technologies ?? []).map((t) => t.trim()).filter(Boolean),
  }));
}

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Rec) : null);
/** A to-one embed arrives as an object (or, depending on the API, a one-item list). */
const one = (v: unknown): Rec | null => rec(Array.isArray(v) ? v[0] : v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v ? [v] : []);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/**
 * The facets from the rows of the managers' / admins' read (lib/db/profilesCore.ts profileFacetsAs): primary profiles with the
 * owner's email and the current version's job title, experience line, rated skills, plain skills and tools, and project technologies
 * embedded. Technologies are distinct (any case; the first spelling is kept) and sorted. A row without an owner email or a current
 * version is skipped; null when the data is not a list of rows.
 */
export function facetsFromRows(data: unknown): ProfileFacet[] | null {
  if (data === null || data === undefined) return [];
  if (!Array.isArray(data)) return null;
  const out: ProfileFacet[] = [];
  for (const raw of data) {
    const row = rec(raw);
    if (!row) return null;
    const email = text(one(row.owner)?.email).toLowerCase();
    const current = one(row.current);
    if (!email || !current) continue;
    const names: string[] = [];
    for (const s of list(current.version_skills)) names.push(text(rec(s)?.name));
    for (const i of list(current.version_list_items)) {
      const item = rec(i);
      if (item && (item.kind === "skill_plain" || item.kind === "tool")) names.push(text(item.value));
    }
    for (const p of list(current.version_projects)) for (const t of list(rec(p)?.project_technologies)) names.push(text(rec(t)?.name));
    const distinct = new Map<string, string>();
    for (const n of names) if (n && !distinct.has(n.toLowerCase())) distinct.set(n.toLowerCase(), n);
    out.push({
      email,
      jobTitle: text(current.job_title),
      experienceSummary: text(current.experience_summary),
      technologies: [...distinct.values()].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })),
    });
  }
  return out;
}

/** The most emails one database call is given (the functions return nothing above 5000; smaller calls keep each answer small). */
export const FACET_CHUNK = 1000;

/** Splits a list into chunks of at most `size`. */
export function chunk<T>(items: T[], size: number = FACET_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
