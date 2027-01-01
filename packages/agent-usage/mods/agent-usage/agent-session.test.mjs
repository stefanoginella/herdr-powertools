import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { accountAt, family, look, reference } from "./agent-session.mjs";
const id = "11111111-2222-4333-8444-555555555555";
test("the account is the one signed in when Codex started", () => {
  const limits = { codexAcct: "b", codexSince: 200, codexPast: [["a", null, 100], ["c", 100, 200]] };
  assert.deepEqual([50, 100, 150, 250].map(at => accountAt(at, limits, null)), ["a", "c", "c", "b"]);
  assert.equal(accountAt(350, limits, { acct: "d", since: 300 }), "d");
  assert.equal(accountAt(250, limits, { acct: "d", since: 300 }), "b");
  assert.equal(accountAt(50, null, null), null);
});
test("a process older than its parent is not its child", () => {
  const all = new Map([[1, { parent: 0, start: 10 }], [2, { parent: 1, start: 20 }], [3, { parent: 2, start: 30 }], [4, { parent: 1, start: 5 }]]);
  assert.deepEqual(family(all, 1), [1, 2, 3]);
});
test("a chat is found through the shell it runs in; a label of an earlier Codex is not used", async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "session-")); t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const put = (file, text) => { fs.mkdirSync(path.dirname(path.join(home, file)), { recursive: true }); fs.writeFileSync(path.join(home, file), text); };
  put(".claude/sessions/2.json", JSON.stringify({ sessionId: id, startedAt: 5000 })); put(`.claude/projects/p/${id}.jsonl`, "");
  const all = new Map([[1, { parent: 0, start: 10 }], [2, { parent: 1, start: 20 }]]), table = async () => all;
  put(".grok/active_sessions.json", JSON.stringify([{ session_id: id, pid: 2, opened_at: new Date(5000).toISOString() }]));
  const hc = info => async () => JSON.stringify({ pid: 1, ...info });
  const found = await look("t1", { home, table, hc: hc({ status: { app: "claude-code" }, foreground: { pid: 1 } }) });
  assert.equal(found.text, `Claude Code session ${id} · claude --resume ${id} · ${path.join(home, ".claude", "projects", "p", id + ".jsonl")}`);
  put(".local/state/herdr-usage/limits.json", JSON.stringify({ codexAcct: "now", codexSince: 15, codexPast: [] }));
  const codex = pid => look("t1", { home, table, hc: hc({ status: { app: "codex" }, foreground: { pid: 2, argv: ["codex", "resume", id] }, labels: { "codex.account": "labelled", "codex.pid": pid } }) });
  assert.deepEqual([(await codex("2")).acct, (await codex("7")).acct], ["labelled", "now"]);
  // No records to look in: not the chat it was started with, since it can have moved to another one.
  assert.equal((await codex("2")).text, null);
  // A record from before the process started is of an earlier one with its pid.
  const app = name => look("t1", { home, table, hc: hc({ status: { app: name }, foreground: { pid: 1 } }) });
  assert.deepEqual([(await app("claude-code")).id, (await app("grok")).id], [id, id]);
  all.get(2).start = 6000;
  assert.deepEqual([(await app("claude-code")).id, (await app("grok")).id], [null, null]);
});
const sqlite = await import("node:sqlite").catch(() => null);
test("a Codex chat is the last one its own process wrote about, not an earlier process's with its pid", { skip: !sqlite && "this Node has no node:sqlite" }, async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "session-")); t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  fs.mkdirSync(path.join(home, ".codex"));
  const write = (name, sql, ...row) => { const db = new sqlite.DatabaseSync(path.join(home, ".codex", name)); if (row.length) db.prepare(sql).run(...row); else db.exec(sql); db.close(); };
  const transcript = path.join(home, "x.jsonl"), other = id.replace("11111111", "22222222"), helper = id.replace("11111111", "33333333");
  write("logs_1.sqlite", `create table logs (thread_id text, process_uuid text, ts integer);
    insert into logs values ('${other}', 'pid:2:a', 1000), ('${helper}', 'pid:2:b', 2005)`);
  write("state_1.sqlite", `create table threads (id text, rollout_path text, source text);
    insert into threads values ('${other}', '/y.jsonl', 'cli'), ('${helper}', '/z.jsonl', 'subagent')`);
  // Bound: the temporary folder's path can hold an apostrophe.
  write("state_1.sqlite", "insert into threads values (?, ?, 'cli')", id, transcript);
  // Started within the second 2000: the log has whole seconds.
  const all = new Map([[1, { parent: 0, start: 10 }], [2, { parent: 1, start: 2_000_400 }]]), resumed = id.replace("11111111", "44444444");
  const found = (argv = ["codex", "resume", resumed]) => look("t1", { home, table: async () => all, hc: async () => JSON.stringify({ pid: 1, status: { app: "codex" }, foreground: { pid: 2, argv } }) });
  assert.equal((await found()).id, null);
  // Nothing written yet: the chat it resumed.
  write("logs_1.sqlite", `delete from logs where process_uuid = 'pid:2:b'`);
  write("state_1.sqlite", `insert into threads values ('${resumed}', '/r.jsonl', 'cli')`);
  assert.deepEqual([(await found()).id, (await found(["codex"])).id], [resumed, null]);
  write("logs_1.sqlite", `insert into logs values ('${id}', 'pid:2:b', 2000)`);
  // A transcript that is gone has no path to copy.
  assert.equal((await found()).text, `Codex session ${id} · codex://threads/${id}`);
  fs.writeFileSync(transcript, "");
  assert.equal((await found()).text, reference({ app: "Codex", id, link: `codex://threads/${id}`, file: transcript }));
});
