import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import * as apps from "./apps.js";
import * as registry from "./usage-agents.js";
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
    props: () => ({ overlay: "o1", section: "usage", tab: "models", agent: "claude", model: "local-chat" }),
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
  text = readFileSync(new URL("./usage-agents.js", import.meta.url), "utf8");
  mod.findUsage(cx);
  await settle();
  assert.equal(mod.usage.helpers.mistral, true);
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
    apps, C: controls(node), theme: () => ({}), settings: () => ({}), shared: () => undefined, appHome: () => "/demo",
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
  mod.section = "tabs";
  escape();
  assert.deepEqual([step, closed], [true, 3]);
});

test("timeout changes use the runner's key and reject stale or invalid input", () => {
  const state = new Map();
  const mod = view(new URL("./main.js", import.meta.url), {
    shared: k => state.get(k), setShared: (k, v) => state.set(k, v),
  });
  const { cx } = events();
  let input = "0";
  mod.timeout = { value: () => input, set_value: v => { input = v; } };
  mod.saveTimeout(cx);
  assert.equal(state.size, 0);
  input = "4.5"; mod.saveTimeout(cx);
  assert.equal(state.get("quick-actions.timeoutMin"), 4.5);
  state.set("quick-actions.timeoutMin", 12);
  input = "8"; mod.saveTimeout(cx);
  assert.equal(input, "12");
  assert.equal(state.get("quick-actions.timeoutMin"), 12);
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
  const state = {}, controls = new Map();
  const el = new Proxy({}, { get: () => () => el });
  const mod = view(new URL("./main.js", import.meta.url), {
    shared: key => state[key], setShared: (key, value) => { state[key] = value; },
    layoutOptions: () => ({}), div: () => el, v_flex: () => el, h_flex: () => el, card() {}, caption() {}, heading() {}, row() {}, input() {},
    button: (_t, id) => controls.set(id, {}),
    toggle: (_t, id, label, on, click) => controls.set(id, { on, click }),
    segmented: (_t, id, choices, value, click) => controls.set(id, { choices, value, click }),
  });
  const keys = ["machine_stats", "spotify_mini", "agent_usage", "container_discovery", "agent_tasks", "issues", "holiday_goodies"];
  mod.available = Object.fromEntries(keys.map(k => [k, true]));
  mod.platform = "macos";
  mod.features({});
  const refresh = controls.get("stats-refresh");
  assert.deepEqual(Array.from(refresh.choices, c => c[0]), ["10", "30", "60"]);
  assert.equal(refresh.value, "10");
  assert.ok(controls.has("save-birthday"));
  refresh.click("30");
  for (const k of keys) {
    const control = controls.get("feature-" + k);
    assert.ok(control.on);
    control.click();
  }
  controls.clear();
  mod.features({});
  assert.equal(controls.has("stats-refresh"), false);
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
    ...mode, ...registry, section: () => el, row: () => el, v_flex: () => el,
    shared: key => state[key], setShared: (key, value) => { state[key] = value; },
    toggle: (_t, id, label, on, click) => { if (id === "simple-mode") flip = click; },
  }, ["collectionSettings"]);
  collectionSettings({});
  flip();
  assert.equal(state["agent-usage.simpleMode"], true);
});
