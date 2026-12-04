/**
 * Purpose: where the PDF's pages start, in terms of the editable view on Preview & Submit (internal profiles), for "Show page
 * breaks". Pure (no React, no DOM); unit-tested in lib/pdfPageMap.test.ts with text read from real PDFs.
 *
 *   1. `printedBlocks(layout, data)`: every block of the editable view, per column and in print order, each with the exact
 *      text the PDF prints for it (headings, labels, "Project 2 - Jan 2020", "(4.5/5)", ...), or "" when the PDF leaves it
 *      out (lib/docxData.ts: blank and "N/A" values are not printed; a list section with no items has no heading).
 *   2. `mapPageBreaks(blocks, pages)`: lines the blocks up with the PDF's text (lib/pdfColumns.ts), column by column, and
 *      says which block starts each page. Both sides are compared without spaces, bullets or typographic differences
 *      (dashes, quotes, ligatures). The whole column must match EXACTLY, or the answer is null: no page breaks are shown
 *      rather than wrong ones. A page may start inside a block only when that block is a long text (the overview or a
 *      project description, which the template lets run across a page); anywhere else that is a mismatch too (null).
 *   3. `assignPages(blocks, map)`: the page each block of the CURRENT text is shown on (blocks the map does not know, e.g.
 *      a field filled in again after the render, stay with the block before them).
 */
import { isNAValue, type InternalResume } from "./schemas";
import type { PreviewLayout } from "./previewEdit";
import type { ColumnPage } from "./pdfColumns";

export type Column = "main" | "side";

export interface PrintedBlock {
  /** Stable id of the block in the editable view: a field path ("projects.0.role") or a name ("overview:h", "project:2:h"). */
  id: string;
  column: Column;
  /** What the PDF prints for it ("" when it is left out: it still has a place in the editable view). */
  text: string;
  /** Set for a long text that a page may start inside of (the overview, a project description): its field path. */
  splitField?: string;
}

export interface PageStart {
  /** 2, 3, ... */
  page: number;
  column: Column;
  blockId: string;
  /** 0: the page starts with the block. More: it starts inside the block's field, at this character of the field's text. */
  offset: number;
  /** The first words of the page in that column (shown when the page starts inside a text). */
  snippet: string;
}

export interface PageMap {
  pageCount: number;
  starts: PageStart[];
}

const real = (v: string | undefined | null): v is string => !!v && v.trim() !== "" && !isNAValue(v);

/** The text as compared: no spaces or bullets; dashes, quotes and ligatures folded (pdf.js and the browser differ there). */
export function squash(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[‐-―−]/g, "-")
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[•\s​-‍⁠﻿]/g, "");
}

/** The blocks of the editable view with the text each prints, per column in print order (main column first, then the sidebar). */
export function printedBlocks(layout: PreviewLayout, data: InternalResume): PrintedBlock[] {
  const at = (path: string): string => {
    let v: unknown = data;
    for (const k of path.split(".")) v = v && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined;
    return typeof v === "string" ? v : "";
  };
  const main: PrintedBlock[] = [];
  const side: PrintedBlock[] = [];
  const m = (id: string, text: string, splitField?: string) => main.push({ id, column: "main", text, ...(splitField ? { splitField } : {}) });
  const s = (id: string, text: string) => side.push({ id, column: "side", text });

  // header: name, job title, experience, specialization (main); "A PROUD MEMBER OF" (sidebar side of the header row)
  m("header", [data.name, data.jobTitle, real(data.experienceSummary) ? data.experienceSummary : "", real(data.specialization) ? data.specialization : ""].join(" "));
  s("side:header", "A PROUD MEMBER OF");

  m("overview:h", "Overview");
  m(layout.overview.path, at(layout.overview.path), layout.overview.path);
  m("education:h", "Education & Training");
  for (const e of layout.education) {
    m(e.year.path, at(e.year.path));
    m(e.qualification.path, at(e.qualification.path));
  }
  if (layout.projects.length > 0) m("projects:h", "Projects");
  for (const p of layout.projects) {
    const dates = p.dates ? at(p.dates.path) : "";
    m(`project:${p.number}:h`, `Project ${p.number}${real(dates) ? ` - ${dates}` : ""}`);
    const value = (f: { path: string } | null, label = "") => (f && real(at(f.path)) ? `${label}${at(f.path)}` : "");
    if (p.name) m(p.name.path, value(p.name));
    const tools = p.tools.map((f) => at(f.path)).filter(real);
    m(`project:${p.number}:tools`, tools.length ? `Tools & Technologies ${tools.join(", ")}` : "");
    if (p.teamSize) m(p.teamSize.path, value(p.teamSize, "Team Size "));
    if (p.role) m(p.role.path, value(p.role, "Role "));
    if (p.link) m(p.link.path, value(p.link, "Project Link "));
    if (p.description) m(p.description.path, value(p.description), p.description.path);
    for (const b of p.bullets) m(b.path, value(b));
  }

  s("skills:h", "Skills");
  for (const k of layout.skills) s(k.name.path, real(at(k.name.path)) ? `${at(k.name.path)} (${at(k.rating.path)}/5)` : "");
  const list = (heading: string, id: string, fields: PreviewLayout["certifications"]) => {
    const shown = fields.some((f) => real(at(f.path)));
    s(`${id}:h`, shown ? heading : "");
    for (const f of fields) s(f.path, real(at(f.path)) ? at(f.path) : "");
  };
  list("Certifications", "certifications", layout.certifications);
  const tools = layout.tools.map((f) => at(f.path)).filter(real);
  s("tools:h", tools.length ? "Tools" : "");
  s("tools", tools.join(", "));
  list("Managerial Experience", "managerial", layout.managerialExperience);
  list("Domain", "domains", layout.domains);
  list("Languages", "languages", layout.languages);
  return [...main, ...side];
}

/** The index in `raw` where its squashed text reaches `count` characters (squash can drop and, for ligatures, add characters). */
function rawIndex(raw: string, count: number): number {
  let seen = 0;
  for (let i = 0; i < raw.length; i++) {
    if (seen >= count) return i;
    seen += squash(raw[i]).length;
  }
  return raw.length;
}

/** Which block starts each page after the first, per column; null when the PDF's text does not match the blocks exactly. */
export function mapPageBreaks(blocks: readonly PrintedBlock[], pages: readonly ColumnPage[]): PageMap | null {
  if (pages.length === 0) return null;
  const starts: PageStart[] = [];
  for (const column of ["main", "side"] as const) {
    const mine = blocks.filter((b) => b.column === column).map((b) => ({ block: b, text: squash(b.text) }));
    const expected = mine.map((b) => b.text).join("");
    const pageTexts = pages.map((p) => squash(p[column].join("")));
    if (pageTexts.join("") !== expected) return null;
    let offset = pageTexts[0].length;
    for (let n = 1; n < pages.length; n++) {
      const at = offset;
      offset += pageTexts[n].length;
      if (pageTexts[n].length === 0) continue; // nothing of this column on that page
      let start = 0;
      const hit = mine.find((b) => {
        const inside = b.text.length > 0 && at >= start && at < start + b.text.length;
        if (!inside) start += b.text.length;
        return inside;
      });
      if (!hit) return null;
      const into = at - start;
      if (into > 0 && !hit.block.splitField) return null; // the template never splits this block: something does not line up
      starts.push({
        page: n + 1,
        column,
        blockId: hit.block.id,
        offset: into > 0 ? rawIndex(hit.block.text, into) : 0,
        snippet: (pages[n][column][0] ?? "").replace(/^•\s*/, "").slice(0, 80),
      });
    }
  }
  return { pageCount: pages.length, starts };
}

/**
 * The page each block is shown on, for the blocks of the CURRENT text (`printedBlocks` of it): a block the map starts a page
 * with opens that page; a page that starts INSIDE a block's text begins after that block (the block stays whole on the page
 * where it starts); every other block, printed or not, stays on the page of the block before it.
 */
export function assignPages(blocks: readonly PrintedBlock[], map: PageMap): Map<string, number> {
  const pages = new Map<string, number>();
  for (const column of ["main", "side"] as const) {
    let page = 1;
    let after: number | null = null; // a page that starts inside the previous block
    for (const b of blocks.filter((x) => x.column === column)) {
      if (after !== null) {
        page = after;
        after = null;
      }
      const start = map.starts.find((s) => s.column === column && s.blockId === b.id);
      if (start && start.offset === 0) page = start.page;
      pages.set(b.id, page);
      if (start && start.offset > 0) after = start.page;
    }
  }
  return pages;
}
