/** Purpose: unit tests for the profile-facet rows (lib/profileFacets.ts). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { chunk, FACET_CHUNK, facetsFromRows, parseFacetRows } from "./profileFacets";

test("parseFacetRows: maps rows, lower-cases emails, trims, treats missing values as empty", () => {
  const out = parseFacetRows([
    { email: " Asha@Example.Test ", job_title: " Senior Engineer ", experience_summary: "8+ Years of Industry Experience", technologies: [" React ", "", "Node"] },
    { email: "b@example.test", job_title: null, experience_summary: null, technologies: null },
    { email: "c@example.test" },
  ]);
  assert.deepEqual(out, [
    { email: "asha@example.test", jobTitle: "Senior Engineer", experienceSummary: "8+ Years of Industry Experience", technologies: ["React", "Node"] },
    { email: "b@example.test", jobTitle: "", experienceSummary: "", technologies: [] },
    { email: "c@example.test", jobTitle: "", experienceSummary: "", technologies: [] },
  ]);
});

test("parseFacetRows: no rows is fine, an unexpected shape is null (never trusted)", () => {
  assert.deepEqual(parseFacetRows([]), []);
  assert.deepEqual(parseFacetRows(null), []);
  assert.equal(parseFacetRows("nope"), null);
  assert.equal(parseFacetRows([{ job_title: "x" }]), null, "a row without an email");
  assert.equal(parseFacetRows([{ email: "a@b.test", technologies: "React" }]), null, "technologies must be a list");
});

test("facetsFromRows: embedded primary profiles become facets (distinct technologies from skills, plain skills, tools and projects)", () => {
  const rows = [
    {
      owner: { email: " Asha@Example.Test " },
      current: {
        job_title: " Senior Engineer ",
        experience_summary: "8+ Years of Industry Experience",
        version_skills: [{ name: "Python" }, { name: " sql " }],
        version_list_items: [
          { kind: "tool", value: "Git" },
          { kind: "skill_plain", value: "python" },
          { kind: "certification", value: "AWS Cloud Practitioner" },
          { kind: "domain", value: "Retail" },
        ],
        version_projects: [{ project_technologies: [{ name: "FastAPI" }, { name: "PostgreSQL" }, { name: "" }] }, { project_technologies: [{ name: "git" }] }],
      },
    },
  ];
  assert.deepEqual(facetsFromRows(rows), [
    { email: "asha@example.test", jobTitle: "Senior Engineer", experienceSummary: "8+ Years of Industry Experience", technologies: ["FastAPI", "Git", "PostgreSQL", "Python", "sql"] },
  ]);
});

test("facetsFromRows: tolerates one-item lists for embeds and missing parts; skips rows with no owner or no current version", () => {
  const out = facetsFromRows([
    { owner: [{ email: "a@example.test" }], current: [{ job_title: "QA", experience_summary: "3+ Years", version_skills: null, version_list_items: [], version_projects: null }] },
    { owner: { email: "b@example.test" }, current: null },
    { owner: null, current: { job_title: "x" } },
    { owner: { email: "c@example.test" }, current: {} },
  ]);
  assert.deepEqual(out, [
    { email: "a@example.test", jobTitle: "QA", experienceSummary: "3+ Years", technologies: [] },
    { email: "c@example.test", jobTitle: "", experienceSummary: "", technologies: [] },
  ]);
  assert.deepEqual(facetsFromRows([]), []);
  assert.deepEqual(facetsFromRows(null), []);
  assert.equal(facetsFromRows("nope"), null);
  assert.equal(facetsFromRows([42]), null, "a row that is not an object");
});

test("chunk: splits a long list, keeps order, and an empty list gives no chunks", () => {
  assert.deepEqual(chunk([], 3), []);
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  const many = Array.from({ length: FACET_CHUNK * 2 + 1 }, (_, i) => i);
  assert.deepEqual(chunk(many).map((c) => c.length), [FACET_CHUNK, FACET_CHUNK, 1]);
});
