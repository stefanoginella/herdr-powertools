// The look the panel and the pane share, drawn as the Git, Files and Search panels beside
// them: 24 px controls with 6 px corners, 11 to 12.5 px text, theme colors only. The controls
// are those of controls.js, in the sizes of a side panel and a pane.
import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { panes, props, run, settings, theme } from "herdr";
import * as C from "./controls.js";

// Herdr's own icons, by path, and this mod's: drawn in the same stroke, tinted like text.
export const CHROME = (name) => `mods/workspace-chrome/${name}.svg`;
export const ICON = (name) => `mods/database-explorer/${name}.svg`;
// A theme color, see-through.
export const tint = (color, alpha) => (color.length === 7 ? color + alpha : color);
// The terminals' font, for SQL.
export const mono = () => settings()?.font_family ?? "JetBrains Mono";
// For an editor made now: that font at the size of the text around it, and the theme's
// colors for SQL and JSON. The built-in ones are for a dark editor. They are the theme's
// of the moment the editor is made.
export function code() {
  const t = theme();
  return {
    font_family: settings()?.font_family,
    font_size: 12.5,
    syntax: {
      keyword: t.ansi5,
      string: t.ansi2,
      comment: t.dim,
      function: t.ansi4,
      type: t.ansi3,
      number: t.ansi1,
      constant: t.ansi6,
    },
  };
}

// A press on a control stops there (controls.js), so Herdr does not hear that this pane was
// pressed: the pane makes itself the focused one. In the panel and in a dialog, nothing.
function press() {
  const { tab, overlay } = props() ?? {};
  if (!tab || overlay) return undefined;
  return () => {
    const me = panes().find((p) => p.mod === "database-explorer" && p.tab === tab);
    if (me && !me.focused) run("pane.focus", { pane: me.pane });
  };
}

// A button with a word on it. `o.kind`: "primary" (what the bar is for), "secondary", "red" (a
// write) or none, quiet. The other options are those of controls.js: `off` cannot be used now, `still`
// does nothing while a request runs, and whatever holds it is dimmed.
export function button(id, label, action, o = {}) {
  const own = { ...o, press: press() };
  if (o.kind) return C.button(theme(), id, label, action, { ...own, place: "panel" });
  return C.tool(theme(), id, label, action, own);
}

// A button that is only an icon, with a tooltip saying what it does.
export const icon = (id, path, tip, action, o = {}) =>
  C.icon(theme(), id, path, tip, action, { ...o, press: press() });

// A control with a look of its own, such as a tab of the pane. `o.press(cx)` runs too when the left
// button goes down on it.
export function control(id, action, o = {}) {
  const own = press();
  const both = (cx) => {
    own?.(cx);
    o.press?.(cx);
  };
  return C.control(theme(), id, action, { ...o, press: both });
}

// Whether the keyboard is on a control that was drawn just now. controls.js shows it with a border
// that stays whatever the caller sets, which is a `border_color` of the element's own (keyed()).
export const hasRing = (el) => Object.hasOwn(el, "border_color");

// One of a few, side by side in one box, as the Git panel's Graph and Refs. `o.still` as above.
// `o.again`: a click on the chosen one counts too.
export const segmented = (id, items, current, pick, o = {}) =>
  C.segmented(theme(), id, items, current, pick, { ...o, place: "panel", press: press() });

// A text field with a line around it. `error`: what is in it is wrong.
export const field = (state, error = false) => C.field(theme(), state, { place: "panel", error }).min_w(60);

// A field that filters a list, with the search glass, as the Git panel's. `clear(cx)`: what its X does.
export const finder = (state, clear) => C.filter(theme(), state, { clear });

// A request is running: a spinner that turns by itself, what it is doing, and a way out.
export function working(text, stop) {
  const el = h_flex().flex_none().items_center().gap(6).text_size(11.5).text_color(theme().muted);
  el.child(svg(CHROME("spinner")).size(13).flex_none().spin(900));
  if (text) el.child(div().flex_none().child(text));
  return el.child(button("cancel", "Cancel", stop, { tip: "Stop waiting for the database" }));
}

// A row of controls. It scrolls sideways when the pane is narrower than they are. `fit`: first what
// can shrink in it does. With a scrollbar, Herdr makes the row as wide as all that is in it.
export function bar(id, fit = false) {
  const el = h_flex().id(id).h(32).flex_none().px(12).gap(4).items_center();
  return fit ? el.overflow_x_scroll() : el.overflow_x_scrollbar();
}

// A small heading over a part of a list, with how many there are, as the Git panel's STAGED.
export function heading(label, count, tip) {
  const el = C.heading(theme(), "head-" + label, label, count);
  return tip ? el.tooltip(tip) : el;
}

// Nothing to show: a glyph, what this is and what to do, in the middle or (`o.start`) at
// the start, as the panels beside say theirs. `o.actions`: buttons under the words.
export function empty(title, text, o = {}) {
  const t = theme();
  const el = v_flex().flex_none().gap(6).text_size(12);
  if (o.start) el.px(14).py(10).items_start();
  else el.flex_1().min_h(0).p(24).items_center().justify_center().text_center();
  el.child(svg(o.icon ?? ICON("database")).size(o.start ? 18 : 24).flex_none().text_color(t.dim))
    .child(div().text_size(12.5).font_medium().text_color(t.muted).child(title));
  for (const line of [].concat(text ?? [])) el.child(div().max_w(380).text_color(t.dim).child(line));
  if (o.actions) el.child(v_flex().mt(4).mx(-7).gap(2).items_start().children(o.actions));
  return el;
}
