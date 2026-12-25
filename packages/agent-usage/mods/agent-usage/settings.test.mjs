import * as schedule from "./forecast-schedule.js";
import * as mode from "./usage-mode.js";
import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { events, view, functionsFrom } from "../../../../docs/tests/mod-view.mjs";
import { controls } from "../../../../docs/tests/usage-host.mjs";
import * as rules from "./model-rules.js";
import * as registry from "./usage-agents.js";

const moduleOf = name => new URL(name + ".js", import.meta.url);
const plain = x => JSON.parse(JSON.stringify(x));

function host(state) {
  const clicks = new Map(), rows = new Map(), actions = new Map();
  function element() {
    let id;
    const node = new Proxy({}, { get: (_, method) => (a, b) => {
      if (method === "id") id = a;
      if (method === "on_click") clicks.set(id, a);
      if (method === "on_action") actions.set(a, b);
      if (method === "when" && a) b(node);
      return node;
    } });
    return node;
  }
  const InputState = {
    new({ value }) {
      return { value: () => value, set_value: v => { value = v; }, focus() {}, release() {},
        on(event, handler) { this[event] = handler; } };
    },
  };
  return {
    ...mode, ...rules, ...registry, HOUR_MS: 3600000, AGENT_LIST: registry.AGENTS, seenList: rules.seen, InputState, rows, clicks, actions, C: controls(element),
    shared: key => state[key], setShared: (key, value) => { state[key] = value; },
    v_flex: element, h_flex: element, div: element, svg: element, input: element, section: element,
    segmented: element, caption: element, agentIcon: element,
    button: (_t, id, label, action) => { clicks.set(id, action); return element(); },
    toggle: (_t, id, label, on, click) => ({ id, label, on, click }),
    row: (_t, name, detail, control) => { rows.set(name, { detail, control }); return element(); },
  };
}

test("Collection toggles local and remote scans with the existing keys, independently of online permissions", () => {
  const state = { [registry.COPILOT_QUOTA_NETWORK]: true, [registry.COLLECT_DEVCONTAINERS]: false };
  const h = host(state);
  const { collectionSettings } = functionsFrom(moduleOf("settings-collection"), h, ["collectionSettings"]);
  collectionSettings({});
  const { detail, control } = h.rows.get("OpenCode");
  assert.equal(detail, "~/.local/share/opencode. Usage only, no limit.");
  assert.equal(control.on, true);
  assert.equal(h.rows.get("Collect devcontainer usage").control.on, false);
  h.rows.get("Collect devcontainer usage").control.click();
  control.click();
  collectionSettings({});
  assert.equal(h.rows.get("OpenCode").control.label, "Read OpenCode");
  assert.equal(h.rows.get("Codex").control.on, true);
  assert.deepEqual(state, { "agent-usage.opencode": false, "agent-usage.collectDevcontainers": true,
    "agent-usage.copilotQuotaNetwork": true });
});

test("Collection offers Vibe only when the installed collector supports it", () => {
  const state = {}, h = host(state);
  const { collectionSettings } = functionsFrom(moduleOf("settings-collection"), h, ["collectionSettings"]);
  collectionSettings({}, null, { mistral: false });
  assert.equal(h.rows.get("Mistral Vibe")?.control?.click, undefined);
  assert.ok(h.rows.get("Codex").control.click);
  collectionSettings({}, null, { mistral: true });
  h.rows.get("Mistral Vibe").control.click();
  assert.equal(state["agent-usage.mistral"], false);
});

test("model choices, pattern prices, validation and removal use the original keys", () => {
  const state = { [rules.RULES]: { "Qwen*": "other" }, [rules.PRICES]: { "qwen*": { in: 1, out: 2 } } };
  const h = host(state), { cx } = events();
  const models = view(moduleOf("settings-models"), h);
  models.init();
  models.setRule("qwen*", "agent");
  assert.deepEqual(plain(state[rules.RULES]), { "qwen*": "agent" });
  models.pattern.set_value("***");
  models.pattern.submit({}, cx);
  assert.match(models.usageError, /pattern/);
  models.pattern.set_value("Local-*");
  models.pattern.submit({}, cx);
  assert.equal(state[rules.RULES]["Local-*"], "other");
  models.render({});
  h.clicks.get("pattern-local-*-price")(cx);
  models.price.in.set_value("$1,5");
  models.price.out.set_value("-1");
  models.price.out.submit({}, cx);
  assert.match(models.usageError, /output/);
  assert.equal(state[rules.PRICES]["Local-*"], undefined);
  models.price.out.set_value("0");
  models.price.cached.set_value("0.5");
  models.price.out.submit({}, cx);
  assert.deepEqual(plain(state[rules.PRICES]["Local-*"]), { in: 1.5, cached: 0.5, out: 0 });
  models.render({});
  h.clicks.get("pattern-local-*-remove")(cx);
  assert.deepEqual(plain(state[rules.PRICES]), { "qwen*": { in: 1, out: 2 } });
  assert.deepEqual(plain(state[rules.RULES]), { "qwen*": "agent" });
});

test("dashboard links open the requested settings without starting another collector or losing a filter", () => {
  const state = { [rules.SEEN]: [{ agent: "claude", model: "same", auto: true }, { agent: "codex", model: "same", auto: true }] };
  const h = host(state), { cx } = events(), opened = [];
  const dashboard = view(moduleOf("main"), { ...h, openOverlay: spec => opened.push(plain(spec)) });
  dashboard.filter = "selected";
  dashboard.openSettings("collection");
  dashboard.modelOrigin({}, { id: "same", from: "codex", priced: false });
  h.clicks.get("usage-price-codex-same")({}, cx);
  dashboard.modelOrigin({}, { id: "byok", from: "copilot", priced: false });
  assert.equal(h.clicks.has("usage-price-copilot-byok"), false);
  assert.equal(opened[0].props.tab, "collection");
  assert.deepEqual(opened[1], { mod: "agent-usage", kind: "dialog", width: 880,
    props: { role: "settings", tab: "models", agent: "codex", model: "same" } });
  const { ModelSettings } = functionsFrom(moduleOf("settings-models"), { ...h }, ["ModelSettings"]);
  const { UsageSettings } = functionsFrom(moduleOf("settings"), { ...h, ModelSettings }, ["UsageSettings"]);
  const child = view(moduleOf("main"), { ...h, props: () => opened[1].props, UsageSettings });
  child.init({}, { ...cx, focus_handle: () => ({ focus() {} }), spawn() { assert.fail("unexpected dashboard task"); } });
  const prefs = child.preferences;
  assert.equal(prefs.tab, "models");
  assert.equal(prefs.models.pricing.row, "model-codex-same");
  prefs.models.price.in.set_value("0.75");
  prefs.select("subscriptions", cx);
  prefs.select("models", cx);
  assert.equal(prefs.models.price.in.value(), "0.75");
  prefs.models.price.out.set_value("2");
  prefs.models.savePrice(cx);
  assert.deepEqual(plain(state[rules.PRICES].same), { in: 0.75, out: 2 });
  assert.equal(dashboard.filter, "selected");
});

test("the header and Docker warning target settings in standalone Agent Usage", () => {
  const h = host({}), opened = [], { cx } = events();
  const dashboard = view(moduleOf("main"), { ...h, agents: () => [], quotaPrefs: () => ({ hidden: {} }),
    openOverlay: spec => opened.push(plain(spec.props)) });
  dashboard.snap = { weeks: {}, at: Date.now(), claudeInstalled: true, blocked: true };
  dashboard.header({});
  h.clicks.get("usage-settings-button")({}, cx);
  h.clicks.get("usage-setup-claude")({}, cx);
  dashboard.title = h.div;
  dashboard.machines({}, {}, false);
  h.clicks.get("usage-open-settings")({}, cx);
  assert.deepEqual(opened, [
    { role: "settings", tab: "subscriptions" },
    { role: "settings", tab: "subscriptions", setup: "claude" },
    { role: "settings", tab: "collection", setup: "devcontainers" },
  ]);
  h.clicks.clear();
  dashboard.snap.weeks.claude = { at: Date.now() };
  dashboard.header({});
  assert.equal(h.clicks.has("usage-setup-claude"), false);
});

test("an installed settings panel receives every dashboard destination, older or missing versions keep standalone access", async () => {
  const h = host({}), opened = [];
  const installed = new Set();
  let registryText = "";
  const dashboard = view(moduleOf("main"), { ...h, appHome: () => "/demo",
    readTextFile: async path => path.endsWith("/usage-agents.js") ? registryText : installed.has(path) ? "{}" : null,
    openOverlay: spec => opened.push(plain(spec)) });
  assert.equal(await dashboard.settingsInstalled(), false);
  installed.add("/demo/mods/powertools-settings/mod.json");
  assert.equal(await dashboard.settingsInstalled(), false);
  installed.add("/demo/mods/powertools-settings/settings.js");
  assert.equal(await dashboard.settingsInstalled(), false);
  installed.add("/demo/mods/powertools-settings/usage-mode.js");
  assert.equal(await dashboard.settingsInstalled(), false);
  installed.add("/demo/mods/powertools-settings/settings-forecast.js");
  dashboard.hasSettings = await dashboard.settingsInstalled();
  dashboard.openSettings();
  assert.equal(opened.pop().props.role, "settings");
  registryText = readFileSync(moduleOf("usage-agents"), "utf8");
  dashboard.hasSettings = await dashboard.settingsInstalled();
  assert.equal(dashboard.hasSettings, true);
  dashboard.openSettings();
  dashboard.openSettings("subscriptions", { setup: "claude" });
  dashboard.openSettings("collection", { setup: "devcontainers" });
  dashboard.openSettings("models", { agent: "claude", model: "local" });
  assert.ok(opened.every(spec => spec.mod === "powertools-settings" && spec.width === 880 && spec.kind === "dialog"));
  assert.deepEqual(opened.map(spec => spec.props), [
    { section: "usage", tab: "subscriptions" },
    { section: "usage", tab: "subscriptions", setup: "claude" },
    { section: "usage", tab: "collection", setup: "devcontainers" },
    { section: "usage", tab: "models", agent: "claude", model: "local" },
  ]);
});

test("switching price editors keeps unsaved model and pattern text until save or cancel", () => {
  const state = { [rules.SEEN]: [{ agent: "claude", model: "same", auto: true }, { agent: "codex", model: "same", auto: true }] };
  const h = host(state), { cx } = events();
  const models = view(moduleOf("settings-models"), h);
  models.init();
  const click = key => { h.clicks.clear(); models.render({}); assert.ok(h.clicks.has(key), key); h.clicks.get(key)(cx); };
  click("model-claude-same-price");
  models.price.in.set_value("$1,5");
  models.price.cached.set_value("0.");
  models.pattern.set_value("test-*");
  click("pattern-price");
  models.price.out.set_value("3");
  click("model-codex-same-price");
  assert.equal(models.price.in.value(), "$1,5");
  assert.equal(models.price.cached.value(), "0.");
  assert.equal(state[rules.PRICES], undefined);
  click("model-codex-same-price-cancel");
  click("pattern-test-*-price");
  assert.equal(models.price.out.value(), "3");
  models.price.in.set_value("0");
  click("pattern-test-*-price-save");
  assert.deepEqual(plain(state[rules.PRICES]), { "test-*": { in: 0, out: 3 } });
  click("model-claude-same-price");
  assert.equal(models.price.in.value(), "");
  assert.equal(models.drafts.size, 0);
});

test("buttons, switches and tabs can be reached and named, and show the keyboard's place", () => {
  const elements = new Map(), clicks = [];
  const node = () => {
    const props = {};
    const el = new Proxy({}, { get: (_, method) => (a, b) => {
      if (method === "id") elements.set(a, props);
      if (method === "when" && a) b(el);
      props[method] = a;
      return el;
    } });
    return el;
  };
  const ui = functionsFrom(moduleOf("settings-ui"), { C: controls(node) }, ["button", "toggle", "segmented"]);
  ui.button({}, "copy", "Copy path", () => clicks.push("copy"));
  ui.toggle({}, "opt", "Check online", false, () => clicks.push("opt"));
  ui.segmented({}, "tab", [["a", "One"], ["b", "Two"]], "a", id => clicks.push(id));
  const labels = ["copy", "opt", "tab-a", "tab-b"].map(id => {
    const props = elements.get(id);
    assert.deepEqual([props.tab_index, props.tab_stop, typeof props.focus], [0, true, "function"], id);
    (props.on_click ?? props.on_change)?.({}, events().cx);
    return props.accessibility_label;
  });
  assert.deepEqual(labels, ["Copy path", "Check online, off", "One", "Two"]);
  assert.equal(elements.get("opt").role, "switch");
  assert.deepEqual(clicks, ["copy", "opt", "b"]); // The tab that is open does nothing.
});

test("the dashboard's header and range tabs name their keys in tooltips only", () => {
  const tips = [], words = [], calls = [];
  const node = () => {
    const el = new Proxy({}, { get: (_, method) => a => {
      if (method === "tooltip") tips.push(a);
      if (method === "child" && typeof a === "string") words.push(a);
      if (method === "on_change" || method === "on_click") calls.push(a);
      return el;
    } });
    return el;
  };
  const h = host({}), { cx } = events();
  const { RANGES } = functionsFrom(moduleOf("reduce"), { HOUR_MS: 3600000 }, ["RANGES"]);
  const dashboard = view(moduleOf("main"), { ...h, div: node, h_flex: node, C: controls(node), RANGES, agents: () => [], quotaPrefs: () => ({ hidden: {} }) });
  dashboard.overlay = "o1";
  dashboard.header({});
  assert.deepEqual(tips, ["Agent Usage settings", "Hide names (H)", "Refresh (R)", "Close"]);
  assert.deepEqual(words.filter(Boolean), ["Agent Usage", "Settings…", "Hide names"]);
  for (const list of [tips, words, calls]) list.length = 0;
  dashboard.range = "week";
  dashboard.tabs({});
  assert.deepEqual(tips, ["Last 24 hours (1)", "Last 7 days (2)", "Last 30 days (3)", "Everything on record (4)"]);
  assert.deepEqual(words, ["24 hours", "7 days", "30 days", "All"]);
  calls[0](true, cx);
  assert.equal(dashboard.range, "day");
});

test("resuming an unseen model from a saved range keeps its price editor attached", () => {
  const state = {}, h = host(state), { cx } = events();
  const models = view(moduleOf("settings-models"), h);
  models.init();
  models.openModel("codex", "unseen", cx);
  models.price.in.set_value("1.5");
  models.startPrice("pattern-test-*", "test-*", {}, cx);
  models.render({});
  h.clicks.get("model-codex-unseen-price")(cx);
  h.clicks.clear();
  models.render({});
  assert.equal(models.price.in.value(), "1.5");
  models.price.out.set_value("5");
  h.clicks.get("model-codex-unseen-price-save")(cx);
  assert.deepEqual(plain(state[rules.PRICES]), { unseen: { in: 1.5, out: 5 } });
});

test("Simple mode is opt-in and keeps the existing collection preferences", () => {
  const state = { "agent-usage.codex": false, "agent-usage.simpleMode": "true" };
  const h = host(state);
  const { collectionSettings } = functionsFrom(moduleOf("settings-collection"), h, ["collectionSettings"]);
  collectionSettings({}, null, { simple: false });
  assert.equal(h.rows.has("Simple mode"), false);
  collectionSettings({});
  const toggle = h.rows.get("Simple mode").control;
  assert.equal(toggle.on, false);
  toggle.click();
  collectionSettings({});
  assert.equal(h.rows.get("Simple mode").control.on, true);
  toggle.click();
  assert.equal(state["agent-usage.simpleMode"], false);
  assert.equal(state["agent-usage.codex"], false);
  assert.equal(state["agent-usage.modeRevision"], 2);
});

test("Forecast edits, validates, copies and restores hours without changing other preferences", () => {
  const state = { keep: true }, h = host(state), { cx } = events();
  const ui = view(moduleOf("settings-forecast"), { ...h, ...schedule });
  const click = id => { ui.render({}); h.clicks.get("forecast-" + id)(cx); };
  click("edit-0");
  click("add");
  const [[start, end], [after, stop]] = ui.periods;
  assert.equal(start.value(), "08:00");
  assert.equal(end.value(), "24:00");
  end.set_value("12:30");
  after.set_value("12:00");
  stop.set_value("24:01");
  click("save");
  assert.match(ui.error, /later/);
  stop.set_value("18:00");
  click("save");
  assert.match(ui.error, /overlap/);
  assert.deepEqual(state, { keep: true });
  after.set_value("13:30");
  for (const i of [1, 2, 3, 4]) click("copy-" + i);
  stop.submit({}, cx);
  click("edit-5");
  click("remove-0");
  click("copy-6");
  click("save");
  const week = plain(state[schedule.SCHEDULE]);
  assert.deepEqual(week, Array.from({ length: 7 }, (_, i) => i < 5 ? [[480, 750], [810, 1080]] : []));
  click("edit-6");
  for (const i of [0, 1, 2, 3, 4]) click("copy-" + i);
  click("save");
  assert.match(ui.error, /one active/);
  click("cancel");
  assert.deepEqual(plain(state[schedule.SCHEDULE]), week);
  click("reset");
  assert.deepEqual(state, { keep: true, [schedule.SCHEDULE]: null });
});

test("Escape goes back from a guide, a link confirmation or a forecast day before it closes the dialog", () => {
  const h = host({}), { cx } = events();
  let keyboard = "dialog", closed = 0;
  cx.stop_propagation = () => {};
  cx.focus_handle = () => ({ focus() { keyboard = "dialog"; } });
  const { ForecastSettings } = functionsFrom(moduleOf("settings-forecast"), { ...h, ...schedule }, ["ForecastSettings"]);
  const dialog = view(moduleOf("settings"), { ...h, theme: () => ({}), settings: () => ({}), subscriptionSettings: h.div, collectionSettings: h.div,
    ForecastSettings, ModelSettings: class { init() {} } });
  dialog.init({ overlay: "o1" }, cx);
  // As in Herdr: when the button with the keyboard is gone, the keyboard goes to the dialog's
  // frame. Escape there, or with no listener for its binding, closes the dialog.
  const draw = () => {
    h.clicks.clear();
    h.actions.clear();
    dialog.render(cx);
    if (keyboard !== "dialog" && !h.clicks.has(keyboard)) keyboard = "frame";
  };
  const click = id => { draw(); keyboard = id; h.clicks.get(id)(cx); };
  const escape = () => {
    draw();
    const taken = keyboard !== "frame" && h.actions.get("overlay.close");
    if (taken) taken({}, cx);
    else closed++;
  };
  const day = () => { dialog.select("forecast", cx); click("forecast-edit-0"); };
  for (const [open, page] of [
    [() => { dialog.setup = "claude"; }, "claude"],
    [() => { dialog.guide = true; }, "statusline"],
    [() => { dialog.linking = { id: "q:claude:demo:" }; }, "link"],
    [day, "forecast-edit"],
    [() => { day(); click("forecast-add"); click("forecast-remove-1"); }, "forecast-edit"],
  ]) {
    dialog.select("subscriptions", cx);
    open();
    assert.deepEqual([dialog.pageId(), dialog.hasStep()], [page, true]);
    escape();
    assert.deepEqual([dialog.pageId(), keyboard, closed], [dialog.tab, "dialog", 0], page);
  }
  // The statusline guide opened from the Claude instructions goes back to them first.
  dialog.select("subscriptions", cx);
  Object.assign(dialog, { setup: "claude", guide: true });
  escape();
  assert.equal(dialog.pageId(), "claude");
  escape();
  assert.deepEqual([dialog.hasStep(), closed], [false, 0]);
  escape();
  assert.equal(closed, 1);
  // The Docker warning only puts the devcontainer switch first: Escape closes at once.
  dialog.init({ overlay: "o1", tab: "collection", setup: "devcontainers" }, cx);
  assert.equal(dialog.pageId(), "devcontainers");
  escape();
  assert.equal(closed, 2);
});

test("Escape clears the dashboard's project filter before it closes the dialog", () => {
  const h = host({}), { cx } = events();
  cx.stop_propagation = () => {};
  const dashboard = view(moduleOf("main"), { ...h, DASHBOARD_LIMITS: "agent-usage.limits", theme: () => ({}), agentsOn: () => [], quotaPrefs: () => ({}), widgetRows: () => [] });
  Object.assign(dashboard, { snap: { projects: { app: { name: "app" } } }, data: {}, header: h.div, matches: () => false,
    followSettings() {}, followOnline() {} });
  const taken = () => { h.actions.clear(); dashboard.draw(cx); return h.actions.get("overlay.close"); };
  assert.equal(taken(), undefined);
  // The X that has the keyboard leaves: the dialog takes the keyboard.
  let keyboard;
  dashboard.unfilter = { is_focused: () => keyboard === "X" };
  dashboard.handle = { focus: () => { keyboard = "dialog"; } };
  dashboard.toggle("app", cx);
  for (const leave of [() => taken()({}, cx), () => dashboard.toggle(null, cx), () => dashboard.hoverOn("other", cx)]) {
    dashboard.filter = "app";
    keyboard = "X";
    leave();
    assert.equal(keyboard, "dialog");
  }
  dashboard.toggle(null, cx);
  assert.equal(dashboard.filter, null);
  assert.equal(taken(), undefined);
});
