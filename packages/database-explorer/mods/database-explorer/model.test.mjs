import test from "node:test";
import assert from "node:assert/strict";
import {
  COLUMN,
  cellText,
  columnWidths,
  connection,
  connections,
  exportPage,
  inspect,
  numeric,
  rangeText,
  secretOf,
  selection,
} from "./model.js";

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

test("numbers are told from text by the type each engine names", () => {
  const numbers = [
    ...["INTEGER", "INT", "REAL", "decimal(8,2)", "DOUBLE PRECISION", "UNSIGNED BIG INT", "tinyint(1)"],
    ...["INT2", "INT4", "INT8", "FLOAT4", "FLOAT8", "NUMERIC", "MONEY", "OID"],
    ...["TINYINT", "UNSIGNED INT", "UNSIGNED BIGINT", "MEDIUMINT", "DECIMAL", "DOUBLE", "FLOAT", "YEAR"],
  ];
  for (const type of numbers) assert.equal(numeric(type), true, type);
  const other = [
    ...["", null, undefined, "TEXT", "VARCHAR(20)", "BLOB", "DATETIME", "BOOLEAN", "BOOL", "BIT", "JSON"],
    ...["_INT4", "INT4RANGE", "INTERVAL", "POINT", "TIMESTAMPTZ", "UUID", "ENUM", "PRINT", "DECIMALS"],
  ];
  for (const type of other) assert.equal(numeric(type), false, String(type));
});

test("a cell draws the first line of its value, cut short", () => {
  assert.equal(cellText(null), "NULL");
  assert.equal(cellText(""), "");
  assert.equal(cellText("plain"), "plain");
  assert.equal(cellText("first\nsecond"), "first…");
  assert.equal(cellText("first\r\nsecond"), "first…");
  assert.equal(cellText("x".repeat(500)), "x".repeat(120) + "…");
  assert.equal(cellText("x".repeat(120)), "x".repeat(120));
});

test("a column fits its heading and its page, between a minimum and a cap", () => {
  const rows = [
    ["1", "Paper Moon", null, "x".repeat(400), "a\n" + "y".repeat(400)],
    ["20", "The Last Station", null, "", "b"],
  ];
  const [id, title, empty, long, lines] = columnWidths(["id", "title", "n", "body", "notes"], rows, [
    "integer",
    "text",
    "",
    "text",
    "text",
  ]);
  assert.equal(id, columnWidths(["id"], [], ["integer"])[0], "a short value leaves the heading's width");
  assert.ok(empty > COLUMN.min && empty < 60, "NULL is drawn, and fits: " + empty);
  assert.equal(long, COLUMN.max);
  assert.ok(id < 80 && id >= COLUMN.min, "id " + id);
  assert.ok(title > id && title < COLUMN.max, "title " + title);
  assert.ok(lines < 80, "only the first line counts: " + lines);
  // A long name or type widens the column by itself, and so does the key's mark.
  const named = columnWidths(["is_administrator_account", "n", "n", "id"], [["0", "0", "0", "0"]], [
    "",
    "timestamp with time zone",
    "",
    "integer",
  ]);
  assert.ok(named[0] > 150 && named[1] > 100 && named[2] === COLUMN.min, String(named));
  assert.ok(columnWidths(["id"], [], ["integer"], ["id"])[0] > columnWidths(["id"], [], ["integer"])[0]);
  // A wider value in a later row still counts, and no row is needed.
  assert.ok(columnWidths(["a"], [["x"], ["x".repeat(20)]])[0] > columnWidths(["a"], [["x"]])[0]);
  assert.deepEqual(columnWidths([], [[]]), []);
});

test("the paging says which rows are shown and how many there are", () => {
  assert.equal(rangeText(0, 100, true), "1–100");
  assert.equal(rangeText(0, 100, true, null), "1–100");
  assert.equal(rangeText(0, 100, true, 2340), "1–100 of 2,340");
  assert.equal(rangeText(23, 40, false), "2,301–2,340 of 2,340");
  assert.equal(rangeText(12, 100, true, 1234567), "1,201–1,300 of 1,234,567");
  assert.equal(rangeText(0, 7, false), "1–7 of 7");
  // The last page knows the total itself: a count taken before rows were deleted is not shown.
  assert.equal(rangeText(1, 30, false, 500), "101–130 of 130");
  // More rows follow than the count says: it is stale, and left out.
  assert.equal(rangeText(1, 100, true, 200), "101–200");
  assert.equal(rangeText(1, 100, true, 201), "101–200 of 201");
  assert.equal(rangeText(0, 0, false), "No rows");
  assert.equal(rangeText(2, 0, false, 250), "No more rows");
});

test("clipboard export preserves null and escapes quotes", () => {
  const grid = { Columns: ["x", "y"], Rows: [[null, 'a"b']] };
  assert.deepEqual(JSON.parse(exportPage(grid, true)).rows, grid.Rows);
  assert.equal(exportPage(grid, false), '"x","y"\r\n,"a""b"');
});
