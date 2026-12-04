/**
 * Purpose: reads the text of an internal profile PDF per page and per column (the main column and the sidebar), top to
 * bottom, for "Show page breaks" on Preview & Submit (lib/pdfPageMap.ts lines it up with the editable fields). The footer
 * (logo and page number) is left out. `columnsFromRuns` is pure (unit-tested with runs taken from real PDFs);
 * `readPdfColumns` gets the runs with pdf.js (unpdf), in the browser or in Node.
 *
 * The same split as scripts/pdf-pages.mjs (columnLines), which the layout checks of test-render use: a run that starts at
 * or right of SIDEBAR_X points is in the sidebar. The footer cut-off is from the template (scripts/patch-templates.py): the
 * body ends 72.5pt above the bottom edge and the footer (logo top, page number) is lower than 60pt above it.
 */

/** Points from the left edge where the sidebar column starts (main column text starts at about 51, the sidebar at 409). */
export const SIDEBAR_X = 400;
/** Text whose baseline is less than this many points above the bottom edge is the footer. */
const FOOTER_ABOVE_BOTTOM = 60;

export interface PdfRun {
  text: string;
  /** Left edge, points from the left of the page. */
  x: number;
  /** Baseline, points from the TOP of the page. */
  baseline: number;
}

export interface PdfPageRuns {
  height: number;
  runs: PdfRun[];
}

/** One page's text: the lines of each column, top to bottom. */
export interface ColumnPage {
  main: string[];
  side: string[];
}

/** Groups the runs of each page into lines per column (runs on one baseline, left to right), footer left out. */
export function columnsFromRuns(pages: readonly PdfPageRuns[]): ColumnPage[] {
  return pages.map((p) => {
    const cols: Record<keyof ColumnPage, { baseline: number; runs: PdfRun[] }[]> = { main: [], side: [] };
    const body = p.runs.filter((r) => r.text.trim() !== "" && r.baseline < p.height - FOOTER_ABOVE_BOTTOM);
    for (const r of [...body].sort((a, b) => a.baseline - b.baseline || a.x - b.x)) {
      const lines = cols[r.x >= SIDEBAR_X ? "side" : "main"];
      const line = lines.find((l) => Math.abs(l.baseline - r.baseline) < 0.5);
      if (line) line.runs.push(r);
      else lines.push({ baseline: r.baseline, runs: [r] });
    }
    const text = (lines: { baseline: number; runs: PdfRun[] }[]) =>
      lines
        .sort((a, b) => a.baseline - b.baseline)
        .map((l) =>
          l.runs
            .sort((a, b) => a.x - b.x)
            .map((r) => r.text)
            .join(" ")
            .replace(/\s+/g, " ")
            .trim(),
        );
    return { main: text(cols.main), side: text(cols.side) };
  });
}

/** The PDF's text runs per page (pdf.js through unpdf, loaded only when called). */
export async function readPdfRuns(bytes: Uint8Array): Promise<PdfPageRuns[]> {
  const { getDocumentProxy } = await import("unpdf");
  const doc = await getDocumentProxy(bytes);
  const pages: PdfPageRuns[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const [, , , height] = page.view;
    const content = await page.getTextContent();
    const runs: PdfRun[] = [];
    for (const item of content.items) {
      if (!("str" in item) || !item.str.trim()) continue;
      const [, , , , e, f] = item.transform as number[];
      runs.push({ text: item.str, x: e, baseline: height - f });
    }
    pages.push({ height, runs });
  }
  return pages;
}

/** The columns of every page of a PDF. */
export async function readPdfColumns(bytes: Uint8Array): Promise<ColumnPage[]> {
  return columnsFromRuns(await readPdfRuns(bytes));
}
