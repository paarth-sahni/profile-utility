/** Purpose: unit tests for the team table's sorting and paging (lib/teamTable.ts). Fictional people only. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { pageCount, pageList, sortRows, type TeamRow } from "./teamTable";

const row = (name: string, ibCode: string | null): TeamRow => ({ email: `${name.toLowerCase().replace(/\s+/g, ".")}@example.test`, name, ibCode, role: null, deliveryUnit: null, department: null, hasProfile: true });
const ROWS = [row("Zara Fictional", "IB10"), row("arun Sample", "IB2"), row("Mina Example", null), row("Bela Test", "IB1001"), row("Chitra Das", "IB2"), row("Dev Nair", null)];
const names = (list: TeamRow[]) => list.map((r) => r.name);

test("sortRows by name: A-Z in any case, Z-A reversed, input untouched", () => {
  const before = names(ROWS);
  assert.deepEqual(names(sortRows(ROWS, "name", "asc")), ["arun Sample", "Bela Test", "Chitra Das", "Dev Nair", "Mina Example", "Zara Fictional"]);
  assert.deepEqual(names(sortRows(ROWS, "name", "desc")), ["Zara Fictional", "Mina Example", "Dev Nair", "Chitra Das", "Bela Test", "arun Sample"]);
  assert.deepEqual(names(ROWS), before, "the original order is kept");
});

test("sortRows by IB code: numbers inside the code compare as numbers; no code is last either way; ties by name", () => {
  assert.deepEqual(sortRows(ROWS, "ibCode", "asc").map((r) => r.ibCode), ["IB2", "IB2", "IB10", "IB1001", null, null]);
  assert.deepEqual(sortRows(ROWS, "ibCode", "desc").map((r) => r.ibCode), ["IB1001", "IB10", "IB2", "IB2", null, null]);
  assert.deepEqual(names(sortRows(ROWS, "ibCode", "asc")).slice(0, 2), ["arun Sample", "Chitra Das"], "same code: by name");
  assert.deepEqual(names(sortRows(ROWS, "ibCode", "asc")).slice(4), ["Dev Nair", "Mina Example"], "no code: by name, at the end");
  assert.deepEqual(names(sortRows(ROWS, "ibCode", "desc")).slice(4), ["Dev Nair", "Mina Example"], "also at the end when descending");
});

test("pageCount: at least one page", () => {
  assert.equal(pageCount(0, 25), 1);
  assert.equal(pageCount(25, 25), 1);
  assert.equal(pageCount(26, 25), 2);
  assert.equal(pageCount(1904, 25), 77);
  assert.equal(pageCount(1904, 100), 20);
});

test("pageList: every page when few, otherwise the ends and the neighbours of the current page with gaps", () => {
  assert.deepEqual(pageList(1, 1), [1]);
  assert.deepEqual(pageList(3, 7), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(pageList(1, 77), [1, 2, "gap", 76, 77]);
  assert.deepEqual(pageList(2, 77), [1, 2, 3, "gap", 76, 77]);
  assert.deepEqual(pageList(40, 77), [1, 2, "gap", 39, 40, 41, "gap", 76, 77]);
  assert.deepEqual(pageList(76, 77), [1, 2, "gap", 75, 76, 77]);
  assert.deepEqual(pageList(4, 9), [1, 2, 3, 4, 5, "gap", 8, 9]);
  assert.deepEqual(pageList(5, 9), [1, 2, "gap", 4, 5, 6, "gap", 8, 9]);
});
