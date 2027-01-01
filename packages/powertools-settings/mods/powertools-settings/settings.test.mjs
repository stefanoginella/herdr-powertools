import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import * as apps from "./apps.js";
import * as gitPath from "./git-path.js";
import * as registry from "./usage-agents.js";
import * as subscriptions from "./subscriptions.js";
import * as rules from "./model-rules.js";
import { readBirthday, showBirthday } from "./birthday.js";
import { config } from "./app-config.js";
import { view, events, functionsFrom } from "../../../../docs/tests/mod-view.mjs";
import { controls } from "../../../../docs/tests/usage-host.mjs";

const custom = { id: "studio", label: "Studio", targets: ["file"], extensions: [".js"],
  launch: { linux: { command: "studio", args: ["{path}"] }, macos: { bundle: "app.studio" } } };

test("Agent Usage renders inside the existing dialog with the saved preferences and no new overlay", async () => {
  const state = {
    "agent-usage.codex": false, "agent-usage.collectDevcontainers": false,
    "agent-usage.modelRules": { "local-*": "other" },
    "agent-usage.modelPrices": { "local-chat": { in: 1.5, out: 3 } },
    "agent-usage.models": [{ agent: "claude", model: "local-chat", auto: true }],
  };
  const initial = JSON.stringify(state);
  const clicks = new Map(), paths = [];
  const node = () => {
    let key;
    const el = new Proxy({}, { get: (_, method) => (a, b) => {
      if (method === "id") key = a;
      if (method === "on_click") clicks.set(key, a);
      if (method === "when" && a) b(el);
      return el;
    } });
    return el;
  };
  const h = {
    ...rules, ...registry, C: controls(node), showBirthday, seenList: rules.seen, apps, shared: key => state[key], checking: () => false,
    theme: () => ({}), settings: () => ({}), window: () => null, appHome: () => "/demo",
    props: () => ({ overlay: "o1", usageOverlay: "dashboard", section: "usage", tab: "models", agent: "claude", model: "local-chat" }),
    div: node, h_flex: node, v_flex: node, icon: node, button: node, caption: node, segmented: node, input: node, row: node, section: node,
    InputState: { new: ({ value }) => ({ on() {}, focus() {}, value: () => value, set_value: v => { value = v; } }) },
    readTextFile: async path => { paths.push(path); return path.endsWith("mod.json") ? "{}" : null; },
  };
  const { ModelSettings } = functionsFrom(new URL("./settings-models.js", import.meta.url), { ...h }, ["ModelSettings"]);
  const { UsageSettings } = functionsFrom(new URL("./settings.js", import.meta.url), { ...h, ModelSettings }, ["UsageSettings"]);
  const mod = view(new URL("./main.js", import.meta.url), { ...h, UsageSettings });
  const { cx, settle } = events();
  cx.focus_handle = () => ({ focus() {} });
  mod.init({}, cx);
  await settle();
  assert.equal(mod.section, "usage");
  assert.equal(mod.usage.overlay, "o1");
  assert.equal(mod.usage.usageOverlay, "dashboard");
  assert.equal(mod.usage.tab, "models");
  assert.equal(mod.usage.models.price.in.value(), "1.5");
  assert.equal(mod.usage.models.price.out.value(), "3");
  assert.equal(mod.usage.helpers.claude, false); // Old installed mod without helpers.
  assert.ok(paths.includes("/demo/mods/agent-usage/mod.json"));
  assert.equal(mod.usage.helpers.simple, false);
  assert.equal(mod.usage.helpers.forecast, false);
  assert.equal(mod.usage.helpers.mistral, false);
  assert.ok(paths.includes("/demo/mods/agent-usage/forecast-schedule.js"));
  assert.ok(paths.includes("/demo/mods/agent-usage/compact.js"));
  mod.render();
  mod.usage.models.price.in.set_value("2");
  clicks.get("section-quick")({}, cx);
  assert.equal(mod.section, "quick");
  clicks.get("section-usage")({}, cx);
  assert.equal(mod.section, "usage");
  assert.equal(mod.usage.models.price.in.value(), "2");
  assert.equal(JSON.stringify(state), initial);
  const direct = view(new URL("./main.js", import.meta.url), { ...h, UsageSettings, props: () => ({ overlay: "o2" }), checking: () => true });
  direct.init({}, cx);
  assert.equal(direct.usage.overlay, "o2");
  assert.equal(direct.usage.usageOverlay, undefined);
});

test("Settings checks the installed registry even when an old installation has a Vibe icon", async () => {
  const registryPath = "/demo/mods/agent-usage/usage-agents.js";
  let text = "";
  const mod = view(new URL("./main.js", import.meta.url), { ...registry, appHome: () => "/demo",
    readTextFile: async path => path === registryPath ? text : "installed" });
  const { cx, settle } = events();
  mod.usage = {};
  mod.findUsage(cx);
  await settle();
  assert.equal(mod.usage.helpers.mistral, false);
  assert.equal(mod.usage.helpers.names, false);
  text = registry.MISTRAL_QUOTA_NETWORK;
  mod.findUsage(cx);
  await settle();
  assert.equal(mod.usage.helpers.mistral, true);
  assert.equal(mod.usage.helpers.claudeOnline, false);
  assert.equal(mod.usage.helpers.names, false);
  text = readFileSync(new URL("./usage-agents.js", import.meta.url), "utf8");
  mod.findUsage(cx);
  await settle();
  assert.equal(mod.usage.helpers.mistral, true);
  assert.equal(mod.usage.helpers.claudeOnline, true);
  assert.equal(mod.usage.helpers.names, true);
});

test("Settings without Agent Usage falls back to External apps on an old section link", async () => {
  const mod = view(new URL("./main.js", import.meta.url), { ...registry, appHome: () => "/demo", readTextFile: async () => null });
  const { cx, settle } = events();
  mod.section = "usage";
  mod.usage = {};
  mod.findUsage(cx);
  await settle();
  assert.equal(mod.hasUsage, false);
  assert.equal(mod.section, "apps");
});

test("the menus read the order saved by settings and skip disabled launchers", () => {
  const old = apps.readApps(JSON.stringify({ apps: [custom, "vscode"], keep: 42 }));
  let updated = apps.move(old, 1, -1);
  assert.deepEqual(config(JSON.stringify(updated)).map(a => a.id), ["vscode", "studio"]);
  updated = apps.toggle(updated, custom, false);
  assert.deepEqual(config(JSON.stringify(updated)).map(a => a.id), ["vscode"]);
  const reopened = apps.readApps(JSON.stringify(updated));
  assert.deepEqual(apps.inactive(reopened), [custom, "obsidian", "textedit"]);
  assert.deepEqual(apps.toggle(reopened, custom, true).apps, ["vscode", custom]);
  assert.equal(reopened.keep, 42);
  assert.deepEqual(old.apps, [custom, "vscode"]);
  assert.deepEqual(apps.readApps(null).apps, ["vscode", "obsidian", "textedit"]);
  assert.deepEqual(apps.readApps('{"apps":[]}').apps, []);
});

test("editing the local launcher preserves other platforms and literal argument boundaries", () => {
  const entry = apps.launcher(custom, "macos", { id: "studio", label: "Studio 2", folder: true, file: true,
    extensions: ".js, .md", bundle: false, program: "studio", args: "--project\n{repo}\none argument", at: "{path}:{line}:{column}" });
  assert.deepEqual(entry.launch.linux, custom.launch.linux);
  assert.deepEqual(entry.launch.macos, { command: "studio", args: ["--project", "{repo}", "one argument"], at: ["{path}:{line}:{column}"] });
  const doc = apps.saveLauncher({ apps: [], disabledApps: [custom] }, custom, entry);
  assert.deepEqual(apps.readApps(JSON.stringify(doc)).disabledApps, [entry]);
  assert.deepEqual(doc.apps, []);
  assert.throws(() => apps.readApps(JSON.stringify(apps.saveLauncher(doc, null, entry))), /unique/);
  assert.throws(() => apps.readApps('{"apps":42}'));
  assert.throws(() => apps.readApps('{"apps":["default"]}'));
});

test("conflicting edits and invalid files survive a settings save", async () => {
  let file = null;
  const mod = view(new URL("./main.js", import.meta.url), { apps, appHome: () => "/demo",
    readTextFile: async () => file,
    writeTextFile: async (_path, text, expected) => {
      if (file !== expected) throw Error("File changed");
      file = text;
    } });
  const { cx, settle } = events();
  mod.load(cx); await settle();
  mod.save(cx, { ...mod.doc, apps: ["vscode"] }); await settle();
  assert.deepEqual(JSON.parse(file).apps, ["vscode"]);
  file = '{"apps":["textedit"],"project":"elsewhere"}';
  mod.save(cx, { ...mod.doc, apps: [] }); await settle();
  assert.match(mod.error, /Reload/);
  assert.equal(JSON.parse(file).project, "elsewhere");
  file = "invalid JSON";
  mod.load(cx); await settle();
  assert.equal(mod.doc, null);
  mod.save(cx, { apps: [] }); await settle();
  assert.equal(file, "invalid JSON");
});

test("Escape closes an open launcher form or the Restore question before the dialog", async () => {
  let actions, write, closed = 0, keyboard = "dialog";
  const buttons = new Map();
  const node = () => {
    const el = new Proxy({}, { get: (_, method) => (a, b) => {
      if (method === "on_action") actions.set(a, b);
      if (method === "when" && a) b(el);
      return el;
    } });
    return el;
  };
  const field = { new: ({ value }) => ({ value: () => value, focus: () => { keyboard = "field"; } }) };
  const mod = view(new URL("./main.js", import.meta.url), {
    apps, C: controls(node), theme: () => ({}), settings: () => ({}), shared: () => undefined, layoutOptions: () => ({}), appHome: () => "/demo",
    writeTextFile: () => new Promise((resolve, reject) => { write = { resolve, reject }; }),
    div: node, h_flex: node, v_flex: node, icon: node, caption: node, card: node, heading: node, input: node, row: node, toggle: node,
    button: (_t, id, _label, action) => { buttons.set(id, action); return node(); }, InputState: field, TextareaState: field,
  });
  const { cx, settle } = events();
  cx.stop_propagation = () => {};
  Object.assign(mod, { section: "apps", platform: "macos", doc: apps.readApps(JSON.stringify({ apps: [custom, "vscode"] })),
    handle: { focus: () => { keyboard = "dialog"; } } });
  let step = false;
  mod.usage = { tabs: node, content: node, pageId: () => "models", hasStep: () => step, back: () => { step = false; } };
  // As in Herdr: when a field is gone or a button has no action, the keyboard goes to the
  // dialog's frame. Escape there, or with no listener for its binding, closes the dialog.
  const draw = () => {
    actions = new Map();
    buttons.clear();
    mod.render(cx);
    const holds = keyboard === "dialog" || (keyboard === "field" ? mod.form : buttons.get(keyboard));
    if (!holds) keyboard = "frame";
  };
  const escape = () => {
    draw();
    const taken = keyboard !== "frame" && actions.get("overlay.close");
    if (taken) taken({}, cx);
    else closed++;
  };
  const press = id => { draw(); keyboard = id; buttons.get(id)(cx); };

  mod.edit(null, cx);
  mod.error = "Enter a name.";
  escape();
  assert.deepEqual([mod.form, mod.error, keyboard, closed], [null, "", "dialog", 0]);
  mod.reset = true;
  escape();
  assert.deepEqual([mod.reset, keyboard, closed], [false, "dialog", 0]);
  escape();
  assert.equal(closed, 1);

  // Their own buttons start a save. Escape waits for it, as Cancel does, and works when it fails.
  for (const [open, button, shown] of [
    [() => mod.edit(mod.doc.apps[0], cx), "save-launcher", () => Boolean(mod.form)],
    [() => { mod.reset = true; }, "reset-confirm", () => mod.reset],
  ]) {
    open();
    press(button);
    escape();
    assert.deepEqual([mod.busy, shown(), closed], [true, true, 1], button);
    write.reject(Error("File changed"));
    await settle();
    assert.match(mod.error, /Reload/);
    escape();
    assert.deepEqual([shown(), closed], [false, 1], button);
  }

  // A save from an app's row leaves the keyboard where it is.
  press("studio-down");
  assert.deepEqual([mod.busy, keyboard], [true, "studio-down"]);
  write.resolve();
  await settle();

  // A form left open under External apps is not on screen in another section.
  mod.edit(null, cx);
  mod.section = "usage";
  keyboard = "dialog";
  escape();
  assert.deepEqual([Boolean(mod.form), closed], [true, 2]);

  // A guide, a link confirmation or a forecast day of Agent Usage goes back first.
  step = true;
  escape();
  assert.deepEqual([step, closed], [false, 2]);
  step = true;
  mod.section = "features";
  escape();
  assert.deepEqual([step, closed], [true, 3]);
});

test("the timeout goes by 5 minutes, and by 1 below 5, from the value that is saved now", () => {
  const state = new Map(), key = "quick-actions.timeoutMin", made = new Map();
  const node = () => {
    const el = { calls: {} };
    const proxy = new Proxy(el, { get: (_, method) => method === "calls" ? el.calls : a => {
      if (method === "id") made.set(a, el);
      el.calls[method] = a;
      return proxy;
    } });
    return proxy;
  };
  // The real control, as a dialog draws it: a stop of Tab with a role and a label.
  const button = { new: id => node().id(id) };
  const C = functionsFrom(new URL("./controls.js", import.meta.url), { div: node, h_flex: node, v_flex: node, svg: node, Button: button,
    checking: () => false, keys: () => [], props: () => ({ overlay: "o1" }) }, ["control", "chrome"]);
  const { stepper } = functionsFrom(new URL("./ui.js", import.meta.url), { C, div: node, h_flex: node, v_flex: node, svg: node }, ["stepper"]);
  const shown = [];
  const mod = view(new URL("./main.js", import.meta.url), { shared: k => state.get(k), setShared: (k, v) => state.set(k, v),
    div: node, h_flex: node, v_flex: node, card: node, row: node, button: node, caption: node,
    stepper: (...args) => { shown.push(args[3]); return stepper(...args); } });
  const { cx } = events();
  const draw = () => { made.clear(); mod.quick({}); return shown.at(-1); };
  const press = id => { draw(); made.get(id).calls.on_click?.({}, cx); return draw(); };

  assert.equal(draw(), "30 min"); // Nothing is saved before a press.
  assert.equal(state.size, 0);
  const { calls } = made.get("timeout-less");
  assert.deepEqual([calls.tab_stop, calls.accessibility_label, calls.tooltip],
    [true, "Background job timeout, 30 min. Decrease to 25 min", "Decrease to 25 min"]);
  assert.equal(press("timeout-more"), "35 min");
  assert.equal(state.get(key), 35);
  const down = from => { state.set(key, from); press("timeout-less"); return state.get(key); };
  const up = from => { state.set(key, from); press("timeout-more"); return state.get(key); };
  // A value between two steps, saved by an older version, goes to the next one on that side.
  assert.deepEqual([10, 7, 5, 4.5, 2, 1, 0.5].map(down), [5, 5, 4, 4, 1, 1, 0.5]);
  assert.deepEqual([0.5, 1, 4, 4.5, 5, 7, 10].map(up), [1, 2, 5, 5, 10, 10, 15]);
  // At the shortest the button does nothing, and is not disabled: it would lose the keyboard.
  state.set(key, 1);
  draw();
  const least = made.get("timeout-less").calls;
  assert.deepEqual([least.on_click, least.disabled, least.opacity, least.tooltip], [undefined, undefined, 0.4, "1 min is the shortest"]);
  // Another dialog changed it since this one was drawn: a press goes on from there.
  state.set(key, 30);
  draw();
  const more = made.get("timeout-more").calls.on_click;
  state.set(key, 60);
  more({}, cx);
  assert.equal(state.get(key), 65);
});

test("double-click extensions can be applied, corrected and cleared", () => {
  const state = new Map(), key = "file-explorer.externalExtensions";
  const mod = view(new URL("./main.js", import.meta.url), {
    shared: k => state.get(k), setShared: (k, v) => state.set(k, Array.from(v)),
  });
  const { cx } = events();
  let value = "PDF, .png .PDF, tar.gz";
  mod.extensionsBase = "";
  mod.extensions = { value: () => value, set_value: v => { value = v; } };
  mod.saveExtensions(cx);
  assert.deepEqual(state.get(key), [".pdf", ".png", ".tar.gz"]);
  assert.equal(value, ".pdf, .png, .tar.gz");
  for (const invalid of ["*.png", "docs/.pdf", ".", ".\u0307"]) {
    value = invalid; mod.saveExtensions(cx);
    assert.match(mod.extensionsError, /Enter file extensions/);
    assert.equal(state.get(key).length, 3);
  }
  value = "PDF, İ"; mod.saveExtensions(cx);
  assert.equal(value, ".pdf, .i\u0307");
  mod.saveExtensions(cx);
  assert.equal(mod.extensionsError, "");
  value += ", png"; mod.saveExtensions(cx);
  assert.deepEqual(state.get(key), [".pdf", ".i\u0307", ".png"]);
  state.set(key, [".svg"]);
  value = ""; mod.saveExtensions(cx);
  assert.equal(value, ".svg");
  assert.match(mod.extensionsError, /changed elsewhere/);
  value = ""; mod.saveExtensions(cx);
  assert.deepEqual(state.get(key), []);
  assert.equal(mod.extensionsError, "");
});

test("a birthday is typed with the month's name, saved as MM-DD and cleared", () => {
  assert.deepEqual(["17 May", "May 17", "17th of may", "3 sept", "29 February", " "].map(readBirthday), ["05-17", "05-17", "05-17", "09-03", "02-29", ""]);
  for (const wrong of ["05-17", "17/5", "17", "May", "31 April", "0 May", "17 May 1990", "17 ma", "17 Mayo", "17 May June"]) assert.equal(readBirthday(wrong), null, wrong);
  assert.deepEqual(["05-17", "12-01", null, undefined, "", "13-01", "soon"].map(showBirthday), ["17 May", "1 December", "", "", "", "", ""]);

  const state = new Map(), key = "holiday-goodies.birthday";
  const mod = view(new URL("./main.js", import.meta.url), { readBirthday, showBirthday, shared: k => state.get(k), setShared: (k, v) => state.set(k, v) });
  const { cx } = events();
  let value = "may 17";
  mod.birthdayBase = "";
  mod.birthday = { value: () => value, set_value: v => { value = v; } };
  mod.saveBirthday(cx);
  assert.deepEqual([state.get(key), value, mod.birthdayError], ["05-17", "17 May", ""]);
  value = "tomorrow"; mod.saveBirthday(cx);
  assert.deepEqual([state.get(key), value], ["05-17", "tomorrow"]);
  assert.match(mod.birthdayError, /such as 17 May/);
  state.set(key, "06-02");
  value = "3 June"; mod.saveBirthday(cx);
  assert.deepEqual([state.get(key), value], ["06-02", "2 June"]);
  assert.match(mod.birthdayError, /changed elsewhere/);
  value = ""; mod.saveBirthday(cx);
  assert.deepEqual([state.get(key), mod.birthdayError], [null, ""]);
});

test("Features switches share choices across layouts and keep the interval through off/on", () => {
  const state = {}, controls = new Map(), groups = [];
  const el = new Proxy({}, { get: () => () => el });
  const mod = view(new URL("./main.js", import.meta.url), {
    shared: key => state[key], setShared: (key, value) => { state[key] = value; },
    layoutOptions: () => ({}), div: () => el, v_flex: () => el, h_flex: () => el, caption() {}, input() {},
    heading: (_t, text) => { groups.push([text]); }, card: (_t, rows) => { groups.at(-1).push(...rows); }, row: (_t, title) => title,
    button: (_t, id) => controls.set(id, {}),
    toggle: (_t, id, label, on, click) => controls.set(id, { on, click }),
    segmented: (_t, id, choices, value, click) => controls.set(id, { choices, value, click }),
  });
  const keys = ["machine_stats", "spotify_mini", "agent_usage", "container_discovery", "agent_tasks", "issues", "holiday_goodies"];
  mod.available = { ...Object.fromEntries(keys.map(k => [k, true])), music_player: true };
  mod.platform = "macos";
  mod.features({});
  const refresh = controls.get("stats-refresh");
  assert.deepEqual(Array.from(refresh.choices, c => c[0]), ["10", "30", "60"]);
  assert.equal(refresh.value, "10");
  assert.ok(controls.has("save-birthday"));
  // Each feature is under the part of the window it shows in.
  assert.deepEqual(groups.map(group => group.slice(0, 3)), [["Sidebar", "Agent Usage", "Machine Stats"], ["Right panel", "Issues", "Database Explorer"],
    ["Tabs and pane headers", "Toolbar labels", "Holiday Goodies"], ["Status bar", "Mini Music", "Music app"]]);
  // The labels are no feature: their switch has a key of its own, and is off at first.
  assert.equal(controls.get("toolbar-labels").on, false);
  controls.get("toolbar-labels").click();
  assert.deepEqual(state, { "tabs-names.toolbarLabels": true });
  refresh.click("30");
  const app = controls.get("music-player");
  assert.deepEqual([app.value, ...Array.from(app.choices, c => c[1])], ["spotify", "Spotify", "Apple Music"]);
  app.click("apple_music");
  mod.features({});
  assert.equal(controls.get("music-player").value, "apple_music");
  // Older versions only support Spotify.
  controls.clear();
  mod.available.music_player = false;
  mod.features({});
  assert.deepEqual([controls.has("feature-spotify_mini"), controls.has("music-player")], [true, false]);
  mod.available.music_player = true;
  mod.features({});
  for (const k of keys) {
    const control = controls.get("feature-" + k);
    assert.ok(control.on);
    control.click();
  }
  controls.clear();
  mod.features({});
  assert.equal(controls.has("stats-refresh"), false);
  assert.equal(controls.has("music-player"), false);
  assert.equal(controls.has("save-birthday"), false);
  for (const k of keys) assert.equal(controls.get("feature-" + k).on, false);
  controls.get("feature-machine_stats").click();
  controls.clear();
  mod.platform = "windows";
  mod.available.agent_usage = false;
  mod.features({});
  assert.equal(controls.has("feature-spotify_mini"), false);
  assert.equal(controls.has("feature-agent_usage"), false);
  assert.equal(controls.get("stats-refresh").value, "30");
  assert.equal(state["powertools.features"].container_discovery, false);
  assert.equal(state["powertools.features"].agent_tasks, false);
});

test("the embedded Collection switch uses the same mode preference as Agent Usage", async () => {
  const mode = await import("./usage-mode.js");
  const state = {};
  const el = new Proxy({}, { get: () => () => el });
  let flip;
  const { collectionSettings } = functionsFrom(new URL("./settings-collection.js", import.meta.url), {
    ...mode, ...registry, ...subscriptions, section: () => el, row: () => el, v_flex: () => el,
    shared: key => state[key], setShared: (key, value) => { state[key] = value; },
    toggle: (_t, id, label, on, click) => { if (id === "simple-mode") flip = click; },
  }, ["collectionSettings"]);
  collectionSettings({});
  flip();
  assert.equal(state["agent-usage.simpleMode"], true);
});

test("the title and the X stay above the page that scrolls, on every page", () => {
  const byId = new Map(), bars = new Map();
  const node = () => {
    const inside = [];
    let id;
    const el = new Proxy({}, { get: (_, method) => method === "inside" ? inside : (a, b) => {
      if (method === "id") byId.set(id = a, el);
      if (method === "child" && a?.inside) inside.push(a);
      if (method === "mode") bars.set(id, a);
      if (method === "when" && a) b(el);
      return el;
    } });
    return el;
  };
  const within = (el, id) => el === byId.get(id) || el.inside.some(child => within(child, id));
  const { cx } = events();
  for (const width of [880, 600]) for (const section of ["apps", "features", "repositories", "quick", "usage"]) {
    byId.clear();
    const mod = view(new URL("./main.js", import.meta.url), { apps, repositories: { saved: () => [] }, C: controls(node), theme: () => ({}), settings: () => ({}), shared: () => undefined, layoutOptions: () => ({}),
      div: node, h_flex: node, v_flex: node, icon: node, button: node, caption: node, card: node, heading: node, input: node, row: node, toggle: node, segmented: node, stepper: node,
      window: { viewport_size: () => ({ width, height: 700 }) } });
    Object.assign(mod, { section, platform: "macos", overlay: "o1", doc: apps.readApps(null), handle: {},
      usage: { tabs: () => node().id("tabs"), content: node, pageId: () => "models", hasStep: () => false } });
    const root = mod.render(cx), id = `body-${section}${section === "usage" ? "-models" : ""}`;
    assert.ok(within(root, "close-settings"), section);
    assert.equal(within(byId.get(id), "close-settings"), false, section);
    assert.equal(byId.has("tabs"), section === "usage");
    assert.equal(bars.get(id), "always", section);
  }
});

test("a switch has the name of its row in both states", () => {
  const el = new Proxy({}, { get: () => () => el }), labels = [], state = {};
  const mod = view(new URL("./main.js", import.meta.url), { apps, shared: key => state[key], setShared: (key, value) => { state[key] = value; },
    div: () => el, v_flex: () => el, h_flex: () => el, card: () => el, row: () => el, button: () => el, heading: () => el, caption: () => el, layoutOptions: () => ({}),
    toggle: (_t, _id, label, on, click) => { labels.push([label, on]); return click; } });
  mod.doc = apps.readApps(JSON.stringify({ apps: [custom] }));
  mod.appRow({}, custom, 0, true);
  mod.appRow({}, custom, 0, false);
  mod.features({});
  state["tabs-names.toolbarLabels"] = true;
  mod.features({});
  assert.deepEqual(labels, [["Studio", true], ["Studio", false], ["Toolbar labels", false], ["Toolbar labels", true]]);
});

test("the first choice keeps what the layout's options show, and nothing else of them", () => {
  const state = {}, options = { machine_stats: false, spotify_mini: true, stats_interval: "30", pane_gaps: "wide" };
  const mod = view(new URL("./main.js", import.meta.url), { apps, shared: key => state[key], setShared: (key, value) => { state[key] = typeof value === "object" ? { ...value } : value; }, layoutOptions: () => options });
  mod.setMusicPlayer("apple_music");
  assert.deepEqual(state["powertools.features"], { machine_stats: false, spotify_mini: true, stats_interval: "30", music_player: "apple_music" });
  // From then on the shared choices are the ones that count.
  options.machine_stats = true;
  mod.setFeature("issues", false);
  assert.deepEqual(state["powertools.features"], { machine_stats: false, spotify_mini: true, stats_interval: "30", music_player: "apple_music", issues: false });
});

test("repository paths preserve filesystem roots and network shares", async () => {
  let entries = [];
  const { save, display } = functionsFrom(new URL("./repositories.js", import.meta.url), {
    ...gitPath, shared: () => entries, setShared: (_, value) => { entries = structuredClone(value); },
    home: () => "C:\\", exec: async () => ({ code: 0, stdout: "true" }),
  }, ["save", "display"]);
  const paths = { project: "/project", gitDir: "/bare", root: "/" };
  assert.equal(await save(paths), null);
  assert.deepEqual(entries[0], paths);
  assert.equal(await save({ project: "C:\\project\\", gitDir: "//server/share///bare/", root: "C:\\" }), null);
  assert.deepEqual(entries[1], { project: "C:/project", gitDir: "//server/share/bare", root: "C:/" });
  assert.equal(display("C:/project"), "~/project");
  assert.equal(await save({ project: "~//other", gitDir: "~/bare", root: "~" }), null);
  assert.deepEqual(entries[2], { project: "C:/other", gitDir: "C:/bare", root: "C:/" });
  assert.equal((await save({ ...paths, project: "C:/project//", gitDir: "/other" })).key, "project");
  assert.equal((await save({ ...paths, project: "/other", gitDir: "//server//share/bare" })).key, "gitDir");
  assert.equal((await save({ ...paths, root: "C:" })).key, "root");
});

test("editing a path during validation keeps the form open and saves only the next submission", async () => {
  const { cx, settle } = events();
  let release;
  const checking = new Promise(resolve => { release = resolve; });
  let saved = [];
  const repositories = functionsFrom(new URL("./repositories.js", import.meta.url), {
    ...gitPath, shared: () => structuredClone(saved), setShared: (_, value) => { saved = structuredClone(value); },
    exec: async () => { await checking; return { code: 0, stdout: "true" }; },
  }, ["save"]);
  const mod = view(new URL("./main.js", import.meta.url), { repositories });
  const paths = { project: "/before", gitDir: "/bare", root: "/files" };
  const fields = Object.fromEntries(Object.keys(paths).map(key => [key, { state: { value: () => paths[key] } }]));
  mod.repository = { fields, original: null };
  mod.saveRepository(cx);
  paths.project = "/after";
  release();
  await settle();
  assert.deepEqual(saved, []);
  assert.equal(mod.repository.fields.project.state.value(), "/after");
  assert.equal(mod.repository.saving, false);
  assert.match(mod.repository.problem.error, /save again/i);
  mod.saveRepository(cx);
  await settle();
  assert.deepEqual(saved, [paths]);
  assert.equal(mod.repository, null);
});

test("the bare repository form keeps invalid paths for correction and cancels without saving", async () => {
  const { cx, settle } = events();
  let saved = [], focused = 0;
  const repositories = functionsFrom(new URL("./repositories.js", import.meta.url), {
    ...gitPath,
    shared: () => structuredClone(saved), setShared: (key, value) => {
      assert.equal(key, "git-panel.repositories");
      saved = structuredClone(value);
    },
    home: () => "/home", exec: async () => ({ code: 0, stdout: "true" }),
  }, ["save", "saved", "display", "forget"]);
  const InputState = { new: ({ value }) => ({
    focus() {}, on() {}, value: () => value, set_value(text) { value = text; },
  }) };
  const mod = view(new URL("./main.js", import.meta.url), { repositories, InputState });
  Object.assign(mod, { section: "repositories", handle: { focus() { focused++; } } });
  mod.editRepository(null, cx);
  mod.saveRepository(cx);
  await settle();
  assert.equal(mod.repository.problem.key, "project");
  const { project, gitDir, root } = mod.repository.fields;
  project.state.set_value("~/helpers");
  gitDir.state.set_value("~/config.git");
  root.state.set_value("~");
  mod.saveRepository(cx);
  await settle();
  assert.equal(mod.asking(), false);
  assert.deepEqual(saved, [{ project: "/home/helpers", gitDir: "/home/config.git", root: "/home" }]);
  mod.editRepository(saved[0], cx);
  assert.equal(mod.repository.fields.root.state.value(), "~");
  mod.repository.fields.root.state.set_value("~/other");
  assert.ok(mod.back(cx));
  assert.equal(saved[0].root, "/home");
  assert.equal(focused, 2);
  const old = saved[0];
  assert.equal(await repositories.save({ ...old, project: "~/other" }, old), null);
  assert.ok((await repositories.save(old, old)).error);
  repositories.forget(old);
  assert.equal(saved[0].project, "/home/other");
});
