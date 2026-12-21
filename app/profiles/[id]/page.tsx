import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteProfileButton, DeleteVersionButton } from "@/components/DeleteButtons";
import DownloadPdfButton from "@/components/DownloadPdfButton";
import MarkPrimaryButton, { PrimaryBadge } from "@/components/MarkPrimaryButton";
import ProfileViewLayout from "@/components/ProfileViewLayout";
import ShareButton from "@/components/ShareButton";
import SavedProfileDocument from "@/components/SavedProfileDocument";
import { getMyProfile, getVersion } from "@/lib/db/profiles";
import { versionName } from "@/lib/versionLabel";

export const metadata: Metadata = { title: "Profile — Profile Generator" };
export const dynamic = "force-dynamic";

const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * One of my own profiles (components/ProfileViewLayout.tsx): "← My Profiles" at the top left, the document as the
 * main column on the left, and on the right a panel that stays in view: the name card (Primary / Mark as primary, and a small Delete at the
 * right of that row), "Open in editor" (the latest version), the version history and, last, Download PDF (the version shown, the latest).
 */
export default async function ProfileDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const mine = await getMyProfile(id);
  if (!mine) notFound(); // missing OR somebody else's: same answer, nothing leaked

  const { profile, versions, latestVersionId } = mine;
  const loaded = await Promise.all(versions.map((v) => getVersion(v.id)));
  const byId = new Map(versions.map((v, i) => [v.id, loaded[i]]));
  const latest = latestVersionId ? byId.get(latestVersionId) ?? loaded[0] : loaded[0];
  const home = profile.template === "internal" ? "/internal" : "/external";

  return (
    <ProfileViewLayout
      backHref="/profiles"
      backLabel="My Profiles"
      name={profile.candidateName}
      role={profile.jobTitle}
      facts={[`${profile.template === "internal" ? "Internal" : "External"} profile · ${profile.versionCount} ${profile.versionCount === 1 ? "version" : "versions"}`]}
      badges={profile.template === "internal" ? (profile.isPrimary ? <PrimaryBadge /> : <MarkPrimaryButton profileId={profile.id} />) : undefined}
      cardAction={<DeleteProfileButton profileId={profile.id} />}
      rail={
        latestVersionId && (
          <div className="space-y-2">
            <Link
              href={`${home}?version=${latestVersionId}`}
              className="block bg-brand-500 px-4 py-2.5 text-center text-sm font-semibold text-white shadow-sm hover:bg-brand-600"
            >
              Open in editor
            </Link>
            {profile.template === "internal" && <ShareButton variant="primary" label="Share profile" source={{ versionIds: [latestVersionId] }} summary="this profile" />}
          </div>
        )
      }
      history={
        <section aria-labelledby="version-history">
          <h2 id="version-history" className="mb-3 text-sm font-medium uppercase tracking-wide text-ink-light">
            Version history
          </h2>
          <ol className="space-y-3">
            {versions.map((v) => {
              const full = byId.get(v.id);
              return (
                <li key={v.id} className="border border-gray-200 bg-white p-4 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-medium text-ink-dark">
                      {versionName(v.versionNo)}
                    </p>
                    <span className="flex shrink-0 items-center gap-1">
                      {v.kind === "role_specific" && <span className="bg-brand-50 px-2 py-0.5 text-xs text-brand-700">Role-specific</span>}
                      <DeleteVersionButton profileId={profile.id} versionId={v.id} versionNo={v.versionNo} isLastVersion={versions.length === 1} />
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-ink-light">{fmt(v.createdAt)}</p>
                  <div className="mt-3 flex flex-wrap items-start gap-2">
                    <Link href={`${home}?version=${v.id}`} className="border border-gray-300 px-3 py-1.5 text-xs font-medium text-ink hover:bg-gray-50">
                      Open in editor
                    </Link>
                    {full && <DownloadPdfButton template={full.template} data={full.data} versionId={v.id} />}
                    {profile.template === "internal" && <ShareButton source={{ versionIds: [v.id] }} summary={versionName(v.versionNo)} />}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      }
      actions={latest ? <DownloadPdfButton dock template={latest.template} data={latest.data} versionId={latestVersionId ?? versions[0]?.id ?? ""} /> : undefined}
    >
      {latest ? <SavedProfileDocument template={latest.template} data={latest.data} /> : <p className="text-sm text-ink-light">This version could not be displayed.</p>}
    </ProfileViewLayout>
  );
}
