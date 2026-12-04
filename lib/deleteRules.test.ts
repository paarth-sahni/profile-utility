/** Purpose: unit tests for the delete rules (lib/deleteRules.ts). The database's own enforcement is tested in supabase/tests/db.test.ts. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { canDelete, deleteVersionDialog, planVersionDelete, primaryAfterDelete, DELETE_PROFILE_DIALOG } from "./deleteRules";

const OWNER = "00000000-0000-0000-0000-0000000000a1";
const OTHER = "00000000-0000-0000-0000-0000000000b2";
const V = [
  { id: "v1", versionNo: 1 },
  { id: "v2", versionNo: 2 },
  { id: "v3", versionNo: 3 },
];

test("canDelete: the owner may, someone else may not, nobody signed in may not", () => {
  assert.equal(canDelete(OWNER, OWNER), true);
  assert.equal(canDelete(OTHER, OWNER), false, "a lead, a manager or another user is someone else");
  assert.equal(canDelete(null, OWNER), false);
  assert.equal(canDelete(undefined, OWNER), false);
  assert.equal(canDelete("", OWNER), false);
});

test("planVersionDelete: deleting the last remaining version deletes the whole profile", () => {
  assert.deepEqual(planVersionDelete([{ id: "v1", versionNo: 1 }], "v1", "v1"), { deletesProfile: true });
});

test("planVersionDelete: deleting the current version makes the newest remaining one current", () => {
  assert.deepEqual(planVersionDelete(V, "v3", "v3"), { deletesProfile: false, newCurrentId: "v2" });
  assert.deepEqual(planVersionDelete(V, "v1", null), { deletesProfile: false, newCurrentId: "v3" }, "no current version yet: the newest");
});

test("planVersionDelete: deleting an older version keeps the current one", () => {
  assert.deepEqual(planVersionDelete(V, "v1", "v3"), { deletesProfile: false, newCurrentId: "v3" });
  assert.deepEqual(planVersionDelete(V, "v2", "v3"), { deletesProfile: false, newCurrentId: "v3" });
});

test("primaryAfterDelete: deleting the primary profile leaves no primary; deleting another keeps it", () => {
  assert.equal(primaryAfterDelete("p1", "p1"), null, "no other profile is picked");
  assert.equal(primaryAfterDelete("p1", "p2"), "p1");
  assert.equal(primaryAfterDelete(null, "p2"), null);
});

test("dialog wording", () => {
  assert.deepEqual(DELETE_PROFILE_DIALOG, {
    title: "Delete this profile?",
    message: "This deletes the profile and all its versions. This can't be undone.",
    confirmLabel: "Yes, delete",
  });
  assert.deepEqual(deleteVersionDialog(2, false), {
    title: "Delete Version 2?",
    message: "This version will be removed from the history. This can't be undone.",
    confirmLabel: "Yes, delete",
  });
  assert.match(deleteVersionDialog(1, true).message, /only version, so the whole profile will be deleted/);
});
