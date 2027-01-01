// Each invocation owns one request and one connection. No pooled write sessions.
package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-sql-driver/mysql"
	_ "github.com/lib/pq"
	"github.com/zalando/go-keyring"
	_ "modernc.org/sqlite"
)

type Connection struct {
	Engine, Database, User, Source, Secret, Machine, MachineID string
	Port                                                       int
	// Where ssh finds Machine and the file with its host keys: answer() sets both.
	target, hostKeys string
}

// What Herdr knows of a connection's Machine at the time of the request: the address it uses
// for ssh, and the machine's public host key files as text.
type Host struct {
	Target, Keys string
}
type Request struct {
	Conn                                               Connection
	Host                                               Host
	Action, SQL, Confirm, Typed, Table, Schema, Filter string
	Page, Sort                                         int
}

// Types has each column's database type as the driver names it, in upper case,
// or "" when it names none. Keys are a table's primary key columns, on a page of
// its rows. Total answers a count and is absent from every other result.
type Result struct {
	Columns, Types, Keys                                   []string
	Rows                                                   [][]any
	More, Deleted                                          bool
	Total                                                  *int64
	Message, Error, Write, Token, Target, Warning, Preview string
}

func (c Connection) open(write bool) (*sql.DB, error) {
	if c.Engine == "sqlite" {
		if !filepath.IsAbs(c.Database) {
			return nil, errors.New("choose an existing SQLite file")
		}
		path := filepath.ToSlash(c.Database)
		if !strings.HasPrefix(path, "/") {
			path = "/" + path
		}
		u := url.URL{Scheme: "file", Path: path, RawQuery: "mode=ro&_pragma=query_only(1)"}
		// SQLite enforces foreign keys only on a connection that asks: without it a
		// confirmed DELETE could leave rows pointing at nothing, and no cascade would run.
		if write {
			u.RawQuery = "mode=rw&_pragma=foreign_keys(1)"
		}
		return sql.Open("sqlite", u.String())
	}
	if c.Port < 1 || c.Port > 65535 {
		return nil, errors.New("invalid local port")
	}
	pass := ""
	if c.Secret == "ddev" {
		pass = "db"
	} else if c.Secret != "" {
		var err error
		pass, err = keyring.Get("herdr-db", c.Secret)
		if err != nil {
			return nil, errors.New("password missing from system keyring")
		}
	}
	addr := fmt.Sprintf("127.0.0.1:%d", c.Port)
	switch c.Engine {
	case "postgres":
		u := url.URL{Scheme: "postgres", Host: addr, User: url.UserPassword(c.User, pass), Path: "/" + c.Database, RawQuery: "sslmode=disable&connect_timeout=4"}
		if c.Machine != "" {
			// It covers the ssh login too, which gives up first and says why.
			u.RawQuery = "sslmode=disable&connect_timeout=10"
			return sql.OpenDB(postgres{c, u.String(), pass}), nil
		}
		return sql.Open("postgres", u.String())
	case "mysql", "mariadb":
		cfg := mysql.NewConfig()
		cfg.Net = "tcp"
		cfg.Addr = addr
		cfg.User = c.User
		cfg.Passwd = pass
		cfg.DBName = c.Database
		if c.Machine != "" {
			cfg.DialFunc = c.dialMySQL
		}
		driver, err := mysql.NewConnector(cfg)
		if err != nil {
			return nil, err
		}
		return sql.OpenDB(driver), nil
	}
	return nil, errors.New("unsupported database")
}

func grid(rows *sql.Rows, err error) (Result, error) {
	var r Result
	if err != nil {
		return r, err
	}
	defer rows.Close()
	r.Columns, err = rows.Columns()
	if err != nil {
		return r, err
	}
	r.Types = make([]string, len(r.Columns))
	if types, e := rows.ColumnTypes(); e == nil {
		for i, t := range types {
			if i < len(r.Types) {
				r.Types[i] = strings.ToUpper(t.DatabaseTypeName())
			}
		}
	}
	budget := 512 * 1024
	for rows.Next() {
		if len(r.Rows) == 100 {
			r.More = true
			break
		}
		values := make([]any, len(r.Columns))
		ptr := make([]any, len(values))
		for i := range values {
			ptr[i] = &values[i]
		}
		if err = rows.Scan(ptr...); err != nil {
			return r, err
		}
		for i, v := range values {
			if v == nil {
				continue
			}
			// An expression has no declared type in SQLite: name the value's storage class.
			if r.Types[i] == "" {
				switch v.(type) {
				case int64:
					r.Types[i] = "INTEGER"
				case float64:
					r.Types[i] = "REAL"
				}
			}
			s := fmt.Sprint(v)
			if b, ok := v.([]byte); ok {
				s = string(b)
			}
			budget -= len(s)
			if budget < 0 {
				return Result{}, errors.New("page exceeds 512 KiB, select fewer columns or rows")
			}
			values[i] = s
		}
		r.Rows = append(r.Rows, values)
	}
	return r, rows.Err()
}

// Saves or deletes one password in the OS keyring. DDEV's fixed login and
// connections without a password have no entry, so both are refused.
// A missing entry is fine for Forget. For an interrupted save, only an actual
// deletion proves that the keyring write has already landed.
func secret(q Request) (Result, error) {
	if q.Conn.Secret == "" || q.Conn.Secret == "ddev" {
		return Result{}, errors.New("invalid keyring entry")
	}
	if q.Action == "save" {
		return Result{}, keyring.Set("herdr-db", q.Conn.Secret, q.SQL)
	}
	err := keyring.Delete("herdr-db", q.Conn.Secret)
	if errors.Is(err, keyring.ErrNotFound) {
		return Result{}, nil
	}
	return Result{Deleted: err == nil}, err
}

// The mod marks each action on a connection with a Machine, so that a helper which does not
// know the field refuses the action and never asks this computer's port instead.
func answer(ctx context.Context, q Request) (Result, error) {
	q.Action = strings.TrimPrefix(q.Action, "machine:")
	if q.Action == "save" || q.Action == "forget" {
		return secret(q)
	}
	if q.Conn.Machine != "" {
		file, err := q.Host.known()
		if err != nil {
			return Result{}, fmt.Errorf("%s: %w", q.Conn.Machine, err)
		}
		defer os.Remove(file)
		q.Conn.target, q.Conn.hostKeys = q.Host.Target, file
	}
	defer watchTunnels(ctx)()
	return execute(ctx, q)
}

func main() {
	if len(os.Args) == 2 && os.Args[1] == "new" {
		d, err := os.MkdirTemp("", "herdr-db-")
		if err != nil {
			panic(err)
		}
		fmt.Print(filepath.Join(d, "request"))
		return
	}
	if len(os.Args) != 2 {
		fmt.Println("herdr-db expects a request file")
		return
	}
	p := os.Args[1]
	b, err := os.ReadFile(p)
	if err != nil || filepath.Base(p) != "request" || !strings.HasPrefix(filepath.Base(filepath.Dir(p)), "herdr-db-") {
		return
	}
	os.Remove(p)
	defer os.Remove(filepath.Dir(p))
	if _, err := os.Stat(p + ".cancel"); err == nil {
		os.Remove(p + ".cancel")
		json.NewEncoder(os.Stdout).Encode(Result{Error: "Cancelled"})
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	go func() {
		tick := time.NewTicker(150 * time.Millisecond)
		defer tick.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
				if _, err := os.Stat(p + ".cancel"); err == nil {
					os.Remove(p + ".cancel")
					cancel()
					return
				}
			}
		}
	}()
	var q Request
	var r Result
	if err = json.Unmarshal(b, &q); err == nil {
		r, err = answer(ctx, q)
	}
	if err != nil {
		r = Result{Error: err.Error()}
	}
	json.NewEncoder(os.Stdout).Encode(r)
}
