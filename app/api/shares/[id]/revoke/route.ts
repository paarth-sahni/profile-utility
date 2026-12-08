/**
 * Purpose: POST /api/shares/[id]/revoke — the sender takes back a share (the recipient stops seeing it at once). The database
 * only lets the sender do this; anyone else, or an unknown or already revoked share, gets the same "not found" answer.
 */
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ForbiddenError } from "@/lib/db/profiles";
import { revokeShare, SharingUnavailableError } from "@/lib/db/shares";
import { allowRequest } from "@/lib/rateLimit";
import { SHARE_MESSAGES } from "@/lib/shares";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const err = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return err(401, "UNAUTHENTICATED", "Please sign in to continue.");
  if (!allowRequest(`revoke:${user.id}`, 60, 10 * 60 * 1000)) return err(429, "RATE_LIMITED", "Too many requests. Please wait a moment.");
  const { id } = await params;
  if (!UUID.test(id)) return err(404, "NOT_FOUND", "We could not find that share.");
  try {
    await revokeShare(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ForbiddenError) return err(404, "NOT_FOUND", "We could not find that share.");
    if (e instanceof SharingUnavailableError) return err(503, "UNAVAILABLE", SHARE_MESSAGES.UNAVAILABLE);
    console.error("[shares] could not revoke");
    return err(500, "REVOKE_FAILED", "We could not take that back. Please try again.");
  }
}
