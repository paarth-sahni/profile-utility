/**
 * Purpose: the profile persistence logic, written against an explicit DbContext (a user-session Supabase
 * client + the verified user id). No auth or Next.js imports, so tests can call it directly with a seeded
 * user's session; app code uses the wrappers in ./profiles.ts, which build the context from the request.
 * Every function filters by the owner explicitly: checker/manager/admin roles may read everyone's rows
 * through RLS, but "My Profiles" must only ever show your own. Server-only. Never log profile content.
 */
import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { reviewFlagSchema } from "@/lib/extract.types";
import { lenientSchemaFor, type SavePayload } from "@/lib/profilePayload";
import { facetsFromRows, type ProfileFacet } from "@/lib/profileFacets";
import type { ResumeData, TemplateId } from "@/lib/schemas";
import { labelForVersion } from "@/lib/versionLabel";

const uuid = z.string().uuid();

/** A user-session Supabase client plus the verified id of the user it acts as. */
export interface DbContext {
  supabase: SupabaseClient;
  userId: string;
}

/** Thrown when a profile does not exist or is not the caller's. Same error for both, so nothing leaks. */
export class ProfileNotFoundError extends Error {
  constructor() {
    super("PROFILE_NOT_FOUND");
    this.name = "ProfileNotFoundError";
  }
}

/** Thrown when asked to store an external profile: those are never saved (only internal profiles are). */
export class ExternalNotSavedError extends Error {
  constructor() {
    super("EXTERNAL_NOT_SAVED");
    this.name = "ExternalNotSavedError";
  }
}

/** Thrown when the caller's role may not do this (manager/admin-only features). Maps to HTTP 403. */
export class ForbiddenError extends Error {
  constructor() {
    super("FORBIDDEN");
    this.name = "ForbiddenError";
  }
}

export interface ProfileSummary {
  id: string;
  template: TemplateId;
  candidateName: string;
  /** Job title of the current version ("" when unknown); with the name it makes the display name. */
  jobTitle: string;
  /** The owner's primary profile: the one managers see and use. */
  isPrimary: boolean;
  /** The profile's current version (what "Share" on a My Profiles card shares); set by the list, not by every reader. */
  currentVersionId?: string | null;
  versionCount: number;
  updatedAt: string;
}

/** The job title from an embedded current version (PostgREST returns an object, or an array for some relations). */
const jobTitleOf = (current: unknown): string => {
  const row = (Array.isArray(current) ? current[0] : current) as { job_title?: string } | null | undefined;
  return row?.job_title ?? "";
};

export interface VersionSummary {
  id: string;
  versionNo: number;
  kind: "base" | "role_specific";
  label: string;
  source: string;
  createdAt: string;
}

export interface LoadedVersion {
  template: TemplateId;
  data: ResumeData;
  reviewFlags: z.infer<typeof reviewFlagSchema>[];
  meta: { profileId: string; versionId: string; versionNo: number; label: string; kind: "base" | "role_specific" };
}

/**
 * Saves a new immutable version (creating the profile when `profileId` is empty). When `profileId` is given it must
 * belong to `userId`: RLS alone would let an admin write into someone else's profile, and this app
 * only ever saves to your own. Throws ProfileNotFoundError otherwise, before the RPC runs.
 */
export async function saveVersionAs(
  { supabase, userId }: DbContext,
  p: SavePayload,
): Promise<{ profileId: string; versionId: string; versionNo: number; isPrimary: boolean }> {
  if ((p.template as string) !== "internal") throw new ExternalNotSavedError(); // second line of defence behind the API route
  if (p.profileId) {
    const { data: owned } = await supabase.from("profiles").select("id").eq("id", p.profileId).eq("owner_id", userId).maybeSingle();
    if (!owned) throw new ProfileNotFoundError();
  }
  // Versions are labelled automatically: Base, v2, v3, ... (the number of the version about to be created).
  let nextNo = 1;
  if (p.profileId) {
    const { data: last } = await supabase.from("profile_versions").select("version_no").eq("profile_id", p.profileId).order("version_no", { ascending: false }).limit(1).maybeSingle();
    nextNo = (last?.version_no ?? 0) + 1;
  }
  // submit_profile_version saves and, in the same transaction, sets the primary when asked (or for the first profile)
  const { data, error } = await supabase.rpc("submit_profile_version", {
    p_profile_id: p.profileId ?? null,
    p_template: p.template,
    p_kind: p.kind,
    p_label: p.label || labelForVersion(nextNo),
    p_parent: p.parentVersionId ?? null,
    p_source: p.source,
    p_profile: p.data,
    p_flags: p.reviewFlags,
    p_analysis: p.analysis ?? null,
    p_prompt_plan: p.promptPlan,
    p_make_primary: p.makePrimary ?? false,
  });
  const row = Array.isArray(data) ? data[0] : null;
  if (error || !row) throw new Error("SAVE_FAILED");
  return { profileId: row.profile_id, versionId: row.new_version_id, versionNo: row.new_version_no, isPrimary: row.is_primary };
}

/** The caller's primary profile id (internal, not archived), or null when none is marked yet. */
export async function getMyPrimaryProfileIdAs({ supabase, userId }: DbContext): Promise<string | null> {
  const { data } = await supabase
    .from("profiles")
    .select("id")
    .eq("owner_id", userId)
    .eq("template", "internal")
    .eq("archived", false)
    .eq("is_primary", true)
    .maybeSingle();
  return data?.id ?? null;
}

/** Makes one of the caller's own internal profiles their primary one (atomic switch in the database). */
export async function setPrimaryProfileAs({ supabase, userId }: DbContext, id: string): Promise<void> {
  if (!uuid.safeParse(id).success) throw new ProfileNotFoundError();
  const { data: owned } = await supabase.from("profiles").select("id").eq("id", id).eq("owner_id", userId).eq("template", "internal").eq("archived", false).maybeSingle();
  if (!owned) throw new ProfileNotFoundError();
  const { error } = await supabase.rpc("set_primary_profile", { p_profile_id: id });
  if (error) throw new Error("SET_PRIMARY_FAILED");
}

/**
 * Deletes one of the caller's own profiles with all its versions (delete_own_profile: the database takes the owner from the
 * session and refuses anyone else, whatever their role). Someone else's id and a made-up one both answer "not found".
 */
export async function deleteProfileAs({ supabase }: DbContext, id: string): Promise<void> {
  if (!uuid.safeParse(id).success) throw new ProfileNotFoundError();
  const { error } = await supabase.rpc("delete_own_profile", { p_profile_id: id });
  if (error) {
    if (error.code === "P0002") throw new ProfileNotFoundError();
    throw new Error("DELETE_FAILED");
  }
}

/**
 * Deletes one version of the caller's own profile `profileId` (delete_own_version). The last version takes the profile
 * with it: `profileDeleted` says so. A version of another profile, someone else's, or a made-up one: "not found".
 */
export async function deleteVersionAs({ supabase }: DbContext, profileId: string, versionId: string): Promise<{ profileDeleted: boolean }> {
  if (!uuid.safeParse(profileId).success || !uuid.safeParse(versionId).success) throw new ProfileNotFoundError();
  // the version must belong to the profile in the address (the database checks the owner)
  const { data: row } = await supabase.from("profile_versions").select("profile_id").eq("id", versionId).maybeSingle();
  if (!row || row.profile_id !== profileId) throw new ProfileNotFoundError();
  const { data, error } = await supabase.rpc("delete_own_version", { p_version_id: versionId });
  if (error) {
    if (error.code === "P0002") throw new ProfileNotFoundError();
    throw new Error("DELETE_FAILED");
  }
  return { profileDeleted: (data as { profileDeleted?: boolean } | null)?.profileDeleted === true };
}

/** The signed-in user's own INTERNAL profiles, newest first. */
export async function listMyProfilesAs({ supabase, userId }: DbContext): Promise<ProfileSummary[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, template, candidate_name, updated_at, is_primary, current_version_id, current:profile_versions!profiles_current_version_fk(job_title), profile_versions!profile_versions_profile_id_fkey(count)")
    .eq("owner_id", userId)
    .eq("template", "internal") // external profiles are never saved; any old ones are not listed
    .eq("archived", false)
    .order("updated_at", { ascending: false });
  if (error) throw new Error("LIST_FAILED");
  return (data ?? []).map((r) => ({
    id: r.id,
    template: r.template as TemplateId,
    candidateName: r.candidate_name,
    jobTitle: jobTitleOf(r.current),
    isPrimary: r.is_primary,
    currentVersionId: (r.current_version_id as string | null) ?? null,
    versionCount: (r.profile_versions as unknown as { count: number }[])?.[0]?.count ?? 0,
    updatedAt: r.updated_at,
  }));
}

/** One of the user's own profiles with its version history; null if missing or not theirs. */
export async function getMyProfileAs(
  { supabase, userId }: DbContext,
  id: string,
): Promise<{ profile: ProfileSummary; versions: VersionSummary[]; latestVersionId: string | null } | null> {
  if (!uuid.safeParse(id).success) return null;
  const { data: p } = await supabase
    .from("profiles")
    .select("id, template, candidate_name, updated_at, current_version_id, is_primary, current:profile_versions!profiles_current_version_fk(job_title)")
    .eq("id", id)
    .eq("owner_id", userId)
    .maybeSingle();
  if (!p) return null;
  const { data: vs } = await supabase
    .from("profile_versions")
    .select("id, version_no, kind, label, source, created_at")
    .eq("profile_id", p.id)
    .order("version_no", { ascending: false });
  const versions: VersionSummary[] = (vs ?? []).map((v) => ({
    id: v.id,
    versionNo: v.version_no,
    kind: v.kind as VersionSummary["kind"],
    label: v.label,
    source: v.source,
    createdAt: v.created_at,
  }));
  return {
    profile: {
      id: p.id,
      template: p.template as TemplateId,
      candidateName: p.candidate_name,
      jobTitle: jobTitleOf(p.current),
      isPrimary: p.is_primary,
      versionCount: versions.length,
      updatedAt: p.updated_at,
    },
    versions,
    latestVersionId: p.current_version_id ?? versions[0]?.id ?? null,
  };
}

/** Rebuilds one version through get_profile_version (RLS decides visibility); null if missing/invalid. */
async function fetchVersion(supabase: SupabaseClient, versionId: string): Promise<LoadedVersion | null> {
  if (!uuid.safeParse(versionId).success) return null;
  const { data, error } = await supabase.rpc("get_profile_version", { p_version_id: versionId });
  if (error || !data) return null;
  return parseLoadedVersion(data);
}

/** A version as get_profile_version returns it, checked against the schema; null when it does not parse. */
export function parseLoadedVersion(data: unknown): LoadedVersion | null {
  if (!data || typeof data !== "object") return null;
  const j = data as { template: TemplateId; data: unknown; reviewFlags: unknown; meta: LoadedVersion["meta"] };
  if (j.template !== "internal" && j.template !== "external") return null;
  const parsed = lenientSchemaFor(j.template).safeParse(j.data);
  const flags = z.array(reviewFlagSchema).safeParse(j.reviewFlags);
  if (!parsed.success) return null;
  return {
    template: j.template,
    data: parsed.data as ResumeData,
    reviewFlags: flags.success ? flags.data : [],
    meta: j.meta,
  };
}

/** Loads one saved version; null unless it belongs to the signed-in user. */
export async function getVersionAs({ supabase, userId }: DbContext, versionId: string): Promise<LoadedVersion | null> {
  const v = await fetchVersion(supabase, versionId);
  if (!v) return null;
  // Explicit ownership check (RLS alone would also let checker/manager/admin through).
  const { data: owned } = await supabase.from("profiles").select("id").eq("id", v.meta.profileId).eq("owner_id", userId).maybeSingle();
  return owned ? v : null;
}

// ---------------------------------------------------------------------------------------------------------
// Manager / admin views (/manage). Read-only: nothing here writes.
// ---------------------------------------------------------------------------------------------------------

export interface ManagedProfileSummary extends ProfileSummary {
  ownerName: string;
  ownerEmail: string;
  score: number;
}

const searchRow = z.object({
  id: z.string().uuid(),
  template: z.enum(["internal", "external"]),
  candidate_name: z.string(),
  owner_name: z.string().nullable(),
  owner_email: z.string().nullable(),
  version_count: z.number(),
  updated_at: z.string(),
  score: z.number(),
  is_primary: z.boolean(),
});

/** Throws ForbiddenError unless the caller is a manager or admin (role read from the database, not the client). */
async function requireManagerAs(supabase: SupabaseClient): Promise<void> {
  const { data, error } = await supabase.rpc("current_app_role");
  if (error) throw new Error("ROLE_CHECK_FAILED");
  if (data !== "manager" && data !== "admin") throw new ForbiddenError();
}

/**
 * Trigram name search over every profile, for managers and admins only (ForbiddenError otherwise: the SQL
 * function checks the role as well). An empty query lists the most recently updated profiles. Max 50 rows.
 */
export async function searchProfilesByNameAs({ supabase }: DbContext, query: string): Promise<ManagedProfileSummary[]> {
  const q = query.trim().slice(0, 100);
  const { data, error } = await supabase.rpc("search_profiles_by_name", { p_query: q });
  if (error) {
    if (error.code === "42501") throw new ForbiddenError();
    throw new Error("SEARCH_FAILED");
  }
  const parsed = z.array(searchRow).safeParse(data ?? []);
  if (!parsed.success) throw new Error("SEARCH_FAILED");
  // Managers see each team member's primary profile only (other profiles / role versions are a later feature).
  const primary = parsed.data.filter((r) => r.is_primary);
  const titles = new Map<string, string>();
  if (primary.length > 0) {
    const { data: cur } = await supabase
      .from("profiles")
      .select("id, current:profile_versions!profiles_current_version_fk(job_title)")
      .in("id", primary.map((r) => r.id));
    for (const c of cur ?? []) titles.set(c.id, jobTitleOf(c.current));
  }
  return primary.map((r) => ({
    id: r.id,
    template: r.template,
    candidateName: r.candidate_name,
    jobTitle: titles.get(r.id) ?? "",
    isPrimary: r.is_primary,
    versionCount: r.version_count,
    updatedAt: r.updated_at,
    ownerName: r.owner_name ?? "",
    ownerEmail: r.owner_email ?? "",
    score: r.score,
  }));
}

/**
 * A team member's PRIMARY profile for managers/admins, with its current version only; null when it does not exist or
 * is not the member's primary profile (managers see nothing else for now: no other profiles, no version history).
 */
export async function getProfileForManagerAs(
  { supabase }: DbContext,
  id: string,
): Promise<{ profile: ManagedProfileSummary; latestVersionId: string | null } | null> {
  await requireManagerAs(supabase);
  if (!uuid.safeParse(id).success) return null;
  const { data: p } = await supabase
    .from("profiles")
    .select("id, template, candidate_name, updated_at, current_version_id, is_primary, current:profile_versions!profiles_current_version_fk(job_title), owner:app_users!profiles_owner_id_fkey(full_name, email)")
    .eq("id", id)
    .eq("is_primary", true)
    .maybeSingle();
  if (!p) return null;
  const owner = p.owner as unknown as { full_name: string | null; email: string | null } | null;
  return {
    profile: {
      id: p.id,
      template: p.template as TemplateId,
      candidateName: p.candidate_name,
      jobTitle: jobTitleOf(p.current),
      isPrimary: p.is_primary,
      versionCount: 1,
      updatedAt: p.updated_at,
      ownerName: owner?.full_name ?? "",
      ownerEmail: owner?.email ?? "",
      score: 0,
    },
    latestVersionId: p.current_version_id ?? null,
  };
}

/** The current version of a primary profile, for managers/admins (read-only view); null otherwise. */
export async function getVersionForManagerAs({ supabase }: DbContext, versionId: string): Promise<LoadedVersion | null> {
  await requireManagerAs(supabase);
  if (!uuid.safeParse(versionId).success) return null;
  // only the current version of a primary profile (the rest is not shown to managers for now)
  const { data: owning } = await supabase
    .from("profile_versions")
    .select("id, profile:profiles!profile_versions_profile_id_fkey(is_primary, current_version_id)")
    .eq("id", versionId)
    .maybeSingle();
  const profile = owning?.profile as unknown as { is_primary: boolean; current_version_id: string | null } | null;
  if (!profile?.is_primary || profile.current_version_id !== versionId) return null;
  return fetchVersion(supabase, versionId);
}

// ---------------------------------------------------------------------------------------------------------
// Profile links and the team list (/profile/<ib_code>, Profile Hub): by the owner's email. Read with the user's own
// session: RLS shows the owner their own rows and managers / admins everyone's (leads go through lib/db/teamProfiles.ts).
// ---------------------------------------------------------------------------------------------------------

/** The primary profiles the caller can see: each owner's email (lower case) and the current version id. */
export async function listPrimaryOwnersAs({ supabase }: DbContext): Promise<{ email: string; versionId: string }[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("current_version_id, owner:app_users!profiles_owner_id_fkey(email)")
    .eq("is_primary", true)
    .not("current_version_id", "is", null);
  if (error) throw new Error("PROFILES_FAILED");
  return (data ?? []).flatMap((r) => {
    const owner = (Array.isArray(r.owner) ? r.owner[0] : r.owner) as { email?: string | null } | null;
    return owner?.email && r.current_version_id ? [{ email: owner.email.toLowerCase(), versionId: r.current_version_id as string }] : [];
  });
}

/**
 * Job title, experience line and technologies of the primary profiles among `emails`, for the Profile Hub filters, for
 * managers and admins through their own session (the caller has checked the access first; Row Level
 * Security applies as everywhere, so anyone else would only get their own profile). One read of the existing tables, no database
 * function needed: every primary profile with its owner and its current version's text, skills, tools and project technologies
 * embedded, paged by 1000 (the API's row limit), then narrowed to `emails` here.
 */
export async function profileFacetsAs({ supabase }: DbContext, emails: string[]): Promise<ProfileFacet[]> {
  const PAGE = 1000;
  const wanted = new Set(emails.map((e) => e.trim().toLowerCase()));
  const out: ProfileFacet[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("profiles")
      .select(
        "owner:app_users!profiles_owner_id_fkey(email), current:profile_versions!profiles_current_version_fk(job_title, experience_summary, version_skills(name), version_list_items(kind, value), version_projects(project_technologies(name)))",
      )
      .eq("is_primary", true)
      .not("current_version_id", "is", null)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) {
      if (error.code === "42501") throw new ForbiddenError();
      // the database's error code only, never its message
      throw new Error(`FACETS_FAILED:${/^[A-Za-z0-9]{1,10}$/.test(error.code ?? "") ? error.code : "unknown"}`);
    }
    const facets = facetsFromRows(data);
    if (facets === null) throw new Error("FACETS_FAILED");
    out.push(...facets.filter((f) => wanted.has(f.email)));
    if ((data ?? []).length < PAGE) return out;
  }
}

/** The current version of the primary profile owned by `email`, if the caller can see it; null otherwise. */
export async function getPrimaryVersionByEmailAs(ctx: DbContext, email: string): Promise<LoadedVersion | null> {
  const found = (await listPrimaryOwnersAs(ctx)).find((o) => o.email === email.trim().toLowerCase());
  return found ? fetchVersion(ctx.supabase, found.versionId) : null;
}
