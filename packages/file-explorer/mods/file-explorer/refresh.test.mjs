// A refresh of the panel when a folder open in the tree is no longer on disk (a branch switch, a
// build, another program): the real listing and the real git status of a temporary repository.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";

const source = name => new URL(`./${name}.js`, import.meta.url);
const PATHS = functionsFrom(source("ops"), {}, ["parent", "base", "join", "within", "under"]);
// Without Git's own variables: a hook has GIT_DIR, and git would then act on this repository.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")));
const platform = { darwin: "macos", win32: "windows" }[process.platform] ?? "linux";

async function run(cmd, args, { cwd } = {}) {
  const r = spawnSync(cmd, args, { cwd, env, encoding: "utf8" });
  if (r.error) throw r.error;
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

// A task as Herdr's: `is_done()` says whether it ended.
const cx = {
  notify() {},
  sleep: (ms = 0) => new Promise(resolve => setTimeout(resolve, ms)),
  spawn(body) {
    let done = false;
    Promise.resolve(body(cx)).finally(() => { done = true; });
    return { is_done: () => done };
  },
};

// A repository that ignores `*.log`, with the folders `one`, `one/deep` and `two`, and a panel
// that shows it with `folders` open.
function project(t, folders, exec = run) {
  const root = mkdtempSync(join(tmpdir(), "file-explorer-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(spawnSync("git", ["init", "-q"], { cwd: root, env }).status, 0);
  mkdirSync(join(root, "one", "deep"), { recursive: true });
  mkdirSync(join(root, "two"));
  for (const file of ["a.log", "one/b.txt", "one/deep/c.txt", "two/d.txt"]) writeFileSync(join(root, file), "x");
  writeFileSync(join(root, ".gitignore"), "*.log\n");
  const at = { active: true, id: "space", folder: root, machine: null, tabs: [] };
  const panel = view(source("main"), {
    ops: PATHS, exec, sh: (args, options) => exec("sh", args, options), checking: () => false,
    spaces: () => [at], panes: () => [], focused: () => null, settings: () => ({}),
    window: () => ({ platform, active: true }), watchFolder: () => new Promise(() => {}),
  });
  Object.assign(panel, { saved: new Map(), folders: new Set(), entries: new Map(), pending: new Set(), selection: new Set() });
  panel.saved.set(JSON.stringify({ cwd: root, on: null, space: at.id }), { folders: new Set(folders) });
  const load = async () => {
    panel.refresh(cx, true);
    while (panel.loading || panel.pending.size) await cx.sleep(10);
  };
  return { root, panel, load, remove: path => rmSync(join(root, path), { recursive: true }) };
}

const names = list => Array.from(list ?? [], entry => entry.name);
const ignored = panel => Array.from(panel.git.ignored, PATHS.base).sort();

test("an open folder deleted by something else is forgotten, and git's marks are still read", async t => {
  const { root, panel, load, remove } = project(t, ["one", "one/deep", "two"]);
  await load();
  assert.equal(panel.error, null);
  assert.deepEqual(ignored(panel), ["a.log"]);
  assert.deepEqual([...panel.folders], ["one", "one/deep", "two"]);

  remove("one");
  writeFileSync(join(root, "new.log"), "x");
  writeFileSync(join(root, "two", "e.txt"), "x");
  await load();
  assert.equal(panel.error, null);
  assert.deepEqual(ignored(panel), ["a.log", "new.log"]);
  // What was in it went with it, and the folder still there was read again.
  assert.deepEqual([...panel.folders], ["two"]);
  assert.deepEqual([...panel.entries.keys()], ["", "two"]);
  assert.deepEqual(names(panel.entries.get("two")), ["d.txt", "e.txt"]);
});

test("a project shown again has its ignored files faded, though a folder open before is gone", async t => {
  const { panel, load, remove } = project(t, ["one/deep", "one"]);
  remove("one");
  await load();
  assert.equal(panel.error, null);
  assert.deepEqual(ignored(panel), ["a.log"]);
  assert.equal(panel.folders.size, 0);
});

test("a file that took the place of an open folder keeps its row", async t => {
  const { root, panel, load, remove } = project(t, ["one", "one/deep"]);
  await load();
  remove("one");
  writeFileSync(join(root, "one"), "x");
  await load();
  assert.equal(panel.error, null);
  assert.equal(panel.folders.size, 0);
  assert.equal(panel.entry("one").dir, false);
});

test("a click on a folder that is gone takes its row away, with no error", async t => {
  const { panel, load, remove } = project(t, []);
  await load();
  remove("two");
  panel.toggle("two", cx);
  while (panel.pending.size) await cx.sleep(10);
  assert.equal(panel.error, null);
  assert.equal(panel.folders.size, 0);
  assert.deepEqual(names(panel.entries.get("")), ["one", ".gitignore", "a.log"]);
});

test("the folder shown being gone is still an error, and so is a listing that could not run", async t => {
  const shown = project(t, ["one"]);
  rmSync(shown.root, { recursive: true });
  await shown.load();
  assert.match(shown.panel.error, /Cannot list this folder/);

  let failing = false;
  const other = project(t, ["one"], async (cmd, args, options) => {
    if (failing && args.some(arg => /[\\/]one\b/.test(arg))) throw new Error("machine unreachable");
    return run(cmd, args, options);
  });
  await other.load();
  assert.equal(other.panel.error, null);
  failing = true;
  await other.load();
  assert.match(other.panel.error, /machine unreachable/);
  assert.deepEqual([...other.panel.folders], ["one"]);
});
