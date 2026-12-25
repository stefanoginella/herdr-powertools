import test from "node:test";
import assert from "node:assert/strict";
import { functionsFrom } from "../../../../docs/tests/mod-view.mjs";

const source = new URL("./agent-row.js", import.meta.url);

test("labels name a tab someone named, and tell apart rows of one space that would read the same", () => {
  const { labelsOf, nameUnder } = functionsFrom(source, {}, ["labelsOf", "nameUnder", "title", "clean", "leadPanes"]);
  const sp = [{ id: "s", tabs: [{ id: "x", name: "fix login", named: true }, { id: "y", name: "2", named: false }, { id: "z", name: "3", named: false }] }];
  const list = [
    { address: "t1", tab: "x", space_name: "api", program: { name: "Claude" } },
    { address: "t2", tab: "y", space_name: "api", program: { name: "Codex" } },
    { address: "t3", tab: "z", space_name: "api", program: { name: "OMP" } },
  ];
  const labelOf = labelsOf(list, [], sp);
  assert.deepEqual({ ...labelOf(list[0]) }, { label: "fix login", more: "fix login" });
  // Two automatic numbers in one space: each keeps its own, and under its space reads as its program.
  assert.deepEqual({ ...labelOf(list[1]) }, { label: "2", more: "2" });
  assert.equal(nameUnder({ label: "2", more: null }, list[1]), "Codex");
  assert.equal(nameUnder(labelOf(list[0]), list[0]), "fix login");
});

test("helper folds: the person's choice, else the layout's Helpers option, and a blocked helper always shows", () => {
  let option = "show";
  const { helpersOf } = functionsFrom(source, { layoutOptions: () => ({ helpers: option }) }, ["helpersOf", "kidStatus"]);
  const a = { address: "t1" };
  const subs = [{ t: { address: "t2", status: "working" } }];
  const listed = new Map();
  assert.deepEqual({ ...helpersOf(a, subs, listed, {}) }, { forced: false, folded: false });
  option = "folded";
  assert.deepEqual({ ...helpersOf(a, subs, listed, {}) }, { forced: false, folded: true });
  assert.deepEqual({ ...helpersOf(a, subs, listed, { t1: false }) }, { forced: false, folded: false });
  assert.deepEqual({ ...helpersOf(a, [], listed, { t1: true }) }, { forced: false, folded: false });
  const blocked = [{ t: { address: "t2", status: "error" } }];
  assert.deepEqual({ ...helpersOf(a, blocked, listed, { t1: true }) }, { forced: true, folded: false });
});

test("a row with nothing to say in its tooltip has none, not an empty one", () => {
  const element = () => {
    const props = {};
    const el = new Proxy({}, { get: (_, key) => (key === "props" ? props : (a, b) => {
      if (key === "when" && a) b(el);
      props[key] = a;
      return el;
    }) });
    return el;
  };
  const { agentRow } = functionsFrom(source, { div: element, h_flex: element, svg: element, image: element }, ["agentRow"]);
  const a = { address: "t1", status: "working", program: { name: "Claude" } };
  const props = (tip) => agentRow({}, a, { name: "Claude", tip }).props;
  assert.equal("tooltip" in props(""), false);
  assert.equal(props("fix login · studio").tooltip, "fix login · studio");
});
