"use client";

/**
 * Purpose: "Delete profile" (My Profiles cards, the profile page) and "Delete Version N" (the profile page's version history).
 * Both ask first through ConfirmButton (the same dialog as removing a project) and then call the API, which deletes only the
 * signed-in user's own rows (the database checks the owner). Afterwards: deleting a profile goes to My Profiles (or refreshes
 * it when already there); deleting a version refreshes the history, or goes to My Profiles when it was the last version and
 * the profile went with it.
 */
import { useRouter } from "next/navigation";
import { useState } from "react";
import ConfirmButton, { BinIcon } from "@/components/ConfirmButton";
import { DELETE_PROFILE_DIALOG, deleteVersionDialog } from "@/lib/deleteRules";
import { versionName } from "@/lib/versionLabel";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

async function callDelete(url: string): Promise<{ ok: true; profileDeleted?: boolean } | { ok: false; message: string }> {
  try {
    const res = await fetch(`${BASE}${url}`, { method: "DELETE" });
    const json = (await res.json().catch(() => null)) as { profileDeleted?: boolean; error?: { message?: string } } | null;
    if (!res.ok) return { ok: false, message: json?.error?.message ?? "We could not delete it. Please try again." };
    return { ok: true, profileDeleted: json?.profileDeleted };
  } catch {
    return { ok: false, message: "We could not delete it. Please check your connection and try again." };
  }
}

function useDelete() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const run = async (url: string, after: (profileDeleted: boolean) => void) => {
    setBusy(true);
    setMessage(null);
    const result = await callDelete(url);
    if (!result.ok) {
      setMessage(result.message);
      setBusy(false);
      return;
    }
    after(!!result.profileDeleted);
    router.refresh();
  };
  return { router, busy, message, run };
}

/** "Delete profile": `variant="icon"` is the bin alone (a card); `"full"` the bin with the words (the profile page). */
export function DeleteProfileButton({ profileId, variant = "full", onListPage = false }: { profileId: string; variant?: "icon" | "full"; onListPage?: boolean }) {
  const { router, busy, message, run } = useDelete();
  return (
    <span className={`relative z-10 flex-col ${variant === "full" ? "flex w-full items-stretch" : "inline-flex items-start"}`} data-delete-profile={profileId}>
      <ConfirmButton
        ariaLabel="Delete profile"
        title={DELETE_PROFILE_DIALOG.title}
        message={DELETE_PROFILE_DIALOG.message}
        confirmLabel={DELETE_PROFILE_DIALOG.confirmLabel}
        disabled={busy}
        onConfirm={() => run(`/api/profiles/${profileId}`, () => (onListPage ? undefined : router.push("/profiles")))}
        className={
          variant === "icon"
            ? "p-1.5 text-gray-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
            : "inline-flex w-full items-center justify-center gap-2 border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-ink transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50"
        }
      >
        <BinIcon />
        {variant === "full" && <span>{busy ? "Deleting…" : "Delete profile"}</span>}
      </ConfirmButton>
      {message && (
        <span role="alert" className="mt-1 max-w-xs text-xs text-brand-700">
          {message}
        </span>
      )}
    </span>
  );
}

/** The bin of one version in the history; the last version warns that the whole profile goes with it. */
export function DeleteVersionButton({ profileId, versionId, versionNo, isLastVersion }: { profileId: string; versionId: string; versionNo: number; isLastVersion: boolean }) {
  const { router, busy, message, run } = useDelete();
  const dialog = deleteVersionDialog(versionNo, isLastVersion);
  return (
    <span className="inline-flex flex-col items-end" data-delete-version={versionId}>
      <ConfirmButton
        ariaLabel={`Delete ${versionName(versionNo).toLowerCase()}`}
        tooltip={`Delete ${versionName(versionNo)}`}
        title={dialog.title}
        message={dialog.message}
        confirmLabel={dialog.confirmLabel}
        disabled={busy}
        onConfirm={() => run(`/api/profiles/${profileId}/versions/${versionId}`, (profileDeleted) => (profileDeleted ? router.push("/profiles") : undefined))}
        className="p-1 text-gray-400 transition hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
      />
      {message && (
        <span role="alert" className="mt-1 max-w-[12rem] text-right text-xs text-brand-700">
          {message}
        </span>
      )}
    </span>
  );
}
