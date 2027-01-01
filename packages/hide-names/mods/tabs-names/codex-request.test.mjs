// What the tab bar runs for Agent Usage's menus, and which menus it opens.
import assert from "node:assert/strict";
import test from "node:test";
import { events, functionsFrom } from "../../../../docs/tests/mod-view.mjs";

const plain = value => JSON.parse(JSON.stringify(value));
function setup(request, doc) {
  const store = { "agent-usage.codexRequest": request, "agent-usage.pollSources": { codexLogin: "a", quotas: [1] } }, calls = [], notes = [];
  const { codexRequest } = functionsFrom(new URL("./codex-request.js", import.meta.url), {
    shared: key => store[key], setShared: (key, value) => { store[key] = value; }, checking: () => false, appHome: () => "/home", notify: note => notes.push(note),
    exec: async (...call) => { calls.push([...call, store["agent-usage.codexBusy"]]); return { stdout: JSON.stringify(doc) }; },
  }, ["codexRequest"]);
  const { cx, settle } = events(), view = {};
  return { store, calls, notes, view, go: async () => { codexRequest(view, cx); codexRequest(view, cx); await settle(); } };
}

test("a request runs once, and the new sign-in shows at once", async () => {
  const s = setup({ acct: "b", name: "Work", terminal: "t1", at: Date.now() }, { ok: true, switched: true });
  await s.go();
  const { at } = s.calls[0].pop();
  assert.ok(Date.now() - at < 60_000, "the mark says since when");
  assert.deepEqual(plain(s.calls), [["node", ["/home/mods/agent-usage/codex-tab.mjs", "--acct", "b", "--terminal", "t1"], { timeout: 90000 }]]);
  assert.equal(s.store["agent-usage.pollSources"].codexLogin, "b");
  assert.deepEqual(plain(s.store["agent-usage.pollSources"].quotas), [1]);
  assert.deepEqual([s.store["agent-usage.codexRequest"], s.store["agent-usage.codexBusy"], s.view.codexBusy, s.notes[0].title], [null, null, false, "Codex reopened"]);
});

test("a new tab passes its space and command", async () => {
  const s = setup({ acct: "b", name: "Work", space: "s1", argv: ["codex", "--no-daemon"], at: Date.now() }, { ok: true, switched: true });
  await s.go();
  assert.deepEqual(plain(s.calls[0][1].slice(3)), ["--space", "s1", "--argv", '["codex","--no-daemon"]']);
  assert.equal(s.notes.length, 0);
});

test("an old request is dropped, and a failure is said and leaves the sign-in shown", async () => {
  const old = setup({ acct: "b", terminal: "t1", at: Date.now() - 60_000 }, {});
  old.store["agent-usage.codexBusy"] = { terminal: null, at: 5, ms: 20_000 };
  await old.go();
  // The mark of a change Agent Usage makes itself stays.
  assert.equal(old.store["agent-usage.codexBusy"].at, 5);
  assert.deepEqual([old.calls.length, old.store["agent-usage.codexRequest"]], [0, null]);
  const failed = setup({ acct: "b", terminal: "t1", at: Date.now() }, { ok: false, switched: false, error: "Codex is busy." });
  await failed.go();
  assert.deepEqual([failed.notes[0].body, failed.notes[0].level, failed.store["agent-usage.pollSources"].codexLogin], ["Codex is busy.", "error", "a"]);
});

test("the mark of another change that began meanwhile stays", async () => {
  const s = setup({ acct: "b", terminal: "t1", at: Date.now() }, { ok: true, switched: true });
  Object.defineProperty(s.calls, "push", { value: () => { s.store["agent-usage.codexBusy"] = { terminal: null, at: 5, ms: 20_000 }; } });
  await s.go();
  assert.equal(s.store["agent-usage.codexBusy"].at, 5);
});

test("a switch counts from now, also when the poll already named the account", async () => {
  const s = setup({ acct: "a", terminal: "t1", at: Date.now() }, { ok: true, switched: true });
  await s.go();
  assert.ok(s.store["agent-usage.pollSources"].codexLoginAt > 0);
});

test("a delayed account notification never contains a name or email", async () => {
  for (const key of ["names.hidden", "agent-usage.hideCodexEmails"]) {
    const s = setup({ acct: "b", name: "Work (work@example.com)", terminal: "t1", at: Date.now() }, { ok: true, switched: true });
    const push = s.calls.push.bind(s.calls);
    s.calls.push = call => { s.store[key] = true; return push(call); };
    await s.go();
    assert.equal(s.notes[0].level, "success");
    assert.doesNotMatch(JSON.stringify(s.notes), /Work|@example/);
  }
});
