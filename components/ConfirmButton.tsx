"use client";

/**
 * Purpose: a button that asks first. Clicking it opens the app's confirmation dialog (components/ConfirmDialog.tsx: focus
 * moves into it, Tab stays inside, Escape / Cancel / the backdrop close it and the focus returns to this button); the action
 * runs only on the confirm answer. Used for removing a project or employer on Edit details, and for deleting a profile or a
 * version. `BinIcon` is the bin (trash) icon those buttons show.
 */
import { useState, type ReactNode } from "react";
import ConfirmDialog from "@/components/ConfirmDialog";

export function BinIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 6h18" />
      <path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

export default function ConfirmButton({
  ariaLabel,
  title,
  message,
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
  disabled = false,
  className = "",
  tooltip,
  children,
}: {
  /** The button's accessible name, e.g. "Remove project". */
  ariaLabel?: string;
  /** The dialog's title and text. */
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** Runs after the confirm answer (the dialog is already closed). */
  onConfirm: () => void;
  disabled?: boolean;
  className?: string;
  tooltip?: string;
  /** What the button shows (default: the bin icon). */
  children?: ReactNode;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-label={ariaLabel}
        title={tooltip ?? ariaLabel}
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={(e) => {
          e.currentTarget.focus(); // some browsers do not focus a clicked button; the dialog hands the focus back to it
          setAsking(true);
        }}
        className={className}
      >
        {children ?? <BinIcon />}
      </button>
      {asking && (
        <ConfirmDialog
          title={title}
          message={message}
          confirmLabel={confirmLabel}
          cancelLabel={cancelLabel}
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            onConfirm();
          }}
        />
      )}
    </>
  );
}
