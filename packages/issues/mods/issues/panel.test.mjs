// node --test packages/issues/mods/issues/panel.test.mjs
// When the panel reads, what it remembers, and its keys. The stand-ins are in docs/tests/issues-host.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { app, node, open, settle, stored, tree } from "../../../../docs/tests/issues-host.mjs";

const reads = ran => ran.filter(r => r === "gh api").length;

test("out of sight, turned off or with another app in front, nothing runs; then it catches up", async () => {
  const back = { layout: tree(), visible: true, active: true, shared: {} };
  for (const [how, state] of Object.entries({
    "panel hidden": { layout: tree({ hidden: true }) }, "another panel of the stack": { layout: tree({ active: "files" }) },
    "window hidden": { visible: false }, "another app in front": { active: false }, "turned off": { shared: { "powertools.features": { issues: false } } },
  })) {
    const p = await open(state);
    await p.draw(); await p.tick();
    app.folder = "/b";
    await p.draw(); await p.tick();
    assert.deepEqual(p.ran(), [], `${how}: nothing runs`);
    Object.assign(app, back);
    await p.draw();
    assert.equal(p.panel.repo, "me/b", `${how}: the current folder is read`);
    assert.equal(reads(p.ran()), 1, `${how}: once`);
  }
});

test("a new folder is read on the next draw, and an unchanged one isn't read again", async () => {
  const p = await open();
  assert.equal(p.panel.repo, "me/a");
  p.ran();
  await p.draw();
  assert.deepEqual(p.ran(), []);
  app.folder = "/b";
  await p.draw();
  assert.equal(p.panel.repo, "me/b");
});

test("shown again in the same folder, it reads only when the issues are old", async () => {
  for (const [age, want] of [[0, 0], [6 * 60 * 1000, 1]]) {
    const p = await open();
    app.layout = tree({ hidden: true });
    await p.tick();
    p.ran(); p.panel.fetched = Date.now() - age;
    app.layout = tree();
    await p.draw();
    assert.equal(reads(p.ran()), want, `after ${age} ms`);
  }
});

test("a branch that moves has GitHub read again, and if the panel was hidden meanwhile, once it shows", async () => {
  const p = await open();
  await p.tick();
  app.refs = "2"; p.ran();
  await p.tick();
  assert.equal(reads(p.ran()), 1);
  app.refs = "3";
  app.sleeping = () => { app.layout = tree({ hidden: true }); };
  await p.tick();
  assert.equal(reads(p.ran()), 0);
  app.sleeping = null; app.layout = tree();
  await p.draw();
  assert.equal(reads(p.ran()), 1);
});

test("with the editor focused, the panel keeps the folder of the tab's terminal", async () => {
  const terminal = { pane: "p1", tab: "t1", terminal: "x1", cwd: "/a/src" }, editor = { pane: "p2", tab: "t1", mod: "file-editor" };
  const p = await open({ folder: "/elsewhere", panes: [terminal, editor], pane: { pane: "p1", tab: "t1", cwd: "/a/src" } });
  assert.equal(p.panel.repo, "me/a/src");
  p.ran();
  app.pane = { pane: "p2", tab: "t1", cwd: null };
  await p.draw();
  assert.deepEqual([p.panel.repo, p.ran()], ["me/a/src", []]);
});

test("a digits-only repository name is sent as text", async () => {
  const p = await open({ folder: "/2048" });
  const args = app.calls.find(a => a[1] === "graphql");
  assert.equal(p.panel.repo, "me/2048");
  assert.equal(args[args.indexOf("name=2048") - 1], "-f");
  assert.ok(!args.includes("-F"));
});

test("more open issues than are read are counted in the summary", async () => {
  const p = await open({ issues: [node(1), node(2)], labels: ["bug"], total: 812, more: true });
  assert.equal(p.ran().filter(r => r === "gh api").length, 5, "five pages at most");
  const says = async () => { app.texts = []; await p.draw(); const t = app.texts; app.texts = null; return t; };
  assert.ok((await says()).some(t => t.startsWith("10 of 812 open")));
  p.panel.query.set_value("zzz");
  assert.ok((await says()).includes("0 of 10 read match (812 open)"));
});

test("out of sight once a read has begun, no other program starts, and it is read when it shows", async () => {
  for (const [at, state] of [["git rev-parse", {}], ["gh repo", {}], ["gh api", { more: true }]]) {
    const p = await open({ layout: tree({ hidden: true }), ...state });
    const run = app.exec;
    app.exec = async (cmd, args, o) => { const r = await run(cmd, args, o); if (`${cmd} ${args[0]}` === at) app.layout = tree({ hidden: true }); return r; };
    app.layout = tree();
    await p.draw();
    const ran = p.ran();
    assert.equal(ran.at(-1), at, `nothing runs after ${at}`);
    assert.equal(p.panel.loading, false);
    app.exec = run; app.layout = tree();
    await p.draw();
    assert.ok(p.ran().includes("gh api"), `read once shown, after ${at}`);
    assert.equal(p.panel.repo, "me/a");
  }
});

test("a refresh asked for by hand is finished out of sight", async () => {
  const p = await open({ more: true });
  p.ran();
  app.layout = tree({ hidden: true });
  p.panel.refresh(p.cx, true);
  await settle();
  assert.equal(p.ran().filter(r => r === "gh api").length, 5);
});

test("a slow read that ends after a later one doesn't take its place", async () => {
  const p = await open({ issues: [node(1)] });
  const run = app.exec, waiting = [];
  app.exec = (cmd, args, o) => args[1] === "graphql" ? new Promise(done => waiting.push(issues => { app.issues = issues; done(run(cmd, args, o)); })) : run(cmd, args, o);
  p.panel.refresh(p.cx, true); await settle();
  p.panel.refresh(p.cx, true); await settle();
  waiting[1]([node(1), node(2)]); await settle();
  waiting[0]([node(1)]); await settle();
  assert.deepEqual([p.panel.issues.length, p.panel.cache.get("me/a").issues.length], [2, 2]);
});

test("the view is remembered per repository, and starts on Type without priority labels", async () => {
  const { panel, cx, draw } = await open({ labels: ["bug", "blocked: upstream"] });
  const go = async (folder, labels) => { Object.assign(app, { folder, labels }); await draw(); await draw(); return panel.shownView; };
  await draw();
  assert.equal(panel.shownView, "type");
  assert.equal(await go("/b", ["bug", "priority: high"]), "priority", "a priority label no open issue carries");
  panel.setView("flow", cx);
  assert.equal(await go("/a", []), "type", "the choice was for the other repository");
  assert.equal(await go("/b", ["P1"]), "flow");
  panel.setView("area", cx);
  await draw();
  assert.equal(panel.shownView, "priority", "no open issue has an area");
  // A first priority label made during a visit counts from the next one.
  await go("/a", []);
  app.labels = ["P1"];
  panel.refresh(cx, true);
  await settle(); await draw();
  assert.equal(panel.shownView, "type");
  await go("/b", []);
  assert.equal(await go("/a", ["P1"]), "priority");
});

test("the Group by menu: arrows go around, Enter chooses and closes, other keys are left alone", async () => {
  const { panel, cx, draw } = await open();
  const views = [{ id: "priority" }, { id: "flow" }, { id: "type" }];
  assert.equal(panel.menuKey("down", views, cx), false, "closed");
  panel.menu = { at: "priority" };
  await draw();
  assert.ok(panel.menuKey("up", views, cx));
  assert.equal(panel.menu.at, "type");
  panel.menuKey("down", views, cx); panel.menuKey("down", views, cx);
  assert.equal(panel.menu.at, "flow");
  assert.equal(panel.menuKey("x", views, cx), false);
  assert.equal(panel.view, null);
  assert.ok(panel.menuKey("enter", views, cx));
  assert.deepEqual([panel.view, panel.menu, stored.getItem("views")], ["flow", null, '{"me/a":"flow"}']);
});

test("a search starts unfolded and saves no folds, and a link to an issue it leaves out ends it", async () => {
  const { panel, cx, draw } = await open({ issues: [node(1, { title: "One" }), node(2, { title: "Two" })] });
  const type = text => { panel.query.set_value(text); panel.searched(cx); };
  await draw();
  panel.toggle("_none", cx);
  const saved = stored.getItem("collapsed");
  assert.equal(panel.folded().size, 1);
  type("one");
  await draw();
  assert.equal(panel.folded().size, 0);
  panel.toggle("_none", cx);
  assert.equal(panel.folded().size, 1);
  assert.equal(stored.getItem("collapsed"), saved);
  panel.jump(1, cx);
  assert.deepEqual([panel.query.value(), panel.flash], ["one", 1], "an issue in the results keeps the search");
  panel.jump(2, cx);
  assert.deepEqual([panel.query.value(), panel.flash, app.urls.length], ["", 2, 0]);
  assert.equal(panel.folded().size, 0, "and its group unfolds");
  panel.jump(99, cx);
  assert.deepEqual(app.urls, ["https://github.com/me/a/issues/99"], "one not in the list opens on GitHub");

  type("one");
  assert.ok(panel.searchKey("escape", cx));
  assert.deepEqual([panel.query.value(), panel.query.left], ["", undefined], "Escape clears first");
  panel.searchKey("escape", cx);
  assert.equal(panel.query.left, true, "then leaves the field");
  type("one");
  app.folder = "/b";
  await draw();
  assert.deepEqual([panel.repo, panel.query.value()], ["me/b", ""]);
});

test("Copy for agent says so until its own timer, not an earlier one's", async () => {
  const { panel, cx } = await open();
  const i = { number: 7, title: "Fix it", url: "https://github.com/me/a/issues/7", body: "" };
  panel.copyForAgent(i, cx);
  assert.match(app.copied, /^GitHub issue me\/a#7: Fix it\n/);
  const first = app.later;
  panel.copyForAgent(i, cx);
  first();
  assert.equal(panel.copied?.number, 7);
  app.later();
  assert.equal(panel.copied, null);
});

test("a link the app refuses breaks nothing", async () => {
  const { panel } = await open();
  const log = console.log;
  console.log = () => {};
  try { panel.open("docs/usage.md", { open_url() { throw new Error("not an http(s) address"); } }); } finally { console.log = log; }
});

test("the scrollbar waits for the second draw, when the scroll area has a size", async () => {
  const { panel, cx } = await open();
  let notified = 0;
  cx.notify = () => { notified++; };
  panel.render(cx);
  assert.equal(app.bars, 0);
  await settle();
  assert.ok(notified >= 1, "a second draw is asked for");
  panel.render(cx);
  assert.equal(app.bars, 1);
});

// Two groups: a bug (3), and two issues without a type (2 and 1, the newer first).
async function keyboard() {
  const p = await open({ labels: [], issues: [node(1), node(2), node(3, { names: ["bug"] })], panes: [{ pane: "p1", tab: "t1", terminal: "x1", cwd: "/a" }], pane: { pane: "p1", tab: "t1", cwd: "/a" } });
  await p.draw();
  const { panel, cx } = p;
  p.stopped = 0;
  cx.stop_propagation = () => { p.stopped++; };
  p.press = (key, more = {}) => panel.listKey({ key, ...more }, cx);
  p.here = () => { const r = panel.rows()[panel.at(panel.rows())]; return r.i?.number ?? r.g.id; };
  return p;
}

// Enter and Space also count as a click on the element that holds the keyboard. Were that one that
// takes clicks, a key would unfold an issue and the click fold it again.
test("what holds the keyboard takes no clicks", async () => {
  const p = await keyboard();
  app.drawn = [];
  await p.draw();
  const holding = app.drawn.filter(calls => calls.has("track_focus"));
  assert.ok(holding.length >= 1);
  assert.ok(!holding.some(calls => calls.has("on_click")));
});

test("keys are left alone without the keyboard, and so are the app's shortcuts", async () => {
  const p = await keyboard();
  p.press("down"); p.press("c");
  p.panel.handle.focus();
  p.press("down", { modifiers: { platform: true } });
  assert.deepEqual([p.panel.cursor, app.copied, p.stopped], [null, undefined, 0]);
});

test("the list's keys move, fold and unfold", async () => {
  const p = await keyboard(), { panel, press, here } = p;
  panel.handle.focus();
  const seen = [];
  for (let k = 0; k < 6; k++) { press("down"); seen.push(here()); }
  assert.deepEqual(seen, ["bug", 3, "_none", 2, 1, 1]);
  press("enter");
  assert.ok(panel.expanded.has(1));
  press("right");
  assert.ok(panel.expanded.has(1), "already unfolded");
  press("left");
  assert.ok(!panel.expanded.has(1));
  press("left");
  assert.equal(here(), "_none");
  press("left");
  assert.deepEqual(panel.rows().map(r => r.i?.number ?? r.g.id), ["bug", 3, "_none"]);
  press("space"); press("down");
  assert.equal(here(), 2);
  // Another view keeps the issue; one no longer listed leaves the keyboard on its group.
  panel.setView("priority", p.cx); await p.draw();
  assert.equal(here(), 2);
  panel.issues = panel.issues.filter(i => i.number !== 2);
  assert.equal(here(), "_none");
});

test("O opens once a press, also in Korean input; C copies and gives the keyboard back", async () => {
  const { panel, press } = await keyboard();
  panel.handle.focus();
  press("home"); press("down");
  press("o"); press("o", { is_held: true }); press("ㅐ");
  assert.deepEqual(app.urls, ["https://x/3", "https://x/3"]);
  press("c");
  assert.match(app.copied, /#3: t3/);
  assert.deepEqual(app.commands.splice(0), [["pane.focus", { pane: "p1" }]]);
  panel.handle.focus();
  press("escape");
  assert.deepEqual(app.commands.splice(0), [["pane.focus", { pane: "p1" }]]);
});

test("the keyboard goes to the search field and the menu, and comes back", async () => {
  const { panel, press, here, cx } = await keyboard();
  panel.handle.focus();
  press("/");
  assert.equal(app.focus, "search");
  panel.query.set_value("t1"); panel.toList(cx);
  assert.deepEqual([app.focus === panel.handle, here()], [true, 1]);
  press("home"); press("up");
  assert.equal(app.focus, "search");
  panel.handle.focus();
  press("g"); app.later();
  assert.equal(app.focus, panel.menuFocus);
  panel.menuKey("enter", [{ id: "flow" }], cx); app.later();
  assert.equal(app.focus, panel.handle);
  // Nothing listed: the keys that need a row do nothing.
  panel.query.set_value("nothing");
  for (const key of ["down", "up", "enter", "c", "o", "left", "end"]) press(key);
  panel.toList(cx);
});
