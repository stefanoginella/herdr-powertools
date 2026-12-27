import test from "node:test";
import assert from "node:assert/strict";
import { Preview, excerpt, screenMessage } from "./preview.js";
import { rows, selectedIndex } from "./rows.js";
import { events, view } from "../../../../docs/tests/mod-view.mjs";

test("the pending permission prompt takes precedence over an earlier reply", () => {
  const screen = "codex\nReady to test.\n\n? Allow command?\n\n npm test -- limits\n\n1. Yes\n2. No";
  assert.equal(screenMessage(screen, true), "Allow command? npm test -- limits");
  assert.equal(screenMessage("Would you like to run the following command?\n\n$ npm test\n› 1. Yes", true),
    "Would you like to run the following command? $ npm test");
});

test("joins wrapped Claude and Codex replies without tool details, drafts or status bars", () => {
  assert.equal(screenMessage("● Earlier\n● Fixed the\n  rounding error.\n\n● Bash(cargo test)\n⎿ ok\n> █"), "Fixed the rounding error.");
  assert.equal(screenMessage("• Ran git status\n• All tests passed.\n› an unsent draft"), "All tests passed.");
  assert.equal(screenMessage("user\nadd tests\ncodex\nAdded three tests.\nWorked for 1m"), "Added three tests.");
  assert.equal(screenMessage("● Bash(date)\n  ⎿ Friday\n› draft"), "");
  assert.equal(screenMessage("A random terminal line"), "");
  assert.equal(excerpt("x".repeat(300)).length, 160);
});

test("a stale read cannot replace a different selection or bring back a hidden preview", async () => {
  const view = new Preview(), tasks = [], waiting = {};
  const cx = { spawn(fn) { tasks.push(fn(this)); }, sleep() {}, notify() {} };
  const read = address => new Promise(resolve => { waiting[address] = resolve; });
  view.update({ address: "t1" }, cx, read);
  await Promise.resolve();
  view.update({ address: "t2" }, cx, read);
  await Promise.resolve();
  waiting.t2("● Current");
  await tasks[1];
  waiting.t1("● Stale");
  await tasks[0];
  assert.equal(view.text, "Current");
  view.update({ address: "t3" }, cx, read);
  await Promise.resolve();
  assert.equal(view.text, "");
  view.update(null, cx, read);
  waiting.t3("● Hidden");
  await tasks[2];
  assert.equal(view.text, "");
  assert.equal(view.loading, false);
});

test("quick arrow moves, hidden mode and reported messages require no screen read", async () => {
  const view = new Preview(), tasks = [];
  let reads = 0;
  const cx = { spawn(fn) { tasks.push(fn(this)); }, sleep() {}, notify() {} };
  const read = () => { reads++; return ""; };
  view.update({ address: "t1" }, cx, read);
  view.update(null, cx, read);
  view.update({ address: "t2", report: { msg: "Check\nthis." } }, cx, read);
  await Promise.all(tasks);
  assert.equal(view.text, "Check this.");
  assert.equal(reads, 0);
});

/** The popup as it is drawn over one agent and one shell: `draw(row)` selects that row, and gives each text the methods called on its element, and what is as tall as the preview. */
function popup() {
  const { cx } = events(), world = { hidden: false, active: true, query: "" };
  const theme = { hover: "hover", selected: "selected", dim: "dim", muted: "muted", foreground: "foreground" };
  let texts, boxes, ids;
  const element = () => {
    const own = {};
    const el = new Proxy({}, { get: (_, method) => (...args) => {
      if (method === "when") { if (args[0]) args[1](el); return el; }
      own[method] = args[0];
      if (method === "h" && args[0] === 71) boxes++;
      if (method === "id") ids[args[0]] = own;
      if (method === "child" && typeof args[0] === "string") texts[args[0]] = own;
      return el;
    } });
    return el;
  };
  const tab = { id: "c1", index: 1, name: "1" };
  const agent = { address: "t1", pane: "p1", tab: "c1", status: "blocked", since: 1, title: "Fix paging", program: { name: "Codex" } };
  const v = view(new URL("./main.js", import.meta.url), {
    rows, selectedIndex, age: () => "", div: element, svg: element, image: element, h_flex: element, v_flex: element, fieldKeys: { watch() {} },
    C: { picker: element, esc: element, chevron: element, message: (_t, text) => { texts[text] = {}; return element(); }, badge: () => { throw new Error("a count has no badge"); } },
    theme: () => theme, shared: key => key === "names.hidden" && world.hidden, checking: () => false, window: () => ({ active: world.active, visible: true }),
    spaces: () => [{ name: "Atlas", tabs: [tab] }], agents: () => [agent], terminals: () => [{ address: "t1", state: "live", report: { msg: "Run the tests?" } }],
    panes: () => [{ pane: "p1", terminal: "t1", tab: "c1" }, { pane: "p2", terminal: "t2", tab: "c1", program: { name: "zsh" } }],
  });
  Object.assign(v, { preview: new Preview(), scroll: { scroll_to_item() {} }, input: { value: () => world.query } });
  const draw = (selected) => { [texts, boxes, ids] = [{}, 0, {}]; v.selected = selected; v.render(cx); return { texts, boxes, ids }; };
  return { world, draw };
}

test("the preview box keeps its place in every row, and says so when there is no preview", () => {
  const { world, draw } = popup();
  const said = (selected) => { const { texts, boxes } = draw(selected); return [boxes, "Run the tests?" in texts, texts["No preview"]?.text_color]; };
  assert.deepEqual(said("agent-t1"), [1, true, undefined]);
  assert.deepEqual(said("pane-p2"), [1, false, "dim"]);
  world.active = false;
  assert.deepEqual(said("agent-t1"), [1, false, "dim"]);
  world.query = "nothing has this";
  assert.deepEqual(said(null), [1, false, "dim"]);
  Object.assign(world, { active: true, query: "", hidden: true });
  assert.deepEqual(said("agent-t1"), [0, false, undefined]);
});

test("a heading has its count in plain text, and the chosen row takes the pointer's color", () => {
  const { texts, ids } = popup().draw("agent-t1");
  assert.equal(texts["1"].text_color, "dim");
  const row = ids["agent-t1"];
  let under;
  row.hover({ bg(color) { under = color; } });
  assert.deepEqual([row.bg, under], ["selected", "hover"]);
});

test("an unavailable machine leaves an empty preview", async () => {
  const view = new Preview();
  let task;
  const cx = { spawn(fn) { task = fn(this); }, sleep() {}, notify() {} };
  view.update({ address: "other/t1" }, cx, async () => { throw new Error("offline"); });
  await task;
  assert.equal(view.loading, false);
  assert.equal(view.text, "");
});
