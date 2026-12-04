/**
 * Purpose: the heads-up above the Edit details form after a resume was read: one sentence pair, one line on a laptop or larger
 * screen (it wraps only where the window is too narrow; no forced line break). Replaces the old technical "How this profile was
 * read" block and the amber "double-check" list.
 */
export default function ExtractionSummary() {
  return (
    <div className="flex items-start gap-3 border border-hairline bg-white px-4 py-3 text-[13px] text-ink shadow-sm" data-extraction-summary>
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center bg-brand-500 text-[11px] text-white" aria-hidden>
        ✓
      </span>
      <p>
        Please review each section and complete anything missing. Client, company and project names must not appear in a profile;
        names from our client list are marked in red.
      </p>
    </div>
  );
}
