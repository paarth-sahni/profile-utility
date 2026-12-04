/**
 * Purpose: (re)makes the fixtures of lib/pdfPageMap.test.ts: renders a few FICTIONAL internal profiles to PDF with the real
 * templates and LibreOffice (lib/pdfRender.ts), reads each page's text per column (lib/pdfColumns.ts) and saves the profile
 * with that text as lib/fixtures/page-map/<name>.json. The unit tests then check the page mapping against real PDFs without
 * needing LibreOffice. Run again after changing the templates (scripts/patch-templates.py):
 *   npx tsx --require ./scripts/stubServerOnly.cjs scripts/page-map-fixtures.mts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readPdfColumns } from "../lib/pdfColumns";
import { mapPageBreaks, printedBlocks } from "../lib/pdfPageMap";
import { renderProfilePdf } from "../lib/pdfRender";
import { previewLayout } from "../lib/previewEdit";
import type { InternalResume } from "../lib/schemas";

const OUT = path.join(process.cwd(), "lib", "fixtures", "page-map");

const sentence = (n: number, topic: string) =>
  Array.from({ length: n }, (_, i) => `Sentence ${i + 1} about the ${topic}, written only to fill the line with ordinary words.`).join(" ");

const base: InternalResume = {
  name: "Testy McSample",
  jobTitle: "Senior Software Engineer",
  experienceSummary: "8+ Years of Industry Experience",
  specialization: "Java and cloud platforms",
  overview: "A fictional engineer used only for tests.",
  education: [{ year: "2014", qualification: "B.E. Computer Science" }],
  projects: [],
  skills: [{ name: "Java", rating: "4.5" }],
  certifications: [],
  tools: [],
  managerialExperience: [],
  domains: [],
  languages: [],
};

const project = (n: number, descriptionSentences: number, bullets: number): InternalResume["projects"][number] => ({
  duration: `Jan 20${10 + n} - Dec 20${11 + n}`,
  title: `Sample Project ${n}`,
  toolsAndTechnologies: ["Java", "Spring Boot", "PostgreSQL"],
  teamSize: String(3 + n),
  role: "Developer",
  projectLink: n % 2 ? "NDA" : "",
  description: sentence(descriptionSentences, `project ${n}`),
  responsibilities: Array.from({ length: bullets }, (_, i) => `Responsibility ${i + 1} of project ${n}, kept short`),
});

const FIXTURES: Record<string, InternalResume> = {
  // one page, nothing optional
  short: { ...base },
  // two pages: a long overview, several projects with long descriptions (a page may start inside one), a long sidebar
  long: {
    ...base,
    overview: `${sentence(5, "overview")}\n${sentence(3, "second paragraph")}`,
    projects: [project(1, 6, 3), project(2, 2, 2), project(3, 7, 4), project(4, 1, 5), project(5, 5, 2)],
    skills: Array.from({ length: 14 }, (_, i) => ({ name: `Skill number ${i + 1}`, rating: String((i % 5) + 1) })),
    certifications: ["Sample Cloud Associate", "Example Scrum Basics"],
    tools: ["Git", "Docker", "Jira"],
    managerialExperience: ["Team building"],
    domains: ["Fintech", "Retail"],
    languages: ["English", "Hindi"],
  },
  // a project without dates, a blank rating, typographic characters (en dash, curly quotes, a ligature "fi")
  typography: {
    ...base,
    overview: "Works on “efficient” financial systems – and writes the specifications.",
    projects: [{ ...project(1, 1, 2), duration: "", description: "The firm’s office suite — a fictional example." }],
    skills: [{ name: "SQL", rating: "" }, { name: "Java", rating: "4" }],
  },
};

mkdirSync(OUT, { recursive: true });
for (const [name, data] of Object.entries(FIXTURES)) {
  const pdf = await renderProfilePdf("internal", data);
  const pages = await readPdfColumns(new Uint8Array(pdf));
  writeFileSync(path.join(OUT, `${name}.json`), `${JSON.stringify({ data, pages }, null, 1)}\n`);
  const map = mapPageBreaks(printedBlocks(previewLayout(data), data), pages);
  console.log(`${name}: ${pages.length} page(s), map ${map ? JSON.stringify(map.starts) : "NULL (no match)"}`);
}
