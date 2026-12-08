"use client";

/**
 * Purpose: the dialog for sharing profiles INSIDE the app: choose recipients (components/RecipientPicker.tsx), add an optional
 * message, Share. It posts to /api/shares (the server decides who may share what, lib/shareAccess.ts; the database checks again) and then
 * says how many people now have it. Nothing is emailed: the recipients find it under "Shared with you" in the Profile Hub. Built
 * like components/ConfirmDialog.tsx on the native <dialog> (Esc and the backdrop close it, Tab wraps, focus returns to the
 * opener). Render it only while it should be open.
 */
import { useEffect, useId, useRef, useState } from "react";
import RecipientPicker, { type Chosen } from "@/components/RecipientPicker";
import { MAX_MESSAGE, MAX_RECIPIENTS } from "@/lib/shares";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** What is being shared: saved versions of your own, or people whose primary profile to share (from the Profile Hub). */
export type ShareSource = { versionIds: string[] } | { ownerEmails: string[] };

export default function ShareDialog({ source, summary, onClose, onShared }: { source: ShareSource; summary: string; onClose: () => void; onShared?: (shares: number) => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [recipients, setRecipients] = useState<Chosen[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ people: number } | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      opener?.focus();
    };
  }, []);

  const close = () => {
    if (!busy) onClose();
  };

  const submit = async () => {
    if (busy || recipients.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${BASE}/api/shares`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...source, recipients: recipients.map((r) => r.email), message }),
      });
      const json = (await res.json().catch(() => null)) as { shared?: number; error?: { message?: string } } | null;
      if (!res.ok) {
        setError(json?.error?.message ?? "We could not share the profile. Please try again.");
        return;
      }
      setDone({ people: recipients.length });
      onShared?.(json?.shared ?? 0);
    } catch {
      setError("We could not share the profile. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const button = "px-4 py-2 text-sm font-medium transition focus:outline-none focus:ring-2 focus:ring-focus";

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Tab") return;
        const focusable = [...e.currentTarget.querySelectorAll<HTMLElement>("button, input, textarea, [href], [tabindex]:not([tabindex='-1'])")].filter((el) => !el.hasAttribute("disabled"));
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }}
      className="m-auto w-[min(32rem,calc(100%-2rem))] overflow-visible border border-hairline bg-white p-0 text-ink shadow-lg backdrop:bg-ink/50"
      data-share-dialog
    >
      <div className="p-6">
        {done ? (
          <div role="status" data-share-done>
            <h2 id={titleId} className="text-lg font-medium text-ink-dark">
              Shared
            </h2>
            <p className="mt-2 text-sm text-ink-light">
              {summary} {summary.endsWith("s") ? "are" : "is"} now shared with {done.people} {done.people === 1 ? "person" : "people"}. They will find {summary.endsWith("s") ? "them" : "it"} under <strong>Shared with you</strong> in the Profile Hub.
            </p>
            <div className="mt-6 flex justify-end">
              <button type="button" onClick={onClose} autoFocus className={`${button} bg-brand-500 text-white hover:bg-brand-600`}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <h2 id={titleId} className="text-lg font-medium text-ink-dark">
              Share {summary}
            </h2>
            <p className="mt-1 text-sm text-ink-light">Inside the app only: nothing is emailed. They will find it under Shared with you in the Profile Hub, and you can take it back any time.</p>

            <label className="mt-5 block text-xs font-medium text-ink-light">With</label>
            <div className="mt-1">
              <RecipientPicker value={recipients} onChange={setRecipients} max={MAX_RECIPIENTS} />
            </div>

            <label htmlFor="share-message" className="mt-4 block text-xs font-medium text-ink-light">
              Message <span className="font-normal">(optional)</span>
            </label>
            <textarea
              id="share-message"
              rows={3}
              maxLength={MAX_MESSAGE}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Why you are sharing it, or what to look at"
              className="mt-1 w-full resize-none border border-gray-300 bg-white px-3 py-2 text-sm text-ink-dark focus:border-focus focus:outline-none focus:ring-1 focus:ring-focus"
            />
            <p className="mt-1 text-right text-xs text-ink-light">
              {message.length} / {MAX_MESSAGE}
            </p>

            {error && (
              <p role="alert" className="mt-3 border-l-2 border-brand-500 bg-brand-50 px-3 py-2 text-sm text-brand-700" data-share-error>
                {error}
              </p>
            )}

            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={close} disabled={busy} className={`${button} border border-gray-300 bg-white text-ink hover:bg-gray-50 disabled:opacity-50`}>
                Cancel
              </button>
              <button type="submit" disabled={busy || recipients.length === 0} className={`${button} bg-brand-500 text-white hover:bg-brand-600 disabled:opacity-50`} data-share-submit>
                {busy ? "Sharing…" : "Share"}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
