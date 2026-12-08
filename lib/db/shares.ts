/**
 * Purpose: server-side sharing for pages and route handlers. Each function builds a user-session Supabase client from the request (so
 * Row Level Security and the database functions see the signed-in person) and delegates to ./sharesCore.ts. Server-only.
 * Never log profile content, emails or messages.
 */
import "server-only";
import { cache } from "react";
import { getCurrentUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  getSharedVersionAs,
  listSharesSentAs,
  listSharesWithMeAs,
  revokeShareAs,
  shareCountsAs,
  shareVersionsAs,
  sharedVersionOwnerEmailAs,
  type SentShare,
  type SharedVersion,
  type SharedWithMe,
} from "./sharesCore";
import type { DbContext } from "./profilesCore";

export { ShareInvalidError, SharingUnavailableError } from "./sharesCore";
export type { SentShare, SharedVersion, SharedWithMe };

async function ctx(): Promise<DbContext> {
  const user = await getCurrentUser();
  if (!user) throw new Error("UNAUTHENTICATED");
  return { supabase: await createSupabaseServerClient(), userId: user.id };
}

export async function shareVersions(versionIds: string[], recipients: string[], message: string): Promise<number> {
  return shareVersionsAs(await ctx(), versionIds, recipients, message);
}
export async function revokeShare(shareId: string): Promise<void> {
  return revokeShareAs(await ctx(), shareId);
}
export async function listSharesWithMe(): Promise<SharedWithMe[]> {
  return listSharesWithMeAs(await ctx());
}
export async function listSharesSent(): Promise<SentShare[]> {
  return listSharesSentAs(await ctx());
}
export async function getSharedVersion(shareId: string): Promise<SharedVersion | null> {
  return getSharedVersionAs(await ctx(), shareId);
}
export async function shareCounts(): Promise<{ received: number; unread: number }> {
  return shareCountsAs(await ctx());
}
export async function sharedVersionOwnerEmail(versionId: string): Promise<string | null> {
  return sharedVersionOwnerEmailAs(await ctx(), versionId);
}

/**
 * The counts for the header and the Hub's access, once per request, and never a failure: when sharing is not set up on this
 * database (the migration was not run) or anything goes wrong, nothing is shared with the person as far as the page is concerned.
 */
export const shareCountsSafe = cache(async (): Promise<{ received: number; unread: number }> => {
  try {
    return await shareCounts();
  } catch {
    return { received: 0, unread: 0 };
  }
});
