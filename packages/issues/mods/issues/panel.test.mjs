// node --test packages/issues/mods/issues/panel.test.mjs
// When the panel reads, what it remembers, and its keys. The stand-ins are in docs/tests/issues-host.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { app, data, node, open, related, settle, stored, tree } from "../../../../docs/tests/issues-host.mjs";

const { NONE } = data;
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

test("one refresh after a remote change updates the checkout's folders on that machine", async () => {
  const p = await open({ roots: { "/a/src": "/a", "/a/new": "/a" }, issues: [node(1)] });
  const visit = async (folder, machine = null) => {
    Object.assign(app, { folder, machine });
    await p.draw();
  };
  await visit("/a/src");
  await visit("/a/src", "other");
  await visit("/a");
  app.repos["/a"] = "me/b";
  app.issues = [node(2)];
  p.panel.refresh(p.cx, true); await settle();
  for (const folder of ["/a/src", "/a/new"]) {
    await visit(folder);
    assert.equal(p.panel.repo, "me/b");
    assert.equal(p.panel.issues[0].number, 2);
  }
  await visit("/a/src", "other");
  assert.equal(p.panel.repo, "me/a");
  assert.equal(p.panel.issues[0].number, 1);
});

test("removing a remote and refreshing clears the checkout's other folders", async () => {
  const p = await open({ roots: { "/a/src": "/a" } });
  app.folder = "/a/src"; await p.draw();
  const run = app.exec;
  app.exec = (cmd, args, o) => args[0] === "repo" ? { code: 1, stdout: "", stderr: "no git remotes" } : run(cmd, args, o);
  p.panel.refresh(p.cx, true); await settle();
  app.folder = "/a"; await p.draw();
  assert.equal(p.panel.repo, null);
  assert.match(p.panel.error, /no remote/);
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
  const p = await open({ folder: "/elsewhere", roots: { "/a/src": "/a" }, panes: [terminal, editor], pane: { pane: "p1", tab: "t1", cwd: "/a/src" } });
  assert.equal(p.panel.repo, "me/a");
  p.ran();
  app.pane = { pane: "p2", tab: "t1", cwd: null };
  await p.draw();
  assert.deepEqual([p.panel.repo, p.ran()], ["me/a", []]);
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
  const steps = ["git rev-parse", "gh repo", "gh api"];
  for (const [at, state] of [["git rev-parse", {}], ["gh repo", {}], ["gh api", { more: true }]]) {
    const p = await open({ layout: tree({ hidden: true }), ...state });
    const run = app.exec;
    app.exec = async (cmd, args, o) => { const r = await run(cmd, args, o); if (`${cmd} ${args[0]}` === at) app.layout = tree({ hidden: true }); return r; };
    app.layout = tree();
    await p.draw();
    assert.deepEqual(p.ran(), steps.slice(0, steps.indexOf(at) + 1), `nothing runs after ${at}`);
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

test("turned off, not even a refresh asked for by hand goes on or starts, and it is read once turned on", async () => {
  const off = { "powertools.features": { issues: false } }, steps = ["git rev-parse", "gh repo", "gh api"];
  for (const at of steps) {
    const p = await open({ more: true });
    p.ran();
    const run = app.exec;
    app.exec = async (cmd, args, o) => { const r = await run(cmd, args, o); if (`${cmd} ${args[0]}` === at) app.shared = off; return r; };
    p.panel.refresh(p.cx, true);
    await settle();
    assert.deepEqual(p.ran(), steps.slice(0, steps.indexOf(at) + 1), `nothing runs after ${at}`);
    p.panel.refresh(p.cx, true);
    await settle();
    assert.deepEqual([p.ran(), p.panel.loading], [[], false], "Issues: Refresh while off");
    app.exec = run; app.shared = {}; app.more = false;
    await p.draw();
    assert.equal(reads(p.ran()), 1, `read once on, after ${at}`);
  }
});

test("a slow read that ends after a later one doesn't take its place", async () => {
  const p = await open({ issues: [node(1)] });
  const run = app.exec, waiting = [];
  app.exec = (cmd, args, o) => args[1] === "graphql" ? new Promise(done => waiting.push(issues => { app.issues = issues; done(run(cmd, args, o)); })) : run(cmd, args, o);
  p.panel.refresh(p.cx, true); await settle();
  p.panel.refresh(p.cx, true); await settle();
  waiting[1]([node(1), node(2)]); await settle();
  waiting[0]([node(1)]); await settle();
  assert.deepEqual([p.panel.issues.length, p.panel.kept("me/a", null).issues.length], [2, 2]);
});

test("a read that ends after going to another project and back is shown", async () => {
  const p = await open({ issues: [node(1)] });
  app.folder = "/b"; await p.draw();
  app.folder = "/a"; await p.draw();
  const run = app.exec;
  let answer;
  app.exec = (cmd, args, o) => args[1] === "graphql" ? new Promise(done => { answer = () => { app.issues = [node(1), node(2)]; done(run(cmd, args, o)); }; }) : run(cmd, args, o);
  p.panel.refresh(p.cx, true); await settle();
  app.folder = "/b"; await p.draw();
  app.folder = "/a"; await p.draw();
  assert.deepEqual([p.panel.repo, p.panel.issues.length], ["me/a", 1]);
  answer(); await settle();
  assert.deepEqual([p.panel.issues.length, p.panel.loading], [2, false]);
});

test("once GitHub refuses a repository its kept issues go, but not for an error that passes", async () => {
  const p = await open({ issues: [node(1)] }), run = app.exec;
  const refuse = (what, error) => { app.exec = async (cmd, args, o) => args[0] === what ? { code: 1, stdout: "", stderr: error } : run(cmd, args, o); };
  const state = () => [p.panel.issues.length, Boolean(p.panel.kept("me/a", null)), stored.getItem("cache").includes("me/a")];
  const old = async () => { p.panel.fetched = 0; await p.tick(); };
  for (const passing of ["dial tcp: connection refused", "gh: API rate limit exceeded (HTTP 403)"]) {
    refuse("api", passing); await old();
    assert.deepEqual([p.panel.error, state()], [passing, [1, true, true]]);
  }
  for (const [what, error] of [["api", "gh: Could not resolve to a Repository with the name 'me/a'."], ["api", "gh: Bad credentials (HTTP 401)"],
    ["api", "To get started with GitHub CLI, please run:  gh auth login"], ["repo", "GraphQL: Could not resolve to a Repository with the name 'me/a'. (repository)"]]) {
    app.exec = run; p.panel.refresh(p.cx, true); await settle();
    assert.deepEqual([p.panel.error, state()], [null, [1, true, true]]);
    refuse(what, error);
    if (what === "repo") { p.panel.refresh(p.cx, true); await settle(); } else await old();
    assert.ok(p.panel.error.includes(error));
    assert.deepEqual(state(), [0, false, false], error);
  }
});

test("a repository on two machines: what one's gh read is never shown for the other", async () => {
  const p = await open({ issues: [node(1)] });
  Object.assign(app, { machine: "box", issues: [node(2)] });
  await p.draw();
  assert.deepEqual(p.panel.issues.map(i => i.number), [2]);
  // Both folders are known now. Back here its own issues show, and a slow read there stays there.
  const run = app.exec;
  let answer;
  app.exec = (cmd, args, o) => args[1] === "graphql" && o.on === "box" ? new Promise(done => { answer = () => { app.issues = [node(3)]; done(run(cmd, args, o)); }; }) : run(cmd, args, o);
  p.panel.refresh(p.cx, true); await settle();
  app.machine = null;
  await p.draw();
  assert.deepEqual([p.panel.repo, p.panel.issues.map(i => i.number)], ["me/a", [1]]);
  answer(); await settle();
  assert.deepEqual([p.panel.issues, p.panel.kept("me/a", null).issues, p.panel.kept("me/a", "box").issues].map(l => l.map(i => i.number)), [[1], [1], [3]]);
  // There with gh failing: nothing of this computer's beside the error.
  app.machine = "other"; app.exec = async (cmd, args, o) => args[1] === "graphql" ? { code: 1, stdout: "", stderr: "not signed in" } : run(cmd, args, o);
  await p.draw();
  assert.deepEqual([p.panel.error, p.panel.issues], ["not signed in", []]);
});

test("a repository on another GitHub host is read there, and kept apart from its namesake", async () => {
  const hosts = () => app.calls.filter(a => a[1] === "graphql").map(a => a[a.indexOf("--hostname") + 1]);
  const p = await open({ more: true });
  assert.deepEqual([p.panel.repo, new Set(hosts())], ["me/a", new Set(["github.com"])]);
  Object.assign(app, { folder: "/b", host: "git.example.com", repos: { "/b": "me/a" }, calls: [], issues: [node(9)] });
  await p.draw();
  assert.deepEqual([p.panel.repo, hosts()], ["git.example.com/me/a", Array(5).fill("git.example.com")]);
  assert.ok(app.calls.at(-1).includes("owner=me") && app.calls.at(-1).includes("name=a"));
  assert.deepEqual(p.panel.kept("me/a", null).issues, []);
});

test("an issue of another repository opens there, though one here has its number", async () => {
  const p = await open({ issues: [node(7), node(8, { parent: related(7, "other/repo"), blockedBy: { nodes: [related(7), related(7, "other/repo")] }, blocking: { nodes: [related(99)] } })] });
  const i = p.panel.issues.find(x => x.number === 8);
  app.texts = []; await p.draw();
  for (const chip of ["waits #7", "waits other/repo#7", "parent other/repo#7", "→ #99"]) assert.ok(app.texts.includes(chip), chip);
  app.texts = null;
  p.panel.jump(i.parent, p.cx);
  assert.deepEqual([app.urls.splice(0), p.panel.flash], [["https://github.com/other/repo/issues/7"], null]);
  p.panel.jump(i.blockedBy[1], p.cx);
  assert.deepEqual([app.urls.splice(0), p.panel.flash], [["https://github.com/other/repo/issues/7"], null]);
  p.panel.jump(i.blockedBy[0], p.cx);
  assert.deepEqual([app.urls, p.panel.flash], [[], 7]);
});

test("a branch that moved while another project was shown is seen on coming back", async () => {
  const p = await open();
  await p.tick();
  app.folder = "/b";
  await p.draw(); await p.tick();
  app.refs = "2"; app.folder = "/a"; p.ran();
  await p.draw();
  assert.equal(reads(p.ran()), 0, "its issues are a moment old");
  await p.tick();
  assert.equal(reads(p.ran()), 1, "but its branches have moved");
  await p.tick();
  assert.equal(reads(p.ran()), 0, "once");
  // Left while the move settles: found again, too.
  app.refs = "3";
  app.sleeping = () => { app.folder = "/b"; };
  await p.tick();
  app.sleeping = null;
  await p.draw(); await p.tick(); p.ran();
  app.folder = "/a";
  await p.draw(); await p.tick();
  assert.equal(reads(p.ran()), 1);
});

test("a folder that became a checkout of its own is watched there after a refresh", async () => {
  const p = await open({ folder: "/a/sub", roots: { "/a/sub": "/a" }, repos: { "/a": "me/a", "/a/sub": "me/a" } });
  p.panel.setView("flow", p.cx); p.panel.query.set_value("t");
  assert.equal(p.panel.root, "/a");
  app.roots = {};
  p.panel.refresh(p.cx, true); await settle();
  app.calls = [];
  await p.tick();
  assert.equal(app.calls.find(a => a[0] === "for-each-ref").cwd, "/a/sub");
  assert.deepEqual([p.panel.root, p.panel.view, p.panel.query.value()], ["/a/sub", "flow", "t"], "the view and the search stay");
});

test("a label called _none has a group of its own", async () => {
  const { panel, cx, draw } = await open({ issues: [node(1, { names: ["area:_none"] }), node(2, { names: ["area:ui"] }), node(3)] });
  panel.setView("area", cx); await draw();
  const groups = () => panel.rows().filter(r => !r.i).map(r => r.g);
  assert.deepEqual(groups().map(g => g.title), ["_none", "ui", "No area"]);
  assert.equal(new Set(groups().map(g => g.id)).size, 3);
  panel.toggle(groups()[0].id, cx);
  assert.deepEqual(panel.rows().filter(r => r.i).map(r => r.i.number), [2, 3]);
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
  const here = number => ({ number, url: `https://github.com/me/a/issues/${number}`, elsewhere: null });
  const type = text => { panel.query.set_value(text); panel.searched(cx); };
  await draw();
  panel.toggle(NONE, cx);
  const saved = stored.getItem("collapsed");
  assert.equal(panel.folded().size, 1);
  type("one");
  await draw();
  assert.equal(panel.folded().size, 0);
  panel.toggle(NONE, cx);
  assert.equal(panel.folded().size, 1);
  assert.equal(stored.getItem("collapsed"), saved);
  panel.jump(here(1), cx);
  assert.deepEqual([panel.query.value(), panel.flash], ["one", 1], "an issue in the results keeps the search");
  panel.jump(here(2), cx);
  assert.deepEqual([panel.query.value(), panel.flash, app.urls.length], ["", 2, 0]);
  assert.equal(panel.folded().size, 0, "and its group unfolds");
  panel.jump(here(99), cx);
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
  assert.deepEqual(seen, ["bug", 3, NONE, 2, 1, 1]);
  press("enter");
  assert.ok(panel.expanded.has(1));
  press("right");
  assert.ok(panel.expanded.has(1), "already unfolded");
  press("left");
  assert.ok(!panel.expanded.has(1));
  press("left");
  assert.equal(here(), NONE);
  press("left");
  assert.deepEqual(panel.rows().map(r => r.i?.number ?? r.g.id), ["bug", 3, NONE]);
  press("space"); press("down");
  assert.equal(here(), 2);
  // Another view keeps the issue; one no longer listed leaves the keyboard on its group.
  panel.setView("priority", p.cx); await p.draw();
  assert.equal(here(), 2);
  panel.issues = panel.issues.filter(i => i.number !== 2);
  assert.equal(here(), NONE);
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

// A panel on `me/a` whose `gh api` calls other than the GraphQL read go to a stand-in, which checks
// the host of each. `writes` notes each write as "METHOD path field=value...", and a write to issue 1
// changes it in `app.issues`, where the next read finds it. `issue()` is the panel's issue 1.
// `fail` is the error of every write, or a function of the method that gives one or null; while
// `p.gate` is a promise, writes wait for it.
async function editable({ labels = ["P1"], names = [], body = "Old body", fail = null } = {}) {
  const p = await open({ labels, issues: [node(1, { names, body })] });
  const read = app.exec;
  p.writes = [];
  app.exec = async (cmd, args, o) => {
    if (args[0] !== "api" || args[1] === "graphql") return read(cmd, args, o);
    app.calls.push(Object.assign([...args], { on: o.on }));
    assert.deepEqual(args.slice(1, 3), ["--hostname", app.host]);
    const x = args.indexOf("-X"), field = k => args.find(a => a.startsWith(`${k}=`))?.slice(k.length + 1);
    if (x >= 0) {
      const error = typeof fail === "function" ? fail(args[x + 1]) : fail;
      if (error) return { code: 1, stdout: "", stderr: error };
      if (p.gate) await p.gate;
      p.writes.push([args[x + 1], args[x + 2], ...args.filter(a => /^(name|labels\[\]|title|body)=/.test(a))].join(" "));
      const [method, path] = args.slice(x + 1, x + 3), labels = app.issues[0].labels.nodes;
      if (method === "PATCH") for (const k of ["title", "body"]) if (field(k) !== undefined) app.issues[0][k] = field(k);
      if (method === "POST" && path.includes("/issues/")) labels.push({ name: field("labels[]"), color: "000000" });
      if (method === "DELETE") labels.splice(labels.findIndex(l => l.name === decodeURIComponent(path.split("/").pop())), 1);
      return { code: 0, stdout: "", stderr: "" };
    }
    const path = args.find(a => a.startsWith("repos/"));
    const out = /\/issues\/\d+\/labels/.test(path) ? JSON.stringify(app.issues[0].labels.nodes.map(l => l.name))
      : /\/labels/.test(path) ? app.labels.map(name => JSON.stringify({ name, color: "000000" })).join("\n")
      : JSON.stringify({ title: app.issues[0].title, body: app.issues[0].body });
    return { code: 0, stdout: out, stderr: "" };
  };
  p.issue = () => p.panel.issues[0];
  return p;
}

test("a label the repository doesn't have is made only after a yes, for a priority and in the label picker", async () => {
  const { panel, cx, writes, issue, draw } = await editable({ labels: ["bug"] });
  panel.expand(1, cx);
  panel.setPriority(issue(), 1, cx);
  await settle(); await draw();
  assert.deepEqual([writes, panel.asking?.name, issue().priority, panel.saving.size], [[], "priority:P1", null, 0], "asked, and nothing written");
  panel.expand(1, cx);
  assert.equal(panel.asking, null, "folding the card drops the question");
  panel.setPriority(issue(), 1, cx);
  await settle();
  panel.asking.yes(cx);
  assert.equal(panel.asking, null);
  await settle();
  assert.deepEqual(writes.splice(0), ["POST repos/me/a/labels name=priority:P1", "POST repos/me/a/issues/1/labels labels[]=priority:P1"]);
  assert.equal(issue().priority, 1);
  assert.deepEqual(data.priorityLevels(panel.labels()), [1], "only the level made is offered from now on");

  // The picker: Enter or + Create asks; closing the picker takes the question back.
  panel.startPicking(issue(), cx);
  assert.equal(app.focus, null, "the filter gets the keyboard a moment later");
  app.later();
  assert.equal(app.focus, "Filter, or a new label name");
  panel.askLabel(issue(), "later", cx);
  assert.equal(panel.asking.name, "later");
  panel.stopPicking();
  assert.equal(panel.asking, null);
  panel.askLabel(issue(), "later", cx);
  await draw();
  assert.deepEqual(writes, []);
  panel.asking.yes(cx);
  await settle();
  assert.deepEqual(writes.splice(0), ["POST repos/me/a/labels name=later", "POST repos/me/a/issues/1/labels labels[]=later"]);
  assert.ok(issue().names.includes("later"));

  // Another repository starts without the question.
  panel.askLabel(issue(), "later", cx);
  app.folder = "/b";
  await draw();
  assert.equal(panel.asking, null);

  // The repository's own label needs no question.
  const own = await editable({ labels: ["bug", "high priority"] });
  own.panel.setPriority(own.issue(), 1, own.cx);
  await settle();
  assert.deepEqual([own.writes, own.panel.asking], [["POST repos/me/a/issues/1/labels labels[]=high priority"], null]);

  // On another GitHub host and another machine, the label is written there (each call's host is checked above).
  const far = await editable({ labels: ["P1"] });
  Object.assign(app, { folder: "/b", host: "git.example.com", machine: "far" });
  await far.draw();
  far.panel.setPriority(far.issue(), 1, far.cx);
  await settle();
  assert.deepEqual([far.panel.repo, far.writes], ["git.example.com/me/b", ["POST repos/me/b/issues/1/labels labels[]=P1"]]);
  assert.deepEqual(app.calls.filter(c => c.includes("-X")).map(c => c.on), ["far"], "on the project's machine");
});

test("a label is added and removed from the picker, and a failed write says why and changes nothing", async () => {
  const { panel, cx, writes, issue } = await editable({ labels: ["bug", "documentation"], names: ["bug"] });
  panel.expand(1, cx);
  panel.startPicking(issue(), cx);
  await settle();
  assert.deepEqual(panel.choices(panel.picking).map(c => c.label.name), ["bug", "documentation"]);
  panel.toggleLabel(issue(), { name: "documentation", color: "#000000" }, cx);
  await settle();
  panel.toggleLabel(issue(), { name: "bug", color: "#000000" }, cx);
  await settle();
  assert.deepEqual(writes, ["POST repos/me/a/issues/1/labels labels[]=documentation", "DELETE repos/me/a/issues/1/labels/bug"]);
  assert.deepEqual([issue().names, issue().types], [["documentation"], ["documentation"]], "what the labels say is read again");

  const failing = await editable({ labels: ["bug"], fail: "HTTP 403: Resource not accessible by integration" });
  failing.panel.expand(1, failing.cx);
  failing.panel.toggleLabel(failing.issue(), { name: "bug", color: "#000000" }, failing.cx);
  await settle();
  assert.match(failing.panel.failed.get(1), /Resource not accessible/);
  assert.deepEqual([failing.issue().names, failing.panel.saving.size], [[], 0]);
});

test("editing: Save writes the title and body, and nothing is written when GitHub has changed them since", async () => {
  const { panel, cx, writes, issue, draw } = await editable();
  panel.expand(1, cx);
  panel.startEditing(issue(), cx);
  app.later();
  assert.equal(app.focus, "Description (Markdown)");
  const fields = panel.drafts.get(1);

  // Unchanged, Save only closes the fields; an empty title is refused.
  panel.save(1, cx);
  assert.deepEqual([panel.drafts.get(1) ?? null, writes], [null, []]);
  panel.startEditing(issue(), cx);
  panel.drafts.get(1).title.set_value("  ");
  panel.save(1, cx);
  assert.match(panel.failed.get(1), /title can't be empty/);
  assert.deepEqual(writes, []);
  assert.ok(fields.title.released && fields.body.released, "closed fields are let go");

  panel.drafts.get(1).title.set_value("New title");
  panel.drafts.get(1).body.set_value("New body\n");
  panel.save(1, cx);
  await settle();
  assert.deepEqual(writes.splice(0), ["PATCH repos/me/a/issues/1 title=New title body=New body\n"]);
  assert.deepEqual([panel.drafts.get(1) ?? null, panel.failed.has(1), issue().title, issue().body], [null, false, "New title", "New body"]);

  // Someone else saves meanwhile: the text typed stays, with the reason.
  panel.startEditing(issue(), cx);
  app.issues[0].body = "Theirs";
  panel.drafts.get(1).body.set_value("Mine");
  panel.save(1, cx);
  await settle();
  assert.deepEqual(writes, []);
  assert.match(panel.failed.get(1), /changed on GitHub after you started editing/);
  assert.equal(panel.drafts.get(1).body.value(), "Mine");

  // Another repository closes the fields.
  const open = panel.drafts.get(1);
  app.folder = "/b";
  await draw();
  assert.deepEqual([panel.drafts.get(1) ?? null, open.body.released, panel.failed.size], [null, true, 0]);
});

test("a write shows at once, and what is kept of the repository stays as it was read", async () => {
  const { panel, cx, issue, draw } = await editable({ labels: ["P1", "bug"] });
  app.total = 812;
  panel.refresh(cx, true); await settle();
  // GitHub is slow to answer the read that follows the write.
  const write = app.exec;
  let held = 0;
  app.exec = (cmd, args, o) => args[1] === "graphql" ? (held++, new Promise(() => {})) : write(cmd, args, o);
  panel.expand(1, cx);
  panel.toggleLabel(issue(), { name: "P1", color: "#000000" }, cx);
  await settle();
  assert.deepEqual([issue().priority, held], [1, 1], "its labels are read again before GitHub answers");
  // Back from another repository, the kept issues still say that there are priority labels and how many issues there are.
  app.exec = write;
  app.folder = "/b"; await draw();
  app.folder = "/a"; await draw();
  assert.deepEqual([panel.repo, panel.start, panel.total, issue().priority], ["me/a", "priority", 812, 1]);
});

test("editing writes only what changed, and text typed while it saves stays", async () => {
  const p = await editable({ body: "    code\nmore" });
  const { panel, cx, writes, issue } = p;
  assert.equal(issue().body, "    code\nmore", "the first line's indent is kept");
  panel.expand(1, cx);
  panel.startEditing(issue(), cx);
  panel.drafts.get(1).title.set_value("Renamed");
  panel.save(1, cx);
  await settle();
  assert.deepEqual(writes.splice(0), ["PATCH repos/me/a/issues/1 title=Renamed"]);
  assert.deepEqual([panel.drafts.get(1) ?? null, issue().title, app.issues[0].body], [null, "Renamed", "    code\nmore"]);

  // Typed on while the save runs: the fields stay, and the next Save goes on from what was saved.
  panel.startEditing(issue(), cx);
  let go;
  p.gate = new Promise(done => { go = done; });
  panel.drafts.get(1).title.set_value("Second");
  panel.save(1, cx);
  await settle();
  const fields = panel.drafts.get(1);
  fields.body.set_value("Typed meanwhile");
  p.gate = null; go();
  await settle();
  assert.deepEqual([panel.drafts.get(1) ?? null, fields.base, writes.splice(0)], [fields, { title: "Second", body: "    code\nmore" }, ["PATCH repos/me/a/issues/1 title=Second"]]);
  panel.save(1, cx);
  await settle();
  assert.deepEqual([panel.drafts.get(1) ?? null, panel.failed.has(1), writes.splice(0)], [null, false, ["PATCH repos/me/a/issues/1 body=Typed meanwhile"]]);

  // A space typed at the end of the title counts as typing on.
  panel.startEditing(issue(), cx);
  p.gate = new Promise(done => { go = done; });
  panel.drafts.get(1).title.set_value("Third");
  panel.save(1, cx);
  await settle();
  panel.drafts.get(1).title.set_value("Third ");
  p.gate = null; go();
  await settle();
  assert.equal(panel.drafts.get(1)?.title.value(), "Third ");
  assert.deepEqual(writes.splice(0), ["PATCH repos/me/a/issues/1 title=Third"]);
  panel.save(1, cx);
  assert.deepEqual([panel.drafts.get(1) ?? null, writes], [null, []], "nothing more to save");
});

test("a write belongs to its repository on its machine, and one that ends elsewhere is kept for the way back", async () => {
  const p = await editable({ labels: ["bug"] });
  const { panel, cx, writes, issue, draw } = p;
  let go;
  p.gate = new Promise(done => { go = done; });
  panel.expand(1, cx);
  panel.toggleLabel(issue(), { name: "bug", color: "#000000" }, cx);
  await settle();
  app.folder = "/b"; await draw();
  assert.deepEqual([panel.repo, panel.saving.has(panel.id(1))], ["me/b", false], "me/b's issue 1 is not held by me/a's");
  app.folder = "/a"; await draw();
  panel.askLabel(issue(), "later", cx);
  assert.deepEqual([panel.saving.get(panel.id(1)), panel.asking], ["labels", null], "back on me/a it still is");

  // It ends while me/b shows: me/b's list is left alone, and me/a's kept issues have the label and are read on the way back.
  app.folder = "/b"; await draw();
  p.gate = null; go();
  await settle();
  assert.deepEqual([writes, issue().names, panel.kept("me/a", null).issues[0].names, panel.kept("me/a", null).fetched], [["POST repos/me/a/issues/1/labels labels[]=bug"], [], ["bug"], 0]);
  app.folder = "/a"; await draw(); await settle();
  assert.ok(panel.fetched > 0, "read again");
  assert.deepEqual(issue().names, ["bug"]);
});

test("a change refused halfway is read again, so the card shows what GitHub has", async () => {
  // A priority is an add, then a remove: here the remove is refused.
  const { panel, cx, issue } = await editable({ labels: ["P1", "P2"], names: ["P2"], fail: method => method === "DELETE" ? "HTTP 403: Must have admin rights" : null });
  panel.expand(1, cx);
  await settle();
  panel.setPriority(issue(), 1, cx);
  await settle();
  assert.match(panel.failed.get(1), /admin rights/);
  assert.deepEqual([issue().names, issue().priority, panel.saving.size], [["P2", "P1"], 1, 0]);
});

test("a draft, a question and the label picker stay with the machine they began on", async () => {
  const p = await editable({ labels: ["bug"], body: "Old body" });
  const { panel, cx, writes, issue, draw } = p;
  const to = async machine => { app.machine = machine; await draw(); };
  // Both are known, so the panel goes from one to the other without a stop at no repository.
  await to("box"); await to(null);
  panel.expand(1, cx);
  await settle();
  panel.startEditing(issue(), cx);
  const draft = panel.drafts.get(1);
  draft.title.set_value("Mine");
  panel.save(1, cx); await settle();
  assert.deepEqual([writes.splice(0).length, app.calls.findLast(c => c.includes("PATCH"))?.on], [1, null], "saved where it began");
  panel.startEditing(issue(), cx);
  const left = panel.drafts.get(1);
  left.title.set_value("Not saved");
  await to("box");
  assert.deepEqual([panel.repo, panel.on, panel.drafts.get(1) ?? null, left.title.released, left.body.released], ["me/a", "box", null, true, true]);
  panel.save(1, cx); await settle();
  assert.deepEqual(writes, [], "nothing is written with the other machine's login");

  // The question for a new label, a priority's and the picker's, and the picker itself.
  await to(null);
  panel.setPriority(issue(), 1, cx); await settle();
  assert.equal(panel.asking.name, "priority:P1");
  await to("box");
  assert.equal(panel.asking, null);
  await to(null);
  panel.startPicking(issue(), cx);
  const { filter } = panel.picking;
  panel.askLabel(issue(), "later", cx);
  await to("box");
  assert.deepEqual([panel.asking, panel.picking, filter.released], [null, null, true]);

  // An answer that comes after the switch asks nothing there.
  await to(null);
  panel.setPriority(issue(), 1, cx);
  app.machine = "box"; panel.refresh(cx); await settle();
  assert.deepEqual([panel.on, panel.asking, writes], ["box", null, []]);
});

test("after a refused label write the labels are read again only once the panel shows and is turned on", async () => {
  const lists = () => app.calls.filter(c => c.some(a => /^repos\/[^/]+\/[^/]+\/labels\?/.test(a)) && !c.includes("-X")).length;
  const refused = { labels: ["bug"], fail: () => "HTTP 403: Must have admin rights" };
  for (const [how, away, back] of [["the panel hidden", { layout: tree({ hidden: true }) }, { layout: tree() }], ["the window hidden", { visible: false }, { visible: true }],
    ["turned off", { shared: { "powertools.features": { issues: false } } }, { shared: {} }]]) {
    const { panel, cx, issue, draw } = await editable(refused);
    panel.expand(1, cx); await settle();
    const before = lists();
    panel.toggleLabel(issue(), { name: "bug", color: "#000000" }, cx);
    Object.assign(app, away);
    await settle(); await draw();
    assert.deepEqual([panel.failed.size, lists(), panel.labels() !== undefined], [1, before, false], `${how}: not read`);
    Object.assign(app, back);
    await draw(); await settle();
    assert.deepEqual([lists(), Array.isArray(panel.labels())], [before + 1, true], `${how}: read once it shows`);
    await draw(); await settle();
    assert.equal(lists(), before + 1, `${how}: only once`);
  }
});

test("each issue keeps a draft of its own", async () => {
  const p = await editable();
  const { panel, cx, writes } = p;
  app.issues.push(node(2)); panel.refresh(cx, true); await settle();
  const [one, two] = [1, 2].map(n => panel.issues.find(i => i.number === n));
  panel.startEditing(one, cx);
  const first = panel.drafts.get(1);
  first.title.set_value("Mine");
  panel.startEditing(two, cx);
  panel.startEditing(one, cx);
  assert.deepEqual([panel.drafts.get(1), first.title.value(), first.title.released], [first, "Mine", undefined]);
  panel.stopEditing(2);
  panel.save(1, cx); await settle();
  assert.deepEqual([writes, panel.drafts.size], [["PATCH repos/me/a/issues/1 title=Mine"], 0]);
});

test("labels are kept per machine, and a read overtaken by a later one isn't kept", async () => {
  const p = await editable({ labels: ["bug"] });
  const { panel, cx, draw } = p;
  const names = () => panel.labels()?.map?.(l => l.name), to = async machine => { app.machine = machine; await draw(); await draw(); await settle(); };
  await to("box"); await to(null);
  // A read overtaken by a newer one, or by a reload that waits for the panel to show, isn't kept.
  const run = app.exec, answers = [];
  app.exec = (cmd, args, o) => !args.includes("-X") && args.some(a => /^repos\/[^/]+\/[^/]+\/labels\?/.test(a))
    ? new Promise(done => { const labels = app.labels; answers.push(() => done({ code: 0, stdout: labels.map(name => JSON.stringify({ name, color: "000000" })).join("\n"), stderr: "" })); }) : run(cmd, args, o);
  panel.expand(1, cx);
  app.labels = ["bug", "new"];
  panel.labelsAgain("me/a", null, cx);
  answers[1](); await settle();
  answers[0](); await settle();
  assert.deepEqual(names(), ["bug", "new"], "the later read stays");
  panel.repoLabels.clear(); panel.loadLabels(cx);
  app.visible = false; app.labels = ["newest"];
  panel.labelsAgain("me/a", null, cx);
  answers[2](); await settle();
  assert.equal(panel.labels(), undefined);
  app.visible = true; app.exec = run;
  await draw(); await settle();
  assert.deepEqual(names(), ["newest"]);

  // The other machine's login reads its own, also for a card that is still unfolded.
  app.labels = ["box's"];
  await to("box");
  assert.deepEqual([panel.expanded.has(1), names()], [true, ["box's"]]);
  await to(null);
  assert.deepEqual(names(), ["newest"]);
});

test("a write that ends out of sight reads nothing until the panel shows", async () => {
  for (const fail of [undefined, () => "HTTP 502"]) {
    const p = await editable({ labels: ["bug"], fail });
    const { panel, cx, issue, draw, ran } = p, run = app.exec;
    let go;
    const gate = new Promise(done => { go = done; });
    app.exec = async (cmd, args, o) => { if (args.includes("-X")) await gate; return run(cmd, args, o); };
    panel.toggleLabel(issue(), { name: "bug", color: "#000000" }, cx); await settle();
    app.visible = false; app.folder = "/new"; ran();
    go(); await settle(); await draw();
    assert.deepEqual([ran(), panel.saving.size], [[], 0], "nothing runs, not even git for the folder not seen before");
    // Back in the first folder it is read, though its issues were read just now.
    app.folder = "/a"; app.visible = true;
    await draw(); await settle();
    assert.equal(reads(ran()), 1);
    assert.deepEqual(issue().names, fail ? [] : ["bug"]);
  }
});
