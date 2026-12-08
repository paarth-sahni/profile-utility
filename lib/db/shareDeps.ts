/**
 * Purpose: wires lib/shareSend.ts to the real world for one request: the signed-in person's session (shares, the primary
 * versions managers and admins resolve with Row Level Security), the Teams data (a lead's team, every employee) and the
 * service-role function for leads and People Partners (reached only through lib/db/teamProfiles.ts, the lead-reads module that
 * may use lib/sync/adminClient.ts, the only place that holds the key).
 * Used by POST /api/shares. Server-only. Never logs emails or content.
 */
import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { accessFor } from "@/lib/teamAccess";
import { teams } from "@/lib/teamsClient";
import type { SendDeps } from "@/lib/shareSend";
import { listPrimaryOwnersAs } from "./profilesCore";
import { shareVersionsAs } from "./sharesCore";
import { primaryVersionIdsViaService, shareVersionsViaService } from "./teamProfiles";

const lowerSet = (list: { email: string }[]): Set<string> => new Set(list.map((e) => e.email.toLowerCase()));

export async function realSendDeps(user: CurrentUser): Promise<SendDeps> {
  const access = await accessFor(user, teams);
  const ctx = { supabase: await createSupabaseServerClient(), userId: user.id };
  return {
    user: { email: user.email, role: user.role },
    access,
    teamEmails: async () => {
      const r = await teams.team(user.email);
      return r.ok ? lowerSet(r.data) : null;
    },
    employeeEmails: async () => {
      const r = await teams.all();
      return r.ok ? lowerSet(r.data) : null;
    },
    sessionShare: (versionIds, recipients, message) => shareVersionsAs(ctx, versionIds, recipients, message),
    sessionPrimaryVersions: async (emails) => {
      const wanted = new Set(emails);
      return new Map((await listPrimaryOwnersAs(ctx)).filter((o) => wanted.has(o.email)).map((o) => [o.email, o.versionId]));
    },
    servicePrimaryVersions: (emails) => primaryVersionIdsViaService(emails),
    serviceShare: (senderEmail, versionIds, recipients, message) => shareVersionsViaService(senderEmail, versionIds, recipients, message),
  };
}
