/**
 * Purpose: DELETE /api/profiles/[id]/versions/[versionId]: the signed-in user deletes one version of their OWN profile. The
 * database (delete_own_version) refuses everyone but the owner; deleting the last version deletes the whole profile, and
 * the answer says so ({ ok, profileDeleted }) so the page can go back to My Profiles.
 */
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ProfileNotFoundError, deleteVersion } from "@/lib/db/profiles";
import { allowRequest } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string; versionId: string }> }) {
  const user = await getCurrentUser();
  if (!user) return err(401, "UNAUTHENTICATED", "Please sign in to continue.");
  if (!allowRequest(`delete:${user.id}`, 60, 10 * 60 * 1000)) return err(429, "RATE_LIMITED", "Too many requests. Please wait a moment.");
  const { id, versionId } = await params;
  try {
    const { profileDeleted } = await deleteVersion(id, versionId);
    return NextResponse.json({ ok: true, profileDeleted });
  } catch (e) {
    if (e instanceof ProfileNotFoundError) return err(404, "NOT_FOUND", "We could not find that version.");
    console.error("[profiles] delete version failed");
    return err(500, "DELETE_FAILED", "We could not delete this version. Please try again.");
  }
}
