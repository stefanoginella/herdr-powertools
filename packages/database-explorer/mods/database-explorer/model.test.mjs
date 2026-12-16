import test from "node:test";
import assert from "node:assert/strict";
import { connection, connections, exportPage, inspect, secretOf, selection } from "./model.js";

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

test("only a saved password has a keyring entry to delete", () => {
  assert.equal(secretOf({ Secret: "space-1" }), "space-1");
  for (const c of [{ Secret: "ddev" }, { Secret: "" }, {}, null]) assert.equal(secretOf(c), "");
});

test("an edited connection keeps its keyring entry unless it had none", () => {
  const mint = () => "new";
  const saved = { Engine: "mysql", Source: "Host", Database: "old", User: "u", Port: 3306, Secret: "kept" };
  assert.deepEqual(connection(saved, ["shop", "app", "3307", ""], mint), {
    ...saved,
    Database: "shop",
    User: "app",
    Port: 3307,
  });
  assert.equal(connection(saved, ["shop", "app", "3307", "typed"], mint).Secret, "kept");
  assert.equal(connection({ ...saved, Secret: "" }, ["shop", "app", "3307", "typed"], mint).Secret, "new");
  assert.equal(connection({ ...saved, Secret: "ddev" }, ["db", "db", "3307", "typed"], mint).Secret, "new");
  assert.equal(connection({ Engine: "postgres", Source: "Host" }, ["shop", "app", "5432", ""], mint).Secret, "");
  for (const bad of [
    ["", "app", "3306", ""],
    ["shop", "", "3306", ""],
    ["shop", "app", "0", ""],
    ["shop", "app", "x", ""],
  ])
    assert.throws(() => connection(saved, bad, mint), /Enter database, user and port/);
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
