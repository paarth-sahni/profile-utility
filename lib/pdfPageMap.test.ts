/**
 * Purpose: unit tests for "Show page breaks": reading a PDF's columns (lib/pdfColumns.ts) and lining them up with the editable
 * view (lib/pdfPageMap.ts). The fixtures in lib/fixtures/page-map are the text of REAL PDFs of fictional profiles, made by
 * scripts/page-map-fixtures.mts with the templates and LibreOffice; re-make them after a template change.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { columnsFromRuns, type ColumnPage } from "./pdfColumns";
import { assignPages, mapPageBreaks, printedBlocks, squash } from "./pdfPageMap";
import { previewLayout, setAt } from "./previewEdit";
import type { InternalResume } from "./schemas";

const fixture = (name: string): { data: InternalResume; pages: ColumnPage[] } =>
  JSON.parse(readFileSync(path.join(__dirname, "fixtures", "page-map", `${name}.json`), "utf8"));
const mapOf = (data: InternalResume, pages: ColumnPage[], layoutFrom = data) => mapPageBreaks(printedBlocks(previewLayout(layoutFrom), data), pages);

test("squash: spaces, bullets, dashes, quotes and ligatures do not matter", () => {
  assert.equal(squash("•  Built the – “new” ﬁle’s  API"), `Builtthe-"new"file'sAPI`);
  assert.equal(squash("a\nb\tc"), "abc");
});

test("columnsFromRuns: main column and sidebar split at x 400, lines top to bottom and left to right, footer left out", () => {
  const pages = columnsFromRuns([
    {
      height: 792,
      runs: [
        { text: "Overview", x: 51, baseline: 190 },
        { text: "Skills", x: 409, baseline: 190 },
        { text: "world", x: 90, baseline: 215 },
        { text: "Hello", x: 51, baseline: 215.2 },
        { text: "1", x: 300, baseline: 742.7 }, // page number
      ],
    },
  ]);
  assert.deepEqual(pages, [{ main: ["Overview", "Hello world"], side: ["Skills"] }]);
});

test("a one-page profile: no page breaks", () => {
  const { data, pages } = fixture("short");
  assert.deepEqual(mapOf(data, pages), { pageCount: 1, starts: [] });
});

test("typography (en dash, curly quotes, ligature, no dates, blank rating) still matches the real PDF exactly", () => {
  const { data, pages } = fixture("typography");
  assert.deepEqual(mapOf(data, pages), { pageCount: 1, starts: [] });
});

test("a long profile: every page start in both columns, matching the real PDF", () => {
  const { data, pages } = fixture("long");
  const map = mapOf(data, pages);
  assert.ok(map, "the text matches");
  assert.equal(map.pageCount, 5);
  assert.deepEqual(
    map.starts.map((s) => [s.page, s.column, s.blockId, s.offset > 0 ? "inside" : "before"]),
    [
      [2, "main", "projects:h", "before"],
      [3, "main", "project:2:h", "before"],
      [4, "main", "projects.2.description", "inside"],
      [5, "main", "project:5:h", "before"],
      [2, "side", "skills.12.name", "before"],
    ],
  );
});

test("a page that starts inside a description points at the exact character where the PDF's page starts", () => {
  const { data, pages } = fixture("long");
  const start = mapOf(data, pages)!.starts.find((s) => s.offset > 0)!;
  const rest = data.projects[2].description.slice(start.offset);
  assert.ok(squash(rest).startsWith(squash(pages[3].main[0])), `${rest.slice(0, 60)} | ${pages[3].main[0]}`);
  assert.ok(start.snippet.startsWith("about the project 3"));
});

test("text that does not match the PDF gives no page breaks at all (never wrong ones)", () => {
  const { data, pages } = fixture("long");
  assert.equal(mapOf(setAt(data, "projects.0.responsibilities.1", "Something else entirely"), pages), null, "a changed bullet");
  assert.equal(mapOf(setAt(data, "skills.3.rating", "2"), pages), null, "a changed rating in the sidebar");
  assert.equal(mapPageBreaks(printedBlocks(previewLayout(data), data), pages.slice(0, 4)), null, "a page missing");
  assert.equal(mapPageBreaks(printedBlocks(previewLayout(data), data), []), null, "no pages");
});

test("a page that would start inside a block the template never splits gives no page breaks", () => {
  const { data, pages } = fixture("short");
  // move the second half of the education qualification to a made-up page 2
  const main = [...pages[0].main];
  const i = main.indexOf("B.E. Computer Science");
  assert.ok(i > 0);
  const fake: ColumnPage[] = [
    { main: [...main.slice(0, i), "B.E. Compu"], side: pages[0].side },
    { main: ["ter Science", ...main.slice(i + 1)], side: [] },
  ];
  assert.equal(mapOf(data, fake), null);
});

test("assignPages: each block's sheet; a block a page starts inside stays whole on the earlier sheet", () => {
  const { data, pages } = fixture("long");
  const map = mapOf(data, pages)!;
  const page = assignPages(printedBlocks(previewLayout(data), data), map);
  assert.equal(page.get("header"), 1);
  assert.equal(page.get("overview"), 1);
  assert.equal(page.get("projects:h"), 2);
  assert.equal(page.get("project:1:h"), 2);
  assert.equal(page.get("project:2:h"), 3);
  assert.equal(page.get("project:3:h"), 3);
  assert.equal(page.get("projects.2.description"), 3, "the description where page 4 starts stays on page 3");
  assert.equal(page.get("projects.2.responsibilities.0"), 4, "what follows it is on page 4");
  assert.equal(page.get("project:5:h"), 5);
  assert.equal(page.get("skills.11.name"), 1);
  assert.equal(page.get("skills.12.name"), 2);
  assert.equal(page.get("languages.1"), 2, "the rest of the sidebar follows");
});

test("assignPages after an edit: a field emptied since the render keeps a place on the same sheet", () => {
  const { data, pages } = fixture("long");
  const map = mapOf(data, pages)!;
  const edited = setAt(data, "projects.1.role", "");
  const page = assignPages(printedBlocks(previewLayout(data), edited), map);
  assert.equal(page.get("projects.1.role"), 3);
  assert.equal(page.get("project:2:h"), 3);
});
