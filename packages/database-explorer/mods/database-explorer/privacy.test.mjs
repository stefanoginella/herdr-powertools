import { randomUUID } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as privacy from "./privacy.js";
import * as model from "./model.js";
import { List } from "./list.js";

const { alias, privateCell, privateConnection, privateType, MASK } = privacy;
const Conn = { Engine: "postgres", Database: "private", Source: "private-service", User: "private-user", Port: 5432 };

test("labels match across views and omit the original word and connection details", () => {
  const d = privateConnection(Conn);
  assert.deepEqual(d, privateConnection({ ...Conn }));
  assert.doesNotMatch(JSON.stringify(d), /private|5432/);
  assert.doesNotMatch(alias("table", "books"), /books/);
  assert.equal(privateCell("structure", "name", "title"), alias("column", "title"));
  assert.equal(privateCell("relations", "referenced_table_name", "books"), alias("table", "books"));
  assert.equal(privateCell("structure", "type", "VARCHAR(50)"), "varchar");
  assert.equal(privateType("private_type"), "");
  assert.equal(privateCell("structure", "type", "enum('private')"), MASK);
  assert.equal(privateCell("indexes", "indexdef", "private"), MASK);
  for (const mode of ["data", "run", "explain"])
    for (const v of ["", null, "private", "integer", "0"]) assert.equal(privateCell(mode, "type", v), "••••••");
});

// The view imports span several lines. Supply just the host calls exercised below.
function load(file, names, host) {
  const src = readFileSync(new URL("./" + file + ".js", import.meta.url), "utf8")
    .replace(/^import [^;]+;/gm, "")
    .replace(/^export (?:default )?/gm, "");
  return runInNewContext(src + "\n({" + names + "})", { ...model, ...privacy, ...host });
}

test("hiding an open query removes sensitive elements, blocks SQL and keeps real copies", () => {
  const drawn = [];
  const buttons = {};
  const el = new Proxy(
    {},
    {
      get:
        (_, method) =>
        (...args) => {
          if (method === "child" || method === "tooltip") drawn.push(...args.filter((x) => typeof x === "string"));
          return el;
        },
    },
  );
  const node = () => el;
  const { Viewer, answer } = load("viewer", "Viewer, answer", {
    shared: (key) => key === "names.hidden",
    theme: () => ({}),
    h_flex: node,
    v_flex: node,
    div: node,
    CHROME: node,
    ICON: node,
    svg: node,
    bar: node,
    icon: node,
    control: node,
    hasRing: () => false,
    ScrollHandle: { new: () => ({}) },
    tint: node,
    Scrollbar: { horizontal: node, vertical: node },
    button(id, label, action) {
      buttons[id] = action;
      return el;
    },
  });
  const grid = answer({ Columns: ["private_column"], Rows: [["private_value"]], Types: ["private_type"] }, "run", 0);
  const tab = {
    Conn,
    Schema: "private_schema",
    title: "private_title",
    n: 1,
    grid,
    history: true,
    typing: true,
    error: "private_error",
    pending: { sql: "private_sql" },
    cell: {},
    at: { col: 0, row: 0 },
    editor: { value: () => "private_sql", selected_range: () => ({ start: 0, end: 0 }) },
  };
  const viewer = Object.assign(Object.create(Viewer.prototype), {
    props: {},
    active: () => true,
    show() {},
    current: tab,
    tabs: [tab],
  });
  viewer.draw(el, {});
  assert.equal(tab.pending, null);
  assert.ok(drawn.includes(MASK));
  assert.doesNotMatch(drawn.join(" "), /private|5432/);
  viewer.run({});
  for (const action of ["run", "apply", "validate", "explain"]) viewer.load(tab, {}, action, "private_sql");
  assert.equal(tab.task, undefined);
  const copies = [];
  for (const id of ["raw", "CSV", "JSON"]) buttons[id]({ write_to_clipboard: (text) => copies.push(text) });
  assert.equal(copies[0], "private_value");
  assert.match(copies[1], /private_column/);
  assert.equal(JSON.parse(copies[2]).rows[0][0], "private_value");
});

test("hidden connections reject form submission, file picking and queued menu actions", () => {
  const { Explorer } = load("main", "Explorer", { View: class {}, shared: () => true });
  const panel = new Explorer();
  panel.saved = [Conn];
  panel.edit(Conn);
  panel.submit(Conn);
  panel.pick();
  panel.act({ op: "forget", conn: Conn });
  assert.deepEqual(panel.saved, [Conn]);
  assert.equal(panel.form, undefined);
});

test("hidden connection overlays keep focus and only Escape closes the overlay", () => {
  const closed = [];
  const { Menu, Confirm } = load("overlays", "Menu, Confirm", {
    shared: (key) => key === "names.hidden",
    theme: () => ({}),
    closeOverlay: (id) => closed.push(id),
    div: () => ({
      id() {
        return this;
      },
      track_focus(handle) {
        this.handle = handle;
        return this;
      },
      on_key_down(fn) {
        this.key = fn;
        return this;
      },
      p() {
        return this;
      },
      text_color() {
        return this;
      },
      child(text) {
        this.text = text;
        return this;
      },
    }),
  });
  for (const [Role, kind] of [
    [Menu, "menu"],
    [Confirm, "confirm"],
  ]) {
    const handle = { focus() {} };
    const props = { overlay: kind, [kind]: { label: "private" } };
    const el = new Role(props, { focus_handle: () => handle, spawn() {} }).render();
    assert.equal(el.handle, handle);
    assert.equal(el.text, "Names hidden · Esc to close");
    el.key({ key: "enter" }, {});
    assert.deepEqual(closed, []);
    let stopped = false;
    el.key(
      { key: "escape" },
      {
        stop_propagation() {
          stopped = true;
        },
      },
    );
    assert.equal(stopped, true);
    assert.deepEqual(closed.splice(0), [kind]);
  }
});

test("failed helper launch clears only an unconsumed request", async () => {
  for (const failure of ["launch", "cancel", "consumed", "changed"]) {
    let file = null;
    const { request } = load("client", "request", {
      async exec(_, [arg]) {
        if (arg === "new") return { stdout: "request" };
        if (failure === "consumed") file = null;
        if (failure === "changed") file = "other";
        throw Error("failed");
      },
      async readTextFile() {
        return file;
      },
      async writeTextFile(path, text, expected) {
        if (path.endsWith(".cancel")) throw Error("failed");
        assert.equal(expected, file);
        file = text;
      },
    });
    const task = { cancelled: failure === "cancel" };
    await assert.rejects(request({ Action: "save", SQL: "private" }, task), /failed/);
    assert.equal(file, failure === "consumed" ? null : failure === "changed" ? "other" : "");
    assert.equal(task.path, null);
  }
});

function panelFixture(request) {
  const saved = { ...Conn, Secret: "old" };
  const key = "connections:s";
  const storage = new Map([[key, JSON.stringify([saved])]]);
  const jobs = [];
  const cx = {
    notify() {},
    async sleep() {},
    spawn(fn) {
      jobs.push(fn(cx));
    },
  };
  const { Explorer } = load("main", "Explorer", {
    View: class {},
    randomUUID,
    focused: () => ({ space: "s" }),
    shared: () => false,
    request,
    machineNamed: async (name) => ({ id: "core of " + name }),
    localStorage: {
      getItem: (key) => storage.get(key),
      setItem: (key, value) => storage.set(key, value),
      async flush() {},
    },
  });
  const panel = Object.assign(new Explorer(), {
    space: "s",
    storedAs: key,
    saved: [saved],
    found: [],
    deleting: new Set(),
    cleared: new Set(),
    settled: new Set(),
    fields: ["db", "user", "5433", "replacement"].map((value) => ({ value: () => value, set_value() {} })),
    form: { ...saved },
    connect() {},
  });
  return {
    panel,
    cx,
    saved,
    storage,
    async settle() {
      while (jobs.length) await jobs.shift();
    },
  };
}

test("replacing a password only retires the old entry after the new connection is stored", async () => {
  for (const discard of [true, false]) {
    const calls = [];
    const { panel, cx, saved, storage, settle } = panelFixture(async ({ Action, Conn }) => {
      calls.push([Action, Conn.Secret, JSON.parse(storage.get(panel.storedAs))[0].Secret]);
      if (Action === "save" && discard) panel.discovery = {};
    });
    panel.submit(panel.form, saved, cx);
    await settle();
    const fresh = calls[0][1];
    assert.match(fresh, /^[a-f0-9-]{36}$/);
    if (panel.store) panel.persist(cx);
    await settle();
    assert.equal(panel.saved[0].Secret, discard ? "old" : fresh);
    assert.deepEqual(calls, [["save", fresh, "old"], discard ? ["forget", fresh, "old"] : ["forget", "old", fresh]]);
    assert.doesNotMatch([...storage.values()].join(" "), /replacement/);
  }
});

test("Forget retries a failed deletion after reload and respects shared entries", async () => {
  let attempts = 0;
  const { panel, cx, saved, storage, settle } = panelFixture(async () => {
    if (++attempts === 1) throw Error("locked");
  });
  panel.saved.push({ ...saved, Port: 5555 });
  panel.act({ op: "forget", conn: saved });
  panel.persist(cx);
  await settle();
  assert.equal(attempts, 0);
  panel.act({ op: "forget", conn: panel.saved[0] });
  panel.persist(cx);
  await settle();
  assert.match(panel.error.text, /locked/);
  assert.equal(JSON.parse(storage.get("keyring:new"))[0].entry, "old");
  panel.sweep(cx);
  await settle();
  assert.equal(attempts, 2);
  assert.ok(panel.cleared.has("old"));
});

test("edits during Execute preserve its result and discard old counts even on an uncertain outcome", async () => {
  for (const fail of [true, false]) {
    const jobs = [];
    const cx = {
      notify() {},
      spawn(fn) {
        jobs.push(fn(cx));
      },
    };
    const calls = [];
    const { Viewer } = load("viewer", "Viewer", {
      shared: () => false,
      cancel(task) {
        if (task) task.cancelled = true;
      },
      async request({ Action }) {
        calls.push(Action);
        if (fail) throw Error("check outcome");
        return { Message: "saved" };
      },
    });
    const sql = "UPDATE books SET copies = 1";
    const tab = {
      Conn,
      pending: { sql, Token: "review" },
      editor: { value: () => sql, selected_range: () => ({ start: 0, end: 0 }) },
      typed: { value: () => "", set_value() {} },
    };
    const counting = {};
    const table = { Conn, Table: "books", total: { n: 401 }, counting: { task: counting } };
    const viewer = Object.assign(Object.create(Viewer.prototype), {
      active: () => true,
      current: tab,
      tabs: [tab, table],
      history: [],
      later() {},
    });
    viewer.load(tab, cx, "apply", sql);
    viewer.edited(tab, cx);
    await Promise.all(jobs);
    assert.deepEqual(calls, ["apply"]);
    assert.match(fail ? tab.error : tab.message, fail ? /check outcome/ : /saved/);
    assert.equal(table.total, null);
    assert.ok(counting.cancelled);
    await viewer.countRows(table, cx, "", {});
    await Promise.all(jobs);
    assert.deepEqual(calls, ["apply", "count"]);
  }
});

function dockerRow(project, bindings, root = "") {
  return [root, project, "db", bindings, "mysql"].map((field) => JSON.stringify(field)).join("\t");
}

const binding = (HostPort, HostIp = "127.0.0.1") => ({ HostIp, HostPort });

test("discovery skips ambiguous ports and never joins digits from different bindings", async () => {
  const { discover } = load("client", "discover", {
    async exec(_, [op, , format]) {
      if (op === "ps") return { stdout: "abc" };
      assert.match(format, /json .NetworkSettings.Ports/);
      return {
        stdout: [
          dockerRow("", { "3306/tcp": [binding("33"), binding("06", "0.0.0.0")] }, "/srv/shop"),
          dockerRow("", { "3306/tcp": [binding("5"), binding("432", "0.0.0.0")] }, "/srv/shop"),
          dockerRow("/srv/shop", { "5432/tcp": [binding("5433"), binding("5434")] }),
          dockerRow("/srv/shop", { "3306/tcp": [binding("99999")] }),
          dockerRow("/srv/shop", { "3306/tcp": null, "5432/tcp": [binding("4444", "::"), binding("5555")] }),
          dockerRow("", { "3306/tcp": [binding("3310"), binding("3310", "0.0.0.0")] }, "/srv/shop"),
        ].join("\n"),
      };
    },
  });
  const result = await discover(["/srv/shop"]);
  assert.deepEqual(
    result.map((c) => c.Port),
    [5555, 3310],
  );
});

test("cleanup tracks a timed-out save across missing entries until a late write is deleted", async () => {
  let landed = false;
  const { request } = load("client", "request", {
    async exec(_, [arg]) {
      if (arg === "new") return { stdout: "request" };
      throw Error("timeout");
    },
    async writeTextFile() {},
    async readTextFile() {
      return null;
    },
  });
  const { panel, cx, saved, storage, settle } = panelFixture(async (payload, task) => {
    if (payload.Action === "save") return request(payload, task);
    return { Deleted: landed };
  });
  panel.submit(panel.form, saved, cx);
  await settle();
  assert.match(panel.error.text, /timeout/);
  assert.equal(panel.saved[0].Secret, "old");
  assert.equal(panel.settled.size, 0);
  const [note] = JSON.parse(storage.get("keyring:new"));
  assert.equal(note.pending, true);
  assert.doesNotMatch(storage.get("keyring:new"), /replacement/);
  for (const deleted of [false, false, true]) {
    landed = deleted;
    panel.sweep(cx);
    await settle();
    assert.equal(panel.cleared.has(note.entry), deleted);
  }
});

test("old timestamps never expire uncertain saves and legacy retired entries still clear", async () => {
  const { panel, cx, storage, settle } = panelFixture(async () => ({ Deleted: false }));
  storage.set(
    "keyring:new",
    JSON.stringify([
      { space: "s", Secret: "late", at: 1 },
      { space: "s", Secret: "retired" },
      { space: "s", Secret: "old", at: 1 },
    ]),
  );
  panel.sweep(cx);
  await settle();
  assert.deepEqual([...panel.cleared], ["retired"]);
  assert.deepEqual(
    JSON.parse(storage.get("keyring:new")).map((n) => n.entry),
    ["late", "retired"],
  );
});

test("discovery distinguishes a Linux mount with a space in its name from an ordinary project", async () => {
  const { discover } = load("client", "discover", {
    readTextFile: async () => "1 2 0:3 / /mnt/real\\040disk rw - ext4 /dev/example rw\n",
    async exec(_, [op]) {
      return {
        stdout:
          op === "ps"
            ? "abc"
            : [
                dockerRow("/mnt/real disk", { "3306/tcp": [binding("3306")] }),
                dockerRow("/mnt/shop", { "3306/tcp": [binding("3307")] }),
              ].join("\n"),
      };
    },
  });
  const result = await discover(["/mnt/real disk", "/mnt/shop/src"]);
  assert.deepEqual(
    result.map((c) => c.Port),
    [3307],
  );
});

test("discovery asks Docker on the space's machine and takes that machine's home folder", async () => {
  // A project in the home folder itself is too wide to match: which home counts shows in the answer.
  for (const [machine, there, found] of [
    ["server-1", "/home/me", 1],
    ["server-1", "/srv/shop", 0],
    [undefined, null, 0],
  ]) {
    const asked = new Set();
    const { discover } = load("client", "discover", {
      hc: async () => ({ code: 0, stdout: JSON.stringify({ machines: [{ name: "server-1", id: "core-a" }] }) }),
      async exec(program, [op], { on }) {
        asked.add(on);
        if (program === "sh") return { stdout: there };
        return { stdout: op === "ps" ? "abc" : dockerRow("/srv/shop", { "3306/tcp": [binding("3306")] }) };
      },
    });
    const result = await discover(["/srv/shop"], "/srv/shop", machine);
    const id = machine && "core-a";
    // By its ID: the name could pass to another machine between two of the questions.
    assert.deepEqual([...asked], [id]);
    assert.deepEqual(
      Array.from(result, (c) => [c.Machine, c.MachineID]),
      Array(found).fill([machine, id]),
    );
  }
});

// A Herdr that knows `machines`, and the real request() in it. `sent` has what the helper got,
// `read` the machines whose host keys were read.
const There = { ...Conn, Machine: "server-1", MachineID: "core-a" };
const listed = { name: "server-1", id: "core-a", target: "ssh://alice@192.0.2.7:2222", via: false, state: "connected" };
const KEYS = "ssh-ed25519 AAAA root@server-1\n";
function herdrWith(machines, { keys = { stdout: KEYS }, answer = {} } = {}) {
  const herdr = { sent: [], read: [], asked: 0 };
  const { request } = load("client", "request", {
    async hc() {
      herdr.asked++;
      return machines ? { code: 0, stdout: JSON.stringify({ machines }) } : { code: 1, stdout: "", stderr: "no core\n" };
    },
    async exec(program, [arg], { on } = {}) {
      if (program === "sh") {
        herdr.read.push(on);
        if (keys instanceof Error) throw keys;
        return keys;
      }
      if (arg === "new") return { stdout: "request" };
      return { stdout: JSON.stringify(answer) };
    },
    writeTextFile: async (_, text) => void herdr.sent.push(JSON.parse(text)),
  });
  return Object.assign(herdr, { request });
}

test("a helper that does not know machines refuses a request for one", async () => {
  for (const [conn, Action, error] of [
    [Conn, "tables", /^Error: unknown action$/],
    [There, "machine:tables", /^Error: Rebuild herdr-db/],
  ]) {
    const { request, sent } = herdrWith([listed], { answer: { Error: "unknown action" } });
    await assert.rejects(request({ Action: "tables", Conn: conn }), error);
    assert.equal(sent[0].Action, Action);
  }
});

test("a request for another machine carries the address and the host keys that Herdr has for it now", async () => {
  const herdr = herdrWith([{ ...listed, name: "server-2", id: "core-b" }, listed]);
  await herdr.request({ Action: "tables", Conn: There });
  assert.deepEqual(herdr.sent[0].Host, { Target: listed.target, Keys: KEYS });
  assert.deepEqual(herdr.read, ["core-a"]);
  await herdr.request({ Action: "tables", Conn: There });
  assert.equal(herdr.read.length, 2, "nothing is remembered from the request before");
  // This computer's databases and its keyring need no machine, and Herdr may not reach it.
  const without = herdrWith(null);
  await without.request({ Action: "tables", Conn });
  for (const Action of ["save", "forget"]) await without.request({ Action, Conn: There });
  assert.equal(without.asked, 0);
  assert.equal(without.sent.length, 3);
});

test("a machine that cannot be proven to be the connection's gets no request, and the error says why", async () => {
  for (const [machines, error, options] of [
    [[{ ...listed, id: "core-b" }], /“server-1” is a different machine/],
    [[{ ...listed, name: "renamed" }], /no machine named “server-1”/],
    [[{ ...listed, via: true, target: "wsl.exe -e sh -c" }], /custom command/],
    [[{ ...listed, state: "needs_login" }], /not connected to “server-1”/],
    [[{ ...listed, state: "unreachable", why: "timed out" }], /not connected to “server-1”: timed out/],
    [null, /no core/],
    [[listed], /host keys of “server-1”.*No such file/, { keys: { stdout: "", stderr: "cat: No such file" } }],
    [[listed], /host keys of “server-1”.*took longer/, { keys: Error("sh took longer than 4 s") }],
  ]) {
    const herdr = herdrWith(machines, options);
    await assert.rejects(herdr.request({ Action: "run", SQL: "SELECT 1", Conn: There }), error);
    assert.deepEqual(herdr.sent, [], String(error));
  }
  const herdr = herdrWith([listed]);
  await assert.rejects(herdr.request({ Action: "tables", Conn: { ...There, MachineID: undefined } }), /different machine/);
  assert.deepEqual(herdr.sent, []);
});

test("a tab restored after another machine took the name of its own sends nothing and says why", async () => {
  const stored = JSON.stringify(model.sessionOf([{ Conn: There, Schema: "public", Table: "books" }], 0, 0, []));
  for (const [id, sent, error] of [
    ["core-a", 1, /^$/],
    ["core-b", 0, /“server-1” is a different machine/],
  ]) {
    const herdr = herdrWith([{ ...listed, id }], { answer: { Columns: ["id"], Rows: [] } });
    const jobs = [];
    const cx = { notify() {}, focus_handle() {}, spawn: (fn) => void jobs.push(fn(cx)) };
    const { Viewer } = load("viewer", "Viewer", {
      ScrollHandle: { new: () => ({ scroll_to_item() {} }) },
      InputState: { new: () => ({ on() {}, set_value() {} }) },
      List: class {},
      localStorage: { getItem: () => stored },
      focused: () => ({ space: "s", tab: "t" }),
      shared: () => null,
      request: herdr.request,
    });
    const viewer = new Viewer({ space: "s", tab: "t" }, cx);
    const tab = viewer.current;
    assert.ok(tab.resumed);
    viewer.load(tab, cx);
    await Promise.all(jobs);
    assert.equal(herdr.sent.length, sent);
    assert.deepEqual(herdr.read, sent ? ["core-a"] : [], "the other machine is not asked for its keys");
    assert.match(tab.error, error);
  }
});

test("the pane is named once, when it has no name, and a name someone gave it stays", async () => {
  for (const name of [null, "Shop data", "Databases"]) {
    const ran = [];
    const jobs = [];
    const list = [
      { pane: "shell", tab: "t", name: null },
      { pane: "other", mod: "database-explorer", tab: "elsewhere", name: null },
    ];
    const { Explorer } = load("main", "Explorer", {
      View: class {},
      checking: () => false,
      panes: () => list,
      run: (command, args) => ran.push([command, { ...args }]),
    });
    const cx = { async sleep() {}, spawn: (fn) => void jobs.push(fn(cx)) };
    const copy = Object.assign(new Explorer(), { viewer: { props: { space: "s", tab: "t" } } });
    // Herdr does not list the pane yet: asked again at the next draw.
    copy.title(cx);
    assert.equal(jobs.length, 0);
    list.push({ pane: "db", mod: "database-explorer", tab: "t", name });
    copy.title(cx);
    copy.title(cx);
    assert.deepEqual(ran, [], "no command inside the draw");
    await Promise.all(jobs);
    assert.deepEqual(ran, name ? [] : [["pane.rename", { pane: "db", name: "Databases" }]]);
  }
});

test("the panel is looking for databases until the last search answers", async () => {
  const answers = [];
  const jobs = [];
  const { Explorer } = load("main", "Explorer", {
    View: class {},
    panes: () => [],
    home: () => "/home/me",
    discover: () => new Promise((resolve) => answers.push(resolve)),
  });
  let drawn = 0;
  const cx = { notify: () => void drawn++, spawn: (fn) => void jobs.push(fn(cx)) };
  const panel = Object.assign(new Explorer(), { discovery: {}, saved: [], found: [] });
  const space = { folder: "/srv/shop", tabs: [] };
  panel.find(space, cx);
  assert.equal(drawn, 1, "the spinner shows at once");
  panel.find(space, cx);
  answers[0]([Conn]);
  await jobs[0];
  assert.ok(panel.looking, "an older answer is dropped");
  answers[1]([]);
  await jobs[1];
  assert.equal(panel.looking, null);
  assert.equal(panel.found.length, 0);
});

test("a press on a control of the pane makes it the focused one, and one in the panel does not", () => {
  const ran = [];
  let own = { space: "s", tab: "t" };
  let focused = false;
  const { segmented } = load("ui", "segmented", {
    theme: () => ({}),
    props: () => own,
    panes: () => [
      { pane: "other", mod: "database-explorer", tab: "elsewhere" },
      { pane: "db", mod: "database-explorer", tab: "t", focused },
    ],
    run: (command, args) => ran.push([command, { ...args }]),
    C: { segmented: (_t, _id, _items, _current, _pick, o) => o },
  });
  const draw = () => segmented("mode", [], "data", () => {}, { still: false, again: true });
  const { press, ...rest } = draw();
  assert.deepEqual({ ...rest }, { still: false, again: true, place: "panel" });
  press();
  focused = true;
  press();
  assert.deepEqual(ran, [["pane.focus", { pane: "db" }]]);
  // The panel has no tab of its own, and leaves the keyboard where it is.
  own = null;
  assert.equal(draw().press, undefined);
});

test("Page Up and Page Down move the highlight by the rows on screen, Home and End to the ends of its row", () => {
  const { Viewer } = load("viewer", "Viewer", { app: () => ({ platform: "macos" }) });
  const Columns = ["a", "b", "c", "d"];
  const Rows = Array.from({ length: 100 }, (_, i) => Columns.map((name) => name + i));
  const sight = [];
  let shown = null;
  let height = 285;
  const tab = {
    grid: { Rows, Columns, page: 2 },
    Page: 2,
    at: null,
    cell: null,
    // Ten rows of 27 px, and a part of one more.
    scroll: { viewport_size: () => ({ width: 300, height }), scroll_to_item: (i) => void sight.push(i) },
    across: { scroll_to_item: (i) => void sight.push("column " + i) },
  };
  const viewer = Object.assign(Object.create(Viewer.prototype), { current: tab });
  let stopped = 0;
  const cx = { notify() {}, stop_propagation: () => void stopped++ };
  const press = (key, modifiers) => {
    viewer.key({ key, modifiers }, cx);
    return tab.at && [tab.at.row, tab.at.col];
  };
  // With no highlight yet, each of them lands on the first cell.
  for (const key of ["pageup", "pagedown", "home", "end"]) {
    tab.at = null;
    assert.deepEqual(press(key), [0, 0], key);
  }
  assert.deepEqual(press("end"), [0, 3]);
  assert.deepEqual(press("pagedown"), [10, 3]);
  assert.deepEqual(sight.splice(0).slice(-2), [10, "column 2"], "in sight, down and across");
  // An open value follows.
  tab.cell = { set_value: (text) => void (shown = text) };
  assert.deepEqual(press("home"), [10, 0]);
  assert.equal(shown, "a10");
  assert.deepEqual(press("pagedown"), [20, 0]);
  assert.equal(shown, "a20");
  assert.deepEqual(press("pageup"), [10, 0]);
  // The last and the first row of the page are the ends: the page itself stays.
  for (let k = 0; k < 12; k++) press("pagedown");
  assert.deepEqual(press("pagedown"), [99, 0]);
  for (let k = 0; k < 12; k++) press("pageup");
  assert.deepEqual(press("pageup"), [0, 0]);
  assert.equal(tab.Page, 2);
  // Lower than one row, the grid still moves by one.
  height = 20;
  assert.deepEqual(press("pagedown"), [1, 0]);
  // With a modifier the key is not the grid's.
  stopped = 0;
  assert.deepEqual(press("pagedown", { shift: true }), [1, 0]);
  assert.deepEqual(press("home", { platform: true }), [1, 0]);
  assert.equal(stopped, 0);
});

// Elements that note what is called on them, in the order they are made.
function recorder() {
  const made = [];
  const node = () => {
    const calls = [];
    const el = new Proxy(
      {},
      {
        get:
          (_, method) =>
          (...args) => {
            calls.push([method, ...args]);
            if (method === "when" && args[0]) args[1](el);
            return el;
          },
      },
    );
    made.push({ el, calls, has: (method, value) => calls.some((c) => c[0] === method && (value === undefined || c[1] === value)) });
    return el;
  };
  return { made, node };
}

test("a NULL is in italics, and the text NULL and a hidden value are not", () => {
  const { made, node } = recorder();
  const { Viewer, answer } = load("viewer", "Viewer, answer", {
    h_flex: node,
    v_flex: node,
    div: node,
    svg: node,
    ICON: node,
    tint: node,
    Scrollbar: { horizontal: node, vertical: node },
  });
  const grid = answer({ Columns: ["note"], Rows: [[null], ["NULL"]], Types: ["text"] }, "data", 0);
  const viewer = Object.create(Viewer.prototype);
  const t = { dim: "dim", muted: "muted", foreground: "foreground" };
  const cells = (hidden) => {
    made.length = 0;
    viewer.grid({ n: 1, at: null }, grid, t, ["note"], hidden);
    return made.filter((x) => x.calls[0][0] === "id" && /^cell-/.test(x.calls[0][1]));
  };
  const [none, text] = cells(false);
  // The interface font has no italic face: the font that has one comes with it.
  assert.ok(none.has("child", "NULL") && none.has("italic") && none.has("font_family", "Geist Mono"));
  assert.ok(none.has("text_color", "dim") && !none.has("text_size"), "its color and its size stay");
  assert.ok(text.has("child", "NULL") && !text.has("italic") && !text.has("font_family"));
  assert.ok(made.some((x) => x.has("text_color", "muted")), "a column's type can be read");
  for (const cell of cells(true)) assert.ok(cell.has("child", MASK) && !cell.has("italic") && !cell.has("font_family"));
});

test("the pane takes the keyboard on its grid, else on its SQL, else on itself, always on what is drawn", () => {
  let hide = false;
  const { made, node } = recorder();
  const { Viewer, answer } = load("viewer", "Viewer, answer", {
    shared: (key) => key === "names.hidden" && hide,
    theme: () => ({}),
    ...Object.fromEntries(
      ["h_flex", "v_flex", "div", "svg", "CHROME", "ICON", "bar", "icon", "control", "tint", "field", "button", "empty", "mono"].map((name) => [name, node]),
    ),
    segmented: node,
    hasRing: () => false,
    Scrollbar: { horizontal: node, vertical: node },
    Editor: { new: node },
  });
  let on = null;
  const handle = (name) => ({ focus: () => void (on = name) });
  const editor = { ...handle("sql"), value: () => "SELECT 1", selected_range: () => ({ start: 0, end: 0 }) };
  const keys = handle("keys");
  const query = { Conn, title: "Query 1", n: 1, editor };
  const table = { Conn, Table: "books", title: "books", n: 2, mode: "data" };
  const viewer = Object.assign(Object.create(Viewer.prototype), { props: {}, active: () => true, show() {}, keys, tabs: [query, table] });
  // Draws the pane, then sends the keyboard to it: where it is, and whether that is on screen.
  const go = (current) => {
    made.length = 0;
    viewer.current = current;
    viewer.draw(node(), {});
    viewer.focus();
    if (on === "keys") assert.equal(made.filter((x) => x.has("track_focus", keys)).length, 1);
    return on;
  };
  assert.equal(go(query), "sql");
  query.grid = answer({ Columns: ["1"], Rows: [["1"]] }, "run", 0);
  assert.equal(go(query), "keys");
  query.pending = { sql: "DELETE FROM books", Write: "DELETE", Warning: "" };
  assert.equal(go(query), "keys", "during a review: a Tab in the SQL would drop it");
  query.grid = null;
  assert.equal(go(query), "keys", "and with no grid under it");
  query.pending = null;
  hide = true;
  assert.equal(go(query), "keys", "the SQL is not drawn while names are hidden");
  hide = false;
  assert.equal(go(table), "keys", "a table that has no rows yet");
  assert.equal(go(undefined), "keys");
  // Drawn with its SQL, then closed or out of sight: nothing that is gone gets the keyboard.
  assert.equal(go(query), "sql");
  viewer.current = table;
  viewer.focus();
  assert.equal(on, "keys");
  assert.equal(go(query), "sql");
  viewer.active = () => false;
  assert.equal(go(query), "keys");
});

test("Escape in the SQL gives the keyboard to the pane, and one held down or with a modifier does not", () => {
  const { made, node } = recorder();
  const { Viewer } = load("viewer", "Viewer", {
    shared: () => false,
    theme: () => ({}),
    ...Object.fromEntries(["h_flex", "v_flex", "div", "svg", "CHROME", "ICON", "bar", "icon", "control", "button"].map((name) => [name, node])),
    hasRing: () => false,
    Editor: { new: node },
  });
  let on = "sql";
  const keys = { focus: () => void (on = "keys") };
  const query = { Conn, title: "Query 1", n: 1, editor: {} };
  const viewer = Object.assign(Object.create(Viewer.prototype), { props: {}, active: () => true, show() {}, keys, tabs: [query], current: query });
  viewer.draw(node(), {});
  // The one handler of keys on screen is around the SQL: it gets what the editor let through.
  const [heard, ...more] = made.flatMap((x) => x.calls.filter((c) => c[0] === "on_key_down"));
  assert.equal(more.length, 0);
  let stopped = 0;
  const press = (event) => {
    on = "sql";
    heard[1](event, { notify() {}, stop_propagation: () => void stopped++ });
    return on;
  };
  assert.equal(press({ key: "a" }), "sql");
  assert.equal(press({ key: "escape", is_held: true }), "sql");
  assert.equal(press({ key: "escape", modifiers: { platform: true } }), "sql");
  assert.equal(stopped, 0);
  assert.equal(press({ key: "escape" }), "keys");
  assert.equal(stopped, 1);
  // That Escape, still held down, does not close the grid's open value too.
  const closed = [];
  Object.assign(query, { grid: {}, cell: {}, at: { row: 0, col: 0 }, scroll: { viewport_size: () => ({ height: 270 }) } });
  viewer.strip = (_tab, open) => void closed.push(open);
  for (const is_held of [true, false]) viewer.key({ key: "escape", is_held }, { notify() {}, stop_propagation() {} });
  assert.deepEqual(closed, [false]);
});

// The panel with stand-ins for Herdr. `at` is where the keyboard is: "list" is the panel's own handle,
// "button" a control that Tab reached, a field's name, or something outside the panel.
function keyboardPanel(more = {}) {
  const ran = [];
  const fields = Object.fromEntries(["search", "database", "user", "port", "password"].map((name) => [name, { name, set_value() {} }]));
  const it = { at: "terminal", pane: { pane: "shell" }, ran: () => ran.splice(0), fields };
  const { Explorer } = load("main", "Explorer", {
    View: class {},
    focused: () => it.pane,
    panes: () => [{ pane: "shell" }, { pane: "db", mod: "database-explorer" }, { pane: "text", mod: "file-editor" }, { pane: "diff", mod: "git-diff" }],
    run: (command, args) => void ran.push(args ? [command, { ...args }] : [command]),
    C: {
      hasKeyboard: (state) => state.name === it.at,
      viewHasKeyboard: () => ["list", "button", ...Object.keys(fields)].includes(it.at),
      message: more.div,
    },
    ...more,
  });
  const { search, ...form } = fields;
  const handle = { focus: () => void (it.at = "list"), is_focused: () => it.at === "list" };
  it.scrolled = [];
  const list = new List(handle, { scroll_to_item: (i) => void it.scrolled.push(i) });
  it.panel = Object.assign(new Explorer(), { search, fields: Object.values(form), handle, list, draws: 0 });
  it.Explorer = Explorer;
  it.stopped = 0;
  it.cx = { notify() {}, stop_propagation: () => void it.stopped++, spawn() {} };
  // A press beside the fields and the controls. One that nobody stops moves the keyboard to the window.
  it.press = () => {
    it.stopped = 0;
    it.panel.pressed();
    it.panel.press(it.cx);
    if (!it.stopped) it.at = "window";
    return it.at;
  };
  // A press in a field: heard before the keyboard moves, and by nothing around the field.
  it.click = (name) => {
    it.panel.pressed();
    it.at = name;
  };
  it.key = (key, event = {}) => {
    it.stopped = 0;
    it.panel.key({ key, ...event }, it.cx);
    // Let go, unless it is held.
    if (key === "enter" && !event.is_held) it.panel.keyUp({ key }, it.cx);
    return ran.splice(0);
  };
  return it;
}

test("after pane.go a press in the panel never leaves the keyboard with nobody", () => {
  const it = keyboardPanel(), { panel, cx, press, click } = it;
  // Without pane.go every press goes on to Herdr, which gives the keyboard to the terminal.
  assert.equal(press(), "window");
  click("search");
  assert.equal(press(), "window");
  for (const name of ["run", "focus-pane"]) panel.command(name, cx);
  assert.equal(it.at, "window", "the commands of the pane are not the panel's");
  const go = () => {
    panel.command("focus", cx);
    assert.equal(it.at, "list");
  };
  go();
  assert.equal(press(), "list", "from the panel's own handle");
  it.at = "button";
  assert.equal(press(), "button", "from a control that Tab reached");
  it.at = "search";
  assert.equal(press(), "list", "from a field that Tab reached");
  for (const name of ["search", "user"]) {
    click(name);
    assert.equal(it.at, name);
    assert.equal(press(), "list", "from a field that was clicked");
  }
  // Once the keyboard was elsewhere, a press in the panel is as it is without pane.go.
  it.at = "terminal";
  click("search");
  assert.equal(press(), "window");
  go();
  it.at = "terminal";
  assert.equal(press(), "window");
});

test("every button of the mouse is heard in the panel, and a press in a field ends there", () => {
  const { made, node } = recorder();
  const drawn = [];
  const own = () => {
    const el = node();
    drawn.push(made.at(-1));
    return el;
  };
  const it = keyboardPanel({
    ...Object.fromEntries(["h_flex", "v_flex", "div", "svg", "CHROME", "ICON", "button", "icon", "segmented", "heading", "empty", "working"].map((name) => [name, node])),
    field: own,
    finder: own,
    theme: () => ({}),
    checking: () => true,
    layout: () => null,
    shared: () => null,
    spaces: () => [{ id: "s" }],
  });
  it.pane = { space: "s", tab: "t", pane: "shell" };
  Object.assign(it.panel, { cleared: new Set(), settled: new Set(), space: "s", saved: [Conn], found: [] });
  const presses = (x) => x.calls.filter((c) => c[0] === "on_mouse_down");
  for (const form of [null, { ...Conn }]) {
    made.length = drawn.length = 0;
    it.panel.form = form;
    it.panel.draw(it.cx);
    assert.equal(it.panel.formUp, Boolean(form));
    assert.equal(drawn.length, form ? 4 : 1);
    for (const field of drawn) {
      assert.deepEqual(presses(field).map((c) => c[1]), ["left", "right", "middle"]);
      it.stopped = 0;
      for (const [, , press] of presses(field)) press({}, it.cx);
      assert.equal(it.stopped, 3);
    }
    const root = made.find((x) => x.has("id", "databases"));
    assert.deepEqual(presses(root).map((c) => c[1]), ["left", "right", "middle"]);
    for (const [, , press] of presses(root)) {
      it.panel.command("focus", it.cx);
      it.at = "search";
      press({}, it.cx);
      assert.equal(it.at, "list");
    }
    // What hears a press before the keyboard moves is always drawn.
    assert.equal(made.filter((x) => x.has("on_mouse_down_out") && x.has("track_focus", it.panel.handle)).length, 1);
  }
});

test("Escape in the panel closes the server form first, then gives the keyboard back, once a press", () => {
  const it = keyboardPanel(), { panel, cx, key } = it;
  panel.command("focus", cx);
  // A field keeps its Escape.
  for (const name of ["search", "password"]) {
    it.at = name;
    assert.deepEqual([key("escape"), it.stopped], [[], 0]);
  }
  it.at = "list";
  assert.deepEqual([key("escape", { modifiers: { shift: true } }), key("a"), it.stopped], [[], [], 0]);
  // Still held since it closed a menu or a question: nothing, and nothing behind the panel hears it.
  assert.deepEqual([key("escape", { is_held: true }), it.stopped], [[], 1]);
  // The form: closed as by its Cancel, which does nothing while a password is being saved.
  const cleared = [];
  it.fields.password.set_value = (value) => void cleared.push(value);
  Object.assign(panel, { form: {}, editing: {}, formUp: true, submitting: true });
  it.at = "button";
  assert.deepEqual([key("escape"), Boolean(panel.form), it.at], [[], true, "button"]);
  panel.submitting = false;
  assert.deepEqual([key("escape"), panel.form, panel.editing, it.at], [[], null, null, "list"]);
  assert.deepEqual(cleared, [""]);
  panel.formUp = false;
  assert.deepEqual(key("escape", { is_held: true }), []);
  assert.deepEqual(key("escape"), [["pane.focus", { pane: "shell" }]]);
  assert.equal(it.stopped, 1);
  // A mod pane takes the keyboard on a command of its own.
  for (const [pane, command] of [["db", "database-explorer.focus-pane"], ["text", "file-editor.focus"], ["diff", "git-diff.focus"]]) {
    it.pane = { pane };
    assert.deepEqual(key("escape"), [["pane.focus", { pane }], [command]]);
  }
  it.pane = { pane: null, terminal: "t7" };
  assert.deepEqual(key("escape"), [["pane.focus", { terminal: "t7" }]]);
  // The pane: Herdr's command and the panel's both go to it.
  const heard = [];
  const pane = Object.assign(new it.Explorer(), { viewer: { focus: () => void heard.push("focus"), run: () => void heard.push("run") } });
  for (const name of ["focus", "focus-pane", "run", "other"]) pane.command(name, cx);
  assert.deepEqual(heard, ["focus", "focus", "run"]);
});

test("the question that a menu opens has the keyboard in the end, and a held Enter does not answer it", async () => {
  const done = [];
  const { made, node } = recorder();
  const { Menu, Confirm } = load("overlays", "Menu, Confirm", {
    ...Object.fromEntries(["h_flex", "v_flex", "div", "svg", "CHROME", "ICON"].map((name) => [name, node])),
    C: { esc: node, button: node },
    theme: () => ({}),
    shared: () => false,
    setShared: (_key, value) => void done.push(value.op),
    openOverlay: ({ props }) => void done.push("open " + Object.keys(props)[0]),
    closeOverlay: (id) => void done.push("close " + id),
  });
  // Herdr does what they ask for in that order, before any task of the question goes on.
  let on = null;
  const jobs = [];
  const cx = {
    focus_handle: () => ({ focus: () => void (on = "question") }),
    async sleep() {},
    spawn: (fn) => void jobs.push(fn(cx)),
    notify() {},
    stop_propagation() {},
  };
  const keyOf = (overlay) => {
    made.length = 0;
    overlay.render();
    const [, press] = made.flatMap((x) => x.calls).find((c) => c[0] === "on_key_down");
    return (key, is_held = false) => {
      press({ key, is_held }, cx);
      return done.splice(0);
    };
  };
  const at = { space: "s", conn: { Engine: "sqlite", Database: "/a.db" }, label: "a.db" };
  const menu = keyOf(new Menu({ overlay: "menu", menu: at }, cx));
  assert.deepEqual(menu("enter", true), [], "the Enter that opened the menu");
  assert.deepEqual(menu("enter"), ["open confirm", "close menu"], "the question is there when the menu goes");
  const question = new Confirm({ overlay: "question", confirm: at }, cx);
  on = "frame"; // The menu closed.
  await Promise.all(jobs);
  assert.equal(on, "question");
  const press = keyOf(question);
  assert.deepEqual(press("enter", true), [], "the Enter that chose it in the menu");
  assert.deepEqual(press("enter"), ["close question", "forget"]);
});

const idOf = (x) => x.calls.find((c) => c[0] === "id" && typeof c[1] === "string")?.[1] ?? "";

// What the panel's list draws: the rows with their IDs, whether each is marked, and its click.
const LIST = /^(conn|table)\d+$|^(prev|more)$/;
function panelList(more = {}) {
  const { made, node } = recorder();
  const icons = {};
  const it = keyboardPanel({
    ...Object.fromEntries(["h_flex", "v_flex", "div", "svg", "CHROME", "ICON", "button", "segmented", "empty", "working", "field"].map((name) => [name, node])),
    heading: (name) => node().id("head-" + name),
    icon(id, _path, _tip, action) {
      icons[id] = action;
      return node();
    },
    finder(_state, clear) {
      it.clear = clear;
      return node();
    },
    theme: () => ({ selected: "selected", hover: "hover" }),
    checking: () => true,
    layout: () => null,
    shared: (key) => it.shared[key],
    spaces: () => [{ id: "s" }],
    setShared: (key, value) => void (it.shared[key] = value),
    openOverlay: ({ props }) => void (it.opened = props),
    menuHeight: () => 0,
    cancel() {},
    ...more,
  });
  it.shared = {};
  it.icons = icons;
  it.pane = { space: "s", tab: "t", pane: "shell" };
  it.saved = [{ Engine: "sqlite", Database: "/shop.db", Source: "File" }, { ...Conn }];
  Object.assign(it.panel, { cleared: new Set(), settled: new Set(), space: "s", saved: it.saved, found: [] });
  it.draw = () => {
    made.length = 0;
    it.panel.draw(it.cx);
    it.rows = made.filter((x) => LIST.test(idOf(x)));
    return it.rows.filter((x) => x.has("bg", "selected")).map(idOf);
  };
  // The children of the element that scrolls, by their IDs.
  it.children = () => {
    const [, list] = made.find((x) => x.has("track_scroll")).calls.find((c) => c[0] === "children");
    return [...list].map((el) => idOf(made.find((x) => x.el === el)));
  };
  // A key as Herdr sends it: to the handlers on the panel's root, down and then up.
  it.press = (key) => {
    const { calls } = made.find((x) => idOf(x) === "databases");
    for (const [method, heard] of calls) if (method === "on_key_down" || method === "on_key_up") heard({ key }, it.cx);
  };
  it.clickOn = (id) => it.rows.find((x) => idOf(x) === id).calls.find((c) => c[0] === "on_click")[1]({}, it.cx);
  return it;
}
const TABLES = [["main", "books", "table"], ["main", "orders", "table"], ["main", "sold", "view"]];

test("the arrows go through the connections, the tables and the rows that turn the page", () => {
  const it = panelList(), { panel } = it;
  const asked = [];
  panel.connect = (c, _cx, page = 0) => void asked.push([it.saved.indexOf(c), page]);
  panel.search.value = () => "";
  // Without the keyboard nothing is marked, and the keys are not the list's.
  assert.deepEqual(it.draw(), []);
  assert.deepEqual([it.key("down"), it.stopped], [[], 0]);
  panel.command("focus", it.cx);
  assert.deepEqual(it.draw(), ["conn0"]);
  // Right opens a connection, Enter too, and neither asks twice while the key is held.
  for (const [name, event] of [["right"], ["enter"], ["enter", { is_held: true }], ["left"]]) it.key(name, event);
  assert.deepEqual(asked.splice(0), [[0, 0], [0, 0]]);
  Object.assign(panel, { active: it.saved[0], tables: TABLES, page: 1, more: true, filter: "" });
  it.draw();
  const seen = ["conn0"];
  for (let i = 0; i < 7; i++) {
    it.key("down");
    assert.equal(it.stopped, 1);
    seen.push(...it.draw());
  }
  assert.deepEqual(seen, ["conn0", "table0", "table1", "table2", "prev", "more", "conn1", "conn1"]);
  // The list is scrolled to a child of its own: every row is one, "New SQL query" and the headings too.
  assert.deepEqual(it.children(), ["head-Saved", "conn0", "query", "table0", "table1", "table2", "prev", "more", "conn1"]);
  assert.equal(it.scrolled.at(-1), 8);
  it.key("up");
  it.key("enter");
  it.key("up");
  it.key("enter");
  assert.deepEqual(asked.splice(0), [[0, 2], [0, 0]]);
  // A filter typed since the list came is a new list.
  panel.search.value = () => "bo";
  it.key("enter");
  assert.deepEqual(asked.splice(0), [[0, 0]]);
  // Left goes to the connection, then folds it. With a modifier a key is not the list's.
  it.key("left");
  assert.deepEqual(it.draw(), ["conn0"]);
  it.key("left", { modifiers: { alt: true } });
  assert.equal(it.stopped, 0);
  it.key("left");
  assert.equal(panel.active, null);
  // On a button that Tab reached, and in the filter field, the arrows are not the list's.
  for (const at of ["button", "search"]) {
    it.at = at;
    it.key("down");
    assert.equal(it.stopped, 0, at);
  }
  // Nor while the server form is in the list's place.
  it.at = "list";
  panel.form = { ...Conn };
  it.draw();
  it.key("down");
  assert.equal(it.stopped, 0);
});

test("the keys work on the connections that were read from the store, through the handlers on screen", async () => {
  const jobs = [];
  const store = new Map([["connections:s", JSON.stringify([{ Engine: "sqlite", Database: "/shop.db", Source: "File" }, Conn])]]);
  const it = panelList({
    localStorage: { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => void store.set(key, value) },
    discover: async () => [],
    home: () => "/home/me",
  });
  const { panel } = it;
  const asked = [];
  Object.assign(panel, { space: null, saved: undefined, connect: (c) => void asked.push(c) });
  Object.assign(it.cx, { async sleep() {}, timer: { after() {} }, spawn: (fn) => void jobs.push(fn(it.cx)) });
  panel.load({ id: "s", folder: "/srv/shop", tabs: [] }, it.cx);
  await Promise.all(jobs);
  assert.equal(panel.saved.length, 2);
  panel.command("focus", it.cx);
  assert.deepEqual(it.draw(), ["conn0"]);
  it.press("down");
  assert.deepEqual(it.draw(), ["conn1"]);
  it.press("up");
  assert.deepEqual(it.draw(), ["conn0"]);
  it.press("enter");
  it.press("right");
  assert.deepEqual(asked, [panel.saved[0], panel.saved[0]]);
  it.press("escape");
  assert.deepEqual(it.ran(), [["pane.focus", { pane: "shell" }]]);
});

test("a server added in a space on another machine is that machine's, and SQLite files stay on this computer", async () => {
  for (const machine of [undefined, "server-1"]) {
    const jobs = [];
    const looked = [];
    const space = { id: "s", folder: "/srv/shop", tabs: [], machine };
    const it = panelList({
      localStorage: { getItem: () => null, setItem() {} },
      discover: async (_folders, _home, on) => (looked.push(on), []),
      home: () => "/home/me",
      spaces: () => [space],
    });
    Object.assign(it.cx, { async sleep() {}, timer: { after() {} }, spawn: (fn) => void jobs.push(fn(it.cx)) });
    it.panel.load(space, it.cx);
    await Promise.all(jobs);
    assert.deepEqual(looked, [machine]);
    it.draw();
    assert.equal("file" in it.icons, !machine);
    it.icons.host();
    assert.equal(it.panel.form.Machine, machine);
    assert.equal("Machine" in it.panel.form, Boolean(machine), "a local connection has no new field");
  }
});

test("the spaces of another machine share its saved connections and passwords, and local spaces do not", async () => {
  for (const [machine, other, shared] of [
    ["server-1", "server-1", true],
    ["server-1", "server-2", false],
    ["server-1", undefined, false],
    [undefined, undefined, false],
  ]) {
    const asked = [];
    const { panel, cx, storage, settle } = panelFixture(async ({ Action }) => void asked.push(Action));
    storage.clear();
    Object.assign(panel, { search: { set_value() {} }, shut() {}, find() {} });
    const visit = async (id, machine) => {
      panel.load({ id, tabs: [], machine }, cx);
      await settle();
      return Array.from(panel.saved, (c) => c.Secret);
    };
    assert.deepEqual(await visit("s", machine), []);
    panel.edit();
    panel.submit(panel.form, null, cx);
    await settle();
    panel.persist(cx);
    const [{ Secret, MachineID }] = panel.saved;
    assert.equal(MachineID, machine && "core of " + machine);
    // Its cleanup note is still in the store, so the next visit looks for the list that owns it.
    assert.deepEqual(await visit("worktree", other), shared ? [Secret] : []);
    assert.deepEqual(asked, ["save"], "the password in use is not deleted");
    assert.deepEqual(await visit("s", machine), [Secret]);
  }
});

test("no field of a class has the name of one of its methods, which it would hide", () => {
  for (const file of ["main", "viewer", "list", "overlays"]) {
    const src = readFileSync(new URL("./" + file + ".js", import.meta.url), "utf8");
    for (const body of src.split(/^export (?=(?:default )?class )/m).slice(1)) {
      const methods = new Set([...body.matchAll(/^  (?:async )?(\w+)\(.*\) \{$/gm)].map((m) => m[1]));
      const fields = new Set([...body.matchAll(/\bthis\.(\w+) (?:\?\?|\|\|)?= /g)].map((m) => m[1]));
      assert.ok(methods.size, file);
      assert.deepEqual([...fields].filter((name) => methods.has(name)), [], file);
    }
  }
  const list = new List({}, {});
  assert.deepEqual(Object.keys(list).filter((name) => name in List.prototype), []);
});

test("Enter on a table asks the pane to take the keyboard, and a click on one does not", () => {
  const it = panelList(), { panel } = it;
  Object.assign(panel, { active: it.saved[0], tables: TABLES, page: 0, more: false });
  it.draw();
  // A click only opens it: the panel takes no keyboard, and gives none away.
  it.clickOn("table1");
  assert.deepEqual([it.ran().map(([name]) => name), it.at], [["pane.split"], "terminal"]);
  assert.deepEqual([it.shared["database.open"].Table, it.shared["database.open"].keys], ["orders", false]);
  // The keys go on from the row that was clicked.
  panel.command("focus", it.cx);
  assert.deepEqual(it.draw(), ["table1"]);
  it.key("down");
  assert.deepEqual(it.key("enter").map(([name]) => name), ["pane.split"]);
  assert.deepEqual([it.shared["database.open"].Table, it.shared["database.open"].keys], ["sold", true]);
  // The focused space changed under the panel: nothing is asked of its pane.
  it.pane = { space: "other", tab: "u" };
  assert.deepEqual(it.key("enter"), []);
});

test("an Enter that is held down opens nothing until it is let go", () => {
  const it = panelList(), { panel, cx } = it;
  Object.assign(panel, { active: it.saved[0], tables: TABLES, page: 0, more: false });
  panel.command("focus", cx);
  it.draw();
  it.key("down");
  for (const is_held of [false, true, true]) panel.key({ key: "enter", is_held }, cx);
  assert.deepEqual(it.ran(), []);
  panel.keyUp({ key: "enter" }, cx);
  assert.equal(it.ran().length, 1);
  // Let go again, or after it went down somewhere else, it is nobody's.
  panel.keyUp({ key: "enter" }, cx);
  panel.key({ key: "enter" }, cx);
  it.at = "button";
  panel.keyUp({ key: "enter" }, cx);
  assert.deepEqual(it.ran(), []);
});

test("the table the pane shows is marked until the keyboard is in the list, and keeps its accent", () => {
  const it = panelList({
    panes: () => [{ pane: "db", mod: "database-explorer", tab: "t" }],
    theme: () => ({ selected: "selected", accent: "accent", dim: "dim" }),
  });
  const { panel } = it;
  Object.assign(panel, { active: it.saved[0], tables: TABLES, page: 0, more: false });
  const show = (Table) => (it.shared["database.shown"] = { space: "s", tab: "t", Conn: it.saved[0], Schema: "main", Table });
  show("orders");
  assert.deepEqual(it.draw(), ["table1"]);
  panel.command("focus", it.cx);
  assert.deepEqual(it.draw(), ["table1"], "the keys start there");
  it.key("up");
  assert.deepEqual(it.draw(), ["table0"]);
  // The pane is there already.
  assert.deepEqual(it.key("enter"), [["pane.focus", { pane: "db" }]]);
  assert.equal(it.shared["database.open"].keys, true);
});

test("the menu of a row leaves the keys on that row, and the button ends as far in as the text of the others", () => {
  const it = panelList(), { panel } = it;
  it.draw();
  it.icons.more1();
  assert.equal(it.opened.menu.conn, it.saved[1]);
  panel.command("focus", it.cx);
  assert.deepEqual(it.draw(), ["conn1"]);
  for (const row of it.rows) assert.deepEqual(row.calls.filter((c) => c[0] === "pr"), [["pr", 8]]);
});

test("the X of the filter field empties it and asks for the tables again", async () => {
  const it = panelList(), { panel } = it;
  let text = "bo";
  Object.assign(panel.search, { value: () => text, set_value: (value) => void (text = value) });
  Object.assign(panel, { active: it.saved[0], tables: [], wanted: "bo", filter: "bo" });
  const jobs = [];
  const asked = [];
  const cx = { notify() {}, async sleep() {}, spawn: (fn) => void jobs.push(fn(cx)) };
  panel.connect = (c) => void asked.push(c);
  it.draw();
  it.clear(cx);
  assert.equal(text, "");
  await Promise.all(jobs);
  assert.deepEqual(asked, [it.saved[0]]);
});

test("the message that the feature is off has a button to the page that turns it on", () => {
  const said = [];
  const it = panelList({
    empty: (title, _text, o) => void said.push([title, o.actions]),
    button: (id, label, action, o) => ({ label, action, kind: o.kind, mx() { return this; } }),
  });
  it.shared["powertools.features"] = { database_explorer: false };
  it.draw();
  const [[title, [button]]] = said;
  assert.deepEqual([title, button.label, button.kind], ["Database Explorer is off", "Open Features…", "secondary"]);
  button.action();
  assert.equal(it.opened.section, "features");
});

// The pane with recorded elements and controls, on the tabs it is given.
function drawnPane(tabs, more = {}) {
  const { made, node } = recorder();
  const it = { made, controls: [], on: null, stopped: 0, hidden: false };
  const control = (id, action, o = {}) => {
    const el = node();
    it.controls.push({ id, action, o, el });
    return el;
  };
  const { Viewer, answer } = load("viewer", "Viewer, answer", {
    ...Object.fromEntries(["h_flex", "v_flex", "div", "svg", "CHROME", "ICON", "segmented", "field", "mono", "tint"].map((name) => [name, node])),
    bar: (id, fit = false) => node().id(id).note(fit),
    working: () => node().id("working"),
    empty: node,
    control,
    icon: (id, _path, _tip, action, o) => control(id, action, o),
    hasRing: () => false,
    button: (id, _label, action, o) => control(id, action, o),
    theme: () => ({ selected: "selected", foreground: "foreground", muted: "muted", ansi1: "red", accent: "accent" }),
    shared: (key) => key === "names.hidden" && it.hidden,
    app: () => ({ platform: "macos" }),
    Editor: { new: node },
    Scrollbar: { horizontal: node, vertical: node },
    C: { message: (_t, text) => node().id("message").child(text), listStop: (handle) => handle },
    ...more,
  });
  const handle = (name) => ({ focus: () => void (it.on = name), is_focused: () => it.on === name });
  const area = () => ({ asked: [], scroll_to_item(i) { this.asked.push(i); }, viewport_size: () => ({ width: 300, height: 270 }) });
  it.answer = answer;
  it.area = area;
  it.cx = { notify() {}, spawn() {}, stop_propagation: () => void it.stopped++ };
  it.viewer = Object.assign(Object.create(Viewer.prototype), {
    props: {}, active: () => true, show() {}, later() {}, keys: handle("keys"), draws: 0, history: [], tabs, current: tabs[0],
    past: new List(handle("past"), area()),
    tabScroll: area(),
  });
  for (const tab of tabs) Object.assign(tab, { scroll: area(), across: area() });
  it.draw = () => {
    made.length = it.controls.length = 0;
    it.root = node();
    it.viewer.draw(it.root, it.cx);
    return it.root;
  };
  it.named = (id) => made.filter((x) => x.has("id", id));
  // What is in an element, as deep as it goes: the IDs, in the order they are on screen.
  it.inside = (x) => x.calls.flatMap(([method, ...args]) => {
    if (method === "id") return [args[0]];
    if (method !== "child") return [];
    const c = it.controls.find((c) => c.el === args[0]);
    const el = made.find((m) => m.el === args[0]);
    return c ? [c.id] : el ? it.inside(el) : [];
  });
  it.key = (key, event = {}) => {
    it.stopped = 0;
    it.viewer.key({ key, ...event }, it.cx);
    return it.stopped === 1;
  };
  return it;
}
const query = (n = 1) => ({ Conn, title: "Query " + n, n, mode: "run", editor: { value: () => "SELECT 1", selected_range: () => ({ start: 0, end: 0 }) } });
const table = (n = 2) => ({ Conn, Table: "books", title: "books", n, mode: "data", filter: {}, Page: 0, Sort: 0, Filter: "" });

test("a table's status is in one place at the end of the last row, whatever the table is doing", () => {
  const tab = table();
  const it = drawnPane([tab]);
  const page = () => it.answer({ Columns: ["id"], Rows: [["1"], ["2"]], More: true }, tab.mode, 0, 0, "");
  const pages = ["results", "pages", "prev", "next", "range", "CSV", "JSON", "status"];
  const rows = () => {
    it.draw();
    // Two rows of controls, both 32 px: the views with the filter, then the pages with the status.
    assert.equal(it.named("filter").length, 0);
    assert.equal(it.named("status").length, 1);
    const [row] = it.named("results");
    assert.ok(row.has("min_h", 32));
    // At the right end over a grid. With none it has the row, and starts where the rows above it do.
    const [status] = it.named("status");
    assert.deepEqual([status.has("justify_end"), status.has("flex_1"), row.has("px", 12)], [Boolean(tab.grid), !tab.grid, true]);
    return it.inside(row);
  };
  assert.deepEqual(rows(), ["results", "status"], "a tab that came back and was not shown yet");
  tab.task = { action: "data" };
  assert.deepEqual(rows(), ["results", "status", "working"], "the first load");
  Object.assign(tab, { task: null, error: "no such table: books" });
  assert.deepEqual(rows(), ["results", "status"]);
  assert.ok(it.made.some((x) => x.has("text_color", "red") && x.has("child", "no such table: books") && !x.has("truncate")), "an error is never cut");
  Object.assign(tab, { error: "", message: "2 rows · 3 ms", grid: page() });
  assert.deepEqual(rows(), pages);
  const [spot] = it.named("status");
  assert.ok(spot.has("tooltip", "2 rows · 3 ms") && spot.has("w", 156));
  // While it loads again, everything stays, and only the status is not dimmed.
  tab.task = { action: "data" };
  assert.deepEqual(rows(), [...pages, "working"]);
  assert.ok(it.named("pages")[0].has("opacity", 0.5) && !it.named("results")[0].has("opacity"));
  assert.ok(it.named("status")[0].has("w", 156));
  // The other views have no pages.
  Object.assign(tab, { task: null, mode: "structure", grid: null });
  tab.grid = page();
  assert.deepEqual(rows(), ["results", "pages", "CSV", "JSON", "status"]);
  // In a pane that is too narrow the filter shrinks first, and the pages scroll beside the status.
  assert.ok(it.named("modes")[0].has("note", true) && it.named("pages")[0].has("note", true));
});

test("a table opened with Enter in the panel gives the pane the keyboard, away from the SQL", async () => {
  for (const keys of [true, false]) {
    const shared = {};
    const jobs = [];
    const it = drawnPane([query(1), table(2)], {
      shared: (key) => shared[key],
      setShared: (key, value) => void (shared[key] = value),
    });
    Object.assign(it.cx, { async sleep() {}, spawn: (fn) => void jobs.push(fn(it.cx)) });
    it.viewer.props = { space: "s", tab: "t" };
    it.viewer.tabs[1].key = JSON.stringify([Conn, "main", "books"]);
    it.on = "sql";
    shared["database.open"] = { space: "s", tab: "t", Conn, Schema: "main", Table: "books", keys, time: Date.now() };
    it.draw();
    await Promise.all(jobs);
    assert.deepEqual([it.viewer.current, it.on], [it.viewer.tabs[1], keys ? "keys" : "sql"]);
  }
});

test("an SQL tab keeps its status under the editor, above the buttons", () => {
  const tab = query();
  const it = drawnPane([tab]);
  tab.grid = it.answer({ Columns: ["1"], Rows: [["1"]] }, "run", 0);
  tab.message = "1 rows · 3 ms";
  it.draw();
  const order = it.root && it.inside(it.made.find((x) => x.el === it.root)).filter((id) => ["sql-text", "status", "actions", "results"].includes(id));
  assert.deepEqual(order, ["sql-text", "status", "actions", "results"]);
  assert.ok(it.named("status")[0].has("min_h", 32));
});

test("Tab reaches the tabs of the pane, each before its close button, and a click gives the pane the keyboard", () => {
  const tabs = [query(1), table(2)];
  const it = drawnPane(tabs);
  const strip = () => {
    it.draw();
    return it.controls.map((c) => c.id).filter((id) => /^(tab|close)\d|^new$/.test(id));
  };
  assert.deepEqual(strip(), ["tab0", "close0", "tab1", "new"]);
  const [first, , second] = it.controls;
  assert.deepEqual([first.o.role, first.o.name, second.o.name], ["tab", "Query 1, chosen", "books"]);
  // Enter: the tab is shown, and the keyboard stays where it is.
  tabs[0].pending = { sql: "DELETE" };
  second.action();
  assert.deepEqual([it.viewer.current, tabs[0].pending, it.on], [tabs[1], null, null]);
  // A click presses first.
  assert.deepEqual(strip(), ["tab0", "tab1", "close1", "new"]);
  it.controls[0].o.press();
  it.controls[0].action();
  assert.deepEqual([it.viewer.current, it.on], [tabs[0], "keys"]);
});

test("the strip scrolls to a tab that Tab comes to, once, and not to one that is clicked", () => {
  // With the real controls: they alone know which of them has the keyboard.
  const { made, node } = recorder();
  const host = {
    ...Object.fromEntries(["div", "h_flex", "v_flex", "svg"].map((name) => [name, node])),
    ...Object.fromEntries(["Button", "Checkbox", "Radio"].map((name) => [name, { new: node }])),
    theme: () => ({ accent: "accent" }),
    props: () => null,
    keys: () => [],
    checking: () => false,
    window: () => ({ active: true }),
  };
  const C = load("controls", "control, icon, tabbed", host);
  const ui = load("ui", "control, icon, hasRing", { ...host, C });
  const it = drawnPane([1, 2, 3, 4].map(query), ui);
  let on = null;
  const handle = () => {
    const h = { focus: () => void (on = h), is_focused: () => on === h };
    return h;
  };
  const cx = { ...it.cx, focus_handle: handle, bind_keys() {} };
  const view = {};
  const home = handle();
  const draw = () => {
    made.length = 0;
    C.tabbed(view, cx, home, () => it.draw());
  };
  const tab = (by) => {
    const { calls } = made.find((x) => x.has("on_action", "controls." + by));
    calls.find((c) => c[0] === "on_action" && c[1] === "controls." + by)[2]({}, cx);
    draw();
    return it.viewer.tabScroll.asked.splice(0);
  };
  home.focus();
  draw();
  assert.deepEqual(it.viewer.tabScroll.asked, []);
  assert.deepEqual(tab("tab"), [0]);
  draw();
  assert.deepEqual(it.viewer.tabScroll.asked, [], "only when it comes there: the wheel can move it on");
  assert.deepEqual(tab("tab"), [], "the close button of that tab");
  assert.deepEqual([tab("tab"), tab("tab"), tab("tab")], [[1], [2], [3]]);
  assert.deepEqual(tab("tab"), [], "the button for a new query");
  assert.deepEqual(tab("shift-tab"), [3]);
  // Elsewhere, and back.
  home.focus();
  draw();
  assert.deepEqual(tab("tab"), [0]);
  // A click on one that is in sight scrolls nothing.
  home.focus();
  it.viewer.aimed = 2;
  it.viewer.choose(it.viewer.tabs[0], it.viewer.tabs[1]);
  draw();
  assert.deepEqual(it.viewer.tabScroll.asked, []);
});

test("Up from the first row goes to the headings of a table, and Enter sorts there and stays", async () => {
  const tab = table();
  const it = drawnPane([tab], {
    request: async ({ Sort }) => ({ Columns: ["a", "b", "c"], Rows: [["1", "2", String(Sort)], ["3", "4", "5"]] }),
  });
  const { viewer, key } = it;
  const jobs = [];
  Object.assign(it.cx, { spawn: (fn) => void jobs.push(fn(it.cx)) });
  Object.assign(tab, { typed: { set_value() {} }, grid: it.answer({ Columns: ["a", "b", "c"], Rows: [["1", "2", "3"], ["4", "5", "6"]] }, "data", 0, 0, "") });
  const lit = () => {
    it.draw();
    return it.made.filter((x) => /^(sort|cell-)/.test(idOf(x)) && x.has("bg")).map(idOf);
  };
  key("down");
  key("right");
  assert.deepEqual([{ ...tab.at }, lit()], [{ row: 0, col: 1 }, ["cell-0-1"]]);
  assert.equal(key("up"), true);
  assert.deepEqual([tab.head, lit()], [1, ["sort1"]], "the heading of the same column");
  // Along the headings, with both ends, and up from there stays.
  for (const [name, at] of [["right", 2], ["right", 2], ["home", 0], ["left", 0], ["end", 2], ["up", 2], ["pageup", 2], ["left", 1]]) {
    assert.equal(key(name), true);
    assert.equal(tab.head, at, name);
  }
  assert.equal(tab.across.asked.at(-1), 2, "brought in sight");
  // No cell is marked, so none is copied.
  assert.equal(key("c", { modifiers: { platform: true } }), false);
  assert.equal(key("enter", { is_held: true }), true);
  assert.equal(tab.task, undefined);
  for (const order of [2, -2]) {
    key("enter");
    assert.equal(key("left"), false, "nothing moves while it is asked for");
    await Promise.all(jobs.splice(0));
    assert.deepEqual([tab.Sort, tab.head, tab.at, lit()], [order, 1, null, ["sort1"]]);
  }
  // Down goes on in the column of the heading.
  key("right");
  key("down");
  assert.deepEqual([tab.head, { ...tab.at }], [null, { row: 0, col: 2 }]);
  // Any other request puts the keys back in the rows, and so does a click on a heading.
  key("up");
  viewer.sort(tab, 0, it.cx);
  await Promise.all(jobs.splice(0));
  assert.equal(tab.head, null);
  // What cannot be sorted has no headings to go to.
  tab.grid.mode = "structure";
  key("down");
  key("up");
  assert.deepEqual([tab.head, { ...tab.at }], [null, { row: 0, col: 0 }]);
});

test("an open value keeps the mark of its cell while the keys are on the headings", () => {
  const tab = table();
  const it = drawnPane([tab]);
  Object.assign(tab, {
    grid: it.answer({ Columns: ["a", "b"], Rows: [["1", "2"]] }, "data", 0, 0, ""),
    at: { row: 0, col: 0 },
    cell: { set_value() {}, release() {} },
  });
  const copied = [];
  it.cx.write_to_clipboard = (text) => void copied.push(text);
  it.key("up");
  it.key("right");
  it.draw();
  assert.ok(it.named("cell-0-0")[0].has("bg") && it.named("sort1")[0].has("bg"));
  it.key("c", { modifiers: { platform: true } });
  assert.deepEqual(copied, ["1"]);
  assert.equal(it.key("escape"), true);
  assert.equal(tab.cell, null);
});

test("the slash goes back into the SQL, but not from a review, with names hidden or in a table", () => {
  const tab = query();
  tab.editor.focus = () => void (it.on = "sql");
  const it = drawnPane([tab, table()]);
  const { viewer } = it;
  const press = (key, event = {}) => {
    it.on = "keys";
    it.stopped = 0;
    viewer.slash({ key, ...event }, it.cx);
    // Held down: nothing yet, or the next ones would be typed into the SQL.
    viewer.slash({ key, ...event, is_held: true }, it.cx);
    assert.equal(it.on, "keys");
    it.stopped = 0;
    viewer.toText({ key }, it.cx);
    return [it.on, it.stopped];
  };
  assert.deepEqual(press("/"), ["sql", 1]);
  tab.grid = {};
  assert.deepEqual(press("/"), ["sql", 1], "from its result too");
  // A layout that has it on another key, with Shift.
  assert.deepEqual(press("7", { key_char: "/", modifiers: { shift: true } }), ["sql", 1]);
  // The number pad on Linux.
  assert.deepEqual(press("divide", { key_char: "/" }), ["sql", 1]);
  // Once a press.
  it.on = "keys";
  viewer.toText({ key: "/" }, it.cx);
  assert.equal(it.on, "keys");
  assert.deepEqual(press("a"), ["keys", 0]);
  assert.deepEqual(press("/", { modifiers: { platform: true } }), ["keys", 0]);
  tab.pending = { sql: "DELETE" };
  assert.deepEqual(press("/"), ["keys", 0]);
  tab.pending = null;
  it.hidden = true;
  assert.deepEqual(press("/"), ["keys", 0]);
  it.hidden = false;
  viewer.current = viewer.tabs[1];
  assert.deepEqual(press("/"), ["keys", 0]);
  viewer.current = tab;
  viewer.active = () => false;
  assert.deepEqual(press("/"), ["keys", 0]);
});

test("a slash that was let go elsewhere is not found in the next key of the grid", () => {
  const tab = query();
  tab.editor.focus = () => void (it.on = "sql");
  const it = drawnPane([tab], { EditorState: { new: () => ({ release() {}, set_value() {} }) }, code: () => ({}) });
  const { viewer } = it;
  tab.grid = it.answer({ Columns: ["a", "b"], Rows: [["1", "2"], ["3", "4"]] }, "run", 0);
  it.cx.write_to_clipboard = () => {};
  // As Herdr sends a key: to the grid, and to the pane around it unless the grid keeps it.
  const down = (key, event = {}) => it.key(key, event) || viewer.slash({ key, ...event }, it.cx);
  const up = (key) => {
    viewer.toText({ key }, it.cx);
    return it.on;
  };
  const lost = () => {
    down("/");
    it.on = "terminal"; // A click there, and only then the slash is let go.
    it.on = "keys"; // Then a click on a cell.
  };
  for (const [key, event] of [["down"], ["right"], ["enter"], ["escape"], ["c", { modifiers: { platform: true } }], ["a"]]) {
    lost();
    down(key, event);
    assert.equal(up(key), "keys", key);
  }
  // Nor in one that went down before the keyboard came here, such as Escape in the panel.
  lost();
  for (const key of ["escape", "enter", "right"]) assert.equal(up(key), "keys", key);
  // Another key that is let go while the slash is down does not count, and the slash still does.
  down("/");
  assert.deepEqual([up("down"), up("/")], ["keys", "sql"]);
});

test("the pane hears the slash only while no text in it has the keyboard", () => {
  const { made, node } = recorder();
  const heard = [];
  let has = false;
  const { Explorer } = load("main", "Explorer", {
    View: class {},
    v_flex: node,
    theme: () => ({}),
    checking: () => true,
    shared: () => null,
    focused: () => ({ space: "s" }),
    spaces: () => [{ id: "s" }],
    C: { viewHasKeyboard: () => has },
  });
  const pane = Object.assign(new Explorer(), {
    cleared: new Set(),
    settled: new Set(),
    viewer: { draw: (el) => el, slash: (e) => void heard.push(e.key), toText: () => void heard.push("up") },
  });
  pane.draw({});
  const press = () => {
    for (const [method, listener] of made.flatMap((x) => x.calls)) if (/^on_key/.test(method)) listener({ key: "/" }, {});
    return heard.splice(0);
  };
  assert.deepEqual(press(), []);
  has = true;
  assert.deepEqual(press(), ["/", "up"]);
});

test("the arrows and Enter work in the query history, and Enter goes on into the SQL", () => {
  const tab = query();
  const text = [];
  const it = drawnPane([tab]);
  const { viewer } = it;
  Object.assign(tab.editor, { set_value: (sql) => void text.push(sql), focus: () => void (it.on = "sql") });
  viewer.edited = () => void text.push("edited");
  viewer.history = ["SELECT 3", "SELECT 2", "SELECT 1"].map((SQL) => ({ Conn, SQL }));
  const history = () => it.controls.find((c) => c.id === "history").action();
  const lit = () => {
    it.draw();
    return it.made.filter((x) => /^history\d/.test(idOf(x)) && x.has("bg", "selected")).map(idOf);
  };
  const press = (key, event = {}) => {
    it.stopped = 0;
    const { calls } = it.named("recent")[0];
    calls.find((c) => c[0] === "on_key_down")[1]({ key, ...event }, it.cx);
    const { stopped } = it;
    if (!event.is_held) calls.find((c) => c[0] === "on_key_up")[1]({ key }, it.cx);
    return stopped;
  };
  it.draw();
  history();
  assert.deepEqual(lit(), []);
  // Tab stops at the list, on a child of no size: a click on a row does not take the keyboard there.
  assert.ok(it.named("past-keys")[0].has("track_focus", viewer.past.handle) && !it.named("recent")[0].has("track_focus"));
  it.on = "past";
  assert.deepEqual(lit(), ["history0"]);
  for (const [key, at] of [["down", "history1"], ["down", "history2"], ["down", "history2"], ["up", "history1"]]) {
    assert.equal(press(key), 1);
    assert.deepEqual(lit(), [at]);
  }
  assert.equal(press("left"), 0);
  assert.equal(press("down", { modifiers: { alt: true } }), 0);
  // Not while a request runs.
  tab.task = {};
  press("enter");
  assert.deepEqual(text, []);
  tab.task = null;
  // Held down it does nothing, or it would go on as new lines in the SQL.
  const [, down] = it.named("recent")[0].calls.find((c) => c[0] === "on_key_down");
  for (const is_held of [false, true, true]) down({ key: "enter", is_held }, it.cx);
  assert.deepEqual([text, it.on], [[], "past"]);
  press("enter");
  assert.deepEqual([text.splice(0), tab.history, it.on], [["SELECT 2", "edited"], false, "sql"]);
  // Opened again, it starts on the newest one. A click leaves the keyboard alone.
  it.draw();
  history();
  it.on = "past";
  assert.deepEqual(lit(), ["history0"]);
  it.on = "keys";
  lit();
  it.named("history2")[0].calls.find((c) => c[0] === "on_click")[1]({}, it.cx);
  assert.deepEqual([text.splice(0), it.on], [["SELECT 1", "edited"], "keys"]);
  // With nothing in it there is nothing to go to.
  viewer.history = [];
  it.draw();
  history();
  it.draw();
  assert.equal(it.named("past-keys").length, 0);
  assert.ok(it.named("message")[0].has("child", "No query has run on this connection yet"));
});
