import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { events, functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";
import * as git from "./git.js";
import * as gitPath from "./git-path.js";
import { layout as lanes } from "./lanes.js";
import * as diff from "../../../git-diff/mods/git-diff/diff.js";
import * as history from "../../../git-diff/mods/git-diff/history.js";
import * as review from "../../../git-diff/mods/git-diff/review.js";
import * as syntax from "../../../git-diff/mods/git-diff/syntax.js";
import * as wrap from "../../../git-diff/mods/git-diff/wrap.js";

const source = name => new URL(name + ".js", import.meta.url);

function fixture(t) {
  const base = realpathSync.native(mkdtempSync(join(tmpdir(), "bare git "))).replaceAll("\\", "/");
  t.after(() => rmSync(base, { recursive: true, force: true, maxRetries: 3 }));
  const root = base + "/files", project = root + "/.config/helpers", gitDir = base + "/it's bare";
  mkdirSync(project, { recursive: true });
  const own = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  const env = { ...own, GIT_CONFIG_GLOBAL: base + "/empty.config", GIT_CONFIG_NOSYSTEM: "1" };
  const writes = [];
  const exec = (command, args, { cwd = base } = {}) => {
    if (command === "git" && args.includes("--literal-pathspecs")) writes.push(args);
    const r = spawnSync(command, args, { cwd, env, encoding: "utf8" });
    if (r.error) throw r.error;
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const run = (...args) => {
    const r = exec("git", args, { cwd: root });
    assert.equal(r.code, 0, r.stderr);
    return r.stdout.trim();
  };
  const dot = (...args) => run("--git-dir", gitDir, "--work-tree", root, ...args);
  const put = (path, text) => writeFileSync(join(root, path), text + "\n");
  run("init", "--bare", "-b", "main", gitDir);
  dot("config", "user.name", "Fixture");
  dot("config", "user.email", "fixture@example.invalid");
  put(".profile", "old");
  put(".config/helpers/readme", "helper");
  dot("add", "--", ".profile", ".config/helpers/readme");
  dot("commit", "-m", "Initial");
  put(".profile", "new");
  put("private", "untracked");
  const state = {};
  const host = {
    openOverlay: data => { state.dialog = data.props; },
    ...gitPath,
    exec, sh: (args, options) => exec("sh", args, options), home: () => root, appHome: () => base, readTextFile: async () => null,
    shared: key => state[key], setShared: (key, value) => { state[key] = value; }, ...git,
  };
  const settings = functionsFrom(source("../../../powertools-settings/mods/powertools-settings/repositories"), { ...host }, ["saved", "save", "forget"]);
  const helpers = functionsFrom(source("./git-guard"), { ...host }, ["probe", "mapping", "guard", "gitArgs", "gitScript"]);
  const ops = functionsFrom(source("./ops"), { ...host, ...helpers }, ["perform", "probe", "request", "take"]);
  const worktrees = functionsFrom(source("./worktrees"), { ...host, ...helpers }, ["list", "open", "create", "directory"]);
  const { cx, settle } = events();
  const panel = view(source("./main"), { ...host, ...helpers, git, lanes, ops, worktrees });
  Object.assign(panel, {
    pin: { cwd: project, on: null }, input: { value: () => "" }, find: { value: () => "" },
    drafts: new Map(), pending: {}, choice: {}, tasks: [], bad: new Set(), surveys: new Map(),
  });
  const refresh = async () => {
    panel.refresh(cx);
    await settle();
    assert.equal(panel.error, null);
  };
  const external = { root, project, gitDir };
  const perform = (op, more = {}) => ops.perform({ op, root, repo: external, on: null, expect: { branch: "main" }, ...more });
  return { ...host, ...helpers, root, gitDir, project, external, dot, put, settings, panel, refresh, perform, ops, worktrees, cx, settle, state, writes };
}

test("the connected worktree asks before a switch and checks the same branch again after confirmation", async t => {
  const { settings, external, panel, refresh, dot, state, ops, cx, settle } = fixture(t);
  dot("branch", "topic");
  assert.equal(await settings.save(external), null);
  await refresh();
  const sha = panel.status.oid;
  const { rows } = functionsFrom(source("./menu"), { ops, forgeOf: () => ({}) }, ["rows"]);
  const switchTo = async () => {
    const menu = rows({ ...panel.about(), kind: "branch", name: "topic", sha, refocus: true });
    menu.find(row => row.label === "Switch to branch…").act();
    await panel.act(ops.take(() => true), cx);
    assert.equal(dot("branch", "--show-current"), "main");
    const { confirm, refocus } = state.dialog;
    assert.equal(refocus, true);
    assert.equal(confirm.button, "Switch");
    assert.match(confirm.detail, /topic.*outside the project folder/);
    assert.ok(confirm.detail.includes(external.root));
    assert.deepEqual(structuredClone(confirm.request.expect), { branch: "main", refs: [["refs/heads/topic", sha], ["HEAD", sha]] });
  };
  const dialog = view(source("./confirm"), { ops, props: () => state.dialog, closeOverlay: () => { state.dialog = null; } });
  const accept = async () => {
    dialog.yes();
    await panel.act(ops.take(() => true), cx);
    await settle();
  };
  await switchTo();
  dot("commit", "--allow-empty", "-m", "New head");
  await accept();
  assert.match(panel.note.error, /HEAD is not what it was/);
  assert.equal(dot("branch", "--show-current"), "main");
  await panel.act({ ...panel.about(), op: "switch", branch: "topic" }, cx);
  await accept();
  assert.equal(dot("branch", "--show-current"), "topic");
  assert.equal(state.dialog, null);
  await panel.act({ ...panel.about(), op: "switch", branch: "main" }, cx);
  settings.forget(external);
  dialog.yes();
  const result = await ops.perform(ops.take(() => true));
  assert.match(result.error, /settings changed/);
  assert.equal(dot("branch", "--show-current"), "topic");
});

async function remoteMenu(t, tracking = true) {
  const repo = fixture(t), { settings, external, panel, refresh, dot, gitDir, ops } = repo;
  const ref = "refs/remotes/origin/topic", sha = dot("rev-parse", "HEAD");
  dot("remote", "add", "origin", gitDir);
  dot("update-ref", ref, sha);
  if (tracking) dot("branch", "--track", "mine", "origin/topic");
  else dot("branch", "mine");
  dot("commit", "-am", "Another commit");
  assert.equal(await settings.save(external), null);
  await refresh();
  const { rows } = functionsFrom(source("./menu"), { ops, forgeOf: () => ({}) }, ["rows"]);
  const menu = () => {
    const r = panel.remotes[0];
    return rows({ ...panel.about(), kind: "remote", name: r.name, sha: r.sha, remote: r.remote,
      short: r.branch, tracking: panel.trackingOf(r), refocus: true });
  };
  return { ...repo, menu, ref, sha };
}

test("Refs asks before switching an external worktree, and offers no switch in the bare directory", async t => {
  const { panel, refresh, dot, gitDir, state, ops, cx, settle, menu, ref, sha } = await remoteMenu(t);
  const item = menu()[1];
  assert.equal(item.label, "Switch to “mine”…");
  assert.equal(item.away, true);
  panel.keysBack = () => assert.fail("The worktree question takes the keyboard");
  item.act();
  await panel.act(ops.take(() => true), cx);
  const { confirm, refocus } = state.dialog;
  assert.equal(refocus, true);
  assert.equal(confirm.request.op, "switch");
  assert.equal(confirm.request.branch, "mine");
  assert.equal(confirm.request.target, "mine");
  assert.deepEqual(structuredClone(confirm.request.expect), {
    branch: "main", refs: [[ref, sha], ["refs/heads/mine", sha], ["HEAD", panel.status.oid]],
    remoteTarget: { ref, branch: "topic", local: "mine" },
  });
  assert.equal(dot("branch", "--show-current"), "main");
  dot("update-ref", ref, "HEAD");
  await panel.act(confirm.request, cx);
  await settle();
  assert.match(panel.note.error, /refs\/remotes\/origin\/topic is not what it was/);
  assert.equal(dot("branch", "--show-current"), "main");
  dot("worktree", "add", "-q", gitDir + "-linked", "mine");
  await refresh();
  const go = menu()[1];
  assert.equal(go.key, "S");
  assert.ok(!go.away && !go.label.endsWith("…"));
  go.act();
  const request = ops.take(() => true);
  assert.deepEqual([request.op, request.branch], ["open-checkout", "mine"]);
  panel.pin.cwd = gitDir;
  await refresh();
  assert.ok(panel.storageOnly);
  assert.deepEqual(Array.from(menu(), row => row.label ?? row.section), ["origin/topic", "Show in graph", "Copy name"]);
});

for (const op of ["switch", "track"]) for (const refreshed of [false, true]) {
  test(`Refs rechecks the upstream on Yes in an external worktree (${op}, ${refreshed ? "refreshed" : "stale panel"})`, async t => {
    const { dot, state, panel, ops, cx, settle, menu, refresh, writes } = await remoteMenu(t, op === "switch");
    const dialog = view(source("./confirm"), { ops, props: () => state.dialog, closeOverlay: () => { state.dialog = null; } });
    const current = () => [dot("branch", "--show-current"), dot("rev-parse", "HEAD"),
      dot("hash-object", ".profile"), dot("branch", "--list", "topic")];
    const before = current();
    menu()[1].act();
    await panel.act(ops.take(() => true), cx);
    assert.equal(state.dialog.confirm.request.op, op);
    if (op === "switch") dot("branch", "--unset-upstream", "mine");
    else dot("branch", "--set-upstream-to=origin/topic", "mine");
    if (refreshed) await refresh();
    dialog.yes();
    const request = ops.take(() => true);
    assert.equal(request.worktreeConfirmed, true);
    await panel.act(request, cx);
    await settle();
    assert.deepEqual(current(), before);
    assert.equal(writes.length, 0);
    assert.match(panel.note.error, /branch list changed/i);
    assert.equal(panel.note.refresh, true);
  });
}

for (const after of [false, true]) for (const refreshed of [false, true]) {
  test(`Refs refuses a tag made ${after ? "after" : "before"} Yes (${refreshed ? "refreshed" : "stale panel"})`, async t => {
    const { dot, panel, state, ops, cx, settle, menu, ref, refresh, writes } = await remoteMenu(t, false);
    dot("config", "core.warnAmbiguousRefs", "false");
    const dialog = view(source("./confirm"), { ops, props: () => state.dialog, closeOverlay: () => { state.dialog = null; } });
    const current = () => ({ head: dot("rev-parse", "HEAD"), branch: dot("symbolic-ref", "HEAD"),
      index: dot("show", ":.profile"), file: dot("hash-object", ".profile"), branches: dot("branch", "--list") });
    const before = current();
    menu()[1].act();
    await panel.act(ops.take(() => true), cx);
    assert.equal(state.dialog.confirm.request.op, "track");
    if (after) dialog.yes();
    dot("tag", ref, "HEAD");
    if (refreshed) await refresh();
    if (!after) dialog.yes();
    const request = ops.take(() => true);
    assert.equal(request.worktreeConfirmed, true);
    await panel.act(request, cx);
    await settle();
    assert.deepEqual(current(), before);
    assert.equal(writes.length, 0);
    assert.equal(panel.note.error, "“origin/topic” is ambiguous: nothing was done");
    assert.equal(panel.note.refresh, true);
  });
}

test("pull, tracking a remote branch, creating and switching, and both stash actions ask first", async t => {
  const { settings, external, panel, refresh, state, cx, settle, dot, ops, perform } = fixture(t);
  assert.equal(await settings.save(external), null);
  await refresh();
  panel.current().upstream = "origin/main";
  panel.pull(cx);
  await settle();
  assert.equal(state.dialog.confirm.button, "Pull");
  const sha = panel.status.oid;
  const row = { remote: true, name: "origin/topic", branch: "topic", ref: "refs/remotes/origin/topic", sha };
  await panel.act({ ...panel.about(), op: "pick-branch", row, expect: { refs: [[row.ref, sha]] } }, cx);
  assert.equal(state.dialog.confirm.request.op, "track");
  assert.match(state.dialog.confirm.detail, /origin\/topic/);
  assert.equal((await perform("branch", { go: true, name: "feature", at: sha })).confirm.button, "Create and switch");
  assert.equal((await perform("branch", { go: false, name: "feature", at: sha })).error, undefined);
  assert.equal(dot("branch", "--show-current"), "main");
  const { rows } = functionsFrom(source("./menu"), { ops, forgeOf: () => ({}) }, ["rows"]);
  const stash = { kind: "stash", ref: "stash@{0}", sha };
  for (const [label, op] of [["Apply", "stash-apply"], ["Apply and drop", "stash-pop"]]) {
    rows({ ...panel.about(), ...stash }).find(r => r.label === label + "…").act();
    await panel.act(ops.take(() => true), cx);
    const { button, request } = state.dialog.confirm;
    assert.equal(button, label);
    assert.equal(request.op, op);
    assert.deepEqual(structuredClone(request.expect.refs), [[stash.ref, sha], ["HEAD", sha]]);
  }
});

test("a local project can select an external worktree without changing the terminal folder", async t => {
  const f = fixture(t);
  const { settings, external, project, root, gitDir, panel, mapping } = f;
  assert.ok((await settings.save({ ...external, gitDir: project })).error);
  assert.equal(await settings.save({ project: "~/.config/helpers/", root: "~", gitDir }), null);
  assert.deepEqual(structuredClone(settings.saved()), [external]);
  assert.ok((await settings.save(external)).error);
  assert.equal(mapping(project + "-other", null), null);
  assert.equal(mapping(project, "another machine"), null);
  assert.equal(mapping(project + "/nested", null).gitDir, gitDir);
  await f.refresh();
  assert.equal(panel.where().cwd, project);
  assert.equal(panel.root, root);
  assert.equal(panel.status.branch, "main");
  assert.deepEqual(panel.status.unstaged.map(f => f.path), [".profile"]);
  assert.equal(panel.surveys.size, 0);
  assert.equal(panel.watching, null);
  assert.ok(panel.commits.some(c => c.subject === "Initial"));
  assert.ok((await f.perform("discard-all")).error);
  assert.ok((await f.perform("stash")).error);
  assert.equal((await f.perform("stage")).error, undefined);
  assert.equal(f.dot("diff", "--cached", "--name-only"), ".profile");
  assert.equal((await f.perform("unstage")).error, undefined);
  assert.equal((await f.perform("commit", { all: true, message: "Only tracked changes" })).error, undefined);
  assert.equal(f.dot("ls-files", "private"), "");
  assert.ok((await f.perform("track-file", { path: ".config" })).error);
  assert.equal((await f.perform("track-file", { path: "private" })).error, undefined);
  assert.equal(f.dot("diff", "--cached", "--name-only"), "private");
  rmSync(join(root, ".profile"));
  assert.match((await f.perform("stage")).error, /missing/);
  assert.match((await f.perform("commit", { all: true, message: "No" })).error, /missing/);
  settings.forget(external);
  assert.match((await f.perform("unstage")).error, /settings changed/);
  assert.equal(f.dot("diff", "--cached", "--name-only"), "private");
});

test("a bare directory inside its mapped project still opens the Worktrees menu", async t => {
  const { settings, external, panel, refresh, gitDir, root, mapping } = fixture(t);
  const project = root.slice(0, root.lastIndexOf("/"));
  assert.equal(await settings.save({ ...external, project }), null);
  assert.equal(mapping(gitDir + "/", null), null);
  assert.equal(mapping(gitDir + "-other", null).project, project);
  panel.pin.cwd = gitDir;
  await refresh();
  assert.ok(panel.storageOnly);
  assert.equal(panel.root, gitDir);
  let menu;
  panel.menu = item => { menu = item; };
  panel.branches();
  assert.equal(menu.kind, "worktrees");
  panel.pin.cwd = project;
  await refresh();
  assert.equal(panel.storageOnly, false);
  assert.equal(panel.root, root);
});

test("saved projects and terminal folders match with repeated separators", async t => {
  const { settings, external, project, mapping, refresh, panel, state } = fixture(t);
  const repeated = project.replace("/.config/", "//.config///");
  assert.equal(await settings.save({ ...external, project: repeated }), null);
  assert.deepEqual(structuredClone(settings.saved()), [external]);
  assert.equal(mapping(repeated + "//nested", null).project, project);
  state["git-panel.repositories"] = [{ ...external, project: repeated }];
  await refresh();
  assert.equal(panel.root, external.root);
  assert.equal(panel.repo.project, project);
});

test("a root project matches its children and a closer project wins", t => {
  const { mapping, state, external, project } = fixture(t);
  for (const root of ["/", "C:/"]) {
    const entry = { project: root, root, gitDir: root + "bare" };
    state["git-panel.repositories"] = [entry, external];
    assert.equal(mapping(root + "folder", null).project, root);
    assert.equal(mapping(project, null).project, project);
    assert.equal(mapping(entry.gitDir, null), null);
  }
});

test("bare history, new and existing branches, opening and removing linked worktrees", async t => {
  const { panel, gitDir, dot, refresh, worktrees, probe } = fixture(t);
  panel.pin.cwd = gitDir;
  await refresh();
  assert.ok(panel.storageOnly);
  assert.equal(panel.commits[0].subject, "Initial");
  assert.equal(panel.heads[0].name, "main");
  const sha = dot("rev-parse", "HEAD");
  const parent = await worktrees.directory(gitDir, null);
  const create = (name, tip) => worktrees.create(gitDir, null, name, parent, { sha, tip });
  await assert.rejects(create("../outside", null));
  await assert.rejects(create("main", null), /branch changed/);
  await create("main", sha);
  const folder = await create("feature/topic", null);
  await refresh();
  assert.equal(panel.places.length, 2);
  const place = panel.places.find(p => p.branch === "feature/topic");
  assert.equal(await worktrees.open(gitDir, null, place), folder);
  assert.equal((await probe(folder, null)).common, gitDir);
  await assert.rejects(create("feature/topic", sha));
  dot("worktree", "remove", folder);
  await assert.rejects(worktrees.open(gitDir, null, place), /changed/);
});

test("Git Diff reads only tracked files, stages a hunk and rejects an expired mapping", async t => {
  const f = fixture(t);
  const { external, settings, cx, settle, root } = f;
  assert.equal(await settings.save(external), null);
  const pane = view(source("../../../git-diff/mods/git-diff/main"), {
    ...f, diff, history, review, syntax, wrap, needsGit: () => false, settings: () => ({}), app: () => ({}),
    panes: () => [{ tab: "t", pane: "diff", mod: "git-diff" }], run() {},
  });
  const scroll = { scroll_to_item() {} };
  Object.assign(pane, { tab: "t", pending: {}, viewed: {}, groups: [], scroll, splitScroll: scroll, stepScroll: scroll, wrap: true, mode: "auto" });
  pane.take({ root, repo: external, source: { kind: "work" } }, cx);
  await settle();
  assert.equal(pane.error, null);
  assert.equal(pane.all().length, 1);
  assert.equal(pane.file().path, ".profile");
  assert.equal(pane.historyOf(pane.file()).repo.gitDir, external.gitDir);
  pane.edit();
  assert.equal(f.state["file-editor.open"].path, root + "/.profile");
  pane.stageHunk(pane.doc, 0, cx);
  await settle();
  assert.equal(pane.actionError, null);
  assert.equal(f.dot("diff", "--cached", "--name-only"), ".profile");
  settings.forget(external);
  pane.stageHunk(pane.doc, 0, cx);
  await settle();
  assert.match(pane.actionError, /settings changed/);
  assert.equal(f.dot("diff", "--cached", "--name-only"), ".profile");
});

test("external menus omit bulk discard and stash, and a single discard keeps a recovery stash", async t => {
  const { external, settings, dot, perform } = fixture(t);
  assert.equal(await settings.save(external), null);
  const { rows } = functionsFrom(source("./menu"), { forgeOf: () => ({}), ops: {} }, ["rows"]);
  const work = rows({ kind: "work", repo: external, unstaged: 1 });
  assert.equal(work.some(r => ["Discard all…", "Stash all"].includes(r.label)), false);
  const file = rows({ kind: "file", repo: external, path: ".profile", work: true, mark: "M" });
  assert.equal(file.some(r => r.label === "Discard all…"), false);
  assert.ok(file.some(r => r.label === "Discard changes…"));
  const result = await perform("discard", { path: ".profile" });
  assert.equal(result.error, undefined);
  assert.equal(dot("show", "stash@{0}:.profile"), "new");
  assert.equal(dot("diff", "--name-only"), "");
  assert.equal(dot("ls-files", "--others", "--exclude-standard"), "private");
});

test("mapped bare directories open the project folder instead of creating a conflicting checkout", async t => {
  const f = fixture(t);
  const { external, settings, gitDir, worktrees, panel, refresh, cx } = f;
  assert.equal(await settings.save(external), null);
  panel.pin.cwd = gitDir;
  await refresh();
  let asked, opened;
  const { rows } = functionsFrom(source("./menu"), { forgeOf: () => ({}), ops: { request: r => { asked = r; } } }, ["rows"]);
  const menu = rows({ kind: "worktrees", ...panel.about(), project: external.project, places: [] });
  assert.equal(menu.some(r => r.label === "New worktree…"), false);
  menu.find(r => r.label === "Open project folder").act();
  const active = view(source("./main"), { mapping: f.mapping, run: (command, args) => { opened = [command, args.folder]; } });
  active.repo = panel.repo;
  await active.act(asked, cx);
  assert.deepEqual(opened, ["space.new", external.project]);
  await assert.rejects(worktrees.create(gitDir, null, "other", "", {}), /external worktree/);
});

test("empty bare repositories can start their first branch when Git supports --orphan", async t => {
  const f = fixture(t);
  const root = f.root + "/empty.git";
  const git = (...args) => f.exec("git", args, { cwd: f.root });
  assert.equal(git("init", "--bare", root).code, 0);
  f.panel.pin.cwd = root;
  await f.refresh();
  assert.ok(f.panel.storageOnly);
  assert.equal(f.panel.commits.length, 0);
  const help = git("--git-dir", root, "worktree", "add", "-h");
  if (!(help.stdout + help.stderr).includes("--orphan")) return t.skip("Git lacks --orphan");
  const parent = await f.worktrees.directory(root, null);
  await f.worktrees.create(root, null, "first", parent, { tip: null, empty: true });
  assert.equal((await f.worktrees.list(root, null))[0].branch, "first");
});
