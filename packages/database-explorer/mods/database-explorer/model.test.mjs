import test from "node:test";
import assert from "node:assert/strict";
import { connections, exportPage, inspect, selection } from "./model.js";

test("discovery is limited to this project's published database ports", () => {
  const result = connections("/work", [
    ["/work/", "", "db", "3310", ""],
    ["", "/work", "api", "", "5400"],
    ["/other", "", "other", "3306", ""],
    ["", "/work", "web", "", ""],
  ]);
  assert.deepEqual(
    result.map((c) => [c.Source, c.Port]),
    [
      ["DDEV", 3310],
      ["api", 5400],
    ],
  );
});

test("only the selected SQL runs", () => {
  assert.equal(
    selection({ selected_range: () => ({ start: 0, end: 8 }), value: () => "SELECT 1; DELETE FROM books" }),
    "SELECT 1",
  );
});

test("inspect nested serialized PHP values with UTF-8 byte lengths", () => {
  assert.deepEqual(JSON.parse(inspect('a:1:{s:2:"é";a:1:{i:0;b:1;}}')), { é: { 0: true } });
  assert.equal(inspect("plain"), "plain");
});

test("clipboard export preserves null and escapes quotes", () => {
  const grid = { Columns: ["x", "y"], Rows: [[null, 'a"b']] };
  assert.deepEqual(JSON.parse(exportPage(grid, true)).rows, grid.Rows);
  assert.equal(exportPage(grid, false), '"x","y"\r\n,"a""b"');
});
