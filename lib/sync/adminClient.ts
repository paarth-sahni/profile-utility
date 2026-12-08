/**
 * Purpose: the ONLY place in the application that reads SUPABASE_SERVICE_ROLE_KEY (lib/syncSecurity.test.ts enforces
 * this by scanning the source). It gives the sync runner the three database functions it needs and nothing else:
 * it never uses `.from()`, so it cannot read or edit any table directly. Besides the sync it exposes read-only calls: the names the
 * profile check enforces, the scheduler's settings, and (createLeadProfileSource) the primary-profile reads for LEADS, whom
 * only the server can recognise (lib/teamAccess.ts decides first; supabase/migrations/20261122120000_lead_profile_reads.sql). What it may change is decided by the
 * security-definer functions of supabase/migrations/20261023120100_compliance_rpcs.sql, which only service_role can run.
 * Server-only. The key is never logged, never sent to the browser and never part of an error message.
 */
import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { RegistryName } from "../compliance/match";
import { parseFacetRows, type ProfileFacet } from "../profileFacets";
import { SyncError } from "./errors";
import type { ApplyResult, BeginRunInput, FinishRunInput, RegistrySource, SchedulerSource, SchedulerState, SnapshotPayload, SyncDb } from "./types";

function serviceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url) throw new SyncError("CONFIG", "NEXT_PUBLIC_SUPABASE_URL is not set.");
  if (!key) throw new SyncError("CONFIG", "SUPABASE_SERVICE_ROLE_KEY is not set.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
}

/** Database errors become our codes. The text from the database is dropped: it can contain names. */
function dbError(error: { code?: string } | null): SyncError {
  switch (error?.code) {
    case "55006":
      return new SyncError("RUN_IN_PROGRESS");
    case "54000":
      return new SyncError("RUN_LIMIT");
    default:
      return new SyncError("DB_ERROR");
  }
}

export function createSyncDb(client: SupabaseClient = serviceClient()): SyncDb {
  return {
    async beginRun(input: BeginRunInput) {
      const { data, error } = await client.rpc("compliance_begin_run", {
        p_trigger: input.trigger,
        p_triggered_by: input.triggeredBy,
        p_scheduled_for: input.scheduledFor,
      });
      const row = Array.isArray(data) ? data[0] : data;
      if (error || !row?.run_id) throw dbError(error);
      return { runId: String(row.run_id), attempt: Number(row.attempt) };
    },

    async applySnapshot(runId: string, snapshot: SnapshotPayload): Promise<ApplyResult> {
      const { data, error } = await client.rpc("compliance_apply_snapshot", { p_run_id: runId, p_snapshot: snapshot });
      if (error || !data) throw dbError(error);
      return data as ApplyResult;
    },

    async finishRun(input: FinishRunInput) {
      const { error } = await client.rpc("compliance_finish_run", {
        p_run_id: input.runId,
        p_status: input.status,
        p_tabs_discovered: input.tabsDiscovered,
        p_tabs_scanned: input.tabsScanned,
        p_tabs_failed: input.tabsFailed,
        p_tab_report: input.tabReport,
        p_anomalies: input.anomalies,
        p_error_code: input.errorCode,
        p_error_summary: input.errorSummary,
      });
      if (error) throw dbError(error);
    },
  };
}

/** The names the profile check enforces. Read through compliance_registry_names(): employees cannot call it, only this key can. */
export function createRegistrySource(client: SupabaseClient = serviceClient()): RegistrySource {
  return {
    async fetchNames(): Promise<RegistryName[]> {
      const { data, error } = await client.rpc("compliance_registry_names");
      if (error || !Array.isArray(data)) throw dbError(error);
      return (data as { id: string; name: string; types: string[] }[]).map((r) => ({ id: r.id, name: r.name, types: r.types as RegistryName["types"] }));
    },
  };
}

/** Settings and the latest run of a day, for the scheduled job. */
export function createSchedulerSource(client: SupabaseClient = serviceClient()): SchedulerSource {
  return {
    async state(day: string): Promise<SchedulerState | null> {
      const { data, error } = await client.rpc("compliance_scheduler_state", { p_day: day });
      if (error) throw dbError(error);
      return (data as SchedulerState | null) ?? null;
    },
  };
}

/**
 * Primary-profile reads for a LEAD (someone with reportees in the Teams data, whose app role may be team_member). The caller
 * must have decided the access first (lib/db/teamProfiles.ts after lib/teamAccess.ts): these functions do not check it.
 */
export type LeadProfileSource = {
  /** get_profile_version's shape plus profileId / versionId, or null when the person has no primary profile. */
  primaryProfile(email: string): Promise<unknown>;
  /** Which of these emails (lower case) own a primary profile. */
  primaryProfileEmails(emails: string[]): Promise<string[]>;
  /** The owner's email (lower case) of a saved version, or null. */
  versionOwnerEmail(versionId: string): Promise<string | null>;
  /** Job title, experience line and technologies of the primary profiles among these emails (at most FACET_CHUNK per call). */
  profileFacets(emails: string[]): Promise<ProfileFacet[]>;
  /** The current version id of the primary profile of each of these emails that has one (team_primary_version_ids). */
  primaryVersionIds(emails: string[]): Promise<{ email: string; versionId: string }[]>;
  /**
   * Shares primary profiles' current versions as the sender (a lead or People Partner, whose targets the server has already checked;
   * team_share_profile_versions re-checks the versions). The database's error code and message are returned as they are: the caller
   * (lib/db/sharesCore.ts mapShareError) shows only its own known sentences and drops the rest.
   */
  shareVersions(senderEmail: string, versionIds: string[], recipients: string[], message: string): Promise<{ ok: true; count: number } | { ok: false; code: string; message: string }>;
};

export function createLeadProfileSource(client: SupabaseClient = serviceClient()): LeadProfileSource {
  return {
    async primaryProfile(email) {
      const { data, error } = await client.rpc("team_primary_profile", { p_email: email });
      if (error) throw dbError(error);
      return data ?? null;
    },
    async primaryProfileEmails(emails) {
      const { data, error } = await client.rpc("team_primary_profile_emails", { p_emails: emails });
      if (error || !Array.isArray(data)) throw dbError(error);
      return (data as unknown[]).filter((e): e is string => typeof e === "string");
    },
    async versionOwnerEmail(versionId) {
      const { data, error } = await client.rpc("team_version_owner_email", { p_version_id: versionId });
      if (error) throw dbError(error);
      return typeof data === "string" ? data : null;
    },
    async primaryVersionIds(emails) {
      const { data, error } = await client.rpc("team_primary_version_ids", { p_emails: emails });
      if (error || !Array.isArray(data)) throw dbError(error);
      return (data as { email?: unknown; version_id?: unknown }[]).flatMap((r) => (typeof r.email === "string" && typeof r.version_id === "string" ? [{ email: r.email, versionId: r.version_id }] : []));
    },
    async shareVersions(senderEmail, versionIds, recipients, message) {
      const { data, error } = await client.rpc("team_share_profile_versions", { p_sender_email: senderEmail, p_version_ids: versionIds, p_recipients: recipients, p_message: message });
      if (error) return { ok: false, code: error.code ?? "", message: error.message ?? "" };
      return { ok: true, count: typeof data === "number" ? data : 0 };
    },
    async profileFacets(emails) {
      const { data, error } = await client.rpc("team_profile_facets", { p_emails: emails });
      const facets = error ? null : parseFacetRows(data);
      if (error || facets === null) throw dbError(error);
      return facets;
    },
  };
}
