import test from "node:test";
import assert from "node:assert/strict";
import { events, view } from "../../../../docs/tests/mod-view.mjs";
import { AGENTS, AGENT_IDS, agentsOn } from "./usage-agents.js";
import { HOUR_MS, WEEK_MS } from "./pace.js";
import { byDanger, limitBlock, verdict, widgetRows } from "./limits.js";
import * as rules from "./model-rules.js";

const source = name => new URL(name, import.meta.url);
const dashboard = "agent-usage.limits";

test("the widget applies switches on redraw and ignores a poll for the old selection", async () => {
  const { cx, settle } = events();
  const now = Date.now(), week = { at: now, pct: 0, resets: now + WEEK_MS };
  const state = { [dashboard]: { at: now, claude: week, codex: { week }, copilot: { ...week, start: now - WEEK_MS } } };
  const shared = key => state[key];
  const mod = view(source("glance.js"), { shared, checking: () => true, AGENTS, agentsOn, widgetRows,
    theme: () => ({}), layout: () => null });
  mod.init(cx, "side");
  mod.side = (_t, rows) => rows.map(r => r.agent);
  const polls = [];
  mod.readLimits = async on => { polls.push(AGENT_IDS.filter(on)); return {}; };
  mod.readClaude = async () => week;
  mod.readCopilot = async () => state[dashboard].copilot;
  let release;
  mod.readCodex = () => new Promise(resolve => { release = resolve; });
  assert.deepEqual(mod.render(cx), AGENT_IDS);
  const old = mod.look(cx, true);
  state["agent-usage.codex"] = false;
  assert.deepEqual(mod.render(cx), ["claude", "copilot"]);
  await settle();
  release({ week: { ...week, pct: 99 } });
  await old;
  state["agent-usage.codex"] = true;
  mod.readCodex = async () => ({ week });
  assert.deepEqual(mod.render(cx), AGENT_IDS);
  assert.equal(mod.shown[1].pct, 0);
  await settle();
  assert.deepEqual(polls, [AGENT_IDS, ["claude", "copilot"], AGENT_IDS]);
});

test("the open panel discards a superseded collection and refreshes the latest switches once", async () => {
  const { cx, settle } = events();
  const state = {};
  const shared = k => state[k];
  let finish;
  const mod = view(source("main.js"), { ...rules, HOUR_MS, AGENT_LIST: AGENTS, AGENT_IDS, agentsOn, shared,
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
  assert.deepEqual(attempts, [["copilot"]]);
});

test("the panel retires a known quota on reset and shows the new week's zero", () => {
  let now = Date.now();
  const reset = now + 60_000;
  const mod = view(source("main.js"), { HOUR_MS, AGENT_LIST: AGENTS, AGENT_IDS, WEEK_MS, byDanger, limitBlock, verdict,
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
