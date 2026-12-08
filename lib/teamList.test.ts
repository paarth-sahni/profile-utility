/** Purpose: unit tests for lib/teamList.ts (Profile Hub team list filters). Fictional people only. */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { ProfileFacet } from "./profileFacets";
import { facetsByEmail, filterTeam, needsProfileData, parseTeamFilters, roleOptions, teamHref, technologyOptions, unreadableExperienceCount, type TeamFilters } from "./teamList";
import type { Employee } from "./teamsClient";

const e = (name: string, ibCode: string | null, deliveryUnit: string, department: string, role: string | null = "Engineer"): Employee => ({ name, ibCode, email: `${name.split(" ")[0].toLowerCase()}@example.test`, role, deliveryUnit, department, managerEmail: null });
const PEOPLE = [e("Zara Fictional", "IB1001", "Unit A", "Engineering"), e("arun Sample", "IB2002", "Unit B", "Quality"), e("Mina Example", null, "Unit A", "Quality")];

const NONE: TeamFilters = { scope: "mine", deliveryUnit: "", department: "", role: "", experience: "", technology: "", q: "" };
const names = (list: Employee[]) => list.map((p) => p.name);

test("parseTeamFilters: My team by default; unexpected values fall back", () => {
  assert.deepEqual(parseTeamFilters({}), NONE);
  assert.deepEqual(parseTeamFilters({ scope: "all", du: " Unit A ", dept: ["Quality", "x"], q: "ar" }), { ...NONE, scope: "all", deliveryUnit: "Unit A", department: "Quality", q: "ar" });
  assert.deepEqual(parseTeamFilters({ role: "QA Engineer", exp: "6-9", tech: " React " }), { ...NONE, role: "QA Engineer", experience: "6-9", technology: "React" });
  assert.equal(parseTeamFilters({ scope: "everyone" }).scope, "mine");
  assert.equal(parseTeamFilters({ scope: "shared" }).scope, "shared", "profiles shared with me");
  assert.equal(parseTeamFilters({ scope: "shared" }, "all").scope, "shared");
  assert.equal(teamHref({ ...NONE, scope: "shared" }), "/manage?tab=team&scope=shared");
  assert.equal(parseTeamFilters({}, "all").scope, "all", "no scope in the address: the role's default (People Partner: everyone)");
  assert.equal(parseTeamFilters({ scope: "mine" }, "all").scope, "mine", "an explicit choice wins over the default");
  assert.equal(parseTeamFilters({ scope: "everyone" }, "all").scope, "all", "an unknown value falls back to the default");
  assert.equal(parseTeamFilters({ exp: "5-8" }).experience, "", "an unknown experience range is ignored");
  assert.equal(parseTeamFilters({ q: "x".repeat(500) }).q.length, 100);
  assert.equal(parseTeamFilters({ tech: "x".repeat(500) }).technology.length, 100);
});

test("filterTeam: unit, department, name or IB code; sorted by name", () => {
  assert.deepEqual(names(filterTeam(PEOPLE, { deliveryUnit: "", department: "", q: "" })), ["arun Sample", "Mina Example", "Zara Fictional"]);
  assert.deepEqual(names(filterTeam(PEOPLE, { deliveryUnit: "Unit A", department: "", q: "" })), ["Mina Example", "Zara Fictional"]);
  assert.deepEqual(names(filterTeam(PEOPLE, { deliveryUnit: "Unit A", department: "Quality", q: "" })), ["Mina Example"]);
  assert.deepEqual(names(filterTeam(PEOPLE, { deliveryUnit: "", department: "", q: "SAMPLE" })), ["arun Sample"]);
  assert.deepEqual(names(filterTeam(PEOPLE, { deliveryUnit: "", department: "", q: "ib10" })), ["Zara Fictional"], "IB code prefix, any case");
  assert.deepEqual(filterTeam(PEOPLE, { deliveryUnit: "", department: "", q: "1001" }), [], "an IB code matches from its start only");
});

// ---- role, experience, technology ----------------------------------------------------------------------------------------

const TEAM = [
  e("Asha Rao", "IB1", "Unit A", "Engineering", "Software Engineer"),
  e("Ben Lee", "IB2", "Unit A", "Engineering", "Senior Software Engineer"),
  e("Chitra Das", "IB3", "Unit B", "Quality", "QA Engineer"),
  e("Dev Nair", "IB4", "Unit B", "Quality", null),
  e("Esha Roy", "IB5", "Unit A", "Engineering", "Software Engineer"), // no primary profile
];
const facet = (email: string, experienceSummary: string, technologies: string[], jobTitle = ""): ProfileFacet => ({ email: `${email}@example.test`, jobTitle, experienceSummary, technologies });
const FACETS = facetsByEmail([
  facet("asha", "8+ Years of Industry Experience", ["React", "Node.js", "PostgreSQL"], "Senior Engineer"),
  facet("ben", "12+ Years of Industry Experience", ["Java", "React Native"]),
  facet("chitra", "3+ Years", ["Selenium", "react"]),
  facet("dev", "Final Year MBA Student", []),
]);
const run = (patch: Partial<TeamFilters>, facets: Parameters<typeof filterTeam>[2] = FACETS) => names(filterTeam(TEAM, { ...NONE, ...patch }, facets));

test("filterTeam role: a picked role matches exactly, typed text matches as contains", () => {
  assert.deepEqual(run({ role: "Software Engineer" }), ["Asha Rao", "Esha Roy"], "the picked role, not 'Senior Software Engineer'");
  assert.deepEqual(run({ role: "software engineer" }), ["Asha Rao", "Esha Roy"], "any case");
  assert.deepEqual(run({ role: "engineer" }), ["Asha Rao", "Ben Lee", "Chitra Das", "Esha Roy"], "not a listed role, so contains");
  assert.deepEqual(run({ role: "Architect" }), []);
});

test("filterTeam experience: ranges from the profile's line; unreadable lines are 'unknown'; no profile matches none", () => {
  assert.deepEqual(run({ experience: "6-9" }), ["Asha Rao"]);
  assert.deepEqual(run({ experience: "10+" }), ["Ben Lee"]);
  assert.deepEqual(run({ experience: "3-5" }), ["Chitra Das"]);
  assert.deepEqual(run({ experience: "unknown" }), ["Dev Nair"], "has a profile, line unreadable (Esha has no profile at all)");
  assert.deepEqual(run({ experience: "0-2" }), []);
});

test("filterTeam technology: a picked technology matches exactly (case-insensitive), typed text as contains", () => {
  assert.deepEqual(run({ technology: "React" }), ["Asha Rao", "Chitra Das"], "'React' is on offer, so React Native is not it");
  assert.deepEqual(run({ technology: "react" }), ["Asha Rao", "Chitra Das"]);
  assert.deepEqual(run({ technology: "Rea" }), ["Asha Rao", "Ben Lee", "Chitra Das"], "typed prefix: contains");
  assert.deepEqual(run({ technology: "COBOL" }), []);
});

test("filterTeam: filters combine; the search also reads role, job title and technology", () => {
  assert.deepEqual(run({ deliveryUnit: "Unit A", technology: "React" }), ["Asha Rao"]);
  assert.deepEqual(run({ role: "Software Engineer", experience: "10+" }), []);
  assert.deepEqual(run({ q: "selenium" }), ["Chitra Das"], "technology");
  assert.deepEqual(run({ q: "senior" }), ["Asha Rao", "Ben Lee"], "job title (Asha) and role (Ben)");
  assert.deepEqual(run({ q: "qa eng" }), ["Chitra Das"], "role");
  assert.deepEqual(run({ q: "asha" }), ["Asha Rao"], "name still works");
});

test("filterTeam: without profile data the experience and technology filters are not applied (the page says so); the rest still work", () => {
  assert.deepEqual(run({ experience: "10+" }, null), run({}, null));
  assert.deepEqual(run({ technology: "React" }, null), run({}, null));
  assert.deepEqual(run({ role: "QA Engineer", experience: "10+" }, null), ["Chitra Das"]);
  assert.deepEqual(run({ q: "selenium" }, null), [], "technology text cannot be searched without profile data");
});

test("needsProfileData, and the option lists", () => {
  assert.equal(needsProfileData(NONE), false);
  assert.equal(needsProfileData({ ...NONE, experience: "3-5" }), true);
  assert.equal(needsProfileData({ ...NONE, technology: " React " }), true);
  assert.deepEqual(roleOptions(TEAM), ["QA Engineer", "Senior Software Engineer", "Software Engineer"], "distinct, sorted, no empty role");
  assert.deepEqual(technologyOptions([...FACETS.values()]), ["React", "Java", "Node.js", "PostgreSQL", "React Native", "Selenium"], "most common first (React counted case-insensitively), then A-Z");
  assert.equal(technologyOptions([...FACETS.values()], 2).length, 2);
  assert.equal(unreadableExperienceCount([...FACETS.values()]), 1);
});

test("teamHref: always names the scope, leaves the other defaults out and keeps what is set", () => {
  assert.equal(teamHref(NONE), "/manage?tab=team&scope=mine");
  assert.equal(teamHref({ ...NONE, scope: "all", deliveryUnit: "Unit A", q: " Asha " }), "/manage?tab=team&scope=all&du=Unit+A&q=Asha");
  assert.equal(teamHref({ ...NONE, role: "QA Engineer", experience: "6-9", technology: "Node.js" }), "/manage?tab=team&scope=mine&role=QA+Engineer&exp=6-9&tech=Node.js");
  const f = { ...NONE, scope: "all" as const, deliveryUnit: "Unit A", department: "Quality", role: "QA Engineer", experience: "10+", technology: "C#", q: "x y" };
  assert.deepEqual(parseTeamFilters(Object.fromEntries(new URL(`http://x${teamHref(f)}`).searchParams)), f, "the address round-trips");
});
