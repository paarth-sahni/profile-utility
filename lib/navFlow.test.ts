/** Purpose: unit tests for the header's flow handling (lib/navFlow.ts). */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DraftStorage } from "./draftStorage";
import { FLOW_KEY, flowHome, flowOf, readFlow, writeFlow } from "./navFlow";

function fakeStorage(initial: Record<string, string> = {}): DraftStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
    key: (i) => Object.keys(data)[i] ?? null,
    get length() {
      return Object.keys(data).length;
    },
  };
}

test("flowOf: the flow routes and their sub-pages belong to a flow, everything else to none", () => {
  assert.equal(flowOf("/external"), "external");
  assert.equal(flowOf("/external/instructions"), "external");
  assert.equal(flowOf("/internal"), "internal");
  assert.equal(flowOf("/internal/instructions"), "internal");
  for (const p of ["/", "/profiles", "/profiles/abc", "/manage", "/manage?tab=team", "/externally", "/login", "/admin/compliance"]) assert.equal(flowOf(p), null, p);
});

test("flowHome: a flow route decides; other pages keep the remembered flow; internal by default", () => {
  assert.equal(flowHome("/external", null), "/external");
  assert.equal(flowHome("/external/instructions", "internal"), "/external", "the address wins over what was remembered");
  assert.equal(flowHome("/internal", "external"), "/internal");
  assert.equal(flowHome("/profiles", "external"), "/external", "My Profiles opened from the external flow stays external");
  assert.equal(flowHome("/profiles/abc", "external"), "/external");
  assert.equal(flowHome("/manage", "external"), "/external");
  assert.equal(flowHome("/profiles", "internal"), "/internal");
  assert.equal(flowHome("/profiles", null), "/internal", "nothing remembered: internal");
});

test("readFlow / writeFlow: round trip, ignore junk, never throw", () => {
  const s = fakeStorage();
  assert.equal(readFlow(s), null);
  writeFlow(s, "external");
  assert.equal(s.data[FLOW_KEY], "external");
  assert.equal(readFlow(s), "external");
  writeFlow(s, "internal");
  assert.equal(readFlow(s), "internal");
  assert.equal(readFlow(fakeStorage({ [FLOW_KEY]: "something-else" })), null);
  assert.equal(readFlow(null), null);
  writeFlow(null, "external");
  const broken: DraftStorage = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("full");
    },
    removeItem: () => {},
    key: () => null,
    length: 0,
  };
  assert.equal(readFlow(broken), null);
  assert.doesNotThrow(() => writeFlow(broken, "external"));
});
