package main

import (
	"context"
	"database/sql"
	"path/filepath"
	"testing"
)

func TestExplorer(t *testing.T) {
	c := Connection{Engine: "sqlite", Database: filepath.Join(t.TempDir(), "store #1.db")}
	db, e := sql.Open("sqlite", c.Database)
	if e != nil {
		t.Fatal(e)
	}
	defer db.Close()
	_, e = db.Exec("CREATE TABLE items(id INTEGER PRIMARY KEY,name TEXT); INSERT INTO items VALUES(1,'book')")
	if e != nil {
		t.Fatal(e)
	}
	q := Request{Conn: c, Table: "items", Schema: "main"}
	call := func(action string, ok bool) Result {
		q.Action = action
		r, e := execute(context.Background(), q)
		if (e == nil) != ok {
			t.Fatalf("%s %q: %v", action, q.SQL, e)
		}
		return r
	}
	for _, action := range []string{"tables", "data", "structure", "indexes", "relations"} {
		call(action, true)
	}
	q.Filter = "boo"
	if len(call("data", true).Rows) != 1 {
		t.Fatal("filter")
	}
	for _, q.SQL = range []string{"SELECT bad FROM items", "SELECT * FROM missing", "SELECT 1; DELETE FROM items", "PRAGMA query_only=0", "WITH x AS (SELECT 1) DELETE FROM items", "SELECT FROM", "/* hidden */ DELETE FROM items"} {
		call("run", false)
	}
	q.SQL = "UPDATE items SET id=2 WHERE id=1;"
	r := call("run", true)
	if r.Preview == "" || r.Token == "" {
		t.Fatal(r)
	}
	call("validate", true)
	call("explain", true)
	call("apply", false)
	q.Confirm = r.Token
	q.SQL = "DELETE FROM items"
	call("apply", false)
	q.SQL = r.Preview
	if len(call("run", true).Rows) != 1 {
		t.Fatal("preview")
	}
	q.SQL = "UPDATE items SET id=2 WHERE id=1"
	call("apply", true)
	q.SQL = "SELECT id FROM items"
	if call("run", true).Rows[0][0] != "2" {
		t.Fatal("update")
	}
	q.SQL = "DROP TABLE items"
	q.Confirm = call("run", true).Token
	call("apply", false)
	q.Typed = "items"
	call("apply", true)
}
