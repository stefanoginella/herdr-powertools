// node --test, in this folder: what Escape does in the space menu (menus.js).
import test from "node:test";
import assert from "node:assert/strict";
import { events, functionsFrom } from "../../../../docs/tests/mod-view.mjs";

test("Escape folds the colors before it closes the menu", () => {
  const actions = new Map(), clicks = new Map();
  const element = () => {
    let id;
    const el = new Proxy({}, { get: (_, method) => (a, b) => {
      if (method === "id") id = a;
      if (method === "on_click") clicks.set(id, a);
      if (method === "on_action") actions.set(a, b);
      if (method === "when" && a) b(el);
      return el;
    } });
    return el;
  };
  const { SidebarMenu } = functionsFrom(new URL("./menus.js", import.meta.url), { div: element, h_flex: element, v_flex: element, svg: element,
    keys: () => [], window: () => null, spaces: () => [], shared: () => null, PALETTE: [["red", "Red"]], DEFAULT_COLOR: "red", markFill() {} }, ["SidebarMenu"]);
  const { cx } = events();
  Object.assign(cx, { focus_handle: () => ({ focus() {} }), stop_propagation() {} });
  const menu = new SidebarMenu({ menu: "space", space: "s1" }, cx);
  const draw = () => { actions.clear(); menu.render({}); return actions.get("overlay.close"); };
  assert.equal(draw(), undefined);
  clicks.get("menu-item-1")({}, cx);
  assert.equal(menu.colors, true);
  draw()({}, cx);
  assert.deepEqual([menu.colors, menu.colorAt], [false, -1]);
  assert.equal(draw(), undefined);
});
