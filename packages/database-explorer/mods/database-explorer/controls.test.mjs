import test from "node:test";
import assert from "node:assert/strict";
import { functionsFrom } from "../../../../docs/tests/mod-view.mjs";

// An element that writes down what is called on it. A style is a function: it is given another one.
const element = (kind) => {
  const calls = [];
  const el = new Proxy({ kind, calls }, {
    get(target, name) {
      if (name in target) return target[name];
      return (...args) => {
        const style = ["hover", "focus"].includes(name) ? element("style") : null;
        if (style) args[0](style);
        calls.push([name, ...(style ? [style.calls] : args)]);
        return el;
      };
    },
  });
  return el;
};
const made = (kind) => ({ new: () => element(kind) });
let overlay = "o1"; // where the view is drawn: in a dialog, or null for a panel
let active = true; // Herdr's window
let clock = 1000;
const host = {
  props: () => ({ overlay }), keys: () => [], window: () => ({ active }), checking: () => false, Date: { now: () => clock },
  div: () => element("div"), svg: (path) => element(path), h_flex: () => element("row"), v_flex: () => element("column"),
  Button: made("Button"), Checkbox: made("Checkbox"), Radio: made("Radio"), Input: made("Input"), Textarea: made("Textarea"),
};
const C = functionsFrom(new URL("./controls.js", import.meta.url), host,
  ["spoken", "button", "tool", "icon", "field", "toggle", "segmented", "control", "dropdown", "choices", "hasKeyboard", "tabbed", "untabbed", "viewHasKeyboard", "listStop"]);
const t = new Proxy({}, { get: (_t, name) => String(name) });
const all = (el, name) => el.calls.filter((c) => c[0] === name).map((c) => c.slice(1));
const last = (el, name) => all(el, name).at(-1)?.[0];
// In a panel a control is a plain box, and its first child is the element of gpui-base for it.
const heardOf = (el) => all(el, "child")[0][0];
// A panel or a pane. `holder` is what has the keyboard, `run()` ends the tasks it started.
function panel(t2, drawn) {
  t2.after(() => { overlay = "o1"; active = true; });
  overlay = null;
  const jobs = [], view = {};
  const take = (next) => {
    const last = me.holder;
    me.holder = next;
    if (last?.heard) last.heard.blur({}, cx);
    if (next?.heard) next.heard.focus({}, cx);
  };
  const handle = () => { const h = { focus: () => take(h), is_focused: () => me.holder === h }; return h; };
  const timers = [];
  const cx = { ...context(), focus_handle: handle, bind_keys() {}, sleep: async () => {}, spawn: (fn) => { jobs.push(fn(cx)); }, timer: { after: (ms, fn) => timers.push({ at: clock + ms, fn }) } };
  const wait = (ms) => { clock += ms; for (const timer of timers.splice(0)) { if (timer.at <= clock) timer.fn(cx); else timers.push(timer); } };
  const list = handle();
  const field = () => { const f = { heard: {}, on(name, fn) { f.heard[name] = fn; }, focus: () => take(f) }; return f; };
  const draw = () => C.tabbed(view, cx, list, () => { drawn(); return element("panel"); });
  const key = (name) => { const act = all(draw(), "on_action").find(([action]) => action === "controls." + name); act?.[1]({}, cx); draw(); return Boolean(act); };
  const me = { cx, list, view, handle, field, take, draw, key, wait, holder: null, run: async () => { while (jobs.length) await Promise.all(jobs.splice(0)); } };
  return me;
}
const context = () => ({ stopped: 0, drawn: 0, stop_propagation() { this.stopped++; }, notify() { this.drawn++; } });

test("a tooltip is said without its key, and with every other word in brackets", () => {
  const say = { "Close (Esc)": "Close", "Find in this file (⌘F)": "Find in this file", "Save (Ctrl ⇧ S)": "Save",
    "Older (Page Up)": "Older", "Older (⌘Page Up)": "Older", "Zoom in (+)": "Zoom in", "Commit (Ctrl+Enter)": "Commit",
    "Fold all (⌘K, ⌘S)": "Fold all", "Fold all (Ctrl K, Ctrl S)": "Fold all", "main (old)": "main (old)",
    "Pull (fast-forward only)": "Pull (fast-forward only)", "Refresh": "Refresh" };
  for (const [tip, label] of Object.entries(say)) assert.equal(C.spoken(tip), label);
});

test("a click runs the action once and draws again; the press stops and runs `press` first", () => {
  const ran = [], cx = context();
  const el = C.button(t, "go", "Go", (cx, e) => ran.push(e.click_count), { press: () => ran.push("press") });
  all(el, "on_mouse_down")[0][1]({}, cx);
  last(el, "on_click")({ click_count: 1 }, cx);
  assert.deepEqual([ran, cx.stopped, cx.drawn], [["press", 1], 1, 1]);
});

test("Enter and Space stop at a control that has the keyboard, in a dialog with a modifier too", (t2) => {
  const shortcut = { control: false, alt: false, shift: false, platform: true, function: false };
  const pressed = [{ key: "enter" }, { key: "space" }, { key: "down" }, { key: "enter", modifiers: shortcut }];
  const stops = (el) => pressed.map((e) => { const cx = context(); last(el, "on_key_down")(e, cx); return cx.stopped; });
  const inDialog = C.tool(t, "wrap", "Wrap", () => {});
  assert.deepEqual(stops(inDialog), [1, 1, 0, 1]);
  let wrap, off = false;
  const me = panel(t2, () => { wrap = C.tool(t, "wrap", "Wrap", () => {}, { off }); });
  me.list.focus();
  me.key("tab");
  assert.deepEqual(stops(heardOf(wrap)), [1, 1, 0, 0]);
  off = true; // its own action disabled it: the list around it still gets no Enter
  me.draw();
  assert.deepEqual(stops(heardOf(wrap)), [1, 1, 0, 0]);
  // Whether it is in a dialog was asked when it was drawn: in a handler, props() may be another copy's.
  assert.deepEqual(stops(inDialog), [1, 1, 0, 1]);
});

test("a disabled control keeps its tooltip and takes no click, no hover and no Tab", () => {
  const el = C.icon(t, "refresh", "refresh.svg", "Refresh (R)", () => assert.fail(), { off: true });
  assert.equal(last(el, "tooltip"), "Refresh (R)");
  assert.equal(last(el, "accessibility_label"), "Refresh");
  assert.equal(last(el, "opacity"), 0.4);
  assert.equal(last(el, "disabled"), true); // a disabled Button is no tab stop
  for (const name of ["on_click", "hover", "cursor_pointer"]) assert.deepEqual(all(el, name), [], name);
  const off = C.toggle(t, "sounds", "Sounds", true, () => assert.fail(), { off: true, spin: true });
  assert.deepEqual([all(off, "on_change"), last(off, "opacity")], [[], 0.4]);
});

test("a disabled primary button is drawn as a disabled secondary one", () => {
  const look = (o) => { const el = C.button(t, "go", "Go", () => {}, o); return ["bg", "text_color", "opacity"].map((name) => last(el, name)); };
  assert.deepEqual(look({ kind: "primary" }), ["solid", "solid_foreground", undefined]);
  assert.deepEqual(look({ kind: "primary", still: true }), ["solid", "solid_foreground", undefined]);
  assert.deepEqual(look({ kind: "primary", off: true }), ["raised", "foreground", 0.4]);
  assert.deepEqual(look({ kind: "primary", off: true }), look({ off: true }));
});

test("a control that waits keeps the keyboard and its look, without a click", () => {
  const el = C.tool(t, "run", "Run", () => assert.fail(), { still: true });
  assert.deepEqual([last(el, "tab_stop"), all(el, "opacity"), all(el, "on_click"), all(el, "hover")], [true, [], [], []]);
});

test("only the choices that are not chosen can be picked", () => {
  const picked = [], cx = context();
  const box = C.segmented(t, "view", [["graph", "Graph"], ["refs", "Refs"]], "graph", (value) => picked.push(value));
  const [graph, refs] = last(box, "children");
  assert.deepEqual(all(graph, "on_change"), []);
  last(refs, "on_change")(true, cx);
  assert.deepEqual([picked, last(graph, "checked"), last(refs, "checked")], [["refs"], true, false]);
  const [again] = last(C.segmented(t, "view", [["graph", "Graph"]], "graph", (value) => picked.push(value), { again: true }), "children");
  last(again, "on_change")(false, cx);
  assert.deepEqual(picked, ["refs", "graph"]);
});

test("the press on a dropdown button with no action goes on to its Popover, unless it is disabled", (t2) => {
  let group, o = {};
  const me = panel(t2, () => { group = C.dropdown(t, "group", "Group by", null, o); });
  me.draw();
  assert.deepEqual([all(group, "on_mouse_down"), all(group, "on_click"), last(group, "cursor_pointer")], [[], [], undefined]);
  o = { off: true };
  me.draw();
  assert.equal(all(group, "on_mouse_down").length, 1);
});

test("Tab does nothing in the open list of a dropdown button", () => {
  const list = C.choices(t, "list", [["a", "A"]], "a", () => {});
  assert.deepEqual(all(list, "on_action").map(([name]) => name), ["controls.tab", "controls.shift-tab"]);
});

test("what is switched on, and the row of a list the arrow keys are on, are said", () => {
  assert.deepEqual([C.tool(t, "a", "Aa", () => {}, { on: true, name: "Match case" }), C.icon(t, "b", "b.svg", "Wrap (W)", () => {}, { on: true }), C.tool(t, "c", "Wrap", () => {})]
    .map((el) => last(el, "accessibility_label")), ["Match case, on", "Wrap, on", "Wrap"]);
  const rows = last(C.choices(t, "list", [["a", "A"], ["b", "B"]], "a", () => {}, { at: "b" }), "children");
  assert.deepEqual(rows.map((row) => all(row, "aria_active_descendant").length), [0, 1]);
});

test("a field listens to its state once, and shows the keyboard and then an error", () => {
  const heard = {}, cx = { ...context(), timer: { after() {} } };
  const state = { on(name, fn) { assert.ok(!heard[name]); heard[name] = fn; }, focus() {} };
  const line = (o) => last(C.field(t, state, o), "border_color");
  assert.equal(line(), "input");
  heard.focus({}, cx);
  assert.deepEqual([line(), line({ error: true }), cx.drawn], ["accent", "blocked", 1]);
  heard.blur({}, cx);
  assert.equal(line(), "input");
});

test("in a panel a control is the same box with and without the keyboard, and only what is in it takes it", (t2) => {
  const inDialog = C.button(t, "go", "Go", () => {});
  assert.deepEqual([inDialog.kind, last(inDialog, "tab_stop")], ["Button", true]);
  let go;
  const clicks = [];
  const me = panel(t2, () => { go = C.button(t, "go", "Go", () => clicks.push("go")); });
  // The element in the box has no size, so no press meets it.
  const shape = () => [go.kind, last(go, "id"), all(go, "track_focus"), all(go, "on_mouse_down").map(([button]) => button), heardOf(go).kind, last(heardOf(go), "size"), last(heardOf(go), "accessibility_label"), last(heardOf(go), "tab_stop")];
  const box = ["row", "go", [], ["left"], "Button", 0, "Go", false];
  me.draw();
  assert.deepEqual([shape(), all(heardOf(go), "track_focus")], [box, []]);
  // Pressed as it is now, released after Tab came to it: the click is the same box's.
  me.list.focus();
  me.key("tab");
  assert.deepEqual([shape(), last(heardOf(go), "track_focus") === me.holder], [box, true]);
  last(go, "on_click")({}, me.cx); // the pointer
  last(heardOf(go), "on_click")({}, me.cx); // Enter and Space
  assert.deepEqual(clicks, ["go", "go"]);
  // An overlay of the kind "window" stays open under dialogs, as a panel does.
  overlay = "o1";
  C.tabbed({}, me.cx, me.list, () => { go = C.button(t, "go", "Go", () => {}); return element("window"); }, true);
  assert.deepEqual(shape(), box);
});

test("the ring stays whatever border the caller sets, and goes after the keyboard has left the control", async (t2) => {
  let chip;
  const me = panel(t2, () => { chip = C.control(t, "chip", () => {}, { name: "bug" }).border_color("mine"); });
  me.draw();
  assert.equal(last(chip, "border_color"), "mine");
  me.list.focus();
  me.key("tab");
  assert.equal(last(chip, "border_color"), "accent");
  await me.run();
  const before = me.cx.drawn;
  me.wait(200);
  me.wait(200);
  assert.equal(me.cx.drawn, before); // the control still has the keyboard
  me.take(null); // a press on something else, a key or a dialog
  me.wait(200);
  assert.equal(me.cx.drawn, before + 1); // drawn again, now without the ring
  me.draw();
  assert.equal(last(chip, "border_color"), "mine");
  await me.run();
  me.wait(200);
  assert.equal(me.cx.drawn, before + 1); // and nothing looks any more
});

test("after the list of a dropdown button closes, the button is drawn again with the ring", async (t2) => {
  let open = false, group;
  const me = panel(t2, () => { group = C.dropdown(t, "group", "Group by", null, { open }); });
  const menu = me.handle();
  me.list.focus();
  me.key("tab");
  const button = me.holder;
  open = true;
  menu.focus();
  me.draw();
  open = false;
  me.draw(); // the list still has the keyboard here
  assert.equal(last(heardOf(group), "track_focus"), button); // and can give it back
  const before = me.cx.drawn;
  button.focus();
  await me.run();
  assert.equal(me.cx.drawn, before + 1);
  me.draw();
  assert.equal(last(group, "border_color"), "accent");
});

test("the root of tabbed() has the same id with and without the keys", (t2) => {
  let field;
  const me = panel(t2, () => C.field(t, field));
  field = me.field();
  me.draw();
  clock += 1000;
  me.take(field); // Herdr's Tab came to it: the keys are left out
  const root = me.draw();
  assert.deepEqual([last(root, "id"), all(root, "on_action")], ["controls", []]);
  me.take(null);
  assert.deepEqual([last(me.draw(), "id"), all(me.draw(), "on_action").length], ["controls", 2]);
});

test("in a panel Tab goes around its controls, its field and its list", (t2) => {
  let field;
  const me = panel(t2, () => {
    C.button(t, "new", "New", () => {});
    C.tool(t, "off", "Off", () => {}, { off: true });
    C.field(t, field);
  });
  field = me.field();
  const at = () => (me.holder === me.list ? "list" : me.holder === field ? "field" : "new");
  me.list.focus();
  const went = ["tab", "tab", "tab", "shift-tab", "shift-tab", "shift-tab"].map((key) => { me.key(key); return at(); });
  assert.deepEqual(went, ["new", "field", "list", "field", "new", "list"]);
});

test("a field that was asked for or clicked is a stop, and one that Herdr's Tab came to leaves Tab to Herdr", (t2) => {
  let field;
  const me = panel(t2, () => C.field(t, field));
  field = me.field();
  me.draw();
  clock += 1000;
  me.take(field);
  assert.equal(me.key("tab"), false);
  me.take(null);
  const press = all(all(me.draw(), "child")[1][0], "on_mouse_down_out")[0][0]; // hears every press in the window
  clock += 1000;
  press({});
  me.take(field);
  assert.equal(me.key("tab"), true);
  assert.equal(me.holder, me.list);
});

// Herdr takes the keyboard from the field first, and says up to 400 ms later that its window is not active.
const leaves = (me) => { const last = me.holder; me.take(null); me.wait(400); active = false; me.draw(); me.wait(300); return last; };
test("a field keeps the keyboard over a switch to another app, and over the next one", (t2) => {
  let field;
  const me = panel(t2, () => C.field(t, field));
  field = me.field();
  me.draw();
  me.wait(1000);
  field.focus();
  for (const _round of [1, 2]) {
    me.wait(1000);
    leaves(me);
    me.wait(5000);
    assert.deepEqual([C.hasKeyboard(field), C.viewHasKeyboard(me.view)], [true, true]);
    me.take(field); // it comes back before Herdr says that the window is active
    me.wait(400);
    active = true;
  }
  assert.equal(me.key("tab"), true);
  assert.equal(me.holder, me.list);
});

test("a field that did not get the keyboard back after a switch is one that Herdr's Tab came to", (t2) => {
  let field;
  const me = panel(t2, () => C.field(t, field));
  field = me.field();
  me.draw();
  field.focus();
  me.wait(1000);
  leaves(me);
  me.wait(5000);
  active = true; // and a dialog has the keyboard
  me.draw();
  assert.equal(C.viewHasKeyboard(me.view), false);
  me.wait(1000);
  active = false; // the next switch does not bring it back
  me.draw();
  assert.equal(C.viewHasKeyboard(me.view), false);
  active = true;
  me.take(field);
  assert.equal(me.key("tab"), false);
});

test("a field that was left without a switch does not count as one that has the keyboard", (t2) => {
  let field;
  const me = panel(t2, () => C.field(t, field));
  field = me.field();
  me.draw();
  field.focus();
  me.wait(1000);
  me.take(null);
  me.wait(1000);
  active = false; // later: the terminal had the keyboard
  me.draw();
  assert.equal(C.viewHasKeyboard(me.view), false);
});

test("from something that is no stop, Tab goes to the first stop and Shift+Tab to the list", async (t2) => {
  const me = panel(t2, () => { C.button(t, "new", "New", () => {}); C.button(t, "old", "Old", () => {}); });
  const other = me.handle();
  other.focus();
  me.key("shift-tab");
  await me.run();
  assert.equal(me.holder, me.list);
  other.focus();
  me.key("tab");
  await me.run();
  assert.ok(me.holder !== other && me.holder !== me.list);
  me.key("tab"); // from the first control to the second, not to the list
  assert.notEqual(me.holder, me.list);
});

test("a view has the keyboard on a control, in a field, also of the side not in use, and on its list", (t2) => {
  let field;
  const me = panel(t2, () => { C.button(t, "new", "New", () => {}); C.untabbed(() => C.field(t, field)); });
  field = me.field();
  const has = () => C.viewHasKeyboard(me.view);
  assert.equal(has(), false);
  me.draw();
  const seen = [has()];
  for (const stop of [me.list, field, null]) { me.take(stop); seen.push(has()); }
  me.list.focus();
  me.key("tab");
  assert.deepEqual([...seen, has()], [false, true, true, false, true]);
});

test("when the control with the keyboard is gone, the list gets it, unless a dialog has it", async (t2) => {
  let drawn = true;
  const me = panel(t2, () => { if (drawn) C.button(t, "run", "Run", () => {}); });
  const dialog = me.handle();
  const onRun = () => { drawn = true; me.list.focus(); me.key("tab"); assert.notEqual(me.holder, me.list); drawn = false; };
  onRun();
  assert.equal(last(me.draw(), "track_focus"), me.holder); // held, so Herdr does not give it to a terminal
  await me.run();
  assert.equal(me.holder, me.list);
  onRun();
  me.draw();
  dialog.focus(); // opened between the drawing and the task
  await me.run();
  assert.equal(me.holder, dialog);
});

test("a second list is a stop where it is drawn, and gives the keyboard to the first one when it goes away", async (t2) => {
  let drawn = true, files;
  const me = panel(t2, () => {
    C.button(t, "new", "New", () => {});
    if (drawn) C.listStop(files);
    C.button(t, "old", "Old", () => {});
  });
  files = me.handle();
  me.list.focus();
  me.key("tab");
  assert.notEqual(me.holder, files); // the first button
  me.key("tab");
  assert.equal(me.holder, files);
  assert.equal(C.viewHasKeyboard(me.view), true);
  me.key("tab");
  assert.ok(me.holder !== files && me.holder !== me.list); // the second button
  me.key("shift-tab");
  assert.equal(me.holder, files);
  drawn = false;
  assert.equal(last(me.draw(), "track_focus"), files);
  await me.run();
  assert.equal(me.holder, me.list);
});

test("Tab passes what untabbed() draws, and a control that comes to stand there gives the keyboard up", async (t2) => {
  let used = "left", field;
  const made = {};
  const side = (name) => { made[name] = C.button(t, name, name, () => {}); C.field(t, field); };
  const me = panel(t2, () => { for (const name of ["left", "right"]) { if (name === used) side(name); else C.untabbed(() => side(name)); } });
  field = me.field(); // drawn on both sides: it counts as a stop
  me.list.focus();
  me.key("tab");
  assert.equal(last(heardOf(made.left), "track_focus"), me.holder);
  assert.deepEqual([all(heardOf(made.right), "track_focus"), all(made.right, "on_click").length], [[], 1]);
  me.key("tab");
  assert.equal(me.holder, field);
  me.key("tab");
  assert.equal(me.holder, me.list); // not the button of the other side
  me.key("tab");
  used = "right";
  me.draw();
  await me.run();
  assert.equal(me.holder, me.list);
});
