import test from "node:test";
import assert from "node:assert/strict";
import { view } from "../../../../docs/tests/mod-view.mjs";

test("the sort menu starts on the current choice, and no key goes on from it", () => {
  const state = { "agents.sort": "grouped" }, closed = [], bound = [], own = {};
  let lit, focused = 0, stopped = 0, saved = [];
  const element = () => {
    let id;
    const el = new Proxy({}, { get: (_, key) => (a, b) => {
      if (key === "id") id = a;
      if (key.startsWith("on_key") || key === "key_context") own[key] = a;
      if (key === "on_action") own[a] = b;
      if (key === "bg" && a === "selected") lit.push(id);
      if (key === "when" && a) b(el);
      return el;
    } });
    return el;
  };
  const menu = view(new URL("./main.js", import.meta.url), {
    div: element, v_flex: element, h_flex: element, svg: element,
    props: () => ({ sortMenu: true, overlay: "o1" }), theme: () => ({ selected: "selected" }),
    shared: (key) => state[key], setShared: (key, value) => { state[key] = value; }, closeOverlay: (id) => closed.push(id),
    keys: () => saved,
  });
  const cx = { notify() {}, stop_propagation() { stopped++; }, bind_keys: (list) => bound.push(...list), focus_handle: () => ({ focus: () => { focused++; } }) };
  const press = (key, more) => own.on_key_down({ key, ...more }, cx), lift = (key) => own.on_key_up({ key }, cx);
  const on = () => { lit = []; menu.render(cx); return lit.join(); };
  menu.init({}, cx);
  assert.equal(focused, 1);
  assert.equal(on(), "sort-grouped");
  press("down"); // around the end
  assert.equal(on(), "sort-priority");
  press("up");
  assert.equal(on(), "sort-grouped");
  press("escape");
  assert.equal(state["agents.sort"], "grouped");
  assert.deepEqual(closed.splice(0), ["o1"]);
  press("up");
  // An Enter that was held when the menu came does nothing. One pressed here acts once, when it is let go.
  press("enter", { is_held: true });
  lift("enter");
  press("enter");
  press("enter", { is_held: true });
  assert.equal(state["agents.sort"], "grouped");
  assert.deepEqual(closed, []);
  lift("enter");
  lift("enter");
  assert.equal(state["agents.sort"], "priority");
  assert.deepEqual(closed, ["o1"]);
  assert.equal(stopped, 10);
  // Tab and Shift+Tab are taken in the menu, by an action that does nothing.
  assert.deepEqual(bound.map((b) => b.keystroke), ["tab", "shift-tab"]);
  for (const b of bound) {
    assert.equal(b.context, own.key_context);
    assert.equal(own[b.action]({}, cx), undefined);
  }
  assert.equal(on(), "sort-priority");
  // They are bound once, and again when keys.json has changed, which drops them.
  menu.init({}, cx);
  assert.equal(bound.length, 2);
  saved = [{ keys: "alt-1" }];
  menu.init({}, cx);
  assert.equal(bound.length, 4);
});
