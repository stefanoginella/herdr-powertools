// node --test packages/database-explorer/mods/database-explorer/list.test.mjs
// The rows that take the arrow keys: which one the keyboard is on, and what a key does there.
import test from "node:test";
import assert from "node:assert/strict";
import { List } from "./list.js";

const key = (name, more = {}) => ({ key: name, modifiers: {}, ...more });

// A list with a focus handle and a scroll area that say what was asked of them.
function make(on = true) {
  const handle = { on, is_focused: () => handle.on };
  const asked = [];
  const list = new List(handle, { scroll_to_item: (i) => void asked.push(i) });
  let draws = 0;
  // One draw. The rows are the children 1, 2, …: a heading is above them.
  const draw = (rows, { name = "s", marked = null, pressed = false, skip = 0 } = {}) => {
    list.begin(name, rows, marked);
    const lit = rows.filter((_, i) => list.lit(list.put(i + 1))).map((row) => row.id);
    list.end((draws += 1 + skip), pressed);
    return lit;
  };
  return { list, handle, draw, asked: () => asked.splice(0) };
}
// Enter works when it is let go.
const enter = (list, cx) => list.key(key("enter"), cx) && list.keyUp(key("enter"), cx);
const plain = (...ids) => ids.map((id) => ({ id, enter() {} }));
// A connection with its tables, and what turns the page, then another one that is folded.
const open = (tables, turns = []) => [
  { id: "A", open: true, fold() {} },
  ...tables.map((id) => ({ id, head: 0, enter() {} })),
  ...turns.map((id) => ({ id, head: 0, or: id === "more" ? "prev" : "more", enter() {} })),
  { id: "B", open: false, fold() {} },
];

test("the arrows stop at both ends, and the row is brought in sight, the first one with its heading", () => {
  const { list, draw, asked } = make();
  assert.deepEqual(draw(plain("a", "b", "c")), ["a"]);
  asked();
  for (const [name, id, child] of [["down", "b", 2], ["down", "c", 3], ["down", "c", 3], ["up", "b", 2], ["up", "a", 0], ["up", "a", 0]]) {
    assert.equal(list.key(key(name)), true);
    assert.deepEqual([list.at.id, asked()], [id, [child]]);
  }
  for (const name of ["left", "right", "a", "escape", "space"]) assert.equal(list.key(key(name)), false, name);
});

test("a row is marked while the list has the keyboard, else the table the pane shows", () => {
  const { list, handle, draw } = make(false);
  const rows = plain("a", "b", "c");
  assert.deepEqual(draw(rows), []);
  assert.deepEqual(draw(rows, { marked: "b" }), ["b"]);
  // The keys start on it, and then only their own row is marked.
  handle.on = true;
  assert.deepEqual(draw(rows, { marked: "b" }), ["b"]);
  list.key(key("down"));
  assert.deepEqual(draw(rows, { marked: "b" }), ["c"]);
  // Another table in the pane does not move them. They leave and come back to their row.
  assert.deepEqual(draw(rows, { marked: "a" }), ["c"]);
  handle.on = false;
  assert.deepEqual(draw(rows, { marked: "a" }), ["a"]);
  handle.on = true;
  assert.deepEqual(draw(rows, { marked: "a" }), ["c"]);
  // Another table was shown meanwhile: they go on from that one.
  handle.on = false;
  assert.deepEqual(draw(rows, { marked: "b" }), ["b"]);
  handle.on = true;
  assert.deepEqual(draw(rows, { marked: "b" }), ["b"]);
  // One that is not in the list marks nothing.
  handle.on = false;
  assert.deepEqual(draw(rows, { marked: "gone" }), []);
});

test("a list read again keeps the keyboard on its row, else on the row's place in the same connection", () => {
  const { list, draw } = make();
  draw(open(["t1", "t2", "t3"]));
  for (let i = 0; i < 3; i++) list.key(key("down"));
  assert.deepEqual(draw(open(["new", "t1", "t2", "t3"])), ["t3"]);
  // A filter took it out of the list.
  assert.deepEqual(draw(open(["t1"])), ["t1"]);
  // The connection was folded: its own row, not the next connection.
  assert.deepEqual(draw([{ id: "A", open: false, fold() {} }, { id: "B", open: false, fold() {} }]), ["A"]);
  // Another space's list starts anew.
  list.key(key("down"));
  assert.deepEqual(draw(plain("a", "b"), { name: "another" }), ["a"]);
  assert.deepEqual(draw([]), []);
  assert.equal(list.key(key("down")), false);
});

test("on the last page the keyboard goes from More tables to Previous tables, and back", () => {
  const { list, draw } = make();
  draw(open(["t1", "t2", "t3"], ["more"]));
  for (let i = 0; i < 4; i++) list.key(key("down"));
  assert.equal(list.at.id, "more");
  assert.deepEqual(draw(open(["t4"], ["prev"])), ["prev"]);
  assert.deepEqual(draw(open(["t1", "t2", "t3"], ["more"])), ["more"]);
  // On a page between them it stays on the one that was used.
  assert.deepEqual(draw(open(["t4", "t5", "t6"], ["prev", "more"])), ["more"]);
});

test("two rows with one ID do not hold the arrows between them", () => {
  const { list, draw } = make();
  const rows = plain("same", "same", "c");
  draw(rows);
  for (const at of [1, 2, 2]) {
    list.key(key("down"));
    draw(rows);
    assert.equal(list.at.i, at);
  }
});

test("Enter works once a press, and Left and Right open, fold and go to the connection", () => {
  const { list, draw } = make();
  const did = [];
  const rows = (isOpen) => [
    { id: "A", open: isOpen, fold: (cx) => did.push(["A", cx]) },
    ...(isOpen ? [{ id: "t1", head: 0, enter: (cx) => did.push(["t1", cx]) }] : []),
  ];
  draw(rows(false));
  list.key(key("left"), "cx");
  assert.deepEqual(did, []);
  list.key(key("right"), "cx");
  assert.equal(enter(list, "cx"), true);
  assert.deepEqual(did.splice(0), [["A", "cx"], ["A", "cx"]]);
  // One that was down before, such as in a menu that it closed.
  assert.equal(list.key(key("enter", { is_held: true }), "cx"), true);
  assert.equal(list.keyUp(key("enter"), "cx"), false);
  assert.deepEqual(did, []);
  draw(rows(true));
  list.key(key("right"), "cx");
  assert.deepEqual(did, []);
  list.key(key("down"));
  enter(list, "cx");
  assert.deepEqual(did.splice(0), [["t1", "cx"]]);
  list.key(key("left"), "cx");
  assert.deepEqual([did, list.at.id], [[], "A"]);
  list.key(key("left"), "cx");
  assert.deepEqual(did, [["A", "cx"]]);
});

test("Enter works when it is let go, on the row where it went down", () => {
  const { list, handle, draw } = make();
  const did = [];
  const rows = ["a", "b"].map((id) => ({ id, enter: () => did.push(id) }));
  draw(rows);
  for (const is_held of [false, true, true]) list.key(key("enter", { is_held }));
  draw(rows);
  // Another key that is let go meanwhile is not it.
  assert.equal(list.keyUp(key("down")), false);
  assert.deepEqual(did, []);
  assert.equal(list.keyUp(key("enter")), true);
  assert.equal(list.keyUp(key("enter")), false);
  assert.deepEqual(did.splice(0), ["a"]);
  // An arrow, or the keyboard that goes elsewhere, takes it back.
  list.key(key("enter"));
  list.key(key("down"));
  assert.equal(list.keyUp(key("enter")), false);
  list.key(key("enter"));
  handle.on = false;
  draw(rows);
  handle.on = true;
  draw(rows);
  assert.equal(list.keyUp(key("enter")), false);
  assert.deepEqual(did, []);
});

test("an Enter that is let go elsewhere is forgotten when the list sees that the keyboard left", async () => {
  const { list, handle, draw } = make();
  const did = [];
  const rows = [{ id: "a", enter: () => did.push("a") }];
  let look = null;
  const cx = { notify: () => void draw(rows), async sleep() {}, spawn: (fn) => fn(cx), timer: { after: (_ms, fn) => void (look = fn) } };
  draw(rows);
  list.watch(cx);
  await null;
  list.key(key("enter"));
  // A click in a terminal, where the key is let go. Nothing else draws the view.
  handle.on = false;
  look(cx);
  // Back in the list by a key that is let go there: the Enter of a menu that closed.
  handle.on = true;
  draw(rows);
  assert.equal(list.keyUp(key("enter")), false);
  assert.deepEqual(did, []);
});

test("nothing scrolls under a press, and a list that comes back on screen starts at its top", () => {
  const { handle, draw, asked } = make(false);
  const rows = plain("a", "b", "c");
  draw(rows, { marked: "c" });
  assert.deepEqual(asked(), [0]);
  handle.on = true;
  draw(rows, { marked: "c", pressed: true });
  assert.deepEqual(asked(), []);
  handle.on = false;
  draw(rows, { marked: "c" });
  handle.on = true;
  draw(rows, { marked: "c" });
  assert.deepEqual(asked(), [3], "by a key: in sight, once");
  draw(rows, { marked: "c" });
  assert.deepEqual(asked(), []);
  draw(rows, { marked: "c", skip: 1 });
  assert.deepEqual(asked(), [0, 3]);
});

test("when the keyboard leaves the list the view is drawn once more, for its mark", async () => {
  const { list, handle, draw } = make();
  const later = [];
  const jobs = [];
  let drawn = 0;
  const cx = {
    notify: () => void drawn++,
    async sleep() {},
    spawn: (fn) => void jobs.push(fn(cx)),
    timer: { after: (_ms, fn) => void later.push(fn) },
  };
  draw(plain("a"));
  list.watch(cx);
  list.watch(cx);
  await Promise.all(jobs);
  assert.equal(later.length, 1);
  later.shift()(cx);
  assert.deepEqual([later.length, drawn], [1, 0]);
  handle.on = false;
  later.shift()(cx);
  assert.deepEqual([later.length, drawn], [0, 1]);
  draw(plain("a"));
  list.watch(cx);
  assert.equal(jobs.length, 1, "nothing to look for while the keyboard is elsewhere");
});
