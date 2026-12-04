"use client";

/**
 * Purpose: the editable view of an internal profile on the Preview & Submit step, laid out like the PDF: the header (name,
 * job title, experience, specialization, "A PROUD MEMBER OF" and the logo), the main column (Overview, Education & Training,
 * Projects) and the sidebar (Skills, Certifications, Tools, Managerial Experience, Domain, Languages).
 * Only the text under the headings can be edited (lib/previewEdit.ts decides which fields, from the profile as it was when
 * Preview opened): headings stay real headings, field labels and the header stay plain text, and nothing can be added,
 * removed or moved here. Every edit goes to `onEdit(path, value)`, which updates the same profile data as the Edit page.
 *
 * Page breaks ("Show page breaks", `pages`): the view is split into one white sheet per PDF page, with a dashed "Page break ·
 * Page N starts here" between them. Where each page starts comes from the real PDF (lib/pdfPageMap.ts), per column: each block
 * (a heading, a field, a bullet, a sidebar item) is shown on the sheet the PDF prints it on. A long text a page starts inside
 * (the overview, a project description) stays whole on the earlier sheet, with a dashed note saying where the next page
 * starts. Without `pages` it is one continuous sheet. After an edit (`stale`), the dividers are greyed out and a note says
 * to click Show page breaks again.
 */
import { useMemo, type ReactNode } from "react";
import PlainTextField from "@/components/PlainTextField";
import type { Range } from "@/components/fields";
import { assignPages, printedBlocks, type PageMap } from "@/lib/pdfPageMap";
import { getAt, type PreviewField, type PreviewLayout } from "@/lib/previewEdit";
import { hasText } from "@/lib/previewModel";
import type { InternalResume } from "@/lib/schemas";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

// the PDF's text styles (Lexend; 11pt body text, 10pt red section headings)
const BODY = "font-light text-[14.5px] leading-[1.55] text-ink";
const VALUE = "font-light text-[14.5px] leading-[1.4] text-[#231F20]";
const LABEL = "font-normal text-[14.5px] leading-[1.4] text-ink";
const HEADING = "font-light text-[13px] text-brand-500";
const SHEET = "border border-gray-200 bg-white px-5 py-6 shadow-sm sm:px-10 sm:py-8";

export interface PreviewPages {
  map: PageMap;
  /** The text changed since the PDF the map was made from. */
  stale: boolean;
}

export default function InternalPreviewEditor({
  header,
  layout,
  data,
  onEdit,
  errors,
  highlights,
  pages = null,
}: {
  /** The profile as Preview opened it: the read-only header comes from here. */
  header: InternalResume;
  layout: PreviewLayout;
  /** The current profile (the values of the fields). */
  data: InternalResume;
  onEdit: (path: string, value: string) => void;
  /** Field path -> the problem to show on it. */
  errors: Record<string, string>;
  /** Field path -> parts of its text that name a registered client. */
  highlights: Record<string, Range[]>;
  /** The PDF's page breaks (Show page breaks), or null for one continuous sheet. */
  pages?: PreviewPages | null;
}) {
  const pageOf = useMemo(() => (pages ? assignPages(printedBlocks(layout, data), pages.map) : null), [pages, layout, data]);
  const sheetCount = pages ? pages.map.pageCount : 1;
  /** A page that starts inside this block's text (the block stays whole on the earlier sheet). */
  const startsInside = (id: string) => pages?.map.starts.find((s) => s.blockId === id && s.offset > 0) ?? null;

  const edit = (f: PreviewField | null, props: { inline?: boolean; className?: string } = {}) =>
    f && (
      <PlainTextField
        key={f.path}
        field={f}
        value={getAt(data, f.path)}
        onChange={(v) => onEdit(f.path, v)}
        error={errors[f.path]}
        highlights={highlights[f.path]}
        inline={props.inline}
        className={props.className ?? VALUE}
      />
    );
  /** The items of a list printed on one line with ", " between them (tools): one field each. */
  const commaList = (fields: PreviewField[]) =>
    fields.map((f, i) => (
      <span key={f.path}>
        {edit(f, { inline: true })}
        {i < fields.length - 1 && <span className={VALUE}>, </span>}
      </span>
    ));
  /** A field that a page starts inside of: the field, then a dashed note saying where the next page starts. */
  const withInsideNote = (id: string, node: ReactNode) => {
    const inside = startsInside(id);
    return (
      <>
        {node}
        {inside && (
          <p data-page-starts-inside={inside.page} className={`mt-2 border-t border-dashed pt-1 text-xs ${pages?.stale ? "border-gray-300 text-gray-400" : "border-gray-400 text-ink-light"}`}>
            Page {inside.page} starts inside this text, at “{inside.snippet}…”
          </p>
        )}
      </>
    );
  };

  const sheet = (n: number) => {
    const on = (id: string) => !pageOf || (pageOf.get(id) ?? 1) === n;
    const any = (...ids: string[]) => ids.some(on);
    const projectIds = (p: PreviewLayout["projects"][number]) => [
      `project:${p.number}:h`,
      ...[p.name, p.teamSize, p.role, p.link, p.description].filter((f): f is PreviewField => f !== null).map((f) => f.path),
      `project:${p.number}:tools`,
      ...p.bullets.map((b) => b.path),
    ];
    const itemSection = (title: string, id: string, fields: PreviewField[]) => {
      if (fields.length === 0 || !any(`${id}:h`, ...fields.map((f) => f.path))) return null;
      return (
        <Section key={id} title={on(`${id}:h`) ? title : null}>
          <ul className="space-y-2">
            {fields.filter((f) => on(f.path)).map((f) => (
              <li key={f.path}>{edit(f)}</li>
            ))}
          </ul>
        </Section>
      );
    };
    const shownProjects = layout.projects.filter((p) => any(...projectIds(p)));
    const mainColumn = [
      any("overview:h", layout.overview.path) && (
        <Section key="overview" title={on("overview:h") ? "Overview" : null}>
          {on(layout.overview.path) && withInsideNote(layout.overview.path, edit(layout.overview, { className: BODY }))}
        </Section>
      ),
      any("education:h", ...layout.education.flatMap((e) => [e.year.path, e.qualification.path])) && (
        <Section key="education" title={on("education:h") ? "Education & Training" : null}>
          {layout.education
            .filter((e) => any(e.year.path, e.qualification.path))
            .map((e) => (
              <div key={e.year.path} className="space-y-1">
                {on(e.year.path) && edit(e.year, { inline: true, className: BODY })}
                {on(e.qualification.path) && edit(e.qualification, { className: BODY })}
              </div>
            ))}
        </Section>
      ),
      layout.projects.length > 0 && (on("projects:h") || shownProjects.length > 0) && (
        <Section key="projects" title={on("projects:h") ? "Projects" : null}>
          <div className="space-y-9">
            {shownProjects.map((p) => {
              const head = on(`project:${p.number}:h`);
              return (
                <section
                  key={p.number}
                  {...(head ? { "aria-labelledby": `preview-project-${p.number}` } : { "aria-label": `Project ${p.number} (continued)` })}
                  className="space-y-3"
                >
                  {head && (
                    <div className="flex flex-wrap items-baseline gap-x-1">
                      <h4 id={`preview-project-${p.number}`} className={`${LABEL} underline underline-offset-2`}>
                        Project {p.number}
                      </h4>
                      {p.dates && (
                        <>
                          <span className={`${LABEL} underline underline-offset-2`} aria-hidden>
                            –
                          </span>
                          {edit(p.dates, { inline: true, className: `${LABEL} underline underline-offset-2` })}
                        </>
                      )}
                    </div>
                  )}
                  {p.name && on(p.name.path) && edit(p.name)}
                  {p.tools.length > 0 && on(`project:${p.number}:tools`) && (
                    <Labelled label="Tools & Technologies">
                      <p className="leading-[1.8]">{commaList(p.tools)}</p>
                    </Labelled>
                  )}
                  {p.teamSize && on(p.teamSize.path) && <Labelled label="Team Size">{edit(p.teamSize, { inline: true })}</Labelled>}
                  {p.role && on(p.role.path) && <Labelled label="Role">{edit(p.role)}</Labelled>}
                  {p.link && on(p.link.path) && <Labelled label="Project Link">{edit(p.link)}</Labelled>}
                  {p.description && on(p.description.path) && (
                    <div className="pt-2">{withInsideNote(p.description.path, edit(p.description, { className: BODY }))}</div>
                  )}
                  {p.bullets.some((b) => on(b.path)) && (
                    <ul className="list-disc space-y-1.5 pl-10 pt-2 marker:text-ink">
                      {p.bullets
                        .filter((b) => on(b.path))
                        .map((b) => (
                          <li key={b.path} className={BODY}>
                            {edit(b, { className: BODY })}
                          </li>
                        ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        </Section>
      ),
    ];
    const shownSkills = layout.skills.filter((s) => on(s.name.path));
    const sidebar = [
      (on("skills:h") || shownSkills.length > 0) && (
        <Section key="skills" title={on("skills:h") ? "Skills" : null}>
          <ul className="space-y-3">
            {shownSkills.map((s) => (
              <li key={s.name.path}>
                {edit(s.name, { className: `${LABEL} text-ink` })}
                <span className={VALUE}>
                  (
                  {edit(s.rating, { inline: true })}
                  /5)
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ),
      itemSection("Certifications", "certifications", layout.certifications),
      layout.tools.length > 0 && any("tools:h", "tools") && (
        <Section key="tools" title={on("tools:h") ? "Tools" : null}>
          {on("tools") && <p className="leading-[1.8]">{commaList(layout.tools)}</p>}
        </Section>
      ),
      itemSection("Managerial Experience", "managerial", layout.managerialExperience),
      itemSection("Domain", "domains", layout.domains),
      itemSection("Languages", "languages", layout.languages),
    ];
    return (
      <article
        key={n}
        aria-label={sheetCount > 1 ? `Your profile, page ${n} of ${sheetCount}, as laid out in the PDF` : "Your profile, as laid out in the PDF"}
        className={SHEET}
        data-preview-editor={n === 1 ? "" : undefined}
        data-page-sheet={pageOf ? n : undefined}
      >
        {n === 1 && (
          <>
            <p className="mb-4 border-l-2 border-focus bg-sky-50 px-3 py-2 text-xs text-ink-light">
              Edit the text below. Headings, labels and the layout stay as they are; to add, remove or move items use ← Back to edit.
              <span className="font-medium text-ink"> Show page breaks splits this view into the PDF&apos;s pages.</span>
            </p>

            {/* header (read-only) */}
            <div className="flex flex-col-reverse gap-4 border-b border-[#888888] pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p className="text-[24px] font-medium leading-tight text-ink">{header.name}</p>
                <p className="mt-1 text-[16px] text-ink">{header.jobTitle}</p>
                {hasText(header.experienceSummary) && <p className={`mt-1 ${BODY}`}>{header.experienceSummary}</p>}
                {hasText(header.specialization) && <p className={BODY}>{header.specialization}</p>}
              </div>
              <div className="shrink-0">
                <p className="text-[10px] text-[#666666]">A PROUD MEMBER OF</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${BASE}/img/logo.png`} alt="InfoBeans" width={240} height={76} className="mt-2 h-12 w-auto" />
              </div>
            </div>
          </>
        )}

        <div className={`grid gap-8 md:grid-cols-[minmax(0,2.17fr)_minmax(0,1fr)] ${n === 1 ? "mt-6" : ""}`}>
          <div className="min-w-0 space-y-7">{mainColumn}</div>
          <aside aria-label={n === 1 ? "Skills and more" : `Skills and more, page ${n}`} className="min-w-0 space-y-7">
            {sidebar}
          </aside>
        </div>
      </article>
    );
  };

  if (!pageOf) return sheet(1);
  return (
    <div data-page-sheets={sheetCount} data-page-breaks-stale={pages?.stale ? "true" : undefined}>
      {pages?.stale && (
        <p role="status" className="mb-3 border-l-2 border-gray-400 bg-gray-50 px-3 py-2 text-sm text-ink-light" data-page-breaks-stale-note>
          Text changed: click Show page breaks to update
        </p>
      )}
      {Array.from({ length: sheetCount }, (_, i) => i + 1).map((n) => (
        <div key={n}>
          {n > 1 && <PageDivider page={n} stale={!!pages?.stale} />}
          {sheet(n)}
        </div>
      ))}
    </div>
  );
}

/** The dashed line between two sheets: "Page break · Page N starts here" (greyed out when the text changed since). */
function PageDivider({ page, stale }: { page: number; stale: boolean }) {
  return (
    <div
      role="separator"
      aria-label={`Page break. Page ${page} starts here`}
      data-page-break={page}
      className={`flex items-center gap-3 py-4 text-xs font-medium ${stale ? "text-gray-400 opacity-60" : "text-ink-light"}`}
    >
      <span className={`h-0 flex-1 border-t-2 border-dashed ${stale ? "border-gray-300" : "border-gray-400"}`} aria-hidden />
      <span>Page break · Page {page} starts here</span>
      <span className={`h-0 flex-1 border-t-2 border-dashed ${stale ? "border-gray-300" : "border-gray-400"}`} aria-hidden />
    </div>
  );
}

function Section({ title, children }: { title: string | null; children: ReactNode }) {
  return (
    <section>
      {title && <h3 className={`mb-3 ${HEADING}`}>{title}</h3>}
      {children}
    </section>
  );
}

/** A field label (read-only plain text, as in the PDF) with its value under it. */
function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className={LABEL}>{label}</p>
      {children}
    </div>
  );
}
