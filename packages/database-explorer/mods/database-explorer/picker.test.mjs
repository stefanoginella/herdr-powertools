import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { context, suggestions } from "./complete.js";
import { Catalog } from "./catalog.js";

function fixture() {
  const src = readFileSync(new URL("./picker.js", import.meta.url), "utf8")
    .replace(/^import [^;]+;/gm, "").replace(/^export /gm, "");
  const state = { text: "sel", hidden: false, cursor: { start: 3, end: 3 } };
  const jobs = [];
  const cx = { notify() {}, sleep: async () => {}, spawn: (fn) => jobs.push(fn(cx)) };
  const editor = {
    value: () => state.text,
    selected_range: () => state.cursor,
    set_selected_range: (range) => { state.cursor = range; },
    replace(s) { state.text = state.text.slice(0, state.cursor.start) + s + state.text.slice(state.cursor.end); },
    focus() {},
  };
  const tab = { editor, typing: true, Conn: { Engine: "postgres" } };
  const viewer = { current: tab, active: () => true, run: () => assert.fail("unexpected Run") };
  const Picker = runInNewContext(src + "\nPicker", {
    context, suggestions, Catalog, request: async () => ({ Rows: [] }), shared: () => state.hidden,
  });
  const picker = new Picker(viewer);
  picker.start(tab, cx, true);
  return { state, picker, tab, viewer, cx, jobs };
}

test("Enter and Tab replace the prefix, Esc cancels and no selection runs SQL", async () => {
  for (const key of ["enter", "tab", "escape"]) {
    const { picker, state, tab, cx, jobs } = fixture();
    picker.key(tab, key, cx);
    await Promise.all(jobs);
    assert.equal(state.text, key === "escape" ? "sel" : "SELECT");
    assert.equal(picker.menu, null);
  }
});

test("stale text, moved caret, blur, review, hidden names or switching tabs prevent insertion", async () => {
  for (const change of [
    ({ state }) => { state.text = "abc"; },
    ({ state }) => { state.cursor.start = 0; },
    ({ tab }) => { tab.typing = false; },
    ({ tab }) => { tab.pending = {}; },
    ({ state }) => { state.hidden = true; },
    ({ viewer }) => { viewer.current = null; },
  ]) {
    const f = fixture();
    change(f);
    const before = f.state.text;
    f.picker.key(f.tab, "enter", f.cx);
    await Promise.all(f.jobs);
    assert.equal(f.state.text, before);
    assert.equal(f.picker.menu, null);
  }
});
