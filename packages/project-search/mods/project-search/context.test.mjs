import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { view, events, functionsFrom } from "../../../../docs/tests/mod-view.mjs";

const main = new URL("./main.js", import.meta.url);

test("undo follows project and machine even when the outstanding replacement finishes elsewhere", async () => {
  const { cx, settle } = events();
  const restored = [];
  let finish;
  const ops = {
    base: path => path.split("/").pop(),
    replace: () => new Promise(resolve => { finish = resolve; }),
    restore: async (on, files) => { restored.push([on, files[0].abs]); return { restored: 1, missed: [] }; },
  };
  const panel = view(main, { ops, checking: () => false, home: () => "/home", notify() {} });
  const options = { query: "before", to: "after", replacing: true };
  let location = { cwd: "/work", on: "remote" };
  Object.assign(panel, { undos: new Map(), placing: 0, options: () => options, location: () => location,
    top: async cwd => cwd, halt() {}, answer: () => false, go() {}, remember() {} });
  panel.place(cx); await settle();
  panel.result = { root: "/work", on: "remote", want: panel.want(), o: options,
    files: [{ path: "main.js", matches: [{ id: "match", start: 0, to: "after" }] }] };
  panel.replace(null, null, cx);
  location = { cwd: "/work", on: null };
  panel.place(cx);
  finish({ changed: [{ count: 1, path: "main.js", abs: "/work/main.js", before: "before", after: "after" }], missed: [] });
  await settle();
  panel.unreplace(cx); await settle();
  assert.deepEqual(restored, []);
  location = { cwd: "/work", on: "remote" };
  panel.place(cx); await settle();
  panel.unreplace(cx); await settle();
  assert.deepEqual(restored, [["remote", "/work/main.js"]]);
});

test("menu and confirmation act only on the originating panel and result revision", () => {
  const calls = [];
  const panel = view(main);
  const row = { path: "main.js", matches: [{ id: "same" }] };
  Object.assign(panel, { panelId: "A", result: { root: "/work", on: null, want: "query", revision: 1, files: [row] },
    place() {}, want: () => "query", replace: (...args) => calls.push(args.slice(0, 2)) });
  const request = { ...panel.target(panel.result), op: "replace", path: row.path, id: "same" };
  panel.act({ ...request, panel: "B" });
  panel.act({ ...request, on: "remote" });
  panel.act({ ...request, root: "/other" });
  panel.act(request);
  panel.result.revision++;
  panel.act(request);
  panel.act({ ...request, op: "replace-all" });
  panel.act({ ...request, revision: 2, op: "replace-all" });
  assert.deepEqual(calls, [["main.js", "same"], [null, null]]);
});

test("the list takes the keyboard with no rows, and Down then starts at the first row found", () => {
  const panel = view(main, { ops: { base: path => path } });
  const cx = { notify() {}, stop_propagation() {} };
  let at = "query";
  Object.assign(panel, { result: null, cursor: null, folded: new Set(), limit: 100, scroll: { scroll_to_item() {} },
    handle: { focus() { at = "list"; }, is_focused: () => at === "list" }, query: { focus() { at = "query"; } } });
  panel.command("list", cx);
  assert.equal(at, "list");
  for (const key of ["enter", "down", "left", "right", "delete", "backspace"]) panel.key({ key, modifiers: { platform: key === "backspace" } }, cx);
  assert.deepEqual([at, panel.cursor], ["list", null]);
  panel.key({ key: "up", modifiers: {} }, cx);
  assert.equal(at, "query");
  panel.command("list", cx);
  panel.result = { files: [{ path: "a.js", matches: [{ id: "1" }] }] };
  panel.key({ key: "down", modifiers: {} }, cx);
  assert.equal(panel.cursor, "\na.js");
});

test("the menu's icons are Herdr's or in this mod's folder", () => {
  const { ICON } = functionsFrom(new URL("./menu.js", import.meta.url), {}, ["ICON"]);
  for (const icon of Object.values(ICON)) {
    const [, mod, file] = icon.split("/");
    if (mod !== "workspace-chrome") assert.ok(mod === "project-search" && existsSync(new URL(`./${file}`, import.meta.url)), icon);
  }
});

test("two panel menus can dispatch before either panel draws", () => {
  let pending;
  const ops = functionsFrom(new URL("./ops.js", import.meta.url), {
    shared: () => pending, setShared: (_key, value) => { pending = value; },
  }, ["request", "waiting", "take"]);
  ops.request({ panel: "left", op: "dismiss" });
  ops.request({ panel: "right", op: "replace" });
  assert.equal(ops.take("unknown"), null);
  assert.equal(ops.take("right").op, "replace");
  assert.ok(ops.waiting("left"));
  assert.equal(ops.take("left").op, "dismiss");
  assert.equal(pending, null);
});

test("Space and M open the menu of the keyboard's row, and the list takes the keyboard back when it closes", async () => {
  const overlays = [], commands = [];
  const host = { ops: { base: path => path }, openOverlay: overlay => overlays.push(overlay), run: name => commands.push(name) };
  const panel = view(main, host);
  let held = true;
  const match = { id: "1", line: 3, full: "a line" }, file = { path: "a.js", matches: [match] };
  Object.assign(panel, { panelId: "A", result: { root: "/work", on: null, revision: 1, files: [file] }, folded: new Set(), cursor: null,
    canReplace: () => false, handle: { is_focused: () => held } });
  const cx = { notify() {}, stop_propagation() {} };
  const space = (modifiers = {}, key = "space") => panel.key({ key, modifiers }, cx);
  const plain = value => JSON.parse(JSON.stringify(value));
  // No row has the keyboard yet.
  space();
  assert.equal(overlays.length, 0);
  for (const [cursor, m] of [["\na.js", null], ["1", match]]) {
    panel.menu(file, m);
    const clicked = plain(overlays.at(-1).props);
    assert.equal(clicked.refocus, false);
    panel.cursor = cursor;
    for (const key of ["space", "m"]) {
      const opened = overlays.length;
      space({}, key);
      assert.equal(overlays.length, opened + 1);
      assert.deepEqual(plain(overlays.at(-1).props), { ...clicked, refocus: true });
    }
  }
  const opened = overlays.length;
  space({ shift: true });
  space({ platform: true }, "m");
  held = false; // a field or a button has it
  space();
  space({}, "m");
  assert.equal(overlays.length, opened);

  const closes = async (refocus, back) => {
    const copy = view(main, host);
    Object.assign(copy, { refocus, other: { back } });
    await copy.close();
    return commands.splice(0);
  };
  assert.deepEqual(await closes(true, true), ["project-search.list"]);
  assert.deepEqual(await closes(true, false), []);
  assert.deepEqual(await closes(false, true), []);
  // The Replace all question, which has no `back`: asked with the key, or with the button.
  assert.deepEqual(await closes(true), ["project-search.list"]);
  assert.deepEqual(await closes(false), []);
});

test("the menu gives the keyboard back, but not after a click beside it or a choice that opened something", () => {
  // menu.js as Herdr opens it, with stand-ins for its elements.
  const open = refocus => {
    const handlers = {}, closed = [], requests = [], timers = [];
    const element = new Proxy({}, { get: (_, method) => (...args) => {
      if (method === "when" && args[0]) args[1](element);
      if (method === "on_mouse_down_out") handlers.beside = args[0];
      if (method === "on_key_down") handlers.key = args[0];
      return element;
    } });
    const menu = { root: "/work", on: "vps", path: "a.js", id: "1", line: 3, text: "a line", replace: true };
    const { Menu, rows } = functionsFrom(new URL("./menu.js", import.meta.url), {
      ops: { base: path => path, under: (root, path) => `${root}/${path}`, request: request => requests.push(request.op) }, external: { choices: () => [] },
      props: () => ({ overlay: "o1", refocus, menu }), theme: () => ({}), closeOverlay: id => closed.push(id),
      ScrollHandle: { new: () => ({}) }, div: () => element, v_flex: () => element, h_flex: () => element, svg: () => element,
    }, ["Menu", "rows"]);
    const opened = new Menu();
    opened.init({ focus_handle: () => ({ focus() {} }), spawn() {} });
    opened.render();
    const cx = { notify() {}, stop_propagation() {}, timer: { after: (_ms, run) => timers.push(run) } };
    const choose = label => {
      opened.at = Array.from(rows(menu)).filter(row => row.act).findIndex(row => row.label === label);
      handlers.key({ key: "enter" }, cx);
    };
    return { opened, closed, requests, choose, beside: () => handlers.beside({}, cx), later: () => timers.splice(0).forEach(run => run()) };
  };
  // Escape and Cmd+W: Herdr closes the menu, which does not hear of it.
  assert.equal(open(true).opened.back, true);
  // A click beside it closes it at once.
  const clicked = open(true);
  clicked.beside();
  assert.deepEqual([clicked.opened.back, clicked.closed], [false, []]);
  // Still there a step later: the click was for a notification above it.
  clicked.later();
  assert.equal(clicked.opened.back, true);
  for (const [label, op, back] of [["Replace", "replace", true], ["Dismiss", "dismiss", true], ["Open in File Editor", "open", false]]) {
    const menu = open(true);
    menu.choose(label);
    assert.deepEqual([menu.opened.back, menu.closed, menu.requests], [back, ["o1"], [op]]);
  }
});

test("Enter and Escape still held from the menu do nothing in the list", () => {
  const did = [], panel = view(main, { ops: { base: path => path } });
  let stopped = 0;
  const match = { id: "1" };
  Object.assign(panel, { result: { files: [{ path: "a.js", matches: [match] }] }, folded: new Set(), cursor: "1",
    handle: { is_focused: () => true }, open: (_file, m) => did.push(m.id), leave: () => did.push("left") });
  const key = (key, is_held) => panel.key({ key, is_held, modifiers: {} }, { notify() {}, stop_propagation() { stopped++; } });
  key("enter", true);
  key("escape", true);
  assert.deepEqual([did, stopped], [[], 2]);
  key("enter", false);
  key("escape", false);
  assert.deepEqual(did, ["1", "left"]);
});

test("`pane.go` gives the keyboard to the list, or to the query when nothing is listed, but not after a menu that gave it away", async () => {
  let now = 1000000, at = null, rows = [{ key: "1" }];
  // One module for the panel and its menu, as in Herdr: they share what it holds.
  const { ProjectSearch } = functionsFrom(main, { View: class {}, run() {}, Date: { now: () => now } }, ["ProjectSearch"]);
  const panel = Object.assign(new ProjectSearch(), { handle: { focus() { at = "list"; } }, query: { focus() { at = "query"; } }, rows: () => rows, show() {}, cursor: null });
  const takes = () => { at = null; panel.command("focus", {}); return at; };
  const closes = async (back, refocus) => { await Object.assign(new ProjectSearch(), { refocus, other: { back } }).close(); };
  assert.equal(takes(), "list");
  rows = [];
  assert.equal(takes(), "query");
  // Also after a right-click: the settings, or the editor, have the keyboard.
  for (const refocus of [true, false]) {
    await closes(false, refocus);
    assert.deepEqual([takes(), takes()], [null, "query"]);
  }
  await closes(false, true);
  now += 600;
  assert.equal(takes(), "query");
  await closes(true, true);
  assert.equal(takes(), "query");
});

test("the copy that only listens sends the keyboard back up when `pane.go` comes to it", async () => {
  const commands = [], asked = [];
  const names = ["focus", "list", "replace-all"];
  const copy = view(main, {
    props: () => ({ keys: true, show: {} }), fieldKeys: { bind() {} }, checking: () => false, shared: () => null,
    run: (name, args) => commands.push([name, args?.direction]),
    nextCommand: () => (names.length ? Promise.resolve(names.shift()) : new Promise(() => asked.push(1))),
  });
  copy.init({}, { spawn: body => { body({}); } });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual([commands, asked.length], [[["pane.go", "up"]], 1]);
});

test("the key for Replace all asks from the list and the fields, and from nowhere else", () => {
  const overlays = [];
  const panel = view(main, { openOverlay: overlay => overlays.push(overlay), notify() {} });
  let held = false;
  Object.assign(panel, { panelId: "A", field: null, handle: { is_focused: () => held }, canReplace: () => true,
    result: { root: "/work", on: null, revision: 1, o: { query: "a", to: "b" }, files: [{ path: "a.js", matches: [{ id: "1", start: 0, to: "b" }] }] } });
  const key = () => { panel.command("replace-all", {}); return overlays.splice(0).map(o => [o.props.confirm.request.op, o.props.refocus]); };
  // The question is another copy of this mod: the key counts in it too, and must not ask again.
  assert.deepEqual(key(), []);
  held = true;
  assert.deepEqual(key(), [["replace-all", true]]);
  held = false;
  panel.field = "to";
  assert.deepEqual(key(), [["replace-all", true]]);
  panel.canReplace = () => false;
  assert.deepEqual(key(), []);
  // The button, pressed with the pointer, takes the keyboard from nobody and gives it to nobody.
  panel.canReplace = () => true;
  panel.askAll();
  assert.equal(overlays[0].props.refocus, false);
});

test("Escape gives the keyboard to the editor's pane, then to its text", () => {
  const commands = [];
  const panel = view(main, { focused: () => ({ pane: "p" }), panes: () => [{ pane: "p", mod: "file-editor" }], run: name => commands.push(name) });
  Object.assign(panel, { field: null });
  panel.leave();
  assert.deepEqual(commands, ["pane.focus", "file-editor.focus"]);
});

test("the button's tooltip has the key of Replace all, from a section that counts in the panel", () => {
  let bound = [];
  const { replaceKey } = functionsFrom(main, { View: class {}, keys: () => bound, shared: () => "mine", window: () => null, formatShortcut: keys => keys }, ["replaceKey"]);
  assert.equal(replaceKey(), "");
  bound = [{ section: "terminal", action: "project-search.replace-all", keys: "f1" }, { section: "layout:other", action: "project-search.replace-all", keys: "f2" }];
  assert.equal(replaceKey(), "");
  for (const [section, keys] of [["global", "f3"], ["layout:mine", "f4"], ["mod:project-search > Input", "f5"], ["mod:project-search", "f6"]]) {
    bound.push({ section, action: "project-search.replace-all", keys });
    assert.equal(replaceKey(), keys);
  }
});

test("in the layout the hidden copy is 0 px wide and 0 px tall, so that `pane.go` never picks it", () => {
  const layout = JSON.parse(readFileSync(new URL("../../../../layouts/herdr-powertools.json", import.meta.url), "utf8"));
  const parents = (node, id, above = []) => (node.id === id ? [node, ...above] : (node.children ?? []).map(child => parents(child, id, [node, ...above])).find(Boolean));
  const [block, row, work] = parents(layout, "search-keys");
  assert.equal(block.content.props.keys, true);
  assert.deepEqual([work.type, row.type, block.size, row.size], ["column", "row", { px: 0 }, { px: 0 }]);
  // Nothing around it is hidden: it has to hear its commands while the panel is.
  assert.ok(parents(layout, "search-keys").every(node => !node.hidden));
});
