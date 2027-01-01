package main

import (
	"context"
	"database/sql"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func TestCompletionColumns(t *testing.T) {
	c := Connection{Engine: "sqlite", Database: filepath.Join(t.TempDir(), "books.db")}
	db, err := sql.Open("sqlite", c.Database)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var names []string
	for i := 0; i < 101; i++ {
		names = append(names, "col"+strconv.Itoa(i)+" TEXT")
	}
	names = append(names, "virtual_col TEXT AS (col0) VIRTUAL", "stored_col TEXT AS (col1) STORED")
	if _, err = db.Exec("CREATE TABLE books (" + strings.Join(names, ",") + ")"); err != nil {
		t.Fatal(err)
	}
	for page := 0; page < 2; page++ {
		r, err := execute(context.Background(), Request{Conn: c, Action: "columns", Table: "books", Page: page})
		if err != nil || r.More != (page == 0) || len(r.Rows) == 0 || len(r.Rows[0]) != 2 || r.Rows[0][0] != "col"+strconv.Itoa(page*100) || r.Rows[0][1] != "TEXT" {
			t.Fatalf("%+v %v", r, err)
		}
		if page == 1 && (len(r.Rows) != 3 || r.Rows[1][0] != "virtual_col" || r.Rows[2][0] != "stored_col") {
			t.Fatalf("generated columns missing: %+v", r.Rows)
		}
	}
}
