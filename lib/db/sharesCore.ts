/**
 * Purpose: sharing profiles inside the app, written against an explicit DbContext (a user-session Supabase client + the verified
 * user id), like ./profilesCore.ts, so tests can call it with a seeded user's session; app code uses ./shares.ts. Everything goes
 * through the database functions of supabase/migrations/20261208120200_profile_shares.sql: the person's own session shares their own
 * versions (managers and admins: primary profiles too), reads their shares, opens one shared version and revokes what they sent.
 * Leads and People Partners send through the service-role function (lib/sync/adminClient.ts, decided by lib/shareAccess.ts).
 * If the functions are not on this database (the migration was not run) every call ends in SharingUnavailableError, never a crash.
 * Server-only. Never logs profile content, emails or messages.
 */
import "server-only";
import { z } from "zod";
import { ForbiddenError, parseLoadedVersion, type DbContext, type LoadedVersion } from "./profilesCore";

/** Sharing is not set up on this database (the sharing migration was not run). */
export class SharingUnavailableError extends Error {
  constructor() {
    super("SHARING_UNAVAILABLE");
    this.name = "SharingUnavailableError";
  }
}

/** The request was refused for a reason the sender can fix; the message is one of the database's own plain sentences. */
export class ShareInvalidError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ShareInvalidError";
  }
}

/** The only texts of the database's own (errcode 22023) refusals that are shown as they are. */
const SAFE_REFUSAL = /^(Choose between \d+ and \d+ (profiles|recipients)|The message is too long|You cannot share with yourself|Every recipient must be an InfoBeans email address)/;

/** Turns a database error into ours: forbidden, fixable by the sender, unavailable, or a generic failure with a short code only. */
export function mapShareError(error: { code?: string; message?: string }): never {
  const code = error.code ?? "";
  if (code === "42501") throw new ForbiddenError();
  if (code === "22023" && SAFE_REFUSAL.test(error.message ?? "")) throw new ShareInvalidError(error.message as string);
  if (code === "PGRST202" || code === "42883" || code === "42P01") throw new SharingUnavailableError();
  throw new Error(`SHARE_FAILED:${/^[A-Za-z0-9]{1,10}$/.test(code) ? code : "unknown"}`);
}

export type SharedWithMe = {
  shareId: string;
  versionId: string;
  senderName: string;
  senderEmail: string;
  message: string;
  sharedAt: string;
  viewed: boolean;
  name: string;
  jobTitle: string;
  experienceSummary: string;
};

export type SentShare = {
  shareId: string;
  versionId: string;
  recipientEmail: string;
  message: string;
  sharedAt: string;
  viewedAt: string | null;
  revokedAt: string | null;
  name: string;
  jobTitle: string;
};

export type SharedVersion = {
  version: LoadedVersion;
  share: { shareId: string; sharedBy: string; sharedByEmail: string; message: string; sharedAt: string };
};

const withMeRow = z.object({
  share_id: z.string(),
  version_id: z.string(),
  sender_name: z.string().nullable(),
  sender_email: z.string(),
  message: z.string().nullable(),
  shared_at: z.string(),
  viewed: z.boolean(),
  name: z.string().nullable(),
  job_title: z.string().nullable(),
  experience_summary: z.string().nullable(),
});
const sentRow = z.object({
  share_id: z.string(),
  version_id: z.string(),
  recipient_email: z.string(),
  message: z.string().nullable(),
  shared_at: z.string(),
  viewed_at: z.string().nullable(),
  revoked_at: z.string().nullable(),
  name: z.string().nullable(),
  job_title: z.string().nullable(),
});
const countsRow = z.object({ received: z.number(), unread: z.number() });

/** Shares saved versions with these recipients as the signed-in person (the owner, or a manager / admin for primary profiles). */
export async function shareVersionsAs({ supabase }: DbContext, versionIds: string[], recipients: string[], message: string): Promise<number> {
  const { data, error } = await supabase.rpc("share_profile_versions", { p_version_ids: versionIds, p_recipients: recipients, p_message: message });
  if (error) mapShareError(error);
  return typeof data === "number" ? data : 0;
}

/** Revokes a share the signed-in person sent (ForbiddenError for anything else). */
export async function revokeShareAs({ supabase }: DbContext, shareId: string): Promise<void> {
  const { error } = await supabase.rpc("revoke_profile_share", { p_share_id: shareId });
  if (error) mapShareError(error);
}

/** Profiles shared with the signed-in person, newest first (revoked ones are not listed). */
export async function listSharesWithMeAs({ supabase }: DbContext): Promise<SharedWithMe[]> {
  const { data, error } = await supabase.rpc("list_shares_with_me");
  if (error) mapShareError(error);
  const parsed = z.array(withMeRow).safeParse(data ?? []);
  if (!parsed.success) throw new Error("SHARE_FAILED:shape");
  return parsed.data.map((r) => ({
    shareId: r.share_id,
    versionId: r.version_id,
    senderName: (r.sender_name ?? "").trim() || r.sender_email,
    senderEmail: r.sender_email,
    message: r.message ?? "",
    sharedAt: r.shared_at,
    viewed: r.viewed,
    name: r.name ?? "",
    jobTitle: r.job_title ?? "",
    experienceSummary: r.experience_summary ?? "",
  }));
}

/** What the signed-in person has shared, newest first, with who opened it and what was revoked. */
export async function listSharesSentAs({ supabase }: DbContext): Promise<SentShare[]> {
  const { data, error } = await supabase.rpc("list_shares_sent");
  if (error) mapShareError(error);
  const parsed = z.array(sentRow).safeParse(data ?? []);
  if (!parsed.success) throw new Error("SHARE_FAILED:shape");
  return parsed.data.map((r) => ({
    shareId: r.share_id,
    versionId: r.version_id,
    recipientEmail: r.recipient_email,
    message: r.message ?? "",
    sharedAt: r.shared_at,
    viewedAt: r.viewed_at,
    revokedAt: r.revoked_at,
    name: r.name ?? "",
    jobTitle: r.job_title ?? "",
  }));
}

/** One shared profile as the recipient sees it (the first look marks it viewed); null when it is not theirs or was revoked. */
export async function getSharedVersionAs({ supabase }: DbContext, shareId: string): Promise<SharedVersion | null> {
  const { data, error } = await supabase.rpc("get_shared_version", { p_share_id: shareId });
  if (error) mapShareError(error);
  if (data === null || data === undefined) return null;
  const version = parseLoadedVersion(data);
  const j = data as { shareId?: unknown; sharedBy?: unknown; sharedByEmail?: unknown; message?: unknown; sharedAt?: unknown };
  if (!version || typeof j.shareId !== "string") return null;
  return {
    version,
    share: {
      shareId: j.shareId,
      sharedBy: typeof j.sharedBy === "string" ? j.sharedBy : "",
      sharedByEmail: typeof j.sharedByEmail === "string" ? j.sharedByEmail : "",
      message: typeof j.message === "string" ? j.message : "",
      sharedAt: typeof j.sharedAt === "string" ? j.sharedAt : "",
    },
  };
}

/** How many profiles are shared with the signed-in person and how many they have not opened yet (for the header). */
export async function shareCountsAs({ supabase }: DbContext): Promise<{ received: number; unread: number }> {
  const { data, error } = await supabase.rpc("my_share_counts");
  if (error) mapShareError(error);
  const parsed = countsRow.safeParse(Array.isArray(data) ? data[0] : data);
  return parsed.success ? parsed.data : { received: 0, unread: 0 };
}

/** The owner's email of a version shared with the signed-in person (for the PDF file name), or null. */
export async function sharedVersionOwnerEmailAs({ supabase }: DbContext, versionId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("shared_version_owner_email", { p_version_id: versionId });
  if (error) mapShareError(error);
  return typeof data === "string" ? data : null;
}
