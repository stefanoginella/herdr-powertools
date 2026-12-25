// A list that takes the arrow keys and Enter: the connections and tables of the panel, and the query
// history of the pane. It knows the row the keyboard is on by the row's ID, so a list that is read
// again keeps it there. The Git panel's rows.js is the model.
//
// Each draw of the list calls begin() with its rows, put() where each of them is drawn, in the same
// order, and end(). `handle` is the focus handle that has the keyboard for the list, and `scroll` the
// ScrollHandle of the element the rows are in.
//
// A row is { id, enter(cx) }. A connection has `open` and `fold(cx)` in the place of `enter`. A row
// under it has `head`, the connection's place among the rows. `or`: the ID of the row to go to when
// this one is gone.
//
// Nothing here touches the app, so it runs under `node` (list.test.mjs).

export class List {
  constructor(handle, scroll) {
    Object.assign(this, { handle, scroll, name: null, rows: [], drawn: 0, at: null, marked: null, keys: false, moved: false, had: false, entered: null, draw: -1 });
  }

  // `name` tells one list from another that is drawn in the same place, such as another space's: the
  // keyboard starts anew in it. `marked`: the ID of the row that is marked while the keyboard is
  // elsewhere, the table the pane shows. When another one is, the keys go on from there.
  begin(name, rows, marked = null) {
    this.keys = this.handle.is_focused();
    if (!this.keys) this.entered = null;
    this.moved = name !== this.name;
    if (this.moved) Object.assign(this, { name, at: null, marked: null });
    this.rows = rows;
    this.drawn = 0;
    const at = this.at;
    const mark = marked == null ? -1 : this.place(marked);
    const follow = mark >= 0 && (!at || (!this.keys && marked !== this.marked));
    this.marked = mark < 0 ? null : marked;
    if (follow) this.stand(mark);
    else this.stand(at ? this.find(at) : 0);
  }

  place(id) {
    return this.rows.findIndex((row) => row.id === id);
  }

  // Where the row of the keyboard is now. Two rows can have one ID (a file that was added twice), so
  // first it is looked for in its old place. When it is gone: the row in its place, under the same
  // connection while that is there.
  find(at) {
    if (this.rows[at.i]?.id === at.id) return at.i;
    let i = this.place(at.id);
    if (i < 0 && at.or) i = this.place(at.or);
    if (i >= 0) return i;
    const head = at.head == null ? -1 : this.place(at.head);
    if (head < 0) return Math.min(at.i, this.rows.length - 1);
    let last = head;
    while (this.rows[last + 1]?.head === head) last++;
    return Math.max(head, Math.min(at.i, last));
  }

  stand(i) {
    const row = this.rows[i];
    this.at = row ? { id: row.id, i, or: row.or, head: this.rows[row.head]?.id } : null;
  }

  // The next row is the element's child number `child`. Answers its place among the rows.
  put(child) {
    this.rows[this.drawn].child = child;
    return this.drawn++;
  }

  // Whether a row is marked now.
  lit(i) {
    return this.keys ? i === this.at?.i : this.marked != null && this.rows[i].id === this.marked;
  }

  // After the last row. `draw`: the number of this draw of the view. `pressed`: a button of the mouse
  // went down just now. A press is on the row it means, so nothing may scroll under it. When the
  // keyboard came by a key, its row is brought in sight.
  end(draw, pressed) {
    const fresh = this.draw !== draw - 1;
    this.draw = draw;
    // Not drawn the last time: it starts at its top.
    if (fresh) this.scroll.scroll_to_item(0);
    if (this.keys && (fresh || this.moved || !this.had) && !pressed) this.go(this.at?.i ?? 0);
    this.had = this.keys;
  }

  go(i) {
    this.stand(Math.max(0, Math.min(this.rows.length - 1, i)));
    // With the first row, the heading above it.
    if (this.at) this.scroll.scroll_to_item(this.at.i ? this.rows[this.at.i].child : 0);
  }

  // A key for the list, with no modifier: true when it is one of the list's own. Left and Right fold
  // and open a connection, and Left on a row under one goes to it. Enter works when it is let go
  // (keyUp()): held down, it would go on in what it opens, such as the text of a query.
  key(e, cx) {
    const i = this.at?.i;
    const row = this.rows[i];
    if (!row) return false;
    const folds = row.open !== undefined;
    if (e.key !== "enter") this.entered = null;
    if (e.key === "up") this.go(i - 1);
    else if (e.key === "down") this.go(i + 1);
    else if (e.key === "enter") {
      // Not one that is still held down since it closed a menu or a question.
      if (!e.is_held) this.entered = row.id;
    } else if (e.key === "left" && folds) {
      if (row.open) row.fold(cx);
    } else if (e.key === "right" && folds) {
      if (!row.open) row.fold(cx);
    } else if (e.key === "left" && row.head !== undefined) this.go(row.head);
    else return false;
    return true;
  }

  // A key is let go. True when it was the Enter that went down on this row.
  keyUp(e, cx) {
    const row = this.rows[this.at?.i];
    if (e.key !== "enter" || this.entered == null) return false;
    const same = row?.id === this.entered;
    this.entered = null;
    if (same) (row.fold ?? row.enter)(cx);
    return same;
  }

  // The marks are a part of the drawing, and nothing may draw the view when the keyboard leaves the
  // list. So this looks for that while the list has it, and draws once.
  watch(cx) {
    if (this.watching || !this.keys) return;
    this.watching = true;
    const look = (cx) => {
      if (this.handle.is_focused()) return cx.timer.after(200, look);
      this.watching = false;
      cx.notify();
    };
    cx.spawn(async (cx) => {
      await cx.sleep(0);
      cx.timer.after(200, look);
    });
  }
}
