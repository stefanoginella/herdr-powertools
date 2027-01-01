// node --test packages/git-panel/mods/git-panel/rows.test.mjs
// The keyboard in the panel's lists: the graph, the Refs view and the files of the lower half.
import test from "node:test";
import assert from "node:assert/strict";
import { functionsFrom, view, events } from "../../../../docs/tests/mod-view.mjs";
import { Rows } from "./rows.js";
import * as git from "./git.js";
import * as refs from "./refs.js";

const main = new URL("./main.js", import.meta.url);
const sha = (n) => String(n).padStart(40, "0");
const key = (name, more = {}) => ({ key: name, modifiers: {}, ...more });
// A focus handle and a scroll area that say what was asked of them.
const handle = (on = false) => ({ on, is_focused() { return this.on; }, focus() { this.on = true; } });
const area = () => ({ asked: [], scroll_to_item(i) { this.asked.push(i); }, viewport_size: () => ({ width: 0, height: 0 }) });

// One draw of a list: a row for each ID, which says when it is clicked.
function draw(list, ids, { marked = [], name = "list", at = (list.draw < 0 ? 1 : list.draw + 1), pressed = false, back = false } = {}) {
  const clicked = [];
  list.begin(name, ids, marked, back);
  const lit = ids.filter((id) => list.lit(id));
  const clicks = ids.map((id, i) => list.add({ id, child: i + 1, click: () => clicked.push(id) }));
  list.end(at, pressed);
  return { lit, clicks, clicked };
}

test("the row of the keyboard is marked while the list has it, and what is open while it has not", () => {
  const keys = handle(), list = new Rows(keys, area());
  assert.deepEqual(draw(list, ["a", "b", "c"], { marked: ["b"] }).lit, ["b"]);
  // The keyboard comes: it starts on the row that was marked, and only its own row is marked then.
  keys.on = true;
  assert.deepEqual(draw(list, ["a", "b", "c"], { marked: ["b"] }).lit, ["b"]);
  list.key(key("down"));
  assert.deepEqual(draw(list, ["a", "b", "c"], { marked: ["b"] }).lit, ["c"]);
  // It leaves, and comes back to what is open.
  keys.on = false;
  assert.deepEqual(draw(list, ["a", "b", "c"], { marked: ["b"] }).lit, ["b"]);
  keys.on = true;
  assert.deepEqual(draw(list, ["a", "b", "c"], { marked: ["b"] }).lit, ["b"]);
});

test("with nothing open the keyboard starts on the first row, and stops at both ends", () => {
  const list = new Rows(handle(true), area());
  assert.deepEqual(draw(list, ["a", "b"]).lit, ["a"]);
  list.key(key("up"));
  assert.equal(list.at.id, "a");
  list.key(key("down")); list.key(key("down"));
  assert.equal(list.at.id, "b");
  // The next row is brought in sight by its place in the element that scrolls.
  assert.equal(list.scroll.asked.at(-1), 2);
});

test("a list read again keeps the keyboard on its row, and on the row's place when the row is gone", () => {
  const list = new Rows(handle(true), area());
  draw(list, ["a", "b", "c"]);
  list.key(key("down"));
  assert.deepEqual(draw(list, ["new", "a", "b", "c"]).lit, ["b"]);
  assert.deepEqual(draw(list, ["new", "a", "c"]).lit, ["c"]);
  assert.deepEqual(draw(list, ["new"]).lit, ["new"]);
  assert.deepEqual(draw(list, []).lit, []);
  assert.equal(list.key(key("down")), false);
  // Another list in the same place starts anew.
  draw(list, ["a", "b", "c"]); list.key(key("down"));
  assert.deepEqual(draw(list, ["a", "b", "c"], { name: "another" }).lit, ["a"]);
});

test("the row is brought in sight when the keyboard comes by a key, and nothing scrolls under a press", () => {
  const keys = handle(), list = new Rows(keys, area()), ids = ["a", "b", "c"];
  draw(list, ids, { marked: ["c"] });
  // A list that was not drawn the last time starts at its top.
  assert.deepEqual(list.scroll.asked, [0]);
  draw(list, ids, { marked: ["c"] });
  keys.on = true;
  draw(list, ids, { marked: ["c"], pressed: true });
  assert.deepEqual(list.scroll.asked, [0]);
  keys.on = false; draw(list, ids, { marked: ["c"] });
  keys.on = true; draw(list, ids, { marked: ["c"] });
  assert.deepEqual(list.scroll.asked, [0, 3]);
  draw(list, ids, { marked: ["c"] });
  assert.deepEqual(list.scroll.asked, [0, 3]);
  draw(list, ids, { at: list.draw + 2 });
  assert.deepEqual(list.scroll.asked, [0, 3, 0, 3]);
});

test("a list that was scrolled stays where it is when the keyboard comes back after a menu", () => {
  const keys = handle(true), list = new Rows(keys, area()), ids = ["a", "b", "c"];
  const away = (o) => { keys.on = false; draw(list, ids, o); keys.on = true; };
  draw(list, ids, { marked: ["b"] }); draw(list, ids, { marked: ["b"] });
  list.scroll.asked.length = 0;
  away({ marked: ["b"] });
  assert.deepEqual([draw(list, ids, { marked: ["b"], back: true }).lit, list.scroll.asked], [["b"], []]);
  // Also when it was on another row than the marked one.
  list.go(0); draw(list, ids, { marked: ["b"] }); list.scroll.asked.length = 0;
  away({ marked: ["b"] });
  assert.deepEqual([draw(list, ids, { marked: ["b"], back: true }).lit, list.scroll.asked], [["a"], []]);
  assert.deepEqual([draw(list, ids, { marked: ["b"] }).lit, list.scroll.asked], [["a"], []]);
  // That row is gone: the marked one.
  away({ marked: ["b"] });
  assert.deepEqual([draw(list, ["b", "c"], { marked: ["b"], back: true }).lit, list.scroll.asked], [["b"], [1]]);
  // Another row is marked now: the diff pane went to another file meanwhile.
  away({ marked: ["c"] });
  list.scroll.asked.length = 0;
  assert.deepEqual([draw(list, ids, { marked: ["c"], back: true }).lit, list.scroll.asked], [["c"], [3]]);
  // It came by a key.
  away({ marked: ["c"] });
  draw(list, ids, { marked: ["c"] });
  assert.deepEqual(list.scroll.asked, [3, 3]);
});

test("Enter clicks once a press, and a click takes the keyboard's row with it", () => {
  const list = new Rows(handle(true), area()), { clicks, clicked } = draw(list, ["a", "b", "c"]);
  assert.equal(list.key(key("enter")), true);
  assert.equal(list.key(key("enter", { is_held: true })), true);
  assert.deepEqual(clicked, ["a"]);
  clicks[2]();
  assert.deepEqual([clicked, list.at.id], [["a", "c"], "c"]);
  // A list with no headings leaves Left and Right alone.
  assert.equal(list.key(key("left")), false);
  assert.equal(list.key(key("right")), false);
});

test("Left and Right fold and unfold a heading, and Left on a row goes to its heading", () => {
  const list = new Rows(handle(true), area()), opened = [];
  const make = (open, foldable = true) => {
    list.begin("refs", open ? ["head", "row"] : ["head"], []);
    list.add({ id: "head", child: 0, open, fold: foldable ? () => opened.push(!open) : undefined });
    if (open) list.add({ id: "row", child: 1, head: 0, click() {} });
    list.end(list.draw + 1, false);
  };
  make(true);
  list.key(key("right")); assert.deepEqual(opened, []);
  list.key(key("left")); assert.deepEqual(opened, [false]);
  make(false);
  list.key(key("left")); assert.deepEqual(opened, [false]);
  list.key(key("right")); assert.deepEqual(opened, [false, true]);
  make(true);
  list.key(key("enter")); assert.deepEqual(opened, [false, true, false]);
  list.key(key("down")); list.key(key("left"));
  assert.equal(list.at.id, "head");
  // A filter holds every section open.
  make(true, false);
  for (const name of ["enter", "left", "right"]) assert.equal(list.key(key(name)), true);
  assert.equal(opened.length, 3);
});

// Elements that keep their ID, their background and their handlers, by ID.
function canvas() {
  const drawn = new Map(), colors = new Proxy({}, { get: (_, name) => name });
  const element = () => {
    const node = {};
    const el = new Proxy({}, { get: (_, method) => (...args) => {
      if (method === "when") { if (args[0]) args[1](el); }
      else if (method === "id") drawn.set(node.id = args[0], node);
      else if (["bg", "tooltip", "on_click", "on_key_down", "on_mouse_down_out", "on_key_up", "track_focus", "label"].includes(method)) node[method] = args[0];
      return el;
    } });
    return el;
  };
  const stops = [];
  const C = new Proxy({}, { get: (_, kind) => (...args) => {
    if (kind === "listStop") { stops.push(args[0]); return args[0]; }
    const el = element();
    if (kind === "heading") el.id(args[1]).on_click(args[4]?.fold);
    if (kind === "button") el.id(args[1]).label(args[2]);
    return el;
  } });
  return { drawn, colors, stops, host: { div: element, h_flex: element, v_flex: element, svg: element, settings: () => ({}), theme: () => colors,
    Scrollbar: { vertical: element }, v_virtual_list: element, Textarea: { new: element }, app: () => ({ platform: "macos", active: true }), C, git, Rows, sections: refs.sections, isFolded: refs.isFolded } };
}

// The panel as it stands after reading a repository with `commits`, the first one HEAD's.
function panel(host = {}, more = {}) {
  const ran = [], { cx } = events(), kit = canvas();
  const p = view(main, { ...kit.host, run: (name, args) => ran.push([name, args?.pane ?? null]), focused: () => ({ tab: "tab", pane: "pane" }),
    panes: () => [{ tab: "tab", pane: "pane" }], shared: () => null, setShared() {}, ...host });
  const commits = [{ sha: "WORK" }, ...[1, 2, 3].map((n) => ({ sha: sha(n), parents: [], subject: `Commit ${n}`, author: "Ada" }))];
  const upper = handle(), files = handle();
  Object.assign(p, { root: "/repo", on: null, view: "graph", commits, index: new Map(commits.map((c, i) => [c.sha, i])), details: new Map(), tasks: [], stats: { staged: {}, unstaged: {} },
    status: { branch: "main", oid: sha(1), staged: [{ path: "a", mark: "M" }], unstaged: [{ path: "a", mark: "M" }, { path: "b", mark: "A", untracked: true }] },
    heads: [], remotes: [], tags: [], stashes: [], remoteNames: [], merged: new Map(), folded: {}, all: {}, query: "", hub: null, sel: { kind: "work" }, message: "", drafts: new Map(),
    handle: upper, filesHandle: files, scroll: area(), limit: 1000, paged: 1000, more: false, draws: 1, pressed: 0, pending: {}, finder: kit.host.div, writerButton: kit.host.div,
    lists: { refs: new Rows(upper, area()), work: new Rows(files, area()), changed: new Rows(files, area()) }, ...more });
  const loaded = [];
  p.load = (commit) => loaded.push(commit);
  return { p, cx: { ...cx, stop_propagation() {} }, ran, loaded, upper, files, ...kit };
}

test("Up and Down in the graph select the next commit, as a click does", () => {
  const { p, cx, loaded, upper } = panel();
  assert.equal(p.listKey(key("down"), cx), false, "the keyboard is elsewhere");
  upper.on = true;
  assert.equal(p.listKey(key("down"), cx), true);
  assert.deepEqual({ ...p.sel }, { kind: "commit", sha: sha(1) });
  assert.deepEqual(loaded, [sha(1)]);
  assert.equal(p.scroll.asked.at(-1), 1);
  p.listKey(key("up"), cx); p.listKey(key("up"), cx);
  assert.deepEqual({ ...p.sel }, { kind: "work" });
  // From the second of two compared commits, and back to one.
  p.sel = { kind: "commit", sha: sha(1), other: sha(2) };
  p.listKey(key("down"), cx);
  assert.deepEqual({ ...p.sel }, { kind: "commit", sha: sha(3) });
  p.listKey(key("down"), cx);
  assert.deepEqual({ ...p.sel }, { kind: "commit", sha: sha(3) });
  // A shortcut of the app, and a key the graph has no use for.
  assert.equal(p.listKey(key("up", { modifiers: { platform: true } }), cx), false);
  assert.equal(p.listKey(key("left"), cx), false);
  // With a stash selected, no row of the graph is: the first one.
  p.sel = { kind: "stash", sha: sha(9) };
  p.listKey(key("down"), cx);
  assert.deepEqual({ ...p.sel }, { kind: "work" });
});

test("while the key is held only the commit it stays on is read, and the end of the list brings the next page", async () => {
  const { p, cx, loaded, upper } = panel();
  upper.on = true;
  p.listKey(key("down"), cx);
  p.listKey(key("down", { is_held: true }), cx);
  p.listKey(key("down", { is_held: true }), cx);
  assert.deepEqual([p.sel.sha, loaded], [sha(3), [sha(1)]]);
  await new Promise((done) => setTimeout(done, 250));
  assert.deepEqual(loaded, [sha(1), sha(3)]);
  let pages = 0;
  p.loadMore = () => pages++;
  p.listKey(key("up"), cx);
  assert.equal(pages, 1);
  // Far from the end nothing more is read.
  p.commits = Array.from({ length: 200 }, (_, i) => ({ sha: sha(i + 1) }));
  p.index = new Map(p.commits.map((c, i) => [c.sha, i]));
  p.listKey(key("up"), cx);
  assert.equal(pages, 1);
});

test("the command `focus` gives the panel the keyboard, but not while a dialog of its own has it", async () => {
  let own = null, arrive, taken = 0;
  class Other { init() {} }
  const field = { on() {}, set_auto_grow() {}, value: () => "", set_value() {} };
  // The panel, its menu and its dialogs are copies of one mod, and share its module.
  const { GitPanel } = functionsFrom(main, { View: class {}, Menu: Other, Confirm: Other, Failure: class extends Other {}, Naming: Other, BranchPicker: Other, Rows, props: () => own,
    checking: () => false, keys: () => [], app: () => null, C: { hasKeyboard: () => false }, git: { parseStatus: () => ({}) }, write: { kept: () => ({}), available: async () => [] },
    localStorage: { getItem: () => null, setItem() {} }, nextCommand: () => new Promise((done) => { arrive = done; }), ScrollHandle: { new: area }, VirtualListScrollHandle: { new: area },
    TextareaState: { new: () => field }, InputState: { new: () => field } }, ["GitPanel"]);
  const { cx } = events(), wait = (ms = 0) => new Promise((done) => setTimeout(done, ms));
  Object.assign(cx, { focus_handle: () => ({ focus() { taken++; }, is_focused: () => false }), bind_keys() {} });
  cx.timer.every = () => {};
  const open = (props) => { own = props; const copy = new GitPanel(); copy.init(props, cx); own = null; return copy; };
  const focus = async () => { taken = 0; arrive("focus"); await wait(); return taken; };
  open(null);
  assert.equal(await focus(), 1);
  // A menu's choice opens a question: Herdr says `focus` for the menu that closed.
  const menu = open({ menu: {} });
  menu.close();
  const question = open({ confirm: {} });
  assert.equal(await focus(), 0);
  question.close();
  assert.equal(await focus(), 1);
  // The failed run's window stays open. It keeps the keyboard only as it opens.
  open({ failure: {} });
  assert.equal(await focus(), 0);
  await wait(550);
  assert.equal(await focus(), 1);
});

test("Escape gives the keyboard back to the pane, and tells a pane of ours to take it", () => {
  for (const [mod, told] of [[undefined, []], ["git-diff", [["git-diff.focus", null]]], ["file-editor", [["file-editor.focus", null]]],
    ["database-explorer", [["database-explorer.focus-pane", null]]], ["another", []]]) {
    const { p, cx, ran } = panel({ panes: () => [{ tab: "tab", pane: "pane", mod }] });
    // Not with the Escape that closed a dialog or left a field, still held down.
    assert.equal(p.listKey(key("escape", { is_held: true }), cx), true);
    assert.deepEqual(ran, []);
    // Also from a button of the panel: the list does not have the keyboard then.
    assert.equal(p.listKey(key("escape"), cx), true);
    assert.deepEqual(ran, [["pane.focus", "pane"], ...told]);
  }
});

test("the file that the diff pane shows is marked in the list it is from, and in no other", () => {
  const shown = (value, more = {}) => {
    const { p, colors, drawn } = panel({ shared: (name) => (name === "git-diff.shown" ? { tab: { root: "/repo", on: null, group: "unstaged", path: "a", source: "work", ...value } } : null),
      panes: () => [{ tab: "tab", pane: "diff", mod: "git-diff" }], ...more });
    p.work(colors);
    return [...drawn].filter(([, node]) => node.bg === "selected").map(([id]) => id);
  };
  assert.deepEqual(shown({}), ["git-w-unstaged-0"]);
  assert.deepEqual(shown({ group: "staged" }), ["git-w-staged-0"]);
  assert.deepEqual(shown({ source: sha(1), group: "files" }), []);
  assert.deepEqual(shown({ root: "/another" }), []);
  assert.deepEqual(shown({ on: "server" }), []);
  assert.deepEqual(shown({}, { panes: () => [] }), [], "a pane that is gone");
  assert.deepEqual(shown({}, { focused: () => ({ tab: "another" }) }), []);

  // A commit's files, and a comparison's: named as the panel names what it read.
  for (const name of [sha(1), `${sha(2)}..${sha(1)}`]) {
    const { p, colors, drawn, host } = panel({ shared: () => ({ tab: { root: "/repo", on: null, group: "files", path: "b", source: name } }), panes: () => [{ tab: "tab", mod: "git-diff" }] });
    p.details.set(name, { files: [{ path: "a", mark: "M" }, { path: "b", mark: "M" }] });
    p.changed(colors, name, host.div);
    assert.deepEqual([drawn.get("git-c-0").bg, drawn.get("git-c-1").bg], [undefined, "selected"]);
    p.changed(colors, sha(5), host.div);
  }
});

test("Up, Down and Enter go through the files of the lower half, and Tab stops there while there are any", () => {
  const { p, cx, colors, drawn, stops, files, upper } = panel(), opened = [];
  p.show = (path, group) => opened.push([path, group]);
  let area;
  p.closeFiles = ((close) => (keys, id, el) => {
    const node = { id: () => node, on_mouse_down: () => node, track_focus: (h) => { node.handle = h; return node; }, on_key_down: (f) => { node.press = f; return node; } };
    area = close.call(p, keys, id, node);
    return el;
  })(p.closeFiles);
  p.work(colors);
  assert.deepEqual([area.handle, stops], [files, [files]]);
  const press = (name, more) => { area.press(key(name, more), cx); p.draws++; p.work(colors); };
  press("down");
  assert.equal(drawn.get("git-w-unstaged-0").bg, undefined, "the keyboard is elsewhere");
  files.on = true; upper.on = false;
  p.work(colors);
  assert.equal(drawn.get("git-w-staged-0").bg, "selected");
  press("down");
  // The heading of the second list is between the two rows, and is no stop.
  assert.equal(drawn.get("git-w-unstaged-0").bg, "selected");
  assert.equal(p.lists.work.scroll.asked.at(-1), 3);
  press("enter");
  assert.deepEqual(opened, [["a", "unstaged"]]);
  // In the first moment of the lower half Enter opens nothing, as a click there.
  p.shifted = Date.now();
  press("enter");
  assert.equal(opened.length, 1);

  stops.length = 0; area = null;
  Object.assign(p.status, { staged: [], unstaged: [] });
  p.work(colors);
  assert.deepEqual([stops, area.handle], [[], undefined]);
});

test("the elements around the lists have a name of their own, with files and without", () => {
  // Without one Herdr names an element with handlers by its number, and a click under way is lost when
  // the files of the lower half arrive.
  const { p, colors, drawn, host } = panel();
  p.graph(colors);
  assert.ok(drawn.has("git-graph"));
  p.work(colors);
  assert.equal(drawn.get("git-work-files").track_focus, p.filesHandle);
  p.changed(colors, sha(1), host.div);
  assert.ok(drawn.has("git-changed-files"), "while they are read");
  assert.equal(drawn.get("git-changed-files").track_focus, undefined);
  p.details.set(sha(1), { files: [{ path: "a", mark: "M" }] });
  p.changed(colors, sha(1), host.div);
  assert.equal(drawn.get("git-changed-files").track_focus, p.filesHandle);
});

test("after a menu closed the graph stays where it was scrolled to, and after pane.go it shows the selected commit", () => {
  let active = true, reads = 0;
  const { p, cx, colors, upper } = panel({ app: () => ({ platform: "macos", active }) }, { gaveKeys: true, sel: { kind: "commit", sha: sha(3) }, writers: new Map(), last: Date.now(), cost: 0, hubAt: Date.now(), stale: false });
  const drawGraph = () => { p.scroll.asked.length = 0; p.graph(colors); p.back = false; return p.scroll.asked; };
  Object.assign(p, { shows: () => true, nearEnd: () => false, peek() {}, refresh() { reads++; } });
  drawGraph();
  p.tick(cx);
  p.takeKeys();
  assert.deepEqual(drawGraph(), [3], "pane.go");
  // The wheel, then the menu of another commit: it has the keyboard, and gives it back.
  upper.on = false; drawGraph();
  p.takeKeys();
  assert.deepEqual(drawGraph(), []);
  // Escape gave the keyboard back to the pane, and pane.go comes again.
  p.leave(); upper.on = false; drawGraph();
  p.tick(cx);
  assert.equal(reads, 0, "to give the keyboard away is no reason to read the repository");
  p.takeKeys();
  assert.deepEqual(drawGraph(), [3]);
  // Herdr was in the background, and a menu closes before the next tick: that tick still reads at once.
  active = false; p.tick(cx);
  active = true; p.takeKeys(); p.tick(cx);
  assert.equal(reads, 1);
  // By Tab or Escape from a field, too.
  upper.on = false; drawGraph(); upper.on = true;
  assert.deepEqual(drawGraph(), [3]);
});

test("Show in graph puts the commit in the middle, also while the panel has the keyboard", () => {
  const { p, colors, upper } = panel({}, { view: "refs", graphKeys: false });
  const asked = [];
  p.scroll.scroll_to_item = (i, how) => asked.push([i, how]);
  upper.on = true;
  p.go(sha(2), true);
  p.graph(colors);
  assert.deepEqual(asked, [[2, "center"]]);
  // A branch clicked in Refs, and the graph shown later.
  p.view = "refs"; p.graphKeys = false; asked.length = 0;
  p.go(sha(1));
  p.view = "graph";
  p.graph(colors); p.graph(colors);
  assert.deepEqual(asked, [[1, "center"]]);
  // The next time the keyboard comes, the row is brought in sight again.
  p.graphKeys = false;
  p.graph(colors);
  assert.deepEqual(asked.at(-1), [1, undefined]);
});

test("the keyboard comes back to the list that had it, and to the upper one when the files are gone", () => {
  const { p, colors, drawn, host, upper, files } = panel({}, { gaveKeys: true });
  let presses;
  const element = host.div;
  p.closeFiles = ((close) => (keys, id, el) => {
    presses = {};
    const node = { id: () => node, track_focus: () => node, on_key_down: () => node, on_mouse_down: (button, f) => { presses[button] = f; return node; } };
    close.call(p, keys, id, node);
    return element();
  })(p.closeFiles);
  const drawAll = () => { p.filesDrawn = false; p.work(colors); };
  const back = () => { upper.on = files.on = false; p.takeKeys(); return files.on ? "files" : upper.on ? "upper" : null; };
  drawAll();
  assert.equal(back(), "upper");
  // The right button on a file, then its menu closes. The panel hears each press after the list.
  presses.right(); p.press();
  assert.equal(back(), "files");
  // On a commit.
  p.press();
  assert.equal(back(), "upper");
  presses.left(); p.press();
  Object.assign(p.status, { staged: [], unstaged: [] });
  drawAll();
  assert.equal(back(), "upper", "nothing is left to stage");
});

test("a file opened from the panel gives the diff pane the keyboard, also when it was the focused pane already", () => {
  const { p, ran } = panel({ panes: () => [{ tab: "tab", pane: "pane", mod: "git-diff" }] });
  p.show("a", "staged");
  assert.deepEqual(ran, [["pane.focus", "pane"], ["git-diff.focus", null]]);
});

test("in Refs the keys go through headings and rows, and Enter is a click that never switches", () => {
  const branch = (name, n) => ({ name, sha: sha(n), time: 9 - n, subject: "", upstream: null });
  const { p, cx, colors, drawn, upper } = panel({}, { view: "refs", listed: "repo", heads: [branch("main", 1), branch("side", 2)],
    stashes: [{ sha: sha(7), ref: "stash@{0}", subject: "On main: try it", time: 1 }] });
  p.ask = () => assert.fail("nothing is asked of git");
  const lit = () => { p.draws++; drawn.clear(); p.refs(colors); return [...drawn].filter(([, node]) => node.bg === "selected").map(([id]) => id); };
  // Without the keyboard, the branch of the selected commit.
  p.sel = { kind: "commit", sha: sha(1) };
  assert.deepEqual(lit(), ["git-h-main"]);
  upper.on = true;
  assert.deepEqual(lit(), ["git-h-main"]);
  p.listKey(key("down"), cx);
  assert.deepEqual([lit(), p.sel.sha], [["git-h-side"], sha(1)], "the arrow only moves");
  p.listKey(key("enter"), cx);
  assert.deepEqual([lit(), p.sel.sha], [["git-h-side"], sha(2)]);
  p.listKey(key("down"), cx);
  assert.deepEqual(lit(), ["git-sec-stashes"]);
  p.listKey(key("left"), cx);
  assert.equal(p.folded.stashes, true);
  assert.deepEqual([lit(), drawn.has(`git-s-${sha(7)}`)], [["git-sec-stashes"], false]);
  p.listKey(key("right"), cx); lit();
  // A stash shows its files on Enter, and puts them away on the next one.
  p.listKey(key("down"), cx); lit();
  p.listKey(key("enter"), cx); lit();
  assert.deepEqual({ ...p.sel }, { kind: "stash", sha: sha(7) });
  p.listKey(key("enter"), cx);
  assert.equal(p.sel.kind, "work");
  // A click takes the keyboard's row with it, the heading too.
  lit();
  drawn.get("git-h-main").on_click({ click_count: 1 }, cx);
  assert.deepEqual(lit(), ["git-h-main"]);
});

test("a row's own keys act once a press, on the row brought in sight, and a heading has none", () => {
  const list = new Rows(handle(true), area()), did = [];
  list.begin("list", ["head", "a", "b"], []);
  list.add({ id: "head", child: 0, open: true });
  for (const [i, id] of ["a", "b"].entries()) list.add({ id, child: i + 1, head: 0, click() {}, acts: { m: () => did.push(`menu ${id}`), ...(id === "b" && { space: () => did.push("stage b") }) } });
  list.end(1, false);
  assert.equal(list.key(key("m")), false);
  list.key(key("down"));
  list.scroll.asked.length = 0;
  assert.equal(list.key(key("m")), true);
  assert.equal(list.key(key("m", { is_held: true })), true);
  assert.deepEqual([did, list.scroll.asked], [["menu a"], [1, 1]]);
  assert.equal(list.key(key("space")), false, "this row has no such key");
  list.key(key("down")); list.key(key("space"));
  assert.deepEqual(did, ["menu a", "stage b"]);
});

test("M opens the menu that a right-click on the keyboard's row opens", () => {
  const { p, cx, colors, upper, files } = panel({}, { pills: new Map([[sha(2), [{ kind: "head", name: "side" }, { kind: "tag", name: "v1" }]]]) }), menus = [];
  p.menu = (m, refocus) => menus.push([m.kind, m.sha ?? m.path ?? m.name ?? null, Boolean(refocus)]);
  assert.equal(p.listKey(key("m"), cx), false, "the keyboard is elsewhere");
  upper.on = true;
  p.listKey(key("m"), cx); p.listKey(key("m", { is_held: true }), cx);
  assert.equal(p.listKey(key("m", { modifiers: { platform: true } }), cx), false, "a shortcut of the app");
  assert.deepEqual(menus, [["work", null, true]]);
  // Of two compared commits, the one that was added: its menu can compare the two.
  let menu;
  p.menu = (m) => { menu = m; };
  p.sel = { kind: "commit", sha: sha(1), other: sha(2) };
  p.listKey(key("m"), cx);
  assert.deepEqual([menu.kind, menu.sha, menu.selected, Array.from(menu.branches)], ["commit", sha(2), sha(1), ["side"]]);
  assert.equal(p.scroll.asked.at(-1), 2);
  // A stash is no row of the graph.
  p.sel = { kind: "stash", sha: sha(9) };
  assert.equal(p.listKey(key("m"), cx), false);

  // The files of the lower half, of what is not committed and of a commit.
  menus.length = 0;
  p.menu = (m, refocus) => menus.push([m.path, m.staged, m.work, m.untracked, Boolean(refocus)]);
  p.closeFiles = (keys, _id, el) => { keys.end(p.draws++, false); return el; };
  files.on = true;
  p.work(colors);
  for (const name of ["m", "down", "m", "down", "m"]) p.lists.work.key(key(name), cx);
  p.details.set(sha(1), { files: [{ path: "kept", mark: "A", untracked: true }] });
  p.changed(colors, sha(1), () => null);
  p.lists.changed.key(key("m"), cx);
  assert.equal(p.lists.changed.key(key("space"), cx), false);
  assert.deepEqual(menus, [["a", true, true, false, true], ["a", false, true, false, true], ["b", false, true, true, true], ["kept", false, false, true, true]]);
});

test("Space stages or unstages the file of the keyboard's row, as its button does", () => {
  const { p, cx, colors, files } = panel(), asked = [];
  p.ask = (r) => asked.push([r.op, ...r.paths]);
  p.closeFiles = (keys, _id, el) => { keys.end(p.draws++, false); return el; };
  p.status.unstaged.push({ path: "c", mark: "!" });
  files.on = true;
  p.work(colors);
  const list = p.lists.work;
  list.key(key("space"), cx); list.key(key("space", { is_held: true }), cx);
  list.key(key("down"), cx); list.key(key("space"), cx);
  assert.deepEqual(asked, [["unstage", "a"], ["stage", "a"]]);
  // Not while a request runs, as the button.
  p.busy = "stage";
  list.key(key("space"), cx);
  p.busy = null;
  // A file in conflict has no button.
  list.key(key("down"), cx); list.key(key("down"), cx);
  assert.equal(list.key(key("space"), cx), false);
  assert.equal(asked.length, 2);
});

test("in Refs S switches to a branch, A applies a stash and M opens the menu", () => {
  const branch = (name, n, more) => ({ name, sha: sha(n), time: 9 - n, subject: "", upstream: null, ...more });
  const remote = (name, n) => ({ name: `origin/${name}`, remote: "origin", branch: name, sha: sha(n), time: 1, subject: "" });
  const { p, cx, colors, upper } = panel({}, { view: "refs", listed: "repo", remoteNames: ["origin"], folded: { "remote:origin": false },
    heads: [branch("main", 1, { upstream: "origin/main" }), branch("side", 2), branch("open", 3, { checkedOut: true })],
    remotes: [remote("main", 1), remote("topic", 4)], stashes: [{ sha: sha(7), ref: "stash@{0}", subject: "On main: try it", time: 1 }] });
  const asked = [], menus = [];
  p.ask = (r) => asked.push([r.op, r.branch ?? r.row?.ref ?? r.ref]);
  p.menu = (m, refocus) => menus.push([m.kind, m.name ?? m.ref, refocus]);
  upper.on = true;
  const press = (id, name) => { p.draws++; p.refs(colors); p.lists.refs.at = { id, i: p.lists.refs.rows.findIndex((row) => row.id === id) }; return p.listKey(key(name), cx); };
  const ids = () => { p.refs(colors); return p.lists.refs.rows.map((row) => row.id); };
  assert.ok(ids().includes("git-r-origin/topic"), String(ids()));
  assert.equal(press("git-h-main", "s"), false, "the branch it is on");
  for (const id of ["git-h-side", "git-h-open", "git-r-origin/topic", "git-r-origin/main"]) press(id, "s");
  press(`git-s-${sha(7)}`, "a");
  assert.equal(press("git-h-side", "a"), false);
  assert.deepEqual(asked, [["switch", "side"], ["open-checkout", "open"], ["pick-branch", "refs/remotes/origin/topic"], ["stash-apply", "stash@{0}"]]);
  for (const id of ["git-h-main", "git-r-origin/topic", `git-s-${sha(7)}`]) press(id, "m");
  assert.deepEqual(menus, [["branch", "main", true], ["remote", "origin/topic", true], ["stash", "stash@{0}", true]]);
});

test("a bare repository offers neither a remote row button to switch nor the S key", () => {
  const name = "origin/topic", id = "git-r-" + name;
  const { p, upper, cx, colors, host } = panel({}, {
    view: "refs", repo: { gitDir: "/bare" }, root: "/bare", hot: id,
    remoteNames: ["origin"], folded: { "remote:origin": false },
    remotes: [{ name, remote: "origin", branch: "topic", sha: sha(2), time: 1 }],
  });
  const buttons = [];
  p.button = (_t, id) => { buttons.push(id); return host.div(); };
  p.ask = () => assert.fail("No switch without a worktree");
  upper.on = true;
  p.refs(colors);
  assert.deepEqual(buttons, [id + "-more"]);
  const refs = p.lists.refs;
  refs.go(refs.rows.findIndex(row => row.id === id));
  assert.equal(refs.at.id, id);
  assert.equal(p.listKey(key("s"), cx), false);
});

test("the connected worktree asks on S and A, and Escape leaves Git alone", async () => {
  const dialogs = [], requests = [];
  const ops = functionsFrom(new URL("./ops.js", import.meta.url), { probe() {}, sh: () => assert.fail("Unexpected shell command") }, ["perform"]);
  const repo = { root: "/repo", gitDir: "/bare", project: "/repo/project" };
  const { p, colors, upper, host, drawn } = panel({ ops, openOverlay: data => dialogs.push(data.props) }, {
    repo, view: "refs", listed: "repo", heads: [{ name: "side", sha: sha(2), time: 1 }],
    stashes: [{ sha: sha(7), ref: "stash@{0}", subject: "On main: try it", time: 1 }],
  });
  p.draftKey = p.draftId(null, repo.root, repo);
  upper.on = true;
  const { cx, settle } = events();
  cx.stop_propagation = () => {};
  for (const [id, letter, op] of [["git-h-side", "s", "switch"], [`git-s-${sha(7)}`, "a", "stash-apply"]]) {
    p.draws++;
    p.refs(colors);
    p.lists.refs.at = { id, i: p.lists.refs.rows.findIndex(row => row.id === id) };
    assert.ok(p.listKey(key(letter), cx));
    await settle();
    assert.equal(dialogs.length, 1);
    assert.equal(dialogs[0].confirm.request.op, op);
    assert.equal(dialogs[0].refocus, true);
    const dialog = view(new URL("./confirm.js", import.meta.url), {
      ...host, props: () => dialogs[0], closeOverlay: () => dialogs.pop(), ops: { request: r => requests.push(r) },
    });
    dialog.init({ focus_handle: handle });
    dialog.render();
    const press = drawn.get("confirm").on_key_down;
    press(key("enter", { is_held: true }), cx);
    assert.equal(dialogs.length, 1);
    press(key("escape"), cx);
    assert.equal(dialogs.length, 0);
    assert.equal(requests.length, 0);
  }
});

function menuHost({ checkout, focused = () => ({ tab: "tab" }) } = {}) {
  // The panel, its menu and its dialogs are copies of one mod: `props` is what each was opened with.
  const state = { shown: true };
  const ran = [], { cx } = events(), kit = canvas();
  Object.assign(cx, { focus_handle: () => ({ focus() {} }), stop_propagation() {} });
  const host = { ...kit.host, props: () => state.own, run: (name) => ran.push(name), closeOverlay() {}, openOverlay: (data) => { state.opened = data; }, ScrollHandle: { new: area },
    ops: { request(r) { state.request = r; } }, forgeOf: () => ({ WORDS: { name: "GitHub", run: "workflow run", step: "failed step" }, links: { commit: () => "https://example.com" } }), layout: () => ({ hidden: !state.shown, content: { mod: "git-panel" } }) };
  const menu = functionsFrom(new URL("./menu.js", import.meta.url), host, ["rows", "any", "height", "Menu"]);
  class Dialog { init() {} }
  const { GitPanel } = functionsFrom(main, { View: class {}, ...host, ...menu, Confirm: Dialog, Failure: class extends Dialog {}, Naming: Dialog, BranchPicker: Dialog, focused, checkout, panes: () => [], checking: () => true }, ["GitPanel"]);
  const panel = Object.assign(new GitPanel(), { root: "/repo", on: null, status: { branch: "main", oid: sha(1), staged: [], unstaged: [] }, remoteNames: [], gaveKeys: true });
  // Opens the menu, does `act` in it, and says whether the panel is told to take the keyboard as it goes.
  const open = (refocus, item = { kind: "file", path: "a", mark: "M", staged: false, work: true, both: false }) => {
    panel.menu(item, refocus);
    state.own = state.opened.props; state.opened = null;
    const copy = new GitPanel();
    copy.init(state.own, cx);
    return copy;
  };
  const gone = (copy) => { ran.length = 0; copy.close(); return ran.length > 0; };
  const choose = (copy, label) => {
    const list = Array.from(menu.rows(state.own.menu)).filter((r) => r.act);
    copy.other.at = list.findIndex((r) => r.label === label);
    assert.notEqual(copy.other.at, -1, label);
    copy.other.render();
    kit.drawn.get("menu").on_key_down(key("enter"), cx);
    kit.drawn.get("menu").on_key_up(key("enter"), cx);
    return copy;
  };
  return { panel, open, gone, choose, state, ran, cx, kit, GitPanel };
}

test("after a menu that M opened, the list has the keyboard again, on the row it was on", () => {
  const { panel, open, gone, choose, state, ran, cx, kit, GitPanel } = menuHost();
  assert.equal(gone(open(false)), false, "a right-click: as before");
  assert.equal(panel.gaveKeys, true);
  assert.equal(gone(open(true)), true, "Escape");
  assert.deepEqual(ran, ["git-panel.focus"]);
  // It lent the keyboard: it comes back to the row it was on, and nothing is scrolled.
  assert.equal(panel.gaveKeys, false);
  assert.equal(gone(choose(open(true), "Stage")), true);
  assert.equal(gone(choose(open(true), "Open in File Editor")), false, "the editor has it");
  // A click beside the menu is for what was clicked.
  const beside = open(true);
  beside.other.render();
  kit.drawn.get("menu").on_mouse_down_out({}, cx);
  assert.equal(gone(beside), false);
  // The dialog that a choice opened gives it back, however it closes.
  assert.equal(gone(choose(open(true), "Discard changes…")), false);
  assert.deepEqual([state.opened.props.refocus, Boolean(state.opened.props.confirm)], [true, true]);
  state.own = state.opened.props;
  const question = new GitPanel();
  question.init(state.own, cx);
  assert.equal(gone(question), true);
  choose(open(false), "Discard changes…");
  assert.equal(state.opened.props.refocus, false);
  // A name collision reports an error in the panel. No worktree dialog takes the keyboard.
  const taken = { kind: "remote", name: "upstream/main", short: "main", sha: sha(2), taken: true,
    repo: { root: "/repo", project: "/repo/project", gitDir: "/bare" } };
  assert.equal(gone(choose(open(true, taken), "Switch to it as “main”")), true);
  assert.deepEqual(ran, ["git-panel.focus"]);
  // With the panel off the screen no copy hears the command.
  state.shown = false;
  assert.equal(gone(open(true)), false);
});

function externalMenu(byKey, tracking, host) {
  const { panel, open, gone, choose, state, cx, ran } = menuHost(host);
  panel.handle = handle();
  panel.key = () => panel.root;
  panel.repo = { root: "/repo", gitDir: "/bare", project: "/repo/project" };
  panel.heads = tracking ? [tracking] : [];
  const copy = open(byKey, { kind: "remote", name: "origin/topic", short: "topic", sha: sha(2), tracking, taken: false });
  const select = () => {
    const label = tracking ? "Switch to “mine”…" : "Switch to it as “topic”…";
    assert.equal(gone(choose(copy, label)), false);
    // The menu passed the keyboard on. Herdr's focus command on close is ignored once.
    if (byKey) panel.takeKeys();
    assert.equal(panel.hasKeys(), false);
    return panel.act(state.request, cx);
  };
  return { panel, state, select, ran };
}

for (const reason of ["late collision", "current branch", "busy panel", "changed target", "changed checkout"]) {
  test(`an external Refs menu gives the keyboard back without a dialog: ${reason}`, async () => {
    for (const byKey of [true, false]) {
      const mine = { name: "mine", sha: sha(2), upstream: "origin/topic" };
      const { panel, state, select } = externalMenu(byKey, reason === "late collision" ? null : mine);
      if (reason === "late collision") panel.heads = [{ name: "topic", upstream: null }];
      if (reason === "current branch") panel.status.branch = "mine";
      if (reason === "busy panel") panel.busy = "fetch";
      if (reason === "changed target") panel.heads = [{ ...mine, name: "main" }];
      if (reason === "changed checkout") panel.heads = [{ ...mine, name: "other", checkedOut: true }];
      panel.openCheckout = () => assert.fail("A different checkout wasn't chosen");
      await select();
      assert.equal(state.opened, null);
      assert.equal(panel.hasKeys(), byKey);
      if (byKey) assert.equal(panel.back, true);
      if (reason.startsWith("changed")) assert.match(panel.note.error, /branch list changed/i);
    }
  });
}

for (const result of ["none", "error", "one", "several", "stale request", "new repository", "another tab"]) {
  test(`an external Refs menu follows a checkout opened after the menu: ${result}`, async () => {
    const places = [{ tab: "other", pane: "terminal" }, { tab: "two", pane: "shell" }];
    for (const byKey of [true, false]) {
      let tab = "tab";
      const mine = { name: "mine", sha: sha(2), upstream: "origin/topic" };
      const { panel, state, select, ran } = externalMenu(byKey, mine, {
        focused: () => ({ tab }),
        checkout: { async find() {
          if (result === "stale request") { panel.checkoutRequest = {}; return places.slice(0, 1); }
          if (result === "new repository") panel.root = "/elsewhere";
          if (result === "another tab") tab = "other";
          if (result === "none") return [];
          if (result === "one") return places.slice(0, 1);
          if (result === "several") return places;
          throw new Error("Read failed");
        } },
      });
      panel.heads = [{ ...mine, checkedOut: true }];
      await select();
      assert.equal(panel.hasKeys(), byKey && ["none", "error"].includes(result));
      assert.deepEqual(ran, result === "one" ? ["tab.select", "pane.focus"] : []);
      if (result === "several") {
        const menu = state.opened.props.menu;
        assert.deepEqual([menu.kind, menu.name, menu.refocus], ["checkouts", "mine", byKey]);
      } else assert.equal(state.opened, null);
      assert.equal(panel.note?.error, result === "error" ? "Read failed" : undefined);
    }
  });
}

for (const action of ["copy", "leave", "reset"]) for (const result of ["none", "error", "one", "several"]) {
  test(`a delayed checkout search after ${action} leaves the panel alone: ${result}`, async () => {
    let finish;
    const wait = new Promise(resolve => { finish = resolve; });
    const focused = () => ({ tab: "tab", terminal: "terminal" });
    const { panel, state, cx, ran } = menuHost({ focused, checkout: { async find() {
      await wait;
      if (result === "error") throw new Error("Read failed");
      const places = [{ tab: "other", pane: "terminal" }, { tab: "two", pane: "shell" }];
      return result === "none" ? [] : result === "one" ? places.slice(0, 1) : places;
    } } });
    panel.key = () => panel.root;
    panel.handle = handle();
    const pending = panel.act({ op: "open-checkout", branch: "mine", refocus: true }, cx);
    assert.equal(panel.note.text, "Looking for open checkouts…");
    if (action === "copy") {
      cx.write_to_clipboard = () => {};
      await panel.act({ op: "copy", text: "mine" }, cx);
    } else if (action === "leave") {
      panel.leave();
      assert.deepEqual(ran.splice(0), ["pane.focus"]);
    } else {
      const root = panel.root;
      panel.reset(); panel.root = "/other";
      panel.reset(); panel.root = root;
      panel.say("Back");
    }
    const note = panel.note;
    finish();
    await pending;
    assert.equal(panel.note, note);
    assert.equal(panel.hasKeys(), false);
    assert.deepEqual(ran, []);
    assert.equal(state.opened, undefined);
  });
}

test("a choice of checkouts keeps the keyboard when the panel still has it", async () => {
  const { panel, state, cx } = menuHost({ checkout: { find: () => [{ space: "a" }, { space: "b" }] } });
  panel.key = () => panel.root;
  panel.handle = handle(true);
  await panel.openCheckout({ branch: "mine" }, cx);
  assert.equal(state.opened.props.menu.refocus, true);
});

test("the `focus` that Herdr sends is not answered after a click beside a menu that M opened", () => {
  // One module for the panel and its menus, as in Herdr: they share what it holds.
  const ran = [], git = { type: "block", content: { mod: "git-panel" } };
  let now = 1000000, tree = git, open = [], taken = 0;
  const { GitPanel } = functionsFrom(main, { View: class {}, run: (name) => ran.push(name), layout: () => tree, Date: { now: () => now }, panes: () => open, focused: () => ({ tab: "tab" }) }, ["GitPanel"]);
  const panel = Object.assign(new GitPanel(), { handle: { focus() { taken++; } } });
  // What a copy asks for as it goes. `other`: the menu, or a dialog, which has no `back`.
  const closes = (other, refocus = true) => { Object.assign(new GitPanel(), { refocus, other }).close(); return ran.splice(0); };
  const takes = () => { const before = taken; panel.takeKeys(); return taken > before; };
  assert.deepEqual([closes({ back: true }), takes(), takes()], [["git-panel.focus"], true, true]);
  // Only the one for that menu: not the next, and not one that comes later.
  assert.deepEqual([closes({ back: false }), takes(), takes()], [[], false, true]);
  closes({ back: false });
  now += 600;
  assert.equal(takes(), true);
  // The dialog that a choice opened is answered at once.
  closes({ back: false });
  assert.deepEqual([closes({}), takes()], [["git-panel.focus"], true]);
  // A menu opened with a right-click changes nothing.
  assert.deepEqual([closes({ back: false }, false), takes()], [[], true]);

  // With no copy on the screen nothing is run, since nobody would hear it.
  const stack = (active, hidden) => ({ type: "column", hidden, children: [{ type: "stack", active, children: [{ id: "files" }, { ...git, id: "changes" }] }] });
  for (const [layout, heard] of [[stack("changes"), true], [stack("files"), false], [stack("changes", true), false],
    [{ type: "row", children: [], floating: [git] }, true], [{ type: "row", children: [{ type: "block", content: { mod: "changes" } }] }, false], [null, false]]) {
    tree = layout;
    assert.equal(closes({ back: true }).length > 0, heard, JSON.stringify(layout));
  }
  // As a pane of the tab shown it hears the command in any layout.
  open = [{ mod: "git-panel", tab: "another" }];
  assert.deepEqual(closes({ back: true }), []);
  open = [{ mod: "git-panel", tab: "tab" }];
  assert.deepEqual(closes({ back: true }), ["git-panel.focus"]);
});

test("the button says how many files a commit takes", () => {
  const { p, colors, drawn } = panel(), file = (path) => ({ path, mark: "M" });
  const label = (staged, unstaged) => {
    Object.assign(p.status, { staged, unstaged });
    p.work(colors);
    return drawn.get("git-commit").label;
  };
  assert.equal(label([], [file("a"), file("b"), file("c")]), "Commit all 3 files");
  assert.equal(label([], [file("a")]), "Commit 1 file");
  assert.equal(label([file("a")], [file("b")]), "Commit 1 file");
  assert.equal(label([file("a"), file("b")], [file("b")]), "Commit 2 files");
});

test("the initials in a commit's circle have the author's name as their tooltip", () => {
  const { p, colors, drawn } = panel();
  p.author({ sha: sha(1), author: "Ada Lovelace" }, colors);
  assert.equal(drawn.get(`git-graph-author-${sha(1)}`).tooltip, "Ada Lovelace");
  p.author({ sha: sha(2), author: "" }, colors);
  assert.equal(drawn.get(`git-graph-author-${sha(2)}`).tooltip, undefined);
});
