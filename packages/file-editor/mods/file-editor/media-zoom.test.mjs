import test from "node:test";
import assert from "node:assert/strict";
import { events, functionsFrom, view } from "../../../../docs/tests/mod-view.mjs";
import * as mediaZoom from "./media-zoom.mjs";
import * as edit from "./edit.js";
import { formatShortcut } from "./shortcut.js";

const { dimensions, layout, zoomAt, stepScale, doubleClick, labels } = mediaZoom;
const diagram = { width: 4800, height: 1200, displayWidth: 2400, displayHeight: 600 };
const page = { width: 1391, height: 1800, page: 1, pages: 3 };
const split = { width: 360, height: 600 };
const appZoom = 2;
const windowSize = (width, height) => ({ width: width * appZoom, height: height * appZoom });
const actual = { mode: "custom", scale: 1, panX: 0, panY: 0 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} should be ${b}`);

test("a narrow split fits the available diagram pixels and the rendered PDF page", () => {
  const picture = dimensions("image", diagram);
  const fit = layout(picture, split);
  near(fit.fit, 0.14);
  near(fit.width, 336);
  near(fit.height, 84);
  assert.equal(fit.maxScale, 4);
  const thin = layout(picture, { width: 96, height: 600 });
  near(thin.minScale, 0.03);
  near(stepScale(thin, -1), thin.fit);
  const pdf = layout(dimensions("pdf", page), split);
  near(pdf.scale, 336 / 1391);
  assert.equal(pdf.canPan, false);
  assert.equal(pdf.maxScale, 4);
  assert.equal(labels(pdf).tip, "24% of rendered page (1391 × 1800 px) · click to fit");
  assert.equal(labels(layout(dimensions("pdf", page), split, { ...actual, scale: 2 })).tip,
    "200% of rendered page (1391 × 1800 px) · click to fit · magnified beyond rendered pixels");
  for (const width of [100000, 4000000]) {
    const size = dimensions("svg", { width, height: 20 });
    const ultraWide = layout(size, split);
    assert.equal(labels(ultraWide).pct, "<1%");
    assert.equal(labels(layout(size, split, { ...actual, scale: 0.0099 })).pct, "<1%");
    assert.equal(labels(layout(size, split, { ...actual, scale: 0.01 })).pct, "1%");
    near(ultraWide.minScale, ultraWide.fit);
    assert.deepEqual(zoomAt(ultraWide, ultraWide.fit / 2), { mode: "fit" });
    near(zoomAt(ultraWide, ultraWide.fit * 1.1).scale, ultraWide.fit * 1.1);
  }
});

test("small rasters and sized SVGs open at their own size, and an unsized SVG fits the pane", () => {
  const icon = dimensions("image", { width: 48, height: 48 });
  const fit = layout(icon, split);
  assert.equal(fit.width, 48);
  assert.equal(fit.height, 48);
  assert.equal(fit.maxScale, 8);
  assert.equal(labels(fit).actualOn, false);
  assert.equal(labels(fit).tip, "100% of image (48 × 48 px) · click to fit");
  assert.equal(labels(layout(icon, split, { ...actual, scale: 2 })).tip,
    "200% of image (48 × 48 px) · click to fit · magnified beyond image pixels");
  const vector = dimensions("svg", { width: 48, height: 48, viewBox: true });
  assert.equal(layout(vector, split).scale, 1);
  assert.equal(layout(vector, split).maxScale, 4);
  assert.equal(labels(layout(vector, split)).tip, "100% of SVG (48 × 48 viewBox) · click to fit");
  assert.equal(labels(layout({ ...vector, viewBox: false }, split)).tip, "100% of SVG (48 × 48 px) · click to fit");
  assert.equal(labels(layout(vector, split, { ...actual, scale: 1.25 })).tip,
    "125% of SVG (48 × 48 viewBox) · click to fit · magnified beyond rendered SVG pixels");
  const unsized = dimensions("svg", { width: 200 });
  assert.equal(unsized.width, 300);
  assert.equal(unsized.height, 150);
  const relative = layout(unsized, split);
  near(relative.fit, 336 / 300);
  assert.equal(relative.maxScale, 8);
  assert.equal(labels(relative).actual, null);
  assert.equal(labels(relative).tip, "100% of fit (SVG has no declared dimensions) · click to fit");
  near(stepScale(relative, 1), relative.fit * 1.25);
  assert.equal(labels(layout(unsized, split, doubleClick(relative))).pct, "200%");
  for (const kind of ["image", "pdf"]) assert.equal(labels(layout(dimensions(kind, {}), split)).actual, null);
});

test("1:1 and the tooltips identify the downsampled pixels on both sides of the toolbar breakpoints", () => {
  const at = (kind, media, width, state = actual) => labels(layout(dimensions(kind, media), { ...split, width }, state));
  const full = at("image", diagram, 380);
  assert.equal(full.tip, "100% of preview (2400 × 600 px, downsampled from 4800 × 1200 px) · click to fit");
  assert.equal(full.actualTip, "100% of preview (2400 × 600 px, downsampled from 4800 × 1200 px)");
  assert.equal(full.actualOn, true);
  assert.equal(full.resolution, "Preview 2400 × 600");
  assert.equal(at("image", diagram, 379).resolution, null);
  assert.equal(at("image", diagram, 310).actual, "1:1 preview");
  assert.equal(at("image", diagram, 309).actual, "1:1");
  assert.equal(at("image", diagram, 380, { ...actual, scale: 1.5 }).tip,
    "150% of preview (2400 × 600 px, downsampled from 4800 × 1200 px) · click to fit · magnified beyond preview pixels");
  assert.equal(at("pdf", page, 440).actual, "1:1 preview");
  assert.equal(at("pdf", page, 439).actual, "1:1");
  assert.equal(at("pdf", page, 519).resolution, null);
  assert.equal(at("pdf", page, 520).resolution, "Rendered 1391 × 1800");
  assert.equal(at("pdf", page, 520).actualTip, "100% of rendered page (1391 × 1800 px)");
});

test("zoom keeps the same point under the pointer and clamps pan at both edges", () => {
  const size = dimensions("pdf", page), point = { x: 145, y: 440 };
  const before = layout(size, split, { ...actual, panX: 42, panY: -58 });
  const after = layout(size, split, zoomAt(before, 1.5, point));
  near((point.x - before.left) / before.scale, (point.x - after.left) / after.scale);
  near((point.y - before.top) / before.scale, (point.y - after.top) / after.scale);
  const edge = layout(size, split, { ...actual, panX: -1e5, panY: 1e5 });
  near(edge.left + edge.width, split.width);
  near(edge.top, 0);
  const other = layout(size, split, { ...actual, panX: 1e5, panY: -1e5 });
  near(other.left, 0);
  near(other.top + other.height, split.height);
  const small = layout(size, split, zoomAt(other, 0.01, point));
  assert.equal(small.canPan, false);
  assert.equal(small.panX, 0);
  assert.equal(small.panY, 0);
});

test("double click goes from fit to available pixels or an enlarged view, and back", () => {
  for (const [kind, media, target] of [["image", diagram, 1], ["pdf", page, 1], ["image", { width: 48, height: 48 }, 2],
    ["svg", { width: 48, height: 48 }, 2]]) {
    const size = dimensions(kind, media), fit = layout(size, split);
    const zoomed = doubleClick(fit, { x: 120, y: 360 });
    assert.equal(zoomed.scale, target);
    const back = layout(size, split, doubleClick(layout(size, split, zoomed)));
    assert.equal(back.scale, fit.scale);
    assert.equal(back.mode, "fit");
    assert.equal(back.panX, 0);
    assert.equal(back.panY, 0);
  }
});

test("steps skip stops within eight percent, stay bounded and extend beyond the ladder", () => {
  const size = dimensions("svg", { width: 20, height: 10 });
  const at = scale => layout(size, split, { ...actual, scale });
  assert.equal(stepScale(at(0.96), 1), 1.25);
  assert.equal(stepScale(at(1.04), -1), 0.75);
  assert.equal(stepScale(at(0.91), 1), 1);
  assert.equal(stepScale(at(1.09), -1), 1);
  assert.equal(stepScale(at(100), 1), at(100).maxScale);
  // For an unsized SVG the ladder is relative to fit. Here it fits at a quarter of the fallback size.
  const relative = ratio => layout(dimensions("svg", {}), { width: 99, height: 600 }, { ...actual, scale: ratio * 0.25 });
  near(stepScale(relative(9), 1), 11.25 * 0.25);
  near(stepScale(relative(20), -1), 16 * 0.25);
  const tiny = layout(dimensions("image", diagram), { width: 64, height: 600 }, { ...actual, scale: 0.04 });
  near(stepScale(tiny, -1), 0.032);
});

// Record the actual callbacks, labels and image geometry of one draw. No window or disk preview is opened.
function editorView(host = {}) {
  const nodes = new Map();
  function element() {
    const props = {}, children = [];
    const el = new Proxy({ props, items: children }, { get(target, method) {
      if (Object.hasOwn(target, method)) return target[method];
      return (...args) => {
        if (method === "id") nodes.set(args[0], el);
        else if (method === "child") children.push(args[0]);
        else if (method === "children") children.push(...args[0]);
        else if (method === "when") { if (args[0]) args[1](el); }
        else if (method === "on_mouse_down") props[`press-${args[0]}`] = args[1];
        else props[method] = args.at(-1) ?? true;
        return el;
      };
    } });
    return el;
  }
  const { cx, settle } = events();
  let stored;
  const state = { new: () => ({
    text: "", value() { return this.text; }, set_value(text) { this.text = text; },
    on() {}, focus() {}, set_selected_range() {}, release() {},
  }) };
  // The real buttons, links and fields, drawn with the same stand-ins, as in a pane: each is a box,
  // whose first child is what a screen reader hears.
  const controls = functionsFrom(new URL("./controls.js", import.meta.url), {
    div: element, h_flex: element, v_flex: element, svg: element, Button: { new: id => element().id(id) }, Input: { new: element }, props: () => null,
    checking: () => true, window: () => host.app?.() ?? null,
  }, ["button", "chevron", "chrome", "control", "field", "icon", "link", "message", "spoken", "tabbed", "tool", "untabbed", "viewHasKeyboard"]);
  const editor = view(new URL("./main.js", import.meta.url), {
    mediaZoom, edit, div: element, h_flex: element, v_flex: element, image: element,
    C: controls,
    Editor: { new: element }, TextView: { markdown: element },
    VirtualListScrollHandle: { new: () => ({ scroll_to_item() {}, offset: () => ({ y: 0 }), release() {} }) },
    Scrollbar: { vertical: element }, v_virtual_list: (_id, count, _size, _key, rows) => element().children(rows({ start: 0, end: count })),
    InputState: state, ScrollHandle: state, fieldKeys: { watch() {} }, shared: () => null, panes: () => [],
    keys: () => [], app: () => null, theme: () => ({ selected: "selected" }), settings: () => ({ zoom: appZoom }),
    localStorage: { setItem: (_k, v) => { stored = JSON.parse(v); } },
    previews: { binary: kind => kind === "image" || kind === "pdf", discard() {} }, ...host,
  });
  let focuses = 0;
  Object.assign(editor, { docs: [], editor: "editor-copy", handle: { focus() { focuses++; }, is_focused: () => false }, look() {}, head() {}, seen: {}, closing: null });
  editor.cur = editor.newSide();
  editor.sides = [editor.cur];
  function open(kind, media, side = editor.cur) {
    const n = editor.docs.length + 1, id = `file-${n}`;
    const d = { id, n, name: id, path: id, side, kind, media, page: media?.page, preview: kind === "svg" || kind === "html",
      text: "", state: null, head: null, diff: { marks: [] } };
    if (kind !== "image" && kind !== "pdf") d.state = { focus() {}, release() {}, selected_range: () => ({ start: 0, end: 0 }) };
    side.mediaSize ??= { ...split };
    side.active = id;
    editor.docs.push(d);
    editor.labels = null;
    return d;
  }
  function draw() { nodes.clear(); editor.render(cx); }
  function fire(id, handler, e = {}) {
    let stopped = 0, draws = 0;
    nodes.get(id).props[handler](e, { ...cx, stop_propagation() { stopped++; }, notify() { draws++; } });
    return { stopped, draws };
  }
  return { editor, cx, settle, nodes, open, draw, fire, stored: () => stored, focuses: () => focuses };
}

const root = "file-editor";
const frame = "fe-media-frame-1";
const pointer = { local_position: { x: 240, y: 640 }, position: { x: 800, y: 900 } };
const press = count => ({ ...pointer, click_count: count });
const moved = (x, y) => ({ position: { x, y }, pressed_button: "left" });
const texts = node => typeof node === "string" ? [node] : node.items.flatMap(texts);

for (const [kind, media] of [["image", { width: 200, height: 100 }], ["svg", { width: 48, height: 48 }]]) {
  test(`selecting 1:1 for a small ${kind} at 100% Fit keeps its size when the frame narrows`, () => {
    const { open, draw, fire, nodes } = editorView();
    const d = open(kind, media);
    draw();
    assert.equal(texts(nodes.get("fe-zoom-percent-1"))[0], "100%");
    assert.equal(nodes.get("fe-zoom-fit-1").props.bg, "selected");
    assert.equal(nodes.get("fe-zoom-actual-1").props.bg, undefined);

    fire("fe-zoom-actual-1", "on_click");
    draw();
    assert.deepEqual({ ...d.mediaView }, actual);
    assert.equal(nodes.get("fe-zoom-actual-1").props.bg, "selected");
    assert.equal(nodes.get("fe-zoom-fit-1").props.bg, undefined);

    fire(frame, "on_size_change", windowSize(media.width / 2, 600));
    draw();
    assert.equal(texts(nodes.get("fe-zoom-percent-1"))[0], "100%");
    assert.equal(nodes.get(frame).items[0].props.w, media.width);
    fire(frame, "on_scroll_wheel", { delta: { x: 12, y: 0 } });
    assert.deepEqual({ ...d.mediaView }, { ...actual, panX: 6 });
  });
}

test("selecting 1:1 on a zoomed SVG keeps the same point at the center of the frame", () => {
  const { open, draw, fire } = editorView();
  const d = open("svg", { width: 1000, height: 800 });
  d.mediaView = { mode: "custom", scale: 2, panX: 40, panY: -60 };
  draw();
  fire("fe-zoom-actual-1", "on_click");
  assert.deepEqual({ ...d.mediaView }, { ...actual, panX: 20, panY: -30 });
});

test("zooming out at minimum Fit leaves the next double-click free to enlarge the image", () => {
  const { open, draw, fire, nodes } = editorView();
  const d = open("image", diagram);
  draw();
  fire(frame, "on_size_change", windowSize(96, 600));
  for (const [handler, event] of [
    ["on_pinch", { touch_phase: "moved", delta: -0.3 }],
    ["on_scroll_wheel", { modifiers: { platform: true }, delta_lines: { y: -1 } }],
    ["on_scroll_wheel", { modifiers: { control: true }, delta: { y: -40 } }],
  ]) {
    draw();
    assert.equal(nodes.get("fe-zoom-fit-1").props.bg, "selected");
    const before = d.mediaView;
    assert.deepEqual(fire(frame, handler, { ...pointer, ...event }), { stopped: 1, draws: 0 });
    assert.equal(d.mediaView, before);
    fire(frame, "press-left", press(2));
    assert.equal(d.mediaView.scale, 1);
    fire(frame, "press-left", press(2));
  }
});

test("pinch and modified wheels zoom about the same logical point, including consecutive events before a draw", () => {
  const { editor, open, draw, fire, nodes, cx } = editorView();
  const d = open("pdf", page);
  editor.command("zoom-actual", cx);
  draw();
  const initial = nodes.get(frame).items[0].props;
  const spot = { x: 120 - initial.left, y: 320 - initial.top };
  for (const [phase, delta] of [["ended", 1], ["cancelled", 1], ["moved", Infinity], ["moved", NaN], ["moved", 0]]) {
    assert.deepEqual(fire(frame, "on_pinch", { ...pointer, touch_phase: phase, delta }), { stopped: 0, draws: 0 });
  }
  const pinch = delta => fire(frame, "on_pinch", { ...pointer, touch_phase: "moved", delta });
  assert.deepEqual(pinch(2), { stopped: 1, draws: 1 });
  pinch(-0.3);
  near(d.mediaView.scale, Math.exp(0.2));
  assert.deepEqual(fire(frame, "on_scroll_wheel", { ...pointer, modifiers: { platform: true }, delta_lines: { y: 9 }, delta: { y: -400 } }),
    { stopped: 1, draws: 1 });
  near(d.mediaView.scale, Math.exp(0.68));
  fire(frame, "on_scroll_wheel", { ...pointer, modifiers: { control: true }, delta: { y: -40 } });
  near(d.mediaView.scale, Math.exp(0.60));
  draw();
  const box = nodes.get(frame).items[0].props;
  near((120 - box.left) / d.mediaView.scale, spot.x);
  near((320 - box.top) / d.mediaView.scale, spot.y);
  near(box.w, page.width * d.mediaView.scale);
  near(box.h, page.height * d.mediaView.scale);
});

for (const [action, scale, zoom] of [
  ["a pinch at maximum zoom", 4, ({ fire }) => {
    assert.deepEqual(fire(frame, "on_pinch", { ...pointer, touch_phase: "moved", delta: 0.3 }), { stopped: 1, draws: 0 });
  }],
  ["the + key at maximum zoom", 4, ({ fire }) => {
    assert.equal(fire(root, "on_key_down", { key: "+" }).stopped, 1);
  }],
  ["selecting 1:1 again", 1, ({ editor, cx }) => editor.command("zoom-actual", cx)],
]) {
  test(`${action} keeps the drag active until Escape restores its starting pan`, () => {
    const view = editorView();
    const { editor, cx, open, draw, fire } = view;
    const d = open("image", diagram);
    const start = { ...actual, scale, panX: 80 };
    d.mediaView = start;
    draw();
    fire(frame, "press-left", press(1));
    fire(root, "on_window_mouse_move", moved(840, 900));
    near(d.mediaView.panX, 100);
    const beforeZoom = d.mediaView;
    zoom(view);
    assert.equal(d.mediaView, beforeZoom);
    fire(root, "on_window_mouse_move", moved(880, 900));
    near(d.mediaView.panX, 120);
    editor.command("escape", cx);
    assert.equal(editor.mediaDrag, null);
    assert.deepEqual({ ...d.mediaView }, start);
  });
}

test("a double-click takes focus, wheel and window drag pan a zoomed preview, and Fit recenters it", () => {
  const { open, draw, fire, nodes, focuses, editor, cx } = editorView();
  const d = open("image", diagram);
  draw();
  assert.equal(fire(frame, "on_scroll_wheel", { delta: { y: 40 } }).stopped, 0);
  fire(frame, "press-left", press(2));
  assert.equal(d.mediaView.scale, 1);
  assert.equal(focuses(), 1);
  draw();
  assert.ok(nodes.get(frame).props.cursor_grab);
  const start = d.mediaView.panX;
  fire(frame, "on_scroll_wheel", { delta: { x: 0, y: -40 }, modifiers: { shift: true } });
  near(d.mediaView.panX, start - 20);
  fire(frame, "press-left", press(1));
  draw();
  assert.ok(nodes.get(frame).props.cursor_grabbing);
  fire(root, "on_window_mouse_move", moved(880, 890));
  near(d.mediaView.panX, start + 20);
  near(d.mediaView.panY, 0);
  fire(root, "on_window_mouse_up");
  assert.equal(editor.mediaDrag, null);
  fire(frame, "on_size_change", { width: 720, height: 800 });
  const beforeDrag = { ...d.mediaView };
  fire(frame, "press-left", press(1));
  fire(root, "on_window_mouse_move", moved(780, 930));
  near(d.mediaView.panX, beforeDrag.panX - 10);
  near(d.mediaView.panY, beforeDrag.panY + 15);
  assert.deepEqual(fire(frame, "on_scroll_wheel", { delta: { x: 40, y: -20 } }), { stopped: 1, draws: 0 });
  near(d.mediaView.panX, beforeDrag.panX - 10);
  near(d.mediaView.panY, beforeDrag.panY + 15);
  fire(root, "on_window_mouse_move", moved(790, 940));
  near(d.mediaView.panX, beforeDrag.panX - 5);
  near(d.mediaView.panY, beforeDrag.panY + 20);
  editor.command("escape", cx);
  assert.equal(editor.mediaDrag, null);
  assert.deepEqual({ ...d.mediaView }, beforeDrag);
  fire(frame, "press-left", press(1));
  fire(root, "on_window_mouse_move", { pressed_button: null });
  assert.equal(editor.mediaDrag, null);
  fire(frame, "on_scroll_wheel", { delta: { x: 1e5, y: 0 } });
  assert.deepEqual(fire(frame, "on_scroll_wheel", { delta: { x: 20, y: 0 } }), { stopped: 1, draws: 0 });
  fire(frame, "press-left", press(2));
  draw();
  assert.equal(texts(nodes.get("fe-zoom-percent-1"))[0], "14%");
  assert.equal(nodes.get("fe-zoom-fit-1").props.bg, "selected");
  assert.equal(nodes.get("fe-zoom-actual-1").props.bg, undefined);
  near(nodes.get(frame).items[0].props.left, 12);
});

test("the root handles plain preview keys, leaving modified shortcuts, fields, text and loading previews alone", () => {
  const { open, draw, fire, nodes, editor } = editorView();
  const d = open("svg", { width: 600, height: 400 });
  draw();
  const key = (key, modifiers = {}, key_char) => fire(root, "on_key_down", { key, modifiers, key_char }).stopped;
  for (const k of ["+", "=", "-", "0"]) assert.equal(key(k), 1);
  assert.equal(d.mediaView.mode, "fit");
  assert.equal(key("=", { shift: true }, "+"), 1);
  assert.equal(d.mediaView.scale, 0.67);
  assert.equal(key("-"), 1);
  assert.equal(d.mediaView.scale, 0.5);
  for (const modifier of ["platform", "control", "alt", "function"]) {
    for (const k of ["+", "=", "-", "0"]) assert.equal(key(k, { [modifier]: true }), 0);
  }
  assert.equal(key("0", { shift: true }, ")"), 0);
  assert.equal(key("-", { shift: true }, "_"), 0);
  assert.equal(key("0", { shift: true }), 0);
  assert.equal(key("-", { shift: true }), 0);
  assert.equal(key("=", { shift: true }), 1);
  // Some layouts need Shift to type a digit. When available, the typed character wins.
  assert.equal(key("à", { shift: true }, "0"), 1);
  assert.equal(d.mediaView.mode, "fit");
  for (const [obj, prop] of [[d.side.find, "open"], [d.side.find, "focused"], [d, "csvEdit"], [editor, "closing"], [d, "mediaError"]]) {
    obj[prop] = true;
    assert.equal(key("="), 0);
    obj[prop] = null;
  }
  d.preview = false;
  draw();
  assert.ok(nodes.has("fe-text-1"));
  assert.equal(key("="), 0);
  const loading = open("image", null);
  draw();
  assert.equal(key("-"), 0);
  loading.mediaError = "unreadable";
  draw();
  assert.ok(nodes.has("fe-retry-2"));
  assert.equal(key("0"), 0);
});

for (const [kind, media] of [["image", diagram], ["pdf", page]]) {
  test(`a focused ${kind} takes plain zoom keys while its side remembers Find in a text tab`, () => {
    const { open, draw, fire, nodes, focuses } = editorView({ formatShortcut });
    const preview = open(kind, media);
    const text = open("text", null);
    text.text = "a needle in a haystack";
    text.state.selected_range = () => ({ start: 2, end: 8 });
    draw();
    fire("fe-find-1", "on_click");
    draw();
    assert.ok(texts(nodes.get("fe-find-bar-1")).includes("1 of 1"));

    fire("fe-tab-1", "on_click");
    draw();
    assert.ok(nodes.has(frame));
    assert.equal(nodes.has("fe-find-bar-1"), false);
    assert.equal(focuses(), 1);
    const key = (key, modifiers) => fire(root, "on_key_down", { key, modifiers }).stopped;
    for (const modifier of ["control", "platform"]) {
      for (const k of ["+", "=", "-", "0"]) assert.equal(key(k, { [modifier]: true }), 0);
    }
    let scale = layout(dimensions(kind, media), split).fit;
    for (const k of ["+", "=", "-"]) {
      assert.equal(key(k), 1);
      assert.ok(k === "-" ? preview.mediaView.scale < scale : preview.mediaView.scale > scale);
      scale = preview.mediaView.scale;
    }
    assert.equal(key("0"), 1);
    assert.equal(preview.mediaView.mode, "fit");

    fire("fe-tab-2", "on_click");
    draw();
    assert.equal(text.side.query.value(), "needle");
    assert.ok(texts(nodes.get("fe-find-bar-1")).includes("1 of 1"));
    assert.equal(key("="), 0);
  });
}

test("a press on a button brings its side and the pane into use, and the keyboard unless that side has it", () => {
  const ran = [], me = { pane: "p", mod: "file-editor", tab: "t", focused: false };
  const { editor, open, draw, fire } = editorView({ panes: () => [me], run: (name, args) => ran.push([name, args.pane]) });
  const first = open("text", null), other = editor.addSide("right"), second = open("text", null, other);
  const taken = [];
  for (const d of [first, second]) { Object.assign(d.state, { focus: () => taken.push(d.n), selected_range: () => ({ start: 0, end: 0 }) }); }
  Object.assign(editor, { tab: "t", told: first.id });
  draw();
  assert.equal(fire("fe-find-2", "press-left").stopped, 1);
  assert.equal(editor.cur, other);
  assert.deepEqual([taken, ran], [[2], [["pane.focus", "p"]]]);
  // In the focused pane it stays in the text of this side when that has it.
  me.focused = second.typing = true;
  fire("fe-find-2", "press-left");
  second.typing = false;
  assert.deepEqual([taken, ran.length], [[2], 1]);
  // It is in a side panel, such as Files after a click on a file there: it comes here.
  fire("fe-find-2", "press-left");
  assert.deepEqual([taken, ran.length], [[2, 2], 1]);
  // What a button does brings its side into use by itself too, without the press.
  fire("fe-find-1", "on_click");
  assert.equal(editor.cur, first.side);
  assert.equal(first.side.find.open, true);
});

test("a press on the find bar leaves the keyboard in its field, also the first one after another app was in front", () => {
  let active = true;
  const input = () => { const heard = { focus: [], blur: [] }; return { heard, value: () => "", on(name, fn) { heard[name]?.push(fn); }, focus() {} }; };
  const { cx, open, draw, fire } = editorView({ formatShortcut, app: () => ({ active }), InputState: { new: input } });
  const d = open("text", null), taken = [];
  d.state.focus = () => taken.push(d.n);
  d.side.find.open = true;
  draw();
  const hears = name => d.side.query.heard[name].forEach(fn => fn({}, cx));
  const press = () => { fire("fe-find-cs-1", "press-left"); return taken.length; };
  hears("focus");
  assert.equal(press(), 0);
  // The other app takes the keyboard, and Herdr says a little later that it is not active. On the way
  // back it is the same: the press and the field's focus can be heard before Herdr is active.
  hears("blur");
  active = false;
  assert.equal(press(), 0);
  hears("focus");
  assert.equal(press(), 0);
  active = true;
  assert.equal(press(), 0);
  // It went elsewhere in Herdr: the press brings it to the text.
  hears("blur");
  assert.equal(press(), 1);
});

test("folding the replace row hands its field's keyboard to the search field", () => {
  const { open, draw, fire, nodes } = editorView({ formatShortcut });
  const d = open("text", null), f = d.side.find;
  let searching = 0;
  d.side.query.focus = () => { searching++; };
  f.open = f.replacing = true;
  draw();
  assert.equal(nodes.get("fe-find-more-1").items[0].props.accessibility_label, "Replace, open");
  assert.equal(nodes.get("fe-find-one-1").items[0].props.disabled, true);
  f.focused = "to";
  fire("fe-find-more-1", "on_click");
  assert.deepEqual([f.replacing, searching], [false, 1]);
  fire("fe-find-more-1", "on_click");
  assert.deepEqual([f.replacing, searching], [true, 1]);
});

test("a search that finds nothing is no error, and a pattern that is wrong is one", () => {
  const { open, draw, nodes } = editorView({ formatShortcut, theme: () => ({ dim: "dim", input: "input", ansi1: "red", blocked: "blocked" }) });
  const d = open("text", null), f = d.side.find;
  f.open = true;
  d.side.query.set_value("[");
  const shows = () => {
    draw();
    const [, field, count] = nodes.get("fe-find-bar-1").items[0].items;
    return [...texts(count), count.props.text_color, field.props.border_color];
  };
  assert.deepEqual(shows(), ["No results", "dim", "input"]);
  f.error = true;
  assert.deepEqual(shows(), ["Not a pattern", "red", "blocked"]);
});

test("a bar with buttons or a field is 32 px tall, and so is each row of the find bar", () => {
  const { editor, open, draw, nodes } = editorView({
    formatShortcut, previews: { binary: () => false, discard() {}, CSV_COLS: 24, CSV_ROWS: 50 },
  });
  const height = id => nodes.get(id).props.h;
  const d = open("text", null), f = d.side.find;
  d.text = "one two";
  f.open = true;
  // The line under the bar takes 1 px of the last row.
  const rows = () => { draw(); return nodes.get("fe-find-bar-1").items.map(row => row.props.h); };
  assert.deepEqual(rows(), [31]);
  Object.assign(f, { matches: [{ start: 4, end: 7 }], at: 0 });
  assert.deepEqual(rows(), [32, 31]);
  f.replacing = true;
  assert.deepEqual(rows(), [32, 32, 31]);

  // The question about a change on disk may wrap. The buttons of a narrow side have a row of their own.
  d.notice = "changed";
  open("text", null, editor.addSide("right"));
  editor.size = { width: 800, height: 600 };
  draw();
  assert.equal(nodes.get("fe-notice-1").props.min_h, 32);
  assert.deepEqual(editor.sides.map(side => [height(`fe-strip-${side.k}`), height(`fe-acts-${side.k}`)]), [[36, 32], [36, 32]]);

  // A table: its pages of rows, those of columns, and the line under it, which has buttons during an edit.
  const csv = open("csv", null);
  Object.assign(csv, { preview: true, csv: { rows: [{ cells: [] }], rowCount: 1, columns: 30, page: 0, columnPage: 0 } });
  draw();
  assert.deepEqual(nodes.get("fe-csv-3").items.map(part => part.props.h).filter(Boolean), [32, 32, 32]);

  open("svg", {}).sourceLinks = ["https://example.org"];
  draw();
  assert.equal(height("fe-source-links-4"), 32);
});

test("PDF page navigation keeps the old view until the next page arrives, then opens its top at the same zoom", async () => {
  let started, finish;
  const reading = new Promise(resolve => { started = resolve; });
  const host = { binary: kind => kind === "pdf", stamp: async () => ({ key: "revision", size: 2048 }), fileSize: () => "2 KiB",
    readMedia: (_path, _on, _kind, _info, _old, num) => {
      assert.equal(num, 2);
      started();
      return new Promise(resolve => { finish = resolve; });
    } };
  const { editor, cx, settle, draw, nodes, open, fire } = editorView({ previews: host });
  const d = open("pdf", page);
  draw();
  fire(frame, "on_size_change", windowSize(360, 600));
  assert.ok(texts(nodes.get("fe-zoom-bar-1")).includes("1 / 3"));
  assert.ok(texts(nodes.get("fe-status-1")).includes("3 pages"));
  assert.ok(texts(nodes.get("fe-status-1")).includes("Preview 1391 × 1800 px"));
  assert.equal(nodes.get("fe-stat-1-1").props.tooltip, "Rendered PDF page (1800 px on its long edge)");
  fire("fe-zoom-actual-1", "on_click");
  fire(frame, "on_scroll_wheel", { delta: { x: 100, y: -500 } });
  const before = { ...d.mediaView };
  fire("fe-next-page-1", "on_click");
  await reading;
  draw();
  assert.deepEqual({ ...d.mediaView }, before);
  assert.equal(d.media.page, 1);
  finish({ ...page, page: 2, width: 1000, height: 1800 });
  await settle();
  draw();
  assert.equal(d.media.page, 2);
  assert.equal(d.mediaView.scale, 1);
  assert.equal(d.mediaView.panX, 50);
  assert.equal(d.mediaView.panY, 600);
  assert.equal(d.mediaView.alignTop, undefined);
  near(nodes.get(frame).items[0].props.top, 0);
  fire(frame, "on_size_change", { width: 1040, height: 800 });
  draw();
  near(nodes.get(frame).items[0].props.top, -100);
  assert.ok(texts(nodes.get("fe-zoom-bar-1")).includes("Page 2 of 3"));
  assert.ok(texts(nodes.get("fe-zoom-bar-1")).includes("Rendered 1000 × 1800"));
  assert.ok(texts(nodes.get("fe-zoom-actual-1")).includes("1:1 preview"));
  editor.command("zoom-out", cx);
  assert.equal(d.mediaView.scale, 0.75);
  fire("fe-zoom-percent-1", "on_click");
  assert.equal(d.mediaView.mode, "fit");
});

test("a foreground PDF without a frame measurement waits to commit its top edge", async () => {
  const previews = { binary: kind => kind === "pdf", stamp: async () => ({ key: "revision", size: 2048 }),
    fileSize: () => "2 KiB", readMedia: async () => ({ ...page, page: 2 }) };
  const { open, draw, fire, nodes, settle } = editorView({ previews });
  const d = open("pdf", page);
  d.side.mediaSize = null;
  draw();
  fire("fe-zoom-actual-1", "on_click");
  fire("fe-next-page-1", "on_click");
  await settle();
  draw();
  assert.equal(d.mediaView.alignTop, true);
  fire(frame, "on_size_change", windowSize(360, 300));
  assert.deepEqual({ ...d.mediaView }, { ...actual, panY: 750 });
  draw();
  near(nodes.get(frame).items[0].props.top, 0);
});

test("a PDF page finishing after tab selection aligns to the returning frame's first measurement", async () => {
  let started, finish;
  const reading = new Promise(resolve => { started = resolve; });
  const previews = { binary: kind => kind === "pdf", stamp: async () => ({ key: "revision", size: 2048 }),
    fileSize: () => "2 KiB", readMedia: () => {
      started();
      return new Promise(resolve => { finish = resolve; });
    } };
  const { open, draw, fire, nodes, settle } = editorView({ previews });
  const d = open("pdf", page);
  open("text", null);
  draw();
  fire("fe-tab-1", "on_click");
  draw();
  fire(frame, "on_size_change", windowSize(360, 600));
  fire("fe-zoom-actual-1", "on_click");
  fire(frame, "on_scroll_wheel", { delta: { x: -400, y: -500 } });
  fire("fe-next-page-1", "on_click");
  await reading;
  fire("fe-tab-2", "on_click");
  draw();
  assert.equal(nodes.has(frame), false);
  fire(root, "on_size_change", windowSize(240, 300));
  fire("fe-tab-1", "on_click");
  draw();
  assert.equal(d.media.page, 1);

  finish({ ...page, width: 400, page: 2 });
  await settle();
  draw();
  assert.equal(d.media.page, 2);
  fire(frame, "on_size_change", windowSize(240, 300));
  draw();
  const box = nodes.get(frame).items[0].props;
  near(box.top, 0);
  near(box.left + box.w, 240);
  assert.deepEqual({ ...d.mediaView }, { ...actual, panX: -80, panY: 750 });
});

for (const [reveal, height] of [["select", 300], ["close neighbor", 300], ["select", 600]]) {
  test(`a background PDF page aligns to its measured ${height} px frame on return (${reveal})`, async () => {
    const nextPage = { ...page, page: 2, width: 400 };
    const previews = { binary: kind => kind === "pdf", stamp: async () => ({ key: "revision", size: 2048 }),
      fileSize: () => "2 KiB", discard() {}, readMedia: async () => nextPage };
    const { editor, cx, open, draw, fire, nodes, settle } = editorView({ previews });
    const d = open("pdf", page);
    draw();
    fire("fe-zoom-actual-1", "on_click");
    fire(frame, "on_scroll_wheel", { delta: { x: -400, y: -500 } });
    assert.equal(d.mediaView.panX, -200);
    fire("fe-next-page-1", "on_click");
    open("text", null);
    draw();
    assert.equal(nodes.has(frame), false);
    fire(root, "on_size_change", windowSize(360, height));
    await settle();
    assert.equal(d.media.page, 2);
    assert.equal(d.mediaView.alignTop, true);
    // A tab switch checks the file again. That read may finish before the frame reports its size.
    delete editor.look;
    if (reveal === "select") editor.show(d, cx);
    else editor.command("close", cx);
    draw();
    await settle();
    assert.equal(d.mediaView.alignTop, true);
    assert.deepEqual(fire(frame, "on_size_change", windowSize(360, height)), { stopped: 0, draws: 1 });
    assert.deepEqual({ ...d.mediaView }, { ...actual, panX: -20, panY: (page.height - height) / 2 });
    draw();
    near(nodes.get(frame).items[0].props.top, 0);
    assert.deepEqual(fire(frame, "on_size_change", windowSize(360, height)), { stopped: 0, draws: 0 });
  });
}

test("a custom 5% zoom returns after the wider frame clamps the drawing to 10% and reloads the page", async () => {
  const widePage = { ...page, width: 2400, height: 600 };
  const previews = { binary: kind => kind === "pdf", stamp: async () => ({ key: "revision", size: 2048 }),
    fileSize: () => "2 KiB", readMedia: async () => ({ ...widePage }) };
  const { editor, cx, open, draw, fire, nodes, settle } = editorView({ previews });
  const d = open("pdf", widePage);
  draw();
  fire(frame, "on_size_change", windowSize(96, 600));
  // Two small pinches take Fit (3%) to 4%, then 5%.
  for (const factor of [4 / 3, 5 / 4]) fire(frame, "on_pinch", { touch_phase: "moved", delta: Math.log(factor) });
  draw();
  assert.equal(texts(nodes.get("fe-zoom-percent-1"))[0], "5%");
  fire(frame, "on_size_change", windowSize(360, 600));
  editor.command("refresh-preview", cx);
  await settle();
  assert.notEqual(d.media, widePage);
  draw();
  assert.equal(texts(nodes.get("fe-zoom-percent-1"))[0], "10%");
  near(nodes.get(frame).items[0].props.w, 240);
  fire(frame, "on_size_change", windowSize(96, 600));
  draw();
  assert.equal(texts(nodes.get("fe-zoom-percent-1"))[0], "5%");
  near(nodes.get(frame).items[0].props.w, 120);
});

test("pan stays within a resized side, follows its file across tabs and is released on close", () => {
  const { editor, cx, open, draw, fire, nodes, stored } = editorView();
  const d = open("image", diagram);
  draw();
  fire("fe-zoom-actual-1", "on_click");
  fire(frame, "on_scroll_wheel", { delta: { x: 1e5, y: 0 } });
  assert.equal(d.mediaView.panX, 1020);
  assert.deepEqual(fire(frame, "on_size_change", { width: 720.6, height: 1200.8 }), { stopped: 0, draws: 0 });
  fire(frame, "on_size_change", windowSize(2600, 600));
  draw();
  near(nodes.get(frame).items[0].props.left, 100);
  fire(frame, "on_size_change", windowSize(360, 600));
  draw();
  assert.equal(d.mediaView.panX, 1020);
  near(nodes.get(frame).items[0].props.left, 0);
  assert.ok(texts(nodes.get("fe-status-1")).includes("4800 × 1200 px"));
  assert.ok(texts(nodes.get("fe-status-1")).includes("Preview 2400 × 600 px"));
  assert.match(nodes.get("fe-stat-1-1").props.tooltip, /2400 px/);
  fire(frame, "press-left", press(1));
  const second = open("image", { width: 48, height: 48 });
  draw();
  assert.equal(editor.mediaDrag, null);
  assert.equal(nodes.get("fe-zoom-fit-2").props.bg, "selected");
  editor.show(d, cx);
  draw();
  assert.equal(nodes.get("fe-zoom-actual-1").props.bg, "selected");
  assert.equal(d.mediaView.panX, 1020);
  assert.equal(stored().open.some(file => "mediaView" in file), false);
  fire(frame, "press-left", press(1));
  editor.command("close", cx);
  assert.equal(editor.mediaDrag, null);
  assert.equal(editor.doc(), second);
});

test("panning, dragging a tab and resizing the split each take the next window moves", () => {
  const { editor, cx, open, draw, fire } = editorView();
  const d = open("image", diagram);
  const other = editor.addSide("right");
  open("image", { width: 100, height: 100 }, other);
  editor.cur = other;
  draw();
  fire("fe-zoom-actual-1", "on_click");
  assert.equal(editor.cur, d.side);
  fire(frame, "press-left", press(1));
  fire("fe-tab-1", "press-left", press(1));
  assert.equal(editor.drag.doc, d);
  assert.equal(editor.mediaDrag, null);
  fire(frame, "press-left", press(1));
  assert.equal(editor.drag, null);
  fire("fe-split-grip", "press-left", press(1));
  assert.equal(editor.mediaDrag, null);
  fire(root, "on_window_mouse_move", { pressed_button: "left", local_position: { x: 400, y: 10 }, bounds: { width: 1000, height: 800 } });
  assert.equal(editor.split.ratio, 0.4);
  assert.equal(d.mediaView.panX, 0);
  fire(frame, "press-left", press(1));
  fire(root, "on_window_mouse_move", moved(880, 900));
  assert.equal(editor.sizing, false);
  assert.equal(d.mediaView.panX, 40);
  editor.command("other-side", cx);
  draw();
  assert.equal(editor.mediaDrag, null);
  fire(frame, "press-left", press(1));
  editor.command("split-right", cx);
  assert.equal(d.side, other);
  assert.equal(editor.mediaDrag, null);
  assert.equal(d.mediaView.panX, 40);
});

test("an unsized SVG keeps its source links and steps relative to fit; HTML keeps its scrolling snapshot", () => {
  const { editor, cx, open, draw, fire, nodes } = editorView();
  const d = open("svg", {});
  d.sourceLinks = ["https://example.org"];
  draw();
  assert.ok(nodes.has("fe-source-links-1"));
  assert.equal(nodes.has("fe-zoom-actual-1"), false);
  editor.command("zoom-actual", cx);
  fire("fe-zoom-in-1", "on_click");
  draw();
  assert.equal(texts(nodes.get("fe-zoom-percent-1"))[0], "125%");
  const html = open("html", { width: 1080, height: 720 });
  draw();
  assert.ok(nodes.has("fe-refresh-2"));
  assert.equal(nodes.has("fe-zoom-bar-2"), false);
  const snapshot = nodes.get("fe-media-frame-2");
  assert.ok(snapshot.props.overflow_y_scrollbar);
  assert.equal(snapshot.props.on_pinch, undefined);
  assert.equal(snapshot.props.on_scroll_wheel, undefined);
  assert.equal(snapshot.items[0].props.w, 334);
  assert.equal(fire(root, "on_key_down", { key: "=" }).stopped, 0);
  editor.command("zoom-in", cx);
  assert.equal(html.mediaView, undefined);
});

test("an HTML snapshot says where it stops only when the page goes on", () => {
  const { open, draw, nodes } = editorView();
  const d = open("html", { width: 1080, height: 4056, cut: false });
  draw();
  assert.equal(nodes.has("fe-cut-1"), false);
  d.media = { width: 1080, height: 8000, cut: true };
  draw();
  assert.match(texts(nodes.get("fe-cut-1")).join(""), /stops at 8.?000 px\. Use Open in browser/);
  assert.equal(nodes.get("fe-media-frame-1").items[0].props.h, 334 * 8000 / 1080);
});

function pagedPreview() {
  const tiles = new Map();
  for (let n = 1; n <= 3; n++) {
    for (const key of [n, -n]) tiles.set(key, { asset: "page" + key, width: 900, height: 1800 });
  }
  return { ...page, ...tiles.get(1), cache: tiles };
}

test("continuous wheel movement shows both pages and keeps the gap steady in either direction", () => {
  const { open, draw, fire, nodes } = editorView();
  const d = open("pdf", pagedPreview());
  draw();
  const wheel = dy => { fire(frame, "on_scroll_wheel", { delta: { y: dy * appZoom } }); draw(); };
  wheel(50);
  assert.equal(d.flowY, 0);
  wheel(-290);
  assert.equal(d.page, 1);
  const items = nodes.get(frame).items;
  near(items[0].props.top, -278);
  near(items[1].props.top, 312);
  wheel(-10);
  assert.equal(d.page, 2);
  near(nodes.get(frame).items[0].props.top, 302);
  assert.equal(nodes.get("fe-thumb-1-2").props.bg, "selected");
  wheel(10);
  assert.equal(d.page, 1);
  near(nodes.get(frame).items[0].props.top, -278);
  wheel(-2000);
  assert.equal(d.page, 3);
  near(d.flowY, 0);
  fire("fe-thumbs-1", "on_click");
  draw();
  assert.equal(nodes.has("fe-rail-1"), false);
  fire(frame, "on_scroll_wheel", { delta: { y: 80 }, modifiers: { control: true } });
  assert.equal(d.page, 3);
  assert.equal(d.mediaView.mode, "custom");
});

test("scrolling waits at a missing neighbour, then crosses to a different sized page", () => {
  const media = pagedPreview();
  const d = { media, page: 1, mediaView: { ...actual } };
  media.cache.delete(2);
  mediaZoom.scrollPages(d, split, 0, -1800);
  assert.equal(d.page, 1);
  near(d.flowY, -907);
  media.cache.set(2, { asset: "landscape", width: 1800, height: 900 });
  mediaZoom.scrollPages(d, split, 0, -15);
  assert.equal(d.page, 2);
  near(d.flowY, 442);
  assert.equal(media.width, 1800);
  mediaZoom.scrollPages(d, split, 0, 15);
  mediaZoom.scrollPages(d, split, 0, 1);
  assert.equal(d.page, 1);
  near(d.flowY, -906);
});

test("a thumbnail requests the selected page and loading stays bounded in a long PDF", async () => {
  const calls = [];
  const previews = { binary: () => true, fileSize: () => "1 KiB", stamp: async () => ({ key: "a", size: 1024 }),
    pageImage: async (media, n, thumb) => {
      const key = thumb ? -n : n;
      calls.push(key);
      media.cache.set(key, { asset: "page" + key, width: 900, height: 1800 });
    },
    readMedia: async (_path, _on, _kind, _info, media, n) => ({ ...media, ...media.cache.get(n), page: n }) };
  const { open, draw, fire, settle } = editorView({ previews });
  const d = open("pdf", { ...pagedPreview(), pages: 5000 });
  draw();
  await settle();
  assert.deepEqual(calls, [-4, -5]);
  fire("fe-thumb-1-3", "on_click");
  await settle();
  assert.equal(d.page, 3);
  draw();
  await settle();
  assert.ok(calls.includes(4));
  assert.ok(calls.length < 10);
});

test("zoom and drag start at the displayed page position after scrolling between pages", () => {
  const { open, draw, fire, nodes, editor, cx } = editorView();
  const d = open("pdf", pagedPreview());
  const top = () => nodes.get(frame).items[0].props.top;
  const scroll = y => fire(frame, "on_scroll_wheel", { delta: { y: y * appZoom } });
  draw();
  scroll(-200);
  draw();
  near(top(), -188);
  const anchor = { local_position: { x: 360, y: 200 } };
  const pageY = (100 - top()) / 0.32;
  fire(frame, "on_pinch", { ...anchor, delta: 0.15 });
  draw();
  near((100 - top()) / d.mediaView.scale, pageY);
  editor.command("zoom-fit", cx);
  draw();
  near(top(), 12);
  scroll(-200);
  fire("fe-zoom-actual-1", "on_click");
  draw();
  near(d.mediaView.panY, -625);
  scroll(-100);
  draw();
  const before = top();
  fire(frame, "press-left", press(1));
  fire(root, "on_window_mouse_move", moved(820, 920));
  draw();
  near(top(), before + 10);
  editor.command("escape", cx);
  draw();
  near(top(), before);
  editor.command("zoom-fit", cx);
  scroll(-200);
  fire(frame, "press-left", { ...press(2), ...anchor });
  draw();
  near((100 - top()) / d.mediaView.scale, pageY);
});

test("repeated wheel input waits for the same page, respects the limit and cancels on reversal", () => {
  const media = pagedPreview(), d = { media, page: 1, mediaView: { ...actual } };
  media.cache.delete(2);
  const wheel = dy => mediaZoom.scrollPages(d, split, 0, dy);
  wheel(-1000);
  assert.deepEqual(d.pendingScroll, { page: 2, dy: -93 });
  wheel(-10);
  assert.deepEqual(d.pendingScroll, { page: 2, dy: -103 });
  wheel(-550);
  assert.equal(d.pendingScroll.dy, -600);
  wheel(1);
  assert.equal(d.pendingScroll, null);
  near(d.flowY, -906);
});

test("the loader replays the accumulated wheel movement once", async () => {
  const previews = { binary: () => true, pageImage: async (media, n) => {
    media.cache.set(n, { asset: "loaded", width: 900, height: 1800 });
  } };
  const { open, draw, fire, settle } = editorView({ previews });
  const d = open("pdf", pagedPreview());
  d.mediaView = { ...actual };
  d.media.cache.delete(2);
  draw();
  for (const y of [-1000, -10]) fire(frame, "on_scroll_wheel", { delta: { y: y * appZoom } });
  await settle();
  assert.equal(d.page, 2);
  near(d.flowY, 804);
  assert.equal(d.pendingScroll, null);
});

test("resizing while a page loads retains and replays the pending scroll distance", async () => {
  const previews = { binary: () => true, pageImage: async (media, n) => {
    media.cache.set(n, { asset: "loaded", width: 900, height: 1800 });
  } };
  const { open, draw, fire, settle } = editorView({ previews });
  const d = open("pdf", pagedPreview());
  d.mediaView = { ...actual };
  d.media.cache.delete(2);
  draw();
  fire(frame, "on_scroll_wheel", { delta: { y: -1000 * appZoom } });
  fire(frame, "on_size_change", windowSize(360, 601));
  assert.deepEqual(d.pendingScroll, { page: 2, dy: -93 });
  await settle();
  assert.equal(d.page, 2);
  near(d.flowY, 814);
  assert.equal(d.pendingScroll, null);
});

test("an in-flight page redraws after a cached jump, but not after the file changes", async () => {
  for (const sameRevision of [true, false]) {
    let finish, started;
    const ready = new Promise(resolve => { started = resolve; });
    const job = new Promise(resolve => { finish = resolve; });
    const previews = { binary: () => true, pageImage: async (media, n) => {
      media.cache.set(n, job);
      started();
      await job;
      media.cache.set(n, { asset: "loaded", width: 900, height: 1800 });
    } };
    const { editor, cx, settle, open } = editorView({ previews });
    const d = open("pdf", pagedPreview());
    d.media.cache.delete(2);
    let redraws = 0;
    cx.notify = () => { redraws++; };
    editor.requestPages(d, [2], cx);
    await ready;
    const current = sameRevision ? d.media : pagedPreview();
    d.page = 3;
    d.media = { ...current, ...current.cache.get(3), page: 3, loading: false };
    editor.requestPages(d, [2, 3], cx);
    finish();
    await settle();
    assert.equal(redraws, sameRevision ? 1 : 0);
    assert.equal(d.media.cache.get(2).asset, sameRevision ? "loaded" : "page2");
    assert.equal(d.page, 3);
  }
});

function findView(text, query, host = {}) {
  const ui = editorView({ formatShortcut, theme: () => ({ selection: "match" }), ...host });
  const d = ui.open("text", null), f = d.side.find;
  d.text = text;
  let selection = { start: 0, end: 0 };
  d.state.selected_range = () => selection;
  d.state.set_selected_range = range => { selection = range; };
  Object.assign(f, { open: true, focused: "query" });
  d.side.query.set_value(query);
  const measureCell = () => {
    const id = "fe-source-1-cell";
    ui.fire(id, "on_size_change", windowSize(texts(ui.nodes.get(id))[0].length * 8, 21));
  };
  const selected = () => d.text.slice(selection.start, selection.end);
  return { ...ui, d, f, measureCell, selected };
}

test("Find highlights only the active occurrence and keeps the editor mounted", () => {
  const { editor, d, draw, nodes, fire, measureCell } = findView("first\n검색 🍀 검색", "검색");
  editor.search(true);
  editor.step(1);
  draw();
  assert.ok(nodes.has("fe-text-1"));
  assert.equal(nodes.has("fe-source-1-1"), false);
  assert.match(texts(nodes.get("fe-source-1-cell")).join(""), /^2+$/);
  measureCell();
  fire("fe-source-1-body", "on_size_change", windowSize(400, 300));
  draw();
  const row = nodes.get("fe-source-1-1");
  const hits = row.items.filter(item => item.props.bg === "match");
  assert.equal(hits.length, 1);
  assert.equal(texts(hits[0]).join(""), "검색");
  assert.equal(d.state.selected_range().start, d.text.lastIndexOf("검색"));
  assert.equal(texts(row.items[1]).join("").replaceAll("\u00a0", " "), "검색 🍀 ");
  d.side.find.focused = null;
  draw();
  assert.ok(!nodes.has("fe-source-1-body"));
});

test("Find scrolls to wrapped matches, keeps source line numbers and reflows on resize", () => {
  const { editor, d, f, draw, nodes, fire, measureCell } = findView("top\nhit123456hit1234567890hit\nend", "hit");
  d.wrap = true;
  let scrolled;
  f.scroll = { scroll_to_item(i) { scrolled = i; } };
  editor.search(true);
  draw();
  fire("fe-source-1-body", "on_size_change", windowSize(128, 300));
  assert.equal(f.source.rows, undefined);
  measureCell(); // ten columns
  const rows = f.source.rows;
  editor.step(1);
  draw();
  const row = i => nodes.get("fe-source-1-" + i);
  const hits = i => row(i).items.filter(el => el.props.bg === "match").flatMap(texts);
  assert.deepEqual(hits(1), ["h"]);
  assert.deepEqual(hits(2), ["it"]);
  assert.deepEqual(texts(row(2).items[0]), [""]);
  assert.deepEqual(texts(row(4).items[0]), ["3"]);
  assert.ok(texts(nodes.get("fe-find-line-1")).includes("Go to line 2"));
  editor.step(1);
  assert.equal(scrolled, 3);
  assert.equal(f.source.rows, rows);
  editor.step(-1);
  assert.equal(scrolled, 1);
  editor.step(1);
  fire("fe-source-1-body", "on_size_change", windowSize(400, 300));
  draw();
  assert.equal(scrolled, 1);
  assert.deepEqual(hits(1), ["hit"]);
  assert.equal(d.state.selected_range().start, d.text.lastIndexOf("hit"));
  fire("fe-source-1-body", "on_size_change", windowSize(128, 300));
  editor.step(-1);
  d.state.value = () => d.text;
  d.state.replace = value => {
    const { start, end } = d.state.selected_range();
    d.text = d.text.slice(0, start) + value + d.text.slice(end);
  };
  d.side.to.set_value("new");
  editor.replaceOne();
  assert.equal(d.text, "top\nhit123456new1234567890hit\nend");
  assert.equal(d.state.selected_range().start, d.text.lastIndexOf("hit"));
  d.state.set_soft_wrap = () => {};
  editor.command("wrap");
  assert.equal(f.source.rows, f.source.starts);
});

test("Find rows keep UTF-16 offsets through tabs, Korean, emoji and blank lines", () => {
  const text = "\t검색🍀x\n\nend", starts = [0, 7, 8];
  const rows = edit.findRows(text, starts, 4, 2);
  assert.deepEqual(rows, [0, 2, 5, 7, 8]);
  assert.equal(edit.rowAt(rows, 3), 1);
  assert.equal(edit.rowAt(rows, text.length), rows.length - 1);
  assert.deepEqual(edit.findRows("one two three", [0], 5, 2), [0, 4, 8]);
  const long = "🍀".repeat(50001);
  assert.ok(edit.findRows(long, [0], 42, 2).every(offset => offset % 2 === 0));
});

test("Find keeps the change strip outside its overlay and hits text after scrolling at 2x zoom", () => {
  const { editor, d, f, draw, fire, nodes, measureCell } = findView("top\n0123456789abcdefghij\nend", "ef", {
    diff: { say: () => "Changed" },
  });
  d.head = "before";
  d.diff = { lines: 3, marks: [{ line: 1, count: 1, kind: "changed" }] };
  d.wrap = true;
  f.scroll = { scroll_to_item() {}, offset: () => ({ y: 42 }) };
  editor.search(true);
  draw();
  const body = "fe-source-1-body";
  fire(body, "on_size_change", windowSize(128, 300));
  measureCell();
  draw();
  assert.equal(f.source.columns, 10);
  assert.ok(nodes.get("fe-text-1").items.includes(nodes.get(body)));
  assert.ok(nodes.has("fe-mark-1-0"));
  assert.ok(!nodes.get("fe-text-1").items.includes(nodes.get("fe-ruler-1")));
  assert.equal(fire("fe-find-next-1", "press-left").stopped, 1);
  const point = col => ({ local_position: { x: (f.source.gutter + col * 8) * appZoom, y: 12 } });
  const select = (a, b = a) => {
    fire(body, "press-left", point(a));
    fire(body, "on_mouse_up", point(b));
    const { start, end } = d.state.selected_range();
    return [start, end];
  };
  assert.deepEqual(select(2), [16, 16]); // c on the continuation, outside the match
  assert.deepEqual(select(4.25), [18, 20]); // the match
  assert.deepEqual(select(8, 1), [15, 22]); // backwards drag
  assert.deepEqual(select(11), [15, 22]); // scrollbar
});

test("Find handles whitespace at wrap boundaries, emoji widths and newline-only matches", () => {
  assert.deepEqual(edit.findRows("hello world", [0], 5, 2), [0, 6]);
  assert.deepEqual(edit.findRows("✅✅✅", [0], 4, 2), [0, 2]);
  const s = { text: "\t한🍀\nnext", tab: 2, columns: 10, rows: [0, 5], starts: [0, 5] };
  const row = edit.findRow(s, 0, { start: 4, end: 5 });
  assert.ok(row.hit && row.newline);
  assert.equal(edit.findPoint(s, row, 16, 8).at, 1);
  assert.equal(edit.findPoint(s, row, 32, 8).at, 2);
  assert.equal(edit.findPoint(s, row, 44, 8).at, 4);
  assert.equal(edit.findPoint(s, row, 50, 8).glyph, 4);
});

test("Find limits long unwrapped rows while keeping matches and click offsets in the original text", () => {
  const s = { text: "🍀".repeat(199998) + "last", tab: 2, columns: 0, capacity: 41, rows: [0], starts: [0] };
  const row = edit.findRow(s, 0, { start: 399996, end: 400000 });
  assert.equal(row.start % 2, 0);
  assert.ok(row.end - row.start <= 82);
  assert.equal(s.text.slice(row.a, row.b), "last");
  assert.equal(edit.findPoint(s, row, (row.a - row.start) * 8, 8).glyph, 399996);
});

test("Find uses the same columns to draw, wrap, clip and hit mixed scripts", () => {
  for (const glyph of ["界", "あ", "글", "🍀", "✅"]) {
    const text = "a" + glyph + "bc";
    const s = { text, starts: [0], rows: [0], tab: 4, capacity: 4, columns: 0 };
    const b = text.indexOf("b"), c = text.indexOf("c");
    assert.deepEqual(edit.findRows(text, [0], 4, 4), [0, c]);
    assert.deepEqual(edit.findRuns(text, 4).map(r => r.width), [1, 2, 2]);
    const row = edit.findRow(s, 0, { start: c, end: c + 1 });
    assert.equal(row.start, 1);
    assert.equal(edit.findPoint(s, row, 16, 8).glyph, b);
    assert.equal(edit.findPoint(s, row, 24, 8).glyph, c);
  }
  const text = "e\u0301x";
  assert.equal(edit.findPoint({ text, tab: 2 }, { start: 0, end: text.length }, 6, 8).at, 2);
});

test("Find keeps code colors and changes only the active match background in Find and Replace", () => {
  const theme = { ansi5: "keyword", ansi6: "theme operator", ansi4: "fn", ansi2: "string", ansi1: "number", dim: "comment", selection: "active" };
  const text = 'function total() { return 12; }\nconst s = "total"; // total';
  const { editor, d, f, draw, nodes } = findView(text, "total", { theme: () => theme });
  d.name = "example.js";
  Object.assign(f, { width: 400, cell: 8 });
  editor.search(true);
  const colors = () => {
    draw();
    const tokens = [0, 1].flatMap(i => nodes.get("fe-source-1-" + i).items.slice(1));
    const named = word => tokens.filter(el => texts(el).join("") === word);
    assert.equal(named("return")[0].props.text_color, "keyword");
    assert.equal(named("12")[0].props.text_color, "number");
    assert.equal(named("=")[0].props.text_color, "theme operator");
    return tokens.filter(el => el.props.bg === "active").map(el => [texts(el).join(""), el.props.text_color]);
  };
  assert.deepEqual(colors(), [["total", "fn"]]);
  editor.step(1);
  assert.deepEqual(colors(), [["total", "string"]]);
  f.focused = "to";
  editor.step(1);
  assert.deepEqual(colors(), [["total", "comment"]]);
});

test("Find clips tokens at wrapped row boundaries and leaves large and unknown files readable", () => {
  const text = 'const s = "abc🍀def";';
  const styles = edit.findStyles("example.ts", text, [0]);
  const start = text.indexOf("🍀");
  const row = { line: 0, start, end: start + 5, a: start + 2, b: start + 4, hit: true };
  assert.deepEqual(styles(row).map(p => [p.text, p.tone, p.marked]), [
    ["🍀", "string", false], ["de", "string", true], ["f", "string", false],
  ]);
  assert.equal(edit.findStyles("sample.txt", text, [0]), null);
  assert.equal(edit.findStyles("huge.js", text.repeat(20000), [0])(row), null);
});

test("Find keeps emoji together when drawing, wrapping, clipping and placing the caret", () => {
  const sample = "⚠️ warning 👍🏽 thumb 🇮🇹 flag";
  assert.deepEqual(edit.findRuns(sample, 4).map(r => [r.text, r.width]), [
    ["⚠️", 2], [" warning ", 9], ["👍🏽", 2], [" thumb ", 7], ["🇮🇹", 2], [" flag", 5],
  ]);
  for (const glyph of ["⚠️", "👍🏽", "🇮🇹", "👩🏾‍💻", "1️⃣"]) {
    const text = "a" + glyph + "bc", b = text.indexOf("b");
    assert.deepEqual(edit.findRows(text, [0], 2, 4), [0, 1, b]);
    const s = { text, tab: 4, starts: [0], rows: [0], columns: 0, capacity: 4 };
    const row = edit.findRow(s, 0, { start: b, end: b + 2 });
    assert.equal(row.start, 1);
    assert.deepEqual(edit.findPoint(s, row, 14, 8), { glyph: 1, at: b });
    assert.equal(edit.findPoint(s, row, 16, 8).glyph, b);
    const partial = edit.findRow(s, 0, { start: b - 1, end: b });
    assert.equal(text.slice(partial.a, partial.b), glyph);
  }
  const long = "👍🏽🇮🇹".repeat(13000);
  assert.ok(edit.findRows(long, [0], 19, 4).every(offset => offset % 4 === 0));
});

test("Markdown source keeps the editor's heading, strong and code colors under Find", () => {
  const theme = { ansi5: "purple", ansi3: "yellow", ansi2: "green", selection: "active" };
  const text = "# warning\n**warning**\n`warning`\n\n```\n# warning\n```\n## warning";
  const { editor, d, f, draw, nodes } = findView(text, "warning", { theme: () => theme });
  d.name = "sample.md";
  Object.assign(f, { width: 400, cell: 8 });
  editor.search(true);
  for (const [line, color, bold] of [[0, "purple", true], [1, "yellow", true], [2, "green", false],
    [5, "green", false], [7, "purple", true]]) {
    draw();
    const lit = nodes.get("fe-source-1-" + line).items.find(el => el.props.bg === "active");
    assert.equal(texts(lit).join(""), "warning");
    assert.equal(lit.props.text_color, color);
    assert.equal(Boolean(lit.props.font_bold), bold);
    f.focused = "to";
    editor.step(1);
  }
});

test("Find keeps partial matches and pointer positions inside the original source line", () => {
  const text = "🇮🇹\u0301\nx\u200d\n";
  const s = { text, starts: [0, 6, 9], rows: [0, 6, 9], columns: 20, tab: 4 };
  const m = { start: 4, end: 5 };
  const row = edit.findRow(s, 0, m);
  assert.equal(text.slice(row.a, row.b), "🇮🇹\u0301");
  assert.deepEqual(m, { start: 4, end: 5 });
  assert.equal(edit.findPoint(s, edit.findRow(s, 1, m), 6, 8).at, 8);
  assert.equal(edit.findRuns("\t\u0301", 4)[0].width, 4);
});

test("Find distinguishes Markdown inline code from fences and leaves identifier underscores alone", () => {
  const lines = ["foo_bar_baz", "```hello``` text", "**bold**", "~~~js", "# code", "~~~", "# title"];
  const text = lines.join("\n"), starts = [0, ...Array.from(text.matchAll(/\n/g), m => m.index + 1)];
  for (const name of ["a.md", "b.MARKDOWN", "c.mdx"]) {
    const styles = edit.findStyles(name, text, starts);
    const tone = line => styles({ line, start: starts[line], end: starts[line] + lines[line].length })?.[0].tone;
    assert.equal(tone(0), undefined);
    assert.equal(tone(1), "code");
    assert.equal(tone(2), "strong");
    assert.equal(tone(6), "heading");
    assert.equal(tone(4), "code");
  }
});

// Pause between the editor's scroll requests to exercise input during the handoff.
function longFind() {
  const rows = Array.from({ length: 200 }, (_, i) => "row" + String(i + 1).padStart(3, "0"));
  rows[99] = rows[149] = "target";
  const ui = findView(rows.join("\n"), "tar", { notify() {} });
  const { editor, d, f, cx } = ui;
  let top = 92;
  d.state.focus = () => { f.focused = null; };
  let nativeText = d.text;
  d.state.value = () => nativeText;
  d.state.replace = value => {
    const { start, end } = d.state.selected_range();
    nativeText = nativeText.slice(0, start) + value + nativeText.slice(end);
  };
  d.counting = true;
  editor.stash = () => {};
  const ticks = [];
  cx.sleep = ms => ms ? new Promise(resolve => ticks.push(resolve)) : Promise.resolve();
  const tick = async () => {
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(ticks.length);
    ticks.shift()();
    await new Promise(resolve => setImmediate(resolve));
  };
  Object.assign(f, { width: 400, height: 15 * 21, cell: 8,
    scroll: { scroll_to_item() {}, offset: () => ({ y: top * 21 }) } });
  editor.search(true);
  ui.draw();
  const point = { local_position: { x: (f.source.gutter + 12) * appZoom, y: (7 * 21 + 10) * appZoom } };
  return { ...ui, tick, point, scroll: row => { top = row; } };
}

test("Find aligns the editor to the visible rows before returning the keyboard", async () => {
  const { d, f, tick, settle, fire, scroll } = longFind();
  const at = () => d.state.selected_range().start;
  await tick();
  assert.equal(at(), f.source.rows[107]);
  await tick();
  assert.equal(at(), f.source.rows[92]);
  await tick();
  assert.equal(at(), f.matches[0].start);
  assert.equal(f.focused, "query");
  for (const [row, event] of [[96, "on_scroll_wheel"], [94, "on_window_mouse_up"]]) {
    scroll(row);
    fire("fe-source-1-body", event);
    await tick();
    await tick();
    assert.equal(at(), f.source.rows[row]);
    await tick();
    await settle();
    assert.equal(at(), f.matches[0].start);
  }
});

test("An interrupted alignment cannot change the next match, Replace or Escape", async () => {
  for (const action of ["next", "replace", "all", "escape", "go-to", "clear"]) {
    const { d, f, editor, tick, settle, selected, cx } = longFind();
    await tick();
    assert.equal(selected(), "");
    if (action === "next") editor.step(1);
    if (action === "escape") editor.closeFind();
    if (action === "go-to") editor.goTo();
    if (action === "clear") { d.side.query.set_value(""); editor.search(true); }
    if (action === "replace" || action === "all") {
      d.side.to.set_value("overbud");
      if (action === "all") { editor.replaceAll(); editor.changed(d, cx); }
      else editor.replaceOne(cx);
      assert.equal(d.text.split("\n")[99], "overbudget");
      assert.equal(d.text.split("\n")[149], action === "all" ? "overbudget" : "target");
    }
    await tick();
    await settle();
    assert.equal(f.align, null);
    assert.equal(d.state.selected_range().start, action === "replace" ? d.text.lastIndexOf("target") : action === "next" ? 149 * 7 : 99 * 7);
    if (action !== "all") assert.equal(selected(), "tar");
  }
});

test("A second press uses the original word even if a different row is now under the mouse", async () => {
  const { d, f, draw, fire, tick, settle, point, selected } = longFind();
  await tick();
  fire("fe-source-1-body", "press-left", point);
  fire("fe-source-1-body", "on_mouse_up", point);
  assert.equal(selected(), "tar");
  draw();
  const guard = "fe-find-click-1";
  assert.equal(fire(guard, "press-left", { ...point, click_count: 2 }).stopped, 1);
  await tick();
  await settle();
  assert.equal(selected(), "target");
  assert.equal(d.state.selected_range().start, d.text.indexOf("target"));
  assert.equal(fire(guard, "press-left", { ...point, click_count: 1 }).stopped, 0);
  assert.equal(f.source.click, null);
});

test("Find never restores an old caret over a new edit or a released tab", async () => {
  for (const closed of [false, true]) {
    const { d, editor, tick, settle } = longFind();
    await tick();
    if (closed) editor.docs = [];
    else d.text += "!";
    d.state.selected_range = d.state.set_selected_range = () => assert.fail("stale editor accessed");
    await tick();
    await settle();
  }
});

test("Find measures the editor margin in window pixels at each zoom", () => {
  for (const zoom of [1, 1.25, 2]) {
    const { editor, open } = editorView({ settings: () => ({ zoom }) });
    const d = open("text", null), f = d.side.find;
    d.wrap = true;
    d.text = "abcdefghijk";
    d.state.selected_range = () => ({ start: 0, end: 1 });
    // Three digits and ten letters at 8px each, plus the fold hitbox and two margins.
    Object.assign(f, { open: true, width: 13 * 8 + (18 + 6 + 10) / zoom, cell: 8 });
    d.side.query.set_value("a");
    editor.search(false);
    assert.equal(f.source.columns, 10);
    assert.deepEqual(f.source.rows, [0, 10]);
  }
});

test("Changing matches during a press cannot select the intervening lines", async () => {
  const { editor, d, draw, fire, scroll, tick, point, selected } = longFind();
  fire("fe-source-1-body", "press-left", point);
  editor.step(1);
  scroll(142);
  draw();
  fire("fe-source-1-body", "on_mouse_up", point);
  assert.equal(selected(), "tar");
  assert.equal(d.state.selected_range().start, d.text.lastIndexOf("target"));
  editor.closeFind();
  await tick();
  await tick();
});

test("Go to line never cuts an emoji at either edge or inside the match", () => {
  const left = "a".repeat(31), right = "b".repeat(79);
  const text = "line\n🙂" + left + "hit" + right + "🙂";
  const start = text.indexOf("hit");
  const part = edit.findPreview(text, { start, end: start + 3 }, 5);
  assert.deepEqual(part, { before: "🙂" + left, hit: "hit", after: right });
  assert.equal(edit.findPreview(right + "🙂", { start: 0, end: 81 }, 0).hit, right);
  const match = { start: 0, end: 2 };
  assert.deepEqual(edit.findPreview("👍🏽 ok\nnext", match, 0), { before: "", hit: "👍🏽", after: " ok" });
  assert.equal(match.end, 2);
});

test("Replace changes the match selected in the text, not the one lit before", () => {
  const input = { new: () => ({ text: "", at: {}, value() { return this.text; }, set_value(v) { this.text = v; },
    on(name, fn) { (this.at[name] ??= []).push(fn); }, focus() {}, set_selected_range() {} }) };
  const { editor, d, f, draw, fire, measureCell, cx } = findView("hit hit", "hit", { InputState: input });
  d.state.value = () => d.text;
  d.state.replace = value => {
    const { start, end } = d.state.selected_range();
    d.text = d.text.slice(0, start) + value + d.text.slice(end);
  };
  editor.search(true);
  draw();
  fire("fe-source-1-body", "on_size_change", windowSize(400, 300));
  measureCell();
  draw();
  assert.equal(f.at, 0);
  const x = col => ({ local_position: { x: (f.source.gutter + col * 8) * appZoom, y: 10 } });
  fire("fe-source-1-body", "press-left", x(4));
  fire("fe-source-1-body", "on_mouse_up", x(7));
  const tell = (field, name) => field.at[name].forEach(fn => fn({}, cx));
  d.side.to.set_value("new");
  tell(d.side.to, "focus");
  assert.equal(f.at, 1);
  tell(d.side.to, "submit");
  assert.equal(d.text, "hit new");
  // The button too, with no field focused in between: the first press shows the match selected.
  d.text = "hit hit";
  editor.search(false);
  d.state.set_selected_range({ start: 0, end: 3 });
  editor.search(false);
  d.state.set_selected_range({ start: 4, end: 7 });
  editor.replaceOne(cx);
  assert.deepEqual([d.text, f.at], ["hit hit", 1]);
  editor.replaceOne(cx);
  assert.equal(d.text, "hit new");
  // With no match selected none is lit, so Enter never replaces one that isn't shown.
  d.state.set_selected_range({ start: 1, end: 1 });
  tell(d.side.query, "focus");
  assert.equal(f.at, -1);
});

test("A match far into an unwrapped line is never under the scrollbar", () => {
  const text = "a".repeat(80) + "X\n" + "b\n".repeat(100);
  for (let width = 200; width < 216; width++) {
    const { editor, d, f, draw, fire } = findView(text, "X", { settings: () => ({ zoom: 1 }) });
    f.scroll = { scroll_to_item() {}, offset: () => ({ y: 0 }) };
    Object.assign(f, { width, height: 300, cell: 8 });
    editor.search(true);
    draw();
    const row = f.source.activeRange;
    const middle = { local_position: { x: f.source.gutter + (row.a - row.start + .5) * 8, y: 10 } };
    assert.equal(fire("fe-source-1-body", "press-left", middle).stopped, 1, `width ${width}`);
    fire("fe-source-1-body", "on_mouse_up", middle);
    assert.deepEqual({ ...d.state.selected_range() }, { start: 80, end: 81 });
    editor.closeFind();
  }
});

test("A wrapped match stays clickable beside the scrollbar, even on a single long line", () => {
  for (const [zoom, cell, width, count] of [[1, 6, 532, 79], [1, 8, 538, 59], [1.25, 8, 664, 59], [2, 6, 1030, 79]]) {
    for (const tail of ["\n" + "b\n".repeat(100), "b".repeat(300)]) {
      const text = "a".repeat(count) + "X" + tail;
      const { editor, d, f, draw, fire, nodes } = findView(text, "X", { settings: () => ({ zoom }) });
      d.wrap = true;
      Object.assign(f, { width: width / zoom, height: 50, cell });
      editor.search(true);
      draw();
      const { activeRow, activeRange: row, gutter } = f.source;
      const height = nodes.get("fe-source-1-" + activeRow).props.h * zoom;
      const x = (gutter + (row.a - row.start + 0.5) * cell) * zoom;
      const point = { local_position: { x, y: (activeRow + 0.5) * height } };
      const body = "fe-source-1-body";
      d.state.set_selected_range({ start: 0, end: 0 });
      assert.equal(fire(body, "press-left", point).stopped, 1, "match at " + x);
      fire(body, "on_mouse_up", point);
      assert.deepEqual({ ...d.state.selected_range() }, { start: count, end: count + 1 });
      assert.equal(fire(body, "press-left", { local_position: { x: width - 15, y: 10 } }).stopped, 0);
      editor.closeFind();
    }
  }
});

test("Find restores the editor's wrap width when the scrollbar disappears", () => {
  const { editor, d, f, draw, fire } = findView("a".repeat(59) + "Xmore", "X", { settings: () => ({ zoom: 1 }) });
  d.wrap = true;
  Object.assign(f, { width: 538, height: 30, cell: 8 });
  editor.search(true);
  draw();
  assert.equal(f.source.activeRow, 1);
  const resize = height => fire("fe-source-1-body", "on_size_change", { width: 538, height });
  resize(42); // Two rows fit exactly at the editor's width.
  assert.equal(f.source.activeRow, 0);
  assert.equal(f.source.columns, 60);
  resize(41);
  assert.equal(f.source.activeRow, 1);
  assert.equal(f.source.columns, 59);
  editor.closeFind();
});

test("Find leaves Windows line endings out of its rows and keeps the source offsets", () => {
  const text = "abcde\r\n\r\nhit", starts = [0, 7, 9];
  assert.deepEqual(edit.findRows(text, starts, 5, 2), [0, 7, 9]);
  const s = { text, starts, rows: [0, 7, 9], columns: 5, tab: 2 };
  const row = (i, start, end) => {
    const r = edit.findRow(s, i, { start, end });
    return [r.start, r.end, r.hit, r.newline];
  };
  assert.deepEqual(row(0, 9, 12), [0, 5, false, false]);
  assert.deepEqual(row(1, 9, 12), [7, 7, false, false]);
  assert.deepEqual(row(2, 9, 12), [9, 12, true, false]);
  // \n, \r\n and a match over both lines all light the line break.
  for (const [a, b] of [[6, 7], [5, 7]]) assert.deepEqual(row(0, a, b), [0, 5, true, true]);
  assert.deepEqual(row(1, 4, 10), [7, 7, true, true]);
  assert.equal(edit.findPoint(s, edit.findRow(s, 0, { start: 9, end: 12 }), 999, 8).at, 5);
  assert.equal(edit.findPreview("a hit\r\nb", { start: 2, end: 5 }, 0).after, "");
});

test("Alt and Shift presses reach the editor under Find only while both show the same rows", async () => {
  const { editor, d, f, fire, tick, settle, point, selected } = longFind();
  const body = "fe-source-1-body", alt = { ...point, modifiers: { alt: true } };
  // Still scrolling: the editor would put the cursor on another line.
  assert.equal(fire(body, "press-left", alt).stopped, 1);
  for (let i = 0; i < 3; i++) await tick();
  await settle();
  assert.equal(selected(), "tar");
  for (const modifiers of [{ alt: true }, { alt: true, shift: true }, { shift: true }]) {
    assert.equal(fire(body, "press-left", { ...point, modifiers }).stopped, 0);
    assert.equal(fire(body, "on_mouse_up", { ...point, modifiers }).stopped, 0);
    assert.equal(selected(), "tar");
  }
  assert.equal(fire(body, "press-left", point).stopped, 1);
  editor.step(1);
  assert.equal(f.source.aligned, false);
  editor.closeFind();
  while (f.align) await tick();
});

test("Cmd-click under Find opens the link pressed, on the match too", () => {
  for (const platform of ["macos", "linux"]) {
    const opened = [];
    const { editor, cx, d, f, draw, fire, measureCell } = findView("see https://example.org now", "example", { app: () => ({ platform }) });
    cx.open_url = url => opened.push(url);
    editor.search(true);
    draw();
    fire("fe-source-1-body", "on_size_change", windowSize(400, 300));
    measureCell();
    draw();
    const click = (col, modifiers) => {
      const e = { local_position: { x: (f.source.gutter + col * 8) * appZoom, y: 10 }, modifiers };
      fire("fe-source-1-body", "press-left", e);
      fire("fe-source-1-body", "on_mouse_up", e);
      return { ...d.state.selected_range() };
    };
    const held = platform === "macos" ? { platform: true } : { control: true };
    assert.deepEqual(click(14, held), { start: 14, end: 14 });
    assert.deepEqual(opened, ["https://example.org"]);
    click(1, held);
    click(14, {});
    d.text = d.text.replace(" now", "");
    editor.search(false);
    draw();
    click(40, held); // past the end of the link
    const at = modifiers => ({ local_position: { x: (f.source.gutter + 14 * 8) * appZoom, y: 10 }, modifiers });
    fire("fe-source-1-body", "press-left", at({}));
    fire("fe-source-1-body", "on_mouse_up", at(held)); // held too late
    assert.equal(opened.length, 1);
  }
});

const windowsFile = (text, query) => {
  const found = findView(text, query), { editor, d, f } = found;
  let selection = { start: 0, end: 0 };
  d.state.selected_range = () => selection;
  d.state.set_selected_range = range => { selection = edit.selectable(d.text, range); }; // as Herdr does
  d.state.value = () => d.text;
  d.state.replace = value => { d.text = d.text.slice(0, selection.start) + value + d.text.slice(selection.end); };
  f.regex = true;
  editor.search(true);
  return found;
};

test("Replace changes only the half of a Windows line break that matched, as Replace all does", () => {
  for (const [query, to, text] of [["\\r", "", "a\nb"], ["\\r", "X", "aX\nb"], ["\\n", "X", "a\rXb"], ["\\r\\n", "X", "aXb"]]) {
    const { editor, d, f, cx } = windowsFile("a\r\nb", query);
    editor.found(d.side);
    assert.equal(f.at, 0);
    d.side.to.set_value(to);
    assert.equal(edit.replaceAll(d.text, query, f, to).text, text);
    editor.replaceOne(cx);
    assert.equal(d.text, text);
  }
});

test("Next and Previous pass a Windows line break matched in halves", () => {
  for (const [by, order] of [[1, [1, 2, 3, 0]], [-1, [3, 2, 1, 0]]]) {
    const { editor, f } = windowsFile("a\r\nx\r", "[\\r\\n]|x");
    assert.deepEqual(order.map(() => { editor.step(by); return f.at; }), order);
  }
});

test("With Wrap off an Alt press is kept from an editor scrolled sideways to its match", async () => {
  for (const [text, stopped] of [["a".repeat(80) + "X\nbc", 1], ["aaX\nbc", 0]]) {
    const { editor, f, draw, fire, settle } = findView(text, "X");
    Object.assign(f, { width: 200, height: 300, cell: 8, scroll: { scroll_to_item() {}, offset: () => ({ y: 0 }) } });
    editor.search(true);
    draw();
    await settle();
    const e = { local_position: { x: (f.source.gutter + 4) * appZoom, y: 31 * appZoom }, modifiers: { alt: true } };
    assert.equal(fire("fe-source-1-body", "press-left", e).stopped, stopped);
  }
});
