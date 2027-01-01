// node --test packages/git-panel/mods/git-panel/switch.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { events, functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";
import * as git from "./git.js";
import { sections } from "./refs.js";
import { Rows } from "./rows.js";

const source = name => new URL(`./${name}.js`, import.meta.url);
const plain = (value) => JSON.parse(JSON.stringify(value));

// The panel with these refs. `menu(sha)` opens the menu of a commit as a right-click does and gives
// its items, and `asked()` is the request the last chosen one left.
const fixture = ({ heads = [], remotes = [], tags = [], branch = "main", oid = null, commits, root = "/repo", ...host }) => {
  let overlay, requested;
  const { rows, any, height } = functionsFrom(source("menu"), { forgeOf: () => ({}), openOverlay() {}, ops: { request: (r) => { requested = r; } } }, ["rows", "any", "height"]);
  const panel = view(source("main"), {
    git, any, height, openOverlay: (data) => { overlay = data; },
    focused: () => ({ tab: "tab", pane: "pane" }), run() {}, ...host,
    lanes: (list) => ({ rows: list.map(() => ({ lane: 0, lines: [] })), width: 1 }),
  });
  Object.assign(panel, { root, on: null, heads, remotes, tags, remoteNames: ["origin"], hub: null, sel: null, status: { branch, oid, staged: [], unstaged: [] } });
  panel.history(commits.map((sha) => ({ sha, parents: [], subject: "A commit" })), false, 1000);
  const menu = (sha) => { panel.rowMenu(sha, panel.pills.get(sha)); return rows(overlay.props.menu); };
  return { panel, menu, rows, opened: () => overlay, asked: () => plain(requested) };
};
const head = (name, sha, more) => ({ name, sha, upstream: null, checkedOut: false, ...more });
const remote = (name, sha) => ({ name: `origin/${name}`, remote: "origin", branch: name, sha });
const A = "a".repeat(40), B = "b".repeat(40), C = "c".repeat(40);
const moves = (list) => plain(list.filter((r) => /^(Switch|Go) to/.test(r.label ?? "")).map((r) => r.label));

test("a commit's menu switches to the branch on it, and not to the one HEAD is on", () => {
  const { menu, asked } = fixture({ commits: [A, B, C], oid: A, heads: [head("main", A), head("side", B)], tags: [{ name: "v1", sha: C }] });
  assert.deepEqual(moves(menu(A)), []);
  assert.deepEqual(moves(menu(C)), [], "a tag is no branch");

  const list = menu(B), labels = list.map((r) => r.label);
  assert.deepEqual(moves(list), ["Switch to branch"]);
  assert.equal(labels.indexOf("New branch here…"), labels.indexOf("Switch to branch") + 1);
  // One line above the group, whether or not there is a branch to switch to.
  assert.deepEqual(plain(list.filter((r) => r.rule).map((r) => r.label)), ["Switch to branch"]);
  assert.deepEqual(plain(menu(A).filter((r) => r.rule).map((r) => r.label)), ["New branch here…"]);

  list.find((r) => r.label === "Switch to branch").act();
  assert.deepEqual(asked(), { root: "/repo", on: null, op: "switch", branch: "side", expect: { refs: [["refs/heads/side", B]] } });
});

test("several branches on a commit are named, and one open in another worktree is gone to", () => {
  const { menu, asked } = fixture({ commits: [A], oid: A, heads: [head("main", A), head("one", A), head("two", A, { checkedOut: true })] });
  const list = menu(A);
  assert.deepEqual(moves(list), ["Switch to one", "Go to open checkout of two"]);
  list.find((r) => r.label === "Go to open checkout of two").act();
  assert.deepEqual(asked(), { root: "/repo", on: null, op: "open-checkout", branch: "two" });

  const alone = fixture({ commits: [A, B], oid: A, heads: [head("main", A), head("two", B, { checkedOut: true })] });
  assert.deepEqual(moves(alone.menu(B)), ["Go to open checkout"]);
});

test("a remote branch leads to the local one that tracks it, or to a new one", () => {
  const { menu, asked } = fixture({
    commits: [A, B, C], oid: A,
    heads: [head("main", A, { upstream: "origin/main" }), head("mine", A, { upstream: "origin/topic" }), head("taken", A), head("synced", C, { upstream: "origin/synced" })],
    remotes: [remote("main", B), remote("topic", B), remote("new", B), remote("taken", B), remote("synced", C)],
  });
  // origin/main belongs to the branch HEAD is on, and the name of origin/taken is another branch's.
  const list = menu(B);
  assert.deepEqual(moves(list), ["Switch to mine", "Switch to origin/new"]);
  list.find((r) => r.label === "Switch to origin/new").act();
  assert.deepEqual(asked(), {
    root: "/repo", on: null, op: "pick-branch", row: { name: "origin/new", branch: "new", ref: "refs/remotes/origin/new", remote: true },
    expect: { branch: "main", refs: [["refs/remotes/origin/new", B]] },
  });
  // In the same place as its remote branch it is one label, and one branch.
  assert.deepEqual(moves(menu(C)), ["Switch to branch"]);
});

function repository(t) {
  let root = realpathSync(mkdtempSync(join(tmpdir(), "git-panel-switch-")));
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  // Without Git's own variables. A hook in a linked worktree gets GIT_DIR, and with it these
  // commands would run against the checkout the tests are in, not the folder made for them.
  const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)));
  const env = { ...own, GIT_CONFIG_GLOBAL: join(root, "empty.config"), GIT_CONFIG_NOSYSTEM: "1" };
  const calls = [];
  const exec = async (command, args, o = {}) => {
    if (command === "git" && args.includes("for-each-ref")) calls.push("check");
    if (command === "git" && args.includes("--literal-pathspecs")) calls.push("write");
    const r = spawnSync(command, args, { cwd: o.cwd, env, encoding: "utf8" });
    if (r.error) throw r.error;
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const run = (...args) => {
    const r = spawnSync("git", args, { cwd: root, env, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const commit = (text) => { writeFileSync(join(root, "story.txt"), text); run("add", "."); run("commit", "-qm", text); return run("rev-parse", "HEAD"); };
  run("init", "-q", "-b", "main");
  root = run("rev-parse", "--show-toplevel");
  run("config", "user.name", "Fixture"); run("config", "user.email", "fixture@example.invalid");
  const first = commit("First");
  run("switch", "-qc", "side");
  const side = commit("Side");
  run("switch", "-q", "main");
  run("remote", "add", "origin", root);
  run("update-ref", "refs/remotes/origin/topic", first);

  const sh = (args, o) => exec("sh", args, o);
  const { guard, probe } = functionsFrom(source("git-guard"), { exec, sh }, ["guard", "probe"]);
  const { perform } = functionsFrom(source("ops"), { exec, guard, probe, READ: git.READ, sh }, ["perform"]);
  return { root, run, first, side, sh, perform, calls };
}

test("the menu's requests switch a real repository, and a branch that moved is left alone", async (t) => {
  const { root, run, first, side, perform, calls } = repository(t);
  const { panel, menu, asked } = fixture({
    commits: [side, first], oid: first, root, ops: { perform },
    heads: [head("main", first), head("side", side)], remotes: [remote("topic", first)],
  });
  Object.assign(panel, { drafts: new Map(), writers: new Map(), refresh() {}, draftKey: JSON.stringify([null, root]) });
  const cx = { notify() {} };
  const choose = async (sha, label) => {
    menu(sha).find((r) => r.label === label).act();
    await panel.act(asked(), cx);
    return panel.note?.error ?? null;
  };

  assert.equal(await choose(side, "Switch to branch"), null);
  assert.equal(run("branch", "--show-current"), "side");
  run("switch", "-q", "main");
  assert.equal(await choose(first, "Switch to origin/topic"), null);
  assert.equal(run("branch", "--show-current"), "topic");
  assert.equal(run("rev-parse", "--abbrev-ref", "topic@{upstream}"), "origin/topic");
  assert.deepEqual(calls, ["write", "write"], "the commit menu needs no tracker check");

  run("switch", "-q", "main");
  run("branch", "-f", "side", first);
  assert.match(await choose(side, "Switch to branch"), /not what it was a moment ago/);
  assert.equal(run("branch", "--show-current"), "main");
});

// Draw the Refs list, keeping the right-clicks and the buttons of the row under the pointer.
// Read the same refs as the panel, including Git's indication of an open checkout.
function refsPanel({ root, run, first, side, perform }, host = {}) {
  const right = new Map(), buttons = new Map(), requests = [];
  const element = () => {
    let id;
    const el = new Proxy({}, { get: (_, method) => (...args) => {
      if (method === "id") id = args[0];
      if (method === "on_mouse_down" && args[0] === "right") right.set(id, args[1]);
      return el;
    } });
    return el;
  };
  const tool = (_t, id, label, act, { icon, tip }) => buttons.set(id, { label, act, icon, tip });
  const remoteNames = run("remote").split("\n");
  const read = () => git.parseRefs(run(...git.refArgs), remoteNames);
  const branch = run("branch", "--show-current") || null;
  const { panel, rows, opened, asked } = fixture({
    root, commits: [first, side], branch, oid: run("rev-parse", "HEAD"), ...read(),
    sections, settings: () => ({}), div: element, h_flex: element, v_flex: element, svg: element,
    C: { heading: element, icon: element, filter: element, tool }, Scrollbar: { vertical: element },
    ops: { perform(r) { requests.push(plain(r)); return perform(r); } }, ...host,
  });
  const handle = { is_focused: () => true }, refs = new Rows(handle, { scroll_to_item() {} });
  Object.assign(panel, {
    view: "refs", handle, lists: { refs }, draws: 0, remoteNames, query: "", stashes: [],
    folded: Object.fromEntries(remoteNames.map(name => ["remote:" + name, false])),
    drafts: new Map(), draftKey: panel.draftId(null, root), refresh() {},
  });
  const { cx, settle } = events();
  const draw = (hot) => {
    right.clear(); buttons.clear();
    panel.hot = hot && "git-r-" + hot;
    panel.draws++;
    panel.refs({});
  };
  const menu = (name, byKey = false) => {
    const id = "git-r-" + name;
    if (byKey) {
      refs.go(refs.rows.findIndex(row => row.id === id));
      assert.ok(panel.listKey({ key: "m" }, cx));
    } else right.get(id)();
    const m = opened().props.menu;
    assert.equal(m.name, name);
    assert.equal(m.refocus, byKey);
    return rows(m);
  };
  return { panel, draw, menu, buttons, opened, read, requests, asked, cx, settle };
}

test("Refs switches to the branch tracking the remote ref and checks both tips as the menu saw them", async t => {
  const repo = repository(t), { run, first, side } = repo;
  run("branch", "--track", "mine", "origin/topic");
  run("branch", "-f", "mine", side);
  run("branch", "topic", first); // The name is in use, but the tracker takes precedence.
  const { panel, draw, menu, opened, asked, read, requests, buttons, cx, settle } = refsPanel(repo);
  const track = panel.trackingOf.bind(panel);
  let lookups = 0;
  panel.trackingOf = r => { lookups++; return track(r); };
  draw();
  assert.equal(lookups, 0, "don't scan local branches per row");
  const list = menu("origin/topic");
  const expect = { branch: "main", refs: [["refs/remotes/origin/topic", first], ["refs/heads/mine", side]] };
  // The panel reads the new local tip while the menu stays open.
  run("branch", "-f", "mine", first);
  panel.heads = read().heads;
  list[1].act();
  assert.equal(asked().op, "pick-branch");
  assert.deepEqual(asked().expect, expect);
  assert.equal(lookups, 1);
  assert.equal(opened().props.menu.taken, false);
  assert.deepEqual(plain(opened().props.menu.tracking), { name: "mine", sha: side, checkedOut: false });
  assert.equal(list[1].label, "Switch to “mine”");
  assert.equal(list[1].tip, "mine");
  assert.equal(list[1].key, "S");
  assert.equal(list[2].rule, true);
  assert.equal(opened().height, 12 + 24 + 4 * 31 + 9);
  await panel.act(asked(), cx);
  assert.deepEqual(requests.at(-1).expect, { ...expect,
    remoteTarget: { ref: "refs/remotes/origin/topic", branch: "topic", local: "mine" },
  }, "keep the original local tip just once");
  assert.match(panel.note.error, /refs\/heads\/mine is not what it was/);
  assert.equal(run("branch", "--show-current"), "main");
  list.find(row => row.label === "Review branch…").act();
  assert.equal(asked().op, "choose-review-base");
  assert.equal(asked().branch, "refs/remotes/origin/topic");

  run("branch", "-f", "mine", side);
  panel.heads = read().heads;
  draw("origin/topic");
  assert.equal(buttons.get("git-r-origin/topic-switch").tip, "Switch to mine (S)");
  panel.repo = { root: repo.root, gitDir: repo.root + "/.git", project: repo.root };
  draw("origin/topic");
  assert.equal(buttons.get("git-r-origin/topic-switch").tip, "Switch to mine… (S)");
  panel.repo = null;
  menu("origin/topic", true)[1].act();
  run("update-ref", "refs/remotes/origin/topic", side);
  // S starts with just the remote ref. It still adds the local tip once.
  assert.ok(panel.listKey({ key: "s" }, cx));
  await settle();
  assert.equal(requests.length, 2);
  assert.deepEqual(requests.at(-1).expect, expect);
  await panel.act(asked(), cx);
  assert.match(panel.note.error, /refs\/remotes\/origin\/topic is not what it was/);
  assert.equal(run("branch", "--show-current"), "main");

  run("update-ref", "refs/remotes/origin/topic", first);
  menu("origin/topic")[1].act();
  await panel.act(asked(), cx);
  assert.equal(run("branch", "--show-current"), "mine");
  assert.equal(run("rev-parse", "HEAD"), side);
  assert.deepEqual(repo.calls, ["check", "write"]);
});

for (const [change, target, args] of [
  ["a branch of the same name starts tracking it", "mine", ["--track", "topic", "origin/topic"]],
  ["the local branch loses its upstream", "mine", ["--unset-upstream", "mine"]],
  ["the local branch tracks another ref", "mine", ["--set-upstream-to=side", "mine"]],
  ["a local branch starts tracking it", null, ["--track", "other-local", "origin/topic"]],
]) for (const refreshed of [true, false]) {
  test(`Refs refuses a changed target when ${change} (${refreshed ? "refreshed" : "stale panel"})`, async t => {
    const repo = repository(t), { run, side } = repo;
    run("update-ref", "refs/remotes/origin/topic", side);
    if (target) run("branch", "--track", target, "origin/topic");
    const { panel, draw, menu, read, asked, requests, cx } = refsPanel(repo);
    draw();
    const item = menu("origin/topic")[1];
    assert.equal(item.label, target ? "Switch to “mine”" : "Switch to it as “topic”");
    run("branch", ...args);
    if (refreshed) panel.heads = read().heads;
    // The tips the menu saw still match. Only the choice of local branch changed.
    const state = () => [run("branch", "--show-current"), run("rev-parse", "HEAD"),
      run("hash-object", "story.txt"), run("branch", "--list", "topic")];
    const before = state();
    item.act();
    await panel.act(asked(), cx);
    assert.deepEqual(state(), before);
    assert.equal(asked().target, target);
    assert.equal(requests.length, refreshed ? 0 : 1, "only an outdated panel reaches perform()");
    assert.deepEqual(repo.calls, refreshed ? [] : ["check"]);
    if (!refreshed) assert.equal(panel.note.refresh, true);
    assert.match(panel.note.error, /branch list changed/i);
  });
}

test("Refs stops if it can't check the tracking branches", async () => {
  const { refused } = functionsFrom(source("ops"), { guard: () => null, probe() {} }, ["refused"]);
  const remoteTarget = { ref: "refs/remotes/origin/topic", branch: "topic", local: null };
  const calls = [];
  const result = await refused({ op: "track", expect: { remoteTarget } }, args => {
    calls.push(plain(args));
    return { code: 1, stdout: "" };
  });
  assert.deepEqual(calls, [["for-each-ref", "--format=%(refname)%1f%(upstream)%00", "refs/heads"]]);
  assert.deepEqual(plain(result), { error: "Couldn't check the branch list.", refresh: true });
});

for (const [name, tags] of [
  ["origin/topic", ["origin/topic"]],
  ["origin/topic", ["origin/topic", "remotes/origin/topic"]],
  ["remotes/origin/topic", []],
  ["refs/remotes/origin/topic", []],
  ["origin/review/topic", ["origin/review/topic"]],
]) {
  test(`Refs matches the full upstream of ${name} with ${tags.length} like-named tags`, async t => {
    const repo = repository(t), { root, run, side } = repo;
    const ref = "refs/remotes/" + name, remote = name.split("/")[0];
    if (remote !== "origin") run("remote", "add", remote, root);
    if (name === "origin/review/topic")
      run("config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/review/*");
    run("update-ref", ref, side);
    run("branch", "--track", "mine", ref);
    for (const tag of tags) run("tag", tag);
    const { panel, draw, menu, asked, cx } = refsPanel(repo);
    const mine = panel.heads.find(h => h.name === "mine");
    if (name === "origin/topic" && tags.length === 1) assert.equal(mine.upstream, "remotes/origin/topic");
    draw();
    if (name !== "origin/topic") assert.equal(menu("origin/topic")[1].label, "Switch to it as “topic”");
    const item = menu(name)[1];
    assert.equal(item.label, "Switch to “mine”");
    assert.equal(mine.upstreamRef, ref);
    item.act();
    await panel.act(asked(), cx);
    assert.equal(run("branch", "--show-current"), "mine");
    assert.equal(run("branch", "--list", "topic"), "");
  });
}

test("Refs never mistakes a local upstream for a remote with the same short name", t => {
  const repo = repository(t), { run } = repo;
  run("config", "core.warnAmbiguousRefs", "false");
  run("branch", "origin/topic");
  run("branch", "--track", "mine", "refs/heads/origin/topic");
  const { panel, draw, menu } = refsPanel(repo);
  const mine = panel.heads.find(h => h.name === "mine");
  assert.equal(mine.upstream, "origin/topic");
  draw();
  assert.equal(menu("origin/topic")[1].label, "Switch to it as “topic”");
  assert.equal(mine.upstreamRef, "refs/heads/origin/topic");
});

test("Refs prefers a namesake tracker and otherwise takes the first one at write time too", async t => {
  const repo = repository(t), { run } = repo;
  for (const name of ["mine", "yours"]) run("branch", "--track", name, "origin/topic");
  for (const name of ["mine", "topic"]) {
    if (name === "topic") run("branch", "--track", name, "origin/topic");
    const { draw, menu, asked, panel, cx } = refsPanel(repo);
    draw();
    menu("origin/topic")[1].act();
    assert.equal(asked().target, name);
    await panel.act(asked(), cx);
    assert.equal(run("branch", "--show-current"), name);
    run("switch", "-q", "main");
  }
  assert.deepEqual(repo.calls, ["check", "write", "check", "write"]);
});

test("Refs distinguishes an ambiguous upstream from a remote named remotes", () => {
  const { panel } = fixture({ commits: [A] });
  const tracked = head("mine", A, { upstream: "remotes/origin/topic", remote: "remotes", remoteBranch: "origin/topic" });
  panel.heads = [tracked];
  assert.equal(panel.trackingOf(remote("topic", A)), undefined);
  assert.equal(panel.trackingOf({ name: "remotes/origin/topic", branch: "origin/topic" }), tracked);
  // The split also has to agree when the remote's name contains a slash.
  panel.heads = [{ ...tracked, remote: "remotes/origin", remoteBranch: "topic" }];
  assert.equal(panel.trackingOf(remote("topic", A)), undefined);
  panel.heads = [{ ...tracked, upstream: "remotes/origin/team/topic", remote: "origin/team", remoteBranch: "topic" }];
  assert.equal(panel.trackingOf(remote("team/topic", A)), undefined);
  panel.heads = [{ ...tracked, upstream: "origin/topic", upstreamRef: null }];
  assert.equal(panel.trackingOf(remote("topic", A)), undefined);
  panel.heads = [{ ...tracked, upstreamRef: "refs/remotes/origin/topic" }];
  assert.equal(panel.trackingOf({ name: "other/topic", ref: "refs/remotes/origin/topic" }), panel.heads[0]);
});

test("Refs checks the remote tip and that HEAD is still detached before creating a tracking branch", async t => {
  const repo = repository(t), { run, first, side } = repo;
  const ref = "refs/remotes/origin/new";
  run("update-ref", ref, side);
  run("switch", "--detach", "-q", first);
  const { draw, menu, asked, requests, panel, cx } = refsPanel(repo);
  draw();
  const item = menu("origin/new", true)[1];
  item.act();
  run("update-ref", ref, first);
  await panel.act(asked(), cx);
  assert.equal(run("branch", "--list", "new"), "");
  assert.match(panel.note.error, /refs\/remotes\/origin\/new is not what it was/);
  assert.equal(item.key, "S");
  assert.equal(asked().op, "pick-branch");
  assert.deepEqual(asked().row, { name: "origin/new", branch: "new", ref, remote: true });
  assert.deepEqual(asked().expect, { branch: null, refs: [[ref, side]] });
  run("update-ref", ref, side);
  run("switch", "-q", "main");
  await panel.act(asked(), cx);
  assert.match(panel.note.error, /branch changed/);
  assert.equal(run("branch", "--list", "new"), "");
  run("switch", "--detach", "-q", first);
  await panel.act(asked(), cx);
  assert.equal(requests.at(-1).name, ref);
  assert.deepEqual(requests.at(-1).expect.remoteTarget, { ref, branch: "new", local: null });
  assert.deepEqual(repo.calls, ["check", "write"]);
  assert.equal(run("branch", "--show-current"), "new");
  assert.equal(run("rev-parse", "--symbolic-full-name", "@{upstream}"), ref);
});

for (const warn of [true, false]) {
  test(`Refs refuses a tag named like the full remote ref (warnAmbiguousRefs=${warn})`, async t => {
    const repo = repository(t), { run, side } = repo;
    const ref = "refs/remotes/origin/topic";
    run("config", "core.warnAmbiguousRefs", String(warn));
    run("update-ref", ref, side);
    const { panel, draw, menu, asked, cx } = refsPanel(repo);
    draw();
    menu("origin/topic")[1].act();
    run("tag", ref, "HEAD");
    const state = () => ({ head: run("rev-parse", "HEAD"), branch: run("symbolic-ref", "HEAD"),
      index: run("show", ":story.txt"), file: run("hash-object", "story.txt"), branches: run("branch", "--list") });
    const before = state();
    await panel.act(asked(), cx);
    assert.deepEqual(state(), before);
    assert.deepEqual(repo.calls, ["check"]);
    assert.equal(panel.note.error, "“origin/topic” is ambiguous: nothing was done");
    assert.equal(panel.note.refresh, true);
  });
}

for (const tags of [["origin/topic"], ["origin/topic", "remotes/origin/topic"]]) {
  test(`Refs can track a remote when ${tags.length} shorter names are tags`, async t => {
    const repo = repository(t), { run, side } = repo;
    run("update-ref", "refs/remotes/origin/topic", side);
    for (const tag of tags) run("tag", tag, "HEAD");
    const { panel, draw, menu, asked, cx } = refsPanel(repo);
    draw();
    menu("origin/topic")[1].act();
    await panel.act(asked(), cx);
    assert.equal(run("branch", "--show-current"), "topic");
    assert.equal(run("rev-parse", "HEAD"), side);
    assert.equal(run("for-each-ref", "--format=%(upstream)", "refs/heads/topic"), "refs/remotes/origin/topic");
  });
}

test("tracking needs an exact, successful lookup only for a full remote ref", async () => {
  const { refused } = functionsFrom(source("ops"), { guard: () => null, probe() {} }, ["refused"]);
  const name = "refs/remotes/origin/topic", request = { op: "track", name };
  for (const [code, stdout] of [[1, name], [0, "refs/tags/" + name]]) {
    const result = await refused(request, args => {
      assert.deepEqual(plain(args), ["-c", "core.warnAmbiguousRefs=true", "rev-parse", "--symbolic-full-name", "--verify", name]);
      return { code, stdout };
    });
    assert.deepEqual(plain(result), { error: "“origin/topic” is ambiguous: nothing was done", refresh: true });
  }
  assert.equal(await refused({ op: "track", name: "origin/topic" }, assert.fail), null);
  assert.equal(await refused({ op: "switch", name }, assert.fail), null);
});

test("Refs omits the current branch's switch and the line above Show in graph", t => {
  const repo = repository(t), { run, first } = repo;
  run("update-ref", "refs/remotes/origin/main", first);
  run("branch", "--set-upstream-to=origin/main", "main");
  const { draw, menu, opened, buttons } = refsPanel(repo);
  draw("origin/main");
  const list = menu("origin/main");
  assert.deepEqual(moves(list), []);
  assert.equal(list[1].label, "Show in graph");
  assert.equal(list[1].rule, false);
  assert.equal(opened().height, 12 + 24 + 3 * 31);
  assert.equal(buttons.size, 0);
});

test("Refs refuses a namesake tracking a different remote, without sending the keyboard to a dialog", async t => {
  const repo = repository(t), { root, run, first, side } = repo;
  run("remote", "add", "upstream", root);
  run("update-ref", "refs/remotes/origin/main", first);
  run("update-ref", "refs/remotes/upstream/main", side);
  run("branch", "--set-upstream-to=origin/main", "main");
  run("switch", "-q", "side");
  const { panel, draw, menu, opened, asked, requests, buttons, cx } = refsPanel(repo);
  for (const mapping of [null, { root, gitDir: root + "/.git", project: root }]) {
    panel.repo = mapping;
    draw("upstream/main");
    const button = buttons.get("git-r-upstream/main-switch");
    assert.equal(button.label, "Switch");
    assert.equal(button.tip, "Switch to it as main (S)");
    const item = menu("upstream/main", true)[1];
    item.act();
    await panel.act(asked(), cx);
    assert.equal(run("branch", "--show-current"), "side");
    assert.match(panel.note.error, /Local branch “main” already exists with a different upstream/);
    assert.equal(opened().kind, "popup");
    assert.equal(opened().props.menu.taken, true);
    assert.equal(item.key, "S");
    assert.ok(!item.away && !item.label.endsWith("…"));
    assert.equal(requests.length, 0);
  }
});

test("Refs goes to a linked checkout from the remote menu, the row button and S", async t => {
  const repo = repository(t), { root, run, sh } = repo;
  const linked = root + "/linked", ran = [];
  run("branch", "--track", "mine", "origin/topic");
  const checkout = functionsFrom(source("checkout"), {
    sh, spaces: () => [{ id: "space", tabs: [{ id: "other" }] }],
    panes: () => [{ tab: "other", pane: "target", terminal: "shell", cwd: linked }],
  }, ["find"]);
  const { panel, draw, menu, asked, requests, buttons, cx, settle, read } = refsPanel(repo, {
    checkout, run: (command, args) => ran.push([command, plain(args)]),
  });
  panel.key = () => root;
  const focus = [["tab.select", { id: "other" }], ["pane.focus", { pane: "target" }]];
  draw();
  const before = menu("origin/topic")[1];
  assert.equal(before.label, "Switch to “mine”");
  run("worktree", "add", "-q", linked, "mine");
  panel.heads = read().heads;
  before.act();
  await panel.act(asked(), cx);
  assert.deepEqual(ran.splice(0), focus);
  assert.equal(requests.length, 0);
  draw("origin/topic");
  const item = menu("origin/topic", true)[1];
  assert.match(item.label, /^Go to open checkout/);
  assert.equal(item.tip, "mine");
  assert.deepEqual([item.icon, item.key], ["open", "S"]);
  item.act();
  assert.deepEqual(asked(), { root, on: null, op: "open-checkout", branch: "mine" });
  await panel.act(asked(), cx);
  panel.repo = { root, gitDir: root + "/.git", project: root };
  draw("origin/topic");
  assert.ok(buttons.has("git-r-origin/topic-open"));
  const button = buttons.get("git-r-origin/topic-open");
  assert.equal(button.label, "Go to");
  assert.equal(button.icon, "mods/git-panel/open.svg");
  assert.match(button.tip, /open \(S\)$/);
  button.act(cx);
  await settle();
  assert.ok(panel.listKey({ key: "s" }, cx));
  await settle();
  assert.deepEqual(ran, [...focus, ...focus, ...focus]);
  assert.equal(requests.length, 0);
  assert.equal(run("branch", "--show-current"), "main");
});
