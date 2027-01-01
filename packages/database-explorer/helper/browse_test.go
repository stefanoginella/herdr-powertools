package main

import (
	"context"
	"database/sql"
	"fmt"
	"path/filepath"
	"strings"
	"testing"

	"github.com/zalando/go-keyring"
)

func TestTablesQueryBindsFilter(t *testing.T) {
	const filter = "x' OR 1=1 --"
	for engine, mark := range map[string]string{"sqlite": "?", "mysql": "?", "mariadb": "?", "postgres": "$1"} {
		s, args := tablesQuery(engine, filter, 2)
		if strings.Contains(s, "1=1") || !strings.Contains(s, "LIKE LOWER("+mark+") ESCAPE '!'") || !strings.HasSuffix(s, "LIMIT 101 OFFSET 200") {
			t.Fatalf("%s: %s", engine, s)
		}
		if len(args) != 1 || args[0] != "%"+filter+"%" {
			t.Fatalf("%s: %v", engine, args)
		}
		if s, args = tablesQuery(engine, "", 0); len(args) != 0 || strings.Contains(s, "LIKE") {
			t.Fatalf("%s without filter: %s", engine, s)
		}
	}
	if _, args := tablesQuery("mysql", "50%_!", 0); args[0] != "%50!%!_!!%" {
		t.Fatalf("wildcards: %v", args)
	}
	if s, _ := tablesQuery("postgres", "a", 0); !strings.Contains(s, "table_schema || '.' || table_name") {
		t.Fatalf("postgres matches schema.table: %s", s)
	}
}

func TestTablesFilterFindsEveryTable(t *testing.T) {
	c := Connection{Engine: "sqlite", Database: filepath.Join(t.TempDir(), "many.db")}
	db, e := sql.Open("sqlite", c.Database)
	if e != nil {
		t.Fatal(e)
	}
	defer db.Close()
	for i := range 120 {
		if _, e = db.Exec(fmt.Sprintf("CREATE TABLE t%03d(id INTEGER)", i)); e != nil {
			t.Fatal(e)
		}
	}
	if _, e = db.Exec("CREATE TABLE zeta_Items(id INTEGER); CREATE TABLE zetaXitems(id INTEGER)"); e != nil {
		t.Fatal(e)
	}
	tables := func(filter string, page int) Result {
		r, e := execute(context.Background(), Request{Conn: c, Action: "tables", Filter: filter, Page: page})
		if e != nil {
			t.Fatalf("%q: %v", filter, e)
		}
		return r
	}
	if r := tables("", 0); len(r.Rows) != 100 || !r.More {
		t.Fatal("first page", len(r.Rows), r.More)
	}
	if r := tables("", 1); len(r.Rows) != 22 || r.More {
		t.Fatal("second page", len(r.Rows), r.More)
	}
	// Both sort after the first page of 100, where a filter over that page never saw them.
	if r := tables("ZETA_", 0); len(r.Rows) != 1 || r.Rows[0][1] != "zeta_Items" {
		t.Fatal("literal underscore, any case", r.Rows)
	}
	if r := tables("T11", 0); len(r.Rows) != 10 || r.More {
		t.Fatal("past the first page", r.Rows)
	}
	for _, filter := range []string{"missing", "%", "' OR 1=1 --"} {
		if r := tables(filter, 0); len(r.Rows) != 0 {
			t.Fatal(filter, r.Rows)
		}
	}
	if _, err := db.Exec("CREATE VIEW zeta_view AS SELECT id FROM t000"); err != nil {
		t.Fatal(err)
	}
	for _, test := range []struct {
		action      string
		page, count int
		more        bool
		first       string
	}{
		{"schemas", 0, 1, false, "122"}, {"only-tables", 0, 100, true, "t000"}, {"only-tables", 1, 22, false, "t100"}, {"only-views", 0, 1, false, "zeta_view"},
	} {
		r, err := execute(context.Background(), Request{Conn: c, Action: test.action, Page: test.page})
		if err != nil || r.More != test.more || len(r.Rows) != test.count || r.Rows[0][1] != test.first {
			t.Fatalf("%s: %v %v", test.action, r.Rows, err)
		}
	}
	if len(tables("zeta_", 0).Rows) != 2 {
		t.Fatal("flat search must include views and tables")
	}

}

func TestCountMatchesThePages(t *testing.T) {
	c := Connection{Engine: "sqlite", Database: filepath.Join(t.TempDir(), "count.db")}
	db, e := sql.Open("sqlite", c.Database)
	if e != nil {
		t.Fatal(e)
	}
	defer db.Close()
	if _, e = db.Exec("CREATE TABLE \"odd \"\"name\" (id INTEGER PRIMARY KEY, label TEXT)"); e != nil {
		t.Fatal(e)
	}
	for i := range 250 {
		if _, e = db.Exec("INSERT INTO \"odd \"\"name\" VALUES(?,?)", i+1, fmt.Sprintf("row %d", i+1)); e != nil {
			t.Fatal(e)
		}
	}
	q := Request{Conn: c, Schema: "main", Table: "odd \"name"}
	count := func(filter string) int64 {
		q.Action, q.Filter = "count", filter
		r, e := execute(context.Background(), q)
		if e != nil {
			t.Fatalf("count %q: %v", filter, e)
		}
		if r.Total == nil || r.Columns != nil || r.Rows != nil {
			t.Fatalf("count %q answered %+v", filter, r)
		}
		return *r.Total
	}
	// The total is of the rows the pages show, whatever the filter.
	for _, filter := range []string{"", "row 2", "5", "missing", "' OR 1=1 --"} {
		pages := 0
		for q.Page = 0; ; q.Page++ {
			q.Action, q.Filter = "data", filter
			r, e := execute(context.Background(), q)
			if e != nil {
				t.Fatalf("data %q: %v", filter, e)
			}
			pages += len(r.Rows)
			if !r.More {
				break
			}
		}
		q.Page = 0
		if n := count(filter); n != int64(pages) {
			t.Fatalf("filter %q: counted %d, paged %d", filter, n, pages)
		}
	}
	// row 2, row 20 to 29 and row 200 to 250.
	if count("") != 250 || count("row 2") != 62 || count("' OR 1=1 --") != 0 {
		t.Fatal("totals")
	}
	q.Action, q.Filter, q.Table = "count", "", "missing"
	if _, e = execute(context.Background(), q); e == nil {
		t.Fatal("counted a missing table")
	}
}

func TestGridNamesTypesAndKeys(t *testing.T) {
	c := Connection{Engine: "sqlite", Database: filepath.Join(t.TempDir(), "types.db")}
	db, e := sql.Open("sqlite", c.Database)
	if e != nil {
		t.Fatal(e)
	}
	defer db.Close()
	_, e = db.Exec("CREATE TABLE lines (shop integer, sku varchar(20), qty INT, price decimal(8,2), note, PRIMARY KEY (sku, shop));" +
		"INSERT INTO lines VALUES(1,'a-1',3,9.5,NULL);CREATE VIEW cheap AS SELECT * FROM lines;CREATE TABLE loose (a, b)")
	if e != nil {
		t.Fatal(e)
	}
	q := Request{Conn: c, Schema: "main", Table: "lines", Action: "data"}
	call := func() Result {
		r, e := execute(context.Background(), q)
		if e != nil {
			t.Fatalf("%s %s %q: %v", q.Action, q.Table, q.SQL, e)
		}
		if len(r.Types) != len(r.Columns) {
			t.Fatalf("%d types for %d columns", len(r.Types), len(r.Columns))
		}
		return r
	}
	r := call()
	if fmt.Sprint(r.Types) != "[INTEGER VARCHAR(20) INT DECIMAL(8,2) ]" {
		t.Fatal("declared types", r.Types)
	}
	// In the key's own order, not the table's.
	if fmt.Sprint(r.Keys) != "[sku shop]" {
		t.Fatal("keys", r.Keys)
	}
	for _, q.Table = range []string{"cheap", "loose"} {
		if r = call(); len(r.Keys) != 0 {
			t.Fatal(q.Table, "has no primary key", r.Keys)
		}
	}
	// An expression has no declared type: the value's storage class stands in, and text gets none.
	q.Action, q.SQL = "run", "SELECT count(*) AS n, 1.5 AS f, 'x' AS s, NULL AS z, qty FROM lines"
	if r = call(); fmt.Sprint(r.Types) != "[INTEGER REAL   INT]" || r.Keys != nil {
		t.Fatal("expression types", r.Types, r.Keys)
	}
	q.SQL = "SELECT qty FROM lines WHERE qty > 100"
	if r = call(); fmt.Sprint(r.Types) != "[INT]" || len(r.Rows) != 0 {
		t.Fatal("types without rows", r.Types)
	}
}

func TestSecretGuardsKeyring(t *testing.T) {
	keyring.MockInit()
	for _, name := range []string{"saved", "ddev"} {
		if e := keyring.Set("herdr-db", name, "pw"); e != nil {
			t.Fatal(e)
		}
	}
	for _, action := range []string{"save", "forget"} {
		for _, name := range []string{"", "ddev"} {
			if _, err := secret(Request{Action: action, SQL: "new", Conn: Connection{Secret: name}}); err == nil {
				t.Fatalf("%s accepted %q", action, name)
			}
		}
	}
	if pw, _ := keyring.Get("herdr-db", "ddev"); pw != "pw" {
		t.Fatal("ddev entry touched")
	}
	q := Request{Action: "save", SQL: "next", Conn: Connection{Secret: "saved"}}
	if _, e := secret(q); e != nil {
		t.Fatal(e)
	}
	if pw, _ := keyring.Get("herdr-db", "saved"); pw != "next" {
		t.Fatal("not replaced")
	}
	q.Action = "forget"
	// A second delete finds nothing, which is what forgetting wants.
	for _, want := range []bool{true, false} {
		got, err := secret(q)
		if err != nil || got.Deleted != want {
			t.Fatalf("forget: deleted=%v, want %v, error=%v", got.Deleted, want, err)
		}
	}
	if _, e := keyring.Get("herdr-db", "saved"); e != keyring.ErrNotFound {
		t.Fatal("still stored", e)
	}
}

func TestRowOrderIsUnique(t *testing.T) {
	quote := func(s string) string { return `"` + s + `"` }
	cases := []struct {
		sort  int
		keys  []string
		names []string
		pg    bool
		want  string
	}{
		{0, []string{"id"}, nil, false, ` ORDER BY "id"`},
		{-3, []string{"sku", "shop"}, nil, false, ` ORDER BY 3 DESC,"sku","shop"`},
		{2, nil, []string{"a", "b"}, false, ` ORDER BY 2 ASC,1,2`},
		{0, nil, []string{"a", "b"}, true, ` ORDER BY CAST("a" AS TEXT),CAST("b" AS TEXT)`},
		{0, nil, nil, false, ``},
	}
	for _, c := range cases {
		if got := rowOrder(c.sort, c.keys, c.names, c.pg, quote); got != c.want {
			t.Errorf("rowOrder(%d, %v, %v, %v) = %q, want %q", c.sort, c.keys, c.names, c.pg, got, c.want)
		}
	}
}

// Sorted by a column full of ties, the pages still show every row once.
func TestPagesShowEveryRowOnce(t *testing.T) {
	c := Connection{Engine: "sqlite", Database: filepath.Join(t.TempDir(), "pages.db")}
	db, e := sql.Open("sqlite", c.Database)
	if e != nil {
		t.Fatal(e)
	}
	defer db.Close()
	if _, e = db.Exec("CREATE TABLE keyed (id INTEGER PRIMARY KEY, tie INT); CREATE TABLE loose (n INT, tie INT)"); e != nil {
		t.Fatal(e)
	}
	for i := range 250 {
		if _, e = db.Exec("INSERT INTO keyed VALUES(?,?); INSERT INTO loose VALUES(?,?)", i, i%3, i, i%3); e != nil {
			t.Fatal(e)
		}
	}
	for _, table := range []string{"keyed", "loose"} {
		for _, sort := range []int{0, 2, -2} {
			q := Request{Conn: c, Schema: "main", Table: table, Action: "data", Sort: sort}
			seen := map[string]bool{}
			for q.Page = 0; ; q.Page++ {
				r, e := execute(context.Background(), q)
				if e != nil {
					t.Fatalf("%s sort %d: %v", table, sort, e)
				}
				for _, row := range r.Rows {
					if seen[fmt.Sprint(row[0])] {
						t.Fatalf("%s sort %d: row %v twice", table, sort, row[0])
					}
					seen[fmt.Sprint(row[0])] = true
				}
				if !r.More {
					break
				}
			}
			if len(seen) != 250 {
				t.Fatalf("%s sort %d: %d rows, want 250", table, sort, len(seen))
			}
		}
	}
}
