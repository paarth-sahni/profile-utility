/**
 * Purpose: POST /api/shares — shares profiles with other people INSIDE the app (nothing is emailed). The body names what to share
 * (`versionIds` of your own saved versions, or `ownerEmails` of people whose primary profile to share from the Profile Hub), the
 * `recipients` (InfoBeans emails) and an optional `message`. Who may share what is decided on the server (lib/shareAccess.ts,
 * carried out by lib/shareSend.ts) and checked again by the database. Answers { shared: <number of shares made> } or a plain message.
 */
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isAllowedEmail } from "@/lib/authRules";
import { realSendDeps } from "@/lib/db/shareDeps";
import { allowRequest } from "@/lib/rateLimit";
import { sendShares } from "@/lib/shareSend";
import { parseShareRequest, SHARE_MESSAGES } from "@/lib/shares";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return err(401, "UNAUTHENTICATED", "Please sign in to continue.");
  if (!allowRequest(`share:${user.id}`, 30, 10 * 60 * 1000)) return err(429, "RATE_LIMITED", SHARE_MESSAGES.RATE_LIMITED);

  let body: unknown;
  try {
    if (Number(request.headers.get("content-length") ?? 0) > 20_000) return err(413, "TOO_LARGE", "That request is too large.");
    body = await request.json();
  } catch {
    return err(400, "BAD_REQUEST", "We could not read that request.");
  }
  const parsed = parseShareRequest(body, isAllowedEmail);
  if (!parsed.ok) return err(400, "BAD_REQUEST", parsed.message);

  try {
    const result = await sendShares(await realSendDeps(user), parsed.value);
    if (!result.ok) return err(result.status, "SHARE_REFUSED", result.message);
    return NextResponse.json({ shared: result.shared });
  } catch {
    console.error("[shares] could not share");
    return err(500, "SHARE_FAILED", SHARE_MESSAGES.FAILED);
  }
}
