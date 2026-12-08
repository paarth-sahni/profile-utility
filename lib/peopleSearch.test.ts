/** Purpose: unit tests for the recipient picker's search (lib/peopleSearch.ts). Fictional people only. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { searchPeople } from "./peopleSearch";
import type { Employee } from "./teamsClient";

const e = (name: string, email: string, ibCode: string | null = null, role: string | null = "Engineer"): Employee => ({ name, email, ibCode, role, deliveryUnit: null, department: null, managerEmail: null });
const PEOPLE = [
  e("Asha Rao", "asha.rao@infobeans.com", "IB1001"),
  e("Ravi Asha Kumar", "ravi.kumar@infobeans.com", "IB1002"),
  e("Basha Khan", "basha.khan@infobeans.com", "IB2001"),
  e("Me Myself", "me@infobeans.com", "IB9"),
  e("Chitra Das", "chitra.das@infobeans.com", null),
];
const names = (q: string, limit?: number) => searchPeople(PEOPLE, q, "ME@infobeans.com", limit).map((p) => p.name);

test("best matches first: name starts with the text, then a word of the name, then email / IB code, then anywhere in the name", () => {
  assert.deepEqual(names("asha"), ["Asha Rao", "Ravi Asha Kumar", "Basha Khan"]);
  assert.deepEqual(names("IB20"), ["Basha Khan"], "an IB code from its start, any case");
  assert.deepEqual(names("chitra.d"), ["Chitra Das"], "an email from its start");
});

test("never the signed-in person; fewer than two characters finds nobody; the limit is kept", () => {
  assert.deepEqual(names("me"), [], "the only 'me' is the signed-in person");
  assert.deepEqual(names("a"), []);
  assert.deepEqual(names("  "), []);
  assert.equal(names("a", 2).length, 0, "one character is too short whatever the limit");
  assert.equal(names("as", 2).length, 2);
});

test("a hit carries only what the picker shows", () => {
  assert.deepEqual(searchPeople(PEOPLE, "chitra", "x@infobeans.com"), [{ name: "Chitra Das", email: "chitra.das@infobeans.com", ibCode: null, role: "Engineer" }]);
});
