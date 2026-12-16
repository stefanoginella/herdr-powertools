import test from "node:test";
import assert from "node:assert/strict";
import { Preview, excerpt, screenMessage } from "./preview.js";

test("the pending permission prompt takes precedence over an earlier reply", () => {
  const screen = "codex\nReady to test.\n\n? Allow command?\n\n npm test -- limits\n\n1. Yes\n2. No";
  assert.equal(screenMessage(screen, true), "Allow command? npm test -- limits");
  assert.equal(screenMessage("Would you like to run the following command?\n\n$ npm test\n› 1. Yes", true),
    "Would you like to run the following command? $ npm test");
});

test("joins wrapped Claude and Codex replies without tool details, drafts or status bars", () => {
  assert.equal(screenMessage("● Earlier\n● Fixed the\n  rounding error.\n\n● Bash(cargo test)\n⎿ ok\n> █"), "Fixed the rounding error.");
  assert.equal(screenMessage("• Ran git status\n• All tests passed.\n› an unsent draft"), "All tests passed.");
  assert.equal(screenMessage("user\nadd tests\ncodex\nAdded three tests.\nWorked for 1m"), "Added three tests.");
  assert.equal(screenMessage("● Bash(date)\n  ⎿ Friday\n› draft"), "");
  assert.equal(screenMessage("A random terminal line"), "");
  assert.equal(excerpt("x".repeat(300)).length, 160);
});

test("a stale read cannot replace a different selection or bring back a hidden preview", async () => {
  const view = new Preview(), tasks = [], waiting = {};
  const cx = { spawn(fn) { tasks.push(fn(this)); }, sleep() {}, notify() {} };
  const read = address => new Promise(resolve => { waiting[address] = resolve; });
  view.update({ address: "t1" }, cx, read);
  await Promise.resolve();
  view.update({ address: "t2" }, cx, read);
  await Promise.resolve();
  waiting.t2("● Current");
  await tasks[1];
  waiting.t1("● Stale");
  await tasks[0];
  assert.equal(view.text, "Current");
  view.update({ address: "t3" }, cx, read);
  await Promise.resolve();
  assert.equal(view.text, "");
  view.update(null, cx, read);
  waiting.t3("● Hidden");
  await tasks[2];
  assert.equal(view.text, "");
  assert.equal(view.loading, false);
});

test("quick arrow moves, hidden mode and reported messages require no screen read", async () => {
  const view = new Preview(), tasks = [];
  let reads = 0;
  const cx = { spawn(fn) { tasks.push(fn(this)); }, sleep() {}, notify() {} };
  const read = () => { reads++; return ""; };
  view.update({ address: "t1" }, cx, read);
  view.update(null, cx, read);
  view.update({ address: "t2", report: { msg: "Check\nthis." } }, cx, read);
  await Promise.all(tasks);
  assert.equal(view.text, "Check this.");
  assert.equal(reads, 0);
});

test("an unavailable machine leaves an empty preview", async () => {
  const view = new Preview();
  let task;
  const cx = { spawn(fn) { task = fn(this); }, sleep() {}, notify() {} };
  view.update({ address: "other/t1" }, cx, async () => { throw new Error("offline"); });
  await task;
  assert.equal(view.loading, false);
  assert.equal(view.text, "");
});
