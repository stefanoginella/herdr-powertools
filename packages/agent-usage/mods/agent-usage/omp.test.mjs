// node --test omp.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { prepare, rangeView } from './reduce.js';

const collector = fileURLToPath(new URL('./collect.mjs', import.meta.url));
const now = Date.parse('2026-11-24T12:00:00Z');
const date = ms => new Date(ms).toISOString();
const jl = (...items) => items.map(x => JSON.stringify(x)).join('\n') + '\n';
const project = '/work/code/demo';
// A session's entries are never older than its header, so fixtures start it three days back.
const header = (id, extra = {}) => ({ type: 'session', version: 3, id, timestamp: date(now - 3 * 86400000), cwd: project, ...extra });
const usage = { input: 12, output: 7, reasoningTokens: 3, cacheRead: 20, cacheWrite: 1, totalTokens: 40, cost: { total: 0.25 } };
const reply = (id, ts = now, u = usage) => ({ type: 'message', id, timestamp: date(ts),
  message: { role: 'assistant', provider: 'anthropic', model: 'claude-demo', usage: u, timestamp: ts } });
const helper = { type: 'model_usage', id: 'abcd1234', timestamp: date(now - 86400000), purpose: 'title-fork', model: 'small', usage };

function homeOf(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-omp-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  return home;
}
function put(home, name, text, agentDir = path.join(home, '.omp', 'agent')) {
  const file = path.join(agentDir, 'sessions', 'demo', name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
}
function run(home, args = [], env = {}) {
  return JSON.parse(execFileSync(process.execPath, [collector, '--home', home, '--now', String(now), '--no-devcontainers',
    '--no-state', '--no-rg', ...args], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', ...env } }));
}

test('OMP counts output once and charges helper calls without adding a reply or a session on their day', t => {
  const home = homeOf(t);
  const text = jl({ type: 'title', title: 'First' }, header('main'), helper, reply('00000001'),
    { type: 'title_change', title: 'Final' }, { type: 'title_change', title: ' ' });
  put(home, 'main.jsonl', text);
  const doc = run(home);
  assert.deepEqual(doc.rows.map(r => [r.agent, r.model, r.n, r.in, r.out, r.cr, r.cw, r.cost]), [
    ['omp', 'small', 0, 12, 7, 20, 1, 0.25], ['omp', 'claude-demo', 1, 12, 7, 20, 1, 0.25],
  ]);
  assert.deepEqual(doc.sessions.map(s => [s.project, s.n]), [[project, 1]]);
  assert.deepEqual(doc.top.map(s => [s.title, s.n, s.tok, s.cost]), [['Final', 1, 80, 0.5]]);
  assert.deepEqual([doc.took.files, doc.took.bytes], [1, Buffer.byteLength(text)]);
  assert.equal(doc.took.sources.find(s => s.agent === 'omp').files, 1);
});

test('OMP zero cost means no price, even for a Claude model', t => {
  const home = homeOf(t);
  put(home, 'free.jsonl', jl(header('free'), reply('00000001', now, { ...usage, cost: { total: 0 } })));
  const doc = run(home);
  assert.equal(doc.rows[0].cost, null);
  assert.equal(doc.top[0].cost, null);
});

test('nested tasks spend in their own folder but count under the root session and title', t => {
  const home = homeOf(t);
  const root = put(home, 'root.jsonl', jl({ type: 'title', title: 'Root' }, header('main'), reply('00000001')));
  const parent = put(home, 'root/task.jsonl', jl(header('child', { forkTrigger: 'task', parentSession: root })));
  put(home, 'root/task/nested.jsonl', jl(header('leaf', { cwd: '/work/child', forkTrigger: 'task', parentSession: parent }), reply('00000002')));
  const doc = run(home);
  assert.deepEqual(doc.rows.map(r => [r.project, r.sub, r.n]), [['/work/child', true, 1], [project, false, 1]]);
  assert.deepEqual(doc.sessions.map(s => [s.project, s.n]), [[project, 1]]);
  assert.deepEqual(doc.top.map(s => [s.sessionId, s.title, s.project, s.sub, s.tok]), [['main', 'Root', project, 0.5, 80]]);
});

test('an older task without forkTrigger is known by its folder, a fork beside its parent is not', t => {
  const home = homeOf(t);
  const root = put(home, 'root.jsonl', jl(header('main'), reply('00000001')));
  put(home, 'root/Worker.jsonl', jl(header('older-task', { parentSession: root }), reply('00000002')));
  // The oldest versions named the parent by id only.
  put(home, 'root/Oldest.jsonl', jl(header('oldest-task', { parentSession: 'main' }), reply('00000004')));
  put(home, 'sibling.jsonl', jl(header('fork', { parentSession: root }), reply('00000003')));
  const doc = run(home);
  assert.deepEqual(doc.rows.map(r => [r.sub, r.n]).sort(), [[false, 2], [true, 2]]);
  assert.deepEqual(doc.top.map(s => [s.sessionId, s.n, s.sub]).sort(), [['fork', 1, 0], ['main', 3, 0.6667]]);
});

test('an older task stays a task in saved history while its parent file is gone', t => {
  const home = homeOf(t), state = path.join(home, 'state'), old = now - 15 * 86400000;
  const parentText = jl(header('main', { timestamp: date(old - 60000) }));
  const root = put(home, 'root.jsonl', parentText);
  put(home, 'root/Worker.jsonl', jl(header('older-task', { timestamp: date(old - 60000), parentSession: root }), reply('00000001', old)));
  const scan = () => JSON.parse(execFileSync(process.execPath, [collector, '--home', home, '--now', String(now),
    '--no-devcontainers', '--no-rg', '--state', state], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC' } }))
    .rows.map(r => [r.sub, r.n, r.cost]);
  assert.deepEqual(scan(), [[true, 1, 0.25]]);
  fs.rmSync(root);
  assert.deepEqual(scan(), [[true, 1, 0.25]]);
  fs.writeFileSync(root, parentText);
  assert.deepEqual(scan(), [[true, 1, 0.25]]);
});

test('a charge without tokens still counts', t => {
  const home = homeOf(t);
  put(home, 'charge.jsonl', jl(header('charge'), reply('00000001', now,
    { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { total: 0.5 } })));
  assert.deepEqual(run(home).rows.map(r => [r.n, r.cost]), [[1, 0.5]]);
});

test('tasks of a missing parent stay one session, also after the parent returns', t => {
  const home = homeOf(t), state = path.join(home, 'state'), old = now - 15 * 86400000;
  const parentFile = path.join(home, '.omp', 'agent', 'sessions', 'demo', 'root.jsonl');
  const task = (id, ts) => jl(header(id, { timestamp: date(old - 60000), forkTrigger: 'task', parentSession: parentFile, title: 'Task ' + id }), reply(id, ts));
  put(home, 'root/a.jsonl', task('0000000a', old));
  put(home, 'root/b.jsonl', task('0000000b', old + 1000));
  const scan = () => JSON.parse(execFileSync(process.execPath, [collector, '--home', home, '--now', String(now),
    '--no-devcontainers', '--no-rg', '--state', state], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC' } }));
  let doc = scan();
  assert.deepEqual(doc.rows.map(r => [r.sub, r.n]), [[true, 2]]);
  assert.deepEqual(doc.sessions.map(s => s.n), [1]);
  assert.deepEqual(doc.top.map(s => [s.sessionId, s.n, s.title]), [['root', 2, 'Task 0000000a']]);
  put(home, 'root.jsonl', jl(header('main', { timestamp: date(old - 120000) })));
  doc = scan();
  assert.deepEqual(doc.sessions.map(s => s.n), [1]);
  assert.deepEqual(doc.top.map(s => [s.sessionId, s.n]), [['main', 2]]);
});

test('a fork keeps distinct timestamps with the same short id but not copied usage', t => {
  const home = homeOf(t);
  const first = reply('12345678', now - 10000);
  put(home, 'original.jsonl', jl(header('original'), first, helper));
  put(home, 'fork.jsonl', jl(header('fork', { timestamp: date(now - 5000), cwd: '/work/fork' }), first, helper, reply('12345678')));
  const doc = run(home);
  assert.deepEqual(doc.rows.map(r => [r.project, r.n, r.cost]), [[project, 0, 0.25], [project, 1, 0.25], ['/work/fork', 1, 0.25]]);
});

test('a /fork with a parent session stays a session of its own', t => {
  const home = homeOf(t);
  const original = put(home, 'original.jsonl', jl({ type: 'title', title: 'Original' }, header('original'), reply('00000001')));
  put(home, 'fork.jsonl', jl({ type: 'title', title: 'Forked' }, header('fork', { parentSession: original }), reply('00000002')));
  const doc = run(home);
  assert.deepEqual(doc.rows.map(r => [r.sub, r.n]), [[false, 2]]);
  assert.deepEqual(doc.top.map(s => [s.sessionId, s.title, s.n]).sort(), [['fork', 'Forked', 1], ['original', 'Original', 1]]);
});

test('OMP maps its own Herdr worktree to the repository from cwd', t => {
  const home = homeOf(t);
  put(home, 'repo.jsonl', jl(header('repo'), reply('00000001')));
  put(home, 'branch.jsonl', jl(header('branch', { cwd: path.join(home, '.herdr', 'worktrees', 'demo', 'feature') }), reply('00000002')));
  assert.deepEqual(run(home).rows.map(r => [r.project, r.n]), [[project, 2]]);
});

test('--no-omp skips the source and lists it in off', t => {
  const home = homeOf(t);
  put(home, 'main.jsonl', jl(header('main'), reply('00000001')));
  const doc = run(home, ['--no-omp']);
  assert.deepEqual(doc.off, ['omp']);
  assert.deepEqual(doc.rows, []);
  assert.equal(doc.took.files, 0);
});

test('Pi sessions under PI_CODING_AGENT_DIR never count as OMP, with or without --home', t => {
  const home = homeOf(t), pi = path.join(home, '.pi', 'agent');
  put(home, 'omp.jsonl', jl(header('omp'), reply('00000001')));
  put(home, 'pi.jsonl', jl(header('pi'), reply('00000002')), pi);
  assert.deepEqual(run(home, [], { PI_CODING_AGENT_DIR: pi }).top.map(s => s.sessionId), ['omp']);
  // The usual launch has no --home, where other sources honor their environment overrides.
  const doc = JSON.parse(execFileSync(process.execPath, [collector, '--now', String(now), '--no-devcontainers', '--no-state',
    '--no-rg', '--no-claude', '--no-codex', '--no-copilot', '--no-opencode', '--no-agy', '--no-quotas'],
  { encoding: 'utf8', env: { ...process.env, TZ: 'UTC', HOME: home, USERPROFILE: home, PI_CODING_AGENT_DIR: pi } }));
  assert.deepEqual(doc.top.map(s => s.sessionId), ['omp']);
});

test('a resumed copy never counts the original again once saved history outlives it', t => {
  const home = homeOf(t), state = path.join(home, 'state');
  const day = 86400000, old = now - 15 * day;
  const original = put(home, 'original.jsonl', jl(header('original', { timestamp: date(old - 60000) }), reply('00000001', old)));
  put(home, 'copy.jsonl', jl(header('copy', { timestamp: date(old + 60000), cwd: '/work/other' }), reply('00000001', old),
    reply('00000002', old + 120000)));
  const tokens = () => JSON.parse(execFileSync(process.execPath, [collector, '--home', home, '--now', String(now),
    '--no-devcontainers', '--no-rg', '--state', state], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC' } }))
    .rows.reduce((n, r) => n + r.in + r.out + r.cr + r.cw, 0);
  assert.equal(tokens(), 80);
  fs.rmSync(original);
  assert.equal(tokens(), 80);
});

test('a missing middle task keeps its child under the surviving root, also after it returns', t => {
  const home = homeOf(t), state = path.join(home, 'state'), old = now - 15 * 86400000;
  const at = { timestamp: date(old - 60000) };
  put(home, 'root.jsonl', jl(header('main', at), reply('00000001', old)));
  const worker = put(home, 'root/worker.jsonl', jl(header('worker', at), reply('00000002', old + 1000)));
  const workerText = fs.readFileSync(worker, 'utf8');
  put(home, 'root/worker/leaf.jsonl', jl(header('leaf', at), reply('00000003', old + 2000)));
  const scan = () => JSON.parse(execFileSync(process.execPath, [collector, '--home', home, '--now', String(now),
    '--no-devcontainers', '--no-rg', '--state', state], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC' } })).sessions.map(s => s.n);
  assert.deepEqual(scan(), [1]);
  fs.rmSync(worker);
  assert.deepEqual(scan(), [1]);
  fs.writeFileSync(worker, workerText);
  assert.deepEqual(scan(), [1]);
});

test('two missing middle tasks still lead their children to the surviving root', t => {
  const home = homeOf(t);
  put(home, 'root.jsonl', jl(header('main'), reply('00000001')));
  put(home, 'root/m/n/leaf.jsonl', jl(header('leaf'), reply('00000002')));
  put(home, 'root/m/n/sibling.jsonl', jl(header('sibling'), reply('00000003')));
  const doc = run(home);
  assert.deepEqual(doc.top.map(s => [s.sessionId, s.n]), [['main', 3]]);
  assert.deepEqual(doc.sessions.map(s => s.n), [1]);
});

test('a copy in its header millisecond stays with the original, also once the original is gone', t => {
  const home = homeOf(t), state = path.join(home, 'state'), start = now - 15 * 86400000;
  const copied = reply('00000001', start);
  const original = put(home, 'original.jsonl', jl(header('original', { timestamp: date(start - 60000) }), copied));
  put(home, 'resumed.jsonl', jl(header('resumed', { timestamp: date(start), cwd: '/work/other' }), copied, reply('00000002', start + 1)));
  const scan = () => JSON.parse(execFileSync(process.execPath, [collector, '--home', home, '--now', String(now),
    '--no-devcontainers', '--no-rg', '--state', state], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC' } }))
    .rows.map(r => [r.project, r.n]).sort();
  assert.deepEqual(scan(), [[project, 1], ['/work/other', 1]]);
  fs.rmSync(original);
  assert.deepEqual(scan(), [[project, 1], ['/work/other', 1]]);
});

// OMP moves a session to a continuation after a write conflict (`#moveOffSessionFile`). The new
// file copies the session, plus the replies whose write to the old file failed: those are stamped
// before or in its header's millisecond, and only it holds them.
test('a continuation counts the replies only it holds, also in its header millisecond', t => {
  const home = homeOf(t), state = path.join(home, 'state'), start = now - 15 * 86400000;
  const a = reply('0000000a', start), b = reply('0000000b', start + 1000), c = reply('0000000c', start + 2000);
  const e = reply('0000000e', start + 4000);
  const original = put(home, 'original.jsonl', jl(header('original', { timestamp: date(start - 60000) }), a));
  const moved = (id, from, at) => header(id, { timestamp: date(at), parentSession: from, continuationOf: from });
  // b failed to reach the original, c failed in the header's own millisecond.
  put(home, 'first.jsonl', jl(moved('first', 'original', start + 2000), a, b, c, reply('0000000d', start + 3000)));
  // A continuation of a continuation: e failed to reach the first one.
  put(home, 'second.jsonl', jl(moved('second', 'first', start + 5000), a, b, c, reply('0000000d', start + 3000), e,
    reply('0000000f', start + 6000)));
  const scan = () => JSON.parse(execFileSync(process.execPath, [collector, '--home', home, '--now', String(now),
    '--no-devcontainers', '--no-rg', '--state', state], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC' } }))
    .rows.reduce((n, r) => n + r.n, 0);
  assert.equal(scan(), 6);
  // The original gone, its copies are not counted again, and settled history keeps them.
  fs.rmSync(original);
  assert.equal(scan(), 6);
});

// A fork, resume or continuation copies the session's folder (`copySessionArtifacts`), task files
// included: a copied task keeps its header and its parentSession naming the original.
test('a task copied with a fork counts its inherited replies once and its own under the fork', t => {
  const home = homeOf(t), state = path.join(home, 'state'), start = now - 15 * 86400000;
  const at = ms => ({ timestamp: date(ms) });
  const root = put(home, 'root.jsonl', jl(header('main', at(start)), reply('00000001', start + 1000)));
  const task = header('task', { ...at(start + 2000), forkTrigger: 'task', parentSession: root });
  const inherited = reply('00000002', start + 3000);
  put(home, 'root/task.jsonl', jl(task, inherited));
  put(home, 'fork.jsonl', jl(header('fork', { ...at(start + 5000), parentSession: root }), reply('00000001', start + 1000),
    reply('00000003', start + 6000)));
  const copy = put(home, 'fork/task.jsonl', jl(task, inherited, reply('00000004', start + 7000)));
  const scan = () => {
    const doc = JSON.parse(execFileSync(process.execPath, [collector, '--home', home, '--now', String(now),
      '--no-devcontainers', '--no-rg', '--state', state], { encoding: 'utf8', env: { ...process.env, TZ: 'UTC' } }));
    return [doc.rows.reduce((n, r) => n + r.n, 0), doc.rows.reduce((n, r) => n + r.cost, 0)];
  };
  assert.deepEqual(scan(), [4, 1]);
  const doc = run(home);
  assert.deepEqual(doc.top.map(s => [s.sessionId, s.n]).sort(), [['fork', 2], ['main', 2]]);
  // With the fork's own file gone, its task folder still names the session it belongs to.
  const forkText = fs.readFileSync(path.join(path.dirname(copy), '..', 'fork.jsonl'), 'utf8');
  fs.rmSync(path.join(path.dirname(copy), '..', 'fork.jsonl'));
  assert.deepEqual(run(home).top.map(s => [s.n, s.tok]).sort(), [[1, 40], [2, 80]]);
  fs.writeFileSync(path.join(path.dirname(copy), '..', 'fork.jsonl'), forkText);
  // Settled history keeps the copy's own reply, and never the inherited one twice.
  fs.rmSync(copy);
  assert.deepEqual(scan(), [4, 1]);
});

test('on Windows a parent path in other letter case still finds its parent', { skip: process.platform !== 'win32' }, t => {
  const home = homeOf(t);
  const root = put(home, 'root.jsonl', jl(header('main'), reply('00000001')));
  put(home, 'root/task.jsonl', jl(header('task', { forkTrigger: 'task', parentSession: root.toUpperCase() }), reply('00000002')));
  const doc = run(home);
  assert.deepEqual(doc.top.map(s => [s.sessionId, s.n]), [['main', 2]]);
  assert.deepEqual(doc.sessions.map(s => s.n), [1]);
});

test('a missing root takes its project folder cwd, not its task cwd', t => {
  const home = homeOf(t);
  put(home, 'other.jsonl', jl(header('other')));
  put(home, 'root/task.jsonl', jl(header('task', { forkTrigger: 'task', cwd: '/work/task',
    parentSession: path.join(home, '.omp', 'agent', 'sessions', 'demo', 'root.jsonl') }), reply('00000001')));
  const doc = run(home);
  assert.deepEqual(doc.rows.map(r => [r.project, r.sub]), [['/work/task', true]]);
  assert.deepEqual(doc.sessions.map(s => s.project), [project]);
});

test('a reply is dated when its request started, like omp stats', t => {
  const home = homeOf(t);
  const midnight = Date.parse('2026-11-24T00:00:00Z');
  const late = reply('00000001', midnight + 16000);
  late.message.timestamp = midnight - 2000;
  put(home, 'late.jsonl', jl(header('late'), late));
  assert.deepEqual(run(home).rows.map(r => [r.d, r.h, r.n]), [['2026-11-23', 23, 1]]);
});

test('the header title names the session until a title record replaces it', t => {
  const home = homeOf(t);
  put(home, 'a.jsonl', jl(header('a', { title: 'From header', titleSource: 'auto' }), reply('00000001')));
  put(home, 'b.jsonl', jl(header('b', { title: 'Old', titleSource: 'auto' }), { type: 'title_change', title: 'New' }, reply('00000002')));
  assert.deepEqual(run(home).top.map(s => [s.sessionId, s.title]).sort(), [['a', 'From header'], ['b', 'New']]);
});

// Records below keep the shape of real OMP 19.5–19.8 session files. Ids, folders, titles
// and times are made up; the usage numbers are kept.
const real = {
  root: { type: 'session', version: 3, id: '01a28a2e-0000-7000-8000-000000000001', timestamp: '2026-11-24T09:24:09.854Z',
    cwd: '/work/code/demo', title: 'Demo task', titleSource: 'auto' },
  reply: { type: 'message', id: 'c569bd4c', parentId: 'b4442e14', timestamp: '2026-11-24T09:24:34.776Z',
    message: { role: 'assistant', api: 'openai-codex-responses', provider: 'openai-codex', model: 'gpt-6.3-astra',
      usage: { input: 15190, output: 187, cacheRead: 0, cacheWrite: 0, totalTokens: 15377,
        cost: { input: 0.12152, output: 0.00748, cacheRead: 0, cacheWrite: 0, total: 0.129 }, premiumRequests: 0 },
      stopReason: 'toolUse', timestamp: Date.parse('2026-11-24T09:24:30.159Z') } },
  title: { type: 'model_usage', id: '31472149', parentId: 'b4442e14', timestamp: '2026-11-24T09:24:36.823Z',
    runtime: { version: '19.8.2' }, purpose: 'title-fork', api: 'openai-codex-responses', provider: 'openai-codex', model: 'gpt-6.3-astra',
    usage: { input: 581, output: 35, cacheRead: 15187, cacheWrite: 0, totalTokens: 15803,
      cost: { input: 0.004648, output: 0.0014, cacheRead: 0.0060748, cacheWrite: 0, total: 0.0121228 }, premiumRequests: 0 },
    stopReason: 'stop', duration: 2078.04, ttft: 1556.85, activeLeafId: 'b9f25dd9' },
  // 19.5.1 had no price for this model yet and wrote zero; `omp stats` reprices it later.
  unpriced: { type: 'message', id: 'de5be40a', timestamp: '2026-11-24T10:55:42.521Z', runtime: { version: '19.5.1' },
    message: { role: 'assistant', provider: 'openai-codex', model: 'gpt-6.3-astra',
      usage: { input: 141951, output: 196, cacheRead: 0, cacheWrite: 0, totalTokens: 142147,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 }, premiumRequests: 0 },
      stopReason: 'toolUse', timestamp: Date.parse('2026-11-24T10:55:35.094Z') } },
};

test('anonymized real sessions: a task, a resumed copy and an unpriced old reply', t => {
  const home = homeOf(t);
  const root = put(home, 'root.jsonl', jl(real.root, real.reply, real.title, real.unpriced));
  put(home, 'root/Worker.jsonl', jl({ type: 'title', v: 1, title: '', updatedAt: '2026-11-24T09:30:00.000Z' },
    { ...real.root, id: '01a28a2e-0000-7000-8000-000000000002', timestamp: '2026-11-24T09:30:00.000Z', title: undefined,
      titleSource: undefined, parentSession: root, forkTrigger: 'task' },
    { ...real.reply, id: '9a0b1c2d', timestamp: '2026-11-24T09:31:00.000Z' }));
  // Codex web-search helpers report totalTokens above the four counters (3968 here). Neither the
  // file nor `omp stats` says which counter holds the rest, so only the four counters count.
  const search = { ...real.title, id: '5e4c3b2a', timestamp: '2026-11-24T09:40:00.000Z', purpose: 'web-search', provider: 'codex',
    usage: { input: 10839, output: 377, cacheRead: 0, cacheWrite: 0, totalTokens: 15184, cost: { total: 0.05 } } };
  fs.appendFileSync(root, jl(search));
  // A resumed session copies the original's lines byte for byte and adds its own.
  put(home, 'copy.jsonl', jl({ ...real.root, id: '01a28a2e-0000-7000-8000-000000000003', timestamp: '2026-11-24T11:00:00.000Z',
    parentSession: root, providerPromptCacheKey: 'demo', seanceSource: 'demo' }, real.reply, real.title, real.unpriced,
    { ...real.reply, id: '0f1e2d3c', timestamp: '2026-11-24T11:05:00.000Z' }));
  const doc = run(home);
  const replies = doc.rows.reduce((n, r) => n + r.n, 0);
  const tokens = doc.rows.reduce((n, r) => n + r.in + r.out + r.cr + r.cw, 0);
  // Four distinct replies and two helper calls, each counted once.
  assert.equal(replies, 4);
  assert.equal(tokens, 15377 * 3 + 15803 + 142147 + 10839 + 377);
  assert.deepEqual(doc.rows.filter(r => r.sub).map(r => r.n), [1]);
  assert.deepEqual(doc.rows.filter(r => r.cost === null).map(r => r.n), [1]);
  assert.deepEqual(doc.top.map(s => [s.title, s.n]).sort(), [['Demo task', 1], ['Demo task', 3]]);
});

test('calls without tokens or charge add no reply, row or session, but partial usage stays', t => {
  const home = homeOf(t);
  const none = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { total: 0 } };
  const failed = reply('00000001', now, none);
  failed.message.stopReason = 'error';
  const aborted = reply('00000002', now, { ...usage, input: 30, output: -5, cacheRead: 'x', cacheWrite: 0, cost: { total: 0 } });
  aborted.message.stopReason = 'aborted';
  put(home, 'empty.jsonl', jl(header('empty'), failed, { ...helper, timestamp: date(now), usage: none }));
  put(home, 'partial.jsonl', jl(header('partial'), aborted));
  const doc = run(home);
  assert.deepEqual(doc.rows.map(r => [r.n, r.in, r.out, r.cr, r.cw, r.cost]), [[1, 30, 0, 0, 0, null]]);
  assert.deepEqual(doc.top.map(s => s.sessionId), ['partial']);
  assert.deepEqual(doc.sessions.map(s => s.n), [1]);
});

test('malformed lines, non-assistant messages and unrelated JSONL do not contribute usage', t => {
  const home = homeOf(t);
  put(home, 'other.jsonl', jl({ type: 'title', title: 'Other' }, reply('00000001')));
  put(home, 'late.jsonl', '{}\n'.repeat(8) + jl(header('late'), reply('00000002')));
  const user = reply('00000003');
  user.message.role = 'user';
  const bad = reply('00000005');
  bad.timestamp = { toString: null };
  put(home, 'real.jsonl', jl(header('real'), user, bad) + '{"usage":\n' + jl(reply('00000004')));
  assert.deepEqual(run(home).top.map(s => [s.sessionId, s.n]), [['real', 1]]);
});

test('the reducer keeps OMP usage in a separate priced model group', t => {
  const home = homeOf(t);
  put(home, 'main.jsonl', jl(header('main'), reply('00000001')));
  const data = prepare([{ machine: null, doc: run(home) }], now);
  const group = rangeView(data, 'week', null, now, []).byAgent.omp;
  assert.deepEqual([group.T, group.cost], [40, 0.25]);
  assert.deepEqual(group.models.map(m => [m.from, m.id, m.priced]), [['omp', 'claude-demo', true]]);
});
