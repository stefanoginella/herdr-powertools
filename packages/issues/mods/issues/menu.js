// An issue's right-click menu, opened as a popup with props { menu: { panel, source, number, title,
// url, start } }: `panel` and `source` name the panel and the repository the issue was listed in,
// and `start` is the name of the agent Start uses, null before one is chosen.
// ↑/↓ move, Enter runs, Esc closes. Drawn like Herdr's own menu.
// The clipboard and the browser are used here. What needs the panel's issues, its drafts or its
// `gh` is left for the panel, as a request it takes on its next draw.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { props, closeOverlay, theme, shared, setShared } from "herdr";

const MOD = "issues";
const KEY = "issues.request";
// A request older than this was left for a panel that closed before taking it.
const FRESH = 10000;
const ROW = 31;
const ICON = {
  start: "mods/workspace-chrome/terminal.svg", edit: "mods/workspace-chrome/square-pen.svg",
  copy: `mods/${MOD}/copy.svg`, open: `mods/${MOD}/open.svg`, labels: `mods/${MOD}/tag.svg`,
};

// A panel's name for its requests: there may be several panels, each with a menu of its own.
export const token = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

// Leave something for a panel to do: { panel, source, number, op }.
export function request(r) {
  const now = Date.now(), pending = {};
  for (const [panel, entry] of Object.entries(shared(KEY) ?? {})) {
    if (entry?.panel === panel && now - entry.at < FRESH) pending[panel] = entry;
  }
  pending[r.panel] = { ...r, at: now };
  setShared(KEY, pending);
}

export const waiting = panel => Boolean(shared(KEY)?.[panel]);

// A request belongs to one panel. Another panel may have its own.
export function take(panel) {
  const pending = shared(KEY), request = pending?.[panel];
  if (!request) return null;
  const rest = { ...pending };
  delete rest[panel];
  setShared(KEY, Object.keys(rest).length ? rest : null);
  return Date.now() - request.at < FRESH ? request : null;
}

// Rows: { label, icon, key? (the list's key for it), act(cx), rule? (a line above) } and
// { section } (a heading, not a choice).
export function rows(m) {
  if (!m?.number) return [];
  const ask = op => () => request({ panel: m.panel, source: m.source, number: m.number, op });
  return [
    { section: `#${m.number} ${m.title ?? ""}` },
    { label: m.start ? `Start ${m.start}` : "Start Agent…", icon: "start", key: "S", act: ask("start") },
    { label: "Copy for Agent", icon: "copy", key: "C", act: ask("copy") },
    { label: "Open on GitHub", icon: "open", key: "O", act: cx => cx.open_url(m.url) },
    { label: "Copy Link", icon: "copy", rule: true, act: cx => cx.write_to_clipboard(m.url) },
    { label: "Copy Number", icon: "copy", act: cx => cx.write_to_clipboard(`#${m.number}`) },
    { label: "Edit Title and Description", icon: "edit", rule: true, act: ask("edit") },
    { label: "Edit Labels", icon: "labels", act: ask("labels") },
  ];
}

export default class Menu {
  init(cx) {
    this.at = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  render() {
    const t = theme(), p = props() ?? {};
    const list = rows(p.menu), choices = list.filter(r => r.act);
    const choose = (r, cx) => {
      closeOverlay(p.overlay);
      // The browser may refuse an address: nothing more to do about it here.
      try { r.act(cx); } catch (e) { console.log(`issues: ${r.label} failed: ${e?.message ?? e}`); }
    };
    const draw = (r, k) => v_flex().flex_none()
      .when(Boolean(r.rule), el => el.child(div().mx(7).my(4).h(1).bg(t.border)))
      .child(r.section
        ? div().px(8).pt(3).pb(4).text_size(11).text_color(t.dim).truncate().child(r.section)
        : h_flex().id(`mi-${k}`).h(ROW).px(8).gap(9).rounded(7).items_center().text_color(t.foreground)
          .when(choices[this.at] === r, el => el.bg(t.selected))
          .hover(s => s.bg(t.hover))
          .on_click((_e, cx) => choose(r, cx))
          .child(svg(ICON[r.icon]).size(14).flex_none().text_color(t.muted))
          .child(div().flex_1().min_w(0).truncate().child(r.label))
          .when(Boolean(r.key), el => el.child(div().flex_none().text_size(11).text_color(t.dim).child(r.key))));
    return v_flex().id("menu").track_focus(this.handle).w_full().min_h(0).p(5).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "down") this.at = (this.at + 1) % choices.length;
        else if (e.key === "up") this.at = (this.at + choices.length - 1) % choices.length;
        else if (e.key === "enter") { if (choices[this.at]) choose(choices[this.at], cx); }
        else if (e.key === "escape") closeOverlay(p.overlay);
        else return;
        cx.notify();
      })
      .children(list.map(draw));
  }
}
