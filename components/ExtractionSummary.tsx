/**
 * Purpose: the two-line heads-up above the Review form after a resume was read: where the profile came from and
 * a reminder to review every section. Replaces the old technical "How this profile was read" block and the amber
 * "double-check" list.
 */
export default function ExtractionSummary({ fileName }: { fileName: string | null }) {
  return (
    <div className="flex items-start gap-3 border border-hairline bg-white px-4 py-3 text-sm text-ink shadow-sm">
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center bg-brand-500 text-[11px] text-white" aria-hidden>
        ✓
      </span>
      <p>
        {fileName ? (
          <>
            Filled in from <span className="font-medium break-all">{fileName}</span>.{" "}
          </>
        ) : (
          <>Filled in from your resume. </>
        )}
        Please review each section and complete anything missing.
        <span className="mt-1 block text-ink-light">
          Client, company and project names must not appear in a profile; names from our client list are marked in red.
        </span>
      </p>
    </div>
  );
}
