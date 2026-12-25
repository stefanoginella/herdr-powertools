import test from "node:test";
import assert from "node:assert/strict";
import { functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";

const source = name => new URL(`./${name}.js`, import.meta.url);
const paneOps = host => functionsFrom(source("ops"), host, ["openPane", "base", "parent", "within", "under"]);

test("a file row requests a preview on one click and a permanent tab on double-click", () => {
  const requests = [], timers = [];
  let focusedPane = "pane";
  const host = {
    shared: () => null,
    focused: () => ({ tab: "tab", pane: focusedPane }),
    panes: () => [{ pane: "pane", tab: "tab", mod: "file-editor" }, { pane: "shell", tab: "tab", mod: null }],
    setShared: (key, request) => requests.push([key, request.temporary, request.keep === true]),
    run() {},
  };
  const panel = view(source("main"), { ...host, ops: paneOps(host) });
  let held = false;
  panel.root = "/project";
  panel.handle = { focus() { held = true; }, is_focused: () => held };
  const cx = { notify() {}, timer: { after: (_ms, f) => timers.push(f) } };
  for (const count of [1, 2]) {
    panel.drag = { path: "file" };
    panel.release(cx, "file", count);
  }
  panel.drag = { path: "file", moving: true };
  panel.release(cx, "file", 1);
  panel.drag = { path: "file" };
  panel.release(cx, "another", 1);
  // Only the single click asks the editor to keep the keyboard where it is.
  assert.deepEqual(requests, [["file-editor.open", true, true], ["file-editor.open", false, false]]);
  // The double click that followed ended the single click's taking back.
  timers.forEach(f => f(cx));
  assert.equal(held, false);
  // A single click alone takes the keyboard back to the tree, while the editor is the focused pane.
  timers.length = 0;
  panel.drag = { path: "file" };
  panel.release(cx, "file", 1);
  focusedPane = "shell";
  timers[0](cx);
  assert.equal(held, false);
  focusedPane = "pane";
  timers[1](cx);
  assert.equal(held, true);
  // Escape gives the keyboard to the pane: a click's taking it back is over.
  timers.length = 0;
  panel.drag = { path: "file" };
  panel.release(cx, "file", 1);
  panel.tree = ["file"];
  panel.treeKey({ key: "escape", modifiers: {} }, { ...cx, stop_propagation() {} });
  held = false;
  timers.forEach(f => f(cx));
  assert.equal(held, false);
});

test("only a plain double-click on a matching local file uses its default app", async () => {
  let extensions = [".pdf", ".tar.gz"];
  let tab = "one";
  const host = {
    shared(key) { assert.equal(key, "file-explorer.externalExtensions"); return extensions; },
    Date: { now: () => 2000 }, window: () => ({ platform: "macos", active: true }), focused: () => ({ tab }),
    exec: async () => ({ code: 0, stdout: "800\n" }),
  };
  const panel = view(source("main"), { ...host, ops: paneOps(host) });
  const opened = [], external = [], folded = [];
  const jobs = [], sleeps = [];
  const cx = {
    notify() {}, stop_propagation() {}, spawn(fn) { jobs.push(fn(cx)); },
    sleep(ms) { assert.equal(ms, 800); return new Promise(resolve => sleeps.push(resolve)); },
  };
  const finishTimers = async () => {
    await new Promise(resolve => setImmediate(resolve));
    for (const resolve of sleeps.splice(0)) resolve();
    await Promise.all(jobs.splice(0));
  };
  Object.assign(panel, {
    root: "/project", handle: { is_focused: () => true, focus() {} }, scroll: { scroll_to_item() {} },
    context: {}, current: context => context === panel.context,
    entry: () => ({ dir: false }), tree: ["docs/My File.PDF"], cursor: "docs/My File.PDF",
    open: (...args) => opened.push(args), act: r => external.push({ ...r }), toggle: path => folded.push(path),
  });
  const click = (count, path = panel.cursor, alt = false, drag = {}) => {
    panel.drag = { path, ...drag };
    panel.release(cx, path, count, alt);
  };
  const press = () => panel.press({ position: { x: 10, y: 10 }, modifiers: {} }, panel.cursor, { name: "My File.PDF" }, cx);
  press(); click(1);
  assert.deepEqual(opened, []);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(sleeps.length, 1);
  press();
  await finishTimers(); // The second button is still down when the interval expires.
  click(2); click(3);
  assert.deepEqual(opened, []);
  assert.deepEqual(external, [{ op: "open", app: "default", dir: false, path: "/project/docs/My File.PDF" }]);
  press(); click(1);
  await finishTimers();
  assert.deepEqual(opened, [[panel.cursor, true, false, cx]]);
  assert.equal(external.length, 1);
  press(); click(1);
  panel.panelPress({ position: { x: 10, y: 1 } }, cx); // Header or padding, no row handler.
  await finishTimers();
  assert.equal(opened.length, 1);
  press(); click(1); tab = "two";
  await finishTimers();
  assert.equal(opened.length, 1);
  click(2, "bundle.TAR.GZ");
  assert.equal(external[1].path, "/project/bundle.TAR.GZ");
  panel.treeKey({ key: "enter" }, cx);
  click(2, panel.cursor, true);
  click(2, "src/main.js"); click(2, "file.pdf.bak"); click(2, "docs/.pdf");
  click(2, "folder.pdf", false, { dir: true });
  click(2, panel.cursor, false, { moving: true });
  click(2, panel.cursor, false, { select: true });
  panel.on = "remote"; click(2);
  panel.on = null; extensions = []; click(2);
  assert.deepEqual(folded, ["folder.pdf"]);
  assert.deepEqual(opened.slice(1), [[panel.cursor], [panel.cursor, false, true], ["src/main.js"],
    ["file.pdf.bak"], ["docs/.pdf"], [panel.cursor], [panel.cursor]]);
  assert.equal(external.length, 2);
});

test("the preview waits for Herdr's Linux interval or the Windows mouse setting", async () => {
  const commands = [];
  let result = { code: 0, stdout: "1500\r\n" };
  const { doubleClickMs } = functionsFrom(source("main"), { View: class {}, exec: async cmd => {
    commands.push(cmd);
    return result;
  } }, ["doubleClickMs"]);
  assert.equal(await doubleClickMs("linux"), 400);
  assert.deepEqual(commands, []);
  assert.equal(await doubleClickMs("windows"), 1500);
  assert.deepEqual(commands, ["powershell.exe"]);
  result = { code: 1, stdout: "" };
  assert.equal(await doubleClickMs("windows"), 1000);
});

test("the local WSL default-app action gives the desktop a Windows path", async () => {
  const file = "/mnt/c/My Files/it's a drawing.png", hostPath = "C:\\My Files\\it's a drawing.png";
  const opened = [];
  let code = 0, launchError;
  const { perform } = functionsFrom(source("ops"), {
    window: () => ({ platform: "windows" }), settings: () => ({ wsl: true }),
    exec: async (cmd, args) => {
      assert.equal(cmd, "wslpath");
      assert.deepEqual(Array.from(args), ["-w", file]);
      if (launchError) throw launchError;
      return { code, stdout: hostPath + "\n", stderr: "" };
    },
    external: { open: (_id, target) => opened.push(target.path) },
  }, ["perform"]);
  const request = { op: "open", app: "default", path: file, dir: false };
  await perform(request);
  code = 1;
  assert.deepEqual({ ...await perform(request) }, { title: "Couldn't open it", error: "Couldn't resolve the Windows path" });
  launchError = new Error("Cannot start wslpath");
  assert.deepEqual({ ...await perform(request) }, { title: "Couldn't open it", error: launchError.message });
  assert.deepEqual(opened, [hostPath]);
});

// A panel on /project/src, a folder of the checkout /project, with a checkout of its own in
// `nested`: the menu of each row, and what a choice asks for.
function checkouts() {
  const menus = [], overlays = [], requests = [], commands = [], rightClicks = new Map();
  let id;
  const element = new Proxy({}, { get: (_, method) => (...args) => {
    if (method === "id") id = args[0];
    if (method === "on_mouse_down" && args[0] === "right") rightClicks.set(id, args[1]);
    return element;
  } });
  const terminal = { pane: "terminal", tab: "tab" };
  const existing = { pane: "diff", tab: "tab", mod: "git-diff" };
  let currentPanes = [terminal];
  const host = {
    focused: () => terminal,
    panes: () => currentPanes,
    openOverlay: overlay => { overlays.push(overlay); menus.push(overlay.props.menu); },
    setShared: (key, request) => requests.push([key, request]),
    run: (command, args) => commands.push([command, args]),
  };
  const ops = { ...paneOps(host), canShare: () => false, canTrash: () => false };
  const { rows } = functionsFrom(source("menu"), { ops, external: { choices: () => [] } }, ["rows"]);
  const { gitMarks } = functionsFrom(source("main"), { ops, View: class {} }, ["gitMarks"]);
  const panel = view(source("main"), {
    ...host, ops, ordered: (tree, selection) => tree.filter(path => selection.has(path)), outermost: paths => paths, any: menu => rows(menu).some(row => row.act),
    div: () => element, h_flex: () => element, image: () => element, svg: () => element,
    fileIcon() {}, folderIcon() {},
  });
  const root = "/project", cwd = `${root}/src`, nested = `${cwd}/nested`, checkout = "/worktrees/nested";
  const git = gitMarks({ code: 0, stdout: "M  src/staged.txt\0MM src/both.txt\0?? src/new.txt\0!! src/ignored.txt\0" }, root);
  Object.assign(panel, {
    root: cwd, top: root, on: "remote", tree: [], folders: new Set(["nested"]),
    entries: new Map([
      ["", ["staged.txt", "both.txt", "new.txt", "ignored.txt", "clean.txt"].map(name => ({ name })).concat({ name: "nested", dir: true, repo: checkout })],
      ["nested", [{ name: "[draft].txt" }]],
    ]),
    nestedGit: new Map([["nested", gitMarks({ code: 0, stdout: " M [draft].txt\0" }, nested, checkout)]]),
  });
  panel.rows("", 0, [], {}, { git });
  const menuFor = path => { rightClicks.get(`file-${path}`)(); return menus.at(-1); };
  return { panel, overlays, rows, menuFor, requests, commands, root, checkout, split: () => { currentPanes = [terminal]; }, shown: () => { currentPanes = [terminal, existing]; } };
}

test("the Git diff action targets the clicked checkout, path and change group", () => {
  const { rows, menuFor, requests, commands, root, checkout, shown } = checkouts();
  const diff = (menu, installed = true) => rows(menu, null, installed).find(row => row.label === "Open diff");
  for (const path of ["clean.txt", "ignored.txt", "nested"]) assert.equal(diff(menuFor(path)), undefined);
  assert.equal(diff(menuFor("staged.txt"), false), undefined);

  diff(menuFor("staged.txt")).act();
  assert.deepEqual(JSON.parse(JSON.stringify(commands.at(-1))), ["pane.split", { pane: "terminal", direction: "right", mod: "git-diff", props: { tab: "tab" } }]);
  shown();
  for (const [file, worktree, path, group] of [
    ["staged.txt", root, "src/staged.txt", "staged"],
    ["both.txt", root, "src/both.txt", "unstaged"],
    ["new.txt", root, "src/new.txt", "unstaged"],
    ["nested/[draft].txt", checkout, "[draft].txt", "unstaged"],
  ]) {
    diff(menuFor(file)).act();
    assert.deepEqual(JSON.parse(JSON.stringify(commands.at(-1))), ["pane.focus", { pane: "diff" }]);
    const [key, request] = JSON.parse(JSON.stringify(requests.at(-1)));
    assert.equal(key, "git-diff.open");
    const { at, ...target } = request;
    assert.equal(typeof at, "number");
    assert.deepEqual(target, { tab: "tab", root: worktree, on: "remote", source: { kind: "work" }, path, group });
  }
});

test("a file git has opens its history in the diff pane, by its checkout and its path there", () => {
  const { rows, menuFor, requests, commands, root, checkout, shown } = checkouts();
  const labels = (menu, installed = true) => Array.from(rows(menu, null, installed)).filter(row => row.act).map(row => row.label);
  const history = (menu, installed = true) => rows(menu, null, installed).find(row => row.label === "Open history");
  // No commit changed a file git doesn't have yet, or one it ignores; a folder has no history.
  for (const path of ["new.txt", "ignored.txt", "nested"]) assert.equal(history(menuFor(path)), undefined);
  // The diff pane is not installed: nothing would show it.
  assert.equal(history(menuFor("clean.txt"), false), undefined);
  // A changed file has both, the diff first.
  assert.deepEqual(labels(menuFor("both.txt")).slice(0, 2), ["Open diff", "Open history"]);
  assert.equal(labels(menuFor("clean.txt"))[0], "Open history");

  history(menuFor("clean.txt")).act();
  assert.deepEqual(JSON.parse(JSON.stringify(commands.at(-1))), ["pane.split", { pane: "terminal", direction: "right", mod: "git-diff", props: { tab: "tab" } }]);
  shown();
  for (const [file, worktree, path] of [
    ["clean.txt", root, "src/clean.txt"],
    ["staged.txt", root, "src/staged.txt"],
    ["nested/[draft].txt", checkout, "[draft].txt"],
  ]) {
    history(menuFor(file)).act();
    assert.deepEqual(JSON.parse(JSON.stringify(commands.at(-1))), ["pane.focus", { pane: "diff" }]);
    const [key, request] = JSON.parse(JSON.stringify(requests.at(-1)));
    assert.equal(key, "git-diff.open");
    const { at, ...target } = request;
    assert.equal(typeof at, "number");
    assert.deepEqual(target, { tab: "tab", root: worktree, on: "remote", source: { kind: "history", path } });
  }
});

test("the lens shows the key that toggles Search, else the one that only opens it", () => {
  let bound = [];
  const { searchKey } = functionsFrom(source("main"), {
    View: class {}, keys: () => bound, window: () => null, formatShortcut: keys => keys,
  }, ["searchKey"]);
  assert.equal(searchKey(), null);
  // The toggle's key in Search's own fields does nothing from Files.
  bound = [{ section: "mod:project-search > Input", action: "project-search.toggle", keys: "cmd-shift-f" }];
  assert.equal(searchKey(), null);
  bound.push({ section: "global", action: "project-search.open", keys: "f6" });
  assert.equal(searchKey(), "f6");
  bound.push({ section: "global", action: "project-search.toggle", keys: "f7" });
  assert.equal(searchKey(), "f7");
});

test("keyboard navigation follows visible tree rows and the explicit reveal opens only the ancestor path", () => {
  const opened = [], scrolled = [], toggled = [];
  let file = "lib/src/main.js", refreshed = 0;
  const parent = p => p.slice(0, Math.max(0, p.lastIndexOf("/")));
  const left = [];
  const panel = view(new URL("./main.js", import.meta.url), {
    ops: { parent }, notify() {}, focused: () => ({ pane: "pane" }), panes: () => [], run: name => left.push(name),
  });
  const cx = { notify() {}, stop_propagation() {} };
  Object.assign(panel, {
    handle: { focus() {}, is_focused: () => true }, scroll: { scroll_to_item(i) { scrolled.push(i); } },
    folders: new Set(["docs"]), activeFile: () => file, refresh() { refreshed++; },
    entry: p => ({ dir: ["lib", "lib/src"].includes(p) }), open: p => opened.push(p),
    toggle: p => { toggled.push(p); panel.folders.delete(p); },
    tree: ["docs", "lib", "lib/src", file, "readme.md"],
  });
  panel.reveal(cx);
  assert.equal(refreshed, 1);
  assert.equal(panel.cursor, file);
  assert.deepEqual([...panel.folders], ["docs", "lib", "lib/src"]);
  const key = key => panel.treeKey({ key, modifiers: {} }, cx);
  key("left"); assert.equal(panel.cursor, "lib/src");
  key("right"); key("enter"); assert.deepEqual(opened, [file]);
  key("up"); key("left"); assert.deepEqual(toggled, ["lib/src"]);
  key("down"); assert.equal(scrolled.at(-1), 3);
  file = null; panel.reveal(cx); assert.equal(refreshed, 1);
  // On a button of the header only Escape counts.
  panel.handle.is_focused = () => false;
  const at = panel.cursor;
  key("up"); assert.equal(panel.cursor, at);
  key("escape"); assert.deepEqual(left, ["pane.focus"]);
});

test("Space and M open the menu that a right-click on the keyboard's row opens, and only they give the keyboard back", () => {
  const { panel, overlays, menuFor } = checkouts();
  let held = true, stopped = 0;
  Object.assign(panel, { selection: new Set(), handle: { is_focused: () => held }, scroll: { scroll_to_item() {} } });
  const cx = { notify() {}, stop_propagation() { stopped++; } };
  const space = (modifiers = {}, key = "space") => panel.treeKey({ key, modifiers }, cx);
  const plain = value => JSON.parse(JSON.stringify(value));
  for (const path of panel.tree) {
    const clicked = plain(menuFor(path));
    assert.equal(overlays.at(-1).props.refocus, false);
    panel.cursor = path;
    space();
    assert.deepEqual(plain(overlays.at(-1).props), { menu: clicked, refocus: true });
    assert.equal(panel.cursor, path);
    const opened = overlays.length;
    space({}, "m");
    assert.equal(overlays.length, opened + 1);
    assert.deepEqual(plain(overlays.at(-1).props), { menu: clicked, refocus: true });
  }
  assert.equal(stopped, 2 * panel.tree.length);
  // Several selected, the keyboard's row among them: the menu of all of them. Else of the row alone.
  panel.selection = new Set(["clean.txt", "new.txt"]);
  panel.cursor = "new.txt";
  space();
  assert.deepEqual(plain(overlays.at(-1).props.menu.paths), ["new.txt", "clean.txt"]);
  panel.cursor = "both.txt";
  space();
  assert.equal(overlays.at(-1).props.menu.path, "both.txt");
  assert.equal(panel.selection.size, 0);
  // With another key held, or while a button of the header has the keyboard, it is not the tree's.
  const opened = overlays.length;
  space({ shift: true });
  space({ platform: true }, "m");
  held = false;
  space();
  space({}, "m");
  assert.equal(overlays.length, opened);
  // No row at all: the menu of the room under the list.
  held = true;
  panel.menu();
  const room = plain(overlays.at(-1).props.menu);
  panel.tree = [];
  panel.cursor = null;
  space();
  assert.deepEqual(plain(overlays.at(-1).props), { menu: room, refocus: true });
});

// menu.js as Herdr opens it, with stand-ins for its elements: what each way to close it leaves in `back`.
function openMenu(refocus, menu) {
  const closed = [], asked = [], copied = [], timers = [], handlers = {};
  let reads = 0;
  const element = new Proxy({}, { get: (_, method) => (...args) => {
    if (method === "when" && args[0]) args[1](element);
    if (method === "on_mouse_down_out") handlers.beside = args[0];
    if (method === "on_key_down") handlers.key = args[0];
    return element;
  } });
  const ops = { ...paneOps({}), canShare: () => false, canTrash: () => false, copyPath: (_cx, _root, path) => copied.push(path) };
  const { Menu, rows } = functionsFrom(source("menu"), {
    ops, external: { choices: () => [] }, props: () => ({ overlay: "o1", refocus, menu }), theme: () => ({}), shared: () => null,
    keys: () => { reads++; return []; }, askToDelete: (...args) => asked.push(args), closeOverlay: id => closed.push(id),
    ScrollHandle: { new: () => ({}) }, div: () => element, v_flex: () => element, h_flex: () => element, svg: () => element,
  }, ["Menu", "rows"]);
  const opened = new Menu();
  opened.init({ focus_handle: () => ({ focus() {} }), spawn() {} });
  opened.render();
  const cx = { notify() {}, stop_propagation() {}, timer: { after: (_ms, run) => timers.push(run) } };
  return {
    opened, closed, asked, copied, reads: () => reads,
    beside: () => handlers.beside({}, cx), later: () => timers.splice(0).forEach(run => run()),
    choose(label) {
      opened.at = Array.from(rows(menu)).filter(row => row.act).findIndex(row => row.label === label);
      handlers.key({ key: "enter" }, cx);
    },
  };
}

test("a menu opened with Space gives the keyboard back, but not after a click beside it or a choice that opened something", () => {
  const file = { root: "/p", on: "vps", path: "a.txt" };
  // Escape and Cmd+W: Herdr closes the menu, which does not hear of it.
  assert.equal(openMenu(true, file).opened.back, true);
  // A click beside it closes it at once.
  const clicked = openMenu(true, file);
  clicked.beside();
  assert.deepEqual([clicked.opened.back, clicked.closed], [false, []]);
  // Still there a step later: the click was for a notification above it.
  clicked.later();
  assert.equal(clicked.opened.back, true);
  const copy = openMenu(true, file);
  copy.choose("Copy path");
  assert.deepEqual([copy.opened.back, copy.closed, copy.copied], [true, ["o1"], ["a.txt"]]);
  const question = openMenu(true, file);
  question.choose("Delete permanently…");
  assert.deepEqual([question.opened.back, question.closed, question.asked.length], [false, ["o1"], 1]);
  // The keys of its rows are read once for a draw.
  assert.equal(copy.reads(), 1);
});

test("the tree gets the keyboard back from what Space opened, and never takes it from a dialog or from what was clicked", async () => {
  const commands = [];
  const files = { id: "files", type: "block", content: { mod: "file-explorer" } };
  let now = 1000000, tree = files, taken = 0, open = [];
  // One module for the panel and its menu, as in Herdr: they share what it holds.
  const { Files } = functionsFrom(source("main"), { View: class {}, run: name => commands.push(name), layout: () => tree, Date: { now: () => now },
    panes: () => open, focused: () => ({ tab: "tab" }) }, ["Files"]);
  const panel = Object.assign(new Files(), { handle: { focus() { taken++; } } });
  // What a copy asks for as it goes. `other`: the menu, or a dialog, which has no `back`.
  const closes = async (other, refocus = true) => {
    await Object.assign(new Files(), { refocus, other }).close();
    return commands.splice(0);
  };
  // Whether the panel takes the keyboard on a `focus`: its own, or the one Herdr sends after `pane.go`.
  const takes = () => { const before = taken; panel.takeKeys({ notify() {} }); return taken > before; };
  assert.deepEqual(await closes({ back: true }), ["file-explorer.focus"]);
  assert.equal(takes(), true);
  assert.equal(takes(), true);
  // The delete question or a click beside the menu: the `focus` that Herdr sends then is not answered.
  // The next one is, and so is one that comes later.
  assert.deepEqual(await closes({ back: false }), []);
  assert.equal(takes(), false);
  assert.equal(takes(), true);
  await closes({ back: false });
  now += 600;
  assert.equal(takes(), true);
  // The question is answered at once: the tree has the keyboard again.
  await closes({ back: false });
  assert.deepEqual(await closes({}), ["file-explorer.focus"]);
  assert.equal(takes(), true);
  // A menu opened with a right-click changes nothing.
  assert.deepEqual(await closes({ back: false }, false), []);
  assert.equal(takes(), true);
  assert.deepEqual(await closes(undefined, false), []);
  // Another panel came in the place of Files while the menu was open: no copy would hear the command.
  const stack = (active, hidden) => ({ type: "column", children: [{ type: "column", hidden, children: [{ type: "stack", active, children: [files, { id: "search" }] }] }] });
  tree = stack("search");
  assert.deepEqual(await closes({ back: true }), []);
  tree = stack("files", true);
  assert.deepEqual(await closes({ back: true }), []);
  tree = stack("files");
  assert.deepEqual(await closes({ back: true }), ["file-explorer.focus"]);
  // A stack whose active child is hidden shows its first visible one.
  tree = { type: "stack", active: "issues", children: [{ id: "git", hidden: true }, files, { id: "issues", hidden: true }] };
  assert.deepEqual(await closes({ back: true }), ["file-explorer.focus"]);
  tree = { type: "stack", active: "issues", children: [{ id: "git" }, files, { id: "issues", hidden: true }] };
  assert.deepEqual(await closes({ back: true }), []);
  tree = { type: "row", children: [], floating: [files] };
  assert.deepEqual(await closes({ back: true }), ["file-explorer.focus"]);
  // Another layout came, without this mod. It hears the command only as a pane of the tab shown.
  tree = { type: "row", children: [{ id: "files", type: "block", content: { mod: "files" } }] };
  assert.deepEqual(await closes({ back: true }), []);
  open = [{ mod: "file-explorer", tab: "another" }, { mod: null, tab: "tab" }];
  assert.deepEqual(await closes({ back: true }), []);
  open.push({ mod: "file-explorer", tab: "tab" });
  assert.deepEqual(await closes({ back: true }), ["file-explorer.focus"]);
});

test("Enter and Escape still held from the menu do nothing in the tree", () => {
  const did = [];
  let stopped = 0;
  const panel = view(source("main"), { ops: paneOps({}), focused: () => ({ pane: "pane" }), panes: () => [], run: name => did.push(name) });
  Object.assign(panel, { tree: ["a.txt"], cursor: "a.txt", folders: new Set(), entry: () => ({ dir: false }), open: path => did.push(path),
    handle: { is_focused: () => true }, scroll: { scroll_to_item() {} } });
  const key = (key, is_held) => panel.treeKey({ key, is_held, modifiers: {} }, { notify() {}, stop_propagation() { stopped++; } });
  key("enter", true);
  key("escape", true);
  assert.deepEqual([did, stopped], [[], 2]);
  key("enter", false);
  key("escape", false);
  assert.deepEqual(did, ["a.txt", "pane.focus"]);
});

test("the choices of the menu that take the keyboard elsewhere", () => {
  const { rows, menuFor } = checkouts();
  const away = path => Array.from(rows(menuFor(path), { settingsInstalled: true }, true)).filter(row => row.away).map(row => row.label);
  assert.deepEqual(away("both.txt"), ["Open diff", "Open history", "New file…", "New folder…", "Rename…", "Delete permanently…", "Configure external apps…"]);
  assert.deepEqual(away("nested"), ["New file…", "New folder…", "Find in folder", "Rename…", "Delete permanently…", "Configure external apps…"]);
});

test("a row of the menu shows the key that does the same, from a section that counts in the tree", () => {
  let bound = [];
  const ops = { ...paneOps({}), canShare: () => true, canTrash: on => !on, trashName: () => "Trash" };
  const { rows, shortcut } = functionsFrom(source("menu"), {
    ops, external: { choices: () => [] }, keys: () => bound, shared: () => "mine", window: () => null, formatShortcut: keys => keys,
  }, ["rows", "shortcut"]);
  const commands = menu => Object.fromEntries(Array.from(rows(menu)).filter(row => row.key).map(row => [row.label, row.key]));
  const row = { "Copy path": "copy-path", "Copy relative path": "copy-relative-path" };
  const one = { "New file…": "new-file", "New folder…": "new-folder", "Rename…": "rename", ...row };
  assert.deepEqual(commands({ root: "/p", path: "a" }), { ...one, "Move to Trash": "delete" });
  assert.deepEqual(commands({ root: "/p", path: "a", on: "vps" }), { ...one, "Delete permanently…": "delete" });
  assert.deepEqual(commands({ root: "/p", path: null, paths: ["a", "b"] }), { ...row, "Move to Trash": "delete" });
  // The folder shown: the keys go by a row.
  assert.deepEqual(commands({ root: "/p", path: null }), {});

  assert.equal(shortcut("delete"), "");
  bound = [{ section: "terminal", action: "file-explorer.delete", keys: "f1" }, { section: "mod:file-editor", action: "file-explorer.delete", keys: "f2" },
    { section: "layout:other", action: "file-explorer.delete", keys: "f3" }];
  assert.equal(shortcut("delete"), "");
  for (const [section, keys] of [["global", "f4"], ["layout:mine", "f5"], ["mod:file-explorer", "f6"]]) {
    bound.push({ section, action: "file-explorer.delete", keys });
    assert.equal(shortcut("delete"), keys);
  }
});

test("a folder's dot says in words what its color says", () => {
  const { gitMarks, MARK_SAYS } = functionsFrom(source("main"), { ops: paneOps({}), View: class {} }, ["gitMarks", "MARK_SAYS"]);
  const says = status => MARK_SAYS[gitMarks({ code: 0, stdout: status }, "/p").changed["/p/dir"]];
  assert.equal(says("?? dir/a\0"), "Has new files");
  assert.equal(says(" D dir/a\0"), "Has deleted files");
  assert.equal(says(" M dir/a\0UU dir/b\0"), "Has conflicts");
  assert.equal(says(" M dir/a\0"), "Has changed files");
  assert.equal(says("?? dir/a\0 D dir/b\0"), "Has changed files");
});

test("the project is in the menu of nothing clicked, and in a row's menu only when the keyboard opened it", () => {
  const ops = { ...paneOps({}), canShare: () => true, canTrash: () => true, trashName: () => "Trash" };
  const { rows } = functionsFrom(source("menu"), {
    ops, external: { choices: (_apps, target) => [{ id: "code", label: target.path }], isReveal: () => false },
  }, ["rows"]);
  const headings = (menu, keyboard) => Array.from(rows({ root: "/p/src", project: "/p", ...menu }, null, false, null, keyboard)).filter(row => row.section).map(row => row.section);
  assert.deepEqual(headings({ path: null }), ["Project · p", "src"]);
  assert.deepEqual(headings({ path: null }, true), ["Project · p", "src"]);
  for (const dir of [false, true]) {
    assert.deepEqual(headings({ path: "a", dir }), ["a"]);
    assert.deepEqual(headings({ path: "a", dir }, true), ["a", "Project · p"]);
  }
  // Several rows never had it.
  assert.deepEqual(headings({ path: null, paths: ["a", "b"] }, true), ["2 items"]);
});

test("the keys New file, New folder and Rename ask for a name by the keyboard's row, and only in the tree", () => {
  const asked = [], panel = view(source("main"), {
    ops: paneOps({}), ordered: (tree, selection) => tree.filter(path => selection.has(path)),
    askName: (naming, refocus) => asked.push([JSON.parse(JSON.stringify(naming)), refocus]),
  });
  let held = true;
  Object.assign(panel, { root: "/p", on: "vps", tree: ["src", "src/a.js", "b.js"], cursor: "src", selection: new Set(), opens: 4, pendingPreview: {},
    entry: path => ({ dir: path === "src" }), handle: { is_focused: () => held } });
  const at = { root: "/p", on: "vps" }, last = () => asked.splice(0);
  // In a folder, next to a file, and in the folder shown when there is no row.
  panel.nameNew("file");
  assert.deepEqual(last(), [[{ ...at, into: "src", make: "file" }, true]]);
  // What would take the keyboard from the dialog is over.
  assert.deepEqual([panel.opens, panel.pendingPreview], [5, null]);
  panel.cursor = "src/a.js";
  panel.nameNew("folder");
  assert.deepEqual(last(), [[{ ...at, into: "src", make: "folder" }, true]]);
  panel.cursor = "b.js";
  panel.nameNew("file");
  panel.nameAgain();
  assert.deepEqual(last(), [[{ ...at, into: "", make: "file" }, true], [{ ...at, path: "b.js" }, true]]);
  // One row selected is the one renamed. Several have no Rename.
  panel.selection = new Set(["src"]);
  panel.nameAgain();
  assert.deepEqual(last(), [[{ ...at, path: "src" }, true]]);
  panel.selection = new Set(["src", "b.js"]);
  panel.nameAgain();
  assert.deepEqual(last(), []);
  panel.selection = new Set();
  Object.assign(panel, { tree: [], cursor: null });
  panel.nameNew("file");
  panel.nameAgain();
  assert.deepEqual(last(), [[{ ...at, into: "", make: "file" }, true]]);
  // A dialog, a button of the header or a terminal has the keyboard.
  held = false;
  Object.assign(panel, { tree: ["b.js"], cursor: "b.js" });
  panel.nameNew("file");
  panel.nameNew("folder");
  panel.nameAgain();
  assert.deepEqual(last(), []);
});
