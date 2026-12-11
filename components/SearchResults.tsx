"use client";

/**
 * Purpose: the result list of Profile Hub > Search profiles, with a checkbox per person so several profiles can be shared inside the
 * app at once ("Share in app": components/ShareDialog.tsx, same flow and same server-side checks as the team list:
 * components/TeamTable.tsx). Only managers and admins reach this list (the search itself refuses everyone else), and every row is a
 * primary profile, so each can be picked as long as its owner has an email. The row itself is still a link to the profile; the
 * checkbox sits outside the link so ticking never navigates.
 */
import { useState } from "react";
import Link from "next/link";
import { PrimaryBadge } from "@/components/MarkPrimaryButton";
import ShareDialog from "@/components/ShareDialog";
import { MAX_PROFILES } from "@/lib/shares";

export type SearchRow = {
  id: string;
  href: string;
  name: string;
  owner: string;
  /** Lower-case owner email, "" when unknown (such a row cannot be picked). */
  email: string;
  updated: string;
  primary: boolean;
};

export default function SearchResults({ rows }: { rows: SearchRow[] }) {
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [sharing, setSharing] = useState<string[] | null>(null);

  const pickable = rows.filter((r) => r.email !== "");
  const allPicked = pickable.length > 0 && pickable.every((r) => selected.has(r.email));
  const toggle = (email: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(email)) next.add(email);
      return next;
    });

  return (
    <>
      {pickable.length > 0 && (
        <label className="mb-2 flex w-fit items-center gap-2 text-sm text-ink-light">
          <input
            type="checkbox"
            checked={allPicked}
            onChange={() => setSelected(allPicked ? new Set() : new Set(pickable.map((r) => r.email)))}
            className="h-4 w-4 accent-brand-500"
            aria-label="Select all results"
          />
          Select all
        </label>
      )}
      <ul className="divide-y divide-hairline border border-gray-200 bg-white" data-search-results>
        {rows.map((p) => (
          <li key={p.id} className={`flex items-center ${p.email && selected.has(p.email) ? "bg-brand-50" : ""}`}>
            <span className="flex w-12 shrink-0 justify-center">
              <input
                type="checkbox"
                disabled={p.email === ""}
                checked={p.email !== "" && selected.has(p.email)}
                onChange={() => toggle(p.email)}
                className="h-4 w-4 accent-brand-500 disabled:opacity-40"
                aria-label={`Select ${p.name}`}
                title={p.email === "" ? "No email on record for this owner" : undefined}
              />
            </span>
            <Link href={p.href} className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3 py-4 pr-5 hover:bg-gray-50">
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-medium text-ink-dark">
                  <span className="truncate">{p.name}</span>
                  {p.primary && <PrimaryBadge />}
                </p>
                <p className="truncate text-xs text-ink-light">owner {p.owner}</p>
              </div>
              <span className="text-xs text-ink-light">{p.updated}</span>
            </Link>
          </li>
        ))}
      </ul>

      {selected.size > 0 && (
        <div role="status" aria-live="polite" data-search-selection className="sticky bottom-0 z-20 mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-ink-dark shadow-sm">
          <span className="font-medium">{selected.size} selected</span>
          <button type="button" onClick={() => setSelected(new Set())} className="font-medium text-brand-600 hover:underline">
            Clear
          </button>
          <button
            type="button"
            onClick={() => setSharing([...selected])}
            disabled={selected.size > MAX_PROFILES}
            title={selected.size > MAX_PROFILES ? `Select up to ${MAX_PROFILES} profiles to share at once` : undefined}
            className="ml-auto bg-brand-500 px-4 py-1.5 text-sm font-semibold text-white hover:bg-brand-600 disabled:opacity-50"
            data-search-share
          >
            Share in app
          </button>
        </div>
      )}

      {sharing && (
        <ShareDialog
          source={{ ownerEmails: sharing }}
          summary={sharing.length === 1 ? "1 profile" : `${sharing.length} profiles`}
          onClose={() => setSharing(null)}
          onShared={() => setSelected(new Set())}
        />
      )}
    </>
  );
}
