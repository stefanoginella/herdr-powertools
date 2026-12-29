import { test } from "node:test";
import assert from "node:assert/strict";
import { leadPane } from "./asleep.js";

const shell = { terminal: "t1", title: "zsh", program: { name: "zsh" } }, resting = { terminal: "t2", title: "sh", program: { name: "sh" } };
const agent = { terminal: "t3", title: "Work", program: { name: "Claude Code", agent: true, icon: "claude.svg" } };
const terminals = [{ address: "t1" }, { address: "t2", labels: { "powertools.sleep": '{"name":"Fix the tests"}' } }, { address: "t3" }];

test("a sleeping agent gives its tab its name and a moon, wherever its pane is", () => {
  for (const panes of [[shell, resting], [resting, shell]]) {
    const lead = leadPane(panes, terminals);
    assert.deepEqual([lead.terminal, lead.title, lead.program.agent, lead.program.icon], ["t2", "Fix the tests", true, "mods/tabs-names/moon.svg"]);
  }
});

test("a running agent comes first, even with a label left on it", () => {
  assert.equal(leadPane([shell, resting, agent], terminals), agent);
  assert.equal(leadPane([agent], [{ address: "t3", labels: { "powertools.sleep": "{}" } }]), agent);
});

test("without one, the first pane, or none in an empty tab", () => {
  assert.equal(leadPane([shell], terminals), shell);
  assert.equal(leadPane([], terminals), undefined);
});
