import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as privacy from "./privacy.js";
import * as model from "./model.js";

const { alias, privateCell, privateConnection, privateType, MASK } = privacy;
const Conn = { Engine: "postgres", Database: "private", Source: "private-service", User: "private-user", Port: 5432 };

test("labels match across views and omit the original word and connection details", () => {
  const d = privateConnection(Conn);
  assert.deepEqual(d, privateConnection({ ...Conn }));
  assert.doesNotMatch(JSON.stringify(d), /private|5432/);
  assert.doesNotMatch(alias("table", "books"), /books/);
  assert.equal(privateCell("structure", "name", "title"), alias("column", "title"));
  assert.equal(privateCell("relations", "referenced_table_name", "books"), alias("table", "books"));
  assert.equal(privateCell("structure", "type", "VARCHAR(50)"), "varchar");
  assert.equal(privateType("private_type"), "");
  assert.equal(privateCell("structure", "type", "enum('private')"), MASK);
  assert.equal(privateCell("indexes", "indexdef", "private"), MASK);
  for (const mode of ["data", "run", "explain"])
    for (const v of ["", null, "private", "integer", "0"]) assert.equal(privateCell(mode, "type", v), "••••••");
});

// The view imports span several lines. Supply just the host calls exercised below.
function load(file, names, host) {
  const src = readFileSync(new URL("./" + file + ".js", import.meta.url), "utf8")
    .replace(/^import [^;]+;/gm, "")
    .replace(/^export (?:default )?/gm, "");
  return runInNewContext(src + "\n({" + names + "})", { ...model, ...privacy, ...host });
}

test("hiding an open query removes sensitive elements, blocks SQL and keeps real copies", () => {
  const drawn = [];
  const buttons = {};
  const el = new Proxy(
    {},
    {
      get:
        (_, method) =>
        (...args) => {
          if (method === "child" || method === "tooltip") drawn.push(...args.filter((x) => typeof x === "string"));
          return el;
        },
    },
  );
  const node = () => el;
  const { Viewer, answer } = load("viewer", "Viewer, answer", {
    shared: (key) => key === "names.hidden",
    theme: () => ({}),
    h_flex: node,
    v_flex: node,
    div: node,
    CHROME: node,
    ICON: node,
    svg: node,
    bar: node,
    icon: node,
    tint: node,
    Scrollbar: { horizontal: node, vertical: node },
    button(id, label, action) {
      buttons[id] = action;
      return el;
    },
  });
  const grid = answer({ Columns: ["private_column"], Rows: [["private_value"]], Types: ["private_type"] }, "run", 0);
  const tab = {
    Conn,
    Schema: "private_schema",
    title: "private_title",
    n: 1,
    grid,
    history: true,
    typing: true,
    error: "private_error",
    pending: { sql: "private_sql" },
    cell: {},
    at: { col: 0, row: 0 },
    editor: { value: () => "private_sql", selected_range: () => ({ start: 0, end: 0 }) },
  };
  const viewer = Object.assign(Object.create(Viewer.prototype), {
    props: {},
    active: () => true,
    show() {},
    current: tab,
    tabs: [tab],
  });
  viewer.draw(el, {});
  assert.equal(tab.pending, null);
  assert.ok(drawn.includes(MASK));
  assert.doesNotMatch(drawn.join(" "), /private|5432/);
  viewer.run({});
  for (const action of ["run", "apply", "validate", "explain"]) viewer.load(tab, {}, action, "private_sql");
  assert.equal(tab.task, undefined);
  const copies = [];
  for (const id of ["raw", "CSV", "JSON"]) buttons[id]({ write_to_clipboard: (text) => copies.push(text) });
  assert.equal(copies[0], "private_value");
  assert.match(copies[1], /private_column/);
  assert.equal(JSON.parse(copies[2]).rows[0][0], "private_value");
});

test("hidden connections reject form submission, file picking and queued menu actions", () => {
  const { Explorer } = load("main", "Explorer", { View: class {}, shared: () => true });
  const panel = new Explorer();
  panel.saved = [Conn];
  panel.edit(Conn);
  panel.submit(Conn);
  panel.pick();
  panel.act({ op: "forget", conn: Conn });
  assert.deepEqual(panel.saved, [Conn]);
  assert.equal(panel.form, undefined);
});
