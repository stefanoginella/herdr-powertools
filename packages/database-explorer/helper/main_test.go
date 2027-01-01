package main

import (
	"context"
	"database/sql"
	"os"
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

// A confirmed write on SQLite keeps foreign keys: a parent still referenced stays, and a cascade runs.
func TestWritesKeepForeignKeys(t *testing.T) {
	c := Connection{Engine: "sqlite", Database: filepath.Join(t.TempDir(), "keys.db")}
	db, e := sql.Open("sqlite", c.Database)
	if e != nil {
		t.Fatal(e)
	}
	defer db.Close()
	_, e = db.Exec("CREATE TABLE parents(id INTEGER PRIMARY KEY); CREATE TABLE kept(p INTEGER REFERENCES parents(id));" +
		"CREATE TABLE cascaded(p INTEGER REFERENCES parents(id) ON DELETE CASCADE);" +
		"INSERT INTO parents VALUES(1),(2); INSERT INTO kept VALUES(1); INSERT INTO cascaded VALUES(2)")
	if e != nil {
		t.Fatal(e)
	}
	apply := func(s string) error {
		q := Request{Conn: c, Action: "run", SQL: s}
		r, e := execute(context.Background(), q)
		if e != nil {
			t.Fatal(e)
		}
		q.Action, q.Confirm = "apply", r.Token
		_, e = execute(context.Background(), q)
		return e
	}
	if apply("DELETE FROM parents WHERE id=1") == nil {
		t.Fatal("deleted a parent that a row still points at")
	}
	if e = apply("DELETE FROM parents WHERE id=2"); e != nil {
		t.Fatal(e)
	}
	var n int
	if e = db.QueryRow("SELECT COUNT(*) FROM cascaded").Scan(&n); e != nil || n != 0 {
		t.Fatal("cascade did not run", n, e)
	}
}

// A write reviewed on one file does not run on another put at the same path.
func TestWriteNeedsTheReviewedFile(t *testing.T) {
	dir := t.TempDir()
	c := Connection{Engine: "sqlite", Database: filepath.Join(dir, "shop.db")}
	create := func(path string) {
		db, e := sql.Open("sqlite", path)
		if e != nil {
			t.Fatal(e)
		}
		defer db.Close()
		if _, e = db.Exec("CREATE TABLE items(id INTEGER PRIMARY KEY); INSERT INTO items VALUES(1)"); e != nil {
			t.Fatal(e)
		}
	}
	create(c.Database)
	q := Request{Conn: c, Action: "run", SQL: "DELETE FROM items WHERE id=1"}
	r, e := execute(context.Background(), q)
	if e != nil {
		t.Fatal(e)
	}
	// Rows changing in the same file leave the review standing.
	if again, _ := execute(context.Background(), q); again.Token != r.Token {
		t.Fatal("same file, another token")
	}
	other := filepath.Join(dir, "other.db")
	create(other)
	if e = os.Rename(other, c.Database); e != nil {
		t.Fatal(e)
	}
	q.Action, q.Confirm = "apply", r.Token
	if _, e = execute(context.Background(), q); e == nil {
		t.Fatal("wrote to a file that was not reviewed")
	}
}

func TestServerAddresses(t *testing.T) {
	for _, tt := range []struct {
		host, addr string
		local      bool
	}{
		{"", "127.0.0.1:5432", true},
		{"localhost", "127.0.0.1:5432", true},
		{"::1", "[::1]:5432", true},
		{"db.example.org", "db.example.org:5432", false},
		{"192.0.2.1", "192.0.2.1:5432", false},
		{"2001:db8::1", "[2001:db8::1]:5432", false},
	} {
		c := Connection{Host: tt.host, Port: 5432}
		if addr, err := c.address(); err != nil || addr != tt.addr || c.secure() != !tt.local || c.readOnly() != !tt.local {
			t.Fatalf("host %q: %q, %v, TLS %v, read only %v", tt.host, addr, err, c.secure(), c.readOnly())
		}
		enabled := false
		c.TLS = &enabled
		if c.secure() {
			t.Fatal("explicit TLS off ignored")
		}
		enabled = true
		if !c.secure() {
			t.Fatal("explicit TLS ignored")
		}
	}
	for _, host := range []string{"a,b", "/socket", "@socket", "host:5432", "user@host", "host?sslmode=disable", "a..b"} {
		if _, err := (Connection{Host: host, Port: 5432}).address(); err == nil {
			t.Fatalf("accepted %q", host)
		}
	}
}

func TestReadOnlyBeforeConnecting(t *testing.T) {
	for _, c := range []Connection{
		{Host: "db.example.org"}, {Environment: "production"}, {Environment: "staging"}, {ReadOnly: new(true)},
	} {
		for _, action := range []string{"run", "validate", "explain", "apply"} {
			q := Request{Action: action, Conn: c, SQL: "DELETE FROM books", Confirm: "old"}
			if _, err := execute(context.Background(), q); err == nil || err.Error() != "this connection is read-only" {
				t.Fatalf("%s: %v", action, err)
			}
		}
		c.ReadOnly = new(false)
		if c.readOnly() {
			t.Fatal("write opt-in ignored")
		}
	}
}
