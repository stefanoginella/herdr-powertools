import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const collector = fileURLToPath(new URL('./collect.mjs', import.meta.url));
const now = Date.now();
const resets = now + 24 * 3600_000;
const weekly = { kind: 'weekly_all', percent: 28, resets_at: new Date(resets).toISOString() };
const fable = { ...weekly, kind: 'weekly_scoped', scope: { model: { display_name: 'Fable' } }, percent: 0 };
const flag = '--claude-quota-network';

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-quota-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const cli = path.join(home, 'fake claude.mjs'), log = path.join(home, 'calls');
  fs.writeFileSync(cli, `
    import { appendFileSync, readFileSync } from 'node:fs';
    import assert from 'node:assert/strict';
    const { log, limits } = JSON.parse(process.env.FAKE_DATA);
    appendFileSync(log, 'call');
    assert.equal(process.env.ANTHROPIC_API_KEY, undefined);
    assert.deepEqual(process.argv.slice(2), ['-p', '--safe-mode', '--no-session-persistence',
      '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose']);
    const { type, request_id, request } = JSON.parse(readFileSync(0, 'utf8'));
    assert.equal(type, 'control_request');
    assert.deepEqual(request, { subtype: 'get_usage', skip_behaviors: true });
    const reply = (id, data) => console.log(JSON.stringify({ type: 'control_response',
      response: { request_id: id, subtype: 'success', response: { rate_limits: data, account: 'private-account' } } }));
    console.log(JSON.stringify({ type: 'system' }));
    reply('unrelated', { limits: [{ ...limits[0], percent: 99 }] });
    reply(request_id, { limits });
  `);
  return (args, limits = [fable, weekly]) => {
    fs.writeFileSync(log, '');
    const stdout = execFileSync(process.execPath, [collector, '--home', home, '--now', String(now),
      '--no-devcontainers', '--no-rg', '--no-state', ...args], { encoding: 'utf8',
      env: { ...process.env, HERDR_USAGE_CLAUDE: JSON.stringify([process.execPath, cli]),
        ANTHROPIC_API_KEY: 'fixture', FAKE_DATA: JSON.stringify({ log, limits }) } });
    assert.doesNotMatch(stdout, /private-account/);
    return { calls: fs.readFileSync(log, 'utf8'), reading: JSON.parse(stdout).limits.claudeOnline };
  };
}

test('Claude only receives a usage request when enabled and keeps Fable separate from the account week', t => {
  const read = fixture(t);
  for (const flags of [[], ['--limits'], [flag, '--no-claude'], [flag, '--limits', '--no-claude'], [flag, '--agy-limits']]) {
    assert.equal(read(flags).calls, '');
  }
  for (const flags of [[flag, '--limits'], [flag, '--no-quotas']]) {
    const { calls, reading } = read(flags);
    assert.equal(calls, 'call');
    assert.deepEqual(reading, { at: now, week: { pct: 28, resets }, fable: { pct: 0, resets } });
  }
});

test('other models, expired windows and invalid percentages never stand in for Fable', t => {
  const read = fixture(t);
  const flags = [flag, '--limits'];
  const other = { ...fable, scope: { model: { display_name: 'Other' } } };
  assert.deepEqual(read(flags, [weekly, other]).reading, { at: now, week: { pct: 28, resets } });
  // A limit that is reported but unreadable is null, unlike one Claude Code left out.
  for (const bad of [{ percent: null }, { resets_at: new Date(now).toISOString() }, { resets_at: null }]) {
    assert.deepEqual(read(flags, [weekly, other, { ...fable, ...bad }]).reading, { at: now, week: { pct: 28, resets }, fable: null });
  }
  assert.equal(read(flags, [{ ...fable, percent: 101 }]).reading, undefined);
});
