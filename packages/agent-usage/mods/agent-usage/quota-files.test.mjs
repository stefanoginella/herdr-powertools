// Local quota files and the histories shared by the sidebar poll and full collection.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const collector = fileURLToPath(new URL('./collect.mjs', import.meta.url));
const now = Date.parse('2026-11-24T10:00:00Z');
const minute = 60_000, day = 1440 * minute;
const quota = { v: 1, source: 'pi', provider: 'claude', at: now, week: { pct: 0, resets: now + 5 * day } };

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-quotas-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = path.join(home, '.local', 'state', 'herdr-usage', 'quotas');
  const state = path.join(home, 'history');
  fs.mkdirSync(dir, { recursive: true });
  function put(name, data) {
    fs.writeFileSync(path.join(dir, name), typeof data === 'string' ? data : JSON.stringify(data));
  }
  function run(at, ...args) {
    return JSON.parse(execFileSync(process.execPath, [collector, '--home', home, '--now', String(at), '--state', state,
      '--no-devcontainers', '--no-rg', ...args], { encoding: 'utf8' }));
  }
  return { home, dir, state, put, run };
}

test('VS Code Codex accounts become separate quota readings without tokens', t => {
  const { home, run } = fixture(t);
  const dir = process.platform === 'win32'
    ? path.join(home, 'AppData', 'Roaming', 'Code', 'User', 'globalStorage', 'wannanbigpig.codex-accounts-manager')
    : process.platform === 'darwin'
      ? path.join(home, 'Library', 'Application Support', 'Code', 'User', 'globalStorage', 'wannanbigpig.codex-accounts-manager')
      : path.join(home, '.config', 'Code', 'User', 'globalStorage', 'wannanbigpig.codex-accounts-manager');
  fs.mkdirSync(dir, { recursive: true });
  const hourReset = Math.floor((now + 2 * 60 * minute) / 1000);
  const weekReset = Math.floor((now + 2 * day) / 1000);
  fs.writeFileSync(path.join(dir, 'accounts-index.json'), JSON.stringify({
    accounts: [
      { id: 'codex_one', accountId: 'acct-one', accountName: 'Personal', email: 'personal@example.com', lastQuotaAt: now,
        token: 'secret-token',
        quotaSummary: { hourlyPercentage: 40, hourlyResetTime: hourReset, hourlyWindowPresent: true,
          weeklyPercentage: 70, weeklyResetTime: weekReset, weeklyWindowPresent: true,
          rawData: { rate_limit: { primary_window: { used_percent: 60 }, secondary_window: { used_percent: 30 } } } } },
      { id: 'codex_two', accountId: 'acct-two', accountName: 'Work', email: 'work@example.com', lastQuotaAt: now,
        quotaSummary: { weeklyPercentage: 10, weeklyResetTime: weekReset, weeklyWindowPresent: true, hourlyWindowPresent: false } },
    ],
  }));
  const doc = run(now, '--limits', '--no-state');
  assert.equal(doc.quotas.length, 2);
  assert.deepEqual(doc.quotas.map(q => [q.source, q.provider, q.label, q.email, q.week.pct, q.fiveHour?.pct ?? null]), [
    ['vscode', 'codex', 'Codex · Personal', 'personal@example.com', 30, 60],
    ['vscode', 'codex', 'Codex · Work', 'work@example.com', 90, null],
  ]);
  assert.equal(doc.quotas.every(q => /^[a-z0-9][a-z0-9-]{0,23}$/.test(q.account) && q.account.includes('-')), true);
  assert.notEqual(doc.quotas[0].account, doc.quotas[1].account);
  assert.equal(doc.quotas.every(q => typeof q.acct === 'string' && q.acct.length === 64 && !JSON.stringify(q).includes('token') && !JSON.stringify(q).includes('secret')), true);
  assert.equal(run(now, '--limits', '--no-state', '--no-codex').quotas, undefined);
  const kept = doc.quotas[1].account;
  fs.writeFileSync(path.join(dir, 'accounts-index.json'), JSON.stringify({
    accounts: [{ id: 'codex_two', accountId: 'acct-two', accountName: 'work@example.com', email: 'work@example.com', lastQuotaAt: now,
      quotaSummary: { weeklyPercentage: 10, weeklyResetTime: weekReset, weeklyWindowPresent: true, hourlyWindowPresent: false } }],
  }));
  const [renamed] = run(now, '--limits', '--no-state').quotas;
  assert.equal(renamed.account, kept);
  // The label shows while emails are hidden, so it is never an address.
  assert.equal(renamed.label, 'Codex · work');
  // Ended windows wait for a reading: the account is still there to switch to.
  const [ended] = run(now + 8 * day, '--limits', '--no-state').quotas;
  assert.deepEqual([ended.account, ended.week.pct], [kept, 90]);
});

test('an explicit --home ignores XDG_CONFIG_HOME for the VS Code Codex index', t => {
  const { home, run } = fixture(t);
  const dir = process.platform === 'win32'
    ? path.join(home, 'AppData', 'Roaming', 'Code', 'User', 'globalStorage', 'wannanbigpig.codex-accounts-manager')
    : process.platform === 'darwin'
      ? path.join(home, 'Library', 'Application Support', 'Code', 'User', 'globalStorage', 'wannanbigpig.codex-accounts-manager')
      : path.join(home, '.config', 'Code', 'User', 'globalStorage', 'wannanbigpig.codex-accounts-manager');
  fs.mkdirSync(dir, { recursive: true });
  const weekReset = Math.floor((now + 2 * day) / 1000);
  fs.writeFileSync(path.join(dir, 'accounts-index.json'), JSON.stringify({
    accounts: [{ id: 'codex_one', accountId: 'acct-one', accountName: 'Personal', email: 'personal@example.com', lastQuotaAt: now,
      quotaSummary: { weeklyPercentage: 70, weeklyResetTime: weekReset, weeklyWindowPresent: true, hourlyWindowPresent: false } }],
  }));
  const decoy = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-xdg-'));
  t.after(() => fs.rmSync(decoy, { recursive: true, force: true }));
  const doc = JSON.parse(execFileSync(process.execPath, [collector, '--home', home, '--now', String(now), '--limits', '--no-state',
    '--no-devcontainers', '--no-rg'], { encoding: 'utf8', env: { ...process.env, XDG_CONFIG_HOME: decoy } }));
  assert.equal(doc.quotas.length, 1);
  assert.equal(doc.quotas[0].email, 'personal@example.com');
});

test('quota imports are independent of session switches, sanitized and identical in both reads', t => {
  const { home, state, put, run } = fixture(t);
  const five = { v: 1, provider: 'example', source: 'tool', account: '2-work', at: now,
    fiveHour: { pct: 100, resets: now + 305 * minute } };
  put('a.json', { ...quota, extra: 'unrelated', week: { ...quota.week, trail: [[now, 98]] } });
  put('b.json', { ...five, accountDetails: 'private' });
  put('c.json', { ...quota, at: now - minute, week: { ...quota.week, pct: 88 } });
  fs.mkdirSync(path.join(home, '.claude', 'projects'), { recursive: true });
  const doc = run(now, '--no-state');
  assert.equal(doc.claudeInstalled, true);
  assert.equal(doc.quotasAt, now);
  assert.deepEqual(doc.quotas, [quota, five]);
  assert.deepEqual(doc.limits, { claude: null, codex: null });
  const switches = ['--no-state', '--no-claude', '--no-codex', '--no-copilot', '--no-opencode', '--no-agy'];
  const off = run(now, ...switches);
  assert.equal(off.claudeInstalled, undefined);
  assert.deepEqual(off.quotas, doc.quotas);
  assert.deepEqual(run(now, ...switches, '--limits').quotas, doc.quotas);
  assert.deepEqual(run(now + 6 * day, '--limits', '--no-state').quotas, doc.quotas);
  assert.equal(fs.existsSync(state), false);
  const agy = run(now, '--agy-limits');
  assert.equal(agy.quotas, undefined);
  assert.equal(agy.quotasAt, undefined);
  assert.equal(run(now, '--limits', '--no-quotas').quotas, undefined);
  const remote = run(now, '--no-quotas');
  assert.equal(remote.quotas, undefined);
  assert.equal(remote.quotasAt, undefined);
  assert.equal(remote.claudeInstalled, undefined);
});

for (const mode of ['poll', 'full']) {
  test(mode + ' reads imports at the history lock and dates the scan even after deletion', t => {
    const { home, state, dir, put, run } = fixture(t);
    const file = path.join(dir, 'input.json');
    const next = { ...quota, at: now + minute, week: { ...quota.week, pct: 42 } };
    put('input.json', quota);
    run(now, '--limits');
    // Simulate a producer replacing the file while this collector waits for the lock.
    // Advance the clock then too, so checking against collection start would drop it.
    const hook = path.join(home, 'writer.cjs');
    fs.writeFileSync(hook, `
      const fs = require('node:fs'), mkdir = fs.mkdirSync;
      Date.now = () => ${now};
      fs.mkdirSync = (dir, ...args) => {
        const result = mkdir(dir, ...args);
        if (dir === ${JSON.stringify(path.join(state, '.lock'))}) {
          Date.now = () => ${next.at};
          fs.writeFileSync(${JSON.stringify(file)}, JSON.stringify(${JSON.stringify(next)}));
        }
        return result;
      };
    `);
    const flags = mode === 'poll' ? ['--limits'] : [];
    const doc = JSON.parse(execFileSync(process.execPath, ['--require', hook, collector, '--home', home,
      '--state', state, '--no-devcontainers', '--no-rg', ...flags]));
    assert.equal(doc.at, now);
    assert.equal(doc.quotasAt, next.at);
    assert.equal(doc.quotas[0].at, next.at);
    assert.equal(doc.quotas[0].week.pct, 42);
    assert.deepEqual(doc.quotas[0].week.samples, [[now, 0], [next.at, 42]]);
    fs.unlinkSync(file);
    const empty = run(next.at + minute, ...flags);
    assert.equal(empty.quotas, undefined);
    assert.equal(empty.quotasAt, next.at + minute);
  });
}

test('poll and full writes keep imported history private even with a permissive umask', {
  skip: process.platform === 'win32',
}, t => {
  const { state, put, run } = fixture(t);
  const file = path.join(state, 'limits.json');
  const mask = process.umask(0o022);
  try {
    put('input.json', { ...quota, account: 'work' });
    run(now, '--limits');
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    put('input.json', { ...quota, account: 'work', at: now + minute });
    run(now + minute);
    assert.equal(fs.statSync(file).mode & 0o777, 0o600);
    assert.equal(JSON.parse(fs.readFileSync(file)).quotaHistory['pi:claude:work'].at, now + minute);
  } finally { process.umask(mask); }
});

test('rejects invalid and oversized files without hiding a good 0% reading', t => {
  const { put, run } = fixture(t);
  const week = quota.week;
  put('ok.json', quota);
  put('bad.json', '{');
  put('big.json', JSON.stringify({ ...quota, source: 'large' }).padEnd(8193));
  put('unrelated.txt', { ...quota, source: 'other' });
  put('.incomplete.json', { ...quota, source: 'temp' });
  const invalid = [
    { v: 2 }, { source: 3 }, { source: 'x'.repeat(25) }, { provider: '__proto__' }, { account: 'a/b' },
    { account: null }, { provider: 'two words' }, { at: now + 1 }, { at: now / 1000 }, { week: null }, { week: undefined },
    { week: { ...week, pct: -1 } }, { week: { ...week, pct: 101 } }, { week: { ...week, pct: '0' } },
    { week: { ...week, pct: null } }, { week: { ...week, resets: week.resets / 1000 } },
    { week: { ...week, resets: now + 8 * day } }, { fiveHour: { ...week } },
  ];
  for (const [i, bad] of invalid.entries()) put(i + '.json', { ...quota, source: 'bad-' + i, ...bad });
  assert.deepEqual(run(now, '--limits', '--no-state').quotas, [quota]);
});

test('an account digest is forwarded when well formed, and a bad one drops only itself', t => {
  const { put, run } = fixture(t);
  const acct = 'a1'.repeat(32);
  put('good.json', { ...quota, account: 'one', acct });
  for (const [i, bad] of ['A1'.repeat(32), 'a1'.repeat(31), 'a1'.repeat(33), 42, null].entries()) {
    put(`bad-${i}.json`, { ...quota, account: `bad-${i}`, acct: bad });
  }
  for (const flags of [['--limits', '--no-state'], ['--limits'], []]) {
    const quotas = run(now, ...flags).quotas;
    assert.equal(quotas.length, 6, flags.join(' '));
    assert.equal(quotas.find((q) => q.account === 'one').acct, acct);
    assert.deepEqual(quotas.filter((q) => 'acct' in q).map((q) => q.account), ['one']);
  }
});

test('another known account under the same slugs starts the imported history over', t => {
  const { put, run } = fixture(t);
  const a = 'a1'.repeat(32), b = 'b2'.repeat(32);
  const read = (offset, pct, acct) => {
    const at = now + offset * minute;
    put('pi.json', { ...quota, at, acct, week: { ...quota.week, pct } });
    return run(at, '--limits').quotas[0];
  };
  assert.equal(read(0, 80, a).week.pct, 80);
  assert.equal(read(10, 5, a).week.pct, 80); // the same account: a drop waits to be confirmed
  const other = read(20, 5, b);
  assert.deepEqual([other.acct, other.week.pct, other.week.trail, other.week.restarts], [b, 5, [[now + 20 * minute, 5]], []]);
  // No digest: the trail stays the last known account's.
  assert.equal(read(30, 3).week.pct, 5);
});

test('another plan of the account under the same slugs starts the imported history over', t => {
  const { put, run } = fixture(t);
  const acct = 'a1'.repeat(32), p = 'b2'.repeat(32), q = 'c3'.repeat(32);
  const read = (offset, pct, ids) => {
    const at = now + offset * minute;
    put('pi.json', { ...quota, at, ...ids, week: { ...quota.week, pct } });
    return run(at, '--limits').quotas[0].week;
  };
  assert.equal(read(0, 80, { acct, plan: p }).pct, 80);
  assert.deepEqual(read(10, 5, { acct, plan: q }).trail, [[now + 10 * minute, 5]]);
  // The account left out, or the plan: the same history goes on and holds the higher reading.
  assert.equal(read(20, 3, { plan: q }).pct, 5);
  assert.equal(read(30, 3, { acct }).pct, 5);
});

test('a history from before its plan was known is the first plan\'s to be read, and goes with it', t => {
  const { put, run } = fixture(t);
  const acct = 'a1'.repeat(32), a = 'b2'.repeat(32), b = 'c3'.repeat(32);
  const read = (hours, pct, plan) => {
    const at = now + hours * 60 * minute;
    put('pi.json', { ...quota, at, acct, ...(plan && { plan }), week: { ...quota.week, pct } });
    return run(at, '--limits').quotas[0].week.trail.map(p => p[1]);
  };
  assert.deepEqual([read(0, 60), read(2, 70, a), read(4, 5, b)], [[60], [60, 70], [5]]);
});

test('readings of another plan added by a version from before plans stay when the plan is told apart again', t => {
  const acct = 'a1'.repeat(32), a = 'b2'.repeat(32), b = 'c3'.repeat(32);
  const first = now + 5 * day, second = now + 12 * day, hour = 60 * minute;
  // `later`: the week of the readings added by the older version, which takes no notice of plans:
  // it leaves the entry's `plan`, and moves `at` on.
  const upgraded = (later, ids, before = []) => {
    const { state, put, run } = fixture(t);
    const file = path.join(state, 'limits.json');
    const read = (at, pct, who, resets) => {
      put('pi.json', { ...quota, at, ...who, week: { pct, resets } });
      return run(at, '--limits').quotas[0];
    };
    read(now, 80, { acct, plan: a }, first);
    const l = JSON.parse(fs.readFileSync(file, 'utf8')), [entry] = Object.values(l.quotaHistory);
    const start = later === first ? now + hour : now + 6 * day;
    const added = [[start, 20], [start + 2 * hour, 30]];
    entry.weeks[later] = [...(entry.weeks[later] ?? []), ...added];
    if (later !== first) entry.samples = {};
    entry.at = added[1][0];
    fs.writeFileSync(file, JSON.stringify(l));
    before.forEach(([pct, who], i) => read(start + 3 * hour + i * minute, pct, who, later));
    const q = read(start + 4 * hour, 45, ids, later);
    return { q, added, at: start + 4 * hour, week: q.week, read, later };
  };
  // Plan B in a new week: its 20% and 30% stay, and plan A's week goes.
  const next = upgraded(second, { acct, plan: b });
  assert.deepEqual(next.week.trail, [...next.added, [next.at, 45]]);
  assert.deepEqual(next.q.weeks ?? [], []);
  // In the same week too: only plan A's 80% goes.
  const same = upgraded(first, { acct, plan: b });
  assert.deepEqual([same.week.pct, same.week.trail], [45, [...same.added, [same.at, 45]]]);
  // Plan A read first after the upgrade: it can't tell whose they are, so they stay for plan B.
  for (const later of [second, first]) {
    const back = upgraded(later, { acct, plan: b }, [[81, { acct, plan: a }], [82, { acct, plan: a }]]);
    assert.deepEqual([back.week.pct, back.week.trail, back.q.weeks ?? []], [45, [...back.added, [back.at, 45]], []]);
    // From then on they are plan B's.
    assert.deepEqual(back.read(back.at + hour, 5, { acct, plan: a }, later).week.trail, [[back.at + hour, 5]]);
  }
  // A reading in between that names no plan settles nothing.
  const between = upgraded(second, { acct, plan: b }, [[35, { acct }]]);
  assert.deepEqual(between.week.trail, [...between.added, [between.at - hour, 35], [between.at, 45]]);
  // The next change of plan is this version's own again: everything before it goes.
  const change = next.read(next.at + hour, 5, { acct, plan: a }, second);
  assert.deepEqual(change.week.trail, [[next.at + hour, 5]]);
  // Another account: nothing the older version added is that account's.
  const other = upgraded(second, { acct: 'd4'.repeat(32), plan: b });
  assert.deepEqual(other.week.trail, [[other.at, 45]]);
});

test('a trail an older version took from another plan stays too, also its points from before the saved plan was last read', t => {
  const acct = 'a1'.repeat(32), a = 'b2'.repeat(32), b = 'c3'.repeat(32), hour = 60 * minute;
  const first = now + 2 * day, second = now + 6 * day;
  const early = [[now - 2 * hour, 10], [now - hour, 20]], late = [now + 4 * hour, 30];
  // `same`: plan A had one of plan B's points in its own week, the same reading at the same time.
  for (const [later, same] of [[second], [first], [second, true]]) {
    const { state, put, run } = fixture(t);
    const read = (at, pct, plan, resets, trail) => {
      put('pi.json', { ...quota, at, acct, plan, week: { pct, resets, ...(trail && { trail }) } });
      return run(at, '--limits').quotas[0];
    };
    read(now, 80, a, first, same && [early[1]]);
    // What the version before plans saves for plan B's 30% with its morning's trail: a week of
    // its own, or plan A's week with the 30% held as a drop not yet confirmed.
    const file = path.join(state, 'limits.json');
    const l = JSON.parse(fs.readFileSync(file, 'utf8')), [entry] = Object.values(l.quotaHistory);
    entry.weeks[later] = later === first ? [...early, [now, 80]] : [...early, late];
    entry.samples = { [later]: [late] };
    entry.at = late[0];
    fs.writeFileSync(file, JSON.stringify(l));
    const q = read(now + 6 * hour, 45, b, later);
    assert.deepEqual([q.week.pct, q.week.trail, q.weeks ?? []], [45, [...early, late, [now + 6 * hour, 45]], []]);
  }
});

test('a file\'s week.trail joins its history by the trail rules; a bad one drops only itself', t => {
  const { put, run } = fixture(t);
  const hour = 60 * minute, resets = now + 5 * day; // the window started two days ago
  const reading = (account, trail) => ({ ...quota, account, week: { pct: 40, resets, ...(trail !== undefined && { trail }) } });
  // 8 is noise under 10 (fewer than 3 points), and a trail only rises.
  put('good.json', reading('good', [[now - 40 * hour, 10], [now - 30 * hour, 8], [now - 20 * hour, 25], [now - 2 * hour, 38]]));
  const bad = {
    unsorted: [[now - 2 * hour, 38], [now - 20 * hour, 25]],
    many: Array.from({ length: 201 }, (_, i) => [now - (201 - i) * minute, 10]),
    future: [[now - hour, 10], [now + 1, 20]],
    early: [[resets - 7 * day - 6 * minute, 1], [now - hour, 10]],
    high: [[now - hour, 101]],
    low: [[now - hour, -1]],
    text: [[now - hour, '10']],
    shape: [[now - hour, 10, 1]],
    none: 'trail',
  };
  for (const [name, trail] of Object.entries(bad)) put(name + '.json', reading(name, trail));
  // Without history the reading is printed as before, trail or not.
  const plain = run(now, '--limits', '--no-state').quotas;
  assert.equal(plain.length, 1 + Object.keys(bad).length);
  for (const q of plain) assert.deepEqual(q.week, { pct: 40, resets });
  for (const flags of [['--limits'], []]) {
    const byAccount = Object.fromEntries(run(now, ...flags).quotas.map((q) => [q.account, q.week]));
    assert.deepEqual(Object.keys(byAccount).sort(), ['good', ...Object.keys(bad)].sort());
    assert.deepEqual(byAccount.good.trail, [[now - 40 * hour, 10], [now - 20 * hour, 25], [now - 2 * hour, 38], [now, 40]], flags.join(' '));
    assert.deepEqual(Object.keys(byAccount.good).sort(), ['pct', 'resets', 'restarts', 'samples', 'trail']);
    for (const name of Object.keys(bad)) assert.deepEqual(byAccount[name].trail, [[now, 40]], name);
  }
  // Kept: the next file without a trail still shows the points, and a reset seen by the producer is
  // a restart once a later point confirms it.
  put('good.json', { ...reading('good'), at: now + hour, week: { pct: 41, resets } });
  assert.deepEqual(run(now + hour, '--limits').quotas.find((q) => q.account === 'good').week.trail,
    [[now - 40 * hour, 10], [now - 20 * hour, 25], [now - 2 * hour, 38], [now, 40], [now + hour, 41]]);
  put('reset.json', { ...reading('reset'), at: now + hour, week: { pct: 5, resets, trail: [[now - 3 * hour, 30], [now - 2 * hour, 4]] } });
  const reset = run(now + hour, '--limits').quotas.find((q) => q.account === 'reset').week;
  assert.deepEqual(reset.restarts, [[now - 2 * hour, 30]]);
  assert.equal(reset.pct, 5);
});

test('ignores symlinks to files and directories', { skip: process.platform === 'win32' }, t => {
  const { home, dir, run } = fixture(t);
  const other = path.join(home, 'elsewhere');
  fs.mkdirSync(other);
  const file = path.join(other, 'reading.json');
  fs.writeFileSync(file, JSON.stringify(quota));
  fs.symlinkSync(file, path.join(dir, 'symlink.json'));
  assert.equal(run(now, '--limits').quotas, undefined);
  fs.renameSync(dir, dir + '.old');
  fs.symlinkSync(other, dir);
  assert.equal(run(now, '--limits').quotas, undefined);
});

test('a bounded number of files can supply readings and only recent identities keep history', t => {
  const { put, run, state } = fixture(t);
  for (let generation = 0; generation < 3; generation++) {
    const at = now + generation * minute;
    for (let i = 0; i < 36; i++) put(i + '.json', { ...quota, account: generation + '-' + i, at });
    assert.equal(run(at, '--limits').quotas.length, 32);
  }
  const { quotaHistory } = JSON.parse(fs.readFileSync(path.join(state, 'limits.json'), 'utf8'));
  assert.equal(Object.keys(quotaHistory).length, 64);
  assert.ok(Object.values(quotaHistory).every(entry => entry.at > now));
});

test('polls and full reads share trails. File age, reset, source and account determine history', t => {
  const { put, run, state } = fixture(t);
  const resets = now + 5 * day;
  const write = (at, pct, end = resets) => put('example.json', { ...quota, at, week: { pct, resets: end } });
  const selected = doc => doc.quotas.find(q => !q.account && q.source === 'pi' && q.provider === 'claude');
  write(now, 60);
  put('other.json', { ...quota, account: 'work' });
  put('second.json', { ...quota, source: 'second' });
  put('codex.json', { ...quota, provider: 'codex' });
  const first = run(now, '--limits');
  assert.deepEqual(selected(first).week.trail, [[now, 60]]);
  write(now + 60 * minute, 70);
  const next = run(now + 60 * minute);
  assert.deepEqual(selected(next).week.samples, [[now, 60], [now + 60 * minute, 70]]);
  assert.deepEqual(selected(next).week.trail, [[now, 60], [now + 60 * minute, 70]]);
  assert.deepEqual(next.quotas.filter(q => q !== selected(next)).map(q => q.week.pct), [0, 0, 0]);
  const saved = fs.readFileSync(path.join(state, 'limits.json'), 'utf8');
  assert.deepEqual(run(now + 61 * minute, '--limits').quotas, next.quotas);
  assert.equal(fs.readFileSync(path.join(state, 'limits.json'), 'utf8'), saved);
  write(now + 62 * minute, 12);
  assert.equal(selected(run(now + 62 * minute, '--limits')).week.pct, 70);
  // A stale file polled twice cannot confirm its own drop.
  assert.equal(selected(run(now + 75 * minute)).week.pct, 70);
  write(now + 76 * minute, 14);
  const restarted = selected(run(now + 76 * minute, '--limits'));
  assert.equal(restarted.week.pct, 14);
  assert.deepEqual(restarted.week.restarts, [[now + 62 * minute, 70]]);
  assert.deepEqual(selected(run(now + 80 * minute)), restarted);
  write(resets, 0, resets + 7 * day);
  const fresh = selected(run(resets, '--limits'));
  assert.deepEqual(fresh.week.samples, [[resets, 0]]);
  assert.deepEqual(fresh.weeks, [{ resets, peak: 70 }]);
});

test('idle sources can confirm a drop hours later while an old poll cannot overwrite a newer observation', t => {
  const { put, run, state } = fixture(t);
  const read = (offset, pct) => {
    const at = now + offset * minute;
    put('test.json', { ...quota, at, week: { ...quota.week, pct } });
    return run(at, '--limits').quotas[0].week;
  };
  assert.equal(read(0, 60).pct, 60);
  assert.equal(read(10, 5).pct, 60);
  const saved = fs.readFileSync(path.join(state, 'limits.json'), 'utf8');
  read(5, 65);
  assert.equal(fs.readFileSync(path.join(state, 'limits.json'), 'utf8'), saved);
  const after = read(250, 7);
  assert.equal(after.pct, 7);
  assert.deepEqual(after.restarts, [[now + 10 * minute, 60]]);
  assert.deepEqual(after.samples, [[now + 250 * minute, 7]]);
});

test('index-only Codex quota polls save history without a quotas directory, and full collections expose codexLogin', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-index-only-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const state = path.join(home, 'history');
  const dir = process.platform === 'win32'
    ? path.join(home, 'AppData', 'Roaming', 'Code', 'User', 'globalStorage', 'wannanbigpig.codex-accounts-manager')
    : process.platform === 'darwin'
      ? path.join(home, 'Library', 'Application Support', 'Code', 'User', 'globalStorage', 'wannanbigpig.codex-accounts-manager')
      : path.join(home, '.config', 'Code', 'User', 'globalStorage', 'wannanbigpig.codex-accounts-manager');
  fs.mkdirSync(dir, { recursive: true });
  const weekReset = Math.floor((now + 2 * day) / 1000);
  fs.writeFileSync(path.join(dir, 'accounts-index.json'), JSON.stringify({
    accounts: [
      { id: 'codex_one', accountId: 'acct-one', accountName: 'Personal', email: 'personal@example.com', lastQuotaAt: now,
        quotaSummary: { weeklyPercentage: 70, weeklyResetTime: weekReset, weeklyWindowPresent: true, hourlyWindowPresent: false } },
    ],
  }));
  // No quotas/ directory, no Claude cache, no Codex auth.json: index-only poll still persists limits.json.
  const poll = JSON.parse(execFileSync(process.execPath, [collector, '--home', home, '--now', String(now), '--state', state,
    '--no-devcontainers', '--no-rg', '--limits'], { encoding: 'utf8' }));
  assert.equal(poll.quotas.length, 1);
  assert.equal(fs.existsSync(path.join(state, 'limits.json')), true);
  // Adding ~/.codex/auth.json makes full collection emit codexLogin alongside quotas.
  fs.mkdirSync(path.join(home, '.codex'), { recursive: true });
  fs.writeFileSync(path.join(home, '.codex', 'auth.json'), JSON.stringify({ tokens: { account_id: 'acct-one' } }));
  const full = JSON.parse(execFileSync(process.execPath, [collector, '--home', home, '--now', String(now + minute), '--state', state,
    '--no-devcontainers', '--no-rg'], { encoding: 'utf8' }));
  assert.equal(typeof full.codexLogin?.acct, 'string');
  assert.equal(full.codexLogin.acct, poll.quotas[0].acct);
});
