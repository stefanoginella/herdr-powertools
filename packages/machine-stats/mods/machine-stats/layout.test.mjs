// node --test packages/machine-stats/mods/machine-stats/layout.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const layout = JSON.parse(readFileSync(new URL("../../../../layouts/herdr-powertools.json", import.meta.url), "utf8"));

test("the Power Tools layout loads without this package: the switch can hide its block", () => {
  // Herdr asks for the mod of every block unless the block is hidden in the file or the `set`
  // of some option hides it or a node above it (Spotify Mini's notes, issue #19).
  const hideable = new Set(Object.values(layout.options ?? {}).flatMap(option => Object.values(option.set ?? {}))
    .flatMap(patches => Object.entries(patches)).filter(([, patch]) => patch.hidden === true).map(([id]) => id));
  const required = [], blocks = [];
  const visit = (node, optional) => {
    optional ||= node.hidden === true || hideable.has(node.id);
    if (node.content?.mod === "machine-stats") { blocks.push(node.id); if (!optional) required.push(node.id); }
    for (const child of node.children ?? []) visit(child, optional);
  };
  visit(layout, false);
  assert.deepEqual(blocks, ["machine-stats"]);
  assert.deepEqual(required, []);
  // The mod is named nowhere but in that block.
  assert.equal(JSON.stringify(layout).split('"mod":"machine-stats"').length - 1, blocks.length);
  assert.deepEqual(layout.options.machine_stats.set, { off: { "machine-stats": { hidden: true } } });
});

test("the collector block takes no room and draws nothing", () => {
  const find = (node) => node.id === "machine-stats" ? node : (node.children ?? []).map(find).find(Boolean);
  const block = find(layout);
  assert.deepEqual(block.size, { px: 0 });
  assert.equal(block.content.props.headless, true);
});

test("the options: on by default, every 10 s by default, nothing faster", () => {
  assert.equal(layout.options.machine_stats.kind, "switch");
  assert.equal(layout.options.machine_stats.default, true);
  const every = layout.options.stats_interval;
  assert.equal(every.kind, "choice");
  assert.equal(every.default, "10");
  assert.ok(every.choices.every(c => Number(c.value) >= 10), "no choice under 10 s");
  assert.ok(every.choices.some(c => c.value === every.default));
});
