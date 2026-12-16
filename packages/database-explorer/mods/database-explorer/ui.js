import { div, svg } from "gpui-kit";
import { h_flex, Input } from "gpui-base";
import { theme } from "herdr";

export function button(id, title, action, active = false) {
  const t = theme();
  return div()
    .id(id)
    .flex_none()
    .px(7)
    .py(4)
    .rounded(5)
    .cursor_pointer()
    .text_color(active ? t.accent : t.foreground)
    .bg(active ? t.selected : "#00000000")
    .hover((s) => s.bg(t.hover))
    .child(title)
    .on_click((_, cx) => {
      action(cx);
      cx.notify();
    });
}
export function field(state) {
  const t = theme();
  return Input.new(state).h(27).min_w(75).px(7).rounded(5).border_1().border_color(t.input).bg(t.background);
}
// A request is running: a spinner that turns by itself, what it is doing, and a way out.
export function working(text, stop) {
  return h_flex()
    .flex_none()
    .items_center()
    .gap(6)
    .text_color(theme().muted)
    .child(svg("mods/workspace-chrome/spinner.svg").size(13).flex_none().spin(900))
    .child(text)
    .child(button("cancel", "Cancel", stop));
}
export function bar(id) {
  return h_flex().id(id).h(34).flex_none().items_center().gap(4).overflow_x_scrollbar();
}
