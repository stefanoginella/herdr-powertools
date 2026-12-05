// node --test packages/git-panel/mods/git-panel/compare.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";
import * as git from "./git.js";

const source = name => new URL(`./${name}.js`, import.meta.url);

// A scratch repository with three commits on one branch, and the panel as it stands after
// reading it: the newest commit is the first row.
const fixture = (t) => {
  let root = realpathSync(mkdtempSync(join(tmpdir(), "git-panel-compare-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  // Without Git's own variables. A hook in a linked worktree gets GIT_DIR, and with it these
  // commands would run against the checkout the tests are in, not the folder made for them.
  const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
  const env = { ...own, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
  const exec = (command, args, { cwd }) => {
    const r = spawnSync(command, args, { cwd, env, encoding: "utf8" });
    if (r.error) throw r.error;
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const run = (...args) => {
    const r = exec("git", args, { cwd: root });
    assert.equal(r.code, 0, r.stderr);
    return r.stdout.trim();
  };
  const commit = (subject, files) => {
    for (const [path, text] of Object.entries(files)) writeFileSync(join(root, path), text);
    run("add", "."); run("commit", "-qm", subject);
    return run("rev-parse", "HEAD");
  };
  run("init", "-q", "-b", "main");
  root = run("rev-parse", "--show-toplevel");
  run("config", "user.name", "Fixture"); run("config", "user.email", "fixture@example.invalid");
  const first = commit("First", { "story.txt": "one\n", "keep.txt": "same\n" });
  const second = commit("Second", { "story.txt": "one\ntwo\n" });
  const third = commit("Third", { "story.txt": "one\ntwo\nthree\n", "new.txt": "added\n" });

  let sent, overlay, requested;
  const { rows } = functionsFrom(source("menu"), { openOverlay() {}, ops: { request: (r) => { requested = r; } } }, ["rows"]);
  const panel = view(source("main"), {
    git, exec, any: () => true, height: () => 100,
    openOverlay: (data) => { overlay = data; },
    focused: () => ({ tab: "tab", pane: "pane" }),
    panes: () => [{ tab: "tab", pane: "pane" }],
    setShared: (key, value) => { sent = { key, value }; },
    run() {},
  });
  const commits = git.parseLog(run(...git.logArgs(10)));
  Object.assign(panel, {
    root, on: null, commits, index: new Map(commits.map((c, i) => [c.sha, i])), details: new Map(), tasks: [],
    status: { branch: "main", oid: third, staged: [], unstaged: [] }, remoteNames: [], hub: null,
    scroll: { scroll_to_item() {} },
  });
  const cx = { notify() {} };
  // The reads a draw would start.
  const settle = async () => { for (const body of panel.tasks.splice(0)) await body(cx); };
  return { panel, rows, first, second, third, cx, settle, sent: () => sent, overlay: () => overlay, requested: () => requested };
};

test("a second commit is compared with the selected one, the older first whichever was clicked first", async (t) => {
  const { panel, first, second, third, settle } = fixture(t);
  assert.equal(panel.pair(), null);

  for (const [one, other] of [[first, third], [third, first]]) {
    panel.pick({ kind: "commit", sha: one });
    panel.compare(other);
    assert.deepEqual({ ...panel.sel }, { kind: "commit", sha: one, other });
    const { from, to } = panel.pair();
    assert.deepEqual([from.sha, to.sha], [first, third]);
  }
  await settle();
  const between = panel.details.get(`${first}..${third}`);
  assert.equal(between.error, undefined);
  assert.deepEqual(between.files.map((f) => [f.path, f.mark, f.add, f.del]), [["new.txt", "A", 1, 0], ["story.txt", "M", 2, 0]]);
  // The selected commit's own files are still those against its parent.
  assert.deepEqual(panel.details.get(third).files.map((f) => f.path), ["new.txt", "story.txt"]);
  assert.deepEqual(panel.details.get(first).files.map((f) => f.path), ["keep.txt", "story.txt"]);

  // Another Shift-click changes the second commit and keeps the first.
  panel.compare(second);
  assert.deepEqual({ ...panel.sel }, { kind: "commit", sha: third, other: second });
  await settle();
  assert.deepEqual(panel.details.get(`${second}..${third}`).files.map((f) => f.path), ["new.txt", "story.txt"]);
});

test("a comparison ends with a plain click, and needs a commit selected to start", (t) => {
  const { panel, first, third } = fixture(t);
  panel.pick({ kind: "commit", sha: first });
  panel.compare(third);
  panel.compare(first);
  assert.deepEqual({ ...panel.sel }, { kind: "commit", sha: first });
  assert.equal(panel.pair(), null);

  panel.compare(third);
  panel.pick({ kind: "commit", sha: third });
  assert.equal(panel.pair(), null);

  panel.pick({ kind: "work" });
  panel.compare(third);
  assert.deepEqual({ ...panel.sel }, { kind: "commit", sha: third });

  panel.compare("not-a-commit-read");
  assert.equal(panel.pair(), null);
});

test("a file of a comparison asks Git Diff for both commits", (t) => {
  const { panel, first, third, sent } = fixture(t);
  panel.pick({ kind: "commit", sha: third });
  panel.compare(first);
  panel.show("story.txt", null);
  const { key, value } = sent();
  assert.equal(key, "git-diff.open");
  assert.equal(value.tab, "tab");
  assert.equal(value.path, "story.txt");
  assert.deepEqual({ ...value.source }, {
    kind: "compare", from: first, to: third,
    title: `${first.slice(0, 7)} → ${third.slice(0, 7)}`, sub: "First → Third",
  });

  // One commit selected is still that commit against its parent.
  panel.pick({ kind: "commit", sha: third });
  panel.show("story.txt", null);
  assert.equal(sent().value.source.kind, "commit");
  assert.equal(sent().value.source.sha, third);
});

test("the commit menu compares with the selected commit, through a request", async (t) => {
  const { panel, rows, first, second, third, cx, overlay, requested } = fixture(t);
  const find = (menu) => rows(menu).find((row) => row.label === "Compare with Selected Commit");
  const about = { root: panel.root, on: null, kind: "commit", sha: first, subject: "First", branches: [] };
  assert.equal(find({ ...about, selected: null }), undefined);
  assert.equal(find({ ...about, selected: first }), undefined);

  panel.pick({ kind: "commit", sha: third });
  panel.menu({ kind: "commit", sha: first, subject: "First", branches: [], selected: third });
  find(overlay().props.menu).act();
  assert.deepEqual({ op: requested().op, sha: requested().sha, with: requested().with }, { op: "compare", sha: first, with: third });

  await panel.act(requested(), cx);
  assert.deepEqual({ ...panel.sel }, { kind: "commit", sha: third, other: first });
  assert.deepEqual([panel.pair().from.sha, panel.pair().to.sha], [first, third]);

  // A commit that is no longer among those read leaves the selection as it was.
  panel.pick({ kind: "commit", sha: second });
  await panel.act({ ...requested(), with: "gone" }, cx);
  assert.deepEqual({ ...panel.sel }, { kind: "commit", sha: second });
});
