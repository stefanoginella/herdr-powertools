import * as mode from "./usage-mode.js";
import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { events, functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";
import { AGENTS, AGENT_IDS, COLLECT_DEVCONTAINERS, QUOTA_AGENTS, QUOTA_AGENT_IDS, agentKey, agentOf, agentsOn, quotaAgentsOn } from "./usage-agents.js";
import * as reduce from "./reduce.js";
import { HOUR_MS, WEEK_MS } from "./pace.js";
import { byDanger, limitBlock, verdict, widgetRows } from "./limits.js";
import * as rules from "./model-rules.js";
import { mergeAgy, codexFiveHour, settingsSources, POLL_SOURCES, quotaPrefs, collectionKey, quotaFlags, subscriptionName, linkedViewAt } from "./subscriptions.js";

const source = name => new URL(name, import.meta.url);
const dashboard = "agent-usage.limits";
const panel = { ...mode, layoutOptions: () => ({}), codexFiveHour, quotaPrefs, collectionKey, quotaFlags, subscriptionName, linkedViewAt, shared: () => undefined, AGENT_LIST: AGENTS, AGENT_IDS, COLLECT_DEVCONTAINERS, QUOTA_AGENT_IDS, agentOf, agentsOn, HOUR_MS, WEEK_MS };

test("the widget applies switches on redraw and ignores a poll for the old selection", async () => {
  const { cx, settle } = events();
  const now = Date.now(), week = { at: now, pct: 0, resets: now + WEEK_MS };
  const state = { [dashboard]: { at: now, claude: week, codex: { week }, copilot: { ...week, start: now - WEEK_MS }, agy: week },
    "agent-usage.agyQuotaNetwork": true };
  const shared = key => state[key];
  const mod = view(source("glance.js"), { layoutOptions: () => ({}), shared, mergeAgy, codexFiveHour, settingsSources, POLL_SOURCES, setShared: (key, value) => { state[key] = value; }, checking: () => true, app: () => ({ active: true }), AGENTS, quotaAgentsOn, quotaPrefs, widgetRows,
    theme: () => ({}), layout: () => null });
  mod.init(cx, "side");
  mod.side = (_t, rows) => rows.map(r => r.agent);
  const polls = [];
  mod.readLimits = async on => { polls.push(AGENT_IDS.filter(on)); return {}; };
  mod.readClaude = async () => week;
  mod.readAgy = async () => week;
  let release;
  mod.readCodex = () => new Promise(resolve => { release = resolve; });
  assert.deepEqual(mod.render(cx), QUOTA_AGENT_IDS);
  state["agent-usage.opencode"] = false;
  assert.deepEqual(mod.render(cx), QUOTA_AGENT_IDS);
  await settle();
  assert.deepEqual(polls, []);
  const old = mod.look(cx, true);
  state["agent-usage.codex"] = false;
  const withoutCodex = QUOTA_AGENT_IDS.filter(id => id !== "codex");
  assert.deepEqual(mod.render(cx), withoutCodex);
  await settle();
  release({ week: { ...week, pct: 99 } });
  await old;
  state["agent-usage.codex"] = true;
  mod.readCodex = async () => ({ week });
  assert.deepEqual(mod.render(cx), QUOTA_AGENT_IDS);
  assert.equal(mod.shown[1].pct, 0);
  await settle();
  assert.deepEqual(polls, [QUOTA_AGENT_IDS, withoutCodex, QUOTA_AGENT_IDS]);
});

test("publishing limits preserves disabled quotas and OpenCode uses a tinted icon", () => {
  let limits = { at: 1, claude: { pct: 12 } };
  const glyph = { text_color(color) { this.color = color; return this; }, w() { return this; }, h() { return this; }, flex_none() { return this; } };
  const { publishLimits } = functionsFrom(source("glance.js"), { QUOTA_AGENTS, shared: () => limits,
    setShared: (_key, next) => { limits = next; } }, ["publishLimits"]);
  const { agentIcon } = functionsFrom(source("usage-icon.js"), { AGENTS, theme: () => ({ foreground: "#abc" }),
    image: path => { glyph.path = path; return glyph; }, svg: path => { glyph.path = path; return glyph; } }, ["agentIcon"]);
  const quotas = [{ provider: "claude", source: "pi", week: { pct: 32, resets: 333, samples: [], trail: [[2, 32]] } }];
  publishLimits({ at: 2, agents: ["codex"], weeks: {}, quotas });
  assert.equal(limits.claude.pct, 12);
  assert.equal(limits.quotas[0].week.pct, 32);
  assert.equal(limits.quotas[0].week.trail, undefined);
  assert.equal(quotas[0].week.trail.length, 1);
  assert.equal(Object.hasOwn(limits, "opencode"), false);
  const icon = agentIcon("opencode", 11);
  assert.deepEqual([icon.path, icon.color], ["icons/opencode.svg", "#abc"]);
  assert.equal(agentIcon("q:claude:pi:demo", 11).path, "icons/claude.svg");
  assert.equal(agentIcon("q:unknown:client:demo", 11).path, "mods/agent-usage/other.svg");
});

test("the open panel discards a superseded collection and refreshes the latest switches once", async () => {
  const { cx, settle } = events();
  const state = {};
  const shared = k => state[k];
  let finish;
  const mod = view(source("main.js"), { ...rules, ...panel, shared,
    appHome: () => "/fixture", machines: () => [], exec: () => new Promise(resolve => { finish = resolve; }) });
  const old = mod.collect(cx);
  state["agent-usage.claude"] = false;
  state["agent-usage.codex"] = false;
  mod.followSettings(cx, agentsOn(shared));
  finish({ code: 0, stdout: "{}" });
  await old;
  assert.equal(mod.failed, null);
  assert.equal(mod.snap, undefined);
  const attempts = [];
  mod.collect = async () => { attempts.push(agentsOn(shared)); };
  mod.followSettings(cx, agentsOn(shared));
  mod.followSettings(cx, agentsOn(shared));
  await settle();
  assert.deepEqual(attempts, [AGENT_IDS.filter(id => id !== "claude" && id !== "codex")]);
});

test("the panel retires a known quota on reset and shows the new week's zero", () => {
  let now = Date.now();
  const reset = now + 60_000;
  const mod = view(source("main.js"), { ...panel, byDanger, limitBlock, verdict,
    Date: class extends Date { static now() { return now; } } });
  mod.version = 1;
  mod.snap = { at: now, weeks: { codex: { pct: 54, end: reset } } };
  assert.equal(mod.reading().rulers[0].block.pct, 54);
  now = reset;
  assert.equal(mod.weekly().length, 0);
  assert.deepEqual([...mod.reading().waiting], ["codex"]);
  mod.version++;
  mod.snap = { at: now, weeks: { codex: { pct: 0, end: now + WEEK_MS } } };
  assert.equal(mod.reading().waiting.length, 0);
  assert.equal(mod.reading().rulers[0].block.pct, 0);
});

test("an open panel retires each Copilot Free balance at its own reset", () => {
  let now = Date.now();
  const chatReset = now + HOUR_MS, completionsReset = now + 2 * HOUR_MS;
  const balance = resets => ({ pct: 25, remaining: 150, entitlement: 200, at: now,
    start: resets - 30 * 24 * HOUR_MS, resets });
  const free = { chat: balance(chatReset), completions: balance(completionsReset) };
  const mod = view(source("main.js"), { ...panel, byDanger, limitBlock, verdict,
    Date: class extends Date { static now() { return now; } } });
  mod.version = 1;
  mod.snap = { at: now, weeks: { copilot: { at: now, none: true, free } } };
  assert.deepEqual(Array.from(mod.reading().rulers, r => r.name), ["Copilot Chat", "Copilot Completions"]);
  assert.equal(mod.reading().verdicts[0].at, free.chat.at);
  now = chatReset;
  assert.deepEqual(Array.from(mod.reading().rulers, r => r.name), ["Copilot Completions"]);
  assert.equal(mod.reading().verdicts.length, 0);
  assert.equal(mod.reading().waiting.length, 0);
  now = completionsReset;
  assert.equal(mod.reading().rulers.length, 0);
  assert.deepEqual([...mod.reading().waiting], ["copilot"]);
});

test("a live agent's known program key wins, with its reported app as a fallback", () => {
  const { kindOf } = functionsFrom(source("main.js"), { ...panel, View: class {} }, ["kindOf"]);
  assert.equal(kindOf({ program: { key: "opencode" }, app: "claude" }), "opencode");
  assert.equal(kindOf({ app: "OpenCode" }), "opencode");
  assert.equal(kindOf({ program: { key: "agent" }, app: "claude-code" }), "claude");
  for (const app of ["pi", "cursor", "gemini"]) assert.equal(kindOf({ program: { key: app }, app }), null);
});

test("every host runs the collector from a file locally and through runRemote on connected machines", async () => {
  for (const platform of ["macos", "linux", "windows"]) {
    const local = [], remote = [];
    const answer = { code: 0, stdout: '{"rows":[]}', stderr: "" };
    const exec = async (cmd, argv, options) => { local.push([cmd, [...argv], options.timeout]); return answer; };
    const mod = view(source("main.js"), { ...panel, ...reduce, ...rules, seenList: rules.seen, byDanger, limitBlock,
      shared: key => ["agent-usage.opencode", "agent-usage.collectDevcontainers"].includes(key) ? false : undefined,
      app: () => ({ platform }), appHome: () => "/fixture", exec, readTextFile: async () => "collector source",
      machines: () => [{ name: null }, { name: "box", layout: "ready" }, { name: "offline", layout: "unavailable" }],
      runRemote: async (execute, machine, text, flags, options) => {
        remote.push([execute, machine, text, [...flags], options.tz, options.timeout]);
        return answer;
      },
      publishLimits() {} });
    Object.assign(mod, { localTz: "Asia/Seoul", pending: new Set(), shapes: new Map(), save: async () => {} });
    await mod.collect(events().cx);
    assert.equal(mod.failed, null, platform);
    const flags = ["--no-devcontainers", "--no-opencode"];
    assert.deepEqual(local, [["node", ["/fixture/mods/agent-usage/collect.mjs", ...flags], 120_000]]);
    assert.deepEqual(remote, [[exec, "box", "collector source", [...flags, "--no-quotas"], "Asia/Seoul", 120_000]]);
    assert.deepEqual(Array.from(mod.snap.machines, m => [m.name, m.ok]), [["box", true], ["offline", false]]);
  }
});

test("Models renders matching version 6 snapshots and scales bars to the largest registered group", async () => {
  const model = (name, share, fields = {}) => ({ name, share, priced: true, ...fields });
  const legacy = {
    claude: [model("Claude model", 0.1)], cgroup: { T: 10, cost: 2 },
    codex: [model("Codex model", 0.2)], xgroup: { T: 20, cost: 1, est: 1 },
    copilot: [model("Copilot model", 0.3, { pr: 3 })], pgroup: { T: 30, pr: 3, credits: true },
    other: [model("BYOK model", 0.1, { from: "copilot", priced: false })], ogroup: { T: 10, cost: 0 },
  };
  const snap = { v: 6, agents: ["claude", "codex", "copilot"], weeks: {}, ranges: { week: legacy } };
  const disabled = new Set(AGENT_IDS.filter(id => !snap.agents.includes(id)).map(agentKey));
  const headers = [], bars = [];
  function element() {
    const node = new Proxy({ text: "" }, { get: (state, method) => method === "text" ? state.text : arg => {
      if (method === "child" && typeof arg === "string") state.text = arg;
      return node;
    } });
    return node;
  }
  const mod = view(source("main.js"), { ...panel, ...rules, tokens: reduce.tokens,
    div: element, v_flex: element, shared: key => disabled.has(key) ? false : undefined,
    readTextFile: async () => JSON.stringify(snap), home: () => "/fixture" });
  mod.title = element;
  mod.groupHead = (_t, id, _name, _icon, figures) => { headers.push([id, figures[1].text]); return element(); };
  mod.barRow = (_t, row) => { bars.push([Array.from(row.name, n => n.text), row.bar]); return element(); };
  await mod.restore(events().cx);
  mod.models({}, mod.snap.ranges.week, {});
  assert.deepEqual(headers, [["claude", "$2"], ["codex", "≈$1"], ["copilot", "≈ 3 credits"], ["other", ""]]);
  assert.deepEqual(bars.at(-1)[0], ["BYOK model", "Copilot (BYOK), no price"]);
  headers.length = bars.length = 0;
  const byAgent = { opencode: { T: 75, cost: 7, models: [model("Local model", 0.75, { priced: false })] },
    claude: { ...legacy.cgroup, models: legacy.claude } };
  mod.models({}, { byAgent, codex: legacy.codex, xgroup: legacy.xgroup }, {});
  assert.deepEqual(headers, [["claude", "$2"], ["codex", "≈$1"], ["opencode", "$7"]]);
  assert.deepEqual(bars, [[["Claude model"], 0.1 / 0.75], [["Codex model"], 0.2 / 0.75], [["Local model", "no price"], 1]]);
});

test("Agent Usage off blocks direct opens, refresh and a remote launch pending the script read", async () => {
  const options = { agent_usage: false };
  let local = 0, remote = 0, release;
  const mod = view(source("main.js"), { ...panel, ...rules, props: () => ({ overlay: "test" }),
    shared: key => key === "powertools.features" ? options : undefined, appHome: () => "/fixture", machines: () => [{ name: "test", layout: "ready" }],
    exec: async () => { local++; return { code: 0, stdout: "{}" }; },
    readTextFile: () => new Promise(resolve => { release = resolve; }),
    runRemote: async () => { remote++; } });
  const { cx } = events();
  mod.init({}, cx);
  await mod.collect(cx);
  assert.equal(local, 0);
  options.agent_usage = true;
  const pending = mod.collect(cx);
  assert.equal(local, 1);
  options.agent_usage = false;
  release("collector");
  await pending;
  assert.equal(remote, 0);
  assert.equal(mod.snap, undefined);
  assert.equal(mod.failed, null);
});

test("the Agent Usage block starts hidden until the status row checks the saved preference", () => {
  const layout = JSON.parse(readFileSync(new URL("../../../../layouts/herdr-powertools.json", import.meta.url), "utf8"));
  const find = node => node.id === "usage-side" ? node : node.children?.map(find).find(Boolean);
  assert.equal(find(layout).hidden, true);
  assert.equal(layout.options.agent_usage, undefined);
});

test("a fast mode round trip invalidates remote preparation and pending full results", async () => {
  for (const stage of ["copy", "reduce"]) {
    const { cx } = events();
    const state = {};
    const shared = key => state[key], setShared = (key, value) => { state[key] = value; };
    let remote = 0, saves = 0, published = 0, release, started;
    const pending = new Promise(resolve => { release = resolve; });
    const waiting = new Promise(resolve => { started = resolve; });
    const answer = { code: 0, stdout: '{"rows":[]}' };
    const mod = view(source("main.js"), { ...panel, ...rules, ...reduce, shared, setShared,
      appHome: () => "/fixture", machines: () => stage === "copy" ? [{ name: "test", layout: "ready" }] : [],
      exec: async () => answer, readTextFile: () => { started(); return pending; },
      runRemote: async () => { remote++; return answer; }, publishLimits: () => { published++; } });
    mod.revision = mode.modeRevision(shared);
    mod.save = async () => { saves++; };
    if (stage === "reduce") cx.sleep = () => { started(); return pending; };
    const old = mod.collect(cx);
    await waiting;
    mode.toggleMode(shared, setShared);
    mode.toggleMode(shared, setShared);
    release("script");
    await old;
    assert.equal(mod.failed, null);
    assert.equal(mod.snap, undefined);
    assert.deepEqual([remote, saves, published], [0, 0, 0]);
  }
});
