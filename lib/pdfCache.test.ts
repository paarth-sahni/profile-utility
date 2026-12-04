/** Purpose: unit tests for the page-breaks PDF cache (lib/pdfCache.ts). */
import assert from "node:assert/strict";
import { test } from "node:test";
import { PdfCache, pdfCacheKey } from "./pdfCache";

test("pdfCacheKey: the same user, template and data give the same key; any difference gives another", () => {
  const data = { name: "Asha Rao", overview: "Text" };
  const k = pdfCacheKey("u1", "internal", data);
  assert.equal(k, pdfCacheKey("u1", "internal", { name: "Asha Rao", overview: "Text" }));
  assert.notEqual(k, pdfCacheKey("u1", "internal", { name: "Asha Rao", overview: "Text." }));
  assert.notEqual(k, pdfCacheKey("u2", "internal", data), "never shared between users");
  assert.notEqual(k, pdfCacheKey("u1", "external", data));
});

test("PdfCache: a hit within the time limit, a miss after it", () => {
  let t = 0;
  const cache = new PdfCache(5, 1000, () => t);
  cache.set("a", new Uint8Array([1]));
  t = 999;
  assert.deepEqual(cache.get("a"), new Uint8Array([1]));
  t = 2100;
  assert.equal(cache.get("a"), undefined);
});

test("PdfCache: beyond `max` the least recently used entry goes first", () => {
  const cache = new PdfCache(2, 60_000, () => 0);
  cache.set("a", new Uint8Array([1]));
  cache.set("b", new Uint8Array([2]));
  cache.get("a"); // a is now the most recently used
  cache.set("c", new Uint8Array([3]));
  assert.equal(cache.size, 2);
  assert.equal(cache.get("b"), undefined);
  assert.ok(cache.get("a") && cache.get("c"));
});
