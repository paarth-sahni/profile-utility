/**
 * Purpose: proves that the DATABASE enforces access per role (TASK-02 step 7). Every check signs in as a
 * seeded fictional user with the publishable (anon) key, exactly like a browser would, and talks straight to
 * the local Supabase API, so only Row Level Security, grants and triggers stand between the caller and the data.
 *
 * Requires the local stack with the seed applied: `npm run db:start && npm run db:reset`.
 * Run: `npm run test:rls` (reads NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from .env.local).
 * Fictional data only. The service-role key is never used here. Tests clean up what they create.
 */
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { message: string; code?: string } | null };

const PASSWORD = "password123";
const ROLES = ["member", "member2", "checker", "manager", "admin"] as const;
type RoleName = (typeof ROLES)[number];

/** Tables keyed by version_id, then the ones keyed through a project / experience row. */
const VERSION_TABLES = [
  "version_education",
  "version_projects",
  "version_skills",
  "version_list_items",
  "version_experience",
  "version_review_flags",
] as const;
const PROJECT_TABLES = ["project_technologies", "project_responsibilities"] as const;
const HIGHLIGHT_TABLE = "experience_highlights";
const ALL_TABLES = [
  "app_users",
  "profiles",
  "profile_versions",
  ...VERSION_TABLES,
  ...PROJECT_TABLES,
  HIGHLIGHT_TABLE,
  "checker_reviews",
  "review_items",
  "audit_log",
  "app_settings",
  "compliance_names",
  "compliance_name_sources",
  "compliance_sync_runs",
  "compliance_settings",
] as const;

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not set. Add it to .env.local (see .env.example) and run via npm run test:rls.`);
  }
  return value;
}

function newClient(): SupabaseClient {
  return createClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function signedIn(role: RoleName): Promise<SupabaseClient> {
  const client = newClient();
  const { error } = await client.auth.signInWithPassword({ email: `${role}@example.test`, password: PASSWORD });
  if (error) throw new Error(`Sign-in as ${role} failed: ${error.message}. Did you run npm run db:reset?`);
  return client;
}

const rows = (res: Result): Row[] => (Array.isArray(res.data) ? (res.data as Row[]) : []);
/** A request that returned an error or touched no row counts as "nothing happened". */
const nothingHappened = (res: Result): boolean => res.error !== null || rows(res).length === 0;
const ids = (list: Row[], key: string): string[] => list.map((r) => String(r[key]));

const roleOf = new Map<RoleName, SupabaseClient>();
const anon = newClient();
let userId: Record<RoleName, string>;
/** Seeded fixtures, read through the admin's own session (admin may read everything). */
let profileA: string; // internal, owned by member
let profileB: string; // external, owned by admin
let profileC: string; // internal, owned by member2
let versionsA: string[];
let versionsB: string[];
let versionsC: string[];

const db = (r: RoleName): SupabaseClient => {
  const client = roleOf.get(r);
  if (!client) throw new Error(`no session for ${r}`);
  return client;
};

before(async () => {
  for (const r of ROLES) roleOf.set(r, await signedIn(r));

  const users = rows(await db("admin").from("app_users").select("id,email"));
  userId = Object.fromEntries(
    ROLES.map((r) => [r, String(users.find((u) => u.email === `${r}@example.test`)?.id)]),
  ) as Record<RoleName, string>;

  const profiles = rows(await db("admin").from("profiles").select("id,owner_id,candidate_name"));
  profileA = String(profiles.find((p) => p.owner_id === userId.member)?.id);
  profileB = String(profiles.find((p) => p.owner_id === userId.admin)?.id);
  profileC = String(profiles.find((p) => p.owner_id === userId.member2)?.id);
  assert.ok(
    profileA !== "undefined" && profileB !== "undefined" && profileC !== "undefined",
    "seed profiles missing: run npm run db:reset",
  );

  const versions = rows(await db("admin").from("profile_versions").select("id,profile_id"));
  versionsA = ids(versions.filter((v) => v.profile_id === profileA), "id");
  versionsB = ids(versions.filter((v) => v.profile_id === profileB), "id");
  versionsC = ids(versions.filter((v) => v.profile_id === profileC), "id");
  assert.equal(versionsA.length, 2);
  assert.equal(versionsB.length, 2);
  assert.equal(versionsC.length, 1);
});

after(async () => {
  for (const client of roleOf.values()) await client.auth.signOut();
});

describe("app_users: each role gets exactly its rows", () => {
  // managers and admins see every seeded user: the five roles and lead@ (a team_member who leads people in the mock Teams data)
  const expected: Record<RoleName, number> = { member: 1, member2: 1, checker: 1, manager: 6, admin: 6 };
  for (const r of ROLES) {
    test(`${r} sees ${expected[r]} row(s)`, async () => {
      const res = await db(r).from("app_users").select("id,email,role");
      assert.equal(res.error, null);
      // Count only the seeded @example.test users: real people who signed in with Google on this laptop
      // also have app_users rows, and must not change the result.
      const seeded = rows(res).filter((u) => String(u.email).endsWith("@example.test"));
      assert.equal(seeded.length, expected[r]);
      if (r === "member" || r === "member2" || r === "checker") {
        // These roles may read only themselves, so the TOTAL (not just the seeded count) must be 1.
        assert.equal(rows(res).length, 1);
        assert.equal(rows(res)[0]?.id, userId[r]);
      }
    });
  }
});

describe("profiles: each role gets exactly its rows", () => {
  const expected: Record<RoleName, string[]> = {
    member: ["A"], member2: ["C"], checker: ["A", "B", "C"], manager: ["A", "B", "C"], admin: ["A", "B", "C"],
  };
  const idOf = (k: string): string => (k === "A" ? profileA : k === "B" ? profileB : profileC);
  for (const r of ROLES) {
    test(`${r} sees profiles ${expected[r].join("+")}`, async () => {
      const res = await db(r).from("profiles").select("id");
      assert.equal(res.error, null);
      const want = expected[r].map(idOf).sort();
      // Roles that read everything also see profiles that real people saved on this laptop, so compare only
      // the seeded ones. Members must match exactly: any extra row would be a leak.
      const all = ids(rows(res), "id");
      const seen = r === "member" || r === "member2" ? all : all.filter((id) => [profileA, profileB, profileC].includes(id));
      assert.deepEqual(seen.sort(), want);
    });
  }

  // Member-vs-member (A vs C, both directions) and member-vs-admin (B): nothing readable by guessing ids.
  const foreignTo: Array<{ who: "member" | "member2"; label: string; profile: () => string; versions: () => string[] }> = [
    { who: "member", label: "member2's profile", profile: () => profileC, versions: () => versionsC },
    { who: "member", label: "the admin's profile", profile: () => profileB, versions: () => versionsB },
    { who: "member2", label: "member's profile", profile: () => profileA, versions: () => versionsA },
    { who: "member2", label: "the admin's profile", profile: () => profileB, versions: () => versionsB },
  ];
  for (const f of foreignTo) {
    test(`${f.who} cannot read ${f.label}, its versions or rebuild them, by guessing ids`, async () => {
      const m = db(f.who);
      assert.ok(nothingHappened(await m.from("profiles").select("*").eq("id", f.profile())));
      assert.ok(nothingHappened(await m.from("profile_versions").select("*").eq("profile_id", f.profile())));
      for (const v of f.versions()) {
        assert.ok(nothingHappened(await m.from("profile_versions").select("*").eq("id", v)));
        const rebuilt = await m.rpc("get_profile_version", { p_version_id: v });
        assert.equal(rebuilt.data, null, "get_profile_version must return nothing for someone else's version");
      }
    });
  }

  test("each member can rebuild their own version", async () => {
    const cases = [["member", versionsA[0], "Alex Sample"], ["member2", versionsC[0], "Jamie Placeholder"]] as const;
    for (const [who, version, name] of cases) {
      const rebuilt = await db(who).rpc("get_profile_version", { p_version_id: version });
      assert.equal(rebuilt.error, null);
      assert.equal((rebuilt.data as { data: { name: string } }).data.name, name);
    }
  });
});

describe("anon reads and writes nothing", () => {
  for (const table of ALL_TABLES) {
    test(`anon cannot read or write ${table}`, async () => {
      assert.ok(nothingHappened(await anon.from(table).select("*")));
      assert.ok(nothingHappened(await anon.from(table).insert({}).select()));
      assert.ok(nothingHappened(await anon.from(table).delete().neq("created_at", "1970-01-01").select()));
    });
  }

  test("anon cannot call the save or rebuild functions", async () => {
    assert.notEqual((await anon.rpc("get_profile_version", { p_version_id: versionsA[0] })).error, null);
    const save = await anon.rpc("save_profile_version", {
      p_profile_id: null, p_template: "internal", p_kind: "base", p_label: "x", p_parent: null,
      p_source: "scratch", p_profile: { name: "x" }, p_flags: [], p_analysis: null, p_prompt_plan: null,
    });
    assert.notEqual(save.error, null);
  });
});

/** A fully filled fictional profile of each template, so every child table gets rows. */
const FULL_INTERNAL = {
  name: "Scratch Internal", jobTitle: "Engineer", experienceSummary: "3+ Years", specialization: "Testing", overview: "x",
  education: [{ year: "2020", qualification: "B.E., Riverside University" }],
  projects: [{ duration: "2021 - 2022", title: "Scratch Project", toolsAndTechnologies: ["Go", "Redis"], teamSize: "2-3", role: "Dev",
    projectLink: "", description: "d", responsibilities: ["Built it", "Tested it"] }],
  skills: [{ name: "Go", rating: "4" }], certifications: ["Cert"], tools: ["Git"], managerialExperience: ["Led"],
  domains: ["Retail"], languages: ["English"],
};
const FULL_EXTERNAL = {
  name: "Scratch External", jobTitle: "Engineer", experienceSummary: "3+ Years", specialization: "Testing", overview: "x",
  education: [{ year: "2020", qualification: "B.E., Riverside University" }],
  skills: ["Go"], tools: ["Git"], certifications: ["Cert"],
  projects: [{ duration: "2021 - 2022", client: "Northwind", teamSize: "2", role: "Dev", description: "d", responsibilities: ["Built it"] }],
  experience: [{ company: "Contoso", position: "Dev", duration: "2020 - 2022", highlights: ["Shipped"] }],
};

async function saveAs(r: RoleName, template: "internal" | "external", profile: object): Promise<string> {
  const res = await db(r).rpc("save_profile_version", {
    p_profile_id: null, p_template: template, p_kind: "base", p_label: "Base", p_parent: null, p_source: "scratch",
    p_profile: profile, p_flags: [{ path: "name", reason: "check" }], p_analysis: null, p_prompt_plan: null,
  });
  assert.equal(res.error, null, `fixture save as ${r} failed: ${res.error?.message}`);
  const vid = String((res.data as Row[])[0].new_version_id);
  return String(rows(await db(r).from("profile_versions").select("profile_id").eq("id", vid))[0].profile_id);
}

describe("child tables follow their version's access", () => {
  const MEMBERS = ["member", "member2"] as const;
  type Member = (typeof MEMBERS)[number];
  const scratchProfiles: string[] = [];
  /** Version / project / experience keys each member is entitled to (their own profiles), via the admin session. */
  const own: Record<Member, { versions: string[]; projects: string[]; experience: string[] }> = {
    member: { versions: [], projects: [], experience: [] },
    member2: { versions: [], projects: [], experience: [] },
  };

  before(async () => {
    // Own AND foreign rows in EVERY child table, for both members: A (member, internal) and C (member2, internal)
    // cover the internal tables, an external scratch profile per member covers the external ones, and the admin's
    // B (external) plus an internal scratch profile are foreign to both.
    scratchProfiles.push(await saveAs("admin", "internal", FULL_INTERNAL));
    scratchProfiles.push(await saveAs("member", "external", FULL_EXTERNAL));
    scratchProfiles.push(await saveAs("member2", "external", FULL_EXTERNAL));
    const admin = db("admin");
    for (const m of MEMBERS) {
      const mine = ids(rows(await admin.from("profiles").select("id").eq("owner_id", userId[m])), "id");
      own[m].versions = ids(rows(await admin.from("profile_versions").select("id").in("profile_id", mine)), "id");
      own[m].projects = ids(rows(await admin.from("version_projects").select("id").in("version_id", own[m].versions)), "id");
      own[m].experience = ids(rows(await admin.from("version_experience").select("id").in("version_id", own[m].versions)), "id");
    }
  });
  after(async () => {
    for (const id of scratchProfiles) await db("admin").from("profiles").delete().eq("id", id);
  });

  for (const m of MEMBERS) {
    const other: Member = m === "member" ? "member2" : "member";

    for (const table of VERSION_TABLES) {
      test(`${table}: ${m} sees exactly their own versions' rows, none of ${other}'s; checker and manager see all`, async () => {
        const all = rows(await db("admin").from(table).select("version_id"));
        const mineExpected = all.filter((r) => own[m].versions.includes(String(r.version_id)));
        const othersRows = all.filter((r) => own[other].versions.includes(String(r.version_id)));
        const foreign = all.filter((r) => !own[m].versions.includes(String(r.version_id)));
        assert.ok(mineExpected.length > 0 && othersRows.length > 0 && foreign.length > 0, `fixtures must put own, ${other}'s and foreign rows in ${table}`);
        const seen = rows(await db(m).from(table).select("version_id"));
        assert.deepEqual(ids(seen, "version_id").sort(), ids(mineExpected, "version_id").sort());
        assert.ok(seen.every((r) => !own[other].versions.includes(String(r.version_id))), `${m} read ${other}'s rows in ${table}`);
        for (const r of ["checker", "manager"] as const) {
          assert.equal(rows(await db(r).from(table).select("version_id")).length, all.length);
        }
      });
    }

    for (const table of PROJECT_TABLES) {
      test(`${table}: ${m} sees exactly their own projects' rows, none of ${other}'s`, async () => {
        const all = rows(await db("admin").from(table).select("project_id"));
        const mineExpected = all.filter((r) => own[m].projects.includes(String(r.project_id)));
        const othersRows = all.filter((r) => own[other].projects.includes(String(r.project_id)));
        assert.ok(mineExpected.length > 0 && othersRows.length > 0, `fixtures must put own and ${other}'s rows in ${table}`);
        const seen = rows(await db(m).from(table).select("project_id"));
        assert.deepEqual(ids(seen, "project_id").sort(), ids(mineExpected, "project_id").sort());
        assert.ok(seen.every((r) => !own[other].projects.includes(String(r.project_id))), `${m} read ${other}'s rows in ${table}`);
        assert.equal(rows(await db("manager").from(table).select("project_id")).length, all.length);
      });
    }

    test(`${HIGHLIGHT_TABLE}: ${m} sees exactly their own experience rows' highlights, none of ${other}'s`, async () => {
      const all = rows(await db("admin").from(HIGHLIGHT_TABLE).select("experience_id"));
      const mineExpected = all.filter((r) => own[m].experience.includes(String(r.experience_id)));
      const othersRows = all.filter((r) => own[other].experience.includes(String(r.experience_id)));
      assert.ok(mineExpected.length > 0 && othersRows.length > 0, `fixtures must put own and ${other}'s rows in the highlights table`);
      const seen = rows(await db(m).from(HIGHLIGHT_TABLE).select("experience_id"));
      assert.deepEqual(ids(seen, "experience_id").sort(), ids(mineExpected, "experience_id").sort());
      assert.equal(rows(await db("checker").from(HIGHLIGHT_TABLE).select("experience_id")).length, all.length);
    });
  }

  test("a member cannot add rows to a saved version, even their own (versions are immutable)", async () => {
    const res = await db("member")
      .from("version_skills")
      .insert({ version_id: versionsA[0], position: 99, name: "Injected", rating: "5" })
      .select();
    assert.ok(nothingHappened(res), "a later request must not append to an existing version");
  });

  test("a member cannot add rows to someone else's version (another member's or the admin's)", async () => {
    const cases = [["member", versionsC[0]], ["member", versionsB[0]], ["member2", versionsA[0]], ["member2", versionsB[0]]] as const;
    for (const [who, version] of cases) {
      const res = await db(who).from("version_skills").insert({ version_id: version, position: 99, name: "Injected", rating: "5" }).select();
      assert.ok(nothingHappened(res), `${who} injected a row into ${version}`);
    }
  });

  test("checker and manager cannot insert child rows at all", async () => {
    for (const r of ["checker", "manager"] as const) {
      const res = await db(r).from("version_skills").insert({ version_id: versionsA[0], position: 98, name: "x" }).select();
      assert.ok(nothingHappened(res), `${r} inserted a child row`);
    }
  });
});

describe("nobody can UPDATE or DELETE a version or its rows", () => {
  for (const r of ROLES) {
    test(`${r} cannot update or delete a version`, async () => {
      for (const v of [versionsA[0], versionsB[0], versionsC[0]]) {
        assert.ok(nothingHappened(await db(r).from("profile_versions").update({ label: "Tampered" }).eq("id", v).select()));
      }
      const check = rows(await db("admin").from("profile_versions").select("id,label").in("id", [...versionsA, ...versionsB, ...versionsC]));
      assert.ok(check.every((v) => v.label !== "Tampered"));
      if (r !== "admin") {
        assert.ok(nothingHappened(await db(r).from("profile_versions").delete().eq("id", versionsA[0]).select()));
      }
    });

    test(`${r} cannot update a child row`, async () => {
      const res = await db(r).from("version_skills").update({ name: "Tampered" }).eq("version_id", versionsA[0]).select();
      assert.ok(nothingHappened(res));
      const check = rows(await db("admin").from("version_skills").select("name").eq("version_id", versionsA[0]));
      assert.ok(check.every((s) => s.name !== "Tampered"));
    });
  }

  test("only admin may delete a version (the profile's versions are restored by the re-seed, so test on a scratch one)", async () => {
    const saved = await db("member").rpc("save_profile_version", {
      p_profile_id: null, p_template: "internal", p_kind: "base", p_label: "scratch", p_parent: null,
      p_source: "scratch", p_profile: { name: "Scratch Person" }, p_flags: [], p_analysis: null, p_prompt_plan: null,
    });
    assert.equal(saved.error, null);
    const vid = String((saved.data as Row[])[0].new_version_id);
    assert.ok(nothingHappened(await db("member").from("profile_versions").delete().eq("id", vid).select()));
    assert.ok(nothingHappened(await db("manager").from("profile_versions").delete().eq("id", vid).select()));
    const gone = await db("admin").from("profile_versions").delete().eq("id", vid).select();
    assert.equal(gone.error, null);
    assert.equal(rows(gone).length, 1);
    // remove the now empty scratch profile
    const owner = rows(await db("admin").from("profiles").select("id").eq("candidate_name", "Scratch Person"));
    for (const p of owner) await db("admin").from("profiles").delete().eq("id", p.id);
  });
});

describe("roles cannot be changed by the person they belong to", () => {
  test("a member cannot change their own or another member's role", async () => {
    for (const [who, target] of [["member", "member"], ["member2", "member2"], ["member", "member2"], ["member2", "member"]] as const) {
      for (const role of ["admin", "manager", "checker"]) {
        assert.ok(nothingHappened(await db(who).from("app_users").update({ role }).eq("id", userId[target]).select()), `${who} changed ${target} to ${role}`);
      }
    }
    for (const m of ["member", "member2"] as const) {
      const fresh = rows(await db("admin").from("app_users").select("role").eq("id", userId[m]));
      assert.equal(fresh[0]?.role, "team_member");
    }
  });

  test("a manager and a checker cannot change anyone's role", async () => {
    for (const r of ["manager", "checker"] as const) {
      assert.ok(nothingHappened(await db(r).from("app_users").update({ role: "admin" }).eq("id", userId.member).select()));
    }
  });

  test("a member cannot change another column of app_users (email, id)", async () => {
    assert.ok(nothingHappened(await db("member").from("app_users").update({ email: "x@example.test" }).eq("id", userId.member).select()));
  });

  test("an admin cannot change their own role, but can change someone else's", async () => {
    const own = await db("admin").from("app_users").update({ role: "manager" }).eq("id", userId.admin).select();
    assert.ok(nothingHappened(own));
    assert.equal(rows(await db("admin").from("app_users").select("role").eq("id", userId.admin))[0]?.role, "admin");

    const other = await db("admin").from("app_users").update({ role: "checker" }).eq("id", userId.member).select();
    try {
      assert.equal(other.error, null);
      assert.equal(rows(other)[0]?.role, "checker");
    } finally {
      await db("admin").from("app_users").update({ role: "team_member" }).eq("id", userId.member);
    }
    assert.equal(rows(await db("admin").from("app_users").select("role").eq("id", userId.member))[0]?.role, "team_member");
  });

  test("an admin cannot change columns other than role", async () => {
    assert.ok(nothingHappened(await db("admin").from("app_users").update({ full_name: "Renamed" }).eq("id", userId.member).select()));
  });
});

describe("profiles: who may create and change them", () => {
  test("every role can create a profile they own (team member, checker, manager, admin)", async () => {
    for (const r of ["member", "checker", "manager", "admin"] as const) {
      const res = await db(r).from("profiles").insert({ owner_id: userId[r], template: "internal", candidate_name: "Own Scratch" }).select();
      try {
        assert.equal(res.error, null, `${r} could not create their own profile`);
        assert.equal(rows(res).length, 1);
      } finally {
        for (const p of rows(res)) await db("admin").from("profiles").delete().eq("id", String(p.id));
      }
    }
  });

  test("checker and manager cannot create, update or delete a profile owned by someone else", async () => {
    for (const r of ["checker", "manager"] as const) {
      assert.ok(nothingHappened(await db(r).from("profiles").insert({ owner_id: userId.member, template: "internal" }).select()), `${r} created a profile for member`);
      for (const target of [profileA, profileB, profileC]) {
        assert.ok(nothingHappened(await db(r).from("profiles").update({ candidate_name: "Tampered" }).eq("id", target).select()), `${r} updated ${target}`);
        assert.ok(nothingHappened(await db(r).from("profiles").delete().eq("id", target).select()), `${r} deleted ${target}`);
      }
    }
    const names = rows(await db("admin").from("profiles").select("candidate_name"));
    assert.ok(names.every((n) => n.candidate_name !== "Tampered"));
  });

  test("a member cannot create a profile owned by someone else", async () => {
    for (const owner of [userId.admin, userId.member2]) {
      const res = await db("member").from("profiles").insert({ owner_id: owner, template: "internal" }).select();
      assert.ok(nothingHappened(res));
    }
  });

  test("a member cannot update or delete someone else's profile (another member's or the admin's)", async () => {
    const cases = [["member", profileC], ["member", profileB], ["member2", profileA], ["member2", profileB]] as const;
    for (const [who, target] of cases) {
      assert.ok(nothingHappened(await db(who).from("profiles").update({ candidate_name: "Tampered" }).eq("id", target).select()), `${who} updated ${target}`);
      assert.ok(nothingHappened(await db(who).from("profiles").delete().eq("id", target).select()), `${who} deleted ${target}`);
    }
    const names = rows(await db("admin").from("profiles").select("candidate_name"));
    assert.ok(names.every((n) => n.candidate_name !== "Tampered"));
  });

  test("a member cannot reassign their profile, nor point it at another profile's version", async () => {
    assert.ok(nothingHappened(await db("member").from("profiles").update({ owner_id: userId.admin }).eq("id", profileA).select()));
    assert.ok(nothingHappened(await db("member").from("profiles").update({ template: "external" }).eq("id", profileA).select()));
    for (const v of [versionsB[0], versionsC[0]]) {
      const hijack = await db("member").from("profiles").update({ current_version_id: v }).eq("id", profileA).select();
      assert.ok(nothingHappened(hijack));
    }
    assert.ok(nothingHappened(await db("member").from("profiles").update({ owner_id: userId.member2 }).eq("id", profileA).select()));
  });

  test("a member can archive and restore their own profile", async () => {
    const on = await db("member").from("profiles").update({ archived: true }).eq("id", profileA).select();
    try {
      assert.equal(on.error, null);
      assert.equal(rows(on).length, 1);
    } finally {
      await db("member").from("profiles").update({ archived: false }).eq("id", profileA);
    }
  });
});

describe("save_profile_version runs as the caller", () => {
  test("a member saves two versions; numbers are sequential; admin cleans up", async () => {
    const profile = { name: "Scratch Person", jobTitle: "Tester", experienceSummary: "1+ Years", specialization: "Testing", overview: "x" };
    const first = await db("member").rpc("save_profile_version", {
      p_profile_id: null, p_template: "internal", p_kind: "base", p_label: "Base", p_parent: null,
      p_source: "scratch", p_profile: profile, p_flags: [], p_analysis: null, p_prompt_plan: null,
    });
    assert.equal(first.error, null);
    const v1 = (first.data as Row[])[0];
    assert.equal(v1.new_version_no, 1);
    const pid = String(rows(await db("member").from("profile_versions").select("profile_id").eq("id", v1.new_version_id as string))[0].profile_id);
    try {
      const second = await db("member").rpc("save_profile_version", {
        p_profile_id: pid, p_template: "internal", p_kind: "role_specific", p_label: "Java", p_parent: v1.new_version_id,
        p_source: "edit", p_profile: { ...profile, overview: "y" }, p_flags: [], p_analysis: null, p_prompt_plan: null,
      });
      assert.equal(second.error, null);
      assert.equal((second.data as Row[])[0].new_version_no, 2);
      // another member's profile cannot be saved onto, nor by a manager or a checker
      for (const [target, template] of [[profileB, "external"], [profileC, "internal"]] as const) {
        const intoOther = await db("member").rpc("save_profile_version", {
          p_profile_id: target, p_template: template, p_kind: "base", p_label: "x", p_parent: null,
          p_source: "edit", p_profile: { name: "x" }, p_flags: [], p_analysis: null, p_prompt_plan: null,
        });
        assert.notEqual(intoOther.error, null, "a member must not save onto someone else's profile");
      }
      const intoA = await db("member2").rpc("save_profile_version", {
        p_profile_id: profileA, p_template: "internal", p_kind: "base", p_label: "x", p_parent: null,
        p_source: "edit", p_profile: { name: "x" }, p_flags: [], p_analysis: null, p_prompt_plan: null,
      });
      assert.notEqual(intoA.error, null, "member2 must not save onto member's profile");
      for (const r of ["manager", "checker"] as const) {
        const denied = await db(r).rpc("save_profile_version", {
          p_profile_id: pid, p_template: "internal", p_kind: "base", p_label: "x", p_parent: null,
          p_source: "edit", p_profile: { name: "x" }, p_flags: [], p_analysis: null, p_prompt_plan: null,
        });
        assert.notEqual(denied.error, null, `${r} must not be able to save onto member's profile`);
      }
    } finally {
      await db("admin").from("profiles").delete().eq("id", pid);
    }
  });
});

describe("primary profile: only the owner can set it", () => {
  const primaryOf = async (owner: RoleName): Promise<string | null> =>
    (rows(await db("admin").from("profiles").select("id").eq("owner_id", userId[owner]).eq("is_primary", true))[0]?.id as string) ?? null;
  const scratch = { name: "Primary Scratch", jobTitle: "Tester", experienceSummary: "1+ Years", specialization: "", overview: "x" };
  const submit = (r: RoleName, profileId: string | null, makePrimary: boolean) =>
    db(r).rpc("submit_profile_version", {
      p_profile_id: profileId, p_template: "internal", p_kind: "base", p_label: "", p_parent: null, p_source: profileId ? "edit" : "scratch",
      p_profile: scratch, p_flags: [], p_analysis: null, p_prompt_plan: null, p_make_primary: makePrimary,
    });

  test("nobody writes is_primary directly: not the owner, not an admin (insert or update)", async () => {
    const before = await primaryOf("member");
    for (const r of ["member", "admin"] as const) {
      const res = await db(r).from("profiles").update({ is_primary: true }).eq("id", profileA).select();
      assert.ok(nothingHappened(res), `${r} updated is_primary directly`);
    }
    const ins = await db("member").from("profiles").insert({ owner_id: userId.member, template: "internal", candidate_name: "x", is_primary: true }).select();
    assert.notEqual(ins.error, null, "a profile cannot be inserted as primary");
    assert.equal(await primaryOf("member"), before);
  });

  test("nobody else can make someone's profile primary through the function (member2, checker, manager, admin)", async () => {
    const before = await primaryOf("member");
    for (const r of ["member2", "checker", "manager", "admin"] as const) {
      const res = await db(r).rpc("set_primary_profile", { p_profile_id: profileA });
      assert.notEqual(res.error, null, `${r} set member's primary`);
    }
    assert.equal(await primaryOf("member"), before);
  });

  test("the owner switches atomically; Submit with the box saves and switches; a new version keeps the primary", async () => {
    const before = await primaryOf("member");
    const created: string[] = [];
    try {
      const x = rows(await submit("member", null, false))[0];
      const y = rows(await submit("member", null, true))[0];
      created.push(String(x.profile_id), String(y.profile_id));
      assert.equal(y.is_primary, true, "Submit with the box makes the profile primary");
      assert.equal(await primaryOf("member"), y.profile_id);
      assert.equal((await db("member").rpc("set_primary_profile", { p_profile_id: x.profile_id })).error, null, "the owner may switch");
      const mine = rows(await db("member").from("profiles").select("id,is_primary").eq("is_primary", true));
      assert.deepEqual(mine.map((p) => p.id), [x.profile_id], "exactly one primary after the switch");
      const v2 = rows(await submit("member", String(y.profile_id), false))[0];
      assert.equal(v2.is_primary, false, "a new version of another profile does not take the primary");
      assert.equal(await primaryOf("member"), x.profile_id);
      // someone else's profile cannot become the caller's primary either
      assert.notEqual((await db("member").rpc("set_primary_profile", { p_profile_id: profileC })).error, null);
    } finally {
      for (const id of created) await db("admin").from("profiles").delete().eq("id", id);
      if (before) await db("member").rpc("set_primary_profile", { p_profile_id: before });
    }
  });
});

describe("checker and manager: create, submit and set primary on their OWN profile; never on someone else's", () => {
  const doc = { name: "Own Role Profile", jobTitle: "Lead", experienceSummary: "5+ Years", specialization: "", overview: "x" };
  const submit = (r: RoleName, profileId: string | null, makePrimary: boolean) =>
    db(r).rpc("submit_profile_version", {
      p_profile_id: profileId, p_template: "internal", p_kind: "base", p_label: "", p_parent: null, p_source: profileId ? "edit" : "scratch",
      p_profile: doc, p_flags: [], p_analysis: null, p_prompt_plan: null, p_make_primary: makePrimary,
    });

  for (const r of ["checker", "manager"] as const) {
    test(`${r}: own profile works end to end, someone else's is refused`, async () => {
      const before = rows(await db(r).from("profiles").select("id").eq("owner_id", userId[r]).eq("is_primary", true))[0]?.id ?? null;
      const created: string[] = [];
      try {
        // create + submit (first profile becomes primary when there is none yet)
        const first = await submit(r, null, false);
        assert.equal(first.error, null, `${r} could not submit a new profile`);
        const a = rows(first)[0];
        created.push(String(a.profile_id));
        assert.equal(rows(await db("admin").from("profiles").select("owner_id").eq("id", String(a.profile_id)))[0]?.owner_id, userId[r], "owned by the caller");
        if (!before) assert.equal(a.is_primary, true, "the first profile becomes primary");
        // a second profile with "Mark as primary": saves and switches
        const second = await submit(r, null, true);
        assert.equal(second.error, null);
        const b = rows(second)[0];
        created.push(String(b.profile_id));
        assert.equal(b.is_primary, true);
        // set primary back to the first, and save a new version of it
        assert.equal((await db(r).rpc("set_primary_profile", { p_profile_id: a.profile_id })).error, null, `${r} could not set primary`);
        const v2 = await submit(r, String(a.profile_id), false);
        assert.equal(v2.error, null);
        assert.equal(rows(v2)[0].new_version_no, 2);
        assert.equal(rows(v2)[0].is_primary, true);
        // archive and restore their own profile
        assert.equal(rows(await db(r).from("profiles").update({ archived: false }).eq("id", String(b.profile_id)).select()).length, 1);

        // someone else's profile: no save, no new version row, no update, no primary
        for (const target of [profileA, profileC]) {
          assert.notEqual((await submit(r, target, false)).error, null, `${r} saved onto ${target}`);
          assert.ok(nothingHappened(await db(r).from("profile_versions").insert({ profile_id: target, version_no: 99, kind: "base", source: "edit", created_by: userId[r] }).select()), `${r} added a version to ${target}`);
          assert.ok(nothingHappened(await db(r).from("profiles").update({ candidate_name: "Tampered" }).eq("id", target).select()), `${r} updated ${target}`);
          assert.notEqual((await db(r).rpc("set_primary_profile", { p_profile_id: target })).error, null, `${r} set primary on ${target}`);
        }
        assert.equal(rows(await db("admin").from("profile_versions").select("id").eq("version_no", 99)).length, 0);
        // and they still read everyone's profiles (read-only)
        assert.ok(rows(await db(r).from("profiles").select("id").eq("id", profileA)).length === 1, `${r} can still read member's profile`);
      } finally {
        for (const id of created) await db("admin").from("profiles").delete().eq("id", id);
        if (before) await db(r).rpc("set_primary_profile", { p_profile_id: before });
      }
    });
  }
});

describe("audit_log", () => {
  test("members and checkers read nothing; manager and admin read; nobody can change or delete a row", async () => {
    // make sure at least one row exists (the seed and the tests above already wrote some)
    for (const r of ["member", "member2", "checker"] as const) assert.ok(nothingHappened(await db(r).from("audit_log").select("*")), `${r} read audit_log`);
    for (const r of ["manager", "admin"] as const) assert.ok(rows(await db(r).from("audit_log").select("id")).length > 0, `${r} cannot read audit_log`);
    for (const r of ROLES) {
      assert.ok(nothingHappened(await db(r).from("audit_log").update({ action: "tampered" }).gte("id", 0).select()));
      assert.ok(nothingHappened(await db(r).from("audit_log").delete().gte("id", 0).select()));
    }
  });

  test("a user can only append an audit row naming themselves", async () => {
    const forged = await db("member").from("audit_log").insert({ actor_id: userId.admin, action: "forged", entity: "x" }).select();
    assert.ok(nothingHappened(forged));
  });
});

describe("checker reviews", () => {
  let reviewOnA: string; // by the checker, on member's profile
  let reviewOnB: string; // by the checker, on the admin's profile
  let reviewOnC: string; // by the checker, on member2's profile
  let otherReview: string; // owned by the manager's id (made by admin): a checker's OWN-vs-OTHERS probe
  let otherItem: string;

  const add = async (r: RoleName, version: string, checkerId: string): Promise<string> => {
    const res = await db(r).from("checker_reviews").insert({ version_id: version, checker_id: checkerId }).select();
    assert.equal(res.error, null, `fixture review failed: ${res.error?.message}`);
    return String(rows(res)[0].id);
  };
  const addItem = async (r: RoleName, review: string, path: string): Promise<string> => {
    const res = await db(r).from("review_items").insert({ review_id: review, path, reason: "check" }).select();
    assert.equal(res.error, null, `fixture item failed: ${res.error?.message}`);
    return String(rows(res)[0].id);
  };

  before(async () => {
    reviewOnA = await add("checker", versionsA[0], userId.checker);
    reviewOnB = await add("checker", versionsB[0], userId.checker);
    reviewOnC = await add("checker", versionsC[0], userId.checker);
    await addItem("checker", reviewOnA, "skills.0");
    await addItem("checker", reviewOnB, "name");
    await addItem("checker", reviewOnC, "skills.1");
    // Only one checker is seeded, so the admin (all rights) makes a review that belongs to someone else.
    otherReview = await add("admin", versionsB[1], userId.manager);
    otherItem = await addItem("admin", otherReview, "overview");
  });
  after(async () => {
    for (const id of [reviewOnA, reviewOnB, reviewOnC, otherReview]) {
      await db("admin").from("checker_reviews").delete().eq("id", id); // cascades to items
    }
  });

  test("a checker cannot create a review under someone else's name; members and managers cannot create reviews", async () => {
    const forged = await db("checker").from("checker_reviews").insert({ version_id: versionsA[0], checker_id: userId.admin }).select();
    assert.ok(nothingHappened(forged));
    for (const r of ["member", "member2", "manager"] as const) {
      const res = await db(r).from("checker_reviews").insert({ version_id: versionsA[0], checker_id: userId[r] }).select();
      assert.ok(nothingHappened(res), `${r} created a review`);
    }
    const forgedItem = await db("checker").from("review_items").insert({ review_id: otherReview, path: "x", reason: "x" }).select();
    assert.ok(nothingHappened(forgedItem), "a checker added an item to someone else's review");
  });

  test("each member reads reviews and items on their own profile only (member-vs-member)", async () => {
    for (const [who, mine, theirs] of [["member", reviewOnA, reviewOnC], ["member2", reviewOnC, reviewOnA]] as const) {
      const reviews = ids(rows(await db(who).from("checker_reviews").select("id")), "id");
      assert.deepEqual(reviews, [mine], `${who} must see only their own review`);
      assert.ok(!reviews.includes(theirs));
      const items = rows(await db(who).from("review_items").select("review_id"));
      assert.ok(items.length > 0 && items.every((i) => i.review_id === mine), `${who} saw items of another profile`);
    }
  });

  test("a checker reads ALL reviews and items, including other people's; manager and admin read all too", async () => {
    const everyReview = [reviewOnA, reviewOnB, reviewOnC, otherReview];
    for (const r of ["checker", "manager", "admin"] as const) {
      const seen = ids(rows(await db(r).from("checker_reviews").select("id")), "id");
      for (const id of everyReview) assert.ok(seen.includes(id), `${r} cannot read review ${id}`);
      const items = ids(rows(await db(r).from("review_items").select("id")), "id");
      assert.ok(items.includes(otherItem), `${r} cannot read someone else's review item`);
    }
    const adminCount = rows(await db("admin").from("checker_reviews").select("id")).length;
    assert.equal(rows(await db("checker").from("checker_reviews").select("id")).length, adminCount);
  });

  test("a checker can update their own review and items", async () => {
    assert.equal((await db("checker").from("checker_reviews").update({ status: "approved" }).eq("id", reviewOnA).select()).error, null);
    const item = await db("checker").from("review_items").update({ resolved: true }).eq("review_id", reviewOnA).select();
    assert.equal(item.error, null);
    assert.ok(rows(item).length > 0);
    assert.equal(rows(await db("admin").from("checker_reviews").select("status").eq("id", reviewOnA))[0]?.status, "approved");
  });

  test("a checker cannot update or delete someone else's review or item (read-only on others')", async () => {
    assert.ok(nothingHappened(await db("checker").from("checker_reviews").update({ status: "approved" }).eq("id", otherReview).select()));
    assert.ok(nothingHappened(await db("checker").from("review_items").update({ resolved: true }).eq("id", otherItem).select()));
    assert.ok(nothingHappened(await db("checker").from("checker_reviews").delete().eq("id", otherReview).select()));
    assert.ok(nothingHappened(await db("checker").from("review_items").delete().eq("id", otherItem).select()));
    const review = rows(await db("admin").from("checker_reviews").select("status").eq("id", otherReview))[0];
    const item = rows(await db("admin").from("review_items").select("resolved").eq("id", otherItem))[0];
    assert.equal(review?.status, "pending");
    assert.equal(item?.resolved, false);
  });

  test("members and managers cannot update reviews or items", async () => {
    for (const r of ["member", "member2", "manager"] as const) {
      assert.ok(nothingHappened(await db(r).from("checker_reviews").update({ status: "changes_requested" }).eq("id", reviewOnA).select()));
      assert.ok(nothingHappened(await db(r).from("review_items").update({ resolved: true }).eq("review_id", reviewOnA).select()));
    }
  });

  test("a checker cannot move a review to another checker or version", async () => {
    assert.ok(nothingHappened(await db("checker").from("checker_reviews").update({ checker_id: userId.admin }).eq("id", reviewOnB).select()));
    assert.ok(nothingHappened(await db("checker").from("checker_reviews").update({ version_id: versionsB[1] }).eq("id", reviewOnB).select()));
  });
});

describe("app_settings is unreachable from the API", () => {
  for (const r of ROLES) {
    test(`${r} cannot read or change app_settings`, async () => {
      assert.ok(nothingHappened(await db(r).from("app_settings").select("*")));
      assert.ok(nothingHappened(await db(r).from("app_settings").update({ value: "on" }).eq("key", "allow_example_test").select()));
    });
  }
});

describe("lead profile reads (team_primary_profile*, team_version_owner_email): the service key only", () => {
  const CALLS: [string, Record<string, unknown>][] = [
    ["team_primary_profile", { p_email: "member@example.test" }],
    ["team_primary_profile_emails", { p_emails: ["member@example.test"] }],
    ["team_version_owner_email", { p_version_id: "00000000-0000-0000-0000-000000000000" }],
  ];

  test("anon and every signed-in role (a lead in the Teams data too) are refused", async () => {
    const lead = await signedIn("lead" as RoleName);
    try {
      for (const client of [anon, lead, ...ROLES.map(db)]) {
        for (const [fn, args] of CALLS) {
          const res = await client.rpc(fn, args);
          assert.ok(res.error, `${fn} must be refused`);
        }
      }
    } finally {
      await lead.auth.signOut();
    }
  });

  test("the service key reads a primary profile, which emails have one, and a version's owner", async () => {
    const service = createClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const profile = await service.rpc("team_primary_profile", { p_email: "MEMBER@example.test" });
    assert.equal(profile.error, null);
    const p = profile.data as { profileId: string; versionId: string; template: string; data: { name: string } };
    assert.equal(p.profileId, profileA);
    assert.ok(versionsA.includes(p.versionId));
    assert.equal(p.data.name, "Alex Sample");
    assert.equal((await service.rpc("team_primary_profile", { p_email: "lead@example.test" })).data, null, "no primary profile");
    const emails = await service.rpc("team_primary_profile_emails", { p_emails: ["member@example.test", "Member2@example.test", "lead@example.test", "admin@example.test"] });
    assert.deepEqual([...(emails.data as string[])].sort(), ["member2@example.test", "member@example.test"], "the admin's profile is not primary; the lead has none");
    assert.equal((await service.rpc("team_version_owner_email", { p_version_id: versionsC[0] })).data, "member2@example.test");
  });
});

describe("profile facets (team_profile_facets) for a lead's Profile Hub filters: the service key only", () => {
  const ARGS = { p_emails: ["member@example.test", "Member2@example.test", "lead@example.test", "admin@example.test"] };
  type Facet = { email: string; job_title: string; experience_summary: string; technologies: string[] };
  const service = () =>
    createClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

  test("anon and every signed-in role (a lead in the Teams data too) are refused", async () => {
    const lead = await signedIn("lead" as RoleName);
    try {
      for (const client of [anon, lead, ...ROLES.map(db)]) {
        assert.ok((await client.rpc("team_profile_facets", ARGS)).error, "team_profile_facets must be refused");
      }
    } finally {
      await lead.auth.signOut();
    }
  });

  test("one row per person with a primary profile, the experience line as written, technologies distinct", async () => {
    const res = await service().rpc("team_profile_facets", ARGS);
    assert.equal(res.error, null);
    const rows = res.data as Facet[];
    assert.deepEqual(rows.map((r) => r.email).sort(), ["member2@example.test", "member@example.test"], "the admin's profile is not primary; the lead has none; emails matched in any case");
    for (const r of rows) {
      assert.equal(typeof r.job_title, "string");
      assert.equal(typeof r.experience_summary, "string");
      assert.ok(Array.isArray(r.technologies));
      const lower = r.technologies.map((t) => t.toLowerCase());
      assert.equal(new Set(lower).size, lower.length, "no technology twice (any case)");
      assert.ok(r.technologies.every((t) => t === t.trim() && t !== ""), "trimmed, none empty");
    }
    const member = rows.find((r) => r.email === "member@example.test");
    assert.ok(member && member.technologies.length > 0, "the seeded primary profile names skills / tools / project technologies");
  });

  test("no emails, or more than 5000, return nothing instead of failing", async () => {
    assert.deepEqual((await service().rpc("team_profile_facets", { p_emails: [] })).data, []);
    const tooMany = Array.from({ length: 5001 }, (_, i) => `person${i}@example.test`).concat("member@example.test");
    assert.deepEqual((await service().rpc("team_profile_facets", { p_emails: tooMany })).data, []);
  });
});

describe("user activity: last_login_at and last_updated_at", () => {
  const activity = async (r: RoleName): Promise<{ login: string | null; updated: string | null }> => {
    const row = rows(await db("admin").from("app_users").select("last_login_at,last_updated_at").eq("id", userId[r]))[0];
    return { login: (row.last_login_at as string | null) ?? null, updated: (row.last_updated_at as string | null) ?? null };
  };

  test("nobody can write the columns through the API, not even their own row or an admin's", async () => {
    for (const r of ["member", "manager", "admin"] as const) {
      const login = await db(r).from("app_users").update({ last_login_at: new Date().toISOString() }).eq("id", userId[r]).select();
      assert.ok(nothingHappened(login), `${r} must not set last_login_at`);
      const updated = await db(r).from("app_users").update({ last_updated_at: new Date().toISOString() }).eq("id", userId[r]).select();
      assert.ok(nothingHappened(updated), `${r} must not set last_updated_at`);
    }
    const other = await db("admin").from("app_users").update({ last_login_at: new Date().toISOString() }).eq("id", userId.member).select();
    assert.ok(nothingHappened(other), "an admin must not set someone else's value either");
  });

  test("the guard still refuses any other column, for an admin as well", async () => {
    const res = await db("admin").from("app_users").update({ full_name: "Renamed" }).eq("id", userId.member).select();
    assert.ok(nothingHappened(res));
  });

  test("touch_last_login stamps only the caller; anon is refused", async () => {
    const before = { member: await activity("member"), member2: await activity("member2") };
    const res = await db("member2").rpc("touch_last_login");
    assert.equal(res.error, null);
    const after = { member: await activity("member"), member2: await activity("member2") };
    assert.ok(after.member2.login !== null && Date.now() - new Date(after.member2.login).getTime() < 60_000, "member2's sign-in time is now");
    assert.equal(after.member.login, before.member.login, "member's value is untouched");
    assert.equal(after.member2.updated, before.member2.updated, "signing in does not change last_updated_at");
    assert.ok((await anon.rpc("touch_last_login")).error, "anon must be refused");
  });

  test("saving a profile stamps the owner's last_updated_at (and nobody else's)", async () => {
    const before = { member: await activity("member"), member2: await activity("member2") };
    const pid = await saveAs("member2", "internal", FULL_INTERNAL);
    try {
      const after = { member: await activity("member"), member2: await activity("member2") };
      assert.ok(after.member2.updated !== null && Date.now() - new Date(after.member2.updated).getTime() < 60_000, "member2's last save is now");
      assert.equal(after.member.updated, before.member.updated, "member's value is untouched");
      assert.equal(after.member2.login, before.member2.login, "saving does not change last_login_at");
    } finally {
      await db("admin").from("profiles").delete().eq("id", pid);
    }
  });
});

describe("the people_partner role", () => {
  test("it is a value of app_role, and users still cannot give it to themselves", async () => {
    const own = await db("member").from("app_users").update({ role: "people_partner" }).eq("id", userId.member).select();
    assert.ok(nothingHappened(own), "a member must not take the role");
    const viaAdmin = await db("admin").from("app_users").update({ role: "people_partner" }).eq("id", userId.admin).select();
    assert.ok(nothingHappened(viaAdmin), "an admin must not change their own role");
  });
});

describe("sharing profiles in the app (profile_shares and its functions)", () => {
  const service = () =>
    createClient(requireEnv("NEXT_PUBLIC_SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  const MEMBER2 = "member2@example.test";
  const sent: string[] = []; // every share id these tests create, deleted afterwards (the service role is the only one allowed to)
  const scratch: string[] = []; // scratch profiles: deleting them takes their shares along
  let ownVersion = ""; // a version of a scratch profile owned by member
  let primaryCurrent = ""; // member2's seeded primary profile's current version

  const share = (r: RoleName, versions: string[], recipients: string[], message = "") =>
    db(r).rpc("share_profile_versions", { p_version_ids: versions, p_recipients: recipients, p_message: message });
  const mine = async (r: RoleName, fn: "list_shares_with_me" | "list_shares_sent") => rows(await db(r).rpc(fn));
  const track = async (r: RoleName) => {
    for (const s of await mine(r, "list_shares_sent")) if (!sent.includes(String(s.share_id))) sent.push(String(s.share_id));
  };

  before(async () => {
    const pid = await saveAs("member", "internal", FULL_INTERNAL);
    scratch.push(pid);
    ownVersion = String(rows(await db("admin").from("profile_versions").select("id").eq("profile_id", pid))[0].id);
    const c = rows(await db("admin").from("profiles").select("current_version_id,is_primary").eq("id", profileC))[0];
    assert.equal(c.is_primary, true, "the seed makes member2's profile primary");
    primaryCurrent = String(c.current_version_id);
  });
  after(async () => {
    if (sent.length > 0) await service().from("profile_shares").delete().in("id", sent);
    for (const pid of scratch) await db("admin").from("profiles").delete().eq("id", pid);
  });

  test("an owner shares their own version: the recipient sees it, nobody else does (not even a manager or admin)", async () => {
    const res = await share("member", [ownVersion], [MEMBER2], "  please review  ");
    assert.equal(res.error, null);
    assert.equal(res.data, 1);
    await track("member");
    const inbox = await mine("member2", "list_shares_with_me");
    const got = inbox.find((s) => s.version_id === ownVersion);
    assert.ok(got, "the recipient lists it");
    assert.equal(got.sender_email, "member@example.test");
    assert.equal(got.message, "  please review  ");
    assert.equal(got.viewed, false);
    assert.equal(got.job_title, "Engineer");
    for (const r of ["checker", "manager", "admin", "member"] as const) {
      assert.ok(!(await mine(r, "list_shares_with_me")).some((s) => s.version_id === ownVersion), `${r} has not been sent it`);
      const direct = rows(await db(r).from("profile_shares").select("id").eq("version_id", ownVersion));
      assert.equal(direct.length, r === "member" ? 1 : 0, `${r} reads the table through RLS: only the sender sees the row`);
    }
    assert.equal(rows(await db("member2").from("profile_shares").select("id").eq("version_id", ownVersion)).length, 1, "the recipient reads their row");
    assert.ok((await mine("member", "list_shares_sent")).some((s) => s.version_id === ownVersion && s.recipient_email === MEMBER2));
    assert.ok(!(await mine("member2", "list_shares_sent")).some((s) => s.version_id === ownVersion), "the recipient did not send it");
  });

  test("opening it: only the recipient gets the profile; the first look marks it viewed; counts and owner email follow", async () => {
    const shareId = String((await mine("member2", "list_shares_with_me")).find((s) => s.version_id === ownVersion)?.share_id);
    for (const r of ["member", "manager", "admin", "checker"] as const) {
      assert.equal((await db(r).rpc("get_shared_version", { p_share_id: shareId })).data, null, `${r} cannot open someone else's share`);
      assert.equal((await db(r).rpc("shared_version_owner_email", { p_version_id: ownVersion })).data, null);
    }
    assert.ok((await anon.rpc("get_shared_version", { p_share_id: shareId })).error, "anon is refused");
    const before = rows(await db("member2").rpc("my_share_counts"))[0];
    const opened = await db("member2").rpc("get_shared_version", { p_share_id: shareId });
    assert.equal(opened.error, null);
    const v = opened.data as { template: string; data: { name: string }; sharedBy: string; sharedByEmail: string; message: string };
    assert.equal(v.template, "internal");
    assert.equal(v.data.name, "Scratch Internal");
    assert.equal(v.sharedByEmail, "member@example.test");
    assert.equal(v.message, "  please review  ");
    const after = rows(await db("member2").rpc("my_share_counts"))[0];
    assert.equal(Number(after.unread), Number(before.unread) - 1, "one fewer unread");
    assert.equal(Number(after.received), Number(before.received));
    assert.equal((await mine("member2", "list_shares_with_me")).find((s) => s.share_id === shareId)?.viewed, true);
    assert.equal((await db("member2").rpc("shared_version_owner_email", { p_version_id: ownVersion })).data, "member@example.test");
    const seen = rows(await db("member").rpc("list_shares_sent")).find((s) => s.share_id === shareId);
    assert.ok(seen?.viewed_at, "the sender sees that it was opened");
  });

  test("the sender revokes: it disappears for the recipient; nobody else can revoke it", async () => {
    const shareId = String((await mine("member2", "list_shares_with_me")).find((s) => s.version_id === ownVersion)?.share_id);
    for (const r of ["member2", "manager", "admin", "checker"] as const) {
      assert.equal((await db(r).rpc("revoke_profile_share", { p_share_id: shareId })).error?.code, "42501", `${r} cannot revoke it`);
    }
    assert.equal((await db("member").rpc("revoke_profile_share", { p_share_id: shareId })).error, null);
    assert.ok(!(await mine("member2", "list_shares_with_me")).some((s) => s.share_id === shareId), "gone from the recipient's list");
    assert.equal((await db("member2").rpc("get_shared_version", { p_share_id: shareId })).data, null, "and cannot be opened");
    assert.ok((await mine("member", "list_shares_sent")).find((s) => s.share_id === shareId)?.revoked_at, "the sender sees it as revoked");
    assert.equal((await db("member").rpc("revoke_profile_share", { p_share_id: shareId })).error?.code, "42501", "revoking twice is refused");
    // sending again revives it, unread
    assert.equal((await share("member", [ownVersion], [MEMBER2])).data, 1);
    const again = (await mine("member2", "list_shares_with_me")).find((s) => s.version_id === ownVersion);
    assert.equal(again?.viewed, false);
  });

  test("who may send: owners their own versions; managers and admins a primary profile's CURRENT version; nobody else", async () => {
    assert.equal((await share("member2", [versionsA[0]], ["member@example.test"])).error?.code, "42501", "a member cannot share someone else's version");
    assert.equal((await share("member", [primaryCurrent], [MEMBER2])).error?.code, "42501");
    assert.equal((await share("checker", [primaryCurrent], ["member@example.test"])).error?.code, "42501", "a checker is not a sender");
    const current = String(rows(await db("admin").from("profiles").select("current_version_id").eq("id", profileA))[0].current_version_id);
    const other = versionsA.find((v) => v !== current) as string;
    assert.equal((await share("manager", [other], [MEMBER2])).error?.code, "42501", "a manager cannot share a non-current version");
    assert.equal((await share("manager", [versionsB[0]], ["member@example.test"])).error?.code, "42501", "nor an external profile");
    for (const r of ["manager", "admin"] as const) {
      const ok = await share(r, [primaryCurrent], ["member@example.test"], `from ${r}`);
      assert.equal(ok.error, null, `${r} shares a primary profile's current version`);
      await track(r);
    }
    assert.ok((await mine("member", "list_shares_with_me")).some((s) => s.version_id === primaryCurrent), "member received it");
    assert.ok((await share("member", [], [MEMBER2])).error, "no versions at all is refused");
    assert.ok((await anon.rpc("share_profile_versions", { p_version_ids: [primaryCurrent], p_recipients: ["member@example.test"], p_message: "" })).error, "anon is refused");
  });

  test("recipients and limits: company addresses or people with an account; not yourself; 25 and 500 at most", async () => {
    const error = async (recipients: string[], message = "", versions = [ownVersion]) => (await share("member", versions, recipients, message)).error;
    assert.equal((await error(["someone@gmail.com"]))?.code, "22023", "another domain");
    assert.equal((await error(["nobody@example.test"]))?.code, "22023", "an unknown address on the test domain");
    assert.equal((await error(["member@example.test"]))?.code, "22023", "yourself");
    assert.equal((await error([]))?.code, "22023", "nobody");
    assert.equal((await error(["a@infobeans.com", "b@gmail.com"]))?.code, "22023", "one bad address refuses the lot");
    assert.equal((await error(Array.from({ length: 26 }, (_, i) => `p${i}@infobeans.com`)))?.code, "22023", "26 recipients");
    assert.equal((await error([MEMBER2], "x".repeat(501)))?.code, "22023", "a 501-character message");
    assert.equal(await error(["colleague@infobeans.com"], "x".repeat(500)), null, "a company address with no account yet, and a 500-character message, are fine");
    await track("member");
    assert.equal(await error(["colleague@infobeans.com"], "", Array(26).fill(ownVersion)), null, "the same version 26 times counts once");
  });

  test("nobody can write profile_shares directly, and anon cannot read it", async () => {
    for (const r of ROLES) {
      const ins = await db(r).from("profile_shares").insert({ version_id: ownVersion, profile_id: profileA, sender_id: userId[r], recipient_email: "x@infobeans.com" }).select();
      assert.ok(nothingHappened(ins), `${r} must not insert`);
      assert.ok(nothingHappened(await db(r).from("profile_shares").update({ message: "x" }).eq("version_id", ownVersion).select()), `${r} must not update`);
      assert.ok(nothingHappened(await db(r).from("profile_shares").delete().eq("version_id", ownVersion).select()), `${r} must not delete`);
    }
    assert.ok(nothingHappened(await anon.from("profile_shares").select("id")));
  });

  test("deleting the profile takes its shares along", async () => {
    const pid = await saveAs("member", "internal", FULL_INTERNAL);
    const vid = String(rows(await db("admin").from("profile_versions").select("id").eq("profile_id", pid))[0].id);
    assert.equal((await share("member", [vid], [MEMBER2])).data, 1);
    assert.ok((await mine("member2", "list_shares_with_me")).some((s) => s.version_id === vid));
    await db("admin").from("profiles").delete().eq("id", pid);
    assert.ok(!(await mine("member2", "list_shares_with_me")).some((s) => s.version_id === vid), "the share went with the profile");
  });

  test("the service-only functions (leads and People Partners): refused for anon and every signed-in role", async () => {
    const lead = await signedIn("lead" as RoleName);
    try {
      for (const client of [anon, lead, ...ROLES.map(db)]) {
        assert.ok((await client.rpc("team_share_profile_versions", { p_sender_email: "member@example.test", p_version_ids: [primaryCurrent], p_recipients: [MEMBER2], p_message: "" })).error, "send refused");
        assert.ok((await client.rpc("team_primary_version_ids", { p_emails: [MEMBER2] })).error, "lookup refused");
      }
      for (const fn of ["_create_shares", "_share_recipient_ok"]) {
        assert.ok((await service().rpc(fn, {})).error, `${fn} is internal: not even the service key runs it`);
      }
    } finally {
      await lead.auth.signOut();
    }
  });

  test("the service role: resolves primary versions, sends as the named sender, re-checks the version, refuses unknown senders", async () => {
    const found = await service().rpc("team_primary_version_ids", { p_emails: [MEMBER2.toUpperCase(), "lead@example.test", "member@example.test"] });
    assert.equal(found.error, null);
    const map = new Map((found.data as { email: string; version_id: string }[]).map((r) => [r.email, r.version_id]));
    assert.equal(map.get(MEMBER2), primaryCurrent, "emails matched in any case; people without a primary profile are left out");
    assert.equal(map.has("lead@example.test"), false);

    const sentOk = await service().rpc("team_share_profile_versions", { p_sender_email: "Lead@Example.Test", p_version_ids: [primaryCurrent], p_recipients: ["member@example.test"], p_message: "from the lead" });
    assert.equal(sentOk.error, null);
    assert.equal(sentOk.data, 1);
    const got = (await mine("member", "list_shares_with_me")).find((s) => s.message === "from the lead");
    assert.ok(got, "the recipient has it");
    assert.equal(got.sender_email, "lead@example.test", "the lead is the sender");
    sent.push(String(got.share_id));

    const notPrimary = await service().rpc("team_share_profile_versions", { p_sender_email: "lead@example.test", p_version_ids: [ownVersion], p_recipients: [MEMBER2], p_message: "" });
    assert.equal(notPrimary.error?.code, "42501", "a version that is not a primary profile's current one is refused");
    const stranger = await service().rpc("team_share_profile_versions", { p_sender_email: "stranger@infobeans.com", p_version_ids: [primaryCurrent], p_recipients: ["member@example.test"], p_message: "" });
    assert.equal(stranger.error?.code, "42501", "a sender without an account is refused");
  });
});
