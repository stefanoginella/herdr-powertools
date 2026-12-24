import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { events, view } from "../../../../docs/tests/mod-view.mjs";

const LABEL = "powertools.sleep";
const agent = (address, over = {}) => ({ address, pane: `p-${address}`, tab: `tab-${address}`, status: "idle", pinned: false, focused: false, ...over });

function setup(over = {}) {
  const h = { agents: [], terminals: [], active: "tab-x", shared: { "powertools.features": { agent_sleep: true } }, calls: [], notes: [], kept: {}, timers: [], ...over };
  const { cx, settle } = events();
  cx.timer.every = (ms, fn) => h.timers.push([ms, () => fn(cx)]);
  const commands = over.commands ?? [];
  const mod = view(new URL("main.js", import.meta.url), {
    agents: () => h.agents, terminals: () => h.terminals, appHome: () => "/home", checking: () => false, focused: () => ({ terminal: "t1" }),
    nextCommand: () => commands.length ? Promise.resolve(commands.shift()) : new Promise(() => {}),
    notify: (n) => h.notes.push({ ...n }), shared: (k) => h.shared[k],
    panes: () => [...h.agents, ...h.terminals].map((t) => ({ tab: `tab-${t.address}`, terminal: t.address })),
    spaces: () => [{ active: true, tabs: [{ id: h.active, active: true }] }], window: () => ({ visible: true, platform: h.platform ?? "macos" }),
    exec: async (_node, [, ...args]) => { h.calls.push(args); h.during?.(args); return { code: 0, stdout: JSON.stringify({ done: h.done ?? [], kept: h.kept }) }; },
  });
  mod.init(null, { ...cx, spawn: (fn) => { fn(cx); } }); // settle() would wait for its command loop
  return { ...h, h, mod, tick: async () => { mod.tick(cx); await settle(); }, sweep: async () => { mod.sweep(cx); await settle(); } };
}
const asleep = (address) => ({ address, labels: { [LABEL]: "{}" } });

test("the layout's block isn't in the sidebar: a copy starts and gets commands only where it can show", () => {
  const layout = JSON.parse(readFileSync(new URL("../../../../layouts/herdr-powertools.json", import.meta.url), "utf8"));
  const work = layout.children.find((c) => c.id === "work");
  assert.ok(work.children.some((c) => c.content?.mod === "agent-sleep"));
  assert.equal(JSON.stringify(layout).split('"mod":"agent-sleep"').length, 2, "one copy");
});

test("only agents nobody is waiting on are offered to sleep.mjs, with the chosen delay", async () => {
  const s = setup({ agents: [agent("t1"), agent("t2", { pinned: true }), agent("t3", { status: "done" }), agent("t4", { status: "working" }),
    agent("t5", { tab: "tab-x" }), agent("t6"), agent("box/t7"), agent("t8")], terminals: [{ address: "t9", parent: "t8", state: "live" }] });
  s.h.shared["agents.unread"] = { t6: { left: false } };
  s.h.shared["powertools.features"].agent_sleep_hours = "4";
  await s.sweep();
  assert.deepEqual(s.calls, [["sleep", "--dry", "--hours", "4", "--max", "5", "t1"]]);
});

test("each agent is looked at again right before its stop", async () => {
  const s = setup({ agents: ["t1", "t2", "t3", "t4"].map((a) => agent(a)), done: ["t1", "t2", "t3", "t4"] });
  // While the checks ran, t1's tab was opened and t3 was pinned. The feature is turned off during t2.
  s.h.during = (args) => {
    if (args.includes("--dry")) { s.h.active = "tab-t1"; s.agents[2].pinned = true; }
    else s.h.shared["powertools.features"].agent_sleep = false;
  };
  await s.sweep();
  assert.deepEqual(s.calls.slice(1), [["sleep", "--hours", "12", "t2"]]);
});

test("off by default and on Windows nothing runs", async () => {
  for (const over of [{ shared: {} }, { platform: "windows" }]) {
    const s = setup({ agents: [agent("t1")], terminals: [asleep("t2")], active: "tab-t2", ...over });
    await s.sweep(); await s.tick(); await s.tick();
    assert.deepEqual(s.calls, []);
  }
});

test("with the feature off, what sleeps can still be resumed, by hand or with Enter", async () => {
  const s = setup({ shared: {}, agents: [agent("t2")], terminals: [asleep("t1"), asleep("t2")], active: "tab-t1", commands: ["sleep:t1", "resume:t1"] });
  await new Promise(setImmediate); await s.tick(); await s.tick();
  assert.deepEqual(s.calls.slice(0, 2), [["resume", "t1"], ["resume", "t2"]]);
  assert.ok(!s.calls.some(([action]) => action === "sleep"));
});

test("staying on a tab resumes its agent once, passing through doesn't", async () => {
  const s = setup({ terminals: [asleep("t1"), asleep("t2")], active: "tab-t1", kept: { t2: "it didn't start" } });
  await s.tick();
  s.h.active = "tab-t2";
  await s.tick();
  assert.deepEqual(s.calls, []);
  await s.tick(); await s.tick();
  assert.deepEqual(s.calls, [["resume", "t2"]], "a failed resume isn't repeated while the tab stays");
  assert.equal(s.notes[0].body, "It didn't start.");
  s.h.active = "tab-x"; await s.tick();
  s.h.active = "tab-t2"; await s.tick(); await s.tick();
  assert.equal(s.calls.length, 2, "coming back tries again");
});

test("an agent put to sleep by hand stays asleep until its tab is left", async () => {
  const s = setup({ terminals: [{ address: "t1" }], active: "tab-t1", commands: ["sleep:t1"] });
  await new Promise(setImmediate); await s.tick();
  assert.deepEqual(s.calls, [["sleep", "t1"]]);
  s.terminals[0].labels = { [LABEL]: "{}" };
  await s.tick(); await s.tick();
  assert.equal(s.calls.length, 1);
});

test("an agent resumed with Enter has its label checked off, without a notification", async () => {
  const s = setup({ agents: [agent("t1")], terminals: [asleep("t1")], kept: { t1: "it ended right after it started" } });
  await s.tick();
  assert.deepEqual([s.calls, s.notes], [[["resume", "t1"]], []]);
});

test("another conversation in a sleeping terminal is looked at once a sweep, and its end resumes nothing by itself", async () => {
  const s = setup({ agents: [agent("t1", { status: "working" })], terminals: [asleep("t1")], active: "tab-t1", kept: { t1: "another conversation is open in its terminal" } });
  await s.tick(); await s.tick(); await s.tick();
  assert.equal(s.calls.length, 1);
  await s.sweep(); await s.tick(); await s.tick();
  assert.equal(s.calls.length, 2);
  s.agents.length = 0;
  await s.tick(); await s.tick();
  assert.equal(s.calls.length, 2, "until the tab is left");
  s.h.active = "tab-x"; await s.tick();
  s.h.active = "tab-t1"; await s.tick(); await s.tick();
  assert.equal(s.calls.length, 3);
});
