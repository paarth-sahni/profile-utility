/** Purpose: unit tests for the list-card problem tags and required-field text (lib/fieldErrors.ts: missingTags, requiredText). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { missingTags, requiredText } from "./fieldErrors";

test("requiredText: 'Required' names the field, other messages are kept, no message stays none", () => {
  assert.equal(requiredText("Required", "Project name"), "Project name is required");
  assert.equal(requiredText("Enter a valid project name", "Project name"), "Enter a valid project name");
  assert.equal(requiredText(undefined, "Project name"), undefined);
});

test("missingTags: one tag per empty required field of that card only", () => {
  const errors = { "projects.1.title": "Required", "projects.2.title": "Enter a valid project name", "experience.0.company": "Required" };
  assert.deepEqual(missingTags(errors, "projects.1", { title: "Project name" }), ["Project name missing"]);
  assert.deepEqual(missingTags(errors, "projects.2", { title: "Project name" }), [], "an invalid (not empty) name gets no 'missing' tag");
  assert.deepEqual(missingTags(errors, "projects.0", { title: "Project name" }), []);
  assert.deepEqual(missingTags(errors, "experience.0", { company: "Company name" }), ["Company name missing"]);
  assert.deepEqual(missingTags(undefined, "projects.0", { title: "Project name" }), []);
});
