// omp as a quota-file producer (--omp-quotas): a stand-in for `omp usage`, made-up accounts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const collector = fileURLToPath(new URL('./collect.mjs', import.meta.url));
const now = Date.parse('2026-11-24T10:00:00Z');
const minute = 60_000, hour = 60 * minute, day = 24 * hour;
const WEEK_MS = 7 * day, FIVE_MS = 5 * hour;
const digest = (provider, id) => createHash('sha256').update(`agent-usage-account:${provider}:${id}`).digest('hex');
const RAW = /made-up-|example\.invalid/;
const claude1 = digest('claude', 'made-up-claude-1'), claude2 = digest('claude', 'made-up-claude-2');
const codex1 = digest('codex', 'made-up-codex-1');

const limit = (durationMs, resetsAt, usedFraction, extra = {}) => ({
  scope: {}, window: { durationMs, resetsAt }, amount: { usedFraction, unit: 'percent' }, ...extra,
});
const live = {
  reports: [
    { provider: 'anthropic', fetchedAt: now - minute, metadata: { accountId: 'made-up-claude-1', email: 'someone@example.invalid' }, limits: [
      limit(WEEK_MS, now + 3 * day, 0.42),
      limit(FIVE_MS, now + 2 * hour, 0.1),
      limit(WEEK_MS, now + 3 * day, 0.99, { scope: { tier: 'made-up-tier' } }), // one model's
      limit(day, now + day, 0.5), // no window of ours
    ] },
    { provider: 'openai-codex', fetchedAt: now - 2 * minute, metadata: { accountId: 'made-up-codex-1' }, limits: [
      limit(WEEK_MS, now + 4 * day, 0.2),
    ] },
    { provider: 'made-up-provider', fetchedAt: now, metadata: { accountId: 'made-up-other' }, limits: [limit(WEEK_MS, now + day, 0.3)] },
  ],
};
const entry = (provider, accountId, limitId, windowLabel, recordedAt, usedFraction, resetsAt) =>
  ({ recordedAt, provider, accountKey: 'made-up-key', email: 'someone@example.invalid', accountId, limitId, label: 'x', windowLabel, usedFraction, status: 'ok', resetsAt });
const history = {
  generatedAt: now,
  entries: [
    entry('anthropic', 'made-up-claude-2', 'anthropic:7d', '7 Day', now - 2 * hour, 0.3, now + 2 * day),
    entry('anthropic', 'made-up-claude-2', 'anthropic:7d', '7 Day', now - hour, 0.35, now + 2 * day), // newest wins
    entry('anthropic', 'made-up-claude-2', 'anthropic:7d', '7 Day', now - 3 * hour, 0.9, now + 2 * day),
    entry('anthropic', 'made-up-claude-2', 'anthropic:7d:made-up-tier', '7 Day', now - hour, 0.8, now + 2 * day),
    entry('anthropic', 'made-up-claude-2', 'anthropic:5h', '5 Hour', now - hour, 0.05, now + 3 * hour),
    entry('openai-codex', 'made-up-codex-1', 'openai-codex:primary', '7 days', now - hour, 0.25, now + 4 * day),
    entry('openai-codex', 'made-up-codex-1', 'openai-codex:secondary', '5 hours', now - hour, 0.5, now + 2 * hour),
    entry('openai-codex', 'made-up-codex-1', 'openai-codex:primary', 'Monthly', now - minute, 0.7, now + 4 * day),
    entry('openai-codex', 'made-up-codex-1', 'openai-codex:made-up', '7 days', now - minute, 0.7, now + 4 * day),
  ],
};

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-omp-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = path.join(home, '.local', 'state', 'herdr-usage', 'quotas');
  const state = path.join(home, 'history');
  const cli = path.join(home, 'fake omp.mjs'), log = path.join(home, 'calls');
  fs.writeFileSync(cli, `
    import { appendFileSync, existsSync, readFileSync } from 'node:fs';
    const { live, history, log, hold } = JSON.parse(process.env.FAKE_OMP);
    const args = process.argv.slice(2);
    appendFileSync(log, JSON.stringify(args) + '\\n');
    const doc = args.includes('--history') ? history : live;
    if (doc === 'fail') process.exit(1);
    while (hold && !existsSync(hold)) await new Promise((r) => setTimeout(r, 10)); // answers late
    process.stdout.write(doc.file ? readFileSync(doc.file) : JSON.stringify(doc).replaceAll('"NOW"', Date.now()));
  `);
  // → { doc, calls }: the printed document and the omp commands this run started. `at` null: the
  // real clock, and "NOW" in a fake document is when omp answers.
  function run(at, args, fake = {}, { mock = true } = {}) {
    fs.writeFileSync(log, '');
    if (fake.history?.file) { // a document too long for the environment
      const file = path.join(home, 'calls');
      fs.writeFileSync(file + '.json', JSON.stringify(fake.history.file));
      fake = { ...fake, history: { file: file + '.json' } };
    }
    const env = { ...process.env, FAKE_OMP: JSON.stringify({ live, history, log, ...fake }) };
    if (mock) env.HERDR_USAGE_OMP = JSON.stringify([process.execPath, cli]);
    else delete env.HERDR_USAGE_OMP;
    const r = spawnSync(process.execPath, [collector, '--home', home, ...(at === null ? [] : ['--now', String(at)]), '--state', state,
      '--no-devcontainers', '--no-rg', ...args], { encoding: 'utf8', env });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    assert.doesNotMatch(r.stdout, RAW);
    const calls = fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l));
    return { doc: JSON.parse(r.stdout), calls };
  }
  // A collector left running, with its own log of omp commands. → { calls(), done }
  function start(at, args, fake = {}) {
    const own = path.join(home, `calls-${Math.random()}`);
    const p = spawn(process.execPath, [collector, '--home', home, ...(at === null ? [] : ['--now', String(at)]), '--state', state,
      '--no-devcontainers', '--no-rg', ...args], { stdio: ['ignore', 'ignore', 'pipe'],
      env: { ...process.env, HERDR_USAGE_OMP: JSON.stringify([process.execPath, cli]), FAKE_OMP: JSON.stringify({ live, history, ...fake, log: own }) } });
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    const done = new Promise((resolve) => p.on('close', (code) => { assert.deepEqual([code, err], [0, '']); resolve(); }));
    return { calls: () => (fs.existsSync(own) ? fs.readFileSync(own, 'utf8').trim().split('\n').length : 0), done };
  }
  const files = () => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => !n.startsWith('.')).sort() : []);
  const read = (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
  // Nothing written anywhere under the home holds a raw account id or email.
  function private_() {
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(path.join(d, e.name)) : e.name === 'fake omp.mjs' || e.name === 'calls' ? [] : [path.join(d, e.name)]);
    for (const f of walk(home)) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), RAW, f);
  }
  return { home, dir, state, run, start, files, read, private_ };
}

const LIVE = ['usage', '--json'];
const HISTORY = ['usage', '--history', '--json', '--days', '8'];
const omp = (provider, acct) => `omp-${provider}-${acct.slice(0, 12)}.json`;

test('live readings: one file per account, model tiers and unknown windows left out', t => {
  const { dir, run, files, read, private_ } = fixture(t);
  const { doc, calls } = run(now, ['--limits', '--omp-quotas', '--omp-quota-network']);
  assert.deepEqual(calls, [LIVE, HISTORY]); // the recorded snapshots, for the trail
  assert.deepEqual(files(), [omp('claude', claude1), omp('codex', codex1)].sort());
  const claude = { v: 1, source: 'omp', provider: 'claude', account: claude1.slice(0, 12), acct: claude1, at: now - minute,
    week: { pct: 42, resets: now + 3 * day }, fiveHour: { pct: 10, resets: now + 2 * hour } };
  const codex = { v: 1, source: 'omp', provider: 'codex', account: codex1.slice(0, 12), acct: codex1, at: now - 2 * minute,
    week: { pct: 20, resets: now + 4 * day, trail: [[now - hour, 25]] } };
  assert.deepEqual(read(omp('claude', claude1)), claude);
  assert.deepEqual(read(omp('codex', codex1)), codex);
  // The same run reads them: `acct` reaches the printed quotas.
  const byAcct = Object.fromEntries(doc.quotas.map((q) => [q.acct, q]));
  assert.deepEqual(Object.keys(byAcct).sort(), [claude1, codex1].sort());
  assert.equal(byAcct[claude1].week.pct, 42);
  assert.equal(byAcct[codex1].source, 'omp');
  assert.equal(claude1, createHash('sha256').update('agent-usage-account:claude:made-up-claude-1').digest('hex'));
  if (process.platform !== 'win32') {
    for (const name of files()) assert.equal(fs.statSync(path.join(dir, name)).mode & 0o777, 0o600);
  }
  private_();
});

test('recorded readings: the newest of each window, Codex windows by label, unknown ones left out', t => {
  const { run, files, read, private_ } = fixture(t);
  const { doc, calls } = run(now, ['--omp-quotas']); // a full collection, offline
  assert.deepEqual(calls, [HISTORY]);
  assert.deepEqual(files(), [omp('claude', claude2), omp('codex', codex1)].sort());
  assert.deepEqual(read(omp('claude', claude2)), { v: 1, source: 'omp', provider: 'claude', account: claude2.slice(0, 12), acct: claude2,
    at: now - hour, week: { pct: 35, resets: now + 2 * day, trail: [[now - 3 * hour, 90], [now - 2 * hour, 30], [now - hour, 35]] },
    fiveHour: { pct: 5, resets: now + 3 * hour } });
  assert.deepEqual(read(omp('codex', codex1)), { v: 1, source: 'omp', provider: 'codex', account: codex1.slice(0, 12), acct: codex1,
    at: now - hour, week: { pct: 25, resets: now + 4 * day, trail: [[now - hour, 25]] }, fiveHour: { pct: 50, resets: now + 2 * hour } });
  assert.deepEqual(doc.quotas.map((q) => q.acct).sort(), [claude2, codex1].sort());
  // Kept through the history step too.
  assert.ok(doc.quotas.every((q) => q.week.trail));
  private_();
});

test('a failed live read falls back to the recorded readings in the same run', t => {
  const { run, files } = fixture(t);
  const { calls } = run(now, ['--limits', '--omp-quotas', '--omp-quota-network'], { live: 'fail' });
  assert.deepEqual(calls, [LIVE, HISTORY]);
  assert.deepEqual(files(), [omp('claude', claude2), omp('codex', codex1)].sort());
  // Output that is no report list is a failure too.
  const again = run(now + 10 * minute, ['--limits', '--omp-quotas', '--omp-quota-network'], { live: { error: 'x' } });
  assert.deepEqual(again.calls, [LIVE, HISTORY]);
});

test('an account the live report names with nothing usable takes its recorded reading; one it doesn\'t name never does', t => {
  const { run, files, read } = fixture(t);
  const network = ['--limits', '--omp-quotas', '--omp-quota-network'];
  const report = (limits, at) => ({ reports: [{ provider: 'anthropic', fetchedAt: at, metadata: { accountId: 'made-up-claude-2' }, limits }] });
  run(now, network, { live: report([limit(WEEK_MS, now + 2 * day, 1.5)], now) }); // over 100%
  assert.deepEqual(files(), [omp('claude', claude2)]); // Codex is in the record, but signed out
  assert.deepEqual([read(omp('claude', claude2)).at, read(omp('claude', claude2)).week.pct], [now - hour, 35]);
  // A usable live reading, then none: the record is older than the reading kept, which stays.
  run(now + 6 * minute, network, { live: report([limit(WEEK_MS, now + 2 * day, 0.41)], now + 6 * minute) });
  run(now + 12 * minute, network, { live: report([], now + 12 * minute) });
  assert.deepEqual([read(omp('claude', claude2)).at, read(omp('claude', claude2)).week.pct], [now + 6 * minute, 41]);
});

test('a report omp fetched while the collector waited is not from the future', t => {
  const { run, read } = fixture(t);
  const start = Date.now();
  run(null, ['--limits', '--omp-quotas', '--omp-quota-network'], { history: 'fail', live: { reports: [
    { provider: 'anthropic', fetchedAt: 'NOW', metadata: { accountId: 'made-up-claude-1' }, limits: [limit(WEEK_MS, start + 3 * day, 0.42)] }] } });
  const file = read(omp('claude', claude1));
  assert.equal(file.week.pct, 42);
  assert.ok(file.at >= start);
});

test('omp runs at most every 5 minutes per mode, and only when asked, locally and with a command', t => {
  const { dir, run } = fixture(t);
  assert.deepEqual(run(now, ['--limits']).calls, []);
  assert.deepEqual(run(now, ['--limits', '--omp-quotas']).calls, [HISTORY]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, '.omp-checked'), 'utf8')), { history: now });
  assert.deepEqual(run(now + 4 * minute, ['--limits', '--omp-quotas']).calls, []);
  assert.deepEqual(run(now + 4 * minute, ['--omp-quotas']).calls, []);
  assert.deepEqual(run(now + 5 * minute, ['--limits', '--omp-quotas']).calls, [HISTORY]);
  // Another mode is another question.
  assert.deepEqual(run(now + 6 * minute, ['--limits', '--omp-quotas', '--omp-quota-network']).calls, [LIVE, HISTORY]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dir, '.omp-checked'), 'utf8')), { history: now + 5 * minute, network: now + 6 * minute });
  // Each mode keeps its own time: a run of one doesn't open the other.
  assert.deepEqual(run(now + 7 * minute, ['--limits', '--omp-quotas']).calls, []);
  assert.deepEqual(run(now + 10 * minute, ['--limits', '--omp-quotas']).calls, [HISTORY]);
  assert.deepEqual(run(now + 10 * minute, ['--limits', '--omp-quotas', '--omp-quota-network']).calls, []);
  for (const flags of [['--no-quotas'], ['--agy-limits'], ['--limits', '--no-quotas']]) {
    assert.deepEqual(run(now + day, ['--omp-quotas', ...flags]).calls, [], flags.join(' '));
  }
  // A --home fixture never runs the real omp.
  fs.rmSync(path.join(dir, '.omp-checked'));
  assert.deepEqual(run(now + day, ['--limits', '--omp-quotas'], {}, { mock: false }).calls, []);
  assert.equal(fs.existsSync(path.join(dir, '.omp-checked')), false);
});

const until = async (ok) => { for (let i = 0; !ok(); i++) { assert.ok(i < 1000, 'waited too long'); await new Promise((r) => setTimeout(r, 10)); } };

test('a collector that waited for the lock sees the run another one took meanwhile, of each mode', async t => {
  const { dir, start } = fixture(t);
  const lock = path.join(dir, '.lock'), marker = path.join(dir, '.omp-checked');
  fs.mkdirSync(lock, { recursive: true });
  const taken = start(null, ['--limits', '--omp-quotas']), other = start(null, ['--limits', '--omp-quotas', '--omp-quota-network']);
  await new Promise((r) => setTimeout(r, 600)); // both are waiting
  const at = Date.now(); // later than either began
  fs.writeFileSync(marker, JSON.stringify({ history: at }));
  fs.rmdirSync(lock);
  await Promise.all([taken.done, other.done]);
  assert.deepEqual([taken.calls(), other.calls()], [0, 2]);
  const marks = JSON.parse(fs.readFileSync(marker, 'utf8'));
  assert.equal(marks.history, at);
  assert.ok(marks.network >= at);
});

test('a run that ends after a newer one neither brings back a signed-out account nor removes the new one', async t => {
  const { home, run, start, files } = fixture(t);
  const at = Date.now(), hold = path.join(home, 'answer');
  const recorded = { entries: [entry('anthropic', 'made-up-claude-2', 'anthropic:7d', '7 Day', at - hour, 0.3, at + 2 * day)] };
  const late = start(null, ['--limits', '--omp-quotas'], { history: recorded, hold });
  await until(() => late.calls() === 1);
  run(null, ['--limits', '--omp-quotas', '--omp-quota-network'], { history: recorded,
    live: { reports: [{ provider: 'anthropic', fetchedAt: at, metadata: { accountId: 'made-up-claude-1' }, limits: [limit(WEEK_MS, at + 3 * day, 0.42)] }] } });
  assert.deepEqual(files(), [omp('claude', claude1)]);
  fs.writeFileSync(hold, '');
  await late.done;
  assert.deepEqual(files(), [omp('claude', claude1)]);
});

test('an account a live report found signed out comes back only with a later snapshot', t => {
  const { run, files, read } = fixture(t);
  const network = ['--limits', '--omp-quotas', '--omp-quota-network'], recorded = ['--limits', '--omp-quotas'];
  const both = [omp('claude', claude2), omp('codex', codex1)].sort();
  run(now, recorded);
  assert.deepEqual(files(), both);
  const only = { reports: [live.reports[1]] }; // Codex alone
  run(now + minute, network, { live: only });
  assert.deepEqual(files(), [omp('codex', codex1)]);
  // The widget polls without --omp-quota-network while Herdr is inactive; a live read can fail too.
  run(now + 6 * minute, recorded);
  assert.deepEqual(files(), [omp('codex', codex1)]);
  run(now + 7 * minute, network, { live: 'fail' });
  assert.deepEqual(files(), [omp('codex', codex1)]);
  // Signed in again: omp records it.
  const again = { entries: [...history.entries, entry('anthropic', 'made-up-claude-2', 'anthropic:7d', '7 Day', now + 10 * minute, 0.4, now + 2 * day)] };
  run(now + 12 * minute, recorded, { history: again });
  assert.deepEqual([files(), read(omp('claude', claude2)).week.pct], [both, 40]);
  // Turned off and on: nothing live is known, so the record alone tells.
  run(now + 13 * minute, network, { live: only });
  assert.deepEqual(files(), [omp('codex', codex1)]);
  run(now + 14 * minute, ['--limits', '--no-omp-quotas']);
  run(now + 14 * minute, recorded);
  assert.deepEqual(files(), both);
});

test('an account a live report named without a usable limit still takes an older snapshot later', t => {
  const network = ['--limits', '--omp-quotas', '--omp-quota-network'], recorded = ['--limits', '--omp-quotas'];
  const report = (accountId) => ({ reports: [{ provider: 'anthropic', fetchedAt: now, metadata: { accountId }, limits: [] }] });
  // By its id, or by its provider alone; Codex is signed out.
  for (const accountId of ['made-up-claude-2', undefined]) {
    const { dir, run, files } = fixture(t);
    run(now, network, { live: report(accountId), history: 'fail' });
    assert.deepEqual(files(), []);
    run(now + minute, recorded);
    assert.deepEqual(files(), [omp('claude', claude2)]);
    assert.doesNotMatch(fs.readFileSync(path.join(dir, '.omp-published'), 'utf8'), RAW);
  }
});

test('a signed-out account\'s file goes after a run that read omp, never after a failed one', t => {
  const { dir, run, files } = fixture(t);
  fs.mkdirSync(dir, { recursive: true });
  const gone = digest('claude', 'made-up-signed-out');
  const old = { v: 1, source: 'omp', provider: 'claude', account: gone.slice(0, 12), acct: gone, at: now - hour, week: { pct: 7, resets: now + day } };
  fs.writeFileSync(path.join(dir, omp('claude', gone)), JSON.stringify(old));
  fs.writeFileSync(path.join(dir, 'pi-claude.json'), JSON.stringify({ ...old, source: 'pi', account: undefined }));
  const failed = run(now, ['--limits', '--omp-quotas', '--omp-quota-network'], { live: 'fail', history: 'fail' });
  assert.deepEqual(failed.calls, [LIVE, HISTORY]);
  assert.deepEqual(files(), [omp('claude', gone), 'pi-claude.json']);
  assert.ok(failed.doc.quotas.some((q) => q.acct === gone));
  run(now + 6 * minute, ['--limits', '--omp-quotas']);
  assert.deepEqual(files(), [omp('claude', claude2), omp('codex', codex1), 'pi-claude.json'].sort());
  // An account omp still names, with nothing readable this time, keeps its file.
  const stale = { entries: [entry('anthropic', 'made-up-claude-2', 'anthropic:7d', '7 Day', now, 0.4, now - minute)] };
  run(now + 12 * minute, ['--limits', '--omp-quotas'], { history: stale });
  assert.deepEqual(files(), [omp('claude', claude2), 'pi-claude.json']);
});

test('a week\'s trail is omp\'s record of that account\'s current window only, and it is kept', t => {
  const { run, read } = fixture(t);
  const resets = now + 2 * day, before = resets - 7 * day; // this window began 5 days ago
  const record = { entries: [
    entry('anthropic', 'made-up-claude-1', 'anthropic:7d', '7 Day', now - 6 * day, 0.95, before), // the window before
    entry('anthropic', 'made-up-claude-1', 'anthropic:7d', '7 Day', now - 4 * day, 0.05, resets + 60_000), // reset jitter
    entry('anthropic', 'made-up-claude-1', 'anthropic:7d', '7 Day', now - 2 * day, 0.12, resets),
    entry('anthropic', 'made-up-claude-1', 'anthropic:7d', '7 Day', now - day, 0.2, resets),
    entry('anthropic', 'made-up-claude-1', 'anthropic:5h', '5 Hour', now - day, 0.6, now - day + 2 * hour),
    entry('anthropic', 'made-up-claude-1', 'anthropic:7d:made-up-tier', '7 Day', now - day, 0.7, resets),
    entry('anthropic', 'made-up-claude-2', 'anthropic:7d', '7 Day', now - 3 * day, 0.5, resets), // another account
    entry('openai-codex', 'made-up-codex-1', 'openai-codex:primary', '7 days', now - 3 * day, 0.4, resets),
  ] };
  const window = [[now - 4 * day, 5], [now - 2 * day, 12], [now - day, 20]];
  // Recorded mode: the newest snapshot is the reading, the rest of its window the trail.
  run(now, ['--limits', '--omp-quotas'], { history: record });
  assert.deepEqual(read(omp('claude', claude1)).week, { pct: 20, resets, trail: window });
  // Live mode: the live reading, with the recorded trail up to it.
  const fresh = { reports: [{ provider: 'anthropic', fetchedAt: now + 10 * minute, metadata: { accountId: 'made-up-claude-1' },
    limits: [limit(WEEK_MS, resets, 0.22)] }] };
  const { doc } = run(now + 10 * minute, ['--limits', '--omp-quotas', '--omp-quota-network'], { live: fresh, history: record });
  assert.deepEqual(read(omp('claude', claude1)).week, { pct: 22, resets, trail: window });
  // The printed week is the source's history: its trail, by the trail rules, kept across runs.
  const week = doc.quotas.find((q) => q.acct === claude1).week;
  assert.deepEqual(week.trail, [...window, [now + 10 * minute, 22]]);
  assert.deepEqual(Object.keys(week).sort(), ['pct', 'resets', 'restarts', 'samples', 'trail']);
  // A failed recorded read in live mode leaves the trail out, not the reading; the history keeps it.
  const later = { reports: [{ ...fresh.reports[0], fetchedAt: now + 20 * minute, limits: [limit(WEEK_MS, resets, 0.25)] }] };
  const failed = run(now + 20 * minute, ['--limits', '--omp-quotas'], { live: later, history: 'fail' });
  assert.deepEqual(failed.calls, [HISTORY]); // recorded mode, which failed: nothing changed
  const again = run(now + 21 * minute, ['--limits', '--omp-quotas', '--omp-quota-network'], { live: later, history: 'fail' });
  assert.deepEqual(again.calls, [LIVE, HISTORY]);
  assert.deepEqual(read(omp('claude', claude1)).week, { pct: 25, resets });
  assert.deepEqual(again.doc.quotas.find((q) => q.acct === claude1).week.trail, [...window, [now + 20 * minute, 25]]);
});

test('a week whose reset time moves a little between readings is one week, also when it was saved apart', t => {
  const { run, state } = fixture(t);
  const file = path.join(state, 'limits.json');
  const saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [provider, id, limitId, label, slug, acct, step] of [
    ['anthropic', 'made-up-claude-1', 'anthropic:7d', '7 Day', 'claude', claude1, 37], // milliseconds
    ['openai-codex', 'made-up-codex-1', 'openai-codex:primary', '7 days', 'codex', codex1, 1000], // seconds
  ]) {
    const key = `omp:${slug}:${acct.slice(0, 12)}`;
    const poll = (at, pct, resets) => {
      const { doc } = run(at, ['--limits', '--omp-quotas'], { history: { entries: [entry(provider, id, limitId, label, at, pct / 100, resets)] } });
      return doc.quotas.find((q) => q.acct === acct);
    };
    const first = now + day, second = first + WEEK_MS;
    poll(now, 60, first);
    // More readings than weeks are kept, each with a reset of its own around the same moment.
    for (let i = 0; i < 14; i++) {
      const q = poll(first + hour + i * 6 * minute, 10 + i, second + (i % 2 ? i : -i) * step);
      assert.deepEqual([q.week.pct, q.weeks], [10 + i, [{ resets: first, peak: 60 }]]);
    }
    assert.equal(Object.keys(saved().quotaHistory[key].weeks).length, 2);
    // The next week: one bar for each week before it.
    const next = poll(second + hour, 5, second + WEEK_MS);
    assert.deepEqual(next.weeks.map((w) => w.peak), [23, 60]);
    // Saved apart by a build before this one: joined, with the higher peak.
    const l = saved(), e = l.quotaHistory[key];
    e.weeks[String(first + step)] = [[now + hour, 64]];
    e.weeks[String(first + 2 * step)] = [[now + 2 * hour, 61]];
    fs.writeFileSync(file, JSON.stringify(l));
    assert.deepEqual(poll(second + 2 * hour, 6, second + WEEK_MS + step).weeks.map((w) => w.peak), [23, 64]);
  }
});

test('a week nothing was used in yet is kept only while it is the current one: its reset moves with every reading', t => {
  const { run, state } = fixture(t);
  const file = path.join(state, 'limits.json'), key = `omp:codex:${codex1.slice(0, 12)}`;
  const weeks = () => JSON.parse(fs.readFileSync(file, 'utf8')).quotaHistory[key].weeks;
  const poll = (at, pct, resets) => run(at, ['--limits', '--omp-quotas'], { history: { entries: [
    entry('openai-codex', 'made-up-codex-1', 'openai-codex:primary', '7 days', at, pct / 100, resets)] } }).doc.quotas[0];
  const first = now + day;
  poll(now, 60, first);
  // Not used for more than two days after the reset: 0%, resetting 7 days from each reading.
  for (let i = 1; i <= 14; i++) {
    const at = first + i * 4 * hour, q = poll(at, 0, at + WEEK_MS);
    assert.deepEqual([q.week.pct, q.week.resets, q.weeks], [0, at + WEEK_MS, [{ resets: first, peak: 60 }]]);
  }
  assert.deepEqual(Object.keys(weeks()), [String(first), String(first + 56 * hour + WEEK_MS)]);
  // Used: the week begins, with a reset that stays, under that reset.
  const at = first + 3 * day, second = at + WEEK_MS;
  poll(at - hour, 0, second - hour);
  assert.deepEqual(poll(at + hour, 3, second).weeks, [{ resets: first, peak: 60 }]);
  assert.deepEqual(Object.keys(weeks()), [String(first), String(second)]);
  // Kept by a build before this one: gone, and the used ones stay.
  const l = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (let i = 1; i <= 6; i++) l.quotaHistory[key].weeks[String(first + i * 4 * hour)] = [[first + i * hour, 0]];
  fs.writeFileSync(file, JSON.stringify(l));
  assert.deepEqual(poll(second + hour, 1, second + WEEK_MS).weeks.map((w) => w.peak), [3, 60]);
});

test('turned off, omp\'s files go and no other, a run under way brings none back, and turned on it is read at once', async t => {
  const { home, dir, run, start, files } = fixture(t);
  // All at one time: what was turned off isn't told by the clock.
  const pi = 'pi-claude.json', all = [omp('claude', claude2), omp('codex', codex1), pi].sort();
  const on = () => run(now, ['--limits', '--omp-quotas']), off = (...flags) => run(now, [...flags, '--no-omp-quotas']);
  assert.deepEqual(off('--limits').calls, []);
  assert.equal(fs.existsSync(dir), false);
  on();
  fs.writeFileSync(path.join(dir, pi), JSON.stringify({ v: 1, source: 'pi', provider: 'claude', at: now, week: { pct: 7, resets: now + day } }));
  assert.deepEqual(files(), all);
  const gone = off('--limits');
  assert.deepEqual([gone.calls, gone.doc.quotas.map((q) => q.source), files()], [[], ['pi'], [pi]]);
  const hold = path.join(home, 'answer');
  const late = start(now, ['--limits', '--omp-quotas'], { hold });
  await until(() => late.calls() === 1);
  off('--limits');
  fs.writeFileSync(hold, '');
  await late.done;
  assert.deepEqual(files(), [pi]);
  assert.deepEqual([on().calls, files()], [[HISTORY], all]);
  // Off and on again while a run is under way: another run's mark is not its own.
  off();
  const again = path.join(home, 'answer again');
  const before = start(now, ['--limits', '--omp-quotas'], { hold: again });
  await until(() => before.calls() === 1);
  off();
  run(now + minute, ['--limits', '--omp-quotas'], { history: 'fail' });
  fs.writeFileSync(again, '');
  await before.done;
  assert.deepEqual(files(), [pi]);
  off();
  assert.deepEqual([on().calls, files()], [[HISTORY], all]);
  off(); // the full collection removes them too
  assert.deepEqual(files(), [pi]);
});

test('an account omp has no report for is still signed in: it takes its recorded limits', t => {
  const { run, files, read, private_ } = fixture(t);
  const network = ['--limits', '--omp-quotas', '--omp-quota-network'];
  const without = (...accountsWithoutUsage) => ({ reports: [live.reports[0]], accountsWithoutUsage });
  run(now, network, { live: without({ provider: 'anthropic', type: 'oauth', accountId: 'made-up-claude-2', email: 'someone@example.invalid' }) });
  assert.deepEqual(files(), [omp('claude', claude1), omp('claude', claude2)].sort()); // Codex is signed out
  assert.deepEqual([read(omp('claude', claude2)).at, read(omp('claude', claude2)).week.pct], [now - hour, 35]);
  // One without an id could be any account of its provider: no file of it goes. An API key is none.
  run(now + 6 * minute, network, { live: without({ provider: 'anthropic', type: 'oauth', email: 'someone@example.invalid' }) });
  assert.ok(files().includes(omp('claude', claude2)));
  run(now + 12 * minute, network, { live: without({ provider: 'anthropic', type: 'api_key' }) });
  assert.deepEqual(files(), [omp('claude', claude1)]);
  private_();
});

test('a record of several busy accounts is read whole', t => {
  const { run, files } = fixture(t);
  const ids = [['anthropic', 'anthropic:7d', '7 Day'], ['openai-codex', 'openai-codex:primary', '7 days']].flatMap(([p, l, w]) => [1, 2, 3].map((i) => [p, `made-up-many-${p}-${i}`, l, w]));
  const entries = [];
  for (let h = 192; h > 0; h--) for (const [p, id, l, w] of ids) for (const limitId of [l, `${l}:made-up-a`, `${l}:made-up-b`, `${l}:made-up-c`]) entries.push(entry(p, id, limitId, w, now - h * hour, 0.2, now + day));
  const doc = { entries };
  assert.ok(JSON.stringify(doc).length > 1 << 20);
  run(now, ['--limits', '--omp-quotas'], { history: { file: doc } });
  assert.equal(files().length, 6);
});

test('values a quota file would refuse are left out, never the rest of the reading', t => {
  const { run, files, read } = fixture(t);
  const bad = { reports: [
    { provider: 'anthropic', fetchedAt: now - minute, metadata: { accountId: 'made-up-claude-1' }, limits: [
      limit(WEEK_MS, now + 3 * day, 1.5), // over 100%
      limit(FIVE_MS, now + 2 * hour, 0.1),
    ] },
    { provider: 'anthropic', fetchedAt: now - minute, metadata: { accountId: 'made-up-claude-2' }, limits: [
      limit(WEEK_MS, now + 8 * day, 0.1), // resets beyond the window
      limit(FIVE_MS, now - minute - 1, 0.1), // already reset
      { ...limit(FIVE_MS, now + hour, 0.1), amount: { usedFraction: 1, unit: 'unknown' } },
    ] },
    { provider: 'openai-codex', fetchedAt: now + minute, metadata: { accountId: 'made-up-codex-1' }, limits: [limit(WEEK_MS, now + day, 0.1)] }, // from the future
    { provider: 'openai-codex', fetchedAt: String(now), metadata: { accountId: 'made-up-codex-2' }, limits: [limit(WEEK_MS, now + day, 0.1)] },
    { provider: 'openai-codex', fetchedAt: now, metadata: { accountId: 'made-up-codex-3' }, limits: [limit(WEEK_MS, now + day, -0.1)] },
  ] };
  run(now, ['--limits', '--omp-quotas', '--omp-quota-network'], { live: bad, history: { entries: [] } });
  assert.deepEqual(files(), [omp('claude', claude1)]);
  assert.deepEqual(read(omp('claude', claude1)).week, undefined);
  assert.deepEqual(read(omp('claude', claude1)).fiveHour, { pct: 10, resets: now + 2 * hour });
});
