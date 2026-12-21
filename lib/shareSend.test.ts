/** Purpose: unit tests for lib/shareSend.ts: which call carries out a share, and how failures read. Fictional people only. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { sendShares, type SendDeps } from "./shareSend";
import type { ShareRequest } from "./shares";
import { decideAccess } from "./teamAccess";

const yes = { ok: true as const, data: true };
const no = { ok: true as const, data: false };
const V1 = "00000000-0000-4000-8000-000000000001";
const V2 = "00000000-0000-4000-8000-000000000002";
const REC = ["boss@infobeans.com"];

function setup(role: string, hasReportees: boolean, over: Partial<SendDeps> = {}) {
  const calls: string[] = [];
  const deps: SendDeps = {
    user: { email: "me@infobeans.com", role },
    access: decideAccess(role, hasReportees ? yes : no),
    teamEmails: async () => (calls.push("team"), new Set(["a@infobeans.com", "b@infobeans.com"])),
    employeeEmails: async () => (calls.push("employees"), new Set(["a@infobeans.com", "b@infobeans.com", "c@infobeans.com"])),
    sessionShare: async (v, r) => (calls.push(`session:${v.join("+")}>${r.join("+")}`), v.length * r.length),
    sessionPrimaryVersions: async (e) => (calls.push("sessionVersions"), new Map(e.filter((x) => x !== "none@infobeans.com").map((x) => [x, x === "a@infobeans.com" ? V1 : V2]))),
    servicePrimaryVersions: async (e) => (calls.push("serviceVersions"), new Map(e.filter((x) => x !== "none@infobeans.com").map((x) => [x, x === "a@infobeans.com" ? V1 : V2]))),
    serviceShare: async (s, v, r) => (calls.push(`service:${s}:${v.join("+")}>${r.join("+")}`), v.length * r.length),
    ...over,
  };
  return { deps, calls };
}
const own: ShareRequest = { versionIds: [V1], ownerEmails: [], recipients: REC, message: "" };
const people = (...emails: string[]): ShareRequest => ({ versionIds: [], ownerEmails: emails, recipients: REC, message: "" });

test("your own versions go through your own session, whoever you are, and ask Teams nothing", async () => {
  for (const [role, lead] of [["team_member", false], ["team_member", true], ["people_partner", false], ["manager", false]] as const) {
    const { deps, calls } = setup(role, lead);
    assert.deepEqual(await sendShares(deps, own), { ok: true, shared: 1 }, role);
    assert.deepEqual(calls, [`session:${V1}>boss@infobeans.com`], role);
  }
});

test("a manager shares people's primary profiles with their own session", async () => {
  const { deps, calls } = setup("manager", false);
  assert.deepEqual(await sendShares(deps, people("a@infobeans.com", "c@infobeans.com")), { ok: true, shared: 2 });
  assert.deepEqual(calls, ["sessionVersions", `session:${V1}+${V2}>boss@infobeans.com`], "no Teams lookup at all");
});

test("a lead shares their team through the service function, as themselves; outsiders are refused before anything is shared", async () => {
  const ok = setup("team_member", true);
  assert.deepEqual(await sendShares(ok.deps, people("a@infobeans.com", "b@infobeans.com")), { ok: true, shared: 2 });
  assert.deepEqual(ok.calls, ["team", "serviceVersions", `service:me@infobeans.com:${V1}+${V2}>boss@infobeans.com`]);
  const out = setup("team_member", true);
  assert.deepEqual(await sendShares(out.deps, people("a@infobeans.com", "c@infobeans.com")), { ok: false, status: 403, message: "You can only share the profiles of people in your team." });
  assert.deepEqual(out.calls, ["team"], "nothing was resolved or shared");
});

test("a People Partner shares any employee through the service function; unknown people are refused", async () => {
  const ok = setup("people_partner", false);
  assert.deepEqual(await sendShares(ok.deps, people("c@infobeans.com")), { ok: true, shared: 1 });
  assert.deepEqual(ok.calls, ["employees", "serviceVersions", `service:me@infobeans.com:${V2}>boss@infobeans.com`]);
  const unknown = setup("people_partner", false);
  const r = await sendShares(unknown.deps, people("x@infobeans.com"));
  assert.equal(r.ok === false && r.status, 400);
  assert.deepEqual(unknown.calls, ["employees"]);
});

test("a plain member cannot share other people's profiles, and nothing is looked up", async () => {
  const { deps, calls } = setup("team_member", false);
  assert.deepEqual(await sendShares(deps, people("a@infobeans.com")), { ok: false, status: 403, message: "You can only share your own profiles." });
  assert.deepEqual(calls, []);
});

test("Teams being unavailable is a 503 for leads and People Partners, never a guess", async () => {
  const lead = setup("team_member", true, { teamEmails: async () => null });
  assert.equal((await sendShares(lead.deps, people("a@infobeans.com"))).ok, false);
  assert.equal((await sendShares(lead.deps, people("a@infobeans.com"))).ok === false && (await sendShares(lead.deps, people("a@infobeans.com")) as { status: number }).status, 503);
  const pp = setup("people_partner", false, { employeeEmails: async () => null });
  const r = await sendShares(pp.deps, people("a@infobeans.com"));
  assert.equal(r.ok === false && r.status, 503);
  assert.ok(!pp.calls.some((c) => c.startsWith("service")), "nothing was shared");
});

test("someone without a primary profile is a 409 and nothing is shared", async () => {
  const mgr = setup("manager", false);
  const r = await sendShares(mgr.deps, people("a@infobeans.com", "none@infobeans.com"));
  assert.equal(r.ok === false && r.status, 409);
  assert.ok(!mgr.calls.some((c) => c.startsWith("session:")));
  const lead = setup("team_member", true, { teamEmails: async () => new Set(["a@infobeans.com", "none@infobeans.com"]) });
  assert.equal((await sendShares(lead.deps, people("none@infobeans.com"))).ok, false);
});

test("the database's refusals become statuses and plain sentences", async () => {
  const named = (name: string, message = "x") => Object.assign(new Error(message), { name });
  const forbidden = setup("team_member", false, { sessionShare: async () => { throw named("ForbiddenError"); } });
  assert.deepEqual(await sendShares(forbidden.deps, own), { ok: false, status: 403, message: "You can't share that profile." });
  const invalid = setup("team_member", false, { sessionShare: async () => { throw named("ShareInvalidError", "Choose between 1 and 25 recipients"); } });
  assert.deepEqual(await sendShares(invalid.deps, own), { ok: false, status: 400, message: "Choose between 1 and 25 recipients" });
  const unavailable = setup("team_member", false, { sessionShare: async () => { throw named("SharingUnavailableError"); } });
  assert.deepEqual(await sendShares(unavailable.deps, own), { ok: false, status: 503, message: "Sharing isn't available on this system yet." });
  const odd = setup("team_member", false, { sessionShare: async () => { throw new Error("connection to db.secret-host failed"); } });
  const r = await sendShares(odd.deps, own);
  assert.deepEqual(r, { ok: false, status: 500, message: "We could not share the profile. Please try again." });
});
