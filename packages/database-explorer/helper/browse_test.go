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
			if secret(Request{Action: action, SQL: "new", Conn: Connection{Secret: name}}) == nil {
				t.Fatalf("%s accepted %q", action, name)
			}
		}
	}
	if pw, _ := keyring.Get("herdr-db", "ddev"); pw != "pw" {
		t.Fatal("ddev entry touched")
	}
	q := Request{Action: "save", SQL: "next", Conn: Connection{Secret: "saved"}}
	if e := secret(q); e != nil {
		t.Fatal(e)
	}
	if pw, _ := keyring.Get("herdr-db", "saved"); pw != "next" {
		t.Fatal("not replaced")
	}
	q.Action = "forget"
	// A second delete finds nothing, which is what forgetting wants.
	for range 2 {
		if e := secret(q); e != nil {
			t.Fatal(e)
		}
	}
	if _, e := keyring.Get("herdr-db", "saved"); e != keyring.ErrNotFound {
		t.Fatal("still stored", e)
	}
}
