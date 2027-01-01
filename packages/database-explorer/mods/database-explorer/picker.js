import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { keys, shared } from "herdr";
import { request } from "./client.js";
import { Catalog } from "./catalog.js";
import { context, suggestions } from "./complete.js";

const trigger = "ctrl-space";
const actions = ["up", "down", "enter", "tab", "escape"];
const command = (key) => "db-completion-" + key;
let installed;

// A context inside the mod and immediately outside the native Input. When the list
// closes these bindings stop matching, so Enter and Tab belong to the editor again.
export function bindPicker(cx) {
  const bindings = keys();
  const version = JSON.stringify(bindings);
  if (installed === version) return;
  installed = version;
  cx.spawn(async (cx) => {
    await cx.sleep(0);
    const binding = (keystroke, scope) => ({
      keystroke, action: command(keystroke), context: scope + " > Input",
    });
    // The additional context separates the mod from Input. Rebind Run here, too.
    // The shipped cmd-enter maps to Ctrl+Enter outside macOS via secondary.
    const run = bindings.filter((k) => k.section === "mod:database-explorer > Input" &&
      k.action === "database-explorer.run");
    const list = actions.map((k) => binding(k, "DbSuggest"));
    for (const scope of ["DbSql", "DbSuggest"]) {
      list.push(binding(trigger, scope));
      for (const k of run) {
        const key = k.keys === "cmd-enter" ? "secondary-enter" : k.keys;
        list.push({ ...binding(key, scope), action: command("run") });
      }
    }
    cx.bind_keys(list);
  });
}

export class Picker {
  constructor(viewer) {
    this.viewer = viewer;
    this.cache = new Map();
  }

  allowed(tab) {
    return this.viewer.current === tab && this.viewer.active() && tab.typing &&
      !tab.pending && !shared("names.hidden") && tab.task?.action !== "apply";
  }

  clear() {
    this.debounce = null;
    this.job = null;
    this.menu = null;
  }

  current(job) {
    if (job !== this.job || !this.allowed(job.tab)) return false;
    const { start, end } = job.tab.editor.selected_range();
    return start === job.ctx.pos && end === start && job.tab.editor.value() === job.sql;
  }

  changed(tab, cx) {
    this.clear();
    if (!this.allowed(tab)) return;
    const ticket = this.debounce = {};
    cx.timer.after(105, (cx) => {
      if (ticket === this.debounce) this.start(tab, cx);
    });
  }

  start(tab, cx, manual = false, refresh = false) {
    this.clear();
    if (!this.allowed(tab)) return;
    const { start, end } = tab.editor.selected_range();
    const sql = tab.editor.value();
    const ctx = start === end && context(sql, start, tab.Conn.Engine, manual);
    if (!ctx && !refresh) return;
    const key = JSON.stringify(tab.Conn);
    if (refresh || !this.cache.has(key)) this.cache.set(key, new Catalog(tab.Conn, request));
    const catalog = this.cache.get(key);
    const job = this.job = { tab, ctx: ctx || { pos: start, refs: [] }, sql };
    const show = () => {
      if (!ctx || !this.current(job)) return;
      const rows = suggestions(ctx, catalog.tables ?? [], catalog.columns);
      const was = this.menu?.rows[this.menu.index];
      const index = was ? rows.findIndex((r) => r.insert === was.insert) : 0;
      this.menu = rows.length ? { job, rows, index: Math.max(0, index) } : null;
    };
    show();
    cx.notify();
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      if (job !== this.job || !this.allowed(tab)) return;
      if (ctx && !this.current(job)) return;
      if (!manual && !ctx.table && !ctx.owner && !ctx.refs.length) return;
      const live = () => this.cache.get(key) === catalog && this.job?.tab === tab && this.allowed(tab);
      await catalog.fetch(job.ctx, live);
      if (!live() || job !== this.job) return;
      show();
      if (manual && !this.menu) tab.message = catalog.errors.size ? "Could not load SQL metadata" :
        refresh ? "SQL metadata refreshed" : "No suggestions";
      cx.notify();
    });
  }

  key(tab, key, cx) {
    if (key === trigger) return this.start(tab, cx, true);
    const menu = this.menu;
    if (!menu || !this.current(menu.job) || key === "escape") this.clear();
    else if (key === "up" || key === "down") {
      const n = menu.rows.length;
      menu.index = (menu.index + (key === "up" ? n - 1 : 1)) % n;
    } else {
      const { ctx } = menu.job;
      const row = menu.rows[menu.index];
      this.clear();
      tab.editor.set_selected_range({ start: ctx.start, end: ctx.end });
      tab.editor.replace(row.insert);
      const pos = ctx.start + row.insert.length - row.back;
      tab.editor.set_selected_range({ start: pos, end: pos });
      tab.editor.focus();
    }
    cx.notify();
  }

  wrap(el, tab) {
    if (this.menu && !this.current(this.menu.job)) this.clear();
    el.key_context(this.menu ? "DbSuggest" : "DbSql")
      .on_action(command("run"), (_, cx) => this.viewer.run(cx))
      .on_action(command(trigger), (_, cx) => this.key(tab, trigger, cx))
      .on_key_up((_, cx) => {
        if (this.menu && !this.current(this.menu.job)) { this.clear(); cx.notify(); }
      })
      .on_mouse_down("left", (_, cx) => { this.clear(); cx.notify(); });
    if (this.menu) for (const key of actions)
      el.on_action(command(key), (_, cx) => this.key(tab, key, cx));
    return el;
  }

  list(tab, t) {
    const { rows, index } = this.menu;
    const first = Math.max(0, Math.min(index - 2, rows.length - 5));
    const box = v_flex().flex_none().bg(t.popover).px(6).py(4).gap(1).border_b(1).border_color(t.border);
    for (let i = first; i < Math.min(first + 5, rows.length); i++) {
      const item = rows[i];
      box.child(h_flex().id("suggest-" + i).h(23).px(7).gap(8).rounded(5).items_center().cursor_pointer()
        .when(i === index, (el) => el.bg(t.selected)).hover((s) => s.bg(t.hover))
        .tooltip([item.label, item.kind, item.detail].filter(Boolean).join(" · "))
        .on_mouse_down("left", (_, cx) => {
          cx.stop_propagation();
          if (this.menu?.rows !== rows) return;
          this.menu.index = i;
          this.key(tab, "enter", cx);
        })
        .child(div().w(66).flex_none().text_size(11).text_color(t.accent).child(item.kind))
        .child(div().flex_shrink(1).min_w(0).truncate().text_color(t.foreground).child(item.label))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(item.detail)));
    }
    return box.child(h_flex().h(18).px(7).items_center().justify_between().text_color(t.dim).text_size(10.5)
      .child("↑ ↓  choose    Enter / Tab  insert    Esc  close").child((index + 1) + " / " + rows.length));
  }
}
