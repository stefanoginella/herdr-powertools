// The questions before something is lost: when a draft counts as changed, which ways out of the form
// ask, what a yes and a no do, and what the keys do in the form and in the question.
import test from "node:test";
import assert from "node:assert/strict";
import { events, functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";

const source = name => new URL(`./${name}.js`, import.meta.url);
const S = functionsFrom(source("store"), {}, ["KEY", "MOD", "blank", "normalize"]);
const FORM = functionsFrom(source("form"), {}, ["draftText", "errors"]);
// A text field. One at a time has the keyboard, and hears it.
let typing = null;
const text = ({ value }) => {
  const on = {};
  const s = { value: () => value, set_value(v) { value = v; }, on(event, fn) { on[event] = fn; }, blur() { typing = null; on.blur?.(); },
    focus() { typing?.blur(); typing = s; on.focus?.(); } };
  return s;
};
const ACTION = { id: "q1", name: "Run tests", icon: "play", script: "npm test", filter: "app", where: "tab", confirm: true };

/** The dialog with a list of two, and the overlays it opens: `shown()` is the question on top. */
function setup({ save = async () => true } = {}) {
  const h = events();
  const open = [], commands = [];
  const host = { openOverlay: spec => { open.push(spec); return `o${open.length}`; }, closeOverlay() {}, MOD: S.MOD };
  const Q = functionsFrom(source("ask"), host, ["ask", "tell", "waiting", "deleteQuestion", "discardQuestion"]);
  const actions = {};
  const el = new Proxy({}, { get: (_, method) => (...args) => {
    if (method === "when" && args[0]) args[1](el);
    if (method === "on_action") actions[args[0]] = args[1];
    return el;
  } });
  const mod = {
    S, ...FORM, ...Q, InputState: { new: text }, TextareaState: { new: text }, window: () => null, shared: () => null,
    run: command => commands.push(command), closeOverlay: id => { v.closed = id; }, props: () => ({}),
    theme: () => ({}), v_flex: () => el, editView: () => null, outputView: () => null, confirmView: () => null, listView: () => null,
    jobKey: (kind, id) => `${kind}-${id}`, allJobs: () => ({}), isRunning: () => false, jobOutput: async () => "", allowed: () => true, scriptText: async a => ({ text: a.script }), asksOf: () => [],
    runAction: async () => ({ background: true }),
  };
  const v = view(source("main"), mod);
  Object.assign(v, {
    props: {}, view: "list", asking: null, agreed: null, selected: 1, handle: { focus() { v.keys = "dialog"; } },
    search: { focus() { v.keys = "search"; } }, list: [S.normalize(ACTION), S.normalize({ id: "q2", name: "Lint", script: "npm run lint" })],
    async change(cx, fn) { if (!await save()) return; v.list = fn(v.list); return true; },
  });
  // The question's copy closes with an answer. Then the dialog's own task takes the command.
  const answer = (yes) => {
    open.pop();
    Q.tell(yes);
    for (const c of commands.splice(0)) if (c === "quick-actions.answered") v.answered(h.cx);
  };
  // Herdr closes the dialog when nothing drawn takes its binding of Escape.
  const escape = () => {
    delete actions["overlay.close"];
    v.render(h.cx);
    if (actions["overlay.close"]) actions["overlay.close"]({}, { ...h.cx, stop_propagation() {} });
    else v.closed = "dialog";
  };
  return { ...h, v, mod, answer, escape, tell: Q.tell, commands, shown: () => open.at(-1)?.props.ask ?? null };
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

test("Tab goes around the fields of the question before a run, and stays in the output", async () => {
  const { v, cx, settle } = setup();
  v.runNow(cx, v.list[0]);
  await settle();
  v.tab(1); // no fields: the keyboard stays on the dialog
  assert.equal(v.keys, "dialog");
  v.buildAsks(cx, [{ label: "Branch", def: "" }, { label: "Name", def: "v1" }]);
  const at = by => { v.tab(by); return v.askFields.find(f => f.state === v.field)?.label; };
  assert.deepEqual([at(1), at(1), at(1), at(-1)], ["Branch", "Name", "Branch", "Name"]);
  v.edit(cx, v.list[0]);
  v.openOutput(cx, "write", v.list[0]);
  const { field } = v;
  v.tab(1);
  assert.equal(v.field, field);
});

test("Tab goes around the text fields of the form, and not while a question is open", () => {
  const { v, cx } = setup();
  const at = () => Object.entries({ name: v.f.name, file: v.f.file, filter: v.f.filter, script: v.script, desc: v.writer?.desc }).find(([, s]) => s === v.field)?.[0];
  const keys = (by, n) => Array.from({ length: n }, () => { v.tab(by); return at(); });
  v.edit(cx, v.list[0]);
  assert.deepEqual(keys(1, 4), ["name", "script", "filter", "name"]);
  assert.deepEqual(keys(-1, 3), ["filter", "script", "name"]);
  v.set(cx, d => { d.source = "file"; });
  typing.blur(); // the keyboard is on the dialog
  assert.deepEqual(keys(-1, 3), ["filter", "file", "name"]);
  Object.assign(v, { agentList: [] });
  v.openWriter(cx, "new");
  assert.deepEqual(keys(1, 3), ["file", "desc", "filter"]);
  v.f.name.set_value("Other");
  v.back(cx);
  v.tab(1);
  assert.equal(at(), "filter");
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
  const { askView, discardQuestion } = functionsFrom(source("ask"), { div: make, h_flex: make, v_flex: make, closeOverlay() { closed++; } },
    ["askView", "discardQuestion"]);
  const cx = { stop_propagation() {} };
  const v = { props: { ask: discardQuestion(true), overlay: "o1" } };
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
