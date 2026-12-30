// node --test packages/git-panel/mods/git-panel/commit-search.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { events, functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";
import * as git from "./git.js";
import * as gitPath from "./git-path.js";
import * as refs from "./refs.js";
import { layout as lanes } from "./lanes.js";
import { Rows } from "./rows.js";
import { findCommits, MOST } from "./commit-search.js";

const source = (name) => new URL(`./${name}.js`, import.meta.url);

// A scratch repository with a branch that is not checked out. `ids`: each commit's ID by its name.
function scratch(t) {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), "git-panel-search-"))).replaceAll("\\", "/");
  t.after(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }));
  // Without Git's own variables, which a hook in a linked worktree has.
  const own = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^GIT_/i.test(name)));
  const env = { ...own, GIT_CONFIG_GLOBAL: join(root, "empty.config"), GIT_CONFIG_NOSYSTEM: "1" };
  const exec = (command, args, { cwd = root } = {}) => {
    const r = spawnSync(command, args, { cwd, env, encoding: "utf8" });
    if (r.error) throw r.error;
    return { code: r.status, stdout: r.stdout, stderr: r.stderr };
  };
  const run = (...args) => {
    const r = exec("git", args);
    assert.equal(r.code, 0, r.stderr);
    return r.stdout.trim();
  };
  const ids = {};
  const commit = (name, message) => {
    run("commit", "--allow-empty", "-qm", message);
    ids[name] = run("rev-parse", "HEAD");
  };
  run("init", "-q", "-b", "main");
  run("config", "user.name", "Fixture"); run("config", "user.email", "fixture@example.invalid");
  commit("widget", "Add a widget\n\nIt drives the Turbine.");
  run("switch", "-qc", "side");
  commit("side", "Turbine on a side branch");
  run("switch", "-q", "main");
  commit("docs", "Explain [a-z]* and --all");
  commit("revert", `Remove it again\n\nThis reverts commit ${ids.widget}.`);
  commit("last", "Release");
  return { root, exec, run, commit, ids };
}

test("a search finds commits by every word of the whole message, or by their ID", async (t) => {
  const { exec, run, ids } = scratch(t);
  const names = new Map(Object.entries(ids).map(([name, sha]) => [sha, name]));
  const found = async (text) => (await findCommits((args) => exec("git", args), text, true)).commits.map((c) => names.get(c.sha));

  assert.deepEqual((await found("TURBINE")).sort(), ["side", "widget"], "in any case, in the body, and on every branch");
  assert.deepEqual(await found("turbine widget"), ["widget"], "words on different lines of one message");
  assert.deepEqual(await found("[a-z]*"), ["docs"], "no pattern");
  assert.deepEqual(await found("--all"), ["docs"], "no option of git");
  assert.deepEqual(await found("nothing-like-this"), []);

  assert.deepEqual(await found(ids.last.slice(0, 12)), ["last"]);
  assert.deepEqual(await found(ids.side.slice(0, 12).toUpperCase()), ["side"]);
  assert.deepEqual(await found(ids.widget), ["widget", "revert"], "the commit itself comes before one that names it");
  assert.deepEqual(await found(run("rev-parse", "HEAD^{tree}")), [], "a folder has an ID too");
});

test("a search says when there are more commits than it shows, and when git failed", async () => {
  const line = (i) => [String(i).padStart(40, "0"), "", "0", "Fixture", "Subject"].join("\x1f");
  const many = (args) => ({ code: 0, stderr: "", stdout: Array.from({ length: Number(args.find((a) => /^-n\d+$/.test(a)).slice(2)) }, (_, i) => line(i)).join("\0") });
  const cut = await findCommits(many, "subject", true);
  assert.deepEqual([cut.commits.length, cut.more], [MOST, true]);
  await assert.rejects(findCommits(() => ({ code: 128, stdout: "", stderr: "fatal: broken" }), "subject", true), /fatal: broken/);
});

// Elements that keep nothing: what is drawn is told by the controls and the list.
const element = () => {
  const el = new Proxy({}, { get: (_, method) => (...args) => {
    if (method === "when" && args[0]) args[1](el);
    return el;
  } });
  return el;
};

// The panel on the scratch repository, whose graph has read only the newest commit. `type()` types in the
// search field and waits for git's answer.
async function fixture(t, { host = {}, props = {} } = {}) {
  const repo = scratch(t), fields = {}, drawn = [];
  const field = ({ placeholder }) => fields[placeholder.split(" ")[0]] = {
    text: "", on(event, fn) { (this[event] ??= []).push(fn); }, value() { return this.text; }, set_value(text) { this.text = text; }, set_auto_grow() {},
  };
  const area = { new: () => ({ asked: [], scroll_to_item(i) { this.asked.push(i); }, viewport_size: () => ({ width: 0, height: 0 }), content_size: () => ({ height: 0 }) }) };
  const C = new Proxy({ hasKeyboard: () => false }, { get: (own, kind) => own[kind] ?? ((...args) => {
    drawn.push([kind, ...args.filter((arg) => ["string", "boolean"].includes(typeof arg) || Object.values(fields).includes(arg))]);
    return element();
  }) });
  class Other {}
  const all = {
    ...gitPath, ...refs, git, lanes, Rows, findCommits, C, home: () => repo.root, readTextFile: async () => null,
    exec: repo.exec, sh: (args, options) => repo.exec("sh", args, options), shared: () => null, setShared() {},
    div: element, h_flex: element, v_flex: element, svg: element, Scrollbar: { vertical: element }, Textarea: { new: element },
    v_virtual_list: (_id, n) => { drawn.push(["rows", n]); return element(); }, window: { paint_path: element },
    ScrollHandle: area, VirtualListScrollHandle: area, InputState: { new: field }, TextareaState: { new: field },
    localStorage: { getItem: () => null, setItem() {} }, settings: () => ({}), theme: () => ({}), props: () => ({ root: repo.root, ...props }),
    focused: () => null, panes: () => [], layout: () => null, keys: () => [], app: () => null, checking: () => false, nextCommand: () => new Promise(() => {}),
    Menu: Other, Naming: Other, BranchPicker: Other, Confirm: Other, Failure: Other,
    write: { kept: () => ({}), writer: () => ({}), available: async () => [], choices: () => [] }, forgeOf: () => ({}), ...host,
  };
  const guard = functionsFrom(source("git-guard"), all, ["probe", "mapping", "guard", "gitArgs", "gitScript"]);
  const ops = functionsFrom(source("ops"), { ...all, ...guard }, ["probe", "below", "around", "waiting", "take"]);
  const panel = view(source("main"), { ...all, ...guard, ops });
  const { cx, settle } = events(), waits = [];
  Object.assign(cx, { focus_handle: () => ({ on: false, focus() { this.on = true; }, is_focused() { return this.on; } }), bind_keys() {} });
  cx.timer = { every() {}, after(_ms, fn) { waits.push(fn); } };
  Object.assign(panel, { checkWriters() {}, survey() {} });
  // The loop that waits for commands never ends, so settle() does not wait for it.
  panel.init({}, { ...cx, spawn() {} });
  const later = async () => {
    for (const body of panel.tasks.splice(0)) await body(cx);
    await settle();
  };
  const read = async () => { panel.refresh(cx); await settle(); await later(); assert.equal(panel.error, null); };
  const seek = fields.Search;
  const letters = (text) => { seek.text = text; seek.change.forEach((fn) => fn({}, cx)); };
  // The wait after the last letter is over.
  const pause = () => { for (const fn of waits.splice(0)) fn(cx); };
  const type = async (text) => { letters(text); pause(); await settle(); };
  const enter = () => seek.submit.forEach((fn) => fn({}, cx));
  const draw = (what) => { drawn.length = 0; what(); return drawn; };
  await read();
  panel.limit = 1;
  await read();
  return { ...repo, panel, cx, seek, fields, read, letters, pause, settle, type, enter, draw, subjects: () => panel.listing.commits.map((c) => c.subject) };
}

test("the panel finds commits that the graph has not read, and shows the graph again afterwards", async (t) => {
  const { panel, seek, ids, commit, run, read, type, enter, subjects } = await fixture(t);
  assert.deepEqual(subjects(), ["Release"]);
  await type("drives the turbine");
  assert.deepEqual(subjects(), ["Add a widget"]);
  enter();
  assert.equal(panel.sel.sha, ids.widget, "Enter selects the first commit found");
  assert.equal(panel.handle.on, true, "and gives the list the keyboard");

  commit("fix", "The turbine that this drives");
  await read();
  assert.deepEqual(subjects().sort(), ["Add a widget", "The turbine that this drives"], "a new commit is found without typing again");
  assert.equal(panel.sel.sha, ids.widget);

  await type("nothing-like-this");
  assert.deepEqual(subjects(), []);
  await type("");
  assert.deepEqual(subjects(), ["The turbine that this drives"]);
  assert.equal(panel.commitAt(panel.sel.sha).subject, "Add a widget", "the commit found stays selected, with its message");

  await type("widget");
  panel.go(run("rev-parse", "HEAD"), true);
  assert.equal(seek.text, "", "a branch shown in the graph ends the search");
  assert.deepEqual(subjects(), ["The turbine that this drives"]);
});

test("a commit that was found and then amended does not stay selected", async (t) => {
  const { panel, ids, run, read, type, enter } = await fixture(t);
  await type("release");
  enter();
  assert.equal(panel.sel.sha, ids.last);
  await type("");
  run("commit", "--amend", "--allow-empty", "-qm", "Release 2");
  await read();
  assert.equal(panel.sel.sha, run("rev-parse", "HEAD"));
});

test("two commits that only the search knows are compared, the older one first", async (t) => {
  const { panel, ids, type } = await fixture(t);
  // Commits made within one second have the same date: these are a day apart.
  const day = (sha, time) => { panel.known.get(sha).time = time; };
  await type("turbine");
  day(ids.widget, 86400); day(ids.side, 172800);
  for (const [one, other] of [[ids.widget, ids.side], [ids.side, ids.widget]]) {
    panel.pick({ kind: "commit", sha: one });
    panel.compare(other);
    const { from, to } = panel.pair();
    assert.deepEqual([from.sha, to.sha], [ids.widget, ids.side]);
  }
});

test("the answer to an earlier search that comes last is not shown", async (t) => {
  let release;
  const { settle, letters, pause, subjects } = await fixture(t, { host: {
    findCommits: async (ask, text, head) => {
      const found = await findCommits(ask, text, head);
      if (text === "release") await new Promise((done) => { release = done; });
      return found;
    },
  } });
  letters("release"); pause();
  for (let i = 0; i < 100 && !release; i++) await new Promise((done) => setTimeout(done, 10));
  letters("widget"); pause();
  for (let i = 0; i < 100 && subjects()[0] !== "Add a widget"; i++) await new Promise((done) => setTimeout(done, 10));
  release();
  await settle();
  assert.deepEqual(subjects(), ["Add a widget"]);
});

test("a search that failed never looks like one that found nothing", async (t) => {
  let broken = false;
  const { panel, type, draw } = await fixture(t, { host: {
    findCommits: (ask, text, head) => { if (broken) throw new Error("fatal: broken"); return findCommits(ask, text, head); },
  } });
  const message = () => draw(() => panel.graph({})).find(([kind]) => kind === "message");
  await type("nothing-like-this");
  const none = message();
  assert.equal(none.at(-1), false);
  broken = true;
  await type("widget");
  const failed = message();
  assert.equal(failed.at(-1), true, "in the color of an error");
  assert.match(failed[1], /fatal: broken/);
  assert.notEqual(failed[1], none[1]);
});

test("the field is between the branch and the view buttons where it fits, else below them", async (t) => {
  const { panel, cx, fields, draw } = await fixture(t);
  const place = (view, width, branch) => {
    Object.assign(panel, { view, size: { width, height: 700 } });
    panel.status.branch = branch;
    const drawn = draw(() => panel.draw(cx)), kinds = drawn.map(([kind]) => kind), at = kinds.indexOf("filter");
    assert.equal(kinds.filter((kind) => kind === "filter").length, 1);
    assert.equal(drawn[at][1], view === "refs" ? fields.Filter : fields.Search);
    assert.ok(kinds.indexOf("dropdown") < at);
    return at < kinds.indexOf("segmented") ? "beside" : "below";
  };
  for (const view of ["graph", "refs"]) {
    assert.equal(place(view, 900, "main"), "beside");
    assert.equal(place(view, 300, "main"), "below");
    assert.equal(place(view, 900, "feat/" + "long-name-".repeat(9)), "below", "the branch's name is not cut for the field");
  }
});
