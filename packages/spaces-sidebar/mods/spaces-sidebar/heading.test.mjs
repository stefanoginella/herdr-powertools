import test from "node:test";
import assert from "node:assert/strict";
import { view, functionsFrom } from "../../../../docs/tests/mod-view.mjs";

test("the pinned stats follow the top machine and leave the active space visible", () => {
  let width = 268, machine = null, read = true, y = 0, enabled = true, connected = true;
  const element = () => {
    const props = {}, kids = [];
    const el = new Proxy({}, { get: (_, key) => key === "props" ? props : key === "kids" ? kids : (a, b) => {
      if (key === "when" && a) b(el);
      else if (key === "child") kids.push(a);
      else if (key === "children") kids.push(...a);
      else props[key] = a;
      return el;
    } });
    return el;
  };
  const texts = el => typeof el === "string" ? [el] : (el?.kids ?? []).flatMap(texts);
  const off = { enabled: () => false, waiting: () => false };
  const panel = view(new URL("./main.js", import.meta.url), {
    h_flex: element, v_flex: element, div: element, svg: element, C: { icon: (_t, _id, _path, tip) => tip, chrome: name => name },
    model: {}, stacks: off, opening: off, checking: () => true, theme: () => ({}), layoutOptions: () => ({}),
    layout: () => ({ children: [{ id: "sidebar", size: { px: width } }] }), window: () => null,
    shared: key => key === "stats" ? { read } : key === "powertools.features" ? { machine_stats: enabled } : undefined, names: { hidden: () => false, machine: m => m },
    spaces: () => [], agents: () => [], terminals: () => [], marks: () => ({}), under: () => false,
    machines: () => [{ name: null, layout: "ready" }, ...(machine ? [{ name: machine, layout: "ready" }] : [])],
    agentSnapshot: () => ({ activity: new Map() }), agentOrder() {}, setAgentOrder() {},
    STATS_KEY: "stats", currentStats: (value, m) => value.read ? { of: m ?? "local" } : null,
    statsRow: (s, t, { hideBars }) => (hideBars ? "compact " : "row ") + s.of, statsSide: s => s && "side " + s.of,
  });
  panel.assignColors = () => {};
  panel.arrange = () => [];
  panel.section = () => [];
  panel.rebuilt = () => false;
  Object.assign(panel, { agentsUnder: { tasks: { observe() {} } }, shown: new Set(), folded: new Set(), reconnecting: {}, machines: [] });
  const { StatsScroll } = functionsFrom(new URL("./stats-scroll.js", import.meta.url),
    { v_flex: element, settings: () => ({ zoom: 2 }) }, ["StatsScroll"]);
  const reveals = [];
  panel.scroll = {
    offset: () => ({ y }), scroll_to_item: at => reveals.push(at),
    content_size: () => ({ height: 900 }), viewport_size: () => ({ height: 300 }),
  };
  panel.statsScroll = new StatsScroll(panel.scroll);
  let redraws = 0;
  const pending = [];
  const cx = { notify() { redraws++; }, timer: { after(_ms, fn) { pending.push(fn); return fn; } } };
  const settle = () => { for (const fn of pending.splice(0)) fn(cx); };
  const draw = () => {
    panel.machines = machine ? [{ name: machine, state: connected ? "connected" : "asleep" }] : [];
    const [head, body] = panel.render(cx).kids;
    const list = body.kids.at(-1), fixed = body.kids.length > 1 ? body.kids[0] : null;
    return { head: texts(head), list: texts(list), fixed: texts(fixed), body, rows: list.kids };
  };
  const buttons = ["New folder…", "New space"];

  let now = draw();
  assert.deepEqual(now.head, ["Spaces", "side local", ...buttons]);
  assert.deepEqual(now.fixed, ["row local"]);
  assert.ok(!now.list.includes("row local"));
  assert.ok(!now.list.includes("This computer"));
  // The pinned row stays outside the scroll area.
  panel.section = () => [{ el: "space", reveal: true }];
  now = draw();
  assert.deepEqual(now.list, ["space"]);
  assert.equal(panel.activeAt, 1);
  settle();
  now.body.kids.at(-1).props.on_scroll_wheel({}, cx);
  y = 16;
  settle();
  assert.equal(redraws, 1);
  assert.deepEqual(draw().fixed, ["compact local"]);
  y = 5;
  assert.deepEqual(draw().fixed, ["compact local"]);
  assert.deepEqual(reveals, [1]);
  y = 0;
  assert.deepEqual(draw().fixed, ["row local"]);
  panel.section = () => [];

  // Before the first read, and on the rail.
  enabled = false;
  assert.deepEqual(draw().fixed, []);
  enabled = true;
  read = false;
  assert.deepEqual(draw().fixed, []);
  assert.deepEqual(draw().head, ["Spaces", ...buttons]);
  read = true;
  width = 44;
  assert.deepEqual(draw().fixed, []);
  assert.deepEqual(draw().head, ["New space"]);
  width = 160;
  now = draw();
  assert.deepEqual(now.head, ["Spaces", ...buttons]);
  assert.deepEqual(now.fixed, ["side local", "row local"]);
  width = 268;

  // With another machine each has a header with its own figures.
  machine = "vps";
  now = draw();
  assert.deepEqual(now.head, ["Spaces", ...buttons]);
  assert.deepEqual(now.fixed, ["This computer", "side local", "row local"]);
  assert.deepEqual(now.list.filter(x => /^(This|vps|side|row)/.test(x)), ["vps", "side vps", "row vps"]);
  // A wrapped header and a mix of spaces and tasks. Sizes are window pixels.
  now.body.kids[0].props.on_size_change({ height: 160 }, cx);
  now.rows[0].props.on_size_change({ height: 320 }, cx);
  now.rows[3].props.on_size_change({ height: 112 }, cx);
  y = 192;
  now = draw();
  assert.equal(now.body.kids[0].props.mt, -32);
  assert.equal(now.body.kids[1].props.pt, 32);
  y = 260;
  now = draw();
  assert.deepEqual(now.fixed, ["vps", "side vps", "compact vps"]);
  assert.ok(!now.list.includes("vps"));
  // Selecting the first local space from a remote section needs a second
  // reveal once the local header moves out of the scrolling list.
  panel.section = (_top, _t, _collapsed, m) => [{ el: "space", reveal: m === null }];
  draw();
  y = 80;
  settle();
  draw();
  assert.deepEqual(reveals.slice(-2), [2, 1]);
  y = 0;
  settle();
  now = draw();
  const count = reveals.length;
  // A scrollbar drag across the same boundary must leave the user there.
  now.body.kids.at(-1).props.on_window_mouse_move({ pressed_button: "left" }, cx);
  y = 260;
  settle();
  assert.deepEqual(draw().fixed, ["vps", "side vps", "compact vps"]);
  assert.equal(reveals.length, count);
  connected = false;
  assert.deepEqual(draw().fixed, ["vps", "asleep"]);
  y = 0;
  assert.deepEqual(draw().fixed, ["This computer", "side local", "row local"]);
  now.body.props.on_size_change({ height: 180 }, cx);
  assert.deepEqual(draw().fixed, []);
  assert.ok(draw().list.includes("row local"));
});


test("the header moves with the incoming machine, including a folded section and fractional zoom", () => {
  const { pinAt } = functionsFrom(new URL("./stats-scroll.js", import.meta.url), {}, ["pinAt"]);
  const groups = [
    { machine: null, head: 55.625, body: 840 },
    { machine: "folded", head: 26, body: 0 },
    { machine: "last", head: 80, body: 70 },
  ];
  const pin = y => pinAt(groups, y, 150, null);
  assert.equal(pin(840).push, 0);
  assert.equal(pin(867.5).push, 27.5);
  assert.equal(pin(895.62).machine, "folded");
  assert.equal(pin(904).push, 8.375);
  assert.equal(pin(921.63).machine, "last");
  assert.equal(pin(992).push, 0);
  assert.equal(pinAt(groups, 930, 100, null), null);
});

test("a wheel turn over a list that fits keeps the bars visible", () => {
  const { StatsScroll } = functionsFrom(new URL("./stats-scroll.js", import.meta.url), {}, ["StatsScroll"]);
  const tracker = new StatsScroll({
    offset: () => ({ y: 30 }), content_size: () => ({ height: 200 }), viewport_size: () => ({ height: 200 }),
  });
  tracker.groups = [{ machine: null, head: 55, body: 80 }];
  assert.equal(tracker.position().hide, false);
});
