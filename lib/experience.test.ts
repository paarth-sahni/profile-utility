/** Purpose: unit tests for the experience-line parser and ranges (lib/experience.ts). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { EXPERIENCE_BUCKETS, experienceBucket, experienceBucketOf, experienceHint, isExperienceBucket, parseExperienceYears } from "./experience";

test("parseExperienceYears: the formats that really occur (app default, seed, tests, extraction prompt)", () => {
  const cases: [string, number | null][] = [
    ["8+ Years of Industry Experience", 8],
    ["18+ Years of Industry Experience", 18],
    ["3+ Years", 3],
    ["1+ Years", 1],
    ["8+ Years of experience in backend development", 8],
    ["6+ Years of experience in data engineering", 6],
    ["Fresher", 0],
    ["Fresher (3 months of internship experience)", 0],
    ["Final Year MBA Student", null],
    ["free text summary", null],
    ["", null],
    ["   ", null],
  ];
  for (const [text, years] of cases) assert.equal(parseExperienceYears(text), years, JSON.stringify(text));
});

test("parseExperienceYears: other ways people write it", () => {
  const cases: [string, number | null][] = [
    ["8+ years of industry experience", 8],
    ["8+ YEARS OF INDUSTRY EXPERIENCE", 8],
    ["5 yrs", 5],
    ["5yrs", 5],
    ["5.5+ Years", 5.5],
    ["5 years", 5],
    ["Over 10 years of experience", 10],
    ["10-12 years", 10],
    ["10 – 12 Years", 10],
    ["2 years 6 months", 2.5],
    ["2 years and 6 months", 2.5],
    ["2+ years, 6 months", 2.5],
    ["6 months", 0.5],
    ["6+ months of internship", 0.5],
    ["<1 year", 0],
    ["Less than 1 year", 0],
    ["with 5+ years' experience", 5],
    ["2019 years", null],
    ["Experienced professional", null],
    ["Experience: 2012", null],
  ];
  for (const [text, years] of cases) assert.equal(parseExperienceYears(text), years, JSON.stringify(text));
  assert.equal(parseExperienceYears(null), null);
  assert.equal(parseExperienceYears(undefined), null);
});

test("experienceBucket: the range edges (3, 6 and 10 start a new range; 10+ means ten or more)", () => {
  const cases: [number | null, string][] = [
    [0, "0-2"],
    [2.9, "0-2"],
    [3, "3-5"],
    [5.99, "3-5"],
    [6, "6-9"],
    [9.5, "6-9"],
    [10, "10+"],
    [35, "10+"],
    [null, "unknown"],
  ];
  for (const [years, bucket] of cases) assert.equal(experienceBucket(years), bucket, String(years));
});

test("experienceHint: a tip only for a non-empty line the parser cannot read", () => {
  assert.equal(experienceHint("8+ Years of Industry Experience"), undefined);
  assert.equal(experienceHint("Fresher"), undefined);
  assert.equal(experienceHint("3+ Years"), undefined);
  assert.equal(experienceHint(""), undefined, "empty is a required-field error, not a tip");
  assert.equal(experienceHint("   "), undefined);
  assert.equal(experienceHint(undefined), undefined);
  assert.match(experienceHint("Final Year MBA Student") ?? "", /8\+ Years of Industry Experience/);
  assert.match(experienceHint("lots") ?? "", /Fresher/);
});

test("experienceBucketOf and isExperienceBucket", () => {
  assert.equal(experienceBucketOf("8+ Years of Industry Experience"), "6-9");
  assert.equal(experienceBucketOf("10+ Years of Industry Experience"), "10+");
  assert.equal(experienceBucketOf("Fresher (3 months of internship experience)"), "0-2");
  assert.equal(experienceBucketOf("Final Year MBA Student"), "unknown");
  assert.equal(experienceBucketOf(""), "unknown");
  for (const b of EXPERIENCE_BUCKETS) assert.ok(isExperienceBucket(b.id));
  assert.equal(isExperienceBucket("5-8"), false);
  assert.equal(isExperienceBucket(""), false);
});
