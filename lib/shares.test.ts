/** Purpose: unit tests for lib/shares.ts (what a share request may contain). Fictional addresses only. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_MESSAGE, MAX_PROFILES, MAX_RECIPIENTS, normalizeRecipients, parseShareRequest } from "./shares";

const company = (e: string) => e.endsWith("@infobeans.com");
const V1 = "00000000-0000-4000-8000-000000000001";
const V2 = "00000000-0000-4000-8000-000000000002";

test("normalizeRecipients: lower-cased, trimmed, de-duplicated; empty entries dropped", () => {
  assert.deepEqual(normalizeRecipients([" Asha@InfoBeans.com ", "asha@infobeans.com", "", "ben@infobeans.com"], company), { ok: true, value: ["asha@infobeans.com", "ben@infobeans.com"] });
});

test("normalizeRecipients: refuses nothing chosen, other domains, malformed addresses, too many, and non-lists", () => {
  for (const bad of [undefined, null, "a@infobeans.com", [], ["  "], [42]]) assert.equal(normalizeRecipients(bad, company).ok, false);
  const other = normalizeRecipients(["a@gmail.com"], company);
  assert.equal(other.ok === false && /InfoBeans email/.test(other.message), true);
  assert.equal(normalizeRecipients(["not-an-email"], company).ok, false);
  assert.equal(normalizeRecipients(["a@infobeans.com", "b@gmail.com"], company).ok, false, "one bad address refuses the lot");
  const many = Array.from({ length: MAX_RECIPIENTS + 1 }, (_, i) => `p${i}@infobeans.com`);
  assert.equal(normalizeRecipients(many, company).ok, false);
  assert.equal(normalizeRecipients(many.slice(0, MAX_RECIPIENTS), company).ok, true);
});

test("parseShareRequest: your own versions", () => {
  const r = parseShareRequest({ versionIds: [V1.toUpperCase(), V1, V2], recipients: ["a@infobeans.com"], message: "  Please have a look.  " }, company);
  assert.deepEqual(r, { ok: true, value: { versionIds: [V1, V2], ownerEmails: [], recipients: ["a@infobeans.com"], message: "Please have a look." } });
});

test("parseShareRequest: people from the Profile Hub; the message is optional", () => {
  const r = parseShareRequest({ ownerEmails: ["Riya@InfoBeans.com", "riya@infobeans.com"], recipients: ["a@infobeans.com"] }, company);
  assert.deepEqual(r, { ok: true, value: { versionIds: [], ownerEmails: ["riya@infobeans.com"], recipients: ["a@infobeans.com"], message: "" } });
  const nulled = parseShareRequest({ ownerEmails: ["riya@infobeans.com"], recipients: ["a@infobeans.com"], message: null }, company);
  assert.equal(nulled.ok && nulled.value.message, "");
});

test("parseShareRequest: exactly one of versions / people, valid ids and emails, within the limits", () => {
  const rec = ["a@infobeans.com"];
  const neither = parseShareRequest({ recipients: rec }, company);
  assert.equal(neither.ok === false && neither.message, "Choose the profiles to share.");
  assert.equal(parseShareRequest({ versionIds: [V1], ownerEmails: ["x@infobeans.com"], recipients: rec }, company).ok, false, "not both");
  assert.equal(parseShareRequest({ versionIds: ["nope"], recipients: rec }, company).ok, false);
  assert.equal(parseShareRequest({ ownerEmails: ["nope"], recipients: rec }, company).ok, false);
  const tooMany = Array.from({ length: MAX_PROFILES + 1 }, (_, i) => `p${i}@infobeans.com`);
  assert.equal(parseShareRequest({ ownerEmails: tooMany, recipients: rec }, company).ok, false);
  assert.equal(parseShareRequest({ ownerEmails: tooMany.slice(0, MAX_PROFILES), recipients: rec }, company).ok, true);
});

test("parseShareRequest: recipients and message are checked too; junk bodies are refused", () => {
  assert.equal(parseShareRequest({ versionIds: [V1], recipients: [] }, company).ok, false);
  assert.equal(parseShareRequest({ versionIds: [V1], recipients: ["a@gmail.com"] }, company).ok, false);
  assert.equal(parseShareRequest({ versionIds: [V1], recipients: ["a@infobeans.com"], message: "x".repeat(MAX_MESSAGE + 1) }, company).ok, false);
  assert.equal(parseShareRequest({ versionIds: [V1], recipients: ["a@infobeans.com"], message: "x".repeat(MAX_MESSAGE) }, company).ok, true);
  assert.equal(parseShareRequest({ versionIds: [V1], recipients: ["a@infobeans.com"], message: 5 }, company).ok, false);
  for (const junk of [null, undefined, "x", 5, [], { versionIds: "v" }, { versionIds: [1] }]) assert.equal(parseShareRequest(junk, company).ok, false);
});
