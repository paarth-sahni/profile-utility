/**
 * Purpose: server-side profile persistence for pages and route handlers. Each function builds a
 * user-session Supabase client from the request (so Row Level Security applies) and delegates to
 * ./profilesCore.ts, where the logic lives. Server-only. Never log profile content.
 */
import "server-only";
import { getCurrentUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { SavePayload } from "@/lib/profilePayload";
import {
  deleteProfileAs,
  deleteVersionAs,
  getMyPrimaryProfileIdAs,
  getMyProfileAs,
  getProfileForManagerAs,
  getVersionAs,
  getVersionForManagerAs,
  listMyProfilesAs,
  saveVersionAs,
  searchProfilesByNameAs,
  setPrimaryProfileAs,
  type DbContext,
  type LoadedVersion,
  type ManagedProfileSummary,
  type ProfileSummary,
  type VersionSummary,
} from "./profilesCore";

export { ExternalNotSavedError, ForbiddenError, ProfileNotFoundError } from "./profilesCore";
export type { DbContext, LoadedVersion, ManagedProfileSummary, ProfileSummary, VersionSummary };

async function ctx(): Promise<DbContext> {
  const user = await getCurrentUser();
  if (!user) throw new Error("UNAUTHENTICATED");
  return { supabase: await createSupabaseServerClient(), userId: user.id };
}

/** Deletes one of my own profiles with all its versions. */
export async function deleteProfile(id: string): Promise<void> {
  return deleteProfileAs(await ctx(), id);
}

/** Deletes one version of my own profile; the last version takes the profile with it. */
export async function deleteVersion(profileId: string, versionId: string): Promise<{ profileDeleted: boolean }> {
  return deleteVersionAs(await ctx(), profileId, versionId);
}

/** Saves a new immutable version (creating the profile when `payload.profileId` is empty). */
export async function saveVersion(payload: SavePayload): Promise<{ profileId: string; versionId: string; versionNo: number; isPrimary: boolean }> {
  return saveVersionAs(await ctx(), payload);
}

export async function getMyPrimaryProfileId(): Promise<string | null> {
  return getMyPrimaryProfileIdAs(await ctx());
}

export async function setPrimaryProfile(id: string): Promise<void> {
  return setPrimaryProfileAs(await ctx(), id);
}

/** The signed-in user's own profiles, newest first. */
export async function listMyProfiles(): Promise<ProfileSummary[]> {
  return listMyProfilesAs(await ctx());
}

/** One of the user's own profiles with its version history; null if missing or not theirs. */
export async function getMyProfile(id: string): Promise<{ profile: ProfileSummary; versions: VersionSummary[]; latestVersionId: string | null } | null> {
  return getMyProfileAs(await ctx(), id);
}

/** Loads one saved version; null unless it belongs to the signed-in user. */
export async function getVersion(versionId: string): Promise<LoadedVersion | null> {
  return getVersionAs(await ctx(), versionId);
}

/** Manager/admin only (throws ForbiddenError otherwise): trigram name search; empty query = most recent. */
export async function searchProfilesByName(query: string): Promise<ManagedProfileSummary[]> {
  return searchProfilesByNameAs(await ctx(), query);
}

/** Manager/admin only: any profile with its version history. */
export async function getProfileForManager(id: string): Promise<{ profile: ManagedProfileSummary; latestVersionId: string | null } | null> {
  return getProfileForManagerAs(await ctx(), id);
}

/** Manager/admin only: one version of any profile, for the read-only view. */
export async function getVersionForManager(versionId: string): Promise<LoadedVersion | null> {
  return getVersionForManagerAs(await ctx(), versionId);
}
