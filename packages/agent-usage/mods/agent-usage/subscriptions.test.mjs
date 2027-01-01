import { controls as shared, usageView as view } from "../../../../docs/tests/usage-host.mjs";
import * as mode from "./usage-mode.js";
import { prepareRemote } from "./remote-run.js";
import test from "node:test";
import assert from "node:assert/strict";
import { events, functionsFrom } from "../../../../docs/tests/mod-view.mjs";
import * as registry from "./usage-agents.js";
import * as subscriptions from "./subscriptions.js";
import * as limits from "./limits.js";
import * as reduce from "./reduce.js";
import * as rules from "./model-rules.js";
import { chartForecast, HOUR_MS, WEEK_MS } from "./pace.js";

const { subscriptionReadings, quotaId, quotaPrefs, HIDDEN_QUOTAS, QUOTA_LINKS } = subscriptions;
const { AGENTS, AGY_QUOTA_NETWORK, COPILOT_QUOTA_NETWORK } = registry;
const now = Date.now(), resets = now + 3 * 24 * HOUR_MS;
const pi = { v: 1, provider: "claude", source: "pi", account: "example", at: now - 1000, week: { pct: 42, resets } };
const id = quotaId(pi);
const claude = { at: now - HOUR_MS, week: { pct: 38, resets }, fiveHour: { pct: 10, resets: now + HOUR_MS },
  weeks: [{ resets: resets - WEEK_MS, peak: 84 }] };
const prefs = { links: { [id]: "claude" } };

test("Hide names conceals a saved Codex account label", () => {
  const saved = { v: 1, provider: "codex", source: "vscode", account: "personal-abc123", label: "Codex · Personal",
    email: "personal@example.com", at: now, week: { pct: 20, resets } };
  const shown = subscriptionReadings({}, [saved], {}, now);
  assert.equal(shown[0].name, "Codex · Personal");
  const hidden = subscriptionReadings({}, [saved], { masked: true }, now);
  assert.notEqual(hidden[0].name, "Codex · Personal");
  assert.doesNotMatch(hidden[0].name, /Personal|personal@example.com/);
});

test("the signed-in saved Codex account joins the built-in row when provenance matches or no native reading exists", () => {
  const login = "a".repeat(64), other = "b".repeat(64);
  const mine = { v: 1, provider: "codex", source: "vscode", account: "personal-aaaaaa", label: "Codex · Personal",
    acct: login, at: now, week: { pct: 22, resets }, fiveHour: { pct: 11, resets: now + HOUR_MS } };
  const work = { v: 1, provider: "codex", source: "vscode", account: "work-bbbbbb", label: "Codex · Work",
    acct: other, at: now, week: { pct: 40, resets } };
  // Proven native reading joins the matching saved account.
  const proven = subscriptionReadings({ codex: subscriptions.withCodexLogin({ at: now, acct: login, week: { pct: 18, resets } }, login) }, [mine, work], {}, now);
  assert.deepEqual(proven.map(x => x.id).sort(), ["codex", quotaId(work)].sort());
  assert.equal(proven.find(x => x.id === "codex").week.pct, 22);
  // Absent native reading uses the local login as an identity-only stand-in so the signed-in saved account joins Codex.
  const alone = subscriptionReadings({ codex: subscriptions.withCodexLogin(null, login) }, [mine, work], {}, now);
  assert.deepEqual(alone.map(x => x.id).sort(), ["codex", quotaId(work)].sort());
  assert.equal(alone.find(x => x.id === "codex").week.pct, 22);
  // Existing anonymous native reading keeps no account identity and is never merged with the signed-in saved account.
  const anonymous = subscriptionReadings({ codex: subscriptions.withCodexLogin({ at: now, week: { pct: 80, resets } }, login) }, [mine, work], {}, now);
  assert.deepEqual(anonymous.map(x => x.id).sort(), ["codex", quotaId(mine), quotaId(work)].sort());
  assert.equal(anonymous.find(x => x.id === "codex").week.pct, 80);
  assert.equal(anonymous.find(x => x.id === quotaId(mine)).week.pct, 22);
});

test("source, account and provider are separate until explicitly linked", () => {
  const other = { ...pi, account: "other" }, codex = { ...pi, provider: "codex" };
  const rows = subscriptionReadings({ claude }, [pi, other, codex], {}, now);
  assert.deepEqual(rows.map(x => x.id), ["claude", id, quotaId(other), quotaId(codex)]);
  const links = { [id]: "claude", [quotaId(codex)]: "claude" };
  const shown = subscriptionReadings({ claude }, [pi, other, codex], { links, masked: true }, now);
  assert.deepEqual(shown.map(x => x.id), ["claude", quotaId(other), quotaId(codex)]);
  assert.doesNotMatch(shown[1].name, /other/);
  assert.equal(shown[0].week.pct, 42);
  assert.equal(shown[0].source, "Pi");
  assert.equal(shown[0].shortAt, claude.at);
  assert.equal(shown[0].shortSource, "Claude Code");
  assert.equal(shown[0].fiveHour.pct, 10);
  assert.deepEqual(shown[0].weeks, claude.weeks);
  assert.equal(claude.week.pct, 38);
  assert.equal(subscriptionReadings({ claude }, [pi], { ...prefs, hidden: { claude: true } }, now).length, 0);
});

test("sources of one subscription share an earlier week when their resets differ a little, with the higher peak", () => {
  const before = resets - WEEK_MS;
  const linked = weeks => subscriptionReadings({ claude }, [{ ...pi, weeks }], prefs, now)[0].weeks;
  assert.deepEqual(linked([{ resets: before + 185, peak: 80 }]), claude.weeks);
  assert.deepEqual(linked([{ resets: before - 1000, peak: 90 }, { resets: before - WEEK_MS + 7, peak: 30 }]),
    [{ resets: before - 1000, peak: 90 }, { resets: before - WEEK_MS + 7, peak: 30 }]);
  // A higher peak doesn't move the week it stands for: one 4 hours from the first stays its own.
  assert.deepEqual(linked([{ resets: before + 2 * HOUR_MS, peak: 86 }, { resets: before + 4 * HOUR_MS, peak: 90 }]),
    [{ resets: before + 2 * HOUR_MS, peak: 86 }, { resets: before + 4 * HOUR_MS, peak: 90 }]);
});

test("same-provider files can link without a native agent, keeping the live reading over an expired one", () => {
  const alt = { ...pi, source: "other", at: now - 100, week: { pct: 100, resets: now } };
  const links = { [quotaId(alt)]: id };
  const [combined] = subscriptionReadings({}, [alt, pi], { links }, now);
  assert.equal(combined.week.pct, 42);
  assert.equal(combined.id, id);
  const [alone] = subscriptionReadings({}, [alt], { links }, now);
  assert.equal(alone.id, quotaId(alt));
});

test("a linked quota is split among its agent's projects, an unlinked one is not, and an observation right at reset counts", () => {
  const data = { claude, rows: [{ a: "claude", t: now - HOUR_MS, p: "project", T: 200, cost: 50, est: 0 }] };
  const result = reduce.importedViews(data, [pi], prefs, now).claude;
  assert.equal(result.pct, 42);
  assert.equal(result.source, "Pi");
  assert.equal(result.split, true);
  assert.equal(result.tok, 200);
  assert.deepEqual(result.pts, [["project", 42]]);
  assert.equal(result.tops.at(-1).at(-1), 42);
  // The built-in reading stays a point of the week, under the linked one.
  assert.deepEqual(result.readings, [[claude.at, 38], [pi.at, 42]]);
  for (const extra of [0, 1000]) {
    const sample = { ...pi, week: { pct: 41, resets: pi.at + WEEK_MS + extra } };
    const displayed = reduce.importedViews(data, [sample], {}, now + 3 * HOUR_MS)[id];
    assert.equal(displayed.tops.at(-1).at(-1), 41);
    assert.deepEqual(displayed.pts, []);
    assert.equal(displayed.split, undefined);
    assert.equal(displayed.tok, 0);
  }
});

test("a linked reading joins the built-in week: noise keeps the higher, a drop is held ten minutes, then is a reset", () => {
  const minute = 60_000;
  const trail = [[now - 20 * HOUR_MS, 20], [now - 10 * HOUR_MS, 31]];
  const samples = [[now - 50 * minute, 36], [now - 30 * minute, 38]];
  const native = { at: now - 30 * minute, week: { pct: 38, resets, trail, samples, restarts: [] } };
  const cli = (pct, at, more = {}) => ({ provider: "codex", source: "CLI", key: "login", at, week: { pct, resets: resets + 4000, ...more } });
  const links = { [quotaId(cli(0, now))]: "codex" };
  const read = q => subscriptionReadings({ codex: native }, [q], { links }, now)[0];
  const rows = [{ a: "codex", t: now - 12 * HOUR_MS, p: "one", T: 300, cost: 3, est: 3 }, { a: "codex", t: now - 2 * HOUR_MS, p: "two", T: 100, cost: 1, est: 1 }];
  const chart = q => reduce.importedViews({ rows, codex: native }, [q], { links }, now).codex;

  // Newer and higher: the linked reading, on the built-in trail and samples.
  const up = read(cli(44, now - minute));
  assert.deepEqual([up.week.pct, up.at, up.source, up.weekFrom], [44, now - minute, "CLI", quotaId(cli(0, now))]);
  assert.deepEqual(up.week.trail, [...trail, [native.at, 38]]);
  assert.deepEqual(up.week.samples, samples);
  const view = chart(cli(44, now - minute));
  assert.equal(view.split, true);
  assert.deepEqual(view.readings.map(x => x[1]), [20, 31, 36, 38, 44]);
  assert.deepEqual(view.pts.map(x => x[0]), ["one", "two"]);
  assert.equal(view.pts[0][1] + view.pts[1][1], 44);
  assert.equal(view.cost, 4);
  assert.equal(native.week.pct, 38);
  assert.equal(native.week.trail.length, 2);

  // Under it by less than three points: the higher stays, dated by the newer reading.
  const noise = read(cli(36.5, now - minute));
  assert.deepEqual([noise.week.pct, noise.at, noise.source], [38, now - minute, "CLI"]);
  assert.deepEqual(noise.week.restarts, []);

  // Three points or more under it, less than ten minutes after: held, the built-in reading stays.
  const held = read(cli(12, native.at + 9 * minute));
  assert.deepEqual([held.week.pct, held.at, held.source, held.weekFrom], [38, native.at, "Codex", "codex"]);
  assert.deepEqual(held.week.trail, trail);
  assert.equal(chart(cli(12, native.at + 9 * minute)).pct, 38);

  // Ten minutes after: a reset of the limit. The chart falls there, and no burst is read across it.
  const at = native.at + 10 * minute;
  const reset = read(cli(12, at));
  assert.deepEqual([reset.week.pct, reset.at, reset.source], [12, at, "CLI"]);
  assert.deepEqual(reset.week.restarts, [[at, 38]]);
  assert.deepEqual(reset.week.samples, []);
  const fallen = chart(cli(12, at));
  assert.deepEqual(fallen.readings.slice(-2), [[at - 1, 38], [at, 12]]);
  assert.deepEqual(fallen.restarts, [[at, 38]]);
  assert.equal(fallen.tops.at(-1).at(-1), 12);

  // The same rule when the built-in reading is the newer one.
  const older = cli(41, native.at - 20 * minute);
  assert.deepEqual([read(older).week.pct, read(older).at, read(older).source], [38, native.at, "Codex"]);
  assert.deepEqual(read(older).week.restarts, [[native.at, 41]]);
  assert.equal(read(cli(40, native.at - 20 * minute)).week.pct, 40);
  // A reset the built-in row saw itself after the linked reading leaves that reading out.
  const own = { at: native.at, week: { ...native.week, pct: 4, restarts: [[native.at - 5 * minute, 38]] } };
  const before = subscriptionReadings({ codex: own }, [cli(41, native.at - 20 * minute)], { links }, now)[0];
  assert.equal(before.week, own.week);
  assert.deepEqual([before.at, before.source], [native.at, "Codex"]);

  // The widget's row says what the chart says.
  const widget = q => limits.widgetRows(null, { at: native.at, week: { ...native.week, at: native.at, windowMs: WEEK_MS } }, now, null, null, [q], { links })[0];
  assert.equal(widget(cli(12, native.at + 9 * minute)).pct, 38);
  assert.equal(widget(cli(12, at)).pct, 12);
  assert.equal(widget(cli(44, now - minute)).pct, 44);
});

test("a joined week ends at the earlier reset: the built-in trail stays in the chart and the first to run out is reselected", () => {
  let wall = now;
  // The linked reading's reset is two hours later: the chart still starts with the built-in window.
  const first = [now - 4 * 24 * HOUR_MS + 30 * 60_000, 3];
  const own = { at: now - HOUR_MS, week: { pct: 38, resets, trail: [first] } };
  const later = { ...pi, at: now - 1000, week: { pct: 42, resets: resets + 2 * HOUR_MS } };
  const view = reduce.importedViews({ rows: [], claude: own }, [later], prefs, now).claude;
  assert.deepEqual([view.pct, view.end], [42, resets]);
  assert.deepEqual(view.readings, [first, [own.at, 38], [later.at, 42]]);
  // An older, higher linked reading runs out an hour before the built-in one: 60, then 59.
  const live = { at: now - 60_000, week: { pct: 59, resets: now + 2 * HOUR_MS } };
  const q = { ...pi, at: now - 30 * 60_000, week: { pct: 60, resets: now + HOUR_MS } };
  const mod = panel({ [QUOTA_LINKS]: prefs.links }, { Date: class extends Date { static now() { return wall; } } });
  const data = { rows: [], claude: live };
  mod.snap = JSON.parse(JSON.stringify({ at: now, weeks: { claude: reduce.weekView(data, now) },
    imports: reduce.importedViews(data, [q], prefs, now) }));
  for (const [hours, values] of [[0, [60]], [1, [59]], [2, []]]) {
    wall = now + hours * HOUR_MS;
    assert.deepEqual(Array.from(mod.reading().rulers.filter(x => !x.idle), x => x.block.pct), values);
    const [row] = limits.widgetRows({ ...live, ...live.week }, null, wall, null, null, [q], prefs);
    assert.ok(values.length ? row.pct === values[0] : row.reset);
  }
  // Copilot's month, the same.
  const start = now - 27 * 24 * HOUR_MS;
  const cache = { cacheKey: "test", at: now - 60_000, month: { pct: 59, resets: now + 2 * HOUR_MS, start } };
  const cli = { at: now - 30 * 60_000, pct: 60, resets: now + HOUR_MS, start };
  const opts = { copilotOnline: true, links: { [subscriptions.cliId(cli)]: subscriptions.copilotTarget(cache) } };
  const month = reduce.onlineViews(cache, [cli], opts, now).copilot;
  assert.deepEqual([month.pct, month.end], [60, now + HOUR_MS]);
  const next = month.fallbacks[0];
  assert.deepEqual([next.time, next.view.pct, next.view.end, next.view.source], [now + HOUR_MS, 59, now + 2 * HOUR_MS, "Cache"]);
});

test("Claude pairs a reported five-hour limit with its week and leaves a lone week alone", () => {
  const week = { pct: 59, resets: now + 24 * HOUR_MS }, over = now - HOUR_MS;
  const rows = (fiveHour, width = 1200) => {
    const mod = panel({}), data = { rows: [], claude: { at: now, week, fiveHour } };
    mod.snap = JSON.parse(JSON.stringify({ at: now, weeks: { claude: reduce.weekView(data, now) } }));
    return Array.from(mod.rulerRows(width), row => Array.from(row, r => [r.id, r.block.pct, r.ended ?? null]));
  };
  const live = { pct: 4, resets: now + HOUR_MS }, weekly = ["claude-week", 59, null];
  assert.deepEqual(rows(live), [[["claude-short", 4, null], weekly]]);
  assert.deepEqual(rows(live, 900), [[["claude-short", 4, null]], [weekly]]);
  assert.deepEqual(rows({ pct: 88, resets: over }), [[["claude-short", 0, over], weekly]]);
  assert.deepEqual(rows(null), [[weekly]]);
});

test("each Claude subscription keeps its own pair alongside other agents and short-only readings", () => {
  const mod = panel({});
  const week = agent => ({ agent, week: true, id: agent + "-week" });
  const five = agent => ({ agent, windowMs: 5 * HOUR_MS, id: agent + "-short" });
  const work = "q:claude:pi:work", other = "q:claude:pi:other";
  mod.reading = () => ({ rulers: [week("claude"), week("codex"), week(work), five(work), five("claude"), five(other)] });
  assert.deepEqual(Array.from(mod.rulerRows(1200), row => Array.from(row, r => r.id)), [
    ["claude-short", "claude-week"], ["codex-week"],
    [work + "-short", work + "-week"], [other + "-short"],
  ]);
});

test("a linked reading of another window starts that window, with the projects since its start", () => {
  const native = { at: now - 30 * HOUR_MS, week: { pct: 80, resets: now + 6 * HOUR_MS, trail: [[now - 40 * HOUR_MS, 70]] } };
  const cli = { provider: "codex", source: "CLI", key: "login", at: now - 60_000, week: { pct: 5, resets: now + WEEK_MS - 2 * HOUR_MS } };
  const links = { [quotaId(cli)]: "codex" };
  const rows = [{ a: "codex", t: now - 20 * HOUR_MS, p: "before", T: 900, cost: 9, est: 9 }, { a: "codex", t: now - HOUR_MS, p: "after", T: 100, cost: 1, est: 1 }];
  const view = reduce.importedViews({ rows, codex: native }, [cli], { links }, now).codex;
  assert.deepEqual([view.pct, view.end, view.source, view.split], [5, cli.week.resets, "CLI", true]);
  assert.deepEqual(view.readings, [[cli.at, 5]]);
  assert.deepEqual(view.pts, [["after", 5]]);
  // When that window is over, the built-in one that is still live comes back, whole.
  assert.equal(subscriptionReadings({ codex: native }, [{ ...cli, week: { pct: 5, resets: now - 1 } }], { links }, now)[0].week, native.week);
});

function panel(state, more = {}) {
  const source = new URL("main.js", import.meta.url);
  const mod = view(source, { ...mode, prepareRemote, layoutOptions: () => ({}), ...registry, ...subscriptions, ...limits, ...reduce, ...rules, seenList: rules.seen,
    HOUR_MS, WEEK_MS, AGENT_LIST: AGENTS, shared: key => state[key], appHome: () => "/fixture",
    setShared: (key, value) => { state[key] = value; }, machines: () => [], publishLimits() {}, ...more });
  Object.assign(mod, { version: 1, pending: new Set(), shapes: new Map(), stops: new Map(), save: async () => {} });
  return mod;
}

function agyPanel(host = {}, recent = []) {
  const agy = {
    gemini: { label: "Agy Gemini", at: now - 2000, week: { pct: 30, resets } },
    "3p": { label: "Agy Claude/GPT", at: now - 1000, week: { pct: 75, resets } },
  };
  const state = { [AGY_QUOTA_NETWORK]: true, "agent-usage.limits": { agy } };
  const mod = panel(state, { exec: async () => ({ code: 0, stdout: JSON.stringify({ rows: [], recent, limits: { agy } }) }), ...host });
  return { state, mod };
}

function captureText(words) {
  const node = new Proxy({}, { get: (_, method) => value => {
    if (method === "child" && typeof value === "string") words.push(value);
    return node;
  } });
  return () => node;
}

test("Agy dashboard checks retain the latest observation across groups", async () => {
  const { state, mod } = agyPanel();
  await mod.collect(events().cx);
  assert.equal(state[subscriptions.ONLINE_CHECKS].find(c => c.id === "agy").success, now - 1000);
});

test("Agy charts share one last-hour project list, including when switching groups", async () => {
  const recent = [
    { agent: "agy", project: "/work/code/demo", model: "gemini-4-neon-high", tok60: 10900, n60: 2, last: now },
    { agent: "agy", project: "/work/code/demo", model: "unknown", tok60: 100, n60: 1, last: now },
    { agent: "agy", project: "/work/code/second", tok60: 120, n60: 1, last: now },
    { agent: "claude", project: "/work/code/demo", tok60: 900, n60: 1, last: now },
  ];
  const words = [];
  const el = captureText(words);
  const host = { div: el, h_flex: el, v_flex: el, agentIcon: el };
  const { mod, state } = agyPanel(host, recent);
  await mod.collect(events().cx);
  assert.equal(mod.failed, null);
  assert.equal(mod.burnLines(), 2);
  assert.deepEqual(mod.snap.recent.agy.rows.map(x => x.tok60), [11000, 120]);
  const stored = JSON.stringify(mod.snap);
  const restored = panel(state, { ...host, home: () => "/fixture", readTextFile: async () => stored });
  await restored.restore(events().cx);
  for (const [view, focus] of [[mod, null], [restored, "agy:gemini"], [restored, "agy:3p"]]) {
    view.week = view.switcher = el;
    view.focus = focus;
    words.length = 0;
    view.charts({}, { wide: !focus, burn: view.burnLines() });
    assert.deepEqual(words.filter(s => ["demo", "11k", "second", "120"].includes(s)), ["demo", "11k", "second", "120"]);
    assert.ok(words.some(s => s.includes("all Agy groups")));
    assert.ok(!words.some(s => s.includes("%/h") || s.includes("Nothing in the last hour")));
  }
});

test("Agy distinguishes an older snapshot without a shared list from an idle hour", async () => {
  const words = [], el = captureText(words);
  const { mod } = agyPanel({ div: el, h_flex: el, v_flex: el });
  await mod.collect(events().cx);
  mod.side({}, "agy", 1);
  assert.ok(words.includes("Nothing in the last hour"));
  words.length = 0;
  mod.snap.recent = { "agy:gemini": { rows: [] }, "agy:3p": { rows: [] } };
  mod.side({}, "agy", 1);
  assert.ok(words.includes("Refresh to see Agy activity."));
});

test("Agy charts with identical resets and sizes keep distinct usage curves", async () => {
  const node = new Proxy({}, { get: () => () => node });
  const { mod } = agyPanel({ div: () => node });
  await mod.collect(events().cx);
  const size = { width: 420, height: 180 };
  mod.sizes = { "agy:gemini": size, "agy:3p": size };
  mod.wanted = new Map();
  mod.chartShapes = w => w.tops.at(-1).at(-1);
  mod.week({}, "agy:gemini", size.height);
  mod.week({}, "agy:3p", size.height);
  assert.deepEqual([...mod.wanted.values()].map(build => build()), [30, 75]);
});

test("Agy fallback rows keep group labels after a failed collection without a snapshot", () => {
  const words = [];
  const el = captureText(words);
  const { mod } = agyPanel({ DASHBOARD_LIMITS: "agent-usage.limits", theme: () => ({}),
    agentIcon: el, div: el, h_flex: el, v_flex: el });
  Object.assign(mod, { failed: "Collector unavailable", header: el, followSettings() {}, followOnline() {} });
  mod.draw(events().cx);
  assert.deepEqual(words.filter(w => /^agy[: ]/i.test(w)), ["Agy Gemini", "Agy Claude/GPT"]);
});

test("Agy name-keyed groups retain Gemini priority and identity with or without usage", () => {
  const group = label => ({ label: `Agy ${label}`, at: now, week: { pct: 20, resets } });
  const agy = Object.fromEntries(["Alpha", "Claude and GPT models", "Gemini Models"].map(key => [key, group(key)]));
  const ids = () => subscriptionReadings({ agy }, [], { online: true }, now).map(r => r.id);
  assert.deepEqual(ids(), ["agy:Gemini Models", "agy:Claude and GPT models", "agy:Alpha"]);
  for (const r of Object.values(agy)) r.week.pct = 0;
  assert.deepEqual(ids(), ["agy:Gemini Models"]);
});

test("online permissions are independent, revocable and gated by the agent on every machine", async () => {
  const calls = [], state = {};
  const doc = { rows: [], limits: { agy: { "3p": { label: "Agy Claude/GPT", at: now, week: { pct: 100, resets } }, gemini: { ...claude, label: "Agy Gemini" } } }, quotas: [pi] };
  const answer = { code: 0, stdout: JSON.stringify(doc) };
  const mod = panel(state, { machines: () => [{ name: "test", layout: "ready" }],
    exec: async (_cmd, args) => { calls.push(args.slice(1)); return answer; },
    readTextFile: async () => "collector", runRemote: async (_exec, _machine, _text, flags) => { calls.push(flags); return answer; } });
  const collect = async flags => {
    await mod.collect(events().cx);
    assert.equal(mod.failed, null);
    // omp's limits are on by default and local only: a connected machine gets --no-quotas.
    assert.deepEqual(calls.splice(0).map(args => Array.from(args)), [[...flags, "--omp-quotas"], [...flags, "--no-quotas"]]);
  };
  await collect([]);
  assert.deepEqual(Array.from(mod.weekly()), [id]);
  state[AGY_QUOTA_NETWORK] = true;
  await collect(["--agy-quota-network"]);
  assert.deepEqual(Array.from(mod.weekly()), ["agy:gemini", "agy:3p", id]);
  assert.equal(mod.reading().rulers.find(x => x.agent === "agy:gemini" && !x.week).block.pct, 10);
  assert.equal(mod.earlierGroups().length, 1);
  const alerts = mod.reading().rulers.filter(r => r.week && r.agent.startsWith("agy:"));
  assert.match(alerts[0].name, /^Agy Gemini /);
  assert.match(alerts[0].detail, /Up to|Slow to/);
  assert.match(alerts[1].name, /^Agy Claude\/GPT /);
  assert.match(alerts[1].detail, /^Resets in /);
  state[AGY_QUOTA_NETWORK] = false;
  assert.deepEqual(Array.from(mod.weekly()), [id]);
  assert.equal(mod.earlierGroups().length, 0);
  state[COPILOT_QUOTA_NETWORK] = true;
  await collect(["--copilot-quota-network"]);
  state[AGY_QUOTA_NETWORK] = true;
  await collect(["--agy-quota-network", "--copilot-quota-network"]);
  state["agent-usage.agy"] = state["agent-usage.copilot"] = false;
  await collect(["--no-copilot", "--no-agy"]);
  state[HIDDEN_QUOTAS] = { [id]: true };
  assert.deepEqual(Array.from(mod.weekly()), []);
});

test("a Codex account keeps its five-hour row after that window has ended", async () => {
  const acctA = acct(1), acctB = acct(2), week = { pct: 25, resets }, ended = now - HOUR_MS;
  const saved = (account, acct, more) => ({ v: 1, source: "vscode", provider: "codex", account, label: "Codex · " + account, acct, at: now - 2 * HOUR_MS, week, ...more });
  const rows = async (codex, ...quotas) => {
    const doc = { rows: [], quotas, codexLogin: { acct: acctA, since: null }, limits: { codex: { at: now, acct: acctA, week: { ...week, trail: [[now, 25]], samples: [[now, 25]] }, ...codex } } };
    const mod = panel({}, { checking: () => false, settings: () => ({}), sh: async () => ({ code: 0, stdout: JSON.stringify(doc) }), exec: async () => ({ code: 0, stdout: JSON.stringify(doc) }) });
    await mod.collect(events().cx);
    return Array.from(mod.rulerRows(1200), row => Array.from(row, r => [r.agent, r.block.pct, r.ended ?? null]));
  };
  const live = { primary: { pct: 60, windowMinutes: 300, resets: now + HOUR_MS } }, over = { primary: { pct: 60, windowMinutes: 300, resets: ended } };
  const b = saved("work", acctB, { fiveHour: { pct: 88, resets: ended } }), id = quotaId(b);
  const mainWeek = ["codex", 25, null], otherWeek = [id, 25, null];
  assert.deepEqual(await rows(live, b), [[["codex", 60, null], mainWeek], [[id, 0, ended], otherWeek]]);
  assert.deepEqual(await rows(over, b), [[["codex", 0, ended], mainWeek], [[id, 0, ended], otherWeek]]);
  // An account without a short reading has its week alone. An expired account waits for a reading.
  assert.deepEqual(await rows(live, saved("work", acctB)), [[["codex", 60, null], mainWeek], [otherWeek]]);
  assert.deepEqual(await rows(live, saved("work", acctB, { week: { pct: 25, resets: ended }, fiveHour: { pct: 88, resets: ended } })), [[["codex", 60, null], mainWeek]]);
});

test("a saved account marked Primary is the chart's while the signed-in one has no reading", async () => {
  const acctA = acct(1), acctB = acct(2);
  const b = { v: 1, source: "vscode", provider: "codex", account: "work", label: "Codex · Work", acct: acctB, at: now, week: { pct: 15, resets } };
  const shown = async codex => {
    const state = { [subscriptions.CODEX_PRIMARY]: "acct:" + acctB };
    const doc = { rows: [], quotas: [b], codexLogin: { acct: acctA, since: null }, limits: { ...codex, claude: { at: now, week: { pct: 95, resets, trail: [[now, 95]], samples: [[now, 95]] } } } };
    const mod = panel(state, { checking: () => false, settings: () => ({}), sh: async () => ({ code: 0, stdout: JSON.stringify(doc) }), exec: async () => ({ code: 0, stdout: JSON.stringify(doc) }) });
    await mod.collect(events().cx);
    return [mod.primaryCodex(), mod.focused()];
  };
  assert.deepEqual(await shown({}), [quotaId(b), quotaId(b)]);
  assert.deepEqual(await shown({ codex: { at: now, acct: acctA, week: { pct: 25, resets, trail: [[now, 25]], samples: [[now, 25]] } } }), [quotaId(b), quotaId(b)]);
});

test("the settings mark one drawn row Primary, and switch no account while a tab changes it", async () => {
  const acctA = acct(1), acctB = acct(2), week = { pct: 10, resets };
  const saved = (account, acct) => ({ v: 1, source: "vscode", provider: "codex", account, acct, label: "Codex · " + account, at: now, week });
  const other = source => ({ v: 1, source, provider: "codex", account: "b", acct: acctB, at: now, week });
  const quotas = [other("pi"), other("omp"), saved("a", acctA), saved("b", acctB)], head = quotaId(quotas[1]);
  const state = { "agent-usage.limits": { quotas, codexLogin: acctA }, [subscriptions.CODEX_PRIMARY]: "acct:" + acctB };
  let answer = '{"ok":true}';
  const buttons = new Map(), ran = [], marks = [], view = {}, node = new Proxy({}, { get: () => () => node }), el = () => node;
  const { subscriptionSettings } = functionsFrom(new URL("settings-subscriptions.js", import.meta.url),
    { ...mode, ...subscriptions, ...registry, h_flex: el, v_flex: el, section: el, pathRow: el, caption: el, row: el, toggle: el,
      button: (_t, id, label, click) => { buttons.set(id, { label, click }); return node; },
      shared: key => state[key], setShared: (key, value) => { state[key] = value; }, checking: () => false, settings: () => ({}),
      exec: async (...call) => { ran.push(call); marks.push(subscriptions.codexBusy(key => state[key])); return { code: 0, stdout: answer }; },
      home: () => "/demo", appHome: () => "/demo", app: () => null }, ["subscriptionSettings"]);
  const labels = () => { buttons.clear(); subscriptionSettings(view, {}); return [...buttons].filter(([id]) => id.startsWith("primary-")).map(([id, b]) => [id.slice(8), b.label]); };
  assert.deepEqual(labels(), [["codex", "Set primary"], [head, "Primary"]]);
  state[subscriptions.CODEX_PRIMARY] = quotaId(quotas[3]); // a row id from before
  assert.deepEqual(labels(), [["codex", "Set primary"], [head, "Primary"]]);
  const { cx, settle } = events(), use = async () => { labels(); buttons.get("switch-" + head).click(cx); await settle(); };
  state[subscriptions.CODEX_BUSY] = { terminal: "t1", at: Date.now() };
  await use();
  assert.deepEqual([ran.length, view.codexSwitchError], [0, subscriptions.CODEX_WAIT]);
  state[subscriptions.CODEX_BUSY] = { terminal: "t1", at: Date.now() - 200_000 };
  await use();
  assert.deepEqual([ran.length, view.codexSwitchError], [1, null]);
  // The tab bar's menus wait for this change too, and no longer once it is done or has failed.
  assert.deepEqual([marks, state[subscriptions.CODEX_BUSY]], [[true], null]);
  state["agent-usage.pollSources"] = null;
  answer = '{"ok":false,"error":"no"}';
  await use();
  assert.deepEqual([marks, state[subscriptions.CODEX_BUSY], view.codexSwitchError], [[true, true], null, "no"]);
});

test("a row an account is linked into keeps its own account, whichever is listed first", () => {
  const source = (account, n) => ({ source: "vscode", provider: "codex", account, acct: acct(n), week: { pct: 1 } }), a = source("a", 1), b = source("b", 2);
  assert.deepEqual([...subscriptions.codexRowAccts({ acct: acct(3), week: { pct: 1 } }, [a, b], { links: { [quotaId(a)]: quotaId(b) } })], [["codex", acct(3)], [quotaId(b), acct(2)]]);
});

test("a mark of a change ends by itself after the time it names, and only its own maker clears it", () => {
  const state = {}, get = key => state[key], set = (key, value) => { state[key] = value; };
  const free = subscriptions.markCodexBusy(get, set, 20_000), { at } = state[subscriptions.CODEX_BUSY];
  assert.deepEqual([subscriptions.codexBusy(get, at + 19_000), subscriptions.codexBusy(get, at + 21_000)], [true, false]);
  state[subscriptions.CODEX_BUSY] = { terminal: "t1", at: at + 1 };
  free();
  assert.equal(state[subscriptions.CODEX_BUSY].terminal, "t1");
});

test("a saved account keeps its row's account beside an online reading of another one", () => {
  const qA = { source: "vscode", provider: "codex", account: "a", acct: acct(1), week: { pct: 1 } }, cli = { source: "CLI", provider: "codex", key: "k", acct: acct(2), week: { pct: 2 } };
  const rows = subscriptions.codexRowAccts(null, [qA], { codexSources: [cli] });
  assert.deepEqual([...rows], [[quotaId(qA), acct(1)], [quotaId(cli), acct(2)]]);
});

test("the standalone controls use the settings keys and require a second click to link", () => {
  const dashboard = "agent-usage.limits";
  const state = { [dashboard]: { quotas: [pi] } }, controls = new Map(), details = new Map(), viewState = {};
  const node = new Proxy({}, { get: () => () => node });
  const el = () => node;
  const { subscriptionSettings } = functionsFrom(new URL("settings-subscriptions.js", import.meta.url),
    { ...mode, ...subscriptions, ...registry, h_flex: el, v_flex: el,
      section: el, pathRow: el, caption: el,
      row: (_t, name, detail) => { details.set(name, detail); return node; },
      toggle: (_t, id, _label, _on, click) => { controls.set(id, click); return node; },
      button: (_t, id, _label, click) => { controls.set(id, click); return node; },
      shared: key => state[key], setShared: (key, value) => { state[key] = value; },
      home: () => "/demo", appHome: () => "/demo user's app", app: () => null },
    ["subscriptionSettings"]);
  const click = key => {
    controls.clear();
    subscriptionSettings(viewState, {});
    controls.get(key)({ notify() {}, timer: { after() {} }, write_to_clipboard(s) { state.copy = s; } });
  };
  subscriptionSettings({ helpers: { mistral: false, claudeOnline: false } }, {});
  assert.equal(controls.has("online-claude"), false);
  assert.ok(controls.has("visible-claude"));
  assert.match(details.get("Claude"), /Update Agent Usage to check Claude limits online/);
  assert.equal(controls.has("online-mistral"), false);
  assert.equal(controls.has("visible-mistral"), false);
  assert.ok(controls.has("online-codex"));
  click("online-mistral");
  assert.ok(controls.has("online-claude"));
  assert.equal(state[registry.MISTRAL_QUOTA_NETWORK], true);
  click("link-" + id);
  assert.match(details.get("Claude · Pi · example"), /^Unlinked/);
  assert.match(details.get("Antigravity CLI"), /require an online check/);
  assert.equal(state[QUOTA_LINKS], undefined);
  click("confirm-claude");
  assert.equal(state[QUOTA_LINKS][id], "claude");
  click("unlink-" + id);
  assert.equal(state[QUOTA_LINKS][id], undefined);
  const missing = quotaId({ ...pi, source: "other" });
  state[QUOTA_LINKS] = { [missing]: id };
  click("link-" + id); // No longer reserved by the missing source.
  click("back-subscriptions");
  click("unlink-" + missing);
  assert.deepEqual(Object.keys(state[QUOTA_LINKS]), []);
  const receiver = { ...pi, account: "receiver" }, dest = quotaId(receiver);
  const former = { ...pi, source: "other" };
  state[QUOTA_LINKS] = { [dest]: missing };
  state[dashboard].quotas = [pi, receiver, former];
  assert.ok(!subscriptions.linkTargets(pi, state[dashboard].quotas, state[QUOTA_LINKS]).includes(dest));
  state[dashboard].quotas = [pi, receiver];
  click("link-" + id);
  click("confirm-" + dest);
  assert.match(details.get("Claude · Pi · receiver"), /removes.*unavailable link/);
  assert.deepEqual({ ...state[QUOTA_LINKS] }, { [id]: dest });
  state[dashboard].quotas.push(former);
  assert.equal(subscriptionReadings({}, state[dashboard].quotas, quotaPrefs(k => state[k]), now).length, 2);
  click("unlink-" + id);
  state[COPILOT_QUOTA_NETWORK] = true;
  state[dashboard].copilot = { cacheKey: "test", at: now };
  state[dashboard].online = [{ machine: null, at: now, pct: 21, resets }];
  click("link-cli:copilot:");
  click("confirm-copilot");
  assert.equal(state[QUOTA_LINKS]["cli:copilot:"], subscriptions.copilotTarget(state[dashboard].copilot));
  state[dashboard].online = [];
  click("unlink-cli:copilot:");
  assert.deepEqual(Object.keys(state[QUOTA_LINKS]), []);
  state[COPILOT_QUOTA_NETWORK] = false;
  click("visible-claude");
  assert.equal(state[HIDDEN_QUOTAS].claude, true);
  assert.equal(state["agent-usage.claude"], undefined);
  click("online-claude");
  const get = key => state[key], set = (key, value) => { state[key] = value; };
  subscriptions.beginClaudeCheck(get, set)({ at: now, fable: { pct: 20, resets } });
  const fable = quotaPrefs(get).claudeSources[0].id;
  click("visible-" + fable);
  assert.equal(state[HIDDEN_QUOTAS][fable], true);
  assert.equal(quotaPrefs(get).claudeOnline, true);
  click("online-claude");
  assert.deepEqual(quotaPrefs(get).claudeSources, []);
  click("online-codex");
  const live = { source: "CLI", provider: "codex", machine: null, key: "login", at: now, week: { pct: 21, resets } };
  state[subscriptions.CODEX_SOURCES] = [live];
  click("link-" + quotaId(live));
  controls.clear();
  subscriptionSettings(viewState, {});
  const confirm = controls.get("confirm-codex");
  state[subscriptions.CODEX_SOURCES] = [{ ...live, key: "another" }];
  confirm({ notify() {} });
  assert.equal(state[QUOTA_LINKS][quotaId(live)], undefined);
  state[subscriptions.CODEX_SOURCES] = [live];
  click("link-" + quotaId(live));
  click("confirm-codex");
  assert.equal(state[QUOTA_LINKS][quotaId(live)], "codex");
  click("online-codex");
  click("unlink-" + quotaId(live));
  click("online-copilot");
  assert.equal(quotaPrefs(k => state[k]).copilotOnline, true);
  assert.equal(state[AGY_QUOTA_NETWORK], undefined);
  state["agent-usage.copilot"] = false;
  subscriptionSettings(viewState, {});
  assert.match(details.get("Copilot"), /Online checks are paused/);
  assert.equal(state[COPILOT_QUOTA_NETWORK], true);
  assert.equal(controls.has("agent-claude"), false);
  click("claude");
  assert.match(JSON.parse(state.copy).statusLine.command, /claude-statusline\.mjs/);
  const command = JSON.parse(state.copy).statusLine.command;
  click("claude-guide");
  click("claude-example");
  assert.equal(JSON.parse(state.copy).statusLine.command, command + " -- node /path/to/previous.mjs");
  click("claude-format");
  assert.ok(state.copy.includes("rate_limits.five_hour.resets_at × 1000 → fiveHourResets"));
  assert.ok(state.copy.includes("rate_limits.seven_day.used_percentage → sevenDay"));
  assert.deepEqual(Object.keys(JSON.parse(state.copy.split("Example cache\n")[1])),
    ["sevenDay", "sevenDayResets", "fiveHour", "fiveHourResets"]);
  click("claude-guide");
  click("pi");
  assert.match(state.copy, /pi-quotas\.js$/);
  viewState.helpers = { claude: false, pi: false };
  controls.clear();
  subscriptionSettings(viewState, {});
  for (const id of ["pi", "claude", "claude-guide"]) assert.equal(controls.has(id), false);
});

test("setup shows and copies each path, protects private roots, and keeps the filenames visible", () => {
  const cases = [
    { platform: "linux", root: "/mount/Custom Herdr/", user: "/home/fixture", sep: "/" },
    { platform: "macos", root: "/fixtures/an app's folder", user: "/fixtures/test user/", sep: "/" },
    { platform: "windows", root: "D:\\Custom App\\", user: "C:\\People\\fixture", sep: "\\" },
    { platform: "windows", root: "\\\\files\\team", user: "C:\\People\\fixture", sep: "\\" },
  ];
  for (const { platform, root, user, sep } of cases) {
    const node = new Proxy({}, { get: (_, method) => (a, b) => {
      if (method === "when" && a) b(node);
      return node;
    } });
    const el = () => node;
    const actions = new Map(), shown = [], prefs = {}, viewState = {};
    let copied;
    const { subscriptionSettings } = functionsFrom(new URL("settings-subscriptions.js", import.meta.url), {
      ...mode, ...subscriptions, ...registry, C: shared(el), h_flex: el, v_flex: el, toggle: el, section: el,
      caption: (_t, text) => { shown.push(text); return node; },
      app: () => ({ platform }), appHome: () => root, home: () => user,
      shared: key => prefs[key],
      row: el, pathRow: (_t, name, detail) => { shown.push(name, detail); return node; },
      button: (_t, key, _label, click) => { actions.set(key, click); return node; },
    }, ["subscriptionSettings"]);
    const render = () => {
      actions.clear();
      shown.length = 0;
      subscriptionSettings(viewState, {});
    };
    const click = key => {
      assert.ok(actions.has(key), key);
      actions.get(key)({ notify() {}, timer: { after() {} }, write_to_clipboard(s) { copied = s; } });
      render();
    };
    const path = (base, ...parts) => [base.replace(/[\\/]$/, ""), ...parts].join(sep);
    const source = path(root, "mods", "agent-usage", "pi-quotas.js");
    const destination = path(user, ".pi", "agent", "extensions", "pi-quotas.js");
    render();
    assert.ok(shown.includes(source));
    click("setup-pi");
    assert.ok(shown.includes(source));
    assert.ok(shown.includes(destination));
    click("pi");
    assert.equal(copied, source);
    click("pi-destination");
    assert.equal(copied, destination);
    click("pi-reload");
    assert.equal(copied, "/reload");
    prefs["names.hidden"] = true;
    render();
    assert.ok(shown.includes("…/mods/agent-usage/pi-quotas.js"));
    assert.ok(shown.includes("~/.pi/agent/extensions/pi-quotas.js"));
    assert.doesNotMatch(shown.join(" "), /fixture|Custom|files\\team/);
    click("pi");
    assert.equal(copied, source);
    click("pi-destination");
    assert.equal(copied, destination);
    click("back-subscriptions");
    click("setup-claude");
    assert.ok(shown.includes("~/.claude/settings.json"));
    assert.ok(shown.includes("…/mods/agent-usage/claude-statusline.mjs"));
    prefs["names.hidden"] = false;
    render();
    const helper = path(root, "mods", "agent-usage", "claude-statusline.mjs");
    assert.ok(shown.includes(path(user, ".claude", "settings.json")));
    assert.ok(shown.includes(helper));
    click("claude-path");
    assert.equal(copied, helper);
    click("claude");
    const command = JSON.parse(copied).statusLine.command;
    if (platform === "windows") assert.equal(command, 'node "' + helper.replaceAll("\\", "/") + '"');
    else assert.equal(command, "node '" + helper.replaceAll("'", "'\\''") + "'");
    click("claude-guide");
    assert.equal(shown.some(x => x.includes(".cmd or .bat")), platform === "windows");
    assert.ok(actions.has("claude-format"));
    click("claude-guide");
    assert.equal(viewState.setup, "claude");
    click("back-subscriptions");
    assert.ok(actions.has("setup-pi"));
  }
});

test("linked Codex keeps the plan and all native limits of other durations", () => {
  const q = { ...pi, provider: "codex", fiveHour: { pct: 10, resets: now + 2 * HOUR_MS } };
  const links = { [quotaId(q)]: "codex" };
  for (const minutes of [60, 1440]) {
    const short = { pct: 100, resets: now + 600000, windowMinutes: minutes };
    const codex = { at: now - 5000, plan: "plus", primary: short, secondary: { ...short, pct: 20, windowMinutes: 300 } };
    const mod = panel({ [QUOTA_LINKS]: links });
    const data = { rows: [], codex };
    mod.snap = { at: now, weeks: { codex: reduce.weekView(data, now, "codex") }, codex,
      imports: reduce.importedViews(data, [q], { links }, now) };
    const { rulers } = mod.reading();
    assert.equal(rulers[0].plan, "Plus");
    assert.deepEqual(Array.from(rulers, r => r.block.pct), [42, 10, 100]);
    assert.deepEqual(Array.from(rulers, r => Boolean(r.detail)), [true, false, false]);
    const [widget] = limits.widgetRows(null, { at: codex.at, shorts: [short, codex.secondary]
      .map(x => ({ ...x, windowMs: x.windowMinutes * 60000 })) }, now, null, null, [q], { links });
    assert.equal(widget.pct, 100);
    assert.equal(widget.label, "Codex");
  }
});

test("linked panel and widget reselect still-live weekly and five-hour windows on expiry", () => {
  let wall = now;
  // Weeks whose resets are over three hours apart are two windows: the newest live one wins.
  const live = { at: now - 60000, week: { pct: 57, resets: now + 8 * HOUR_MS }, fiveHour: { pct: 60, resets: now + 9 * HOUR_MS } };
  const q = { ...pi, week: { pct: 56, resets: now + 4 * HOUR_MS }, fiveHour: { pct: 98, resets: now + 5 * HOUR_MS } };
  const mod = panel({ [QUOTA_LINKS]: prefs.links }, { Date: class extends Date { static now() { return wall; } } });
  const data = { rows: [], claude: live };
  mod.snap = JSON.parse(JSON.stringify({ at: now, weeks: { claude: reduce.weekView(data, now) },
    imports: reduce.importedViews(data, [q], prefs, now) }));
  for (const [hours, values] of [[0, [56, 98]], [4, [57, 98]], [5.01, [57, 60]], [8, [60]], [9, []]]) {
    wall = now + hours * HOUR_MS;
    const r = mod.reading();
    assert.deepEqual(Array.from(r.rulers, x => x.block.pct), values);
    const [row] = limits.widgetRows({ ...live, ...live.week }, null, wall, null, null, [q], prefs);
    assert.ok(values.length ? values.includes(row.pct) : row.reset && r.waiting.includes("claude"));
  }
});

test("online Copilot stays separate per host until linked, including in restored views", async () => {
  const start = resets - 30 * 24 * HOUR_MS;
  const cache = { cacheKey: "test", at: now - HOUR_MS, tb: true, entitlement: 1000, month: { pct: 90, resets, start } };
  const cli = { at: now, pct: 10, resets, start, entitlement: 1000 };
  const state = { [COPILOT_QUOTA_NETWORK]: true };
  const answer = pct => ({ code: 0, stdout: JSON.stringify({ rows: [], cacheAt: now, limits: { copilot: cache, copilotOnline: { ...cli, pct } } }) });
  const mod = panel(state, { machines: () => [{ name: "test-machine", layout: "ready" }],
    exec: async () => answer(10), readTextFile: async () => "collector", runRemote: async () => answer(20) });
  await mod.collect(events().cx);
  assert.equal(mod.failed, null);
  const values = () => Array.from(mod.reading().rulers, x => x.block.pct);
  assert.deepEqual(values(), [90, 10, 20]);
  assert.equal(mod.reading().rulers[1].plan, null);
  state["names.hidden"] = true;
  assert.ok(!mod.reading().rulers.some(r => r.name.includes("test-machine")));
  state[QUOTA_LINKS] = { [subscriptions.cliId(cli)]: subscriptions.copilotTarget(cache) };
  await mod.collect(events().cx);
  assert.deepEqual(values(), [10, 20]);
  assert.equal(mod.snap.weeks.copilot.pct, 90);
  assert.equal(mod.snap.accounts.copilot.tb, true);
  assert.deepEqual(limits.widgetRows(null, null, now, { ...cache.month, at: cache.at, cacheKey: cache.cacheKey }, null, [],
    quotaPrefs(k => state[k]), mod.snap.online).map(r => r.pct), [10, 20]);
  const stored = JSON.stringify(mod.snap);
  state[COPILOT_QUOTA_NETWORK] = false;
  assert.deepEqual(values(), [90]);
  const restored = panel(state, { home: () => "/fixture", readTextFile: async () => stored });
  await restored.restore(events().cx);
  assert.deepEqual(Array.from(restored.reading().rulers, r => r.block.pct), [90]);
});

test("explicit Copilot links select Free balances independently with original precision and age", () => {
  const balance = (remaining, at) => ({ at, resets, start: resets - 30 * 24 * HOUR_MS, remaining, entitlement: 200, pct: 100 - remaining / 2 });
  const cache = { cacheKey: "test", at: now - HOUR_MS, free: { chat: balance(197.1, now - HOUR_MS), completions: balance(180, now - HOUR_MS) } };
  const cli = { at: now, free: { chat: balance(197, now) } };
  const opts = { copilotOnline: true, links: { [subscriptions.cliId(cli)]: subscriptions.copilotTarget(cache) } };
  const merge = () => reduce.onlineViews(cache, [cli], opts, now).copilot.free;
  assert.equal(merge().chat.remaining, 197.1);
  assert.equal(merge().chat.at, cache.at);
  assert.equal(merge().completions.at, cache.at);
  cli.free = { completions: balance(120, now) };
  assert.equal(merge().chat.at, cache.at);
  assert.equal(merge().completions.remaining, 120);
  assert.equal(merge().completions.at, now);
  assert.equal(limits.limitRows(null, null, now, cache, null, [], opts, [cli])[0].source, "Cache");
  assert.equal(limits.widgetRows(null, null, now, cache, null, [], opts, [cli])[0].label, "Copilot Chat");
  assert.deepEqual(limits.widgetRows(null, null, now, cache, null, [], { ...opts, sidebarCopilotFree: false }, [cli]), []);
});

test("a linked premium reading keeps live Free balances and their original source until reset", () => {
  const start = now - 24 * HOUR_MS;
  const chat = { at: now - HOUR_MS, resets: now + 60_000, start, pct: 25, remaining: 150, entitlement: 200 };
  const cache = { cacheKey: "test", at: chat.at, free: { chat, completions: { ...chat, resets: now + 120_000 } } };
  const cli = { at: now, pct: 42, resets, start };
  const opts = { copilotOnline: true, links: { [subscriptions.cliId(cli)]: subscriptions.copilotTarget(cache) } };
  const view = reduce.onlineViews(cache, [cli], opts, now).copilot;
  assert.equal(view.pct, 42);
  assert.equal(view.source, "CLI");
  assert.deepEqual(view.free?.chat, { ...chat, source: "Cache" });
  assert.equal(view.free.completions.at, chat.at);
  const row = time => limits.widgetRows(null, null, time, cache, null, [], opts, [cli])[0];
  assert.equal(row(now).label, "Copilot Chat");
  assert.equal(limits.widgetRows(null, null, now, cache, null, [], { ...opts, sidebarCopilotFree: false }, [cli])[0].label, "Copilot");
  assert.equal(limits.widgetRows(null, null, now, cache, null, [], { ...opts, sidebarCopilotFree: false }, [cli])[0].figures, "42% M");
  assert.equal(limits.limitRows(null, null, now, cache, null, [], opts, [cli])[0].label, "Copilot Chat");
  assert.equal(row(now + 120_000).pct, 42);
  assert.equal(subscriptions.copilotReadings(cache, [cli], { copilotOnline: true }, now)[1].free, undefined);
  const freeOnly = { ...cache, at: now + 1, resets: chat.resets, pct: null };
  assert.equal(subscriptions.copilotReadings(freeOnly, [cli], opts, now)[0].pct, 42);
  const unlimited = [{ at: now, unlimited: true }];
  assert.equal(limits.widgetRows(null, null, now, cache, null, [], opts, unlimited)[0].label, "Copilot Chat");
  assert.deepEqual(limits.widgetRows(null, null, now, cache, null, [], { ...opts, sidebarCopilotFree: false }, unlimited), []);
  assert.equal(limits.limitRows(null, null, now, cache, null, [], opts, unlimited)[0].label, "Copilot Chat");
  assert.deepEqual(limits.widgetRows(null, null, now + 120_000, cache, null, [], opts, unlimited), []);
});

test("linked Copilot falls back to the remaining live balance on expiry", () => {
  let wall = now;
  const start = now - 27 * 24 * HOUR_MS;
  const cached = { cacheKey: "test", at: now - 5000, month: { pct: 80, resets: now + 120000, start } };
  const cli = { at: now, pct: 81, resets: now + 60000, start };
  const links = { [subscriptions.cliId(cli)]: subscriptions.copilotTarget(cached) };
  const state = { [COPILOT_QUOTA_NETWORK]: true, [QUOTA_LINKS]: links };
  const mod = panel(state, { Date: class extends Date { static now() { return wall; } } });
  mod.snap = { at: now, accounts: reduce.onlineViews(cached, [cli], { copilotOnline: true, links }, now) };
  assert.equal(mod.reading().rulers[0].block.pct, 81);
  wall += 60000;
  assert.equal(mod.reading().rulers[0].block.pct, 80);
  wall += 60000;
  assert.deepEqual(Array.from(mod.reading().waiting), ["copilot"]);
});

test("a Copilot confirmation cannot follow the newest cache to a different machine or login", () => {
  const local = { at: now - 1000, cacheKey: "first", tb: true, entitlement: 100, month: { pct: 42, resets } };
  const doc = copilot => ({ rows: [], limits: { copilot } });
  const pick = remote => reduce.prepare([{ machine: null, doc: doc(local) },
    { machine: "remote", doc: doc(remote) }], now).copilot;
  const cli = { at: now, pct: 12, entitlement: 100, resets };
  const id = subscriptions.cliId(cli);
  const links = { [id]: subscriptions.copilotTarget(local) };
  const resolve = cache => subscriptions.copilotReadings(cache, [cli], { copilotOnline: true, links }, now);
  const selected = pick({ ...local, at: now, tb: false });
  assert.equal(selected.cacheMachine, "remote");
  assert.equal(reduce.weekView({ copilot: selected, rows: [] }, now, "copilot").cacheMachine, "remote");
  assert.equal(resolve(local).length, 1);
  for (const other of [selected, { ...local, cacheKey: "second" }, { ...local, cacheKey: undefined }]) {
    const separate = resolve(other);
    assert.deepEqual(separate.map(q => q.id), ["copilot", id]);
    assert.equal(separate[1].tb, undefined);
  }
  links[id] = "copilot";
  assert.equal(resolve(local).length, 2);
  assert.equal(resolve(null)[0].id, id);
});

test("status distinguishes permissions and failed, pending and completed checks on each host", () => {
  const state = {}, shared = key => state[key], set = (key, value) => { state[key] = value; };
  const provider = registry.ONLINE_QUOTAS.find(q => q.id === "copilot");
  const { checkStatus } = functionsFrom(new URL("settings-subscriptions.js", import.meta.url),
    { ...subscriptions, shared }, ["checkStatus"]);
  const status = (masked = false, at = now) => checkStatus(provider, true, masked, at);
  assert.equal(status(), ""); // The switch beside it says that they are off.
  set(provider.key, true);
  assert.match(status(), /first check/);
  const check = () => subscriptions.beginCheck(shared, set, "copilot", "private-host");
  const first = check();
  assert.match(status(), /Checking/);
  first({ at: now - 60_000 });
  assert.match(status(), /private-host · quota received 1 min ago/);
  const slow = check(), newer = check();
  slow({ at: now });
  assert.match(status(), /Checking.*last success 1 min ago/);
  newer(null);
  assert.match(status(), /No quota returned.*last success 1 min ago/);
  assert.match(status(), /retry/);
  assert.doesNotMatch(status(true), /private-host/);
  subscriptions.beginCheck(shared, set, "copilot");
  assert.match(status(), /This computer · Checking/);
  assert.match(status(false, now + 240_000), /interrupted/);
  assert.match(status(), /private-host · No quota returned/);
  const failed = [];
  checkStatus(provider, true, false, now, failed);
  assert.deepEqual(failed.map(line => line.split(" · ")[0]), ["private-host"]); // Not the one that still runs.
  set(provider.key, false);
  assert.doesNotMatch(status(), /success|received|Checking/);
});

test("a failed check names the program that a person installs and signs in to", () => {
  const state = {}, shared = key => state[key], set = (key, value) => { state[key] = value; };
  const { checkStatus } = functionsFrom(new URL("settings-subscriptions.js", import.meta.url),
    { ...subscriptions, shared }, ["checkStatus"]);
  const named = registry.ONLINE_QUOTAS.map(provider => {
    set(provider.key, true);
    subscriptions.beginCheck(shared, set, provider.id)(null);
    return checkStatus(provider, true, false, now).match(/Check that (.+) is installed/)?.[1];
  });
  assert.deepEqual(named.sort(), ["Antigravity CLI", "Claude Code", "Codex CLI", "Copilot CLI", "Mistral Vibe CLI"]);
});

test("linking shows the destination, warns about hidden rows and rechecks the cache before saving", () => {
  const other = { ...pi, account: "private-profile", at: now - 5000, fiveHour: claude.fiveHour };
  const target = quotaId(other);
  const data = { quotas: [pi, other], copilot: { at: now, cacheMachine: "private-host", cacheKey: "first" },
    online: [{ at: now, machine: null, pct: 12, resets }] };
  const state = { "agent-usage.limits": data, [COPILOT_QUOTA_NETWORK]: true, [HIDDEN_QUOTAS]: { [target]: true } };
  const actions = new Map(), labels = new Map(), rows = new Map(), page = {}, words = [];
  const node = new Proxy({}, { get: (_, method) => a => {
    if (method === "child" && typeof a === "string") words.push(a);
    return node;
  } });
  const el = () => node;
  const { subscriptionSettings } = functionsFrom(new URL("settings-subscriptions.js", import.meta.url),
    { ...mode, ...subscriptions, ...registry, C: shared(el), h_flex: el, v_flex: el, pathRow: el, toggle: el,
      section: (_t, title, detail) => { words.push(title, detail); return node; },
      caption: (_t, text) => { words.push(text); return node; },
      row: (_t, name, detail) => { rows.set(name, detail); return node; },
      button: (_t, id, label, action) => { actions.set(id, action); labels.set(id, label); return node; },
      shared: key => state[key], setShared: (key, value) => { state[key] = value; },
      home: () => "/demo", appHome: () => "/demo", app: () => null }, ["subscriptionSettings"]);
  const render = () => {
    actions.clear(); rows.clear(); words.length = 0;
    subscriptionSettings(page, {});
  };
  const click = key => { assert.ok(actions.has(key), key); actions.get(key)(events().cx); render(); };
  render();
  assert.match(words.join(" "), /statusLine command.*Custom statusline.*Only use Copy JSON/);
  assert.match(rows.get("3. Using multiple Pi profiles?"), /PI_HERDR_ACCOUNT.*overwrite/);
  assert.match(words.join(" "), /1–24 lowercase/);
  click("link-" + id);
  assert.equal(rows.has("Copilot"), false);
  assert.match(rows.get(subscriptions.subscriptionName(target)), /Hidden.*turn Show on/);
  assert.match(labels.get("confirm-" + target), /link and show/);
  assert.equal(state[HIDDEN_QUOTAS][target], true);
  click("confirm-" + target);
  assert.equal(state[HIDDEN_QUOTAS][target], undefined);
  assert.match(rows.get(subscriptions.subscriptionName(target)), /Includes Claude · Pi · example.*Show controls/);
  assert.doesNotMatch(rows.get(subscriptions.subscriptionName(target)), /Unlinked/);
  assert.match(rows.get(subscriptions.subscriptionName(target)), /Weekly from Claude · Pi · example, five-hour from Claude · Pi · private-profile/);
  assert.match(rows.get("Copilot"), /private-host/);
  click("link-cli:copilot:");
  assert.match(rows.get("Copilot"), /private-host/);
  data.copilot.cacheKey = "second";
  click("confirm-copilot");
  assert.equal(state[QUOTA_LINKS]["cli:copilot:"], undefined);
  state["names.hidden"] = true;
  render();
  assert.doesNotMatch([...rows].flat().join(" "), /private-host|example|private-profile/);
  data.quotas = []; data.online = [];
  render();
  assert.match(words.join(" "), /Additional sources.*press R.*No additional readings/);
});

test("no charts or forecast space with hidden or short-only limits, and one way back to Settings", () => {
  const state = { [HIDDEN_QUOTAS]: { claude: true } }, words = [], actions = {};
  const el = () => {
    let key;
    const node = new Proxy({}, { get: (_, method) => a => {
      if (method === "id") key = a;
      if (method === "child" && typeof a === "string") words.push(a);
      if (method === "on_click") actions[key] = a;
      return node;
    } });
    return node;
  };
  const mod = panel(state, { h_flex: el, v_flex: el, div: el });
  mod.snap = { at: now, weeks: { claude: reduce.weekView({ claude, rows: [] }, now) } };
  assert.equal(mod.reading().allHidden, true);
  assert.equal(mod.fit().chart, 0);
  assert.ok(mod.reading().rulers.every(r => !r.detail));
  mod.rulers({});
  assert.deepEqual(words, ["Limits hidden", "Manage subscriptions…"]);
  mod.openSettings = tab => { state.tab = tab; };
  actions["manage-subscriptions"]({}, events().cx);
  assert.equal(state.tab, "subscriptions");
  state[HIDDEN_QUOTAS] = {};
  assert.ok(mod.fit().chart > 0);
  mod.version++;
  mod.snap.weeks.claude = { none: true, fiveHour: claude.fiveHour };
  assert.equal(mod.reading().allHidden, false);
  assert.equal(mod.reading().rulers.length, 1);
  assert.equal(mod.fit().chart, 0);
  assert.ok(mod.reading().rulers.every(r => !r.detail));
});

test("Agy keeps separate live windows and timestamps when another machine has only a partial reading", () => {
  const data = (machine, agy) => ({ machine, doc: { rows: [], limits: { agy: { gemini: { label: "Agy Gemini", ...agy } } } } });
  const a = data("one", { at: now - 10_000, week: { pct: 12, resets }, fiveHour: { pct: 9, resets: now - 1 } });
  const b = data("two", { at: now - 5000, fiveHour: { pct: 77, resets: now + HOUR_MS } });
  const expired = data(null, { at: now, week: { pct: 100, resets: now - 50 }, fiveHour: { pct: 100, resets: now - 20 } });
  for (const docs of [[a, b, expired], [expired, b, a]]) {
    const merged = reduce.prepare(docs, now);
    const w = reduce.weekView({ rows: [], agy: merged.agy.gemini }, now, "agy");
    assert.deepEqual([w.pct, w.at, w.weekMachine], [12, now - 10_000, "one"]);
    assert.deepEqual([w.fiveHour.pct, w.shortAt, w.shortMachine], [77, now - 5000, "two"]);
    const newer = data(null, { at: now, week: { pct: 31, resets }, fiveHour: { pct: 5, resets: now + HOUR_MS } });
    const updated = reduce.prepare([...docs, newer], now).agy.gemini;
    assert.deepEqual([updated.week.pct, updated.fiveHour.pct, updated.at, updated.shortAt], [31, 5, now, now]);
  }
});

test("duplicate Codex five-hour slots choose the live slot in Settings, widget and both dashboard paths", () => {
  const live = { pct: 41, resets: now + HOUR_MS, windowMinutes: 300 };
  const old = { ...live, pct: 100, resets: now - 10 };
  for (const [primary, secondary] of [[old, live], [live, old]]) {
    const codex = { at: now, primary, secondary };
    const shorts = [primary, secondary].map(x => ({ ...x, windowMs: 300 * 60_000 }));
    const [row] = subscriptions.pollReadings(null, { shorts }, now, null, null, [], {}, []);
    assert.equal(row.fiveHour.pct, 41);
    assert.equal(limits.widgetRows(null, { shorts }, now)[0].pct, 41);
    const data = { rows: [], codex };
    const q = { ...pi, provider: "codex" };
    const links = { [quotaId(q)]: "codex" };
    assert.equal(reduce.importedViews(data, [q], { links }, now).codex.fiveHour.pct, 41);
    const mod = panel({});
    mod.snap = { at: now, codex, weeks: { codex: reduce.weekView(data, now, "codex") } };
    assert.deepEqual(Array.from(mod.reading().rulers, r => r.block.pct), [41]);
  }
});

test("narrow chart controls expose focus, names, and wrap in both directions", () => {
  const controls = new Map();
  const el = () => {
    const props = {};
    const node = new Proxy({}, { get: (_, method) => arg => {
      if (method === "id") controls.set(arg, props);
      props[method] = arg;
      return node;
    } });
    return node;
  };
  const mod = panel({}, { h_flex: el, div: el, agentIcon: el });
  mod.dims = { width: 250 };
  mod.weekly = () => ["claude", "codex", "agy"];
  mod.focused = () => mod.focus ?? "claude";
  mod.reading = () => ({ weeks: {} });
  for (const [n, label, expected] of [[-1, "Previous chart", "agy"], [1, "Next chart", "claude"]]) {
    mod.switcher({});
    const props = controls.get("usage-chart-" + n);
    assert.equal(props.tab_index, 0);
    assert.equal(props.accessibility_label, label);
    assert.equal(props.tooltip, label);
    assert.equal(typeof props.focus, "function");
    props.on_click({}, events().cx);
    assert.equal(mod.focus, expected);
  }
});

test("settings schedule one redraw per pending check deadline and ignore superseded wakeups", async () => {
  const checks = [{ id: "copilot", host: null, started: now - 10_000 }];
  const { scheduleCheckDeadline } = functionsFrom(new URL("settings-subscriptions.js", import.meta.url),
    { ...subscriptions, shared: () => checks }, ["scheduleCheckDeadline"]);
  const view = {}, pending = [], waits = [];
  let updates = 0;
  const cx = { spawn: fn => waits.push(fn({ sleep: ms => new Promise(resolve => pending.push({ ms, resolve })),
    notify: () => updates++ })) };
  const schedule = at => scheduleCheckDeadline(view, cx, at);
  schedule(now);
  schedule(now);
  assert.deepEqual(pending.map(x => x.ms), [140_000]);
  checks.push({ id: "agy", started: now - 100_000 });
  schedule(now);
  assert.equal(pending[1].ms, 50_000);
  pending[1].resolve();
  await waits[1];
  assert.equal(updates, 1);
  checks[0].ok = true;
  schedule(now + 50_000);
  pending[0].resolve();
  await waits[0];
  assert.equal(updates, 1);
  assert.equal(pending.length, 2);
});

test("Vibe shows both periods in Simple mode and the more urgent one in the sidebar", () => {
  const reading = { at: now, pct: 30, start: now - 2 * WEEK_MS, resets: now + 2 * WEEK_MS,
    week: { pct: 100, resets } };
  const rows = (fn, at = now, hidden = {}) => fn(null, null, at, null, null, [], { mistralOnline: true, hidden }, [], reading);
  const compact = rows(limits.limitRows);
  assert.deepEqual(compact.map(r => [r.weekly, !!r.month, r.pct, r.resets]),
    [[true, false, 100, resets], [false, true, 30, reading.resets]]);
  assert.equal(rows(limits.widgetRows)[0].level, "out");
  assert.equal(rows(limits.widgetRows, resets)[0].pct, 30);
  assert.deepEqual(rows(limits.limitRows, now, { mistral: true }), []);
  reading.week.pct = 0;
  reading.pct = 100;
  assert.equal(rows(limits.widgetRows)[0].month, true);
});

test("when both Vibe limits are exhausted the sidebar shows the later reset", () => {
  const early = now + HOUR_MS, late = now + 3 * 24 * HOUR_MS;
  for (const [week, month] of [[early, late], [late, early]]) {
    const reading = { at: now, pct: 100, start: month - 30 * 24 * HOUR_MS, resets: month,
      week: { pct: 100, resets: week } };
    const rows = fn => fn(null, null, now, null, null, [], { mistralOnline: true }, [], reading);
    const [shown] = rows(limits.widgetRows);
    assert.equal(shown.weekly, week === late);
    assert.equal(shown.words, `dry until ${limits.stamp(late)}`);
    assert.deepEqual(rows(limits.limitRows).map(r => r.resets), [week, month]);
  }
});

test("the dashboard follows newer Vibe polls until a fresher scan or an opt-out", async () => {
  const state = { [registry.MISTRAL_QUOTA_NETWORK]: true };
  const month = { pct: 18, start: resets - 30 * 24 * HOUR_MS, resets };
  const mistral = { at: now - 1000, month, week: { pct: 100, resets: now + HOUR_MS } };
  const mod = panel(state, { exec: async () => ({ code: 0, stdout: JSON.stringify({ rows: [], limits: { mistral } }) }) });
  const { cx, settle } = events();
  await mod.collect(cx);
  assert.equal(mod.reading().weeks.mistral.pct, 18);
  assert.deepEqual(Array.from(mod.reading().rulers, r => [r.name, r.block.pct]),
    [["Mistral week", 100], ["Mistral month", 18]]);
  assert.match(mod.reading().rulers[0].detail, /^Resets in /);
  assert.match(mod.reading().rulers[1].detail, /Using /);
  assert.equal(mod.reading().expires, now + HOUR_MS);
  let snapshot;
  const { publishLimits } = functionsFrom(new URL("glance.js", import.meta.url), {
    QUOTA_AGENTS: registry.QUOTA_AGENTS, WEEK_MS, shared: () => undefined, setShared: (_, value) => { snapshot = value; }
  }, ["publishLimits"]);
  publishLimits(mod.snap);
  assert.equal(snapshot.mistral.pct, 18);
  assert.deepEqual({ ...snapshot.mistral.week }, mistral.week);
  state[HIDDEN_QUOTAS] = { mistral: true };
  assert.equal(mod.reading().rulers.length, 0);
  state[HIDDEN_QUOTAS] = {};
  mod.shapes.set("old", {});
  state[subscriptions.POLL_SOURCES] = { mistral: { ...month, at: now, pct: 95, week: { pct: 42, resets } } };
  mod.followOnline(cx);
  await settle();
  assert.equal(mod.reading().weeks.mistral.pct, 95);
  assert.equal(mod.reading().rulers[0].block.pct, 42);
  delete mistral.week;
  assert.equal(mod.shapes.size, 0);
  mistral.at = now + 1000;
  mistral.month.pct = 97;
  await mod.collect(cx);
  mod.followOnline(cx);
  await settle();
  assert.equal(mod.reading().weeks.mistral.pct, 97);
  assert.equal(mod.reading().rulers.length, 1);
  state[registry.MISTRAL_QUOTA_NETWORK] = false;
  assert.equal(mod.reading().weeks.mistral, undefined);
});

test("Fable has a separate weekly limit and visibility without claiming Claude's projects", async () => {
  const state = { [registry.CLAUDE_QUOTA_NETWORK]: true };
  const cli = { at: now, week: { pct: 42, resets }, fable: { pct: 73, resets } };
  let native = claude;
  const mod = panel(state, {
    exec: async (_cmd, args) => ({ code: 0, stdout: JSON.stringify({
      rows: [], limits: { claude: native, claudeOnline: args.includes("--claude-quota-network") ? cli : null },
    }) }),
  });
  await mod.collect(events().cx);
  assert.equal(mod.failed, null);
  const fable = mod.weekly().find(id => subscriptions.subscriptionName(id) === "Fable");
  assert.ok(fable);
  assert.equal(mod.reading().weeks[fable].pct, 73);
  assert.equal(mod.reading().weeks[fable].split, undefined);
  assert.equal(mod.reading().weeks.claude.pct, 38);
  state[HIDDEN_QUOTAS] = { [fable]: true };
  assert.deepEqual(Array.from(mod.weekly()), ["claude"]);
  state[HIDDEN_QUOTAS] = {};
  native = null;
  await mod.collect(events().cx);
  assert.equal(mod.reading().weeks.claude.pct, 42);
  assert.equal(mod.reading().weeks[fable].pct, 73);
  state[registry.CLAUDE_QUOTA_NETWORK] = false;
  assert.deepEqual(Array.from(mod.weekly()), []);
});

test("Fable follows the latest check per host and keeps remote names private", () => {
  const state = { [registry.CLAUDE_QUOTA_NETWORK]: true };
  const get = k => state[k], set = (k, v) => { state[k] = v; };
  const check = host => subscriptions.beginClaudeCheck(get, set, host);
  const rows = () => limits.limitRows(null, null, now, null, null, [], quotaPrefs(get));
  const reading = pct => ({ at: now, fable: { pct, resets } });
  const late = check("workstation");
  check("workstation")(reading(12));
  check()(reading(0));
  late(reading(95));
  assert.deepEqual(rows().map(r => r.pct), [0, 12]);
  state["names.hidden"] = true;
  assert.doesNotMatch(rows()[1].label, /workstation/);
  check("workstation")(null);
  assert.equal(rows()[1].pct, 12);
  check("workstation")({ at: now, week: { pct: 35, resets } });
  assert.deepEqual(rows().map(r => r.pct), [0]);
  const revoked = check();
  state[registry.CLAUDE_QUOTA_NETWORK] = false;
  revoked(reading(90));
  assert.deepEqual(rows(), []);
  state[registry.CLAUDE_QUOTA_NETWORK] = true;
  assert.equal(rows()[0].pct, 0);
});

test("an unreadable Claude limit keeps its last reading and age while the other one updates", () => {
  const state = { [registry.CLAUDE_QUOTA_NETWORK]: true };
  const get = k => state[k], set = (k, v) => { state[k] = v; };
  const check = reading => subscriptions.beginClaudeCheck(get, set)(reading);
  const shown = () => quotaPrefs(get).claudeSources.map(q => [q.at, q.week.pct]);
  check({ at: now, week: { pct: 20, resets }, fable: { pct: 60, resets } });
  check({ at: now + 1, week: { pct: 21, resets }, fable: null });
  check({ at: now + 2, week: { pct: 22, resets }, fable: null });
  assert.deepEqual(shown(), [[now + 2, 22], [now, 60]]);
  check({ at: now + 3, week: null, fable: { pct: 61, resets } });
  assert.deepEqual(shown(), [[now + 2, 22], [now + 3, 61]]);
  check({ at: now + 4, week: { pct: 23, resets } });
  assert.deepEqual(shown(), [[now + 4, 23]]);
  check({ at: now + 5, week: { pct: 24, resets }, fable: null });
  assert.deepEqual(shown(), [[now + 5, 24]]);
  check({ at: now + 6, week: { pct: 25, resets }, fable: { pct: 62, resets } });
  check({ at: now + 7, week: null });
  assert.deepEqual(shown(), [[now + 6, 25]]);
  check({ at: now + 8 });
  assert.deepEqual(shown(), []);
});

test("hidden Claude CLI readings are listed only when hidden rows are asked for", () => {
  const state = { [registry.CLAUDE_QUOTA_NETWORK]: true };
  const get = k => state[k], set = (k, v) => { state[k] = v; };
  subscriptions.beginClaudeCheck(get, set)({ at: now, week: { pct: 42, resets }, fable: { pct: 73, resets } });
  const ids = quotaPrefs(get).claudeSources.map(q => q.id);
  state[HIDDEN_QUOTAS] = Object.fromEntries(ids.map(id => [id, true]));
  const listed = (more, own = null) => subscriptions.pollReadings(own, null, now, null, null, [], { ...quotaPrefs(get), ...more }, [])
    .map(r => [r.id, r.week.pct]);
  assert.deepEqual(listed({}), []);
  assert.deepEqual(listed({ showHidden: true }), [[ids[0], 42], [ids[1], 73]]);
  // The statusline's own reading still wins over the CLI's account week.
  assert.deepEqual(listed({ showHidden: true }, { at: now, pct: 38, resets }), [["claude", 38], [ids[1], 73]]);
});

test("Codex CLI reads each machine separately and replaces stale session windows only after linking", async () => {
  const local = { provider: "codex", source: "CLI", key: "login", at: now, week: { pct: 21, resets },
    fiveHour: { pct: 29, resets: now + HOUR_MS } };
  const native = { at: now - 48 * HOUR_MS, week: { pct: 11, resets },
    primary: { windowMinutes: 300, pct: 80, resets: now - HOUR_MS } };
  const state = { [registry.CODEX_QUOTA_NETWORK]: true };
  const response = limits => ({ code: 0, stdout: JSON.stringify({ rows: [], limits }) });
  const calls = [];
  const mod = panel(state, {
    machines: () => [{ name: "workstation", layout: "ready" }],
    exec: async (_cmd, args) => { calls.push(args.slice(1)); return response({ codex: native, codexOnline: local }); },
    readTextFile: async () => "collector",
    runRemote: async (_exec, _machine, _text, flags) => {
      calls.push(flags);
      return response({ codexOnline: { ...local, week: { pct: 90, resets } } });
    },
  });
  const localId = quotaId(local), remoteId = quotaId({ ...local, machine: "workstation" });
  await mod.collect(events().cx);
  assert.equal(mod.failed, null);
  assert.deepEqual(calls.map(a => Array.from(a)), [["--codex-quota-network", "--omp-quotas"], ["--codex-quota-network", "--no-quotas"]]);
  assert.equal(mod.reading().weeks.codex.pct, 11);
  assert.equal(mod.reading().weeks[localId].pct, 21);
  assert.equal(mod.reading().weeks[remoteId].pct, 90);
  assert.doesNotMatch(subscriptions.subscriptionName(remoteId, true), /workstation|login/);
  state[QUOTA_LINKS] = { [localId]: "codex" };
  await mod.collect(events().cx);
  assert.equal(mod.failed, null);
  const codex = mod.reading().weeks.codex;
  assert.equal(codex.pct, 21);
  assert.equal(codex.fiveHour.pct, 29);
  assert.equal(codex.tok, 0);
  assert.equal(mod.reading().weeks[remoteId].pct, 90);
  assert.equal(mod.reading().weeks[localId], undefined);
  assert.equal(mod.snap.weeks.codex.pct, 11);
  const restored = panel(state, { home: () => "/fixture", readTextFile: async () => JSON.stringify(mod.snap) });
  await restored.restore(events().cx);
  assert.equal(restored.reading().weeks.codex.pct, 21);
  const poll = subscriptions.beginCodexCheck(k => state[k], (k, v) => { state[k] = v; });
  poll({ codexOnline: { ...local, at: now + 100, week: { pct: 22, resets } } });
  const { cx, settle } = events();
  restored.followOnline(cx);
  await settle();
  assert.equal(restored.reading().weeks.codex.pct, 22);
  state[registry.CODEX_QUOTA_NETWORK] = false;
  assert.equal(mod.reading().weeks.codex.pct, 11);
  assert.equal(mod.reading().weeks[remoteId], undefined);
});

test("Codex keeps window ages on partial replies, rejects late and revoked checks and isolates login changes", () => {
  const state = { [registry.CODEX_QUOTA_NETWORK]: true };
  const get = k => state[k], set = (k, v) => { state[k] = v; };
  const start = () => subscriptions.beginCodexCheck(get, set);
  const first = { provider: "codex", source: "CLI", key: "first", at: now - 1000, week: { pct: 11, resets } };
  const second = { ...first, at: now, week: undefined, fiveHour: { pct: 0, resets: now + HOUR_MS } };
  const read = () => quotaPrefs(get).codexSources[0];
  const late = start();
  start()({ codexOnline: first });
  start()({ codexOnline: second });
  late({ codexOnline: { ...first, key: "obsolete" } });
  start()(null);
  assert.equal(read().at, first.at);
  assert.equal(read().shortAt, now);
  assert.equal(read().fiveHour.pct, 0);
  assert.equal(read().week.pct, 11);
  const old = quotaId(read());
  state[QUOTA_LINKS] = { [old]: "codex" };
  start()({ codexOnline: { ...first, key: "next" } });
  assert.equal(read().fiveHour, undefined);
  assert.notEqual(quotaId(read()), old);
  assert.deepEqual(subscriptions.linkTargets({ ...first, key: null }, [], {}), []);
  start()({ codexSignedOut: true });
  assert.equal(read(), undefined);
  const revoked = start();
  state["agent-usage.codex"] = false;
  revoked({ codexOnline: first });
  state["agent-usage.codex"] = true;
  assert.equal(read(), undefined);
});

test("restored CLI forecasts use the current view time while native forecasts stay at the snapshot", () => {
  const at = now - 4 * HOUR_MS;
  const fiveHour = { pct: 20, resets: now + 5 * HOUR_MS };
  const cli = { provider: "codex", source: "CLI", key: "login", at: now, fiveHour };
  const state = { [registry.CODEX_QUOTA_NETWORK]: true, [subscriptions.CODEX_SOURCES]: [cli] };
  const mod = panel(state, { Date: class extends Date { static now() { return now; } } });
  mod.snap = { at, weeks: { claude: { none: true, fiveHour } } };
  for (const week of [undefined, { pct: 30, resets }]) {
    cli.week = week;
    mod.buildOnlineViews(mod.snap, quotaPrefs(k => state[k]));
    const { rulers } = mod.reading();
    const short = rulers.find(r => r.agent === quotaId(cli) && !r.week);
    assert.equal(short.block.pace.runsOutAt, now + 2 * HOUR_MS);
    assert.equal(short.forecastAt, now);
    assert.equal(rulers.find(r => r.agent === "claude").block.pace.runsOutAt, at + 2 * HOUR_MS);
    if (week) assert.deepEqual(rulers.find(r => r.week).block, limits.limitBlock(30, resets, WEEK_MS, now));
  }
});

test("a native week linked to a live CLI short window keeps the chart and forecast on snapshot time", () => {
  const at = now - 4 * HOUR_MS;
  const cli = { provider: "codex", source: "CLI", key: "login", at: now,
    fiveHour: { pct: 20, resets: now + 5 * HOUR_MS } };
  const state = { [registry.CODEX_QUOTA_NETWORK]: true, [subscriptions.CODEX_SOURCES]: [cli],
    [QUOTA_LINKS]: { [quotaId(cli)]: "codex" } };
  const mod = panel(state, { Date: class extends Date { static now() { return now; } } });
  mod.snap = { at, codex: { at }, weeks: { codex: { at, end: resets, pct: 30 } } };
  mod.buildOnlineViews(mod.snap, quotaPrefs(k => state[k]));
  const [week, short] = mod.reading().rulers;
  assert.equal(week.view.now, at);
  assert.equal(week.forecastAt, at);
  assert.deepEqual(week.view.pace, week.block.pace);
  assert.equal(short.forecastAt, now);
  assert.equal(short.block.pace.runsOutAt, now + 2 * HOUR_MS);
});

test("a linked Copilot reading keeps the cache entry's trail and the CLI's projects", () => {
  const start = resets - 30 * 24 * HOUR_MS;
  const month = { pct: 30, resets, start, trail: [[now - 48 * HOUR_MS, 12]], restarts: [], samples: [] };
  const cache = { cacheKey: "test", at: now - 2 * HOUR_MS, tb: true, entitlement: 1000, month };
  const cli = { at: now - 60_000, pct: 34, resets, start, entitlement: 1000 };
  const cliKey = subscriptions.cliId(cli);
  const opts = { copilotOnline: true, links: { [cliKey]: subscriptions.copilotTarget(cache) } };
  const rows = [{ a: "copilot", t: now - 3 * HOUR_MS, p: "site", T: 500, cost: 0, est: 0, pr: 40 }];
  const view = reduce.onlineViews(cache, [cli], opts, now, { rows, credits: true }).copilot;
  assert.deepEqual([view.pct, view.source, view.split, view.credits, view.tb], [34, "CLI", true, true, true]);
  assert.deepEqual(view.readings, [[now - 48 * HOUR_MS, 12], [cache.at, 30], [cli.at, 34]]);
  assert.deepEqual(view.pts, [["site", 34]]);
  assert.equal(view.pr, 40);
  // A reading three points or more under the cache's, read within ten minutes of it, is held.
  const early = { ...cli, at: cache.at + 60_000, pct: 4 };
  const held = reduce.onlineViews(cache, [early], opts, now, { rows }).copilot;
  assert.deepEqual([held.pct, held.source, held.at], [30, "Cache", cache.at]);
  assert.equal(limits.widgetRows(null, null, now, { ...month, at: cache.at, cacheKey: cache.cacheKey }, null, [], opts, [early])[0].pct, 30);
  // A caller without the rows, and a CLI that is not linked, get no split.
  const bare = reduce.onlineViews(cache, [cli], opts, now).copilot;
  assert.deepEqual([bare.pct, bare.split, bare.pts], [34, undefined, []]);
  const separate = reduce.onlineViews(cache, [cli], { copilotOnline: true }, now, { rows });
  assert.deepEqual([separate.copilot, separate[cliKey].split, separate[cliKey].pts], [undefined, undefined, []]);
});

test("a linked Codex reading is drawn with its projects, also from a restored snapshot before the first scan", async () => {
  const hour = new Date(now - 2 * HOUR_MS);
  const rows = [{ agent: "codex", project: "/code/app", d: reduce.dayString(hour.getTime()), h: hour.getHours(), model: "gpt-5.4",
    in: 100, out: 50, cost: 2, est: true, n: 1 }];
  const native = { at: now - 3 * HOUR_MS, week: { pct: 11, resets, trail: [[now - 30 * HOUR_MS, 6]] } };
  const local = { provider: "codex", source: "CLI", key: "login", at: now, week: { pct: 21, resets } };
  const state = { [registry.CODEX_QUOTA_NETWORK]: true, [QUOTA_LINKS]: { [quotaId(local)]: "codex" } };
  const words = [];
  const el = () => {
    const node = new Proxy({}, { get: (_, method) => a => {
      if (method === "child" && typeof a === "string") words.push(a);
      return node;
    } });
    return node;
  };
  const host = { h_flex: el, v_flex: el, div: el };
  const mod = panel(state, { ...host, exec: async () => ({ code: 0, stdout: JSON.stringify({ rows, limits: { codex: native, codexOnline: local } }) }) });
  await mod.collect(events().cx);
  assert.equal(mod.failed, null);
  const key = Object.keys(mod.snap.projects)[0];
  const check = view => {
    assert.deepEqual([view.pct, view.source, view.split, view.tok, view.cost], [21, "CLI", true, 150, 2]);
    assert.deepEqual(view.pts, [[key, 21]]);
    assert.deepEqual(view.readings, [[now - 30 * HOUR_MS, 6], [native.at, 11], [now, 21]]);
  };
  check(mod.reading().weeks.codex);
  // The snapshot stays offline for Codex: its own reading, and the rows that split a linked one.
  assert.equal(mod.snap.weeks.codex.pct, 11);
  assert.deepEqual(mod.snap.codexRows.keys, [key]);
  mod.side({}, "codex", 1);
  assert.ok(words.includes("Burning now") && !words.some(x => x.includes("No project breakdown")));
  const stored = JSON.stringify(mod.snap);
  const restored = panel(state, { ...host, home: () => "/fixture", readTextFile: async () => stored });
  await restored.restore(events().cx);
  check(restored.reading().weeks.codex);
  // A snapshot from before the rows were kept shows the reading without them, until the scan.
  const older = panel(state, { home: () => "/fixture", readTextFile: async () => JSON.stringify({ ...mod.snap, codexRows: undefined }) });
  await older.restore(events().cx);
  assert.deepEqual([older.reading().weeks.codex.pct, older.reading().weeks.codex.pts], [21, []]);
  // Unlinked, the online reading is a row of its own with no projects.
  state[QUOTA_LINKS] = {};
  await mod.collect(events().cx);
  assert.equal(mod.snap.codexRows, undefined);
  const alone = mod.reading().weeks[quotaId(local)];
  assert.deepEqual([alone.pct, alone.split, alone.pts], [21, undefined, []]);
  words.length = 0;
  mod.side({}, quotaId(local), 1);
  assert.ok(words.some(x => x.includes("No project breakdown")));
});

test("the rows kept for a linked chart are the window's, summed by hour and project", () => {
  const rows = [
    { a: "codex", t: now - 12 * HOUR_MS, p: "one", T: 300, cost: 1.5, est: 1.5 },
    { a: "codex", t: now - 12 * HOUR_MS, p: "one", T: 100, cost: 0.5, est: 0.5 },
    { a: "codex", t: now - 2 * HOUR_MS, p: "two", T: 100, cost: 1, est: 1 },
    { a: "claude", t: now - 2 * HOUR_MS, p: "two", T: 900, cost: 9, est: 0 },
    { a: "codex", t: now - 9 * 24 * HOUR_MS, p: "old", T: 5, cost: 5, est: 5 },
    { a: "codex", t: null, day: now - 24 * HOUR_MS, p: "daily", T: 5, cost: 5, est: 5 },
  ];
  const digest = reduce.windowDigest(rows, "codex", now);
  assert.deepEqual(digest, { keys: ["one", "two"], cells: [[now - 12 * HOUR_MS, 0, 2, 400, 2], [now - 2 * HOUR_MS, 1, 1, 100, 1]] });
  const native = { at: now - HOUR_MS, week: { pct: 30, resets } };
  const cli = { provider: "codex", source: "CLI", key: "login", at: now, week: { pct: 40, resets } };
  const view = from => reduce.importedViews({ rows: from, codex: native }, [cli], { links: { [quotaId(cli)]: "codex" } }, now).codex;
  assert.deepEqual(view(reduce.digestRows(JSON.parse(JSON.stringify(digest)), "codex")), view(rows));
  assert.deepEqual(view(rows).pts, [["one", 26.67], ["two", 13.33]]);
  // Costs under a cent keep their order: rounded away, the restored week would go by tokens.
  const cheap = [{ a: "codex", t: now - 3 * HOUR_MS, p: "many", T: 4000, cost: 0.00004, est: 0.00004 },
    { a: "codex", t: now - 2 * HOUR_MS, p: "few", T: 24, cost: 0.000048, est: 0.000048 }];
  const kept = reduce.digestRows(JSON.parse(JSON.stringify(reduce.windowDigest(cheap, "codex", now))), "codex");
  assert.deepEqual(view(kept).pts.map(x => x[0]), ["few", "many"]);
  assert.deepEqual(view(kept).pts, view(cheap).pts);
  assert.deepEqual(reduce.digestRows(undefined, "codex"), []);
  assert.deepEqual(reduce.digestRows({ keys: ["one"], cells: [[now, 3, 1, 1, 1], "x", [null, 0, 1, 1, 1]] }, "codex"), []);
});

test("schedule changes update a restored chart and ruler without replacing the snapshot", () => {
  const at = new Date(2026, 0, 6, 13).getTime(), end = new Date(2026, 0, 12).getTime();
  const state = {}, mod = panel(state, { chartForecast, Date: class extends Date { static now() { return at; } } });
  const w = reduce.weekView({ rows: [], claude: { at, week: { pct: 25, resets: end } } }, at);
  mod.snap = { weeks: { claude: w }, at };
  const original = mod.reading().weeks.claude;
  state["agent-usage.forecastSchedule"] = Array.from({ length: 7 }, (_, i) => i < 5 ? [[540, 720], [840, 1080]] : []);
  const { weeks, rulers } = mod.reading();
  assert.notEqual(weeks.claude.pace.projected, original.pace.projected);
  assert.equal(weeks.claude.pace.projected, rulers[0].block.pace.projected);
  assert.equal(weeks.claude.projection[1][1], 25);
  assert.equal(weeks.claude.projection.at(-1)[1], weeks.claude.pace.projected);
  assert.equal(weeks.claude.tops, original.tops);
  delete state["agent-usage.forecastSchedule"];
  assert.equal(mod.reading().weeks.claude, original);
});

test("an early imported reading stays in history without extending the forecast window", () => {
  const at = new Date(2026, 0, 5, 8).getTime();
  const start = at + 5 * 60_000, resets = start + WEEK_MS;
  const file = { ...pi, at, week: { pct: 14.28, resets } };
  const imports = reduce.importedViews({ rows: [] }, [file], {}, at);
  const w = imports[quotaId(file)];
  assert.ok(w.start < at);
  assert.deepEqual(w.readings, [[at, 14.28]]);
  const ruler = limits.limitBlock(14.28, resets, WEEK_MS, at);
  assert.equal(ruler.pace.runsOutAt, null);
  assert.deepEqual(w.pace, ruler.pace);
  assert.deepEqual(w.even.slice(0, 2), [[w.start, 0], [start, 0]]);
  assert.deepEqual(w.projection.slice(0, 2), [[at, 14.28], [start, 14.28]]);
  assert.equal(w.projection.at(-1)[0], resets);

  // Restored views may have saved the old, extended forecast.
  const state = {};
  const mod = panel(state, { chartForecast, Date: class extends Date { static now() { return at; } } });
  mod.snap = { at, imports: { [w.agent]: { ...w, windowStart: undefined, pace: null } } };
  assert.deepEqual(mod.reading().weeks[w.agent].pace, ruler.pace);
  state["agent-usage.forecastSchedule"] = Array(7).fill([[0, 1440]]);
  const custom = mod.reading();
  assert.deepEqual(custom.weeks[w.agent].pace, custom.rulers[0].block.pace);
  assert.deepEqual(custom.weeks[w.agent].even.slice(0, 2), [[w.start, 0], [start, 0]]);
});

test("a monthly chart and its ruler agree when an online reading precedes the month", () => {
  const start = new Date(2026, 0, 1, 8, 5).getTime(), at = start - 60_000;
  const month = { start, resets: new Date(2026, 1, 1, 8, 5).getTime(), pct: 2 };
  const w = reduce.weekView({ rows: [], copilot: { source: "CLI", at, month } }, at, "copilot");
  const mod = panel({}, { Date: class extends Date { static now() { return at; } } });
  mod.snap = { at, weeks: { copilot: w } };
  const b = mod.reading().rulers[0].block;
  assert.equal(b.start, start);
  assert.deepEqual(w.pace, b.pace);
});

test("a pre-grouping Agy snapshot never becomes a group, as the old or the new reading", () => {
  const now = Date.parse("2026-12-21T12:00:00Z");
  const old = { at: now - 1000, week: { pct: 50, resets: now + 9e8 }, fiveHour: { pct: 10, resets: now + 9e6 } };
  const gemini = { gemini: { label: "Agy Gemini", at: now, week: { pct: 5, resets: now + 9e8 }, fiveHour: null } };
  assert.deepEqual(Object.keys(subscriptions.mergeAgy({}, old, now)), []);
  assert.deepEqual(Object.keys(subscriptions.mergeAgy(old, gemini, now)), ["gemini"]);
  // A group that Agy happens to name like a legacy window is still a group.
  const week = { week: { ...gemini.gemini, label: "Agy week" } };
  assert.deepEqual(Object.keys(subscriptions.mergeAgy(gemini, week, now)).sort(), ["gemini", "week"]);
  assert.deepEqual(Object.keys(subscriptions.mergeAgy(week, gemini, now)).sort(), ["gemini", "week"]);
});

// Account digests are made up: any 64 lowercase hex characters.
const acct = n => String(n).repeat(64);

test("two Claude plans on one account ID: each reading joins its own plan's row, and one that names no plan joins only when there is no choice", () => {
  const { sourceGroups } = subscriptions;
  const team = { ...pi, source: "omp", account: "team", acct: acct(1), plan: acct(2), week: { pct: 80, resets } };
  const own = { ...team, account: "own", plan: acct(3), week: { pct: 10, resets } };
  const untold = { ...pi, source: "app", account: "untold", acct: acct(1) };
  const how = (native, quotas, prefs) => quotas.map(q => { const g = sourceGroups({ claude: native }, quotas, prefs).get(quotaId(q)); return [g.id, g.how]; });
  const native = plan => ({ ...claude, acct: acct(1), ...(plan && { plan }) });
  const alone = q => [quotaId(q), null];
  // Claude Code on the Team seat: omp's Team source joins, the other plan is a row of its own.
  assert.deepEqual(how(native(acct(2)), [team, own]), [["claude", "auto"], alone(own)]);
  assert.deepEqual(how(native(acct(3)), [team, own]), [alone(team), ["claude", "auto"]]);
  // One plan in omp and the other in Claude Code: two rows.
  assert.deepEqual(how(native(acct(3)), [team]), [alone(team)]);
  const rows = subscriptionReadings({ claude: native(acct(3)) }, [team], {}, now);
  assert.deepEqual(rows.map(r => r.id), ["claude", quotaId(team)]);
  // A reading that names no plan is the account's one known plan, and nobody's with two.
  assert.deepEqual(how(native(), [team]), [["claude", "auto"]]);
  assert.deepEqual(how(native(), [team, own]), [alone(team), alone(own)]);
  assert.deepEqual(how(native(acct(2)), [untold]), [["claude", "auto"]]);
  assert.deepEqual(how(native(acct(2)), [untold, own]), [alone(untold), alone(own)]);
  // omp signed in to both leaves the account out (one may have no reading yet): the plan is enough
  // for a row that names it, and a row that doesn't takes neither.
  const both = [team, own].map(({ acct: _, ...q }) => q);
  assert.deepEqual(how(native(acct(3)), both), [alone(team), ["claude", "auto"]]);
  assert.deepEqual(how(native(acct(3)), [both[0]]), [alone(team)]);
  assert.deepEqual(how(native(), [both[1]]), [alone(own)]);
  assert.deepEqual(how(null, [both[1]]), [alone(own)]);
  // The owner's word still wins.
  assert.deepEqual(how(native(acct(3)), [team], { links: { [quotaId(team)]: "claude" } }), [["claude", "link"]]);
  // No Claude Code reading: two plans never share the built-in row, two sources of one plan do.
  assert.deepEqual(how(null, [team, own]), [alone(team), alone(own)]);
  assert.deepEqual(how(null, [team, { ...team, source: "app" }]), [["claude", "auto"], ["claude", "auto"]]);
});

test("Settings takes the sidebar's Claude reading as it is; a poll without one leaves the collected row", () => {
  const collected = { at: now - 1000, pct: 38, resets, acct: acct(1), plan: acct(2) };
  const from = poll => subscriptions.settingsSources(key => ({ "agent-usage.limits": { at: now - 500, claude: collected }, [POLL]: poll })[key]).claude;
  const POLL = subscriptions.POLL_SOURCES;
  const polled = { at: now, pct: 5, resets, acct: acct(1), plan: acct(3) };
  assert.equal(from({ claudeAt: now, claude: polled }), polled);
  assert.equal(from({ claudeAt: now - 1000, claude: polled }), collected);
  assert.equal(from({ claudeAt: now, claude: null }), collected);
});

test("a source of the built-in row's account joins it exactly as a link does; other accounts stay apart", () => {
  const own = { ...claude, acct: acct(1) }, same = { ...pi, acct: acct(1) };
  const auto = subscriptionReadings({ claude: own }, [same], {}, now, true);
  assert.deepEqual(auto.map(x => x.id), ["claude"]);
  assert.deepEqual(auto, subscriptionReadings({ claude }, [pi], prefs, now, true));
  const rows = [{ a: "claude", t: now - HOUR_MS, p: "project", T: 200, cost: 50, est: 0 }];
  assert.deepEqual(reduce.importedViews({ claude: own, rows }, [same], {}, now).claude,
    reduce.importedViews({ claude, rows }, [pi], prefs, now).claude);
  // Another account, or a built-in row that names none, never merges.
  for (const native of [{ ...claude, acct: acct(2) }, claude]) {
    assert.deepEqual(subscriptionReadings({ claude: native }, [same], {}, now).map(x => x.id), ["claude", id]);
  }
  // Codex: an online CLI reading of the session account is the built-in row's, also in the widget.
  const minute = 60_000;
  const week = { pct: 38, resets, at: now - 30 * minute, windowMs: WEEK_MS };
  const cli = { provider: "codex", source: "CLI", key: "login", machine: null, acct: acct(3), at: now - minute, week: { pct: 44, resets } };
  const [codex, ...rest] = subscriptions.pollReadings(null, { week, shorts: [], acct: acct(3) }, now, null, null, [], { codexSources: [cli] }, []);
  assert.deepEqual([codex.id, codex.week.pct, codex.source, codex.weekFrom, rest.length], ["codex", 44, "CLI", quotaId(cli), 0]);
  assert.deepEqual(limits.widgetRows(null, { week, shorts: [], acct: acct(3) }, now, null, null, [], { codexSources: [cli] }).map(x => [x.agent, x.pct]), [["codex", 44]]);
  assert.deepEqual(subscriptions.pollReadings(null, { week, shorts: [], acct: acct(4) }, now, null, null, [], { codexSources: [cli] }, []).map(x => x.id),
    ["codex", quotaId(cli)]);
});

test("sources sharing an account form one subscription under the smallest id, in any order", () => {
  const omp = { ...pi, source: "omp", account: acct(4).slice(0, 12), acct: acct(4), at: now - 500, week: { pct: 50, resets } };
  const file = { ...pi, acct: acct(4) };
  const apart = { ...pi, account: "apart", acct: acct(5) };
  for (const quotas of [[omp, file, apart], [apart, file, omp]]) {
    const rows = subscriptionReadings({ claude: { ...claude, acct: acct(1) } }, quotas, {}, now);
    assert.deepEqual(rows.map(x => x.id).sort(), ["claude", quotaId(apart), quotaId(omp)].sort());
    const merged = rows.find(x => x.id === quotaId(omp));
    assert.deepEqual([merged.week.pct, merged.at, merged.weekFrom], [50, omp.at, quotaId(omp)]);
  }
  const groups = subscriptions.sourceGroups({ claude }, [file, omp], {});
  assert.deepEqual(groups.get(quotaId(file)), { id: quotaId(omp), how: "auto" });
  assert.deepEqual(groups.get(quotaId(omp)), { id: quotaId(omp), how: null });
});

test("a built-in row without an account of its own is known by the sources linked into it", () => {
  // Codex with no session files: the owner linked the online CLI reading, which names the account.
  const cli = { provider: "codex", source: "CLI", key: "login", machine: null, acct: acct(6), at: now - 600, week: { pct: 22, resets } };
  const omp = { provider: "codex", source: "omp", account: acct(6).slice(0, 12), acct: acct(6), at: now - 100, week: { pct: 24, resets } };
  const other = { ...omp, account: acct(7).slice(0, 12), acct: acct(7) };
  const links = { [quotaId(cli)]: "codex" };
  const groups = subscriptions.sourceGroups({}, [cli, omp, other], { links });
  assert.deepEqual(groups.get(quotaId(omp)), { id: "codex", how: "auto" });
  assert.deepEqual(groups.get(quotaId(other)), { id: quotaId(other), how: null });
  const rows = subscriptions.pollReadings(null, null, now, null, null, [omp, other], { links, codexSources: [cli] }, []);
  assert.deepEqual(rows.map(x => x.id).sort(), ["codex", quotaId(other)].sort());
  assert.equal(rows.find(x => x.id === "codex").week.pct, 24);
  // A file destination is known by its own account too: a same-account source joins it, not itself.
  const dest = { ...pi, account: "dest", acct: acct(8) }, plain = { ...pi, account: "plain" }, same = { ...omp, provider: "claude", acct: acct(8), account: "same" };
  const g = subscriptions.sourceGroups({ claude }, [dest, plain, same], { links: { [quotaId(plain)]: quotaId(dest) } });
  assert.deepEqual([g.get(quotaId(same)), g.get(quotaId(dest))], [{ id: quotaId(dest), how: "auto" }, { id: quotaId(dest), how: null }]);
});

test("a built-in row with nothing of its own is the subscription of its provider's one account", () => {
  const omp = { provider: "codex", source: "omp", account: acct(9).slice(0, 12), acct: acct(9), at: now - 100, week: { pct: 28, resets } };
  const cli = { provider: "codex", source: "CLI", key: "login", machine: null, acct: acct(9), at: now - 50, week: { pct: 29, resets } };
  const ids = (native, quotas, opts = {}) => subscriptionReadings(native, quotas, opts, now).map(x => x.id).sort();
  // No session reading, no account, nothing linked: the one account is Codex's, under its name.
  const [codex] = subscriptionReadings({}, [omp, cli], {}, now);
  assert.deepEqual([codex.id, codex.name, codex.week.pct], ["codex", "Codex", 29]);
  assert.deepEqual(ids({ codex: { at: null, week: null } }, [omp]), ["codex"]);
  // Two accounts: neither takes the row.
  const other = { ...omp, account: acct(2).slice(0, 12), acct: acct(2) };
  assert.deepEqual(ids({}, [omp, other]), [quotaId(omp), quotaId(other)].sort());
  // A row with a reading of its own, or a link into it, keeps the plain rule.
  assert.deepEqual(ids({ codex: { at: now, week: { pct: 5, resets } } }, [omp]), ["codex", quotaId(omp)].sort());
  const plain = { ...pi, provider: "codex" };
  assert.deepEqual(ids({}, [omp, plain], { links: { [quotaId(plain)]: "codex" } }), ["codex", quotaId(omp)].sort());
  // Hidden, or kept separate: not counted, not merged.
  assert.deepEqual(ids({}, [omp], { hidden: { [quotaId(omp)]: true } }), []);
  assert.deepEqual(ids({}, [omp], { links: { [quotaId(omp)]: quotaId(omp) } }), [quotaId(omp)]);
});

test("without a built-in reading, the source with history keeps the week's trail under a newer reading", () => {
  const trail = [[now - 20 * HOUR_MS, 0], [now - 10 * HOUR_MS, 10], [now - 2 * HOUR_MS, 24]];
  const omp = { provider: "codex", source: "omp", account: acct(9).slice(0, 12), acct: acct(9), at: now - 2 * HOUR_MS, week: { pct: 24, resets, trail } };
  const cli = { provider: "codex", source: "CLI", key: "login", machine: null, acct: acct(9), at: now - 60_000, week: { pct: 29, resets } };
  const [codex] = subscriptionReadings({}, [omp, cli], {}, now);
  assert.deepEqual([codex.id, codex.week.pct, codex.source], ["codex", 29, "CLI"]);
  assert.deepEqual(codex.week.trail.slice(0, 3), trail);
  // The dashboard's view charts it from the trail's start, not from the online reading.
  const view = reduce.importedViews({ rows: [] }, [omp, cli], {}, now).codex;
  assert.deepEqual([view.pct, view.readings[0]], [29, trail[0]]);
  // Without any trail, the newest still wins alone, as before.
  const bare = { ...omp, week: { pct: 24, resets } };
  const [plain] = subscriptionReadings({}, [bare, cli], {}, now);
  assert.deepEqual([plain.week.pct, plain.week.trail], [29, undefined]);
});

test("the dashboard draws an online reading and a file of one account once, as Codex", () => {
  // The owner's case: no Codex sessions, Codex CLI and omp read one account, no links.
  const omp = { v: 1, provider: "codex", source: "omp", account: acct(9).slice(0, 12), acct: acct(9), at: now - 4 * 60_000, week: { pct: 28, resets } };
  const cli = { provider: "codex", source: "CLI", key: "login", machine: null, acct: acct(9), at: now, week: { pct: 29, resets } };
  const state = { [registry.CODEX_QUOTA_NETWORK]: true, [subscriptions.CODEX_SOURCES]: [cli] };
  const mod = panel(state, { Date: class extends Date { static now() { return now; } } });
  const data = { rows: [] };
  mod.snap = { at: now, weeks: {}, quotas: [omp], imports: reduce.importedViews(data, [omp], {}, now) };
  mod.buildOnlineViews(mod.snap, quotaPrefs(k => state[k]));
  const drawn = () => JSON.parse(JSON.stringify(Array.from(mod.reading().rulers).filter(r => r.week).map(r => [r.agent, r.block.pct]))).sort();
  assert.deepEqual(drawn(), [["codex", 29]]);
  // With a session reading that names no account, the two still make one row, headed by the
  // online one: the files-only view of the file is not drawn beside it.
  const codex = { at: now - HOUR_MS, week: { pct: 5, resets } };
  const withCodex = { rows: [], codex };
  mod.snap = { at: now, codex, weeks: { codex: reduce.weekView(withCodex, now, "codex") }, quotas: [omp],
    imports: reduce.importedViews(withCodex, [omp], {}, now) };
  mod.buildOnlineViews(mod.snap, quotaPrefs(k => state[k]));
  mod.version++; // As a rebuild does: reading() is memoized by it.
  assert.deepEqual(drawn(), [["codex", 5], [quotaId(cli), 29]].sort());
});

test("the owner's word wins: a link, a self-link to keep a source apart, and a hidden source stay out of the merge", () => {
  const own = { ...claude, acct: acct(1) }, same = { ...pi, acct: acct(1) };
  const plain = { ...pi, account: "plain", at: now - 200, week: { pct: 61, resets } };
  // An explicit link overrides the account.
  const linked = subscriptionReadings({ claude: own }, [same, plain], { links: { [id]: quotaId(plain) } }, now);
  assert.deepEqual(linked.map(x => x.id), ["claude", quotaId(plain)]);
  assert.equal(linked[0].source, undefined);
  // A link to a source that joined the built-in row goes with it.
  const via = subscriptionReadings({ claude: own }, [same, plain], { links: { [quotaId(plain)]: id } }, now);
  assert.deepEqual([via.map(x => x.id), via[0].week.pct], [["claude"], 61]);
  // A self-link keeps it apart and can still receive a link.
  const self = { [id]: id };
  assert.deepEqual(subscriptionReadings({ claude: own }, [same], { links: self }, now).map(x => x.id), ["claude", id]);
  assert.ok(subscriptions.linkTargets(plain, [same, plain], self).includes(id));
  assert.deepEqual(subscriptions.sourceGroups({ claude: own }, [same], { links: self }).get(id), { id, how: "self" });
  // Hidden: the built-in row keeps only its own reading; listing hidden ones shows it apart.
  const hidden = { [id]: true };
  const shown = subscriptionReadings({ claude: own }, [same], { hidden }, now);
  assert.deepEqual([shown.map(x => x.id), shown[0].week.pct], [["claude"], 38]);
  assert.deepEqual(subscriptionReadings({ claude: own }, [same], { hidden, showHidden: true }, now).map(x => x.id), ["claude", id]);
});

test("omp's switches: recorded limits on unless false, online only for literal true, both local and part of the collection key", () => {
  const prefs = state => quotaPrefs(k => state[k]);
  const { OMP_QUOTAS, OMP_QUOTA_NETWORK } = registry;
  const on = prefs({}), network = prefs({ [OMP_QUOTA_NETWORK]: true });
  assert.deepEqual([on.ompQuotas, on.ompNetwork], [true, false]);
  assert.equal(prefs({ [OMP_QUOTA_NETWORK]: "true" }).ompNetwork, false);
  assert.deepEqual(subscriptions.quotaFlags([], on), ["--omp-quotas"]);
  assert.deepEqual(subscriptions.quotaFlags([], network), ["--omp-quotas", "--omp-quota-network"]);
  assert.deepEqual(subscriptions.quotaFlags([], prefs({ [OMP_QUOTAS]: false, [OMP_QUOTA_NETWORK]: true })), ["--no-omp-quotas"]);
  assert.deepEqual(subscriptions.quotaFlags([], prefs({ [OMP_QUOTAS]: false }), false), []);
  assert.deepEqual(subscriptions.quotaFlags([], network, false), []);
  const keys = [on, network, prefs({ [OMP_QUOTAS]: false })].map(p => subscriptions.collectionKey(["claude"], p));
  assert.equal(new Set(keys).size, 3);
});

test("the built-in accounts survive the dashboard's scan, its snapshot and its publication", async () => {
  const cli = { provider: "codex", source: "CLI", key: "login", machine: null, acct: acct(3), at: now, week: { pct: 21, resets } };
  const state = { [registry.CODEX_QUOTA_NETWORK]: true, [subscriptions.CODEX_SOURCES]: [cli], [registry.OMP_QUOTAS]: false };
  const doc = { rows: [], quotas: [{ ...pi, acct: acct(1) }],
    limits: { claude: { ...claude, acct: acct(1) }, codex: { at: now - HOUR_MS, week: { pct: 11, resets }, acct: acct(3) } } };
  const mod = panel(state, { exec: async () => ({ code: 0, stdout: JSON.stringify(doc) }) });
  await mod.collect(events().cx);
  assert.equal(mod.failed, null);
  assert.deepEqual({ ...mod.snap.acct }, { claude: acct(1), codex: acct(3) });
  const merged = weeks => [weeks.claude.source, weeks.codex.source, weeks[id], weeks[quotaId(cli)]];
  assert.deepEqual(merged(mod.reading().weeks), ["Pi", "CLI", undefined, undefined]);
  // Codex's rows are kept for the online reading that joins it without a link.
  assert.ok(mod.snap.codexRows);
  const snapshot = JSON.parse(JSON.stringify(mod.snap));
  const restored = panel(state, { home: () => "/fixture", readTextFile: async () => JSON.stringify(snapshot) });
  await restored.restore(events().cx);
  assert.deepEqual(merged(restored.reading().weeks), ["Pi", "CLI", undefined, undefined]);
  // A snapshot from before the accounts still opens: the online reading waits apart for a scan.
  delete snapshot.acct;
  const older = panel(state, { home: () => "/fixture", readTextFile: async () => JSON.stringify(snapshot) });
  await older.restore(events().cx);
  assert.equal(older.reading().weeks[quotaId(cli)].pct, 21);
  let published;
  const { publishLimits } = functionsFrom(new URL("glance.js", import.meta.url), { QUOTA_AGENTS: registry.QUOTA_AGENTS, WEEK_MS,
    shared: () => undefined, setShared: (_key, value) => { published = value; } }, ["publishLimits"]);
  publishLimits(mod.snap);
  assert.deepEqual([published.claude.acct, published.codex.acct], [acct(1), acct(3)]);
});

test("Settings shows a same-account source as merged, keeps it apart on request, and switches omp's limits", () => {
  const dashboard = "agent-usage.limits";
  const same = { ...pi, acct: acct(1) };
  const first = { ...pi, source: "omp", account: "first", acct: acct(2) }, second = { ...pi, account: "second", acct: acct(2) };
  const state = { [dashboard]: { at: now, claude: { at: now, pct: 38, resets, acct: acct(1) }, quotas: [same, first, second] } };
  const controls = new Map(), details = new Map(), viewState = {};
  const node = new Proxy({}, { get: () => () => node });
  const el = () => node;
  const { subscriptionSettings } = functionsFrom(new URL("settings-subscriptions.js", import.meta.url),
    { ...mode, ...subscriptions, ...registry, h_flex: el, v_flex: el, section: el, pathRow: el, caption: el,
      row: (_t, name, detail) => { details.set(name, detail); return node; },
      toggle: (_t, id, _label, _on, click) => { controls.set(id, click); return node; },
      button: (_t, id, _label, click) => { controls.set(id, click); return node; },
      shared: key => state[key], setShared: (key, value) => { state[key] = value; },
      home: () => "/demo", appHome: () => "/demo", app: () => null },
    ["subscriptionSettings"]);
  const draw = () => { controls.clear(); details.clear(); subscriptionSettings(viewState, {}); };
  const click = key => { draw(); controls.get(key)({ notify() {}, timer: { after() {} } }); draw(); };
  const name = q => subscriptions.subscriptionName(quotaId(q));
  draw();
  assert.match(details.get(name(same)), /^Merged automatically with Claude \(same account\) · shown there/);
  assert.match(details.get("Claude"), /Includes Claude · Pi · example \(same account\)/);
  assert.match(details.get(name(second)), /^Merged automatically with Claude · Omp · first \(same account\)/);
  assert.match(details.get(name(first)), /^Includes Claude · Pi · second \(same account\)/);
  for (const key of ["link-", "visible-", "unlink-"]) assert.equal(controls.has(key + id), false);
  click("separate-" + id);
  assert.equal(state[QUOTA_LINKS][id], id);
  assert.match(details.get(name(same)), /^Kept separate/);
  assert.ok(controls.has("visible-" + id) && controls.has("merge-" + id) && !controls.has("unlink-" + id));
  click("merge-" + id);
  assert.equal(state[QUOTA_LINKS][id], undefined);
  state[HIDDEN_QUOTAS] = { [id]: true };
  draw();
  assert.match(details.get(name(same)), /^Same account as Claude · merges when shown/);
  state["names.hidden"] = true;
  draw();
  const masked = [...details].find(([, detail]) => /^Same account as Claude/.test(detail))[0];
  assert.doesNotMatch(masked, /example/);
  // omp's card: recorded limits on by default, online only once turned on.
  assert.match(details.get("Recorded limits"), /up to an hour old. Contacts no service, only your omp login server/);
  assert.match(details.get("Online limits"), /every service it has a login or API key for, not only Anthropic and OpenAI/);
  click("omp-quotas");
  assert.equal(state[registry.OMP_QUOTAS], false);
  assert.match(details.get("Online limits"), /Turn on recorded limits/);
  click("omp-quotas");
  click("omp-network");
  assert.deepEqual([state[registry.OMP_QUOTAS], state[registry.OMP_QUOTA_NETWORK]], [true, true]);
});

test("a source's own trail reaches its chart, alone and joined to the built-in week", () => {
  const minute = 60_000, start = resets - WEEK_MS;
  const trail = [[start + 2 * HOUR_MS, 5], [start + 20 * HOUR_MS, 12], [now - 2 * HOUR_MS, 20]];
  const omp = { provider: "codex", source: "omp", account: "abc", at: now - minute, week: { pct: 22, resets, trail } };
  // Alone: every point of its history is a reading of the chart.
  const alone = reduce.importedViews({ rows: [] }, [omp], {}, now)[quotaId(omp)];
  assert.deepEqual(alone.readings, [...trail, [omp.at, 22]]);
  // Joined to a built-in week, manually or by account: both trails, in time order.
  const own = [[start + 10 * HOUR_MS, 9]];
  const native = { at: now - 30 * minute, week: { pct: 21, resets, trail: own, samples: [], restarts: [] }, acct: acct(6) };
  const links = { [quotaId(omp)]: "codex" };
  const joined = subscriptionReadings({ codex: native }, [omp], { links }, now)[0];
  assert.deepEqual(joined.week.trail, [trail[0], own[0], trail[1], trail[2], [native.at, 21]]);
  assert.equal(joined.week.pct, 22);
  assert.deepEqual(subscriptionReadings({ codex: native }, [{ ...omp, acct: acct(6) }], {}, now)[0].week, joined.week);
  const chart = reduce.importedViews({ rows: [], codex: native }, [omp], { links }, now).codex;
  assert.deepEqual(chart.readings, [trail[0], own[0], trail[1], trail[2], [native.at, 21], [omp.at, 22]]);
  // Points from before a restart either side recorded are of the limit before it.
  const restart = start + 30 * HOUR_MS;
  const after = { ...native, week: { ...native.week, restarts: [[restart, 15]] } };
  assert.deepEqual(subscriptionReadings({ codex: after }, [omp], { links }, now)[0].week.trail, [own[0], trail[2], [native.at, 21]]);
  const fell = { ...omp, week: { ...omp.week, restarts: [[restart, 30]] } };
  assert.deepEqual(subscriptionReadings({ codex: native }, [fell], { links }, now)[0].week.trail, [own[0], trail[2], [native.at, 21]]);
  // A held drop leaves its trail in the history, under the built-in reading.
  const held = subscriptionReadings({ codex: native }, [{ ...omp, at: native.at + minute, week: { ...omp.week, pct: 10 } }], { links }, now)[0];
  assert.deepEqual([held.week.pct, held.week.trail], [21, [trail[0], own[0], trail[1], trail[2]]]);
});

test("a hidden destination takes no part in the automatic merge either; a link into it still holds", () => {
  const own = { ...claude, acct: acct(1) }, same = { ...pi, acct: acct(1) };
  const ids = (native, quotas, opts) => subscriptionReadings(native, quotas, opts, now).map(x => x.id);
  assert.deepEqual(ids({ claude: own }, [same], { hidden: { claude: true } }), [id]);
  // Codex with nothing of its own, hidden: its provider's one account doesn't make the row.
  const omp = { provider: "codex", source: "omp", account: acct(9).slice(0, 12), acct: acct(9), at: now - 100, week: { pct: 28, resets } };
  assert.deepEqual(ids({}, [omp], { hidden: { codex: true } }), [quotaId(omp)]);
  // The owner's link: Show of the destination controls both.
  assert.deepEqual(ids({ claude: own }, [same], { hidden: { claude: true }, links: { [id]: "claude" } }), []);
});

test("a source goes with the group its destination joined, however it got there", () => {
  // D reads the built-in account; L (linked to D) and E (no link) read another one.
  const d = { ...pi, account: "d", acct: acct(1) }, l = { ...pi, account: "l", acct: acct(2) }, e = { ...pi, account: "e", acct: acct(2) };
  const links = { [quotaId(l)]: quotaId(d) };
  const groups = subscriptions.sourceGroups({ claude: { ...claude, acct: acct(1) } }, [d, l, e], { links });
  assert.deepEqual([groups.get(quotaId(l)), groups.get(quotaId(e))], [{ id: "claude", how: "link" }, { id: "claude", how: "auto" }]);
  assert.deepEqual(subscriptionReadings({ claude: { ...claude, acct: acct(1) } }, [d, l, e], { links }, now).map(x => x.id), ["claude"]);
  // A self-linked destination stays apart, with what was linked into it.
  const apart = subscriptions.sourceGroups({ claude: { ...claude, acct: acct(1) } }, [d, l, e], { links: { ...links, [quotaId(d)]: quotaId(d) } });
  assert.deepEqual([apart.get(quotaId(d)).id, apart.get(quotaId(l)).id, apart.get(quotaId(e)).id], [quotaId(d), quotaId(d), quotaId(d)]);
});

test("the dashboard groups its saved views again when a source is shown or hidden", async () => {
  const same = { ...pi, acct: acct(1) };
  const doc = { rows: [], quotas: [same], limits: { claude: { ...claude, acct: acct(1) } } };
  const state = { [HIDDEN_QUOTAS]: { [id]: true } };
  const mod = panel(state, { exec: async () => ({ code: 0, stdout: JSON.stringify(doc) }) });
  await mod.collect(events().cx);
  assert.equal(mod.failed, null);
  const drawn = m => [m.reading().weeks.claude.source, m.reading().weeks[id]?.pct];
  assert.deepEqual(drawn(mod), [undefined, undefined]);
  const snapshot = JSON.stringify(mod.snap);
  state[HIDDEN_QUOTAS] = {};
  const { cx, settle } = events();
  mod.followOnline(cx);
  await settle();
  assert.deepEqual(drawn(mod), ["Pi", undefined]);
  // A restored snapshot of the other visibility draws no group of it until a collection.
  const restored = panel(state, { home: () => "/fixture", readTextFile: async () => snapshot });
  await restored.restore(events().cx);
  assert.deepEqual(drawn(restored), [undefined, undefined]);
});

function settingsPanel(state, viewState = {}) {
  const controls = new Map(), details = new Map();
  const InputState = { new: ({ value }) => ({ on() {}, focus() {}, value: () => value, set_value: v => { value = v; } }) };
  const node = new Proxy({}, { get: () => () => node });
  const el = () => node;
  const { subscriptionSettings } = functionsFrom(new URL("settings-subscriptions.js", import.meta.url),
    { ...mode, ...subscriptions, ...registry, C: shared(el), InputState, input: el, h_flex: el, v_flex: el, section: el, pathRow: el, caption: el,
      row: (_t, name, detail) => { details.set(name, detail); return node; },
      toggle: (_t, id, _label, _on, click) => { controls.set(id, click); return node; },
      button: (_t, id, _label, click) => { controls.set(id, click); return node; },
      shared: key => state[key], setShared: (key, value) => { state[key] = value; },
      home: () => "/demo", appHome: () => "/demo", app: () => null },
    ["subscriptionSettings"]);
  const draw = () => { controls.clear(); details.clear(); subscriptionSettings(viewState, {}); };
  const click = key => { draw(); assert.ok(controls.has(key), key); controls.get(key)({ notify() {}, timer: { after() {} } }); draw(); };
  return { controls, details, draw, click };
}

const { ACCOUNT_NAMES } = registry;
const names = map => ({ names: Object.fromEntries(Object.entries(map).map(([digest, name]) => ["claude:" + digest, name])) });

test("a name follows its account: the built-in row, a source of another account, and a source kept separate", () => {
  const native = { claude: { ...claude, acct: acct(1), plan: acct(3) } };
  const omp = { ...pi, source: "omp", account: "aaa", acct: acct(1), plan: acct(3) };
  const other = { ...pi, source: "code", account: "bbb", acct: acct(2), plan: acct(4) };
  const own = names({ [acct(3)]: "Work", [acct(4)]: "Personal" });
  const read = prefs => subscriptionReadings(native, [omp, other], { ...own, ...prefs }, now).map(x => [x.id, x.name]);
  assert.deepEqual(read(), [["claude", "Claude · Work"], [quotaId(other), "Claude · Personal"]]);
  // Two rows of one account: the source's own says which app it is.
  assert.deepEqual(read({ links: { [quotaId(omp)]: quotaId(omp) } }),
    [["claude", "Claude · Work"], [quotaId(omp), "Claude · Omp · Work"], [quotaId(other), "Claude · Personal"]]);
  // After a switch the other account is the built-in row, and each keeps its name.
  const back = subscriptionReadings({ claude: { ...claude, acct: acct(2), plan: acct(4) } }, [omp], own, now);
  assert.deepEqual(back.map(x => x.name), ["Claude · Personal", "Claude · Work"]);
  for (const [, name] of read({ masked: true })) assert.doesNotMatch(name, /Work|Personal/);
  // An account without a name keeps the source's.
  assert.deepEqual(subscriptionReadings(native, [other], names({ [acct(3)]: "Work" }), now).map(x => x.name), ["Claude · Work", "Claude · Code · bbb"]);
});

test("a row linked across two accounts shows neither's name, and Settings offers none for it", async () => {
  const own = { ...claude, week: { pct: 15, resets }, acct: acct(2) };
  const personal = { ...pi, acct: acct(1), at: now, week: { pct: 80, resets } };
  const doc = { rows: [], quotas: [personal], limits: { claude: own } };
  const state = { [ACCOUNT_NAMES]: { ["claude:" + acct(1)]: "Personal", ["claude:" + acct(2)]: "Work" }, [QUOTA_LINKS]: { [id]: "claude" },
    "agent-usage.limits": { at: now, claude: { at: now, pct: 15, resets, acct: acct(2) }, quotas: [personal] } };
  const read = native => subscriptionReadings({ claude: native }, [personal], quotaPrefs(key => state[key]), now).map(x => [x.name, x.week.pct]);
  const drawn = async () => {
    const mod = panel(state, { exec: async () => ({ code: 0, stdout: JSON.stringify(doc) }) });
    await mod.collect(events().cx);
    assert.equal(mod.failed, null);
    return [...mod.reading().rulers.filter(r => r.week).map(r => r.name)];
  };
  assert.deepEqual(read(own), [["Claude", 80]]);
  assert.deepEqual(await drawn(), ["Claude week"]);
  const { controls, details, draw, click } = settingsPanel(state);
  draw();
  assert.ok(!controls.has("name-claude"));
  assert.ok([...details.keys()].every(name => !name.includes("Work")));
  // One account again, or a source that names none: the name is back.
  assert.deepEqual(read({ ...own, acct: acct(1) }), [["Claude · Personal", 80]]);
  assert.deepEqual(subscriptionReadings({ claude: own }, [{ ...personal, acct: undefined }], quotaPrefs(key => state[key]), now).map(x => x.name), ["Claude · Work"]);
  // Unlinked, each account has its own row and name.
  click("unlink-" + id);
  assert.deepEqual(read(own), [["Claude · Work", 15], ["Claude · Personal", 80]]);
  assert.ok(controls.has("name-claude"));
});

test("a row with a linked reading that may be another plan's shows no name either", () => {
  // The account of the linked source has two plans known, and it doesn't say which it is of.
  const plans = [3, 4].map(n => ({ ...pi, account: "p" + n, acct: acct(1), plan: acct(n) }));
  const unsure = { ...pi, account: "unsure", acct: acct(1) };
  const own = { ...names({ [acct(2)]: "Work", [acct(3)]: "Team" }), links: { [quotaId(unsure)]: "claude" } };
  const first = native => subscriptionReadings({ claude: { ...claude, ...native } }, [...plans, unsure], own, now)[0].name;
  assert.equal(first({ acct: acct(2) }), "Claude");
  assert.equal(first({ acct: acct(1), plan: acct(3) }), "Claude");
  // The same for the built-in reading, under a source that says its plan.
  assert.equal(subscriptionReadings({ claude: { ...claude, acct: acct(1) } }, plans, { ...own, links: { [quotaId(plans[0])]: "claude" } }, now)[0].name, "Claude");
});

test("a source's row linked across two accounts has no name in Settings, as in the sidebar", () => {
  const dest = { ...pi, account: "dest", acct: acct(1) }, other = { ...pi, account: "other", acct: acct(2) };
  // Claude Code itself is signed in to a third account.
  const state = { "agent-usage.limits": { at: now, claude: { at: now, pct: 10, resets, acct: acct(5) }, quotas: [dest, other] }, [QUOTA_LINKS]: { [quotaId(other)]: quotaId(dest) },
    [ACCOUNT_NAMES]: { ["claude:" + acct(1)]: "Personal", ["claude:" + acct(2)]: "Work" } };
  const { controls, details, draw } = settingsPanel(state);
  draw();
  assert.deepEqual(subscriptionReadings({ claude: { ...claude, acct: acct(5) } }, [dest, other], quotaPrefs(key => state[key]), now).map(x => x.name), ["Claude", "Claude · Pi · dest"]);
  assert.match(details.get("Claude · Pi · dest"), /^Includes Claude · Pi · Work\./);
  assert.match(details.get("Claude · Pi · Work"), /^Linked to Claude · Pi · dest /);
  assert.deepEqual([...controls.keys()].filter(k => k.startsWith("name-")), ["name-claude"]);
});

test("a name from before the plan was known goes on with the only plan, and to neither of two", () => {
  const own = names({ [acct(1)]: "Work" });
  const named = quotas => subscriptionReadings({}, quotas, own, now).map(x => x.name);
  const a = { ...pi, account: "a", acct: acct(1) }, p = { ...a, account: "p", plan: acct(3) }, q = { ...a, account: "q", plan: acct(4) };
  assert.deepEqual(named([a]), ["Claude · Work"]);
  assert.deepEqual(named([p]), ["Claude · Work"]);
  assert.deepEqual(named([p, q]), ["Claude · Pi · p", "Claude · Pi · q"]);
});

test("the sidebar and the dashboard show the same names, also from a restored snapshot and with names hidden", async () => {
  const own = { at: now - HOUR_MS, week: claude.week, fiveHour: claude.fiveHour, acct: acct(1), plan: acct(3) };
  const omp = { ...pi, source: "omp", account: "aaa", acct: acct(1), plan: acct(3) };
  const other = { ...pi, source: "code", account: "bbb", acct: acct(2), plan: acct(4) };
  const codex = { v: 1, provider: "codex", source: "omp", account: "ccc", acct: acct(5), at: now - 1000, week: { pct: 28, resets } };
  const doc = { rows: [], quotas: [omp, other, codex], limits: { claude: own } };
  const state = { [ACCOUNT_NAMES]: { ["claude:" + acct(3)]: "Work", ["claude:" + acct(4)]: "Personal", ["codex:" + acct(5)]: "Team" } };
  const mod = panel(state, { exec: async () => ({ code: 0, stdout: JSON.stringify(doc) }) });
  await mod.collect(events().cx);
  assert.equal(mod.failed, null);
  const drawn = m => [...m.reading().rulers.filter(r => r.week).map(r => r.name)].sort();
  const expected = ["Claude · Personal week", "Claude · Work week", "Codex · Team week"];
  assert.deepEqual(drawn(mod), expected);
  assert.ok(mod.reading().rulers.some(r => r.name === "Claude · Work 5 hours"));
  let published;
  functionsFrom(new URL("glance.js", import.meta.url), { QUOTA_AGENTS: registry.QUOTA_AGENTS, WEEK_MS,
    shared: () => undefined, setShared: (_key, value) => { published = value; } }, ["publishLimits"]).publishLimits(mod.snap);
  const rows = prefs => limits.widgetRows(published.claude, published.codex, now, null, null, published.quotas, prefs).map(r => r.label + " week").sort();
  assert.deepEqual(rows(quotaPrefs(key => state[key])), expected);
  const restored = panel(state, { home: () => "/fixture", readTextFile: async () => JSON.stringify(mod.snap) });
  await restored.restore(events().cx);
  assert.deepEqual(drawn(restored), expected);
  // No other app's reading to tell the plan by: the built-in row knows its own.
  const alone = panel(state, { exec: async () => ({ code: 0, stdout: JSON.stringify({ ...doc, quotas: [] }) }) });
  await alone.collect(events().cx);
  assert.deepEqual(drawn(alone), ["Claude · Work week"]);
  state["names.hidden"] = true;
  assert.doesNotMatch(drawn(mod).join(), /Work|Personal|Team/);
  assert.deepEqual(drawn(mod), rows(quotaPrefs(key => state[key])));
  // A new name needs no collection.
  state["names.hidden"] = false;
  state[ACCOUNT_NAMES] = { ["claude:" + acct(3)]: "Studio" };
  assert.ok(drawn(mod).includes("Claude · Studio week"));
});

test("a Claude row with only a five-hour reading and no account doesn't take a source's name", async () => {
  const other = { ...pi, source: "omp", account: "aaa", acct: acct(1) };
  const doc = { rows: [], quotas: [other], limits: { claude: { at: now, week: null, fiveHour: claude.fiveHour } } };
  const state = { [ACCOUNT_NAMES]: { ["claude:" + acct(1)]: "Work" } };
  const mod = panel(state, { exec: async () => ({ code: 0, stdout: JSON.stringify(doc) }) });
  await mod.collect(events().cx);
  assert.equal(mod.failed, null);
  const { weeks } = mod.reading();
  assert.deepEqual([weeks.claude.label, weeks[quotaId(other)].label], [undefined, "Claude · Work"]);
});

test("Claude's online check takes no account's name, also from a restored snapshot with a named source shown again", async () => {
  const omp = { ...pi, source: "omp", account: "aaa", acct: acct(1), week: { pct: 60, resets } };
  const state = { [ACCOUNT_NAMES]: { ["claude:" + acct(1)]: "Work" }, [HIDDEN_QUOTAS]: { [quotaId(omp)]: true },
    [registry.CLAUDE_QUOTA_NETWORK]: true, "agent-usage.claudeSources": [{ machine: null, at: now, week: { pct: 12, resets } }] };
  const exec = async () => ({ code: 0, stdout: JSON.stringify({ rows: [], quotas: [omp], limits: {} }) });
  const mod = panel(state, { exec });
  await mod.collect(events().cx);
  assert.equal(mod.failed, null);
  const restored = panel(state, { exec, home: () => "/fixture", readTextFile: async () => JSON.stringify(mod.snap) });
  await restored.restore(events().cx);
  const row = () => { const w = restored.reading().weeks.claude; return [w.pct, w.label]; };
  assert.deepEqual(row(), [12, undefined]);
  state[HIDDEN_QUOTAS] = {};
  const { cx, settle } = events();
  restored.followOnline(cx);
  await settle();
  assert.deepEqual(row(), [12, undefined]);
  // After a scan the source is the row, under its name.
  await restored.collect(events().cx);
  assert.deepEqual(row(), [60, "Claude · Work"]);
});

test("a name saved after the other plan went also replaces the account's earlier name", () => {
  const second = { ...pi, account: "second", acct: acct(1), plan: acct(4) };
  const limitsOf = quotas => ({ at: now, claude: { at: now, pct: 38, resets, acct: acct(1), plan: acct(3) }, quotas });
  const state = { "agent-usage.limits": limitsOf([second]), [ACCOUNT_NAMES]: { ["claude:" + acct(1)]: "Old" } };
  const viewState = {};
  const { details, click } = settingsPanel(state, viewState);
  click("name-claude");
  assert.ok(!details.has("Claude · Old"));
  state["agent-usage.limits"] = limitsOf([]);
  click("name-save-claude");
  assert.equal(state[ACCOUNT_NAMES], null);
});

test("Settings names an account, renames it and takes the name away, by the plan once it is known", () => {
  const omp = { ...pi, source: "omp", account: "aaa", acct: acct(1), plan: acct(3) };
  const plain = { ...pi, account: "plain" };
  const other = { ...pi, source: "code", account: "bbb", acct: acct(2) };
  const state = { "agent-usage.limits": { at: now, claude: { at: now, pct: 38, resets, acct: acct(1), plan: acct(3) }, quotas: [omp, plain, other] },
    [ACCOUNT_NAMES]: { ["claude:" + acct(1)]: "Old" } };
  const viewState = {};
  const { controls, details, draw, click } = settingsPanel(state, viewState);
  const name = (id, text) => { click("name-" + id); viewState.naming.field.set_value(text); click("name-save-" + id); };
  draw();
  assert.ok(details.has("Claude · Old"));
  // Only a row with a known account of its own: not a merged source, nor one that names none.
  assert.deepEqual([...controls.keys()].filter(k => k.startsWith("name-")), ["name-claude", "name-" + quotaId(other)]);
  name("claude", "  My \n studio ");
  assert.deepEqual({ ...state[ACCOUNT_NAMES] }, { ["claude:" + acct(3)]: "My studio" });
  assert.match(details.get("Claude · Omp · My studio"), /Merged automatically with Claude · My studio \(same account\)/);
  name(quotaId(other), "x".repeat(40));
  assert.equal(state[ACCOUNT_NAMES]["claude:" + acct(2)], "x".repeat(24));
  assert.ok(details.has("Claude · Code · " + "x".repeat(24)));
  // Cancel saves nothing; an open field closes when its row is another account's.
  click("name-claude");
  viewState.naming.field.set_value("Other");
  click("name-cancel-claude");
  assert.equal(state[ACCOUNT_NAMES]["claude:" + acct(3)], "My studio");
  click("name-claude");
  state["agent-usage.limits"].claude = { at: now, pct: 3, resets, acct: acct(7) };
  draw();
  assert.ok(!controls.has("name-save-claude") && controls.has("name-claude"));
  // Hidden names: neither the button nor an open field with the real name.
  state["names.hidden"] = true;
  draw();
  assert.ok(![...controls.keys()].some(k => k.startsWith("name-")));
  assert.doesNotMatch([...details.entries()].join(), /studio|xxx/);
  state["names.hidden"] = false;
  click("name-" + quotaId(other));
  click("name-remove-" + quotaId(other));
  assert.deepEqual({ ...state[ACCOUNT_NAMES] }, { ["claude:" + acct(3)]: "My studio" });
  name(quotaId(omp), " ");
  assert.equal(state[ACCOUNT_NAMES], null);
  // An older Agent Usage would show no name: none is offered.
  viewState.helpers = { names: false };
  draw();
  assert.ok(![...controls.keys()].some(k => k.startsWith("name-")));
});

test("naming Codex names the account the sidebar shows, also after a login switch and without a collection", () => {
  const week = { at: now, pct: 5, resets, windowMs: WEEK_MS };
  const poll = { [subscriptions.POLL_SOURCES]: { codexAt: now, codex: { week, shorts: [], short: null, acct: acct(6) } } };
  const collected = { "agent-usage.limits": { at: now - HOUR_MS, codex: { at: now - HOUR_MS, week: { ...week, pct: 80 }, shorts: [], acct: acct(5) } } };
  for (const before of [collected, {}]) {
    const state = { ...before, ...poll }, viewState = {};
    const { click } = settingsPanel(state, viewState);
    click("name-codex");
    viewState.naming.field.set_value("Work");
    click("name-save-codex");
    assert.deepEqual({ ...state[ACCOUNT_NAMES] }, { ["codex:" + acct(6)]: "Work" });
  }
});

test("naming Claude follows the row on screen: a connected machine's account, and never a source's for a reading without one", () => {
  const save = (state, row) => {
    const viewState = {}, { click } = settingsPanel(state, viewState);
    click("name-" + row);
    viewState.naming.field.set_value("Work");
    click("name-save-" + row);
    return { ...state[ACCOUNT_NAMES] };
  };
  // Claude Code runs on a connected machine only: the poll of this computer found no reading.
  const remote = { "agent-usage.limits": { at: now - HOUR_MS, claude: { at: now - HOUR_MS, pct: 61, resets, acct: acct(1) } },
    [subscriptions.POLL_SOURCES]: { claudeAt: now, claude: null } };
  assert.deepEqual(save(remote, "claude"), { ["claude:" + acct(1)]: "Work" });
  // A statusline with a five-hour reading and no account, before any scan, beside omp's account.
  const omp = { ...pi, source: "omp", account: "b", acct: acct(2) };
  const five = { [subscriptions.POLL_SOURCES]: { quotasAt: now, quotas: [omp], claudeAt: now,
    claude: { at: now, pct: null, resets: null, samples: [], fiveHour: { pct: 12, resets: now + HOUR_MS } } } };
  const { draw, controls } = settingsPanel(five);
  draw();
  assert.ok(!controls.has("name-claude"));
  assert.deepEqual(save(five, quotaId(omp)), { ["claude:" + acct(2)]: "Work" });
});

test("linking into a source kept separate keeps it separate", () => {
  const plain = { ...pi, account: "plain" }, dest = { ...pi, account: "dest", acct: acct(1) };
  const d = quotaId(dest), s = quotaId(plain);
  const state = { "agent-usage.limits": { at: now, claude: { at: now, pct: 38, resets, acct: acct(1) }, quotas: [plain, dest] },
    [QUOTA_LINKS]: { [d]: d } };
  const { details, click } = settingsPanel(state);
  click("link-" + s);
  assert.doesNotMatch(details.get(subscriptions.subscriptionName(d)), /removes/);
  click("confirm-" + d);
  assert.deepEqual({ ...state[QUOTA_LINKS] }, { [d]: d, [s]: d });
  assert.equal(subscriptions.sourceGroups({ claude: { acct: acct(1) } }, [plain, dest], { links: state[QUOTA_LINKS] }).get(s).id, d);
});

test("a Codex row with only another short window and no account doesn't take a source's name", async () => {
  const omp = { provider: "codex", source: "omp", account: "aaa", acct: acct(9), at: now - 100, week: { pct: 28, resets } };
  const state = { [ACCOUNT_NAMES]: { ["codex:" + acct(9)]: "Work" } };
  const codex = { at: now, shorts: [{ at: now, pct: 30, resets: now + HOUR_MS, windowMs: 2 * HOUR_MS }] };
  const rows = limits.limitRows(null, codex, now, null, null, [omp], quotaPrefs(key => state[key]));
  assert.deepEqual(rows.map(r => [r.agent, r.label, r.pct]).sort(), [["codex", "Codex 2h", 30], [quotaId(omp), "Codex · Work", 28]].sort());
  const doc = { rows: [], quotas: [omp], limits: { codex: { at: now, week: null, primary: { pct: 30, resets: now + HOUR_MS, windowMinutes: 120, at: now }, secondary: null } } };
  const mod = panel(state, { exec: async () => ({ code: 0, stdout: JSON.stringify(doc) }) });
  await mod.collect(events().cx);
  assert.equal(mod.failed, null);
  const { weeks } = mod.reading();
  assert.deepEqual([weeks.codex?.label, weeks[quotaId(omp)]?.label], [undefined, "Codex · Work"]);
});

test("Settings and the poll see Codex's own five-hour reading alike", () => {
  // Codex with only a five-hour window of its own, naming no account: a file of one account stays apart.
  const omp = { provider: "codex", source: "omp", account: acct(9).slice(0, 12), acct: acct(9), at: now - 100, week: { pct: 28, resets } };
  const codex = { at: now, shorts: [{ at: now, pct: 30, resets: now + HOUR_MS, windowMs: 300 * 60_000 }] };
  const state = { "agent-usage.limits": { at: now, codex, quotas: [omp] } };
  assert.deepEqual(subscriptions.pollReadings(null, codex, now, null, null, [omp], {}, []).map(x => x.id), ["codex", quotaId(omp)]);
  const { details, draw } = settingsPanel(state);
  draw();
  assert.doesNotMatch(details.get(subscriptions.subscriptionName(quotaId(omp))), /Merged automatically/);
});

test("withCodexLogin seeds absent readings but never stamps an existing anonymous reading", () => {
  const loginA = acct(1), weekAnon = { pct: 80, resets, at: now - 1000 };
  const savedA = { v: 1, source: "vscode", provider: "codex", account: "personal-111111", label: "Codex · Personal", acct: loginA, at: now, week: { pct: 10, resets } };
  // Absent native reading: identity-only stand-in merges the signed-in saved account onto Codex.
  assert.deepEqual(subscriptions.withCodexLogin(null, loginA), { acct: loginA });
  const merged = subscriptions.pollReadings(null, subscriptions.withCodexLogin(null, loginA), now, null, null, [savedA], {}, []);
  assert.deepEqual(merged.map(r => [r.id, r.week.pct]), [["codex", 10]]);
  // One without a current percentage keeps its own account, and the past weeks that are that account's.
  const past = { acct: acct(2), weeks: [{ pct: 90, resets: now - HOUR_MS }], primary: null, secondary: null };
  assert.equal(subscriptions.withCodexLogin(past, loginA), past);
  // Existing anonymous reading (e.g. mixed-provenance windows from readCodex): stays anonymous!
  const anon = { week: weekAnon, shorts: [{ pct: 10, resets: now + HOUR_MS, windowMs: 5 * HOUR_MS }] };
  assert.equal(subscriptions.withCodexLogin(anon, loginA).acct, undefined);
  const separate = subscriptions.pollReadings(null, subscriptions.withCodexLogin(anon, loginA), now, null, null, [savedA], {}, []);
  assert.deepEqual(separate.map(r => [r.id, r.week.pct]), [["codex", 80], [quotaId(savedA), 10]]);
});

test("Settings separates local codexLogin from remote quota acct, honors the Emails preference, switches in WSL, and updates controls on switch", async () => {
  const acctA = acct(1), acctB = acct(2);
  const qA = { v: 1, source: "vscode", provider: "codex", account: "personal-111111", label: "Codex · Personal", email: "personal@example.com", acct: acctA, at: now, week: { pct: 10, resets } };
  const qB = { v: 1, source: "vscode", provider: "codex", account: "work-222222", label: "Codex · Work", email: "work@example.com", acct: acctB, at: now, week: { pct: 40, resets } };

  // 1) Local login is A, but selected remote Codex reading is B: B is NOT marked Signed in and can be switched to.
  const state = {
    "agent-usage.limits": { at: now, codex: { at: now, week: { pct: 40, resets }, shorts: [], acct: acctB }, codexLogin: acctA, quotas: [qA, qB] },
  };
  const calls = [];
  const makePanel = (s, extra = {}) => {
    const actions = new Map(), labels = new Map(), rows = new Map(), viewState = {};
    const node = new Proxy({}, { get: (_, method) => () => node });
    const el = () => node;
    const { subscriptionSettings } = functionsFrom(new URL("settings-subscriptions.js", import.meta.url), {
      ...mode, ...subscriptions, ...registry, C: shared(el), h_flex: el, v_flex: el, pathRow: el, toggle: el,
      section: el, caption: el,
      row: (_t, name, detail) => { rows.set(name, detail); return node; },
      button: (_t, id, label, action) => { actions.set(id, action); labels.set(id, label); return node; },
      shared: key => s[key], setShared: (key, value) => { s[key] = value; },
      home: () => "/demo", appHome: () => "D:/Demo App", app: () => null,
      checking: () => false, settings: () => ({}),
      exec: async (cmd, args, opts) => { calls.push([cmd, args, opts]); return { code: 0, stdout: '{"ok":true}' }; },
      ...extra,
    }, ["subscriptionSettings"]);
    const draw = () => { actions.clear(); labels.clear(); rows.clear(); subscriptionSettings(viewState, {}); };
    return { draw, actions, labels, rows, viewState };
  };
  const p = makePanel(state, { settings: () => ({ wsl: "Ubuntu" }) });
  p.draw();
  assert.equal(p.labels.get("switch-codex"), "Use this account");
  assert.equal(p.labels.get("switch-" + quotaId(qA)), "Signed in");
  assert.equal(p.rows.has("personal@example.com"), true);

  // Hiding emails hides addresses in Additional sources too.
  state[subscriptions.HIDE_CODEX_EMAILS] = true;
  p.draw();
  assert.equal(p.rows.has("personal@example.com"), false);
  // Nor is a part of one: the source's id has it, its label doesn't.
  assert.equal(p.rows.has("Codex · Personal"), true);
  assert.equal([...p.rows.keys()].some(name => name.includes("personal-111111")), false);
  delete state[subscriptions.HIDE_CODEX_EMAILS];

  // Switching in WSL uses wslpath -a -u under the 15s timeout and updates local login immediately without relabeling A's reading.
  const ev = events();
  p.draw();
  p.actions.get("switch-codex")(ev.cx);
  await ev.settle();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "sh");
  assert.equal(calls[0][1][3], "D:\\Demo App\\mods\\agent-usage\\codex-switch.mjs");
  assert.equal(calls[0][2].timeout, 15000);
  assert.equal(state[subscriptions.POLL_SOURCES].codexLogin, acctB);
  assert.equal(state["agent-usage.limits"].codex.acct, acctB);
  p.draw();
  assert.equal(p.labels.get("switch-codex"), "Signed in");
  assert.equal(p.labels.get("switch-" + quotaId(qA)), "Use this account");

  // Single saved account merged into Codex with no native login or reading still offers Use this account.
  const singleState = { "agent-usage.limits": { at: now, quotas: [qA] } };
  const pSingle = makePanel(singleState);
  pSingle.draw();
  assert.equal(pSingle.labels.get("switch-codex"), "Use this account");

  // A reading of an unknown account is not said to be the login's.
  const pUnknown = makePanel({ "agent-usage.limits": { at: now, codex: { at: now, week: { pct: 80, resets }, shorts: [] }, codexLogin: acctA, quotas: [qA, qB] } });
  pUnknown.draw();
  assert.equal(pUnknown.labels.has("switch-codex"), false);
  assert.equal(pUnknown.labels.get("switch-" + quotaId(qA)), "Signed in");

  // A collection that read the login before a switch and ended after it doesn't undo the switch.
  const late = { "agent-usage.limits": { at: now, codexLogin: acctA, codexLoginAt: now - 60_000, quotas: [qA, qB] },
    [subscriptions.POLL_SOURCES]: { codexLogin: acctB, codexLoginAt: now - 30_000 } };
  assert.equal(subscriptions.settingsSources(key => late[key]).codexLogin, acctB);
});

test("one Codex account only offers actions to sign in or restore its sidebar row", async () => {
  const a = acct(1), week = { pct: 25, resets };
  const saved = { v: 1, source: "vscode", provider: "codex", account: "work", acct: a, at: now, week };
  const doc = { rows: [], quotas: [saved], codexLogin: { acct: a, since: null },
    limits: { codex: { at: now, acct: a, week, primary: { pct: 12, windowMinutes: 300, resets: now + HOUR_MS } } } };
  const state = {}, labels = [];
  const node = new Proxy({}, { get: (_, k) => (...args) => {
    if (k === "when" && args[0]) args[1](node);
    return node;
  } });
  const mod = panel(state, { exec: async () => ({ code: 0, stdout: JSON.stringify(doc) }), h_flex: () => node,
    C: { control: (_t, _id, _action, options) => { labels.push(options.name); return node; } } });
  const controls = () => {
    labels.length = 0;
    mod.codexAccountControls({}, "codex");
    return [...labels];
  };
  await mod.collect(events().cx);
  assert.equal(mod.reading().rulers.length, 2);
  assert.equal(mod.reading().rulers.some(r => mod.hasAccountControls(r)), false);
  assert.deepEqual(controls(), []);
  mod.hideFromSidebar("codex");
  assert.deepEqual(controls(), ["Show in sidebar"]);
  assert.deepEqual(Array.from(mod.reading().rulers.filter(r => mod.hasAccountControls(r)), r => r.id), ["codex-week"]);
  mod.localCodexLogin = () => null;
  assert.deepEqual(controls(), ["Use this account", "Show in sidebar"]);
  mod.showInSidebar("codex");
  assert.deepEqual(controls(), ["Use this account"]);
  doc.quotas = [];
  await mod.collect(events().cx);
  assert.deepEqual(controls(), []);
});

test("a Codex row has its controls without a week, while it waits, and offers only a switch that can work", async () => {
  const acctA = acct(1), acctB = acct(2), acctC = acct(3);
  const saved = (account, a, windows) => ({ v: 1, source: "vscode", provider: "codex", account, label: "Codex · " + account, acct: a, at: now, ...windows });
  const qA = saved("personal", acctA, { week: { pct: 80, resets } });
  const five = saved("work", acctB, { fiveHour: { pct: 20, resets: now + HOUR_MS } });
  const ended = { ...saved("old", acctC, { week: { pct: 50, resets: now - HOUR_MS } }), at: now - 2 * HOUR_MS };
  const omp = { ...saved("other", acct(4), { week: { pct: 5, resets } }), source: "omp" };
  const doc = { rows: [], quotas: [qA, five, ended, omp], codexLogin: { acct: acctA, since: null }, limits: {} };
  const words = [];
  const el = () => { const node = new Proxy({}, { get: (_, k) => (...a) => { if (k === "child" && typeof a[0] === "string") words.push(a[0]); if (k === "when" && a[0]) a[1](node); return node; } }); return node; };
  const mod = panel({}, { exec: async () => ({ code: 0, stdout: JSON.stringify(doc) }), h_flex: el, C: { control: el } });
  await mod.collect(events().cx);
  const { rulers, waiting } = mod.reading();
  assert.deepEqual(Array.from(rulers.filter(r => mod.hasAccountControls(r)), r => r.agent).sort(), ["codex", quotaId(five), quotaId(omp)].sort());
  assert.deepEqual(Array.from(waiting), [quotaId(ended)]);
  const chips = id => { words.length = 0; mod.codexAccountControls({}, id); return words[0]; };
  assert.equal(chips("codex"), "Signed in");
  assert.equal(chips(quotaId(five)), "Use this account");
  assert.equal(chips(quotaId(ended)), "Use this account");
  assert.notEqual(chips(quotaId(omp)), "Use this account");
});

test("each subscription has its own rows and Copilot Free balances stay together", () => {
  const mod = panel({});
  const week = agent => ({ agent, week: true, id: agent + "-week" });
  const short = hours => ({ agent: "codex", windowMs: hours * HOUR_MS, id: hours + "h" });
  const work = "q:codex:vscode:work";
  const month = { agent: "copilot", week: true, id: "month" };
  const chat = { agent: "copilot", balance: {}, id: "chat" };
  const completions = { agent: "copilot", balance: {}, id: "completions" };
  const rulers = [week("claude"), week("codex"), month, week(work), short(6), chat, completions];
  mod.reading = () => ({ rulers });
  const rows = width => Array.from(mod.rulerRows(width), row => Array.from(row, r => r.id));
  const wide = [["claude-week"], ["6h", "codex-week"], [work + "-week"], ["month"], ["chat", "completions"]];
  assert.deepEqual(rows(1076), wide);
  assert.deepEqual(rows(1075), wide.flat().map(id => [id]));
  rulers.push(short(1));
  assert.deepEqual(rows(1200), [wide[0], ["1h"], ...wide.slice(1)]);
});

test("dashboard Hide names immediately masks saved Codex account labels and switch keeps readings separate from local login", async () => {
  const acctA = acct(1), acctB = acct(2);
  const qA = { v: 1, source: "vscode", provider: "codex", account: "personal-111111", label: "Codex · Personal", email: "personal@example.com", acct: acctA, at: now, week: { pct: 80, resets } };
  const qB = { v: 1, source: "vscode", provider: "codex", account: "work-222222", label: "Codex · Work", email: "work@example.com", acct: acctB, at: now, week: { pct: 15, resets } };
  const state = {};
  const calls = [];
  const doc = {
    rows: [], quotas: [qA, qB],
    codexLogin: { acct: acctA, since: null },
    limits: { codex: { at: now, week: { pct: 80, resets, trail: [[now, 80]], samples: [[now, 80]] }, acct: acctA } },
  };
  const mod = panel(state, {
    checking: () => false,
    appHome: () => "D:/Demo App",
    settings: () => ({ wsl: "Ubuntu" }),
    sh: async (args, opts) => {
      if (args.includes("--acct")) {
        calls.push([args, opts]);
        return { code: 0, stdout: '{"ok":true}' };
      }
      return { code: 0, stdout: JSON.stringify(doc) };
    },
    exec: async () => ({ code: 0, stdout: JSON.stringify(doc) }),
  });
  await mod.collect(events().cx);
  // Collected with names visible: raw label shown.
  assert.equal(mod.reading().rulers.some(r => r.name.includes("Personal") || r.name.includes("Work")), true);
  // Flip Hide names without rescanning: unnamed saved Codex account is immediately masked!
  mod.flipNames();
  const maskedNames = mod.reading().rulers.map(r => r.name);
  assert.equal(maskedNames.some(n => n.includes("Work") || n.includes("Personal")), false);
  // Flip back: real name returns.
  mod.flipNames();
  assert.equal(mod.reading().rulers.some(r => r.name.includes("Work")), true);

  // Local login vs remote reading: simulate remote B on snap.acct.codex while local codexLogin is A.
  mod.snap = { ...mod.snap, acct: { ...mod.snap.acct, codex: acctB }, codexLogin: acctA };
  assert.equal(mod.signedInCodex("codex"), false);
  assert.equal(mod.signedInCodex(quotaId(qB)), false);

  // Switch to B while collect fails: previous A readings remain untouched while local login updates to B.
  mod.snap = { ...mod.snap, acct: { ...mod.snap.acct, codex: acctA }, codexLogin: acctA };
  mod.collect = async () => {}; // Simulate early return / failed refresh.
  await mod.useCodexAccount(quotaId(qB), events().cx);
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0][3], "D:\\Demo App\\mods\\agent-usage\\codex-switch.mjs");
  assert.equal(calls[0][1].timeout, 15000);
  assert.equal(state[subscriptions.CODEX_BUSY], null); // marked while it ran, and free again
  // Readings stay attached to A, while local login state updated to B!
  assert.equal(mod.snap.acct.codex, acctA);
  assert.equal(mod.localCodexLogin(), acctB);
  assert.equal(mod.signedInCodex(quotaId(qB)), true);
  assert.equal(mod.signedInCodex("codex"), false);

  // A snapshot saved after the switch, with the login read before it, doesn't undo the switch.
  const switched = mod.switchedCodex.at;
  mod.snap = { ...mod.snap, at: switched + 60_000, codexLogin: acctA, codexLoginAt: switched - 1000 };
  assert.equal(mod.localCodexLogin(), acctB);
  mod.snap = { ...mod.snap, codexLoginAt: switched + 1000 };
  assert.equal(mod.localCodexLogin(), acctA);

  // Primary and the sidebar's hidden accounts follow the account, whichever row it has.
  const primary = (login) => {
    mod.focus = null;
    mod.switchedCodex = null;
    mod.snap = { ...mod.snap, acct: { ...mod.snap.acct, codex: login }, codexLogin: login, codexLoginAt: Date.now() + 1000, quotas: login === acctA ? [qA, qB] : [qB, qA] };
    return mod.primaryCodex();
  };
  assert.equal(primary(acctA), "codex"); // no choice: the signed-in row
  assert.equal(primary(acctB), "codex");
  primary(acctA);
  mod.setCodexPrimary(quotaId(qB));
  assert.equal(state[subscriptions.CODEX_PRIMARY], "acct:" + acctB);
  assert.equal(primary(acctA), quotaId(qB));
  assert.equal(mod.focused(), quotaId(qB));
  assert.equal(primary(acctB), "codex");
  // A row id from before stands for its account, and one that is gone for the signed-in row.
  state[subscriptions.CODEX_PRIMARY] = quotaId(qB);
  assert.equal(primary(acctB), "codex");
  assert.equal(primary(acctA), quotaId(qB));
  state[subscriptions.CODEX_PRIMARY] = "q:codex:vscode:gone-333333";
  assert.equal(primary(acctA), "codex");
  // Read by omp too and linked: the row of the link's end is the one drawn.
  const omp = { ...qB, source: "omp", account: "b", label: undefined, email: undefined };
  state[QUOTA_LINKS] = { [quotaId(omp)]: quotaId(qB) };
  for (const key of ["acct:" + acctB, quotaId(qB), quotaId(omp)]) {
    state[subscriptions.CODEX_PRIMARY] = key;
    mod.snap = { ...mod.snap, quotas: [qA, omp, qB] };
    assert.equal(mod.primaryCodex(), quotaId(qB));
    assert.equal(mod.focused(), quotaId(qB));
  }
  state[QUOTA_LINKS] = {};
  state[subscriptions.CODEX_PRIMARY] = "codex";
  primary(acctA);
  // Not while a tab changes the login: its Codex has not read it yet.
  state[subscriptions.CODEX_BUSY] = { terminal: null, at: Date.now() };
  await mod.useCodexAccount(quotaId(qB), events().cx);
  assert.equal(calls.length, 1);
  assert.equal(mod.switchError, subscriptions.CODEX_WAIT);
  state[subscriptions.CODEX_BUSY] = null;
  mod.hideFromSidebar("codex");
  assert.deepEqual({ ...state[subscriptions.SIDEBAR_HIDDEN] }, { ["acct:" + acctA]: true });
  primary(acctB);
  mod.showInSidebar(quotaId(qA));
  assert.deepEqual({ ...state[subscriptions.SIDEBAR_HIDDEN] }, {});
  primary(acctA);

  // A reading of an unknown account is not named for the login or a saved account.
  mod.snap = { ...mod.snap, acct: { ...mod.snap.acct, codex: undefined } };
  assert.equal(mod.codexRowAcct("codex"), null);
  assert.equal(mod.signedInCodex("codex"), false);
});
