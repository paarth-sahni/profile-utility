/** Purpose: unit tests for lib/signInActivity.ts (recording a sign-in must never get in the way of signing in). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { recordSignIn } from "./signInActivity";

const quiet = async <T>(fn: () => Promise<T>): Promise<{ result: T; warnings: string[] }> => {
  const warnings: string[] = [];
  const original = console.warn;
  console.warn = (m: unknown) => void warnings.push(String(m));
  try {
    return { result: await fn(), warnings };
  } finally {
    console.warn = original;
  }
};

test("recordSignIn calls touch_last_login and reports success", async () => {
  const calls: string[] = [];
  const { result, warnings } = await quiet(() => recordSignIn({ rpc: async (fn) => (calls.push(fn), { error: null }) }));
  assert.equal(result, true);
  assert.deepEqual(calls, ["touch_last_login"]);
  assert.deepEqual(warnings, []);
});

test("a missing function or any database error is only a logged code, never an exception", async () => {
  const missing = await quiet(() => recordSignIn({ rpc: async () => ({ error: { code: "PGRST202" } }) }));
  assert.equal(missing.result, false);
  assert.match(missing.warnings[0], /PGRST202/);
  const odd = await quiet(() => recordSignIn({ rpc: async () => ({ error: { code: "a message with spaces that is not a code" } }) }));
  assert.equal(odd.result, false);
  assert.match(odd.warnings[0], /unknown/);
  assert.ok(!odd.warnings[0].includes("spaces"), "nothing but a short code is logged");
});

test("a thrown error (network) does not escape", async () => {
  const { result, warnings } = await quiet(() =>
    recordSignIn({
      rpc: async () => {
        throw new Error("fetch failed: secret-host.example");
      },
    }),
  );
  assert.equal(result, false);
  assert.ok(warnings[0] && !warnings[0].includes("secret-host"));
});
