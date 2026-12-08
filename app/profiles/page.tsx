import type { Metadata } from "next";
import Link from "next/link";
import { DeleteProfileButton } from "@/components/DeleteButtons";
import MarkPrimaryButton, { PrimaryBadge } from "@/components/MarkPrimaryButton";
import PageHero from "@/components/PageHero";
import ShareButton from "@/components/ShareButton";
import { listMyProfiles } from "@/lib/db/profiles";
import { profileDisplayName } from "@/lib/docxReady";
import { getCurrentUser } from "@/lib/auth";
import { ibCodeOf } from "@/lib/ownerCodes";
import { teams } from "@/lib/teamsClient";

export const metadata: Metadata = { title: "My Profiles — Profile Generator" };
export const dynamic = "force-dynamic";

const fmt = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

export default async function ProfilesPage() {
  const [profiles, user] = await Promise.all([listMyProfiles(), getCurrentUser()]);
  const ibCode = await ibCodeOf(teams, user?.email); // My Profiles: the owner is the signed-in user

  return (
    <div className="w-full text-ink">
      <PageHero
        title="My Profiles"
        compact
        align="left"
        action={
          <Link href="/internal" className="bg-brand-500 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-600">
            Create new profile
          </Link>
        }
      />

      <main className="page-container pb-10 pt-4">

        {profiles.length === 0 ? (
          <div className="border border-dashed border-gray-300 bg-white px-6 py-16 text-center">
            <p className="text-lg font-medium text-ink-dark">No saved profiles yet</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-ink-light">
              Upload a resume or start from a blank form, then choose <strong>Submit</strong> on the Preview &amp; Submit step. It will show
              up here.
            </p>
            <Link href="/internal" className="mt-6 inline-block bg-brand-500 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-600">
              Create your first profile
            </Link>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {profiles.map((p) => (
              <li
                key={p.id}
                data-profile-card={p.id}
                className="relative flex h-full flex-col border border-gray-200 bg-white shadow-sm transition hover:border-brand-300 hover:shadow-md"
              >
                {/* top of the card: the Primary badge, or "Mark as primary" in the same place (above the card-wide link) */}
                <div className="mx-5 mt-5 flex min-h-8 items-center justify-between gap-2">
                  <span className="relative z-10 flex">{p.isPrimary ? <PrimaryBadge /> : <MarkPrimaryButton profileId={p.id} />}</span>
                  <span className="flex items-center gap-1">
                    <span className="text-xs text-ink-light">{fmt(p.updatedAt)}</span>
                    {p.currentVersionId && <ShareButton variant="icon" source={{ versionIds: [p.currentVersionId] }} summary="this profile" />}
                    <DeleteProfileButton profileId={p.id} variant="icon" onListPage />
                  </span>
                </div>
                {/* the whole card opens the profile (the link's ::after covers it) */}
                <Link href={`/profiles/${p.id}`} className="block flex-1 p-5 pt-3 after:absolute after:inset-0">
                  <p
                    className="line-clamp-2 break-words text-base font-medium leading-snug text-ink-dark"
                    title={profileDisplayName(p.candidateName, p.jobTitle, ibCode)}
                  >
                    {profileDisplayName(p.candidateName, p.jobTitle, ibCode)}
                  </p>
                  <p className="mt-1 text-sm text-ink-light">
                    {p.versionCount} {p.versionCount === 1 ? "version" : "versions"}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
