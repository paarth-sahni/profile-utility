/**
 * Purpose: WHO may share WHAT, decided on the server before anything is shared (pure; unit-tested in lib/shareAccess.test.ts).
 *   - your own saved versions: anyone (the database checks you own them)
 *   - the primary profile of other people (from the Profile Hub):
 *       manager, admin   anyone's, with their own session (the database checks the version is a primary profile's current one)
 *       People Partner   any active employee in the Teams data, through the server-checked service function
 *       lead             people in their own team in the Teams data (direct and indirect reports), the same way
 *       everyone else    refused
 * The Teams sets are passed in (null = the Teams data could not be read), so the decision never depends on the network.
 */
import { isPeoplePartner, isStaffRole, type TeamAccess } from "./teamAccess";

export type SendPlan =
  | { kind: "own"; versionIds: string[] }
  | { kind: "session"; emails: string[] }
  | { kind: "service"; emails: string[] }
  | { kind: "refused"; reason: "forbidden" | "outside_team" | "unknown_person" | "unavailable" | "invalid" };

export type SendInput = {
  role: string;
  access: TeamAccess;
  versionIds: string[];
  ownerEmails: string[];
  /** The signed-in person's team (lower-case emails), or null when the Teams data is unavailable. */
  team: ReadonlySet<string> | null;
  /** Every active employee (lower-case emails), or null when the Teams data is unavailable. */
  employees: ReadonlySet<string> | null;
};

export function planSend(i: SendInput): SendPlan {
  if (i.versionIds.length > 0) return { kind: "own", versionIds: i.versionIds };
  const emails = i.ownerEmails;
  if (emails.length === 0) return { kind: "refused", reason: "invalid" };

  if (isPeoplePartner(i.role)) {
    if (i.employees === null) return { kind: "refused", reason: "unavailable" };
    return emails.every((e) => i.employees!.has(e)) ? { kind: "service", emails } : { kind: "refused", reason: "unknown_person" };
  }
  if (isStaffRole(i.role)) return { kind: "session", emails };
  if (i.access.level === "lead") {
    if (i.team === null) return { kind: "refused", reason: "unavailable" };
    return emails.every((e) => i.team!.has(e)) ? { kind: "service", emails } : { kind: "refused", reason: "outside_team" };
  }
  return { kind: "refused", reason: "forbidden" };
}
