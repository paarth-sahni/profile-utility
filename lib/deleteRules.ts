/**
 * Purpose: the rules for deleting a profile or a version, as the app's screens need them (which dialog text, where to go
 * afterwards). The database enforces the same rules itself (supabase/migrations/20261204120000_owner_deletes.sql:
 * delete_own_profile, delete_own_version), and supabase/tests/db.test.ts proves it does; these pure copies are
 * unit-tested in lib/deleteRules.test.ts. No React, no database.
 */
import { versionName } from "./versionLabel";

/** Only the owner deletes, whatever the caller's role (a lead, a manager or an admin deletes only their own in the app). */
export function canDelete(callerId: string | null | undefined, ownerId: string): boolean {
  return !!callerId && callerId === ownerId;
}

export interface VersionRef {
  id: string;
  versionNo: number;
}

/**
 * What deleting version `targetId` does: the LAST remaining version takes the whole profile with it; otherwise only the
 * version goes, and when it was the current one, the newest remaining version becomes current.
 */
export function planVersionDelete(
  versions: readonly VersionRef[],
  targetId: string,
  currentId: string | null,
): { deletesProfile: true } | { deletesProfile: false; newCurrentId: string | null } {
  const remaining = versions.filter((v) => v.id !== targetId);
  if (remaining.length === 0) return { deletesProfile: true };
  if (currentId !== null && currentId !== targetId) return { deletesProfile: false, newCurrentId: currentId };
  const newest = remaining.reduce((a, b) => (b.versionNo > a.versionNo ? b : a));
  return { deletesProfile: false, newCurrentId: newest.id };
}

/** The owner's primary profile after deleting `deletedId`: none when the primary itself was deleted (no other is picked). */
export function primaryAfterDelete(primaryId: string | null, deletedId: string): string | null {
  return primaryId === deletedId ? null : primaryId;
}

export const DELETE_PROFILE_DIALOG = {
  title: "Delete this profile?",
  message: "This deletes the profile and all its versions. This can't be undone.",
  confirmLabel: "Yes, delete",
} as const;

/** The "Delete Version N?" dialog; deleting the only version says that the whole profile goes with it. */
export function deleteVersionDialog(versionNo: number, isLastVersion: boolean): { title: string; message: string; confirmLabel: string } {
  return {
    title: `Delete ${versionName(versionNo)}?`,
    message: isLastVersion
      ? "This is the only version, so the whole profile will be deleted. This can't be undone."
      : "This version will be removed from the history. This can't be undone.",
    confirmLabel: "Yes, delete",
  };
}
