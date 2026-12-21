"use client";

/**
 * Purpose: the two tables of the Profile Hub's "Shared with you" view (components/SharedList.tsx feeds them, dates already
 * formatted on the server so the page and the browser agree):
 *   - Received: what people shared with me, newest first; a new one is marked and opens at /shared/<id>
 *   - Sent: what I shared, to whom, whether it was opened, and Revoke (takes it back at once; asks first)
 * Both are paged with the shared pager (components/Pager.tsx). Messages are plain text, shown cut short with the whole text on hover.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import ConfirmButton from "@/components/ConfirmButton";
import Pager from "@/components/Pager";
import { DEFAULT_PAGE_SIZE, pageCount } from "@/lib/teamTable";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export type ReceivedRow = { shareId: string; name: string; jobTitle: string; experience: string; senderName: string; message: string; sharedLabel: string; viewed: boolean };
export type SentRow = { shareId: string; name: string; jobTitle: string; recipientEmail: string; message: string; sharedLabel: string; status: "Not opened" | "Opened" | "Revoked" };

const head = "px-4 py-2.5 font-medium";
const cell = "px-4 py-2.5";

function usePaging<T>(rows: T[]) {
  const [pageSize, setPageSize] = useState<number>(DEFAULT_PAGE_SIZE);
  const [page, setPage] = useState(1);
  const pages = pageCount(rows.length, pageSize);
  const current = Math.min(page, pages);
  const from = (current - 1) * pageSize;
  return { visible: rows.slice(from, from + pageSize), pager: { from, shown: Math.min(pageSize, rows.length - from), total: rows.length, page: current, pages, pageSize, onPage: setPage, onPageSize: (n: number) => (setPageSize(n), setPage(1)) } };
}

const Message = ({ text }: { text: string }) => (text ? <span className="block max-w-[16rem] truncate text-ink-light" title={text}>{text}</span> : <span className="text-ink-light">—</span>);

export function ReceivedTable({ rows }: { rows: ReceivedRow[] }) {
  const { visible, pager } = usePaging(rows);
  return (
    <>
      <div className="overflow-x-auto border border-gray-200 bg-white">
        <table className="w-full text-left text-sm" data-shared-table="received">
          <caption className="sr-only">Profiles shared with you</caption>
          <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wide text-ink-light">
            <tr>
              <th scope="col" className={head}>Profile</th>
              <th scope="col" className={head}>Experience</th>
              <th scope="col" className={head}>Shared by</th>
              <th scope="col" className={head}>Date</th>
              <th scope="col" className={head}>Message</th>
              <th scope="col" className={head}><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {visible.map((r) => (
              <tr key={r.shareId} data-share-row={r.shareId} data-new={r.viewed ? undefined : "true"} className={r.viewed ? undefined : "bg-brand-50/50"}>
                <th scope="row" className="px-4 py-2.5 font-medium text-ink-dark">
                  <span className="flex items-center gap-2">
                    {!r.viewed && <span className="bg-brand-500 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">New</span>}
                    <span>{r.name || "Profile"}</span>
                  </span>
                  {r.jobTitle && <span className="block text-xs font-normal text-ink-light">{r.jobTitle}</span>}
                </th>
                <td className={cell}>{r.experience || "—"}</td>
                <td className={cell}>{r.senderName}</td>
                <td className={`${cell} whitespace-nowrap`}>{r.sharedLabel}</td>
                <td className={cell}><Message text={r.message} /></td>
                <td className={`${cell} text-right`}>
                  <Link href={`/shared/${r.shareId}`} className="inline-block border border-gray-300 px-3 py-1.5 text-xs font-medium text-ink hover:bg-gray-50" aria-label={`View ${r.name || "profile"}, shared by ${r.senderName}`}>
                    View
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...pager} />
    </>
  );
}

function RevokeButton({ row }: { row: SentRow }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const revoke = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`${BASE}/api/shares/${row.shareId}/revoke`, { method: "POST" });
      const json = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      if (!res.ok) {
        setMessage(json?.error?.message ?? "We could not take that back. Please try again.");
        setBusy(false);
        return;
      }
      router.refresh();
    } catch {
      setMessage("We could not take that back. Please check your connection and try again.");
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex flex-col items-end">
      <ConfirmButton
        ariaLabel={`Revoke ${row.name || "profile"} for ${row.recipientEmail}`}
        title="Take this back?"
        message={`${row.recipientEmail} will no longer be able to see this profile. You can share it again later.`}
        confirmLabel="Yes, take it back"
        cancelLabel="No, keep it shared"
        disabled={busy}
        onConfirm={() => void revoke()}
        className="border border-gray-300 px-3 py-1.5 text-xs font-medium text-ink hover:bg-gray-50 disabled:opacity-50"
      >
        {busy ? "Revoking…" : "Revoke"}
      </ConfirmButton>
      {message && (
        <span role="alert" className="mt-1 max-w-[12rem] text-right text-xs text-brand-700">
          {message}
        </span>
      )}
    </span>
  );
}

export function SentTable({ rows }: { rows: SentRow[] }) {
  const { visible, pager } = usePaging(rows);
  return (
    <>
      <div className="overflow-x-auto border border-gray-200 bg-white">
        <table className="w-full text-left text-sm" data-shared-table="sent">
          <caption className="sr-only">Profiles you shared</caption>
          <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase tracking-wide text-ink-light">
            <tr>
              <th scope="col" className={head}>Profile</th>
              <th scope="col" className={head}>Shared with</th>
              <th scope="col" className={head}>Date</th>
              <th scope="col" className={head}>Status</th>
              <th scope="col" className={head}>Message</th>
              <th scope="col" className={head}><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-hairline">
            {visible.map((r) => (
              <tr key={r.shareId} data-share-row={r.shareId} className={r.status === "Revoked" ? "text-ink-light" : undefined}>
                <th scope="row" className="px-4 py-2.5 font-medium text-ink-dark">
                  {r.name || "Profile"}
                  {r.jobTitle && <span className="block text-xs font-normal text-ink-light">{r.jobTitle}</span>}
                </th>
                <td className={cell}>{r.recipientEmail}</td>
                <td className={`${cell} whitespace-nowrap`}>{r.sharedLabel}</td>
                <td className={cell}>{r.status}</td>
                <td className={cell}><Message text={r.message} /></td>
                <td className={`${cell} text-right`}>{r.status === "Revoked" ? null : <RevokeButton row={r} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...pager} />
    </>
  );
}
