import test from "node:test";
import assert from "node:assert/strict";
import { view } from "../../../../docs/tests/mod-view.mjs";

test("with only this computer, power and temperature stand on the Spaces heading and no label is drawn", () => {
  let width = 268, machine = null, read = true;
  const element = () => {
    const props = {}, kids = [];
    const el = new Proxy({}, { get: (_, key) => key === "props" ? props : key === "kids" ? kids : (a, b) => {
      if (key === "when" && a) b(el);
      else if (key === "child") kids.push(a);
      else if (key === "children") kids.push(...a);
      else props[key] = a;
      return el;
    } });
    return el;
  };
  const texts = el => typeof el === "string" ? [el] : (el?.kids ?? []).flatMap(texts);
  const off = { enabled: () => false, waiting: () => false };
  const panel = view(new URL("./main.js", import.meta.url), {
    h_flex: element, v_flex: element, div: element, svg: element, C: { icon: (_t, _id, _path, tip) => tip, chrome: name => name },
    model: {}, stacks: off, opening: off, checking: () => true, theme: () => ({}), layoutOptions: () => ({}),
    layout: () => ({ children: [{ id: "sidebar", size: { px: width } }] }), window: () => null,
    shared: key => key === "stats" ? { read } : undefined, names: { hidden: () => false, machine: m => m },
    spaces: () => [], agents: () => [], terminals: () => [], marks: () => ({}), under: () => false,
    machines: () => [{ name: null, layout: "ready" }, ...(machine ? [{ name: machine, layout: "ready" }] : [])],
    agentSnapshot: () => ({ activity: new Map() }), agentOrder() {}, setAgentOrder() {},
    STATS_KEY: "stats", currentStats: (value, m) => value.read ? { of: m ?? "local" } : null,
    statsRow: s => "row " + s.of, statsSide: s => s && "side " + s.of,
  });
  panel.assignColors = () => {};
  panel.arrange = () => [];
  panel.section = () => [];
  panel.rebuilt = () => false;
  Object.assign(panel, { agentsUnder: { tasks: { observe() {} } }, shown: new Set(), folded: new Set(), reconnecting: {}, machines: [] });
  const draw = () => {
    panel.machines = machine ? [{ name: machine, state: "connected" }] : [];
    const [head, list] = panel.render({}).kids;
    return { head: texts(head), list: texts(list) };
  };
  const buttons = ["New folder…", "New space"];

  let now = draw();
  assert.deepEqual(now.head, ["Spaces", "side local", ...buttons]);
  assert.equal(now.list[0], "row local");
  assert.ok(!now.list.includes("This computer"));
  // The row still counts where the active space is looked for.
  panel.section = () => [{ el: "space", reveal: true }];
  panel.scroll = { scroll_to_item: at => assert.equal(at, 1) };
  now = draw();
  assert.deepEqual(now.list.slice(0, 2), ["row local", "space"]);
  assert.equal(panel.activeAt, 1);
  panel.section = () => [];

  // Before the first read, and on the rail.
  read = false;
  assert.deepEqual(draw().head, ["Spaces", ...buttons]);
  read = true;
  width = 44;
  assert.deepEqual(draw().head, ["New space"]);
  width = 268;

  // With another machine each has a header with its own figures.
  machine = "vps";
  now = draw();
  assert.deepEqual(now.head, ["Spaces", ...buttons]);
  assert.deepEqual(now.list.filter(x => /^(This|vps|side|row)/.test(x)), ["This computer", "side local", "row local", "vps", "side vps", "row vps"]);
});
