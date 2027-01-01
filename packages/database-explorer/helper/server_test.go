package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"strconv"
	"testing"
)

// Use only disposable local fixtures with an empty database named books.
func TestServers(t *testing.T) {
	for _, engine := range []string{"postgres", "mysql", "mariadb"} {
		t.Run(engine, func(t *testing.T) {
			port, _ := strconv.Atoi(os.Getenv("HERDR_DB_TEST_" + engine))
			if port == 0 {
				t.Skip("no disposable server")
			}
			c := Connection{Engine: engine, Database: "books", User: "root", Port: port}
			schema := "books"
			if engine == "postgres" {
				schema = "public"
				c.User = "postgres"
			}
			db, err := c.open(true)
			if err != nil {
				t.Fatal(err)
			}
			defer db.Close()
			_, err = db.Exec("CREATE TABLE sample_books (id INTEGER PRIMARY KEY, title VARCHAR(50))")
			if err != nil {
				t.Fatal(err)
			}
			defer db.Exec("DROP TABLE IF EXISTS sample_books")
			q := Request{Conn: c, Schema: schema, Table: "sample_books"}
			check := func(action string) Result {
				q.Action = action
				r, err := execute(context.Background(), q)
				if err != nil {
					t.Fatalf("%s: %v", action, err)
				}
				return r
			}
			for _, action := range []string{"tables", "structure", "relations", "indexes"} {
				check(action)
			}
			if _, err := db.Exec("CREATE VIEW sample_titles AS SELECT title FROM sample_books"); err != nil {
				t.Fatal(err)
			}
			defer db.Exec("DROP VIEW IF EXISTS sample_titles")
			if got := fmt.Sprint(check("schemas").Rows); got != "[["+schema+" 1 1]]" {
				t.Fatal("schema counts", got)
			}
			for action, want := range map[string]string{"only-views": "sample_titles", "only-tables": "sample_books"} {
				if rows := check(action).Rows; len(rows) != 1 || rows[0][1] != want {
					t.Fatal(action, rows)
				}
			}
			if engine == "postgres" {
				q.Schema = "not a schema"
				if len(check("only-tables").Rows) != 0 {
					t.Fatal("unexpected schema")
				}
				q.Schema = schema
			}
			if _, err := db.Exec("DROP VIEW sample_titles"); err != nil {
				t.Fatal(err)
			}
			// As the panel shows it: schema.table on PostgreSQL, any case, wildcards literal.
			for filter, n := range map[string]int{"SAMPLE_b": 1, schema + ".sample": map[bool]int{true: 1}[engine == "postgres"], "sample%": 0, "' OR 1=1 --": 0} {
				q.Filter = filter
				if len(check("tables").Rows) != n {
					t.Fatalf("tables filter %q", filter)
				}
			}
			q.Filter = ""
			q.SQL = "INSERT INTO sample_books VALUES(1,'Moon')"
			q.Confirm = check("run").Token
			if len(check("data").Rows) != 0 {
				t.Fatal("unconfirmed insert")
			}
			check("apply")
			// The driver's names: the grid right-aligns the first and marks it as the key.
			id := map[bool]string{true: "INT4", false: "INT"}[engine == "postgres"]
			if r := check("data"); fmt.Sprint(r.Types) != "["+id+" VARCHAR]" || fmt.Sprint(r.Keys) != "[id]" {
				t.Fatal("types and keys", r.Types, r.Keys)
			}
			for filter, n := range map[string]int{"": 1, "Moo": 1, "moon and more": 0, "' OR 1=1 --": 0} {
				q.Filter = filter
				if r := check("count"); r.Total == nil || *r.Total != int64(n) || len(check("data").Rows) != n {
					t.Fatalf("count with filter %q: %v", filter, r.Total)
				}
			}
			q.Filter = "Moo"
			if len(check("data").Rows) != 1 {
				t.Fatal("filter")
			}
			q.SQL = "UPDATE sample_books SET title='Sun' WHERE id=1"
			check("validate")
			check("explain")
			r := check("run")
			q.Confirm = r.Token
			if r.Preview == "" {
				t.Fatal("missing preview")
			}
			check("apply")
			q.SQL = "SELECT title FROM sample_books"
			if check("run").Rows[0][0] != "Sun" {
				t.Fatal("update")
			}
			q.SQL = "SELECT COUNT(*) AS n, 1.5 AS f, title FROM sample_books GROUP BY title"
			want := map[bool]string{true: "[INT8 NUMERIC VARCHAR]", false: "[BIGINT DECIMAL VARCHAR]"}[engine == "postgres"]
			if r := check("run"); fmt.Sprint(r.Types) != want || r.Keys != nil {
				t.Fatal("expression types", r.Types, r.Keys)
			}
			q.SQL = "SELECT nonexistent FROM sample_books"
			q.Action = "validate"
			if _, err := execute(context.Background(), q); err == nil {
				t.Fatal("invalid column accepted")
			}
			// A token from another database, or one taken after a restart, is refused.
			q.SQL = "DELETE FROM sample_books WHERE id=1"
			r = check("run")
			b, _ := json.Marshal([]any{q.Conn, q.SQL, "another server"})
			q.Confirm = fmt.Sprintf("%x", sha256.Sum256(b))
			q.Action = "apply"
			if _, err := execute(context.Background(), q); err == nil {
				t.Fatal("applied with another database's token")
			}
			q.Confirm = r.Token
			check("apply")
			if engine != "postgres" {
				return
			}
			// The key's INCLUDE columns are not the key. INCLUDE came with PostgreSQL 11.
			var version int
			if err = db.QueryRow("SELECT current_setting('server_version_num')::int").Scan(&version); err != nil {
				t.Fatal(err)
			}
			if version < 110000 {
				return
			}
			if _, err = db.Exec("CREATE TABLE covered (id INTEGER, part INTEGER, note TEXT, PRIMARY KEY (part, id) INCLUDE (note))"); err != nil {
				t.Fatal(err)
			}
			defer db.Exec("DROP TABLE IF EXISTS covered")
			q.Table, q.SQL, q.Filter = "covered", "", ""
			if r := check("data"); fmt.Sprint(r.Keys) != "[part id]" {
				t.Fatal("keys", r.Keys)
			}
		})
	}
}
