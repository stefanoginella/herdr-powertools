// The questions before something is lost: when a draft counts as changed, which ways out of the form
// ask, what a yes and a no do, and what the keys do in the form and in the question.
import test from "node:test";
import assert from "node:assert/strict";
import { formatShortcut } from "./shortcut.js";
import { events, functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";

const source = name => new URL(`./${name}.js`, import.meta.url);
const S = functionsFrom(source("store"), {}, ["KEY", "MOD", "blank", "normalize"]);
const FORM = functionsFrom(source("form"), {}, ["draftText", "errors"]);
// A text field.
const text = ({ value }) => ({ value: () => value, set_value(v) { value = v; }, on() {}, focus() {} });
const ACTION = { id: "q1", name: "Run tests", icon: "play", script: "npm test", filter: "app", where: "tab", confirm: true };

/** The dialog with a list of two, and the overlays it opens: `shown()` is the question on top. */
function setup({ save = async () => true, buttons = () => [] } = {}) {
  const h = events();
  const open = [], commands = [];
  const host = { openOverlay: spec => { open.push(spec); return `o${open.length}`; }, closeOverlay() {}, MOD: S.MOD };
  const Q = functionsFrom(source("ask"), host, ["ask", "tell", "waiting", "deleteQuestion", "discardQuestion"]);
  const actions = {};
  // Herdr's own Tab goes through every stop of the window. One thing has the keyboard.
  const tabs = { stops: [], at: null };
  const stop = name => ({ name, focus() { tabs.at = this; }, is_focused() { return tabs.at === this; } });
  const go = by => () => { const { stops } = tabs; tabs.at = stops.at((stops.indexOf(tabs.at) + by) % stops.length); };
  const el = new Proxy({}, { get: (_, method) => (...args) => {
    if (method === "when" && args[0]) args[1](el);
    if (method === "on_action") actions[args[0]] = args[1];
    return el;
  } });
  const mod = {
    S, ...FORM, ...Q, InputState: { new: text }, TextareaState: { new: text }, window: Object.assign(() => null, { focus_next: go(1), focus_prev: go(-1) }), U: { onPress() {} }, shared: () => null,
    run: command => commands.push(command), closeOverlay: id => { v.closed = id; }, props: () => ({}),
    theme: () => ({}), div: () => el, v_flex: () => el, editView: v => { buttons().forEach(name => v.keep(name)); }, outputView: v => { buttons().forEach(name => v.keep(name)); }, confirmView: () => null, listView: () => null,
    jobKey: (kind, id) => `${kind}-${id}`, allJobs: () => ({}), isRunning: () => false, jobOutput: async () => "", allowed: () => true, scriptText: async a => ({ text: a.script }), asksOf: () => [],
    runAction: async () => ({ background: true }), visible: v => [...v.list].sort((a, b) => Number(b.pinned) - Number(a.pinned)),
  };
  const v = view(source("main"), mod);
  Object.assign(v, {
    props: {}, view: "list", asking: null, agreed: null, selected: 1, handle: { ...stop("dialog"), focus() { tabs.at = this; v.keys = "dialog"; } },
    ends: [stop("start"), stop("end")], goes: { output: stop("output"), stop: stop("stop"), change: stop("change") }, marks: [],
    listScroll: { scroll_to_item() {} }, formScroll: { scroll_to_item(i) { v.row = i; } },
    search: { focus() { v.keys = "search"; } }, list: [S.normalize(ACTION), S.normalize({ id: "q2", name: "Lint", script: "npm run lint" })],
    async change(cx, fn) { if (!await save()) return; v.list = fn(v.list); return true; },
  });
  // The question's copy closes with an answer. Then the dialog's own task takes the command.
  const answer = (yes) => {
    open.pop();
    Q.tell(yes);
    for (const c of commands.splice(0)) if (c === "quick-actions.answered") v.answered(h.cx);
  };
  /** The actions that what is drawn now takes. */
  const drawn = () => {
    for (const name of Object.keys(actions)) delete actions[name];
    v.render(h.cx);
    return Object.keys(actions);
  };
  // Herdr closes the dialog when nothing drawn takes its binding of Escape.
  const escape = () => {
    drawn();
    if (actions["overlay.close"]) actions["overlay.close"]({}, { ...h.cx, stop_propagation() {} });
    else v.closed = "dialog";
  };
  return { ...h, v, mod, answer, escape, drawn, actions, tabs, stop, tell: Q.tell, commands, shown: () => open.at(-1)?.props.ask ?? null };
}

test("a draft is changed when a field differs from what the form opened with", () => {
  const { v, cx } = setup();
  const edits = {
    name: () => v.f.name.set_value("Run all tests"), script: () => v.script.set_value("npm run all"),
    file: () => v.f.file.set_value("~/run.sh"), filter: () => v.f.filter.set_value(""),
    icon: () => v.set(cx, d => { d.icon = "zap"; }), source: () => v.set(cx, d => { d.source = "file"; }),
    shell: () => v.set(cx, d => { d.shell = "bash"; }), where: () => v.set(cx, d => { d.where = "background"; }),
    confirm: () => v.set(cx, d => { d.confirm = false; }), pinned: () => v.set(cx, d => { d.pinned = true; }),
  };
  for (const [field, change] of Object.entries(edits)) {
    v.edit(cx, v.list[0]);
    assert.equal(v.changed(), false, `${field}, before`);
    change();
    assert.equal(v.changed(), true, field);
  }
});

test("a new empty action, a field put back and spaces that Save drops are no change", () => {
  const { v, cx } = setup();
  v.edit(cx, null);
  assert.equal(v.changed(), false);
  v.f.name.set_value("  ");
  v.script.set_value("\n\n");
  assert.equal(v.changed(), false);

  v.edit(cx, v.list[0]);
  v.f.name.set_value("Other");
  v.set(cx, d => { d.confirm = !d.confirm; });
  assert.equal(v.changed(), true);
  v.f.name.set_value("Run tests");
  v.set(cx, d => { d.confirm = !d.confirm; });
  assert.equal(v.changed(), false);
});

test("a description typed for the agent counts, and an action the agent's start saved does not", async () => {
  const { v, cx } = setup();
  Object.assign(v, { agentList: [], demo: false });
  v.edit(cx, null);
  v.f.name.set_value("Deploy");
  v.writer = { mode: "new", where: "background", desc: text({ value: "Pull, then deploy" }) };
  assert.equal(v.changed(), true);
  const started = Object.assign(view(source("main"), { S, ...FORM, setShared() {}, async startWriterBackground() {} }), v);
  const d = { ...started.collect(), source: "file", file: "~/deploy.sh", updatedAt: 5 };
  await started.writeWithAgent(cx, started.writer, d, "/home/deploy.sh", "Pull, then deploy", { key: "claude" });
  assert.equal(started.writer, null);
  assert.equal(started.changed(), false);
  started.f.name.set_value("Deploy it");
  assert.equal(started.changed(), true);
});

test("leaving a changed form asks; a no keeps the draft and a yes drops it", () => {
  const { v, cx, answer, shown } = setup();
  v.edit(cx, v.list[0]);
  v.back(cx);
  assert.equal(v.view, "list");
  assert.equal(shown(), null);

  v.edit(cx, v.list[0]);
  v.f.name.set_value("Other");
  v.back(cx);
  v.back(cx); // a second press opens no second question
  assert.equal(shown().title, "Discard the changes?");
  assert.equal(shown().danger, undefined);
  answer(false);
  assert.equal(shown(), null);
  assert.equal(v.view, "edit");
  assert.equal(v.collect().name, "Other");
  assert.equal(v.keys, "dialog");

  v.back(cx);
  answer(true);
  assert.equal(v.view, "list");
  assert.equal(v.draft, null);
  assert.equal(v.list[0].name, "Run tests");
});

test("Save leaves without a question, and asks when the list could not be saved", async () => {
  let works = true;
  const { v, cx, settle, shown } = setup({ save: async () => works });
  v.edit(cx, v.list[0]);
  v.f.name.set_value("Saved");
  v.save(cx);
  await settle();
  assert.equal(v.view, "list");
  assert.equal(shown(), null);
  assert.equal(v.list[0].name, "Saved");

  works = false;
  v.edit(cx, v.list[0]);
  v.f.name.set_value("Lost");
  v.save(cx);
  await settle();
  assert.equal(v.view, "edit");
  assert.equal(shown().button, "Discard");
});

test("a delete names the action and needs a yes", async () => {
  const { v, answer, settle, shown } = setup();
  v.askDelete(v.list[1]);
  assert.equal(shown().title, "Delete “Lint”?");
  assert.match(shown().detail, /can't be undone/);
  assert.equal(shown().danger, true);
  answer(false);
  await settle();
  assert.equal(v.list.length, 2);
  assert.equal(v.selected, 1);
  assert.equal(v.keys, "search");
  v.askDelete(v.list[1]);
  answer(true);
  await settle();
  assert.deepEqual(Array.from(v.list, a => a.name), ["Run tests"]);
});

test("a dialog that closes takes its question with it", () => {
  const { v, tell, commands } = setup();
  v.askDelete(v.list[0]);
  v.close();
  assert.equal(v.closed, "o1");
  tell(false);
  assert.deepEqual(commands, []);
  assert.equal(v.list.length, 2);
});

test("Escape in the form goes back, and under a question it closes the question", () => {
  const { v, cx, escape, shown } = setup();
  v.edit(cx, v.list[0]);
  escape();
  assert.equal(v.view, "list");
  v.edit(cx, v.list[0]);
  v.f.name.set_value("Other");
  escape();
  assert.equal(shown().button, "Discard");
  assert.equal(v.closed, undefined);
  escape(); // at once: the question is asked for, and not open yet
  assert.equal(v.closed, "o1");
  assert.equal(v.view, "edit");
});

test("Escape in the output goes back to the list, or to the form with its draft", () => {
  const { v, cx, escape } = setup();
  v.openOutput(cx, "run", v.list[0]);
  escape();
  assert.deepEqual([v.view, v.closed], ["list", undefined]);
  v.edit(cx, v.list[0]);
  v.f.name.set_value("Other");
  v.openOutput(cx, "write", v.list[0]);
  escape();
  assert.deepEqual([v.view, v.collect().name, v.closed], ["edit", "Other", undefined]);
});

test("Escape in the question before a run goes back to the list, and closes the runner's question", async () => {
  const { v, cx, settle, escape } = setup();
  v.runNow(cx, v.list[0]);
  await settle();
  assert.equal(v.view, "confirm");
  escape();
  assert.deepEqual([v.view, v.confirmAction, v.closed], ["list", null, undefined]);
  escape();
  assert.equal(v.closed, "dialog");

  const runner = setup();
  Object.assign(runner.v, { props: { confirm: "q1" }, view: "confirm" });
  runner.escape();
  assert.equal(runner.v.closed, "dialog");
});

test("Tab and Shift+Tab go around inside the view, and never to what is behind it", () => {
  const { v, cx, drawn, actions, tabs, stop } = setup();
  v.edit(cx, v.list[0]);
  drawn();
  tabs.stops = [stop("behind"), v.ends[0], stop("back"), stop("name"), stop("save"), v.ends[1], stop("outside")];
  const press = (key, n) => Array.from({ length: n }, () => { actions[`quick-actions.${key}`]({}, cx); return tabs.at.name; });
  v.handle.focus();
  assert.deepEqual(press("tab", 5), ["back", "name", "save", "back", "name"]);
  assert.deepEqual(press("shift-tab", 3), ["back", "save", "name"]);
  v.handle.focus();
  assert.deepEqual(press("shift-tab", 1), ["save"]);
});

test("the form, the output and the question before a run take Tab; the list and the runner's question leave it to Herdr", async () => {
  const { v, cx, settle, drawn } = setup();
  const takes = () => drawn().includes("quick-actions.tab");
  assert.equal(takes(), false);
  v.edit(cx, v.list[0]);
  assert.equal(takes(), true);
  v.openOutput(cx, "write", v.list[0]);
  assert.equal(takes(), true);
  v.leave(cx);
  v.runNow(cx, v.list[0]);
  await settle();
  assert.deepEqual([v.view, takes()], ["confirm", true]);
  v.props = { confirm: "q1" };
  assert.equal(takes(), false);
});

test("in the form, Tab scrolls to the row it comes to, and leaves the marks between the rows out", () => {
  const { v, cx, drawn, actions, tabs, stop } = setup();
  v.edit(cx, v.list[0]);
  drawn();
  v.marks = [0, 1, 2, 3].map(i => stop(`mark ${i}`));
  const [name, icons, script, end] = v.marks;
  tabs.stops = [v.ends[0], stop("back"), name, stop("name"), icons, script, stop("source"), stop("agent"), end, stop("save"), v.ends[1]];
  const press = (key, n) => Array.from({ length: n }, () => { v.row = null; actions[`quick-actions.${key}`]({}, cx); return [tabs.at.name, v.row]; });
  v.handle.focus();
  assert.deepEqual(press("tab", 6), [["back", null], ["name", 0], ["source", 2], ["agent", 2], ["save", null], ["back", null]]);
  assert.deepEqual(press("shift-tab", 4), [["save", null], ["agent", 2], ["source", 2], ["name", 0]]);
});

test("the dialog keeps the keyboard when the button that had it goes away", async () => {
  let drawnButtons = ["change", "stop"];
  const { v, cx, settle, drawn, tabs } = setup({ buttons: () => drawnButtons });
  v.edit(cx, v.list[0]);
  for (const name of ["stop", "change"]) {
    drawnButtons = ["change", "stop"];
    v.goes[name].focus();
    drawn();
    await settle();
    assert.equal(tabs.at.name, name);
    drawnButtons = drawnButtons.filter(n => n !== name);
    drawn();
    await settle();
    assert.equal(tabs.at.name, "dialog");
  }
  v.openOutput(cx, "write", v.list[0]);
  v.goes.stop.focus();
  v.closeOutput(cx);
  assert.deepEqual([v.view, tabs.at.name], ["edit", "dialog"]);
});

test("the keys of New and Edit work in the list only, so no draft is lost", async () => {
  const { v, cx, settle, drawn, actions, answer } = setup();
  // A key goes to the dialog that has the keyboard, and `herdr-app do` to every open one.
  const press = (command) => {
    drawn();
    actions[`quick-actions.${command}`]({}, cx);
    const draft = v.draft;
    v.fromList(cx, command);
    assert.equal(v.draft, draft);
  };
  press("edit");
  assert.deepEqual([v.view, v.draft.id, v.isNew], ["edit", "q2", false]);
  v.f.name.set_value("Other");
  for (const command of ["new", "edit"]) press(command);
  assert.deepEqual([v.view, v.collect().name], ["edit", "Other"]);
  v.openOutput(cx, "write", v.list[1]);
  press("new");
  assert.equal(v.view, "output");

  v.leave(cx);
  v.runNow(cx, v.list[0]);
  await settle();
  press("new");
  assert.equal(v.view, "confirm");
  v.leave(cx);
  v.askDelete(v.list[0]);
  press("new");
  assert.equal(v.view, "list");
  answer(false);
  press("new");
  assert.deepEqual([v.view, v.isNew], ["edit", true]);

  v.leave(cx);
  v.list = [];
  press("edit");
  assert.equal(v.view, "list");
});

// The empty list has no search field, and Herdr gives the keyboard of a field that is not drawn to its own
// frame around the dialog. There the key of New is Herdr's "New space".
test("the empty list has the keyboard in the dialog, after a delete and after a form that was not saved", async () => {
  const { v, cx, settle, answer } = setup();
  for (const [left, keys] of [[1, "search"], [0, "dialog"]]) {
    v.askDelete(v.list[0]);
    answer(true);
    await settle();
    assert.deepEqual([v.list.length, v.keys], [left, keys]);
  }
  v.fromList(cx, "new");
  v.keys = "form";
  v.leave(cx);
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.deepEqual([v.view, v.keys], ["list", "dialog"]);
});

test("a dialog that opens has the keyboard before its actions are read, and the search field gets it with them", async () => {
  const { mod, cx } = setup();
  let keys, read;
  const opened = view(source("main"), { ...mod, DEMO_CTX: {}, S: { ...S, loadList: () => new Promise(resolve => { read = list => resolve({ list }); }) },
    InputState: { new: () => ({ on() {}, focus() { keys = "search"; } }) }, ScrollHandle: { new: () => ({}) }, checking: () => false, keys: () => [],
    currentTarget: () => null, knownAgents: async () => [], readTextFile: async () => null, appHome: () => "", nextCommand: () => new Promise(() => {}) });
  const after = [], own = { ...cx, bind_keys() {}, focus_handle: () => ({ focus() { keys = "dialog"; }, is_focused: () => keys === "dialog" }), timer: { every() {}, after: (_ms, fn) => after.push(fn) } };
  opened.init({ overlay: "o1" }, own);
  after.forEach(fn => fn());
  assert.equal(keys, "dialog");
  const turn = () => new Promise(resolve => setTimeout(resolve));
  read([S.normalize(ACTION)]);
  await turn();
  assert.equal(keys, "search");
  // Another overlay has the keyboard while the actions are read again: it keeps it.
  keys = "palette";
  opened.loadedRev = undefined;
  opened.refresh(own);
  read([S.normalize(ACTION)]);
  await turn();
  assert.equal(keys, "palette");
});

test("a favorite moves, and the selection moves with it", async () => {
  const { v, cx, settle, mod } = setup();
  v.pin(cx, v.list[1]);
  await settle();
  assert.equal(v.selected, 0);
  v.selected = 1;
  v.pin(cx, v.list[1]);
  await settle();
  assert.equal(v.selected, 0);

  v.list = ["a", "b", "c"].map(id => S.normalize({ id }));
  v.pin(cx, v.list[2]);
  v.selected = 2; // before the list is saved
  await settle();
  assert.equal(mod.visible(v)[v.selected].id, "c");
});

test("the panel for the agent takes the keyboard from the button that opened it at once", () => {
  const { v, cx, tabs } = setup();
  Object.assign(v, { agentList: [] });
  v.edit(cx, null);
  v.openWriter(cx, "new");
  assert.equal(tabs.at.name, "dialog");
});

test("nothing runs under a question", async () => {
  const { v, cx, settle, answer } = setup();
  v.exec = async () => { v.ran = true; };
  v.askDelete(v.list[0]);
  v.runNow(cx, v.list[1]);
  await settle();
  assert.equal(v.ran, undefined);
  answer(false);
  v.runNow(cx, v.list[1]);
  await settle();
  assert.equal(v.ran, true);
});

test("a background action that has started leaves an open form alone, and shows the list elsewhere", async () => {
  const { v, cx, shown } = setup();
  v.edit(cx, null);
  v.f.name.set_value("My action");
  await v.exec(cx, v.list[0]);
  assert.equal(v.view, "edit");
  assert.equal(v.collect().name, "My action");
  assert.equal(shown(), null);
  Object.assign(v, { view: "confirm", confirmAction: v.list[0] });
  await v.exec(cx, v.list[0]);
  assert.equal(v.view, "list");
});

test("a question that no dialog waits for closes itself", () => {
  const { v, mod } = setup();
  const question = () => { v.closed = null; view(source("main"), mod).init({ ask: { title: "?" }, overlay: "o9" }, { focus_handle: () => ({ focus() {} }) }); return v.closed; };
  assert.equal(question(), "o9");
  v.askDelete(v.list[0]);
  assert.equal(question(), null);
});

test("Enter answers when it is let go, and only when it was pressed in the question", () => {
  const on = {};
  const el = new Proxy({}, { get: (_, method) => (...args) => { if (method.startsWith("on_key")) on[method] = args[0]; return el; } });
  const make = () => el;
  let closed = 0;
  const { askView, discardQuestion } = functionsFrom(source("ask"), { div: make, h_flex: make, v_flex: make, C: { esc: make, button: make }, closeOverlay() { closed++; } },
    ["askView", "discardQuestion"]);
  const cx = { stop_propagation() {} };
  const v = { props: { ask: discardQuestion(true), overlay: "o1" }, tabs: root => root };
  askView(v, {});
  on.on_key_down({ key: "enter", is_held: true }, cx);
  on.on_key_up({ key: "enter" }, cx);
  assert.equal(closed, 0);
  on.on_key_down({ key: "enter", is_held: false }, cx);
  on.on_key_down({ key: "enter", is_held: true }, cx);
  assert.equal(closed, 0);
  on.on_key_up({ key: "enter" }, cx);
  assert.equal(closed, 1);
  assert.equal(v.yes, true);
});

/** The controls that a function of `name`.js draws with ui.js: [id, what C.control() got and what the caller added]. `buttons` gets the buttons: [id, label or icon, options]. */
function controlsOf(name, host, fn, run, buttons = []) {
  const drawn = [];
  const element = (own = {}) => {
    const el = new Proxy({}, { get: (_, method) => (...args) => {
      if (method === "when") { if (args[0]) args[1](el); } else own[method] = args[0];
      return el;
    } });
    return el;
  };
  const make = () => element();
  const C = { control: (_t, id, action, o) => { const own = { action, ...o }; drawn.push([id, own]); return element(own); },
    button: (_t, id, label, _action, o) => { buttons.push([id, label, o]); return element(); }, icon: (_t, id, _path, tip, _action, o) => { buttons.push([id, tip, o]); return element(); },
    message: make, esc: make, field: make };
  const draws = { div: make, svg: make, h_flex: make, v_flex: make };
  const names = ["icon", "tint", "mono", "baseName", "control", "token", "button", "iconButton", "onPress"];
  const U = functionsFrom(source("ui"), { ...draws, C, settings: () => ({}) }, names);
  U.onPress(() => "pressed");
  run(functionsFrom(source(name), { ...draws, C, U, ...host }, [fn])[fn], U);
  return drawn;
}

test("the icons and the variables of the form are controls, and a press on one takes the keyboard to the dialog", () => {
  const { v, cx } = setup();
  v.edit(cx, v.list[0]);
  const t = { accent: "accent", foreground: "foreground", selected: "selected" };
  const icons = controlsOf("form", { ICONS: ["zap", "play"] }, "iconPicker", (iconPicker) => iconPicker(v, t, v.draft));
  assert.deepEqual(icons.map(([, o]) => [o.name, o.tip, o.press()]), [["zap", "zap", "pressed"], ["play, chosen", "play", "pressed"]]);
  // As the tiles of "Color & icon": no border and no background, but for the chosen one.
  assert.deepEqual(icons.map(([, o]) => [o.size, o.rounded, o.border_color, o.bg]), [[28, 7, undefined, undefined], [28, 7, "accent", "selected"]]);
  // On the chosen one, which has the accent border, the keyboard shows by another color.
  let ring;
  icons[1][1].focus({ border_color(color) { ring = color; } });
  assert.deepEqual([icons[0][1].focus, ring], [undefined, "foreground"]);
  icons[0][1].action(cx);
  assert.equal(v.draft.icon, "zap");

  let clicked = 0;
  const [[id, token]] = controlsOf("form", {}, "iconPicker", (_f, U) => U.token(t, "qa-var-0", "{folder}", "The folder", () => { clicked++; }));
  token.action(cx);
  assert.deepEqual([id, token.name, token.tip, token.press(), clicked], ["qa-var-0", "{folder}", "The folder", "pressed", 1]);
});

test("the state of a job is a control, and a stop of Tab in the selected row only", () => {
  const { v, cx } = setup();
  const host = { MOD: S.MOD, keys: () => [], window: () => null,
    asksOf: () => [], actionShortcuts: () => [], filterMatches: () => true, filterParts: () => [], SHELL_LABEL: {}, isRunning: () => false,
    jobOf: (kind) => (kind === "run" ? { reason: "Exit 1." } : {}), jobState: () => ({ text: "Failed", color: "red", icon: "alert" }),
  };
  const opened = [];
  v.openOutput = (_cx, kind, a) => opened.push(`${kind} ${a.id}`);
  const chips = (selected) => controlsOf("list", host, "row", (row) => row(v, {}, v.list[0], 0, selected));
  const [[first, run], [second, write]] = chips(true);
  assert.deepEqual([first, second, run.name, write.name], ["qa-job-run-q1", "qa-job-write-q1", "Failed", "Script: Failed"]);
  assert.deepEqual([run.tip, write.tip], ["Exit 1. Click to see the output.", "Click to see the output."]);
  run.action(cx);
  write.action(cx);
  assert.deepEqual(opened, ["run q1", "write q1"]);
  assert.deepEqual([run.tab_stop, write.tab_stop], [undefined, undefined]);
  assert.deepEqual(chips(false).map(([, o]) => o.tab_stop), [false, false]);
});

test("only the selected row has the white Run button and the keys, and New has its own", () => {
  const { v } = setup();
  const drawn = (bindings, fn, draw) => {
    const buttons = [], host = { MOD: S.MOD, keys: () => bindings, formatShortcut, window: () => ({ platform: "macos" }), asksOf: () => [], actionShortcuts: () => [],
      filterMatches: () => true, filterParts: () => [], SHELL_LABEL: {}, isRunning: () => false, jobOf: () => null };
    controlsOf("list", host, fn, draw, buttons);
    return Object.fromEntries(buttons.map(([id, label, o]) => [id.replace("-q1", ""), [label, o]]));
  };
  const row = (selected, bindings) => {
    const { "qa-run": [, run], "qa-edit": [edit] } = drawn(bindings, "row", (row) => row(v, {}, v.list[0], 0, selected));
    return [run.kind, run.tip, edit];
  };
  const bound = [{ section: "mod:quick-actions", keys: "cmd-n", action: "quick-actions.new" }, { section: "mod:quick-actions", keys: "cmd-e", action: "quick-actions.edit" }];
  assert.deepEqual(row(true, bound), ["primary", "Run (Enter)", "Edit… (⌘E)"]);
  assert.deepEqual(row(false, bound), [null, "Run", "Edit…"]);
  assert.deepEqual(row(true, []), ["primary", "Run (Enter)", "Edit…"]);
  const create = (bindings) => drawn(bindings, "newButton", (newButton) => newButton(v, {}, "qa-new"))["qa-new"][1].tip;
  assert.equal(create(bound), "New action… (⌘N)");
  assert.equal(create([]), "");
});

test("the question before a run names the action in quotes, and its button has no icon", () => {
  const { v } = setup();
  Object.assign(v, { confirmAction: v.list[0], preview: { expanded: "npm test" } });
  const buttons = [], texts = [];
  const element = () => new Proxy({}, { get: (_, method) => (...args) => {
    if (method === "child") texts.push(args[0]);
    if (method === "when" && args[0]) args[1](element());
    return element();
  } });
  const C = { esc: element, message: element, field: element };
  const U = { button: (_t, id, label, _action, o) => { buttons.push([id, label, o.iconName]); return element(); }, mono: () => "mono" };
  const { confirmView } = functionsFrom(source("form"), { C, U, div: element, svg: element, h_flex: element, v_flex: element, howText: () => "" }, ["confirmView"]);
  confirmView(v, {});
  assert.ok(texts.includes("Run “Run tests”?"));
  assert.deepEqual(buttons, [["qa-no", "Cancel", undefined], ["qa-yes", "Run", undefined]]);
});

test("the launcher's tooltip has the key that is bound, and its label has none", () => {
  const { mod } = setup();
  let icon;
  const status = (platform, bindings) => {
    view(source("main"), { ...mod, formatShortcut, anyRunning: () => false, keys: () => bindings, window: () => ({ platform }),
      h_flex: mod.v_flex, U: { icon: name => name }, C: { icon: (_t, _id, _icon, tip, _action, o) => { icon = [tip, o.name]; return { text_color() {} }; } } }).statusView({});
    return icon;
  };
  const name = "Quick Actions: click to open the list…";
  const bound = [{ section: "global", keys: "alt-q", action: "mod.open:quick-actions" }];
  assert.deepEqual(status("macos", bound), [`${name} (⌥Q)`, name]);
  assert.deepEqual(status("windows", bound), [`${name} (Alt Q)`, name]);
  assert.deepEqual(status("macos", []), [name, name]);
});
