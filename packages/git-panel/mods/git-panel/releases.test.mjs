// node --test packages/git-panel/mods/git-panel/releases.test.mjs
// The Releases view: its rows, what hub.js reads for it, its menu, and the keys and the mouse on it.
import test from "node:test";
import assert from "node:assert/strict";
import { functionsFrom, view, events } from "../../../../docs/tests/mod-view.mjs";
import { Rows } from "./rows.js";
import * as git from "./git.js";
import * as releases from "./releases.js";

const at = (path) => new URL(path, import.meta.url);
const main = at("./main.js");
const sha = (n) => String(n).padStart(40, "0");
const key = (name, more = {}) => ({ key: name, modifiers: {}, ...more });
const same = (actual, expected, message) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected, message);

test("a release's mark: a draft, then a pre-release, then the latest", () => {
  assert.equal(releases.mark({ draft: true, pre: true, latest: true }), "draft");
  assert.equal(releases.mark({ pre: true, latest: true }), "pre-release");
  assert.equal(releases.mark({ latest: true }), "latest");
  assert.equal(releases.mark({}), null);
});

test("the rows: the title or else the tag, and the commit of a tag this clone has", () => {
  const list = [
    { tag: "v3", title: "", draft: true, time: 30 },
    { tag: "v2", title: " Second ", latest: true, time: 20 },
    { tag: "v1", title: "v1", time: 0 },
  ];
  same(releases.rows(list, [{ name: "v2", sha: sha(2) }, { name: "v1", sha: sha(1) }]), [
    { tag: "v3", title: "v3", named: false, time: 30, mark: "draft", draft: true, sha: null },
    { tag: "v2", title: "Second", named: true, time: 20, mark: "latest", draft: false, sha: sha(2) },
    { tag: "v1", title: "v1", named: false, time: 0, mark: null, draft: false, sha: sha(1) },
  ]);
  same(releases.rows(null, null), []);
});

test("notes are cut at NOTES_MOST characters, and said to be", () => {
  same(releases.notes("  # Title\n\nText  "), { text: "# Title\n\nText", cut: false });
  same(releases.notes(null), { text: "", cut: false });
  const long = releases.notes("x".repeat(releases.NOTES_MOST + 5));
  assert.equal(long.text.length, releases.NOTES_MOST);
  assert.equal(long.cut, true);
});

test("sizes, counts and dates as the rows say them", () => {
  assert.deepEqual([0, 980, 1900, 999_999, 48_000_000, 1_234_000_000].map(releases.bytes), ["0 B", "980 B", "1.9 KB", "1 MB", "48 MB", "1.2 GB"]);
  assert.deepEqual([0, 7, 9999, 12_345, 268_400, 999_499, 999_999, 1_234_567].map(releases.count), ["0", "7", "9,999", "12k", "268k", "999k", "1M", "1.2M"]);
  assert.deepEqual([0, 1234, 1_234_567, -3, "x"].map(releases.grouped), ["0", "1,234", "1,234,567", "0", "0"]);
  assert.equal(releases.seconds("2026-01-02T03:04:05Z"), Date.UTC(2026, 0, 2, 3, 4, 5) / 1000);
  assert.deepEqual([undefined, "", "not a date"].map(releases.seconds), [0, 0, 0]);
});

// hub.js with `gh` answered by `answer(args)`, and the calls it made.
const hub = (answer) => {
  const asked = [];
  const exec = async (command, args, o) => { asked.push({ command, args, cwd: o.cwd, on: o.on }); return { code: 0, stdout: "", stderr: "", ...answer(args) }; };
  return { asked, ...functionsFrom(at("./hub.js"), { exec, seconds: releases.seconds }, ["read", "release"]) };
};
const listed = (n) => Array.from({ length: n }, (_, i) => ({ tagName: `v${n - i}`, name: i === 0 ? "Newest" : "", isLatest: i === 0, isPrerelease: false, isDraft: false, publishedAt: "2026-01-02T00:00:00Z", createdAt: "" }));

test("the one release list the tags' marks come from gives the Releases view its rows too", async () => {
  const { read, asked } = hub((args) => ({ stdout: args[0] === "release" ? JSON.stringify([
    { tagName: "v2", name: "Two", isLatest: true, isPrerelease: false, isDraft: false, publishedAt: "2026-01-02T00:00:00Z", createdAt: "2026-01-01T00:00:00Z" },
    { tagName: "v3", name: "", isLatest: false, isPrerelease: false, isDraft: true, publishedAt: "", createdAt: "2026-01-03T00:00:00Z" },
    { tagName: "", name: "no tag" },
  ]) : "[]" }));
  const out = await read("/r", null, { name: "o/r", url: "https://github.com/o/r" });
  const lists = asked.filter((a) => a.args[0] === "release");
  same(lists.map((a) => a.args), [["release", "list", "--limit", "60", "--json", "tagName,name,isLatest,isPrerelease,isDraft,publishedAt,createdAt"]]);
  same(out.releases, { v2: { latest: true, pre: false, draft: false }, v3: { latest: false, pre: false, draft: true } });
  same(out.releaseList, [
    { tag: "v2", title: "Two", latest: true, pre: false, draft: false, time: Date.UTC(2026, 0, 2) / 1000 },
    { tag: "v3", title: "", latest: false, pre: false, draft: true, time: Date.UTC(2026, 0, 3) / 1000 },
  ]);
  assert.equal(out.releasesCut, false);
  assert.equal(out.releasesError, null);
});

test("a full page of releases says there may be more, and a list gh can't read says why", async () => {
  const full = await hub((args) => ({ stdout: args[0] === "release" ? JSON.stringify(listed(60)) : "[]" })).read("/r", null, {});
  assert.equal(full.releaseList.length, 60);
  assert.equal(full.releasesCut, true);
  const failed = await hub((args) => (args[0] === "release" ? { code: 1, stderr: "HTTP 403: rate limit\n" } : { stdout: "[]" })).read("/r", null, {});
  same([failed.releasesError, failed.releaseList, failed.releases], ["HTTP 403: rate limit", [], {}]);
});

test("one release's notes and assets are read by its tag, from the repository gh was asked of", async () => {
  const { release, asked } = hub(() => ({ stdout: JSON.stringify({ body: "Notes", url: "https://github.com/o/r/releases/tag/-x",
    assets: [{ name: "app.zip", size: 2048, downloadCount: 7, url: "https://x" }, { name: 3 }] }) }));
  same(await release("-x", "/r", "box", { name: "o/r", url: "https://github.example.com/o/r" }), {
    body: "Notes", url: "https://github.com/o/r/releases/tag/-x",
    assets: [{ name: "app.zip", size: 2048, downloads: 7 }, { name: "3", size: 0, downloads: 0 }],
  });
  // A tag that looks like an option is still the tag: it comes after `--`.
  same(asked, [{ command: "gh", args: ["release", "view", "--repo", "github.example.com/o/r", "--json", "body,url,assets", "--", "-x"], cwd: "/r", on: "box" }]);
  const odd = await hub(() => ({ stdout: JSON.stringify({ body: null, url: "javascript:x", assets: null }) })).release("v1", "/r", null, { name: "o/r", url: "https://github.com/o/r" });
  same(odd, { body: "", url: null, assets: [] });
  await assert.rejects(hub(() => ({})).release("v1", "/r", null, null), /No GitHub repository/);
});

test("a release's menu: Show in graph only for a tag this clone has, and its page when it is known", () => {
  let asked;
  const lab = { WORDS: { name: "GitLab" }, links: {} }, gh = { WORDS: { name: "GitHub" }, links: {} };
  const { rows } = functionsFrom(at("./menu.js"), { forgeOf: (forge) => (forge === "gitlab" ? lab : gh), ops: { request: (r) => { asked = r; } } }, ["rows"]);
  const menu = (m) => rows({ root: "/r", on: null, remotes: ["origin"], kind: "release", name: "v2", title: "Second", ...m });
  const url = "https://github.com/o/r/releases/tag/v2";
  const full = menu({ sha: sha(2), url });
  same(full.map((r) => r.section ?? r.label), ["Second", "Show in graph", "Copy tag name", "Open release on GitHub"]);
  full[1].act(); same([asked.op, asked.sha], ["show", sha(2)]);
  full[2].act(); same([asked.op, asked.text], ["copy", "v2"]);
  full[3].act(); same([asked.op, asked.url], ["url", url]);
  same(menu({ sha: null, url: null, title: "" }).map((r) => r.section ?? r.label), ["v2", "Copy tag name"]);
  // Read only: nothing that makes, changes, deletes or pushes anything.
  assert.ok(!full.some((r) => /delete|push|new|edit|publish/i.test(r.label ?? "")));
});

// Elements that keep what a test asks of them, by ID: their text, background, tooltip and handlers.
function canvas() {
  const drawn = new Map(), texts = [], markdown = [], colors = new Proxy({}, { get: (_, name) => name });
  const element = () => {
    const node = {};
    const el = new Proxy({}, { get: (_, method) => (...args) => {
      if (method === "when") { if (args[0]) args[1](el); }
      else if (method === "id") drawn.set(node.id = args[0], node);
      else if (method === "child" && typeof args[0] === "string") { node.text = args[0]; texts.push(args[0]); }
      else if (["bg", "tooltip", "on_click", "text_color"].includes(method)) node[method] = args[0];
      return el;
    } });
    return el;
  };
  const C = new Proxy({}, { get: (_, kind) => (...args) => {
    const el = element();
    if (kind === "message") { texts.push(args[1]); el.text_color(args[2] ? "error" : "dim"); }
    if (kind === "heading") el.id(args[1]);
    if (kind === "icon") { el.id(args[1]).tooltip(args[3]).on_click(args[4]); drawn.get(args[1]).off = Boolean(args[5]?.off); }
    if (kind === "tool") { el.id(args[1]).tooltip(args[4]?.tip).on_click(args[3]); drawn.get(args[1]).off = Boolean(args[4]?.off); }
    return el;
  } });
  const TextView = { markdown: (id, text) => { markdown.push([id, text]); return element().id(id); } };
  return { drawn, texts, markdown, colors, host: { div: element, h_flex: element, v_flex: element, svg: element, settings: () => ({}), theme: () => colors,
    Scrollbar: { vertical: element }, C, git, Rows, releases, TextView } };
}

const handle = (on = false) => ({ on, is_focused() { return this.on; }, focus() { this.on = true; } });
const area = () => ({ asked: [], scroll_to_item(i) { this.asked.push(i); } });
const REPO = { name: "o/r", url: "https://github.com/o/r" };
const LIST = [
  { tag: "v3", title: "", draft: true, time: 30 },
  { tag: "v2", title: "Second", latest: true, time: 20 },
  { tag: "v1", title: "", time: 10 },
];

// The panel in its Releases view, 368 px wide, with GitHub's notes read by `notes(tag)`.
function panel(more = {}, notes = (tag) => ({ body: `Notes of ${tag}`, url: null, assets: [{ name: "app.zip", size: 2_100_000, downloads: 12_345 }] })) {
  const { cx, settle } = events(), kit = canvas(), read = [];
  const github = { WORDS: { name: "GitHub" }, links: { release: (url, tag) => `${url}/releases/tag/${tag}` },
    release: async (tag, root, on, repo) => { read.push([tag, root, on, repo.name]); return notes(tag); } };
  const forgeOf = (forge) => (forge === "gitlab" ? { WORDS: { name: "GitLab" }, links: github.links } : github);
  const p = view(main, { ...kit.host, forgeOf });
  const keys = handle();
  Object.assign(p, { root: "/repo", on: null, view: "releases", listed: "repo", size: { width: 368 }, draws: 1, pressed: 0, tasks: [], hot: null,
    hub: { repo: REPO, releaseList: LIST, releasesCut: false, releasesError: null }, hubAt: 1, hubBusy: false,
    tags: [{ name: "v2", sha: sha(2) }, { name: "v1", sha: sha(1) }], notes: new Map(), unfolded: null, revealing: null,
    handle: keys, lists: { releases: new Rows(keys, area()) }, ...more });
  const draw = () => { p.draws++; kit.drawn.clear(); kit.texts.length = 0; kit.markdown.length = 0; p.releases(kit.colors); return kit; };
  // The tasks a draw left, as after() runs them.
  const tasks = async () => { const left = p.tasks.splice(0); for (const body of left) await body(cx); await settle(); };
  return { p, cx: { ...cx, stop_propagation() {} }, settle, draw, tasks, read, keys, ...kit };
}

test("each release is a row, newest first: its title, its mark, and a tag this clone lacks", () => {
  const { draw, drawn, texts } = panel();
  draw();
  assert.deepEqual([...drawn.keys()].filter((id) => /^git-rel-[^-]+$/.test(id)), ["git-rel-v3", "git-rel-v2", "git-rel-v1"]);
  for (const text of ["v3", "draft", "no local tag", "Second", "latest", "v1"]) assert.ok(texts.includes(text), text);
  // Only v3's tag is missing, so only its row says so, with what to do in the tooltip.
  assert.equal(drawn.get("git-rel-v3-missing").tooltip, "This clone has no tag v3: fetch tags to show it in the graph");
  assert.equal(texts.filter((x) => x === "no local tag").length, 1);
});

test("a clone without the tags says so once, above the list, and no row says it", () => {
  const { draw, texts } = panel({ tags: [] });
  draw();
  assert.ok(texts.includes("None of these tags is in this clone: fetch tags to show them in the graph"));
  assert.ok(!texts.includes("no local tag"));
});

test("on the pointer a row's date gives way to its buttons: Show in graph is off for a missing tag, and a draft has no page yet", () => {
  const { p, draw, drawn } = panel();
  p.hot = "git-rel-v3"; draw();
  same([drawn.get("git-rel-v3-show").off, drawn.get("git-rel-v3-show").tooltip, drawn.has("git-rel-v3-open"), drawn.has("git-rel-v3-more")],
    [true, "This clone has no tag v3: fetch tags to show it in the graph", false, true]);
  p.hot = "git-rel-v2"; draw();
  same([drawn.get("git-rel-v2-show").off, drawn.get("git-rel-v2-open").tooltip], [false, "Open release on GitHub"]);
});

test("the keys go through the releases: Enter and Right unfold one, its notes read then, and Left folds it", async () => {
  const { p, cx, draw, tasks, read, keys, drawn, texts, markdown } = panel();
  keys.on = true;
  draw();
  assert.equal(drawn.get("git-rel-v3").bg, "selected");
  assert.equal(p.listKey(key("down"), cx), true);
  draw();
  assert.equal(drawn.get("git-rel-v2").bg, "selected");
  assert.deepEqual(read, [], "nothing is read before a release is unfolded");
  p.listKey(key("enter"), cx);
  assert.equal(p.unfolded, "v2");
  draw();
  assert.ok(texts.includes("Loading the notes…"));
  await tasks();
  assert.deepEqual(read, [["v2", "/repo", null, "o/r"]]);
  draw();
  same(markdown, [["git-rel-v2-md", "Notes of v2"]]);
  for (const text of ["app.zip", "2.1 MB", "12k downloads"]) assert.ok(texts.includes(text), text);
  assert.equal(drawn.get("git-rel-v2-asset-0-count").tooltip, "12,345 downloads");
  // Left folds it, and Right unfolds it again without reading it again.
  p.listKey(key("left"), cx); draw();
  assert.equal(p.unfolded, null);
  assert.ok(!drawn.has("git-rel-v2-body"));
  p.listKey(key("right"), cx); draw(); await tasks();
  assert.equal(p.unfolded, "v2");
  assert.equal(read.length, 1);
  // One release is unfolded at a time.
  p.listKey(key("down"), cx); p.listKey(key("enter"), cx); draw(); await tasks();
  assert.equal(p.unfolded, "v1");
  assert.ok(!drawn.has("git-rel-v2-body"));
});

test("a release unfolded by a key is brought in sight once its notes are there, the end and then its row", async () => {
  const { p, cx, draw, tasks, keys } = panel();
  keys.on = true;
  draw();
  p.listKey(key("down"), cx); p.listKey(key("down"), cx);
  const scroll = p.lists.releases.scroll;
  scroll.asked.length = 0;
  p.listKey(key("enter"), cx);
  draw();
  assert.deepEqual(scroll.asked, [], "not while its notes are read");
  await tasks();
  draw(); await tasks(); draw();
  // v1 is the third row: the row at child 2 and its body at child 3.
  assert.deepEqual(scroll.asked, [3, 2]);
  draw();
  assert.deepEqual(scroll.asked, [3, 2], "only once");
});

test("a click unfolds a release and folds it, and scrolls nothing", async () => {
  const { p, cx, draw, tasks, drawn } = panel();
  draw();
  p.pressed = Date.now();
  drawn.get("git-rel-v1").on_click({}, cx);
  assert.equal(p.unfolded, "v1");
  draw(); await tasks(); draw(); await tasks(); draw();
  assert.deepEqual(p.lists.releases.scroll.asked.filter((i) => i > 0), []);
  drawn.get("git-rel-v1").on_click({}, cx);
  assert.equal(p.unfolded, null);
});

test("notes that can't be read say why, and are read again when the release is unfolded again", async () => {
  let fail = true;
  const { p, cx, draw, tasks, read, texts, drawn } = panel({}, (tag) => { if (fail) throw new Error("HTTP 404"); return { body: "", url: "https://github.com/o/r/releases/tag/untagged-1", assets: [] }; });
  draw();
  drawn.get("git-rel-v3").on_click({}, cx);
  draw(); await tasks(); draw();
  assert.ok(texts.includes("Couldn't read the release. HTTP 404"));
  fail = false;
  drawn.get("git-rel-v3").on_click({}, cx); draw();
  drawn.get("git-rel-v3").on_click({}, cx);
  draw(); await tasks(); draw();
  assert.equal(read.length, 2);
  assert.ok(texts.includes("No release notes"));
  // A draft's page is known once its notes are read.
  assert.equal(p.releaseUrl({ tag: "v3", draft: true }), "https://github.com/o/r/releases/tag/untagged-1");
  assert.equal(drawn.get("git-rel-v3-web").off, false);
});

test("long notes are cut, and the body says the rest is on GitHub", async () => {
  const { cx, draw, tasks, drawn, texts, markdown } = panel({}, () => ({ body: "y".repeat(releases.NOTES_MOST + 1), url: null, assets: [] }));
  draw();
  drawn.get("git-rel-v2").on_click({}, cx);
  draw(); await tasks(); draw();
  assert.equal(markdown[0][1].length, releases.NOTES_MOST);
  assert.ok(texts.includes("Notes limited to 20,000 characters: the rest is on GitHub"));
});

test("M opens the release's menu, with its tag's commit and its page", () => {
  const { p, cx, draw, keys } = panel(), menus = [];
  p.menu = (m, refocus) => menus.push([{ ...m }, refocus]);
  keys.on = true;
  draw();
  p.listKey(key("down"), cx); draw();
  p.listKey(key("m"), cx);
  same(menus, [[{ kind: "release", name: "v2", title: "Second", sha: sha(2), url: "https://github.com/o/r/releases/tag/v2" }, true]]);
});

test("the view says when there are no releases to show, and why", () => {
  const says = (more) => { const { draw, texts, drawn } = panel(more); draw(); return [texts, drawn]; };
  assert.ok(says({ hub: null, hubAt: 0 })[0].includes("Loading releases…"));
  assert.ok(says({ hub: null, hubAt: 1 })[0].includes("No releases to show: the repository isn't on GitHub, or gh isn't installed and logged in"));
  assert.ok(says({ hub: { repo: { ...REPO, forge: "gitlab" }, releaseList: LIST } })[0].includes("Releases are shown for repositories on GitHub only"));
  assert.ok(says({ hub: { repo: REPO, releaseList: [], releasesError: null } })[0].includes("No releases"));
  const [failed, drawn] = says({ hub: { repo: REPO, releaseList: LIST, releasesError: "HTTP 403" } });
  assert.ok(failed.includes("Couldn't read the releases. HTTP 403"));
  assert.ok(!drawn.has("git-rel-v2"), "no rows from a list that failed");
  assert.ok(says({ hub: { repo: REPO, releaseList: LIST, releasesCut: true } })[0].includes("Releases limited to the 3 newest"));
});

test("the release part of the GitHub read is handed over as soon as it is in, before the pull requests", async () => {
  let answer;
  const slow = new Promise((resolve) => { answer = resolve; });
  const parts = [];
  const exec = async (_command, args) => {
    if (args[0] === "pr") { await slow; return { code: 0, stdout: "[]", stderr: "" }; }
    return { code: 0, stdout: args[0] === "release" ? JSON.stringify(listed(2)) : "[]", stderr: "" };
  };
  const { read } = functionsFrom(at("./hub.js"), { exec, seconds: releases.seconds }, ["read"]);
  const reading = read("/r", null, {}, (part) => parts.push(part));
  await new Promise((resolve) => setTimeout(resolve, 10));
  same(parts.map((p) => p.releaseList.map((r) => r.tag)), [["v2", "v1"]], "before the pull requests are in");
  answer();
  const out = await reading;
  assert.equal(out.releaseList, parts[0].releaseList, "the same part, not a second read of it");
  // An `early` that fails takes nothing from the whole answer.
  const whole = await functionsFrom(at("./hub.js"), { exec: async (_c, args) => ({ code: 0, stdout: args[0] === "release" ? JSON.stringify(listed(1)) : "[]", stderr: "" }), seconds: releases.seconds }, ["read"])
    .read("/r", null, {}, () => { throw new Error("no"); });
  same(whole.releaseList.map((r) => r.tag), ["v1"]);
});

test("a repository with nothing read of GitHub shows its releases early, and one read before keeps its marks until the rest is in", async () => {
  const { cx, settle } = events();
  let finish;
  const github = { WORDS: { name: "GitHub" }, links: {}, read: (_root, _on, _repo, early) => new Promise((resolve) => {
    early({ releases: { v1: {} }, releaseList: [{ tag: "v1", title: "" }], releasesCut: false, releasesError: null });
    finish = () => resolve({ prs: [{ number: 7 }], runs: {}, releases: { v1: {} }, releaseList: [{ tag: "v1", title: "" }], running: false });
  }) };
  const p = view(main, { forgeOf: () => github, repoAt: async () => REPO, ...canvas().host });
  Object.assign(p, { root: "/repo", on: null, repo: null, remoteKey: "k", hub: null, hubAt: 0, hubBusy: false });
  p.readHub(cx);
  await new Promise((resolve) => setTimeout(resolve, 10));
  same([p.hub?.releaseList?.length, p.hub?.prs, p.hubBusy], [1, [], true]);
  finish(); await settle();
  same([p.hub.prs.length, p.hubBusy], [1, false]);
  // Read again a minute later: the pull requests shown stay until the new answer is whole.
  const was = p.hub;
  p.readHub(cx);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(p.hub, was);
  finish(); await settle();
  assert.notEqual(p.hub, was);
  // Another repository by then: neither part is shown for it.
  p.hub = null;
  p.readHub(cx);
  p.root = "/other";
  await new Promise((resolve) => setTimeout(resolve, 10));
  finish(); await settle();
  assert.equal(p.hub, null);
});

test("in Releases a repository just read is asked of GitHub at once, and only once", async () => {
  const asked = [];
  const run = async (more) => {
    const { cx, settle } = events();
    const { active = true, shown = true, ...rest } = more;
    const p = view(main, { ...canvas().host, app: () => ({ active }) });
    Object.assign(p, { view: "releases", hub: null, hubAt: 0, context: "k", tasks: [], ...rest });
    Object.assign(p, { where: () => ({ cwd: "/repo", on: null }), key: () => "k", read: async () => {}, watch() {}, shows: () => shown, readHub: () => asked.push(p.view) });
    p.refresh(cx); await settle();
  };
  await run({});
  await run({ view: "graph" });
  await run({ hubAt: 1 });
  await run({ hub: { repo: REPO } });
  // Not while the panel is hidden or Herdr is not the active app: the next tick that reads asks then.
  await run({ shown: false });
  await run({ active: false });
  same(asked, ["releases"]);
});
