/** Purpose: unit tests for lib/shareAccess.ts (who may share what). Fictional people only. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { planSend, type SendInput } from "./shareAccess";
import { decideAccess } from "./teamAccess";

const yes = { ok: true as const, data: true };
const no = { ok: true as const, data: false };
const V1 = "00000000-0000-4000-8000-000000000001";

const TEAM = new Set(["a@infobeans.com", "b@infobeans.com"]);
const EVERYONE = new Set(["a@infobeans.com", "b@infobeans.com", "c@infobeans.com"]);
const base = (role: string, hasReportees: boolean, over: Partial<SendInput> = {}): SendInput => ({
  role,
  access: decideAccess(role, hasReportees ? yes : no),
  versionIds: [],
  ownerEmails: ["a@infobeans.com"],
  team: TEAM,
  employees: EVERYONE,
  ...over,
});

test("your own versions: anyone, whatever their role", () => {
  for (const [role, lead] of [["team_member", false], ["team_member", true], ["manager", false], ["people_partner", false], ["checker", false]] as const) {
    assert.deepEqual(planSend(base(role, lead, { versionIds: [V1], ownerEmails: [] })), { kind: "own", versionIds: [V1] }, role);
  }
});

test("managers and admins share anyone's primary profile with their own session", () => {
  assert.deepEqual(planSend(base("manager", false, { ownerEmails: ["c@infobeans.com"] })), { kind: "session", emails: ["c@infobeans.com"] });
  assert.deepEqual(planSend(base("admin", false)), { kind: "session", emails: ["a@infobeans.com"] });
  assert.equal(planSend(base("manager", false, { team: null, employees: null })).kind, "session", "the Teams data is not needed");
});

test("a lead shares people in their own team, through the service function; anyone outside it is refused", () => {
  assert.deepEqual(planSend(base("team_member", true, { ownerEmails: ["a@infobeans.com", "b@infobeans.com"] })), { kind: "service", emails: ["a@infobeans.com", "b@infobeans.com"] });
  assert.deepEqual(planSend(base("team_member", true, { ownerEmails: ["a@infobeans.com", "c@infobeans.com"] })), { kind: "refused", reason: "outside_team" }, "one outsider refuses the lot");
  assert.deepEqual(planSend(base("team_member", true, { team: null })), { kind: "refused", reason: "unavailable" });
});

test("a People Partner shares any active employee's primary profile, with or without reportees", () => {
  assert.deepEqual(planSend(base("people_partner", false, { ownerEmails: ["c@infobeans.com"] })), { kind: "service", emails: ["c@infobeans.com"] });
  assert.deepEqual(planSend(base("people_partner", true, { ownerEmails: ["c@infobeans.com"], team: new Set() })), { kind: "service", emails: ["c@infobeans.com"] });
  assert.deepEqual(planSend(base("people_partner", false, { ownerEmails: ["x@infobeans.com"] })), { kind: "refused", reason: "unknown_person" });
  assert.deepEqual(planSend(base("people_partner", false, { employees: null })), { kind: "refused", reason: "unavailable" });
});

test("everyone else cannot share other people's profiles; an empty request is invalid", () => {
  assert.deepEqual(planSend(base("team_member", false)), { kind: "refused", reason: "forbidden" });
  assert.deepEqual(planSend(base("checker", false)), { kind: "refused", reason: "forbidden" });
  assert.deepEqual(planSend(base("manager", false, { ownerEmails: [] })), { kind: "refused", reason: "invalid" });
});
