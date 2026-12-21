/**
 * Purpose: primary profiles by the owner's email, for /profile/<ib_code> and the team list, AFTER lib/teamAccess.ts allowed it.
 *   - the owner themself, managers and admins: their own session (Row Level Security applies, as on every other page);
 *   - a lead whose app role does not let RLS show other people's profiles: the service-role reads of
 *     lib/sync/adminClient.ts (createLeadProfileSource). If that key is not configured, a lead sees "unavailable".
 * Whoever calls this must have checked canOpenProfileOf / canSeeTeamList first. Server-only. Never logs profile content.
 */
import "server-only";
import { chunk, type ProfileFacet } from "@/lib/profileFacets";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createLeadProfileSource } from "@/lib/sync/adminClient";
import type { TeamAccess } from "@/lib/teamAccess";
import { getPrimaryVersionByEmailAs, listPrimaryOwnersAs, parseLoadedVersion, profileFacetsAs, type LoadedVersion } from "./profilesCore";
import { mapShareError } from "./sharesCore";

export type PrimaryProfileResult = { status: "ok"; version: LoadedVersion } | { status: "none" } | { status: "unavailable" };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Uses the user's own session (true) or the lead reads (false). */
const viaSession = (access: TeamAccess, user: { email: string }, email?: string) => access.level === "staff" || (email !== undefined && same(user.email, email));

/** The primary profile of the employee with this email. */
export async function primaryProfileOf(user: { id: string; email: string }, access: TeamAccess, email: string): Promise<PrimaryProfileResult> {
  try {
    if (viaSession(access, user, email)) {
      const version = await getPrimaryVersionByEmailAs({ supabase: await createSupabaseServerClient(), userId: user.id }, email);
      return version ? { status: "ok", version } : { status: "none" };
    }
    if (access.level !== "lead") return { status: "unavailable" }; // (callers check first; never widen access here)
    const raw = await createLeadProfileSource().primaryProfile(email);
    if (raw === null) return { status: "none" };
    const parsed = parseLoadedVersion(raw);
    return parsed ? { status: "ok", version: parsed } : { status: "unavailable" };
  } catch {
    console.error("[profile link] could not read the primary profile"); // no email, no content
    return { status: "unavailable" };
  }
}

/** Which of these emails (lower case) own a primary profile; null when that cannot be read. */
export async function primaryEmailsAmong(user: { id: string; email: string }, access: TeamAccess, emails: string[]): Promise<Set<string> | null> {
  const wanted = new Set(emails.map((e) => e.trim().toLowerCase()));
  try {
    if (viaSession(access, user)) {
      const owners = await listPrimaryOwnersAs({ supabase: await createSupabaseServerClient(), userId: user.id });
      return new Set(owners.map((o) => o.email).filter((e) => wanted.has(e)));
    }
    if (access.level !== "lead") return null;
    return new Set((await createLeadProfileSource().primaryProfileEmails([...wanted])).map((e) => e.toLowerCase()));
  } catch {
    console.error("[team list] could not read which profiles exist");
    return null;
  }
}

/**
 * Job title, experience line and technologies of the primary profiles among these emails: one entry per person who has one, so the
 * result also says who has a profile. Staff (managers, admins) read the existing tables with their own session: no database
 * change is needed. Leads use the service-role function `team_profile_facets` (supabase/migrations/20261207120000_profile_facets.sql,
 * which must be applied to the database in use); null when it cannot be read.
 */
export async function profileFacetsAmong(user: { id: string; email: string }, access: TeamAccess, emails: string[]): Promise<ProfileFacet[] | null> {
  const wanted = [...new Set(emails.map((e) => e.trim().toLowerCase()))];
  try {
    if (viaSession(access, user)) return await profileFacetsAs({ supabase: await createSupabaseServerClient(), userId: user.id }, wanted);
    if (access.level !== "lead") return null;
    const source = createLeadProfileSource();
    return (await Promise.all(chunk(wanted).map((part) => source.profileFacets(part)))).flat();
  } catch (e) {
    // no email, no content: the error's name and, for the database, its short code ("FACETS_FAILED:PGRST202" = function missing)
    const why = e instanceof Error ? (/^FACETS_FAILED(:[A-Za-z0-9]{1,10})?$/.test(e.message) ? e.message : e.name) : "unknown";
    console.error(`[team list] could not read the profile details for the filters (${why})`);
    return null;
  }
}

/** The owner's email of a saved version for a lead (the PDF file name), or null. Staff and owners use their session instead. */
export async function versionOwnerEmailForLead(access: TeamAccess, versionId: string): Promise<string | null> {
  if (access.level !== "lead") return null;
  try {
    return await createLeadProfileSource().versionOwnerEmail(versionId);
  } catch {
    return null;
  }
}

/**
 * email -> the current version of that person's primary profile, read with the service role (a lead's or People Partner's send:
 * the caller has already checked, lib/shareAccess.ts, that these people are theirs to share). People without one are left out.
 */
export async function primaryVersionIdsViaService(emails: string[]): Promise<Map<string, string>> {
  const rows = await createLeadProfileSource().primaryVersionIds(emails);
  return new Map(rows.map((r) => [r.email.toLowerCase(), r.versionId]));
}

/**
 * Shares primary profiles' current versions as `senderEmail` through the service-role function (leads and People Partners; the
 * caller has checked the targets, the database re-checks the versions). Throws ForbiddenError, ShareInvalidError or
 * SharingUnavailableError (lib/db/sharesCore.ts mapShareError); returns how many shares were made.
 */
export async function shareVersionsViaService(senderEmail: string, versionIds: string[], recipients: string[], message: string): Promise<number> {
  const res = await createLeadProfileSource().shareVersions(senderEmail, versionIds, recipients, message);
  if (!res.ok) mapShareError(res);
  return res.ok ? res.count : 0;
}
