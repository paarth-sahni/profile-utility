import type { Metadata } from "next";
import { Lexend } from "next/font/google";
import "./globals.css";
import SiteNav from "@/components/SiteNav";
import Footer from "@/components/Footer";
import { sessionExpired } from "@/lib/authRules";
import { getCurrentUser } from "@/lib/auth";
import { shareCountsSafe } from "@/lib/db/shares";
import { accessFor, canSeeTeamList, isStaffRole } from "@/lib/teamAccess";
import { teams } from "@/lib/teamsClient";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { NavUser } from "@/components/UserMenu";

const lexend = Lexend({
  variable: "--font-lexend",
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Profile Generator — InfoBeans",
  description: "Generate branded InfoBeans profile PDFs from an uploaded resume. Creating WOW!",
};

/** The signed-in user's display details (name and photo come from the Google profile). */
async function currentUser(): Promise<Omit<NavUser, "role"> | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    const u = data.user;
    if (!u?.email || sessionExpired(u.last_sign_in_at)) return null;
    const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
    const name = str(meta.full_name) ?? str(meta.name) ?? u.email.split("@")[0];
    return { name, email: u.email, avatarUrl: str(meta.avatar_url) ?? str(meta.picture) };
  } catch {
    return null;
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // The role comes from app_users through the user's own session (never from the browser or the JWT).
  // It only decides which nav links are shown; the pages and the database enforce access themselves.
  const [display, me] = await Promise.all([currentUser(), getCurrentUser()]);
  // Profile Hub: managers, admins, People Partners and leads (people with reportees in the Teams data; cached there, 10 minutes),
  // and anyone something was shared with (their Hub shows only what was shared). `unreadShares` is the count on the nav link.
  const shares = me ? await shareCountsSafe() : { received: 0, unread: 0 };
  const hub = !!me && (isStaffRole(me.role) || canSeeTeamList(await accessFor(me, teams)) || shares.received > 0);
  const user: NavUser | null = display ? { ...display, role: me?.role ?? null, hub, unreadShares: shares.unread } : null;
  return (
    <html lang="en" className={`${lexend.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-[--background] text-ink">
        <SiteNav user={user} />
        <div className="flex flex-1 flex-col">{children}</div>
        <Footer />
      </body>
    </html>
  );
}
