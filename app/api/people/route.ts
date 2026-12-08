/**
 * Purpose: GET /api/people?q= — the recipient picker's search: up to 10 active employees from the Teams data whose name, email or IB
 * code matches (lib/peopleSearch.ts), never the signed-in person. Only name, email, IB code and role are returned. Sign-in required.
 */
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { searchPeople } from "@/lib/peopleSearch";
import { allowRequest } from "@/lib/rateLimit";
import { teams } from "@/lib/teamsClient";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const err = (status: number, code: string, message: string) => NextResponse.json({ error: { code, message } }, { status });

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return err(401, "UNAUTHENTICATED", "Please sign in to continue.");
  if (!allowRequest(`people:${user.id}`, 300, 10 * 60 * 1000)) return err(429, "RATE_LIMITED", "Too many searches. Please wait a moment.");
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) return NextResponse.json({ people: [] });
  const all = await teams.all();
  if (!all.ok) return err(503, "TEAMS_UNAVAILABLE", "The team list could not be read right now.");
  return NextResponse.json({ people: searchPeople(all.data, q, user.email) });
}
