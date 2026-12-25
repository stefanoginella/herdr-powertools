// The question before something is lost: deleting an action, or dropping a changed draft. It is a copy
// of the mod in a dialog over the list or the form, with props { ask: { title, detail, button, danger } }.
// Drawn like Herdr's own confirm, which can only run an app command. `danger`: the button is red.
// The copies share this module, so the answer goes to the dialog that asked, which keeps its state.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { openOverlay, closeOverlay } from "herdr";
import { MOD } from "./store.js";

export const deleteQuestion = (a) => ({
  title: `Delete “${a.name || "(no name)"}”?`,
  detail: `${a.source === "file" ? "The script file stays on this computer." : "Its script is deleted with it."} This can't be undone.`,
  button: "Delete",
  danger: true,
});

export const discardQuestion = (isNew) => ({
  title: isNew ? "Discard the new action?" : "Discard the changes?",
  detail: isNew ? "The action has not been saved." : "The changes to this action have not been saved.",
  button: "Discard",
});

let answered = null; // gets the answer of the open question

/** Opens a question and returns the id of its overlay. `done(yes)` runs once, however it closes. */
export function ask(question, done) {
  answered = done;
  return openOverlay({ mod: MOD, kind: "dialog", width: 440, height: 188, props: { ask: question } });
}

/** False when no dialog waits for an answer. */
export const waiting = () => answered != null;

/** The question's copy closes: its answer goes to the dialog that asked. */
export function tell(yes) {
  const done = answered;
  answered = null;
  done?.(yes);
}

/** The question. `v` is the View of main.js: `v.yes` is the answer that its close() tells. */
export function askView(v, t) {
  const q = v.props.ask;
  const shut = (yes) => { v.yes = yes; closeOverlay(v.props.overlay); };
  const button = (id, label, bg, fg, yes) =>
    h_flex().id(id).h(32).px(14).items_center().rounded(8).border_1().border_color(yes ? bg : t.input).bg(bg).text_color(fg)
      .cursor_pointer().hover((s) => s.opacity(0.88)).on_click(() => shut(yes)).child(label);
  return v_flex().id("qa-ask").track_focus(v.handle).key_context("QuickActionsTab") // Tab stays here (main.js)
    // Escape is Herdr's: it closes the top dialog. Enter counts when it was pressed here, and acts when it
    // is let go: a held Enter would go on in the search field behind and run the selected action.
    .on_key_down((e, cx) => {
      if (e.key !== "enter") return;
      if (!e.is_held) v.pressed = true;
      cx.stop_propagation();
    })
    .on_key_up((e, cx) => {
      if (e.key !== "enter" || !v.pressed) return;
      cx.stop_propagation();
      shut(true);
    })
    .size_full().min_h(0).p(18).gap(12).rounded(8).bg(t.popover).text_size(13)
    .child(h_flex().items_center().gap(8)
      .child(div().flex_1().min_w(0).truncate().text_size(15).font_semibold().text_color(t.foreground).child(q.title))
      .child(div().id("qa-ask-esc").flex_none().px(6).py(2).rounded(5).text_size(11).text_color(t.dim).cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => shut(false)).child("Esc")))
    .child(div().id("qa-ask-detail").flex_1().min_h(0).overflow_y_scrollbar().text_color(t.muted).child(q.detail))
    .child(h_flex().justify_end().gap(8).text_size(12)
      .child(button("qa-ask-no", "Cancel", t.raised, t.foreground, false))
      // Red with the terminal's background as its text: readable on the red of a light and a dark theme.
      .child(q.danger
        ? button("qa-ask-yes", q.button, t.ansi1, t.background, true)
        : button("qa-ask-yes", q.button, t.solid, t.solid_foreground, true)));
}
