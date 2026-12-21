"use client";

/**
 * Purpose: a "Share" button that opens the share dialog (components/ShareDialog.tsx) for what it is given: saved versions of your
 * own (My Profiles) or nothing else: the Profile Hub's selection bar opens the dialog itself. `variant`: "icon" (a My Profiles card),
 * "text" (a small bordered button in a version's row), "primary" (the profile page's panel).
 */
import { useState } from "react";
import ShareDialog, { type ShareSource } from "@/components/ShareDialog";

export function ShareIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="3.5" r="1.7" />
      <circle cx="4" cy="8" r="1.7" />
      <circle cx="12" cy="12.5" r="1.7" />
      <path d="M5.6 7.2l4.8-2.9M5.6 8.8l4.8 2.9" />
    </svg>
  );
}

export default function ShareButton({ source, summary, variant = "text", label = "Share" }: { source: ShareSource; summary: string; variant?: "icon" | "text" | "primary"; label?: string }) {
  const [open, setOpen] = useState(false);
  const styles = {
    icon: "p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-ink-dark",
    text: "inline-flex items-center gap-1.5 border border-gray-300 px-3 py-1.5 text-xs font-medium text-ink hover:bg-gray-50",
    primary: "flex w-full items-center justify-center gap-2 border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-ink-dark shadow-sm hover:bg-gray-50",
  }[variant];
  return (
    <span className={variant === "icon" ? "relative z-10 inline-flex" : variant === "primary" ? "block" : "inline-flex"}>
      <button type="button" onClick={() => setOpen(true)} aria-label={variant === "icon" ? `${label} ${summary}` : undefined} title={variant === "icon" ? `${label}` : undefined} className={styles} data-share-button>
        <ShareIcon size={variant === "icon" ? 16 : 14} />
        {variant !== "icon" && <span>{label}</span>}
      </button>
      {open && <ShareDialog source={source} summary={summary} onClose={() => setOpen(false)} />}
    </span>
  );
}
