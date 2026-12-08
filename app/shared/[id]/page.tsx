/**
 * Purpose: /shared/<share id>: a profile another person shared with the signed-in user, read-only, with Download PDF. Opening it
 * for the first time marks it viewed for the sender (the database does that, once). Only the recipient can open it (the
 * database checks the signed-in person's email on every read); a revoked share, someone else's and an unknown id all look the same
 * ("not available"), so ids cannot be probed. Laid out like every profile page (components/ProfileViewLayout.tsx).
 */
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import DownloadPdfButton from "@/components/DownloadPdfButton";
import ProfileViewLayout from "@/components/ProfileViewLayout";
import SavedProfileDocument from "@/components/SavedProfileDocument";
import { getCurrentUser } from "@/lib/auth";
import { getSharedVersion, SharingUnavailableError } from "@/lib/db/shares";

export const metadata: Metadata = { title: "Shared profile (read-only) — Profile Generator" };
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BACK = "/manage?tab=team&scope=shared";

function Message({ title, text }: { title: string; text: string }) {
  return (
    <main className="page-container py-16 text-center">
      <h1 className="text-2xl font-medium text-ink-dark">{title}</h1>
      <p className="mt-2 text-sm text-ink-light">{text}</p>
      <Link href={BACK} className="mt-6 inline-block text-sm font-medium text-brand-600 hover:underline">
        Back to Shared with you
      </Link>
    </main>
  );
}

const NOT_AVAILABLE = <Message title="This profile isn't available to you" text="It may have been taken back by the person who shared it, or the link is not for your account." />;

export default async function SharedProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/shared/${id}`)}`);
  if (!UUID.test(id)) return NOT_AVAILABLE;

  let shared;
  try {
    shared = await getSharedVersion(id);
  } catch (e) {
    if (e instanceof SharingUnavailableError) return <Message title="Sharing isn't available yet" text="Sharing has not been set up on this system. Please try again later." />;
    console.error("[shared] could not open a shared profile");
    return <Message title="This profile could not be loaded" text="Please try again in a few minutes." />;
  }
  if (!shared) return NOT_AVAILABLE;

  const { version, share } = shared;
  const data = version.data as { name?: string; jobTitle?: string };
  const when = share.sharedAt ? new Date(share.sharedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "";
  return (
    <ProfileViewLayout
      backHref={BACK}
      backLabel="Shared with you"
      name={data.name?.trim() || "Shared profile"}
      role={data.jobTitle?.trim() || undefined}
      facts={[`Shared by ${share.sharedBy || "a colleague"}${when ? ` · ${when}` : ""}`, "Read-only"]}
      rail={
        share.message ? (
          <div className="border border-gray-200 bg-white p-4 text-sm shadow-sm" data-share-message>
            <p className="text-xs font-medium uppercase tracking-wide text-ink-light">Message</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-ink-dark">{share.message}</p>
          </div>
        ) : undefined
      }
      // Read-only: the export is made from the version shown; nothing is changed or saved.
      actions={<DownloadPdfButton dock template={version.template} data={version.data} versionId={version.meta.versionId} />}
    >
      <div data-shared-profile="ok">
        <SavedProfileDocument template={version.template} data={version.data} />
      </div>
    </ProfileViewLayout>
  );
}
