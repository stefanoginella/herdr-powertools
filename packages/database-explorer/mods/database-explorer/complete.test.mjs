import test from "node:test";
import assert from "node:assert/strict";
import { context, sources, suggestions, tableKey } from "./complete.js";
import { Catalog } from "./catalog.js";

const books = { schema: "public", name: "books", kind: "Table" };
const authors = { schema: "library", name: "authors", kind: "View" };
const tables = [books, authors];
const fields = new Map([
  [tableKey(books), [["id", "integer"], ["title", "text"], ["First Name", "text"]]],
  [tableKey(authors), [["id", "integer"], ["author", "varchar"]]],
]);
const strip = (s) => s.split("|").join("");
const at = (s, engine = "postgres", manual = false) => context(strip(s), s.indexOf("|"), engine, manual);
const list = (s, engine, manual) => suggestions(at(s, engine, manual), tables, fields);
const inserts = (...args) => list(...args).map((r) => r.insert);

test("manual or typed completion with UTF-16 offsets and a suffix", () => {
  assert.equal(at("s|"), null);
  assert.ok(inserts("s|", "postgres", true).includes("SELECT"));
  assert.ok(inserts("se|").includes("SELECT"));
  const sql = "SELECT '😀', b.ti|tle FROM books b";
  const { start, end } = at(sql);
  assert.equal(strip(sql).slice(start, end), "title");
  assert.equal(list(sql)[0].detail, "text · b");
});

test("respect statement boundaries, quotes, literal text, comments, numbers and case", () => {
  for (const sql of ["-- sel|", "/* sel| */", "SELECT 'isn''t se|'", 'SELECT "se|"', "SELECT 42.|", "$tag$se|$tag$"])
    assert.equal(at(sql), null, sql);
  assert.equal(at("#sel|", "mysql"), null);
  assert.deepEqual(inserts("SELECT 1 FROM books b; SELECT b.|"), []);
  assert.deepEqual(inserts('SELECT B.fi| FROM "public"."books" AS b'), ['"First Name"']);
  assert.deepEqual(inserts("SELECT b.fi| FROM books b", "mysql"), ["`First Name`"]);
});

test("schema, view, table and alias suggestions use the FROM and JOIN to the right", () => {
  assert.ok(inserts("select * from li|").includes('"library".'));
  assert.deepEqual(inserts("select * from library.|"), ['"authors"']);
  assert.deepEqual(inserts("select * from au|"), ['"library"."authors"']);
  assert.equal(list("select * from bo|")[0].kind, "Table");
  assert.equal(list("select * from library.au|")[0].kind, "View");
  const from = " FROM books b LEFT JOIN library.authors AS a ON b.id=a.id";
  assert.deepEqual(inserts("SELECT a.|" + from), ['"id"', '"author"']);
  assert.deepEqual(inserts("SELECT b.t|" + from), ['"title"']);
  assert.deepEqual(inserts("SELECT id|" + from).slice(0, 2), ['"b"."id"', '"a"."id"']);
  assert.deepEqual(inserts("SELECT * FROM books WHERE ti|"), ['"title"']);
  assert.deepEqual(inserts("SELECT public.books.ti|"), ['"title"']);
  assert.deepEqual(sources(at("SELECT b.| FROM books AS b"), tables), [{ ...books, alias: "b" }]);
});

test("function templates avoid duplicate parentheses and respect the dialect", () => {
  assert.equal(list("SELECT coun|")[0].back, 1);
  assert.deepEqual(inserts("SELECT coun|(id)"), ["COUNT"]);
  assert.ok(inserts("SELECT date_tr|").includes("DATE_TRUNC()"));
  assert.ok(!inserts("SELECT date_tr|", "mysql").includes("DATE_TRUNC()"));
  for (const db of ["mysql","mariadb"]) assert.ok(inserts("SELECT ifnu|", db).includes("IFNULL()"));
  assert.ok(inserts("SELECT strf|","sqlite").includes("STRFTIME()"));
});

test("metadata requests coalesce, page and cache only the referenced tables", async () => {
  const calls = [], conn = { Engine:"postgres", Database:"demo" };
  const cache = new Catalog(conn, async (payload) => {
    assert.equal(payload.Conn, conn);
    assert.ok(!("SQL" in payload));
    calls.push([payload.Action, payload.Page]);
    if (payload.Action === "tables") return payload.Page
      ? { Rows:[["library", "authors", "VIEW"]] }
      : { Rows:[["public", "books", "BASE TABLE"]], More:true };
    assert.equal(payload.Table, "books");
    return { Rows:[["id","integer"]] };
  });
  const load = () => cache.fetch(at("SELECT b.| FROM books b"), () => true);
  await Promise.all([load(), load()]);
  await load();
  assert.deepEqual(calls, [["tables",0],["tables",1],["columns",0]]);
  assert.deepEqual(cache.tables, tables);
  assert.deepEqual(cache.columns.get(tableKey(books)), [["id","integer"]]);
});

test("no retry storm after failed metadata or further pages after dismissal", async () => {
  let n = 0;
  const ctx = at("SELECT * FROM bo|");
  const unavailable = new Catalog({}, async () => { n++; throw Error("offline"); });
  await unavailable.fetch(ctx, () => true);
  await unavailable.fetch(ctx, () => true);
  assert.equal(n, 1);
  assert.equal(unavailable.errors.size, 1);
  let active = true;
  const stopped = new Catalog({}, async () => { active = false; return { Rows:[["x","y","VIEW"]], More:true }; });
  await stopped.fetch(ctx, () => active);
  assert.equal(stopped.tables, null);
});

test("a second connection with the same table name has an independent catalog", async () => {
  const request = async ({ Conn, Action }) => ({
    Rows: Action === "tables" ? [["public", "books", "BASE TABLE"]] : [[Conn.Database, "text"]],
  });
  const ctx = at("SELECT b.| FROM books b");
  for (const Database of ["first", "second"]) {
    const c = new Catalog({ Database }, request);
    await c.fetch(ctx, () => true);
    assert.deepEqual(suggestions(ctx, c.tables, c.columns).map((r) => r.label), [Database]);
  }
});

test("explicit schemas and quoted sources take precedence over aliases and public", () => {
  const other = { ...books, schema: "archive" };
  const mixed = { schema: "Archive", name: "Books", kind: "Table" };
  const catalog = [mixed, other, books];
  const resolve = (sql) => sources(at(sql), catalog).map(tableKey);
  assert.deepEqual(resolve("SELECT archive.books.| FROM books"), [tableKey(other)]);
  assert.deepEqual(resolve('SELECT "Archive"."Books".| FROM books'), [tableKey(mixed)]);
  assert.deepEqual(resolve('SELECT "B".| FROM "Archive"."Books" AS "B"'), [tableKey(mixed)]);
  assert.deepEqual(resolve('SELECT b.| FROM "Archive"."Books" AS "B"'), []);
  assert.deepEqual(resolve("SELECT B.| FROM BOOKS AS B"), [tableKey(books)]);
});

test("quote reserved words and escape delimiters in catalog entries", () => {
  const t = { ...books, name: "constraint" };
  for (const [engine, q] of [["postgres", '"'], ["sqlite", '"'], ["mysql", "`"], ["mariadb", "`"]]) {
    const cols = new Map([[tableKey(t), [["unique"], ["a" + q + "b"]]]]);
    const rows = (sql) => suggestions(at(sql, engine), [t], cols).map((r) => r.insert);
    assert.deepEqual(rows("SELECT * FROM con|"), [q + t.name + q]);
    assert.deepEqual(rows("SELECT x.| FROM " + q + t.name + q + " x"), [q + "unique" + q, q + "a" + q + q + "b" + q]);
  }
});

test("a live waiter restarts an interrupted table or column load", async () => {
  for (const action of ["tables", "columns"]) {
    let active = true;
    const calls = [];
    const cache = new Catalog({}, async ({ Action, Page }) => {
      assert.equal(Action, action);
      calls.push(Page);
      return { Rows: action === "tables" ? [["public", "books", "TABLE"]] : [["id", "integer"]], More: calls.length === 1 };
    });
    if (action === "columns") cache.tables = [books];
    const ctx = at(action === "tables" ? "SELECT * FROM bo|" : "SELECT b.| FROM books b");
    const old = cache.fetch(ctx, () => active);
    const current = cache.fetch(ctx, () => true);
    active = false;
    await Promise.all([old, current]);
    assert.deepEqual(calls.slice(0, 2), [0, 0]);
    if (action === "columns") assert.deepEqual(cache.columns.get(tableKey(books)), [["id", "integer"]]);
    else assert.deepEqual(cache.tables, [books]);
  }
});

test("catalog retains fetched metadata when reaching the page cap", async () => {
  const cache = new Catalog({}, async ({ Page }) => ({
    Rows: [["public", "t" + Page, "BASE TABLE"]],
    More: true,
  }));
  await cache.fetch(at("SELECT * FROM t0|"), () => true);
  assert.equal(cache.errors.size, 0);
  assert.ok(cache.truncated.has("tables"));
  assert.equal(cache.tables.length, 200);
  assert.equal(cache.tables[0].name, "t0");
});

test("SQLite identifier matching stays case-insensitive even when quoted", () => {
  const sqliteBook = { schema: "", name: "books", kind: "Table" };
  const cols = new Map([[tableKey(sqliteBook), [["id", "INTEGER"], ["title", "TEXT"]]]]);
  assert.deepEqual(sources(at('SELECT b.| FROM books AS "B"', "sqlite"), [sqliteBook]), [{ ...sqliteBook, alias: "B" }]);
  assert.deepEqual(suggestions(at('SELECT b.ti| FROM books AS "B"', "sqlite"), [sqliteBook], cols).map((r) => r.insert), ['"title"']);
});

test("nested subqueries resolve inner aliases and do not guess unrelated tables", () => {
  const z = { schema: "public", name: "z", kind: "Table" };
  const catalog = [books, authors, z];
  const cols = new Map([...fields, [tableKey(z), [["secret", "text"]]]]);
  assert.deepEqual(suggestions(at("SELECT * FROM (SELECT b.ti| FROM books b) s"), catalog, cols).map((r) => r.insert), ['"title"']);
  assert.deepEqual(sources(at("SELECT * FROM (SELECT z.| FROM books b) s"), catalog), []);
  assert.deepEqual(sources(at("SELECT * FROM (SELECT public.z.| FROM books b) s"), catalog).map(tableKey), [tableKey(z)]);
});

test("preserve schema qualifier when unaliased table basenames collide", () => {
  const archiveBooks = { schema: "archive", name: "books", kind: "Table" };
  const catalog = [books, archiveBooks];
  const cols = new Map([
    [tableKey(books), [["id", "integer"]]],
    [tableKey(archiveBooks), [["id", "integer"]]],
  ]);
  const sql = "SELECT id| FROM public.books JOIN archive.books ON public.books.id=archive.books.id";
  assert.deepEqual(
    suggestions(at(sql), catalog, cols).map((r) => r.insert),
    ['"public"."books"."id"', '"archive"."books"."id"'],
  );
});

test("expression parentheses stay in the surrounding query scope", () => {
  assert.deepEqual(inserts("SELECT COALESCE(b.ti|, '') FROM books b"), ['"title"']);
  assert.deepEqual(inserts("SELECT * FROM books b WHERE (b.ti| = '')"), ['"title"']);
});

test("correlated subqueries see outer aliases while inner aliases shadow them", () => {
  assert.deepEqual(inserts("SELECT * FROM books b WHERE EXISTS (SELECT b.ti| FROM library.authors a)"), ['"title"']);
  assert.deepEqual(inserts("SELECT * FROM books b WHERE EXISTS (SELECT b.au| FROM library.authors b)"), ['"author"']);
});

test("set-operation branches do not leak references across UNION, INTERSECT or EXCEPT", () => {
  for (const op of ["UNION", "INTERSECT", "EXCEPT"]) {
    assert.deepEqual(sources(at(`SELECT ti| FROM books ${op} SELECT author FROM library.authors`), tables).map(tableKey), [tableKey(books)]);
    assert.deepEqual(sources(at(`SELECT title FROM books ${op} SELECT ti| FROM library.authors`), tables).map(tableKey), [tableKey(authors)]);
    assert.deepEqual(inserts(`SELECT title FROM books ${op} SELECT ti| FROM library.authors`), []);
  }
});

test("SQLite identifier matching folds ASCII letters only", () => {
  const upperA = { schema: "", name: "Ä", kind: "Table" };
  const lowerA = { schema: "", name: "ä", kind: "Table" };
  const cols = new Map([
    [tableKey(upperA), [["upper_col", "TEXT"]]],
    [tableKey(lowerA), [["lower_col", "TEXT"]]],
  ]);
  assert.deepEqual(
    suggestions(at('SELECT b.| FROM "ä" b', "sqlite"), [upperA, lowerA], cols).map((r) => r.insert),
    ['"lower_col"'],
  );
});
