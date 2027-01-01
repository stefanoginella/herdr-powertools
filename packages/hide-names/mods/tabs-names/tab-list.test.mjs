// The button that lists every tab of the space, and the popup it opens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { view } from "../../../../docs/tests/mod-view.mjs";

const tabs = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, name: `Tab ${i}`, named: true, active: i === 10 }));

// The mod drawing `shown`, with what it runs and the click of every element by its id.
function mount(shown, props = {}, { menus = false, panes = [], machine, wsl, features } = {}) {
  const clicks = {}, rights = {}, overlays = [], commands = [], icons = {}, paths = new Map();
  const element = () => {
    let id;
    const el = new Proxy({}, { get: (_, name) => (...args) => {
      if (name === "id") id = args[0];
      else if (name === "child" && paths.has(args[0])) (icons[id] ??= []).push(paths.get(args[0]));
      else if (name === "on_click") clicks[id] = args[0];
      else if (name === "on_mouse_down" && args[0] === "right") rights[id] = args[1];
      else if (name === "when" && args[0]) args[1](el);
      return el;
    } });
    return el;
  };
  const cx = {
    notify() {}, spawn() {},
    focus_handle: () => ({ focus() {}, is_focused: () => false }),
    timer: { after: () => ({ cancel() {} }) },
  };
  const mod = view(new URL("./main.js", import.meta.url), {
    svg: path => { const icon = element(); paths.set(icon, path); return icon; },
    div: element, image: element, h_flex: element, v_flex: element, Button: { new: id => element().id(id) },
    PathBuilder: { fill: element }, Background: { linear_gradient() {} }, window: Object.assign(() => ({}), { paint_path: element }),
    ScrollHandle: { new: () => ({ scroll_to_item(index) { this.item = index; } }) },
    SIDEBAR: { id: "sidebar" }, DEFAULT_SIDEBAR_WIDTH: 252, expanded: () => true, findNode: () => null, sidebarMode: () => "rail", rememberWidth() {},
    panelTools: () => ({ buttons: [], enabled: new Set() }), goodie: () => null, codexRequest() {}, toggleSidebar() {},
    spaces: () => [{ id: "other", tabs: [{ id: "elsewhere" }] }, { id: "s1", active: true, machine, tabs: shown }],
    props: () => props, panes: () => panes, theme: () => ({ background: "#111111", foreground: "#ffffff" }), settings: () => ({ zoom: 1, wsl }),
    shared: key => key === "powertools.features" ? features : null, formatShortcut: () => "", layout: () => null, keys: () => [], checking: () => true, focused: () => null, closeOverlay() {},
    openOverlay: overlay => overlays.push(overlay), run: (...command) => commands.push(command),
    localStorage: { getItem: () => null, setItem() {} },
  });
  mod.init({}, cx);
  mod.hasMenus = menus;
  mod.render(cx);
  return { mod, clicks, rights, overlays, commands, icons };
}

test("the button lists the space's tabs from the current one, and a click selects one", () => {
  const row = mount(tabs);
  row.clicks["tab-list"]();
  const [{ mod, props }] = row.overlays;
  assert.equal(mod, "tabs-names");

  const list = mount(tabs, props);
  assert.deepEqual(Object.keys(list.clicks), tabs.map(tab => `hidden-tab-${tab.id}`));
  assert.equal(list.mod.menu.at, 10);
  assert.equal(list.mod.menu.scroll.item, 10, "the current tab is scrolled into view");
  list.clicks["hidden-tab-t3"]();
  assert.equal(JSON.stringify(list.commands), JSON.stringify([["tab.select", { id: "t3" }]]));
});

test("the check stays beside the active tab's spinner when the keyboard moves", () => {
  const shown = tabs.map(tab => tab.active ? { ...tab, status: "working" } : tab);
  const { icons } = mount(shown, { hidden: tabs.map(tab => tab.id), at: 11 });
  assert.deepEqual(icons, { "hidden-tab-t10": ["mods/workspace-chrome/spinner.svg", "mods/workspace-chrome/check.svg"] });
});

test("a space with one tab has no list button", () => {
  const { clicks } = mount(tabs.slice(10, 11));
  assert.ok(clicks["tab-new"]);
  assert.equal(clicks["tab-list"], undefined);
});

test("Agent Usage's menus open for a chat it can find on this computer, else Herdr's", () => {
  const pane = (terminal, key, focused = false) => ({ tab: "t10", terminal, focused, program: { key, agent: true, name: key } });
  const opened = options => {
    const row = mount(tabs, {}, options);
    row.rights["tab-t10"]({}, { stop_propagation() {} });
    row.clicks["tab-new"]();
    return row.overlays.map(o => [o.mod, o.props?.role ?? null, o.props?.terminal ?? null, o.props?.codex ?? null]);
  };
  const panes = [pane("t1", "claude"), pane("t2", "codex", true)], herdr = [["menu", null, null, null], ["new-menu", null, null, null]];
  assert.deepEqual(opened({ menus: true, panes }), [["agent-usage", "tab", "t2", true], ["agent-usage", "new-tab", null, null]]);
  assert.deepEqual(opened({ menus: true, panes: panes.slice(0, 1) })[0], ["agent-usage", "tab", "t1", false]);
  assert.deepEqual(opened({ menus: true, panes: [pane("t1", "vim")] })[0], herdr[0]);
  for (const off of [{ menus: false }, { menus: true, machine: "vps" }, { menus: true, wsl: "Ubuntu" }, { menus: true, features: { agent_usage: false } }])
    assert.deepEqual(opened({ panes, ...off }), herdr);
});
