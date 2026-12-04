/**
 * Purpose: DELETE /api/profiles/[id]: the signed-in user deletes one of their OWN profiles with all its versions. The
 * database (delete_own_profile) takes the owner from the session and refuses everyone else, whatever their role; this route
 * only checks the session and maps errors to plain messages. A deleted primary profile leaves the user with no primary.
 */
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ProfileNotFoundError, deleteProfile } from "@/lib/db/profiles";
import { allowRequest } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return err(401, "UNAUTHENTICATED", "Please sign in to continue.");
  if (!allowRequest(`delete:${user.id}`, 60, 10 * 60 * 1000)) return err(429, "RATE_LIMITED", "Too many requests. Please wait a moment.");
  const { id } = await params;
  try {
    await deleteProfile(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ProfileNotFoundError) return err(404, "NOT_FOUND", "We could not find that profile.");
    console.error("[profiles] delete failed");
    return err(500, "DELETE_FAILED", "We could not delete this profile. Please try again.");
  }
}
