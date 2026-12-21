/**
 * Purpose: what a request to share profiles may contain, checked the same way for the API route (server) and the share dialog
 * (browser), pure and unit-tested in lib/shares.test.ts. A request names WHAT to share, either saved versions of your own
 * (`versionIds`) or people whose primary profile to share (`ownerEmails`, from the Profile Hub), plus the recipients' email
 * addresses and an optional message. The limits mirror the database's (supabase/migrations/20261208120200_profile_shares.sql).
 * `isCompanyEmail` is passed in because the allowed domain comes from the server's settings.
 */

export const MAX_PROFILES = 25;
export const MAX_RECIPIENTS = 25;
export const MAX_MESSAGE = 500;

export type ShareRequest = {
  versionIds: string[];
  ownerEmails: string[];
  recipients: string[];
  message: string;
};
export type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

const EMAIL = /^[^@\s]{1,64}@[^@\s]{1,190}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const clean = (v: unknown): string[] | null => (Array.isArray(v) && v.every((x) => typeof x === "string") ? (v as string[]) : null);
const unique = (list: string[]): string[] => [...new Set(list)];

/** Lower-cased, trimmed, de-duplicated recipient emails, or the reason they cannot be used. */
export function normalizeRecipients(input: unknown, isCompanyEmail: (email: string) => boolean): Parsed<string[]> {
  const list = clean(input);
  if (list === null) return { ok: false, message: "Choose who to share with." };
  const emails = unique(list.map((e) => e.trim().toLowerCase()).filter((e) => e !== ""));
  if (emails.length === 0) return { ok: false, message: "Choose who to share with." };
  if (emails.length > MAX_RECIPIENTS) return { ok: false, message: `You can share with up to ${MAX_RECIPIENTS} people at a time.` };
  if (emails.some((e) => !EMAIL.test(e) || !isCompanyEmail(e))) return { ok: false, message: "Every recipient must be an InfoBeans email address." };
  return { ok: true, value: emails };
}

/** A request body as a ShareRequest, or a plain sentence saying what is wrong. */
export function parseShareRequest(body: unknown, isCompanyEmail: (email: string) => boolean): Parsed<ShareRequest> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, message: "We could not read that request." };
  const b = body as Record<string, unknown>;

  const versionIds = b.versionIds === undefined ? [] : clean(b.versionIds);
  const ownerEmails = b.ownerEmails === undefined ? [] : clean(b.ownerEmails);
  if (versionIds === null || ownerEmails === null) return { ok: false, message: "We could not read that request." };
  const ids = unique(versionIds.map((v) => v.trim().toLowerCase()).filter((v) => v !== ""));
  const owners = unique(ownerEmails.map((e) => e.trim().toLowerCase()).filter((e) => e !== ""));
  if ((ids.length > 0) === (owners.length > 0)) return { ok: false, message: "Choose the profiles to share." };
  if (ids.length > MAX_PROFILES || owners.length > MAX_PROFILES) return { ok: false, message: `You can share up to ${MAX_PROFILES} profiles at a time.` };
  if (ids.some((v) => !UUID.test(v))) return { ok: false, message: "We could not read that request." };
  if (owners.some((e) => !EMAIL.test(e))) return { ok: false, message: "We could not read that request." };

  const recipients = normalizeRecipients(b.recipients, isCompanyEmail);
  if (!recipients.ok) return recipients;

  const raw = b.message === undefined || b.message === null ? "" : b.message;
  if (typeof raw !== "string") return { ok: false, message: "We could not read that request." };
  const message = raw.trim();
  if (message.length > MAX_MESSAGE) return { ok: false, message: `The message can be up to ${MAX_MESSAGE} characters.` };

  return { ok: true, value: { versionIds: ids, ownerEmails: owners, recipients: recipients.value, message } };
}

/** Plain sentences for the ways sending can fail (the API maps its errors to these; the dialog shows them). */
export const SHARE_MESSAGES = {
  FORBIDDEN: "You can't share that profile.",
  OWN_ONLY: "You can only share your own profiles.",
  OUTSIDE_TEAM: "You can only share the profiles of people in your team.",
  UNKNOWN_PERSON: "One of the selected people could not be found in the team data.",
  NO_PROFILE: "Someone you selected has no profile to share yet. Reselect and try again.",
  TEAM_DATA: "The team data could not be read right now. Please try again in a few minutes.",
  UNAVAILABLE: "Sharing isn't available on this system yet.",
  FAILED: "We could not share the profile. Please try again.",
  RATE_LIMITED: "You have shared a lot in a short time. Please wait a few minutes and try again.",
} as const;
