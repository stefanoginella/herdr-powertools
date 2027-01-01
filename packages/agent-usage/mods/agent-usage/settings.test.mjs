import * as schedule from "./forecast-schedule.js";
import * as mode from "./usage-mode.js";
import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { events, view, functionsFrom } from "../../../../docs/tests/mod-view.mjs";
import { controls } from "../../../../docs/tests/usage-host.mjs";
import * as rules from "./model-rules.js";
import * as registry from "./usage-agents.js";
import * as subscriptions from "./subscriptions.js";
import * as reduce from "./reduce.js";
import * as limits from "./limits.js";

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
    ...mode, ...rules, ...registry, ...subscriptions, zone: limits.zone, HOUR_MS: 3600000, AGENT_LIST: registry.AGENTS, seenList: rules.seen, InputState, rows, clicks, actions, C: controls(element),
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
  assert.deepEqual([control.label, control.on], ["OpenCode", true]);
  assert.equal(h.rows.get("Collect devcontainer usage").control.on, false);
  h.rows.get("Collect devcontainer usage").control.click();
  control.click();
  collectionSettings({});
  // A switch has the name of its row in both states: a screen reader adds ", on" or ", off".
  assert.deepEqual([h.rows.get("OpenCode").control.label, h.rows.get("OpenCode").control.on], ["OpenCode", false]);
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
  registryText = registry.MISTRAL_QUOTA_NETWORK;
  assert.equal(await dashboard.settingsInstalled(), false);
  registryText += " " + registry.CLAUDE_QUOTA_NETWORK;
  dashboard.hasSettings = await dashboard.settingsInstalled();
  assert.equal(dashboard.hasSettings, false);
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

test("Vibe login closes Settings and only the Agent Usage dialog that opened it", () => {
  const state = { [registry.MISTRAL_QUOTA_NETWORK]: true,
    [subscriptions.ONLINE_CHECKS]: [{ id: "mistral", host: null, signedOut: true, ok: false }] };
  const h = host(state), { cx } = events(), calls = [];
  const { ModelSettings } = functionsFrom(moduleOf("settings-models"), h, ["ModelSettings"]);
  const { subscriptionSettings } = functionsFrom(moduleOf("settings-subscriptions"), {
    ...h, ...subscriptions, pathRow: h.div, home: () => "/demo", appHome: () => "/demo", app: () => null,
    closeOverlay: id => calls.push(["close", id]), run: (name, args) => calls.push([name, args]),
  }, ["subscriptionSettings"]);
  const login = ["space.new", { name: "Mistral sign-in", machine: "", folder: "/demo", argv: ["vibe", "--setup"] }];
  for (const parent of [null, "dashboard", "limits"]) {
    let props = {};
    if (parent) {
      const usage = view(moduleOf("main"), { ...h, openOverlay: spec => { props = spec.props; } });
      usage.overlay = parent;
      usage.hasSettings = parent === "dashboard";
      usage.openSettings();
    }
    const settings = view(moduleOf("settings"), { ...h, ModelSettings, subscriptionSettings });
    settings.init({ ...props, overlay: "settings" }, cx, { focus() {} });
    settings.content({});
    h.clicks.get("mistral-login")();
    assert.deepEqual(calls.splice(0), [["close", "settings"], ...(parent ? [["close", parent]] : []), login]);
  }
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
  dashboard.snap = { weeks: {}, at: Date.now() };
  dashboard.header({});
  assert.ok(words.some(text => text.includes("Local time, UTC")));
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
  // It asks first.
  click("reset");
  assert.deepEqual([ui.asks(), plain(state[schedule.SCHEDULE])], [true, week]);
  click("reset-cancel");
  assert.deepEqual([ui.asks(), plain(state[schedule.SCHEDULE])], [false, week]);
  click("reset");
  click("edit-0"); // A day opened meanwhile takes the place of the question.
  click("cancel");
  assert.equal(ui.asks(), false);
  click("reset");
  click("reset-confirm");
  assert.equal(ui.asks(), false);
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
    [() => { dialog.naming = { id: "claude" }; }, "subscriptions"], // the field for an account's name, on the same page
    [day, "forecast-edit"],
    [() => { day(); click("forecast-add"); click("forecast-remove-1"); }, "forecast-edit"],
    // The question before the hours are restored stands above the list, on the same page.
    [() => {
      h.setShared(schedule.SCHEDULE, Array.from({ length: 7 }, () => [[540, 1020]]));
      dialog.select("forecast", cx);
      click("forecast-reset");
    }, "forecast"],
  ]) {
    dialog.select("subscriptions", cx);
    open();
    assert.deepEqual([dialog.pageId(), dialog.hasStep()], [page, true]);
    escape();
    assert.deepEqual([dialog.pageId(), keyboard, closed], [dialog.tab, "dialog", 0], page);
    assert.equal(dialog.hasStep(), false, page);
  }
  // Its own buttons leave with it: the keyboard goes to the dialog, not to its frame.
  for (const answer of ["forecast-reset-cancel", "forecast-reset-confirm"]) {
    click("forecast-reset");
    click(answer);
    draw();
    assert.deepEqual([dialog.hasStep(), keyboard], [false, "dialog"], answer);
  }
  assert.equal(h.shared(schedule.SCHEDULE), null);
  // Leaving setup brings the unfinished name back. A second Escape cancels the edit.
  for (const setup of ["claude", "pi"]) {
    dialog.select("subscriptions", cx);
    const draft = { id: "claude" };
    Object.assign(dialog, { setup, naming: draft });
    escape();
    assert.equal(dialog.pageId(), "subscriptions");
    assert.equal(dialog.naming, draft);
    escape();
    assert.deepEqual([dialog.hasStep(), closed], [false, 0]);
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
  Object.assign(dashboard, { snap: { projects: { app: { name: "app" } } }, data: {}, header: h.div, matches: () => false, stops: new Map(),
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

// The dashboard drawn with elements that keep what was called on them. `find(id)`: the last element
// with that id. `focus` is what has the keyboard.
function drawing(more = {}) {
  const byId = new Map(), me = { focus: null };
  const element = () => {
    const el = { calls: [] };
    const node = new Proxy(el, { get: (_, method) => method === "calls" ? el.calls : (...args) => {
      el.calls.push([method, ...args]);
      if (method === "id") byId.set(args[0], el);
      if (method === "when" && args[0]) args[1](node);
      return node;
    } });
    return node;
  };
  const h = host({});
  const made = { new: id => element().id(id) };
  // controls() of usage-host.mjs leaves control() out.
  const C = functionsFrom(moduleOf("controls"), { div: element, h_flex: element, v_flex: element, svg: element, Button: made, Checkbox: made, Radio: made,
    checking: () => false, keys: () => [], props: () => ({ overlay: "o1" }) }, ["chrome", "control", "icon", "chevron", "message"]);
  const mod = view(moduleOf("main"), { ...h, ...reduce, ...limits, whenShort: limits.shortWhen, WEEK_MS: 7 * 24 * h.HOUR_MS, C,
    div: element, h_flex: element, v_flex: element, agentIcon: element, image: element,
    localMidnight: ms => new Date(ms).setHours(0, 0, 0, 0), nextLocalMidnight: ms => new Date(ms).setHours(24, 0, 0, 0),
    Background: { solid: () => ({ opacity() {} }), pattern_slash() {} }, window: { paint_path: element }, settings: () => ({}),
    agents: () => [], app: () => null, checking: () => false,
    quotaPrefs: () => ({ hidden: {}, sidebarHidden: {}, codexPrimary: "codex" }),
    quotaId: q => `q:${q.provider}:${q.source}:${q.account ?? ""}`,
    codexKey: (id, acct) => acct ? "acct:" + acct : id, sidebarHides: () => false, primaryRow: () => "codex", canSwitchTo: () => true,
    codexAccountRow: id => id === "codex" || (typeof id === "string" && id.startsWith("q:codex:")),
    withCodexLogin: (codex, loginAcct) => !loginAcct ? codex : !codex ? { acct: loginAcct } : (codex.acct ? codex : { ...codex, acct: loginAcct }),
    ...more });
  const handle = () => { const it = { focus: () => { me.focus = it; }, is_focused: () => me.focus === it }; return it; };
  Object.assign(mod, { handle: handle(), stops: new Map(), drawn: new Set(), folds: {}, links: new Map(), colors: new Map(), wanted: new Map(), shapes: new Map(), save: async () => {} });
  const last = (el, name) => el.calls.filter(c => c[0] === name).at(-1)?.[1];
  const words = el => el.calls.flatMap(([name, ...args]) => name === "child" || name === "children"
    ? args.flat().flatMap(a => typeof a === "string" ? [a] : a?.calls ? words(a) : []) : []);
  return Object.assign(me, { mod, element, handle, last, words, find: id => byId.get(id), has: id => byId.has(id), t: new Proxy({}, { get: (_, name) => String(name) }) });
}

test("rulers, project rows, busy agents, folds and the end of the list are controls with a name", async () => {
  const ran = [], now = Date.now(), { cx, settle } = events();
  const d = drawing({ run: (name, args) => ran.push([name, args.terminal]), closeOverlay: id => ran.push(["close", id]) });
  const { mod, t } = d, names = { a: "app", b: "site" };
  const project = (key, T) => ({ key, T, cost: 12, est: 0, share: 0.5 }), scrolled = [];
  Object.assign(mod, { projectsScroll: { scroll_to_item: i => scrolled.push(i) }, overlay: "o1", data: {}, snap: { at: now, projects: { a: { name: "app" }, b: { name: "site" } }, machines: [] },
    name: key => names[key] ?? key, working: () => new Map([["a", [{ address: "t7", app: "claude", program: { key: "claude" } }]]]), perHour: () => 2,
    reading: () => ({ weeks: { claude: { at: now } }, rulers: [] }) });
  // Tab stops at it, a screen reader hears it, and Enter does what a click does.
  const press = (id, label) => {
    const el = d.find(id);
    assert.deepEqual([d.last(el, "tab_stop"), d.last(el, "accessibility_label")], [true, label], id);
    d.last(el, "on_click")({}, cx);
  };

  mod.burning(t, "claude", { rows: [{ p: "a", tok60: 12000, last: now }, { p: "b", tok60: 900, last: now }], more: 0 });
  press("usage-burn-claude-a", "app, 1 agent, 12k tokens, 2.0%/h");
  assert.deepEqual(ran, [["agent.focus", "t7"], ["close", "o1"]]);
  assert.equal(d.last(d.find("usage-burn-claude-b"), "tab_stop"), undefined); // no agent at work: nothing to do

  const block = limits.limitBlock(45, now + 3 * 24 * 3600000, 7 * 24 * 3600000, now);
  mod.ruler(t, { id: "claude-week", agent: "claude", week: true, name: "Claude week", block }, 600);
  assert.match(d.last(d.find("usage-ruler-claude-week"), "accessibility_label"), /^Claude week, 45% used, Even pace .+, Resets /);
  d.last(d.find("usage-ruler-claude-week"), "on_click")({}, cx);
  assert.equal(mod.focus, "claude");

  const rv = { projects: [project("a", 3e6), ...Array.from({ length: 11 }, (_, i) => project("p" + i, 1000)), project("b", 10)] };
  mod.projects(t, rv, {});
  press("usage-p-a", "app, 3M tokens, $12, 50%");
  assert.equal(mod.filter, "a");
  mod.projects(t, rv, {});
  press("usage-p-a", "app, 3M tokens, $12, 50%, on");
  assert.equal(mod.filter, null);
  assert.equal(d.has("usage-p-b"), false);
  press("usage-more", "3 more, 2k tokens");
  mod.projects(t, rv, {});
  assert.ok(d.has("usage-p-b"));
  // It is under more rows now: the list scrolls to its new place, and back to the old one.
  const place = () => d.find("usage-projects").calls.filter(c => c[0] === "child").findIndex(c => c[1].calls === d.find("usage-more").calls);
  assert.deepEqual([scrolled, place()], [[13], 13]);
  press("usage-more", "Show less");
  mod.projects(t, rv, {});
  assert.deepEqual([scrolled, place()], [[13, 10], 10]);
  // With the mouse the list stays where it is. A press that is let go elsewhere is forgotten.
  cx.stop_propagation = () => {};
  const down = () => d.find("usage-more").calls.find(c => c[0] === "on_mouse_down")[2]({}, cx);
  const release = () => d.find("usage-projects").calls.find(c => c[0] === "on_window_mouse_up")[2]({}, cx);
  for (const [label, clicked] of [["3 more, 2k tokens", true], ["Show less", true], ["3 more, 2k tokens", false]]) {
    scrolled.length = 0;
    down();
    release();
    if (!clicked) await settle();
    press("usage-more", label);
    await settle();
    assert.deepEqual(scrolled, clicked ? [] : [13], label);
    mod.projects(t, rv, {});
  }

  mod.groupHead(t, "claude", "Claude", "claude", []);
  press("usage-fold-claude", "Claude, open");
  mod.groupHead(t, "claude", "Claude", "claude", []);
  press("usage-fold-claude", "Claude, folded");
  const machine = (m, box) => ({ m, box, T: 5, cost: 0, share: 0.5 });
  mod.machines(t, { machines: [machine("", null), machine("", "web"), machine("box", null)] }, true);
  press("usage-fold-machine:here", "This Mac, 1 container, open");
  assert.equal(mod.folds["machine:here"], true);
  assert.equal(d.has("usage-fold-machine:box"), false); // nothing to fold
});

test("the optional emails command toggles the same preference in both dialogs and respects Hide names", async () => {
  for (const simple of [false, true]) {
    const state = { "agent-usage.simpleMode": simple };
    let send;
    const mod = view(moduleOf("main"), { ...host(state), layoutOptions: () => ({}),
      nextCommand: () => new Promise(resolve => { send = resolve; }) });
    mod.simple = simple;
    mod.settingsInstalled = async () => true;
    mod.listen({ spawn: fn => fn({ notify() {} }) });
    const toggle = async () => { send("emails"); await new Promise(resolve => setImmediate(resolve)); };
    await toggle();
    assert.equal(state[subscriptions.HIDE_CODEX_EMAILS], true);
    assert.equal(mod.emailsHidden(), true);
    state["names.hidden"] = true;
    await toggle();
    assert.equal(state[subscriptions.HIDE_CODEX_EMAILS], false);
    assert.equal(mod.emailsHidden(), true);
    state["names.hidden"] = false;
    assert.equal(mod.emailsHidden(), false);
  }
});

test("Codex rulers hide addresses when Emails is off in Settings or names are hidden", () => {
  const now = Date.now(), state = {};
  const d = drawing({ shared: key => state[key], setShared: (key, value) => { state[key] = value; } }), { mod, t } = d;
  Object.assign(mod, {
    snap: {
      at: now, acct: { codex: "acct-signed" },
      quotas: [
        { provider: "codex", source: "vscode", account: "one", acct: "acct-signed", email: "signed@example.com" },
        { provider: "codex", source: "vscode", account: "two", acct: "acct-other", email: "other@example.com" },
      ],
    },
    reading: () => ({ weeks: { codex: { at: now, acct: "acct-signed" }, "q:codex:vscode:two": { at: now, acct: "acct-other" } }, rulers: [] }),
  });
  const block = limits.limitBlock(10, now + 2 * 3600000, 5 * 3600000, now);
  assert.ok(d.words(mod.ruler(t, { id: "codex-short", agent: "codex", name: "Codex 5 hours", block }, 600)).includes("signed@example.com"));
  assert.ok(d.words(mod.ruler(t, { id: "codex-two-week", agent: "q:codex:vscode:two", name: "Codex · Personal", week: true, block }, 600)).includes("other@example.com"));
  state["agent-usage.hideCodexEmails"] = true;
  assert.equal(d.words(mod.ruler(t, { id: "codex-short", agent: "codex", name: "Codex 5 hours", block }, 600)).includes("signed@example.com"), false);
  state["agent-usage.hideCodexEmails"] = false;
  state["names.hidden"] = true;
  assert.equal(d.words(mod.ruler(t, { id: "codex-short", agent: "codex", name: "Codex 5 hours", block }, 600)).includes("signed@example.com"), false);
});

test("single limits use the whole row and only an account with two limits splits the width", () => {
  const { mod, t, words, element } = drawing();
  const rulers = [
    { agent: "claude", week: true }, { agent: "codex", week: true },
    { agent: "copilot", week: true }, { agent: "codex", windowMs: 6 * 3600000 },
  ];
  mod.snap = { weeks: {}, at: Date.now() };
  mod.reading = () => ({ rulers, waiting: [], weeks: mod.snap.weeks });
  const widths = [];
  mod.ruler = (_t, r, width) => { widths.push([r.agent, width]); return element(); };
  mod.rulerW = 1200;
  assert.deepEqual(words(mod.rulers(t)), []);
  assert.deepEqual(widths, [["claude", 1200], ["codex", 582], ["codex", 582], ["copilot", 1200]]);
  widths.length = 0;
  mod.rulerW = 900;
  mod.rulers(t);
  assert.deepEqual(widths, [["claude", 900], ["codex", 900], ["codex", 900], ["copilot", 900]]);
});

test("chart titles omit the schedule note for default and custom breaks", () => {
  const { mod, t, words, element } = drawing();
  mod.week = mod.side = () => element();
  for (const scheduleKey of [null, "custom"]) {
    const claude = { scheduleKey, even: [[0, 0], [1, 0], [2, 100]] };
    mod.reading = () => ({ weeks: { claude }, rulers: [{ agent: "claude", week: true }] });
    assert.deepEqual(words(mod.charts(t, { wide: true })), ["Claude week"]);
  }
});

test("five-hour and weekly forecasts stay with their own bars, paired or stacked", () => {
  const now = new Date(2026, 10, 22, 13).getTime();
  const d = drawing({ Date: class extends Date { static now() { return now; } } }), { mod, t } = d;
  const hour = 3600000, week = 168 * hour;
  const block = limits.limitBlock(8, now + week, week, now);
  const detail = limits.forecastDetail(block, null, now);
  const rulers = [
    { id: "claude-week", agent: "claude", name: "Claude week", week: true, block, detail, forecastAt: now },
    { id: "claude-short", agent: "claude", name: "Claude 5 hours", windowMs: 5 * hour,
      block: limits.limitBlock(79, now + 2 * hour, 5 * hour, now) },
  ];
  mod.snap = { at: now, weeks: { claude: { at: now } } };
  mod.reading = () => ({ rulers, weeks: mod.snap.weeks, waiting: [] });
  for (const width of [1232, 1076, 900, 492, 320]) {
    mod.rulerW = width;
    const words = d.words(mod.rulers(t));
    assert.equal(words.filter(w => w === detail).length, 1);
    const long = d.find("usage-ruler-claude-week"), short = d.find("usage-ruler-claude-short");
    assert.equal(d.words(long).at(-1), detail);
    assert.ok(d.words(long).some(w => w.includes("~56%")));
    assert.ok(d.find("usage-detail-claude-week").calls.some(([method]) => method === "truncate"));
    assert.match(d.last(d.find("usage-detail-claude-week"), "tooltip"), /full active day/);
    assert.equal(d.last(d.find("usage-rs-claude-short-0"), "bg").slice(0, 6), "accent");
    assert.ok(d.words(short).some(w => /^(Runs out|Out) /.test(w)));
    assert.ok(d.words(short).some(w => /pace 60%/i.test(w)));
    assert.ok(!d.words(short).includes(detail));
    assert.match(d.last(short, "accessibility_label"), /79% used, Even pace 60%, 19 points over, Runs out .+, Resets /);
    assert.ok(d.last(long, "accessibility_label").includes(detail));
  }
});

test("quota labels stay fixed while ticks mark hours, days or Mondays", () => {
  const d = drawing(), { mod, t } = d, hour = 3600000, day = 24 * hour;
  const start = new Date(2026, 10, 4, 12).getTime();
  const ticks = (span, opts = {}) => {
    const block = limits.limitBlock(10, start + span, span, start + hour);
    const axis = mod.ticks(t, { block, ...opts }, 1000);
    assert.deepEqual(d.words(axis), ["0%", "50%", "100%"]);
    return axis.calls.filter(([name]) => name === "child").map(([, el]) => d.last(el, "left")).filter(x => x != null);
  };
  assert.deepEqual(ticks(5 * hour), [200, 400, 600, 800]);
  assert.equal(ticks(7 * day, { week: true }).length, 7);
  const monthly = ticks(30 * day, { view: { month: true } });
  assert.equal(monthly.length, 4);
  assert.deepEqual(monthly, ticks(30 * day, { balance: {} }));
  assert.equal(monthly[0], 1000 * (12 + 4 * 16) / (30 * 16));
});

test("the name in a ruler's segment can be read on every project color", () => {
  const luminance = hex => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const now = Date.now(), keys = ["a", "b", "c", "d", "e", "f"];
  const block = limits.limitBlock(70, now + 24 * 3600000, 7 * 24 * 3600000, now);
  // The six colors, then a pale and a dark color that a person gave the space of one project.
  for (const own of [null, "#f5e6a0", "#101040"]) {
    const d = drawing({ shared: key => key === "space.colors" && own ? { s1: own } : undefined }), { mod, t } = d;
    Object.assign(mod, { version: 1, snap: { at: now }, links: new Map(own ? [["a", "s1"]] : []), name: key => key });
    mod.colors = mod.palette({ segKeys: keys });
    const view = { at: now, pts: keys.map(key => [key, 10]), ptsRest: 10 };
    mod.reading = () => ({ weeks: { claude: view }, rulers: [] });
    const draw = () => mod.ruler(t, { id: "claude-week", agent: "claude", week: true, name: "Claude week", block, view }, 1200);
    const seg = i => {
      const el = d.find(`usage-rs-claude-week-${i}`), words = el.calls.find(c => c[0] === "child")[1];
      return { fill: d.last(el, "bg"), ink: d.last(words, "text_color") };
    };
    draw();
    keys.forEach((key, i) => {
      const { fill, ink } = seg(i);
      assert.equal(fill.slice(0, 7), mod.colors.get(key));
      assert.ok(contrast(fill, ink) >= 4.3, `${ink} on ${fill}: ${contrast(fill, ink).toFixed(2)}`);
    });
    // "other" is grey, not a project's color. Under the pointer on one project the others step back.
    assert.equal(seg(6).ink, "popover");
    const before = seg(1).ink;
    mod.hoverProject = "b";
    draw();
    assert.deepEqual([seg(0).ink, seg(1).ink, seg(2).ink], ["popover", before, "popover"]);
  }
});

test("the dashboard keeps the keyboard when its control leaves, and the control gets it back", async () => {
  const d = drawing(), { mod, t, last } = d, { cx, settle } = events();
  cx.focus_handle = d.handle;
  mod.handle.focus();
  // Draws the rows of these projects. What the dialog's own element tracks holds the keyboard.
  const draw = (...keys) => {
    mod.drawn = new Set();
    for (const key of keys) mod.rowControl(t, key, key, () => {});
    const root = mod.hold(d.element().track_focus(mod.handle), cx);
    return last(root, "track_focus");
  };
  draw("a", "b");
  await settle();
  draw("b", "a"); // another order: each keeps its own
  const row = last(d.find("a"), "track_focus");
  assert.notEqual(row, last(d.find("b"), "track_focus"));
  row.focus();
  assert.equal(draw("a", "b"), mod.handle);
  assert.equal(draw("b"), row);
  assert.equal(draw(), row);
  assert.equal(draw("a"), mod.handle);
  assert.equal(last(d.find("a"), "track_focus"), row);
  assert.equal(d.focus, row);
});

test("the names of a chart's lines have a background that covers no end of a line and no dot", () => {
  const H = 3600000, start = new Date(2026, 5, 1).getTime(), end = start + 7 * 24 * H;
  const rect = (d, el, size) => {
    const words = d.words(el), right = size.width - (d.last(el, "right") ?? NaN), top = d.last(el, "top");
    const left = d.last(el, "left") ?? right - words[0].length * 11.5 * 0.56 - 8;
    return { words: words[0], left, right: Number.isNaN(right) ? left + words[0].length * 11.5 * 0.56 + 8 : right, top, bottom: top + (d.last(el, "h") ?? 20) };
  };
  let seen = 0;
  // `flat`: the even pace has nothing to count in the last two days, so its line ends flat.
  // `soon`: the recent pace, a second line, is at 100% in so many hours. The kept shape of the chart
  // always has that line here: after a poll it can still have it for a draw when the reading has none.
  for (const size of [{ width: 382, height: 160 }, { width: 600, height: 120 }]) for (const flat of [false, true]) for (const soon of [null, 2, 4, 7])
  for (const past of [20, 90, 150, 160]) for (let projected = 2; projected <= 130; projected += 2) {
    const now = start + past * H, used = Math.min(99, projected * past / 168);
    const dry = projected > 100 ? now + (end - now) * (100 - used) / (projected - used) : null;
    const d = drawing({ agents: () => [] }), { mod, t } = d;
    const even = flat ? [[start, 0], [end - 48 * H, 100], [end, 100]] : [[start, 0], [end, 100]];
    const w = { agent: "claude", start, end, now, top: [], times: [start, now], tops: [[0, used]], even, burst: soon && { runsOutAt: now + soon * H },
      pace: { projected, runsOutAt: dry }, projection: [[now, used], [dry ?? end, Math.min(100, projected)]] };
    Object.assign(mod, { sizes: { claude: size }, reading: () => ({ weeks: { claude: w } }), chartPaths: () => ({ bands: [], projection: {}, burst: {} }) });
    const drawn = mod.week(t, "claude", size.height).calls.filter(c => c[0] === "child").map(c => c[1]);
    const chips = drawn.filter(el => /^(heading for|even pace|dry for)/.test(d.words(el)[0] ?? ""));
    assert.equal(chips.length, 2);
    const boxes = chips.map(el => { assert.equal(d.last(el, "bg"), "popover"); return rect(d, el, size); });
    const { x, y } = mod.scales(w, size), at = `${projected}% at ${past} h${flat ? ", flat" : ""}${soon ? `, 100% in ${soon} h` : ""}, ${size.width} px`;
    const ends = [[x(limits.dryAt(dry ?? end)), y(projected)], ...(soon ? [[x(now + soon * H), y(100)]] : [])];
    for (const b of boxes) {
      for (const [ex, ey] of ends) assert.ok(!(b.left < ex + 1 && b.right > ex - 1 && b.top < ey + 1 && b.bottom > ey - 1), `${b.words} covers the end: ${at}`);
      assert.ok(b.bottom <= y(0) && b.top >= y(100) - 18, `${b.words} is outside the plot: ${at}`);
    }
    const [a, b] = boxes;
    assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `the names meet: ${at}`);
    // The dot is drawn after the names, so it is over them.
    const dot = drawn.findIndex(el => d.last(el, "size") === 7);
    assert.ok(dot > drawn.indexOf(chips[1]), at);
    seen++;
  }
  assert.equal(seen, 2 * 2 * 4 * 4 * 65);
});

test("a dialog too narrow for the calendar scrolls it sideways and leaves a plain wheel to the page", () => {
  const { cx } = events(), d = drawing(), { mod, t } = d;
  const y = { steps: [], months: [[0, "Jan"]], records: null, caption: "", vals: [] };
  Object.assign(mod, { yearScroll: {}, snap: { year: y }, hoverDay: null, hoverWeek: null, reading: () => ({ weeks: {} }), gridPaths: () => null });
  const lay = W => ({ W, pitch: 11, yearOne: false, earlierW: 0 });
  const width = 53 * 11; // the cells, without the 30 px for the names of the days
  mod.year(t, lay(48 + 30 + width));
  assert.equal(d.has("usage-year-scroll"), false);
  assert.ok(d.has("usage-year-cells"));
  mod.year(t, lay(600));
  assert.equal(d.last(d.find("usage-year-scroll"), "w"), 600 - 48 - 30);
  assert.equal(d.last(d.find("usage-year-scroll"), "mode"), "always");
  // Its second child is a mark at the right end, for the request that shows the newest week first.
  assert.equal(d.last(d.find("usage-year-scroll"), "track_scroll"), mod.yearScroll);
  const [, end] = d.find("usage-year-scroll").calls.filter(c => c[0] === "child").map(c => c[1]);
  assert.deepEqual([d.last(end, "right"), d.last(end, "size"), end.calls.some(c => c[0] === "absolute")], [0, 1, true]);
  assert.ok(d.words(d.find("usage-year-scroll")).includes("Jan"));
  assert.equal(d.words(d.find("usage-year-scroll")).includes("Mon"), false); // the days stay in place
  const wheel = d.last(d.find("usage-year-wheel"), "on_scroll_wheel");
  let stopped = 0;
  cx.stop_propagation = () => { stopped++; };
  mod.hoverDay = 9;
  wheel({ delta: { x: 0, y: -40 } }, cx);
  assert.deepEqual([stopped, mod.hoverDay], [0, 9]);
  wheel({ delta: { x: -40, y: 3 } }, cx);
  assert.deepEqual([stopped, mod.hoverDay], [1, null]);
});
