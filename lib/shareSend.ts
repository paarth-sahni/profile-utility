/**
 * Purpose: carries out one "share" request after the access has been decided (lib/shareAccess.ts): which database call to use, how
 * a person's primary profile becomes the version to share, and how failures become a status and a plain sentence for the dialog.
 * Everything it needs from the outside (the Teams sets, the session and service database calls) is passed in as `deps`, so every
 * branch is unit-tested with fakes (lib/shareSend.test.ts); app/api/shares/route.ts wires the real ones. Never logs emails or content.
 */
import { planSend } from "./shareAccess";
import { SHARE_MESSAGES, type ShareRequest } from "./shares";
import { isPeoplePartner, isStaffRole, type TeamAccess } from "./teamAccess";

export type SendDeps = {
  user: { email: string; role: string };
  access: TeamAccess;
  /** The signed-in person's team (lower-case emails), or null when the Teams data could not be read. */
  teamEmails: () => Promise<ReadonlySet<string> | null>;
  /** Every active employee (lower-case emails), or null when the Teams data could not be read. */
  employeeEmails: () => Promise<ReadonlySet<string> | null>;
  /** The signed-in person's own session: shares versions they own (managers and admins: primary profiles' current versions too). */
  sessionShare: (versionIds: string[], recipients: string[], message: string) => Promise<number>;
  /** email -> current primary version id, read with the signed-in person's session (managers, admins). */
  sessionPrimaryVersions: (emails: string[]) => Promise<ReadonlyMap<string, string>>;
  /** email -> current primary version id, read with the service role (leads, People Partners). */
  servicePrimaryVersions: (emails: string[]) => Promise<ReadonlyMap<string, string>>;
  /** The service-role send for leads and People Partners (the sender is identified by email). */
  serviceShare: (senderEmail: string, versionIds: string[], recipients: string[], message: string) => Promise<number>;
};

export type SendResult = { ok: true; shared: number } | { ok: false; status: number; message: string };

const fail = (status: number, message: string): SendResult => ({ ok: false, status, message });

/** The class name stands in for instanceof, so this file needs no server-only import. */
function fromError(e: unknown): SendResult {
  const name = e instanceof Error ? e.name : "";
  if (name === "ForbiddenError") return fail(403, SHARE_MESSAGES.FORBIDDEN);
  if (name === "ShareInvalidError" && e instanceof Error) return fail(400, e.message);
  if (name === "SharingUnavailableError") return fail(503, SHARE_MESSAGES.UNAVAILABLE);
  return fail(500, SHARE_MESSAGES.FAILED);
}

/** Resolves people to the versions to share; null when one of them has no primary profile. */
function versionsOf(emails: string[], found: ReadonlyMap<string, string>): string[] | null {
  const ids = emails.map((e) => found.get(e));
  return ids.every((id): id is string => typeof id === "string") ? ids : null;
}

export async function sendShares(deps: SendDeps, req: ShareRequest): Promise<SendResult> {
  try {
    const { role } = deps.user;
    const people = req.ownerEmails.length > 0;
    const partner = isPeoplePartner(role);
    const needsEmployees = people && partner;
    const needsTeam = people && !partner && !isStaffRole(role) && deps.access.level === "lead";
    const [employees, team] = await Promise.all([needsEmployees ? deps.employeeEmails() : null, needsTeam ? deps.teamEmails() : null]);

    const plan = planSend({ role, access: deps.access, versionIds: req.versionIds, ownerEmails: req.ownerEmails, team, employees });
    switch (plan.kind) {
      case "own":
        return { ok: true, shared: await deps.sessionShare(plan.versionIds, req.recipients, req.message) };
      case "session": {
        const versions = versionsOf(plan.emails, await deps.sessionPrimaryVersions(plan.emails));
        if (!versions) return fail(409, SHARE_MESSAGES.NO_PROFILE);
        return { ok: true, shared: await deps.sessionShare(versions, req.recipients, req.message) };
      }
      case "service": {
        const versions = versionsOf(plan.emails, await deps.servicePrimaryVersions(plan.emails));
        if (!versions) return fail(409, SHARE_MESSAGES.NO_PROFILE);
        return { ok: true, shared: await deps.serviceShare(deps.user.email, versions, req.recipients, req.message) };
      }
      case "refused":
        switch (plan.reason) {
          case "outside_team":
            return fail(403, SHARE_MESSAGES.OUTSIDE_TEAM);
          case "unknown_person":
            return fail(400, SHARE_MESSAGES.UNKNOWN_PERSON);
          case "unavailable":
            return fail(503, SHARE_MESSAGES.TEAM_DATA);
          case "invalid":
            return fail(400, "Choose the profiles to share.");
          default:
            return fail(403, SHARE_MESSAGES.OWN_ONLY);
        }
    }
  } catch (e) {
    return fromError(e);
  }
}
