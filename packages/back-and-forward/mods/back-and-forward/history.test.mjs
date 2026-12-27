// node --test packages/back-and-forward/mods/back-and-forward/history.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as H from "./history.js";
import { formatShortcut } from "./shortcut.js";
import { view } from "../../../../docs/tests/mod-view.mjs";

const spaceList = (layout) => Object.entries(layout).map(([id, tabs]) => ({ id, tabs: tabs.map((tab) => ({ id: tab })) }));
const ALL = spaceList({ a: ["a1", "a2"], b: ["b1"], "box/c": ["box/c1"] });
const at = (space, tab, pane = `${tab}-p`) => ({ space, tab, pane });

// Visits each place in turn, far enough apart that no arrival window is open.
function visit(h, places, panel) {
  let now = 0;
  for (const p of places) H.follow(h, p, panel, (now += 5000));
  return now;
}

// A step as Herdr would land it: a render on the right tab with another pane, then the pane.
function walk(h, direction, now, available = ALL) {
  const target = H.start(h, direction, available, now);
  if (!target) return null;
  H.follow(h, { space: target.space, tab: target.tab, pane: "elsewhere" }, undefined, now + 10);
  H.follow(h, target, target.panel, now + 20);
  return target;
}

test("a step is a tab: panes and panels update it, a new tab or space adds one", () => {
  const h = H.create();
  visit(h, [at("a", "a1", "left"), at("a", "a1", "right")], "files");
  assert.equal(h.steps.length, 1);
  H.follow(h, at("a", "a1", "right"), "changes", 20000);
  assert.deepEqual(h.steps[0], { space: "a", tab: "a1", pane: "right", panel: "changes" });
  H.follow(h, at("b", "b1"), null, 30000);
  assert.equal(h.steps.length, 2);
  assert.deepEqual(h.recent, ["b", "a"]);
});

test("a missing pane or a layout without a side panel keeps what the step had", () => {
  const h = H.create();
  visit(h, [at("a", "a1", "left")], "files");
  H.follow(h, { space: "a", tab: "a1", pane: null }, undefined, 9000);
  assert.deepEqual(h.steps[0], { space: "a", tab: "a1", pane: "left", panel: "files" });
});

test("back and forward return to the pane and panel each tab was left with", () => {
  const h = H.create();
  H.follow(h, at("a", "a1", "left"), "files", 0);
  H.follow(h, at("b", "b1"), null, 5000);
  H.follow(h, at("box/c", "box/c1"), "search", 10000);
  assert.deepEqual(walk(h, -1, 20000), { space: "b", tab: "b1", pane: "b1-p", panel: null });
  assert.deepEqual(walk(h, -1, 30000), { space: "a", tab: "a1", pane: "left", panel: "files" });
  assert.equal(H.nextIndex(h, -1, ALL), null);
  assert.equal(walk(h, 1, 40000).tab, "b1");
  assert.equal(walk(h, 1, 50000).tab, "box/c1");
  assert.equal(H.nextIndex(h, 1, ALL), null);
});

test("a render between the selection commands does not add a step or move the saved pane", () => {
  const h = H.create();
  visit(h, [at("a", "a1", "split-2"), at("b", "b1")]);
  const target = H.start(h, -1, ALL, 100000);
  H.follow(h, at("b", "b1"), undefined, 100001); // still on the old tab
  H.follow(h, { space: "a", tab: "a1", pane: "split-1" }, undefined, 100002);
  assert.equal(target.pane, "split-2");
  assert.equal(h.steps.length, 2);
  assert.equal(h.index, 0);
});

test("going somewhere new after Back drops the forward steps but not the recent spaces", () => {
  const h = H.create();
  visit(h, [at("a", "a1"), at("b", "b1"), at("box/c", "box/c1")]);
  walk(h, -1, 100000);
  walk(h, -1, 110000);
  H.follow(h, at("a", "a2"), undefined, 120000);
  assert.deepEqual(h.steps.map((s) => s.tab), ["a1", "a2"]);
  assert.equal(H.nextIndex(h, 1, ALL), null);
  assert.deepEqual(h.recent, ["a", "b", "box/c"]);
});

test("closed tabs are skipped, and so is a repeat of the tab shown", () => {
  const h = H.create();
  visit(h, [at("a", "a1"), at("b", "b1"), at("a", "a1"), at("a", "a2")]);
  const closedB = spaceList({ a: ["a1", "a2"] });
  // a2 → a1 (index 2), then index 1 (b1) is closed and index 0 repeats a1: nowhere left.
  assert.equal(walk(h, -1, 100000, closedB).tab, "a1");
  assert.equal(H.nextIndex(h, -1, closedB), null);
});

test("the steps and the recent spaces stop at their limits", () => {
  const h = H.create();
  const many = Array.from({ length: H.MAX_STEPS + 20 }, (_, i) => at(`s${i}`, `t${i}`));
  visit(h, many);
  assert.equal(h.steps.length, H.MAX_STEPS);
  assert.equal(h.steps[0].tab, "t20");
  assert.equal(h.recent.length, H.MAX_RECENT);
  assert.equal(h.recent[0], `s${H.MAX_STEPS + 19}`);
});

test("a saved history comes back where it was, without the step in progress", () => {
  const h = H.create();
  visit(h, [at("a", "a1"), at("b", "b1"), at("box/c", "box/c1")], "files");
  walk(h, -1, 100000);
  H.start(h, -1, ALL, 200000);
  const back = H.load(H.save(h));
  assert.deepEqual(back, { ...h, goingTo: null });
  assert.equal(H.nextIndex(back, 1, ALL), 2);
});

test("a broken or foreign save starts empty, and bad steps are dropped", () => {
  for (const text of [null, "", "{", "[]", JSON.stringify({ steps: [at("a", "a1")] })]) {
    assert.deepEqual(H.load(text), H.create());
  }
  const h = H.load(JSON.stringify({
    version: 1,
    index: 2,
    steps: [{ space: "a" }, at("a", "a1"), { space: "b", tab: "b1", pane: 7, panel: 3 }, at("a", "a2")],
    recent: ["a", "a", 4, "b"],
  }));
  assert.deepEqual(h.steps, [at("a", "a1"), { space: "b", tab: "b1", pane: null }, at("a", "a2")]);
  assert.equal(h.index, 1);
  assert.deepEqual(h.recent, ["a", "b"]);
});

// main.js with a recorded Herdr: what a step asks of it, and when the panel comes back.
function mod({ focus, panel = { hidden: false, active: "files" }, store = new Map() }) {
  const commands = [], timers = [];
  const layoutTree = () => ({ id: "root", children: [{ id: "panel", hidden: panel.hidden, children: [
    { id: "panel-body", active: panel.active, children: [{ id: "files" }, { id: "changes" }, { id: "search" }] }] }] });
  const host = {
    H, alias: {}, checking: () => false, focused: () => focus(), layout: layoutTree, spaces: () => ALL,
    panes: () => [{ tab: "a1", pane: "left" }, { tab: "a1", pane: "right" }, { tab: "b1", pane: "b1-p" }],
    // The mod runs in its own realm: copy its arguments into this one to compare them.
    run: (command, args) => commands.push([command, JSON.parse(JSON.stringify(args))]), props: () => null, nextCommand: () => new Promise(() => {}),
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
  };
  const m = view(new URL("./main.js", import.meta.url), host);
  const cx = { spawn() {}, timer: { after: (ms, fn) => timers.push([ms, fn]) } };
  m.init(null, cx);
  return { m, cx, commands, timers, store, panel };
}

test("a step selects the space, tab and saved pane, then puts back the panel after the tab bar", () => {
  let where = at("a", "a1", "left");
  const t = mod({ focus: () => where });
  H.follow(t.m.history, where, "changes", 0);
  H.follow(t.m.history, at("b", "b1"), null, 5000);
  where = at("b", "b1");
  t.m.go(-1, t.cx);
  assert.deepEqual(t.commands, [
    ["space.select", { id: "a" }], ["tab.select", { id: "a1" }], ["pane.focus", { pane: "left" }]]);
  assert.equal(t.timers[0][0], 300);
  where = at("a", "a1", "left");
  t.commands.length = 0;
  t.timers[0][1]();
  assert.deepEqual(t.commands, [["layout.select", { stack: "panel-body", child: "changes" }], ["layout.show", { id: "panel" }]]);
});

test("the panel stays as it is when you have already moved on", () => {
  let where = at("a", "a1", "left");
  const t = mod({ focus: () => where });
  H.follow(t.m.history, where, null, 0);
  H.follow(t.m.history, at("b", "b1"), "files", 5000);
  t.m.go(-1, t.cx);
  where = at("b", "b1");
  t.commands.length = 0;
  t.timers[0][1]();
  assert.deepEqual(t.commands, []);
});

test("the history is kept and a new copy reads it back", () => {
  const where = at("a", "a1", "left");
  const t = mod({ focus: () => where });
  H.follow(t.m.history, where, "files", 0);
  t.m.keep();
  const again = mod({ focus: () => where, store: t.store });
  assert.deepEqual(again.m.history.steps, [{ ...where, panel: "files" }]);
});

// What a view draws, as far as these tests look: the last value each method of an element with an id got.
function drawing() {
  const seen = new Map();
  const element = () => {
    const own = {};
    const el = new Proxy({}, { get: (_, method) => (...args) => {
      if (method === "id") seen.set(args[0], own);
      if (method === "when") { if (args[0]) args[1](el); } else own[method] = args[0];
      return el;
    } });
    return el;
  };
  return { seen, element };
}

// The popup with the recent spaces: `press()` and `lift()` are a key going down and up, `at()` the row with the keyboard.
function recentMenu(names, shown, recent = names) {
  const { seen, element } = drawing(), commands = [], scrolled = [];
  const state = { closed: 0, focused: false, bindings: [], keys: [], list: names.map((id) => ({ id, name: id, active: id === shown })) };
  const m = view(new URL("./main.js", import.meta.url), {
    H, alias: {}, C: { message: element }, div: element, svg: element, h_flex: element, v_flex: element,
    ScrollHandle: { new: () => ({ scroll_to_item: (i) => scrolled.push(i) }) },
    props: () => ({ overlay: "o1", recent }), spaces: () => state.list, shared: () => null, theme: () => ({ selected: "selected", popover: "popover" }),
    closeOverlay: () => { state.closed++; }, run: (command, args) => commands.push([command, args.id]),
    checking: () => false, keys: () => state.keys,
  });
  const cx = { notify() {}, bind_keys: (list) => state.bindings.push(...list), focus_handle: () => ({ focus() { state.focused = true; } }) };
  m.init(null, cx);
  const draw = () => { seen.clear(); m.render(); };
  const at = () => { draw(); return [...seen].filter(([id, el]) => el.bg === "selected").map(([id]) => id).join(); };
  const root = () => { draw(); return seen.get("recent-menu"); };
  const press = (keystroke, more) => { root().on_key_down({ key: keystroke.split("-").at(-1), keystroke, ...more }, cx); return at(); };
  const lift = (key) => root().on_key_up({ key, keystroke: key }, cx);
  return { state, commands, scrolled, at, press, lift, root, open: () => m.init(null, cx) };
}

test("the keyboard starts on the first recent space that is not shown, goes around with Up and Down, and Enter goes there", () => {
  const t = recentMenu(["a", "b", "c"], "a");
  assert.equal(t.state.focused, true);
  assert.equal(t.at(), "recent-b");
  assert.deepEqual(["down", "down", "up", "up"].map(t.press), ["recent-c", "recent-a", "recent-c", "recent-b"]);
  assert.deepEqual(t.scrolled, [1, 2, 0, 2, 1]);
  assert.equal(t.press("cmd-down"), "recent-b");
  t.press("enter");
  t.lift("enter");
  assert.deepEqual([t.state.closed, t.commands], [1, [["space.select", "b"]]]);
});

test("Enter goes to a recent space when it is let go, and only on the row where it was pressed", () => {
  const t = recentMenu(["a", "b", "c"], "a");
  t.press("enter", { is_held: true }); // held since before the menu came
  t.lift("enter");
  t.press("enter");
  t.press("enter", { is_held: true });
  t.press("down");
  t.lift("enter");
  assert.deepEqual([t.state.closed, t.commands], [0, []]);
  t.press("enter");
  t.press("enter", { is_held: true });
  assert.equal(t.state.closed, 0);
  t.lift("enter");
  assert.deepEqual([t.state.closed, t.commands], [1, [["space.select", "c"]]]);
});

test("a long list scrolls to the row the keyboard is on, also when a space closes", () => {
  const t = recentMenu([..."abcdefghijklmn"], "a");
  assert.equal(t.press("up"), "recent-a");
  assert.equal(t.press("up"), "recent-n");
  t.press("up");
  t.scrolled.length = 0;
  const close = (id) => { t.state.list = t.state.list.filter((s) => s.id !== id); return t.at(); };
  assert.equal(close("c"), "recent-m"); // a row above it: every row under that one moves up
  assert.equal(close("n"), "recent-m"); // a row below it moves nothing
  assert.equal(close("m"), "recent-b");
  assert.deepEqual(t.scrolled, [11, 1]);
});

test("Tab and Shift+Tab are bound to nothing in the popup, again only when the keys changed", () => {
  const t = recentMenu(["a", "b"], "a");
  const root = t.root(), bound = () => t.state.bindings.map((b) => b.keystroke).join(" ");
  for (const b of t.state.bindings) assert.deepEqual([b.context, b.action], [root.key_context, root.on_action]);
  t.open();
  assert.equal(bound(), "tab shift-tab");
  t.state.keys = [{ section: "global", keys: "cmd-t", action: "tab.new" }];
  t.open();
  assert.equal(bound(), "tab shift-tab tab shift-tab");
});

test("the keyboard leaves a recent space that closes, and Enter on the space that is shown only closes the menu", () => {
  const t = recentMenu(["a", "b", "c"], "a");
  assert.equal(t.press("down"), "recent-c");
  t.state.list = t.state.list.filter((s) => s.id !== "c");
  assert.equal(t.at(), "recent-b");
  assert.equal(t.press("up"), "recent-a");
  t.press("enter");
  t.lift("enter");
  assert.deepEqual([t.state.closed, t.commands], [1, []]);
  // Another space can be the first one: the menu is as old as the right-click that opened it.
  assert.equal(recentMenu(["a", "b"], "b").at(), "recent-a");
});

test("with no recent space the keys do nothing, and Escape closes the menu", () => {
  const t = recentMenu(["a"], "a", ["gone"]);
  for (const key of ["down", "up", "enter"]) t.press(key);
  t.lift("enter");
  assert.deepEqual([t.state.closed, t.commands], [0, []]);
  t.press("escape");
  assert.equal(t.state.closed, 1);
});

test("the tooltip of an arrow has the key that is bound now, and its label has none", () => {
  const icons = new Map();
  const { element } = drawing();
  let bindings = [{ section: "global", keys: "cmd-shift-left", action: "back-and-forward.back" }];
  const m = view(new URL("./main.js", import.meta.url), {
    H, formatShortcut, h_flex: element, theme: () => ({}), spaces: () => ALL, focused: () => at("a", "a1"), layout: () => null, checking: () => true,
    props: () => null, keys: () => bindings, window: () => ({ platform: "macos" }),
    C: { chrome: (name) => name, icon: (_t, id, _icon, tip, _action, o) => { icons.set(id, [tip, o.name]); return element(); } },
  });
  m.init(null, {});
  m.render();
  assert.deepEqual(icons.get("back"), ["Back · Right-click for recent spaces (⇧⌘Left)", "Back · Right-click for recent spaces"]);
  assert.deepEqual(icons.get("forward"), ["Forward · Right-click for recent spaces", "Forward · Right-click for recent spaces"]);
  bindings = [];
  m.render();
  assert.equal(icons.get("back")[0], "Back · Right-click for recent spaces");
});
