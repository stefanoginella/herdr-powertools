import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import * as tree from "./tree.js";

// Drive the panel's real request and cancellation paths without opening a database.
function fixture() {
  const requests = [];
  const source = readFileSync(new URL("./main.js", import.meta.url), "utf8")
    .replace(/^import [^;]+;/gm, "").replace("export default ", "");
  const Explorer = runInNewContext(source + "\nExplorer", {
    ...tree, View: class {}, ENGINE: {}, focused: () => ({ space: "s" }),
    cancel(task) { if (task) task.cancelled = true; },
    request(payload, task) {
      return new Promise((resolve) => requests.push({ ...payload, task, resolve }));
    },
  });
  const cx = { notify() {}, spawn(fn) { this.done = fn(this); } };
  const panel = Object.assign(new Explorer(), { space: "s", search: { value: () => panel.filter ?? "" } });
  const conn = { Engine: "postgres", Database: "books" };
  function search(filter) {
    panel.filter = filter;
    panel.connect(conn, cx);
  }
  function answer(Rows, More = false) {
    requests.at(-1).resolve({ Rows, More });
    return cx.done;
  }
  return { panel, cx, conn, requests, search, answer };
}

test("expand schemas without fetching objects, then page each group independently", async () => {
  const { panel, cx, requests, search, answer } = fixture();
  search("");
  assert.equal(requests[0].Action, "schemas");
  await answer([["library", "110", "1"]], true);
  const items = () => tree.listItems(panel.listing, true);
  assert.equal(items()[0].branch.count, 111);
  assert.equal(items().at(-1).label, "More schemas");
  panel.toggleBranch(items()[0].branch, cx);
  assert.equal(requests.length, 1);
  const [, { branch: tables }, { branch: views }] = items();
  panel.toggleBranch(tables, cx);
  assert.equal(requests[1].Schema, "library");
  assert.equal(requests[1].Action, "only-tables");
  await answer([["library","books","BASE TABLE"]], true);
  panel.toggleBranch(views, cx);
  assert.equal(requests[2].Action, "only-views");
  await answer([["library","titles","VIEW"]]);
  const link = items().find((x) => x.label === "More tables");
  panel.fetchPage(link.node, link.page, cx);
  assert.equal(requests[3].Page, 1);
  await answer([["library","zebra","BASE TABLE"]]);
  assert.deepEqual(items().filter((x) => x.table).map((x) => x.table[1]), ["zebra", "titles"]);
  panel.toggleBranch(tables, cx);
  panel.toggleBranch(tables, cx);
  assert.equal(requests.length, 4);
  assert.equal(tables.page, 1);
});

test("search spans closed schemas and clearing it restores the tree and ignores late results", async () => {
  const { panel, cx, requests, search, answer } = fixture();
  search("");
  await answer([["a", "1", "0"], ["b", "2", "1"]]);
  const root = panel.listing;
  panel.toggleBranch(root.schemas[0], cx);
  search("title");
  assert.equal(requests[1].Action, "tables");
  assert.equal(requests[1].Schema, undefined);
  assert.equal(requests[1].Filter, "title");
  await answer([["b","titles","VIEW"]]);
  assert.equal(tree.listItems(panel.listing, true)[0].table[0], "b");
  search("titles");
  search("");
  assert.equal(requests.length, 3);
  assert.equal(requests[2].task.cancelled, true);
  await answer([]);
  assert.equal(panel.listing, root);
  assert.ok(root.schemas[0].open);
  assert.ok(!root.schemas[1].open);
});

test("single database engines skip the schema level, including empty groups", async () => {
  const { panel, cx, requests, search, answer } = fixture();
  search("");
  await answer([["main","1","0"]]);
  const items = tree.listItems(panel.listing, false);
  assert.deepEqual(items.map((i) => i.branch.label), ["Tables", "Views"]);
  panel.toggleBranch(items[1].branch, cx);
  assert.equal(requests.length, 1);
});

test("switching connections discards stale branch requests", async () => {
  const { panel, cx, requests, search, answer } = fixture();
  search("");
  await answer([["library","1","0"]]);
  panel.toggleBranch(panel.listing.schemas[0].groups[0], cx);
  const first = cx.done;
  panel.connect({ Engine: "postgres", Database: "other" }, cx);
  await answer([["public","1","0"]]);
  requests[1].resolve({ Rows:[["library","old","BASE TABLE"]] });
  await first;
  assert.equal(panel.listing.schemas[0].schema, "public");
  assert.equal(requests[1].task.cancelled, true);
});
