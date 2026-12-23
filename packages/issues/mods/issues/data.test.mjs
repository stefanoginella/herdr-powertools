// node --test packages/issues/mods/issues/data.test.mjs
// What labels say, the groups and their order, the search, the text for an agent, and what is written to GitHub.
import test from "node:test";
import assert from "node:assert/strict";
import { app, data } from "../../../../docs/tests/issues-host.mjs";

const { grouped, forAgent, search, sorted, classify, priorityOf, typeOf, areaOf, isBlockedLabel, priorityLabel, priorityLevels,
  setPriority, editIssue, createLabel, addLabel, removeLabel, listLabels, tidyBody } = data;

test("priority labels in the spellings repositories use, from 0 (most urgent) to 3", () => {
  const priorities = {
    "priority:P1": 1, "P1": 1, "p0": 0, "P1: High": 1, "priority-2": 2, "priority: high": 1, "prio:low": 3,
    "priority/critical-urgent": 0, "priority/important-soon": 1, "priority/important-longterm": 2, "priority/backlog": 3,
    "high priority": 1, "Low-Priority": 3, "P4": 3,
    "p2p": null, "priority": null, "phase 1": null, "bug": null, "urgent": null,
  };
  for (const [name, level] of Object.entries(priorities)) assert.equal(priorityOf(name), level, name);
});

test("type and area labels lose their prefix, and a repository's own word stays a plain label", () => {
  assert.equal(typeOf("type:Bug"), "Bug");
  assert.equal(typeOf("kind/feature"), "feature");
  assert.equal(typeOf("enhancement"), "enhancement");
  assert.equal(typeOf("balance"), null);
  assert.equal(areaOf("area:ui"), "ui");
  assert.equal(areaOf("component/api"), "api");
  assert.equal(areaOf("scope: docs"), "docs");
  assert.equal(areaOf("areas"), null);
});

test("blocked labels, and words that only look like one", () => {
  for (const name of ["blocked", "Blocked", "blocked: upstream", "blocked/design", "blocked (legal)", "blocked by upstream", "blocked-upstream",
    "blocked_on_release", "status: blocked", "Status/Blocked", "state:blocked", "S-blocked", "status: blocked: upstream"]) assert.ok(isBlockedLabel(name), name);
  for (const name of ["unblocked", "status: unblocked", "not blocked", "blocker", "priority: blocker", "blocking", "blocked users", "blockedlist",
    "blocked-only", "area:blocked", "bug"]) assert.ok(!isBlockedLabel(name), name);
});

test("the most urgent of several priority labels wins, and a GitHub issue type over type labels", () => {
  assert.deepEqual(classify(["P2", "priority: high", "area:ui", "component:ui", "bug"]), { priority: 1, areas: ["ui"], types: ["bug"] });
  assert.deepEqual(classify(["bug"], "Task"), { priority: null, areas: [], types: ["Task"] });
});

const issue = (number, names, extra = {}) => ({
  number, title: `t${number}`, updated: number, labels: names.map(name => ({ name, color: "#000000" })), names,
  ...classify(names, extra.issueType ?? null), blockedBy: [], blocking: [], sub: null, ...extra,
});
const shape = (view, list) => grouped(view, list).map(g => [g.title, g.issues.map(i => i.number)]);

test("the four views", () => {
  const issues = [
    issue(1, ["bug", "priority:P1", "area:ui"]),
    issue(2, ["type:feature", "area:ui", "component:raids"], { blockedBy: [{ number: 1 }] }),
    issue(3, ["enhancement", "needs-decision"], { sub: { total: 2, completed: 1 } }),
    issue(4, ["P1", "release"], { issueType: "Feature", blocking: [{ number: 2 }] }),
    issue(5, ["documentation", "low priority"], { sub: { total: 1, completed: 1 } }),
  ];
  // Within P1, release work that blocks others beats a bug; unranked issues come last, newest first.
  assert.deepEqual(shape("priority", issues), [["P1 · High", [4, 1]], ["P3 · Low", [5]], ["No priority", [3, 2]]]);
  // An open sub-issue holds its parent; `needs-decision` means nothing.
  assert.deepEqual(shape("flow", issues), [["Ready to start", [4, 1, 5]], ["Waiting on sub-issues", [3]], ["Waiting on other issues", [2]]]);
  // An issue with two areas shows in both.
  assert.deepEqual(shape("area", issues), [["raids", [2]], ["ui", [1, 2]], ["No area", [4, 5, 3]]]);
  // The issue type "Feature" and the label `type:feature` are one group, titled as first seen.
  assert.deepEqual(shape("type", issues), [["bug", [1]], ["feature", [4, 2]], ["enhancement", [3]], ["documentation", [5]]]);
  assert.deepEqual(sorted(issues).map(i => i.number), [4, 1, 5, 3, 2]);
});

test("a label marks an issue as blocked only where no open issue does, and goes before open sub-issues", () => {
  const issues = [issue(1, ["blocked: upstream"]), issue(2, ["blocked"], { blockedBy: [{ number: 4 }] }),
    issue(3, ["S-blocked"], { sub: { total: 2, completed: 1 } }), issue(4, ["unblocked"])];
  assert.deepEqual(shape("flow", issues), [["Ready to start", [4]], ["Waiting on other issues", [2]], ["Marked as blocked", [3, 1]]]);
});

test("search: every word in the title, a label, the issue type, an assignee or the start of the number", () => {
  const mk = (number, title, names, assignees = [], issueType = null) => ({ number, title, names, assignees, issueType });
  const list = [mk(12, "Cache the tiles", ["good first issue", "area:ui"], ["Robin"]), mk(120, "Fix the 12 hour clock", ["bug"]), mk(3, "Say hello to robin", [], ["noor"], "Feature")];
  for (const [text, want] of [["", [12, 120, 3]], ["  ", [12, 120, 3]], ["TILES", [12]], ["12", [12, 120]], ["#12", [12]], ["#1", [12, 120]], ["#120", [120]], ["hour", [120]],
    ["good first", [12]], ["area:ui", [12]], ["feature", [3]], ["robin", [12, 3]], ["@robin", [12]], ["robin hello", [3]], ["bug tiles", []], ["#3", [3]], ["20", []]]) {
    assert.deepEqual(search(list, text).map(i => i.number), want, `search "${text}"`);
  }
});

test("the text for an agent has no control character that a terminal would act on when it is pasted", () => {
  const i = { number: 7, title: "Fix it", url: "https://github.com/me/a/issues/7", body: "One\r\n\tTwo 한글 👍" };
  assert.equal(forAgent("me/a", i), "GitHub issue me/a#7: Fix it\nhttps://github.com/me/a/issues/7\n\nOne\n\tTwo 한글 👍");
  assert.equal(forAgent("me/a", { ...i, body: "" }), "GitHub issue me/a#7: Fix it\nhttps://github.com/me/a/issues/7\n\n(No description.)");
  assert.ok(!/[\u001b\u009b\u0003]/.test(forAgent("me/a", { ...i, title: "a\u001b[201~b", body: "x\u001b[201~\u0003y\u009b201~" })));
});

test("the mod writes nothing to GitHub but an issue's labels, title and body, and only through `gh api`", async () => {
  const { readFileSync } = await import("node:fs");
  const source = name => readFileSync(new URL(name, import.meta.url), "utf8");
  const writes = [...source("data.js").matchAll(/"-X", "([A-Z]+)", `\$\{parts\(repo\)\.base\}([^`]*)`/g)].map(m => `${m[1]} ${m[2]}`);
  assert.deepEqual(writes.sort(), ["DELETE /issues/${number}/labels/${encodeURIComponent(name)}", "PATCH /issues/${number}", "POST /issues/${number}/labels", "POST /labels"]);
  assert.equal(source("data.js").match(/"-X"/g).length, 4, "no other write");
  assert.doesNotMatch(source("data.js"), /mutation|--method|"issue", "/);
  assert.doesNotMatch(source("main.js"), /"-X"|mutation|--method|exec\("gh"/);
});

// A stand-in for `gh api` on `host`: the repository's labels, the issue's labels and its title and body
// as GitHub has them now. Each write is noted as "METHOD path field=value...".
function github({ host = "github.com", labels = [], has = [], issue = { title: "t", body: "" }, fail = null } = {}) {
  const writes = [];
  app.exec = async (cmd, args) => {
    assert.deepEqual([cmd, ...args.slice(0, 3)], ["gh", "api", "--hostname", host]);
    const ok = stdout => ({ code: 0, stdout, stderr: "" });
    const x = args.indexOf("-X");
    if (x >= 0) {
      if (fail) return { code: 1, stdout: "", stderr: fail };
      writes.push([args[x + 1], args[x + 2], ...args.filter(a => /^(name|color|description|labels\[\]|title|body)=/.test(a))].join(" "));
      return ok("");
    }
    const path = args.find(a => a.startsWith("repos/"));
    if (/\/issues\/\d+\/labels/.test(path)) return ok(JSON.stringify(has));
    if (/\/labels/.test(path)) return ok(labels.map(name => JSON.stringify({ name, color: "aaaaaa", description: "" })).join("\n"));
    return ok(JSON.stringify(issue));
  };
  return writes;
}

test("a priority is the repository's own label for that level, and replaces the issue's other priority labels", async () => {
  const label = name => ({ name });
  assert.equal(priorityLabel(1, [label("bug"), label("high priority")]).name, "high priority");
  assert.equal(priorityLabel(3, [label("P4"), label("P3")]).name, "P3");
  assert.equal(priorityLabel(0, [label("high priority")]), null);
  assert.deepEqual(priorityLevels([label("high priority"), label("low priority"), label("bug")]), [1, 3]);
  assert.deepEqual(priorityLevels([label("bug")]), [0, 1, 2, 3]);

  // What the issue has is read first: a label added on GitHub since the panel read it stays.
  let writes = github({ labels: ["bug", "high priority", "P2", "priority: low"], has: ["P2", "priority: low", "bug", "added since"] });
  assert.deepEqual(await setPriority("me/a", 7, 1, false, "/a", null), { name: "high priority", color: "#aaaaaa" });
  assert.deepEqual(writes, ["POST repos/me/a/issues/7/labels labels[]=high priority", "DELETE repos/me/a/issues/7/labels/P2", "DELETE repos/me/a/issues/7/labels/priority%3A%20low"]);

  writes = github({ labels: ["P1"], has: ["P1", "bug"] });
  assert.deepEqual(await setPriority("me/a", 7, 1, false, "/a", null), { name: "P1", color: "#aaaaaa" });
  assert.deepEqual(writes, [], "already set");
  assert.equal(await setPriority("me/a", 7, null, false, "/a", null), null);
  assert.deepEqual(writes, ["DELETE repos/me/a/issues/7/labels/P1"], "None removes it");

  // A repository with priority labels, but none for this level: nothing is made or written.
  writes = github({ labels: ["P1", "P2"], has: ["P2"] });
  await assert.rejects(setPriority("me/a", 7, 0, true, "/a", null), /no label for P0/);
  assert.deepEqual(writes, []);
});

test("a repository without priority labels gets one only when asked, and a new label keeps its color", async () => {
  let writes = github({ labels: ["bug"], has: ["bug"] });
  assert.deepEqual(await setPriority("me/a", 7, 1, false, "/a", null), { missing: "priority:P1" });
  assert.deepEqual(writes, [], "asked first, nothing written");
  assert.deepEqual(await setPriority("me/a", 7, 1, true, "/a", null), { name: "priority:P1", color: "#d93f0b" });
  assert.deepEqual(writes, ["POST repos/me/a/labels name=priority:P1 color=d93f0b description=High: next in the current line of work", "POST repos/me/a/issues/7/labels labels[]=priority:P1"]);

  writes = github();
  const one = await createLabel("me/a", { name: "needs design" }, "/a", null), two = await createLabel("me/a", { name: "needs design" }, "/a", null);
  assert.equal(one.color, two.color);
  assert.match(writes[0], /^POST repos\/me\/a\/labels name=needs design color=[0-9a-f]{6} description=$/);
});

test("labels are read and written on the repository's own host, with names sent as text", async () => {
  const writes = github({ host: "git.example.com", labels: ["2048", "a/b"] });
  assert.deepEqual((await listLabels("git.example.com/me/a", "/a", null)).map(l => [l.name, l.color]), [["2048", "#aaaaaa"], ["a/b", "#aaaaaa"]]);
  await addLabel("git.example.com/me/a", 7, "2048", "/a", null);
  await removeLabel("git.example.com/me/a", 7, "a/b", "/a", null);
  assert.deepEqual(writes, ["POST repos/me/a/issues/7/labels labels[]=2048", "DELETE repos/me/a/issues/7/labels/a%2Fb"]);
  github({ fail: "HTTP 403: Resource not accessible by integration" });
  await assert.rejects(addLabel("me/a", 7, "bug", "/a", null), /Resource not accessible/);
});

test("a title and body are saved only over what editing started from", async () => {
  // Line endings, blank lines around the text and space after it don't count as a change.
  let writes = github({ issue: { title: "Old", body: "One\r\ntwo\n" } });
  await editIssue("me/a", 7, { title: "New", body: "One\ntwo, three" }, { title: "Old", body: "One\ntwo" }, "/a", null);
  assert.deepEqual(writes, ["PATCH repos/me/a/issues/7 title=New body=One\ntwo, three"]);

  // Only what changed is written: a description left alone keeps its first line's indent.
  writes = github({ issue: { title: "Old", body: "\n    code\n" } });
  await editIssue("me/a", 7, { title: "New" }, { title: "Old", body: "    code" }, "/a", null);
  assert.deepEqual(writes, ["PATCH repos/me/a/issues/7 title=New"]);
  assert.equal(tidyBody("\r\n \n    code\r\nmore \n\n"), "    code\nmore");

  writes = github({ issue: { title: "Old", body: "Changed by someone else" } });
  await assert.rejects(editIssue("me/a", 7, { title: "New", body: "Mine" }, { title: "Old", body: "One" }, "/a", null), /changed on GitHub after you started editing/);
  // The first line's indent may make it code, so a change of only that counts.
  writes = github({ issue: { title: "Old", body: "    One" } });
  await assert.rejects(editIssue("me/a", 7, { title: "New" }, { title: "Old", body: "One" }, "/a", null), /changed on GitHub/);
  assert.deepEqual(writes, []);
  writes = github({ issue: { title: "Renamed", body: null } });
  await assert.rejects(editIssue("me/a", 7, { title: "New", body: "" }, { title: "Old", body: "" }, "/a", null), /changed on GitHub/);
  assert.deepEqual(writes, []);
});
