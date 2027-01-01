package main

import (
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// This test binary, linked as "ssh" on PATH, stands in for the ssh client.
func TestMain(m *testing.M) {
	if strings.TrimSuffix(filepath.Base(os.Args[0]), ".exe") == "ssh" {
		os.Exit(standInSSH())
	}
	os.Exit(m.Run())
}

func standInSSH() int {
	if err := os.WriteFile(os.Getenv("SSH_TEST_ARGS"), []byte(strings.Join(os.Args[1:], "\n")), 0o600); err != nil {
		panic(err)
	}
	if said := os.Getenv("SSH_TEST_SAYS"); said != "" {
		fmt.Fprint(os.Stderr, said)
		return 255
	}
	// Like the client, it looks for the key of the machine that answers under the alias, and
	// opens nothing without it.
	options := map[string]string{}
	for _, arg := range os.Args[1:] {
		if name, value, ok := strings.Cut(arg, "="); ok {
			options[name] = strings.Trim(value, `"`)
		}
	}
	known, err := os.ReadFile(options["UserKnownHostsFile"])
	if err != nil {
		panic(err)
	}
	if !slices.Contains(strings.Split(string(known), "\n"), options["HostKeyAlias"]+" "+os.Getenv("SSH_TEST_HOST_KEY")) {
		fmt.Fprintf(os.Stderr, "@    WARNING: REMOTE HOST IDENTIFICATION HAS CHANGED!     @\r\nHost key for %s has changed and you have requested strict checking.\r\nHost key verification failed.\r\n", options["HostKeyAlias"])
		return 255
	}
	conn, err := net.Dial("tcp", os.Getenv("SSH_TEST_SERVER"))
	if err != nil {
		panic(err)
	}
	input := make(chan struct{})
	go func() {
		io.Copy(conn, os.Stdin)
		close(input)
	}()
	io.Copy(os.Stdout, conn)
	os.Stdout.Close()
	// The real client also waits for the end of its input here.
	<-input
	return 255
}

func listen(t *testing.T, serve func(net.Conn)) (string, int) {
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.Close() })
	go func() {
		for {
			conn, err := l.Accept()
			if err != nil {
				return
			}
			go func() {
				serve(conn)
				conn.Close()
			}()
		}
	}()
	return l.Addr().String(), l.Addr().(*net.TCPAddr).Port
}

// Each server refuses the login with its own name, so an answer proves the whole way there and back.
var refusals = map[string]func(net.Conn){
	"postgres": func(conn net.Conn) {
		size := make([]byte, 4)
		if _, err := io.ReadFull(conn, size); err != nil {
			return
		}
		io.CopyN(io.Discard, conn, int64(binary.BigEndian.Uint32(size))-4)
		body := "SFATAL\x00C28000\x00Mthis is the server on the other machine\x00\x00"
		conn.Write(append(binary.BigEndian.AppendUint32([]byte("E"), uint32(len(body)+4)), body...))
	},
	"mysql": func(conn net.Conn) {
		body := "\xff\x10\x04this is the server on the other machine"
		conn.Write(append([]byte{byte(len(body)), 0, 0, 0}, body...))
	},
}

// The machine that answers the stand-in, as Herdr knows it.
var there = Host{Target: "ssh://alice@192.0.2.7:2222", Keys: "ssh-rsa AAAAother root@server-1\nssh-ed25519 AAAAright root@server-1\n"}

// Puts the stand-in on PATH and returns the file with the arguments it got.
func useStandInSSH(t *testing.T) string {
	self, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	name, link := "ssh", os.Symlink
	if runtime.GOOS == "windows" {
		// A symbolic link needs a privilege there.
		name, link = "ssh.exe", os.Link
	}
	if err := link(self, filepath.Join(dir, name)); err != nil {
		t.Fatal(err)
	}
	args := filepath.Join(dir, "args")
	t.Setenv("PATH", dir)
	t.Setenv("SSH_TEST_ARGS", args)
	t.Setenv("SSH_TEST_HOST_KEY", "ssh-ed25519 AAAAright")
	return args
}

func TestOtherMachine(t *testing.T) {
	args := useStandInSSH(t)
	for engine, refuse := range refusals {
		_, port := listen(t, func(net.Conn) { t.Errorf("%s: connected to this computer's port", engine) })
		ask := func() string {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			_, err := answer(ctx, Request{Action: "machine:tables", Host: there, Conn: Connection{Engine: engine, Database: "books", User: "alice", Port: port, Machine: "server-1"}})
			if err == nil {
				t.Fatalf("%s: no error", engine)
			}
			return err.Error()
		}

		server, _ := listen(t, refuse)
		t.Setenv("SSH_TEST_SERVER", server)
		t.Setenv("SSH_TEST_SAYS", "")
		if got := ask(); !strings.Contains(got, "this is the server on the other machine") {
			t.Errorf("%s: %s", engine, got)
		}
		b, err := os.ReadFile(args)
		if err != nil {
			t.Fatal(err)
		}
		got := strings.Split(string(b), "\n")
		if want := []string{"-W", fmt.Sprintf("127.0.0.1:%d", port), "--", there.Target}; !slices.Equal(got[len(got)-4:], want) {
			t.Errorf("%s: ssh got %q", engine, got)
		}
		// Without one of the last five, a person's own configuration can let another host key pass.
		for _, option := range []string{"BatchMode=yes", "ControlPath=none", "StrictHostKeyChecking=yes", "KnownHostsCommand=none", "VerifyHostKeyDNS=no", "NoHostAuthenticationForLocalhost=no"} {
			if !slices.Contains(got, option) {
				t.Errorf("%s: ssh got no %s", engine, option)
			}
		}

		t.Setenv("SSH_TEST_SAYS", "channel 0: open failed: connect failed: Connection refused\r\nstdio forwarding failed\r\n")
		if got := ask(); !strings.Contains(got, "server-1") || !strings.Contains(got, "Connection refused, stdio forwarding failed") {
			t.Errorf("%s: %s", engine, got)
		}
	}
}

// The machine that answers has none of the host keys that Herdr read. The database behind it
// must see nothing, and the person must read why.
func TestOtherHostKey(t *testing.T) {
	args := useStandInSSH(t)
	t.Setenv("SSH_TEST_HOST_KEY", "ssh-ed25519 AAAAwrong")
	temp := t.TempDir()
	t.Setenv("TMPDIR", temp)
	t.Setenv("TMP", temp)
	for engine := range refusals {
		server, port := listen(t, func(net.Conn) { t.Errorf("%s: connected to the other machine's port", engine) })
		t.Setenv("SSH_TEST_SERVER", server)
		for _, c := range []struct {
			host Host
			want string
			ran  bool
		}{
			{there, "another machine answered in place of “server-1”", true},
			// What the machine sends must not make ssh trust a key for more than its own name.
			{Host{there.Target, there.Keys + "@cert-authority * ssh-ed25519 AAAAwrong\n* ssh-ed25519 AAAAwrong\n"}, "another machine answered in place of “server-1”", true},
			{Host{there.Target, "* ssh-ed25519 AAAAwrong\n"}, "no SSH host key", false},
			{Host{"", there.Keys}, "no address", false},
			{Host{}, "no address", false},
		} {
			os.Remove(args)
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			_, err := answer(ctx, Request{Action: "machine:run", SQL: "SELECT 1", Host: c.host, Conn: Connection{Engine: engine, Database: "books", User: "alice", Port: port, Machine: "server-1", Secret: "ddev"}})
			cancel()
			if err == nil || !strings.Contains(err.Error(), c.want) || strings.Contains(err.Error(), "WARNING") {
				t.Errorf("%s, %+v: %v", engine, c.host, err)
			}
			if _, err := os.Stat(args); (err == nil) != c.ran {
				t.Errorf("%s, %+v: ssh ran: %v", engine, c.host, err == nil)
			}
		}
		// A jump host on the way has a name of its own, and what ssh says of it stays.
		t.Setenv("SSH_TEST_SAYS", "No ED25519 host key is known for jump.example.com and you have requested strict checking.\r\nHost key verification failed.\r\n")
		_, err := answer(context.Background(), Request{Action: "machine:tables", Host: there, Conn: Connection{Engine: engine, Database: "books", User: "alice", Port: port, Machine: "server-1"}})
		if err == nil || !strings.Contains(err.Error(), "jump.example.com") {
			t.Errorf("%s: %v", engine, err)
		}
		t.Setenv("SSH_TEST_SAYS", "")
	}
	if left, err := os.ReadDir(temp); err != nil || len(left) > 0 {
		t.Errorf("files left: %v, %v", left, err)
	}
}

// A review and its Execute are two requests, each with a file of host keys of its own.
func TestReviewCountsForOneMachine(t *testing.T) {
	review := Request{SQL: "DELETE FROM books", Conn: Connection{Engine: "postgres", Machine: "server-1", MachineID: "core-a", hostKeys: "first"}}
	apply, other := review, review
	apply.Conn.hostKeys = "second"
	other.Conn.MachineID = "core-b"
	token := func(q Request) string { return tokens(q, []string{"database"})[0] }
	if token(apply) != token(review) {
		t.Error("the review does not count for its own machine")
	}
	if token(other) == token(review) {
		t.Error("the review counts for another machine of the same name")
	}
}

// ssh keeps waiting for input after the server has closed the connection.
func TestOtherMachineCloses(t *testing.T) {
	useStandInSSH(t)
	server, _ := listen(t, func(net.Conn) {})
	t.Setenv("SSH_TEST_SERVER", server)
	hostKeys, err := there.known()
	if err != nil {
		t.Fatal(err)
	}
	defer os.Remove(hostKeys)
	conn, err := dialMachine(Connection{Machine: "server-1", Port: 1, target: there.Target, hostKeys: hostKeys})
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if _, err := conn.Read(make([]byte, 1)); err != io.EOF {
		t.Fatalf("got %v", err)
	}
	select {
	case <-conn.ended:
	case <-time.After(time.Second):
		t.Fatal("ssh is still running")
	}
}

// The server takes the connection and never answers, and ssh waits for it.
func TestCancelDuringLogin(t *testing.T) {
	useStandInSSH(t)
	for engine := range refusals {
		reached, gone := make(chan struct{}), make(chan struct{})
		server, port := listen(t, func(conn net.Conn) {
			close(reached)
			io.Copy(io.Discard, conn)
			close(gone)
		})
		t.Setenv("SSH_TEST_SERVER", server)
		ctx, cancel := context.WithCancel(context.Background())
		go func() {
			<-reached
			cancel()
		}()
		start := time.Now()
		_, err := answer(ctx, Request{Action: "machine:tables", Host: there, Conn: Connection{Engine: engine, Database: "books", User: "alice", Port: port, Machine: "server-1"}})
		if took := time.Since(start); !errors.Is(err, context.Canceled) || took > 4*time.Second {
			t.Errorf("%s: %v after %v", engine, err, took)
		}
		select {
		case <-gone:
		case <-time.After(time.Second):
			t.Errorf("%s: ssh is still running", engine)
		}
	}
}

// PostgreSQL answers the login and some statements, then says nothing more. It leaves the
// driver's requests to cancel open too.
func TestCancelSilentServer(t *testing.T) {
	useStandInSSH(t)
	for answered := range 2 {
		var open, cancels atomic.Int32
		silent := make(chan struct{})
		server, port := listen(t, func(conn net.Conn) {
			open.Add(1)
			defer open.Add(-1)
			defer io.Copy(io.Discard, conn)
			header := make([]byte, 8)
			if _, err := io.ReadFull(conn, header); err != nil {
				return
			}
			if binary.BigEndian.Uint32(header[4:]) == 1234<<16|5678 {
				cancels.Add(1)
				return
			}
			io.CopyN(io.Discard, conn, int64(binary.BigEndian.Uint32(header))-8)
			conn.Write([]byte("R\x00\x00\x00\x08\x00\x00\x00\x00Z\x00\x00\x00\x05I"))
			for range answered {
				if _, err := io.ReadFull(conn, header[:5]); err != nil {
					return
				}
				io.CopyN(io.Discard, conn, int64(binary.BigEndian.Uint32(header[1:]))-4)
				conn.Write([]byte("C\x00\x00\x00\x0aBEGIN\x00Z\x00\x00\x00\x05T"))
			}
			if _, err := io.ReadFull(conn, header[:1]); err == nil {
				close(silent)
			}
		})
		t.Setenv("SSH_TEST_SERVER", server)
		ctx, cancel := context.WithCancel(context.Background())
		go func() {
			<-silent
			cancel()
		}()
		done := make(chan error, 1)
		go func() {
			_, err := answer(ctx, Request{Action: "machine:tables", Host: there, Conn: Connection{Engine: "postgres", Database: "books", User: "alice", Port: port, Machine: "server-1"}})
			done <- err
		}()
		select {
		case err := <-done:
			if err == nil {
				t.Errorf("%d answered: no error", answered)
			}
			// The driver sends none while it waits for BEGIN.
			if answered > 0 && cancels.Load() == 0 {
				t.Errorf("%d answered: the server got no request to cancel", answered)
			}
		// Herdr stops the helper 5 seconds after its timeout.
		case <-time.After(4 * time.Second):
			t.Fatalf("%d answered: still waiting", answered)
		}
		for wait := time.Now().Add(time.Second); open.Load() > 0; time.Sleep(10 * time.Millisecond) {
			if time.Now().After(wait) {
				t.Fatalf("%d answered: %d ssh still running", answered, open.Load())
			}
		}
	}
}

// The driver looks up a missing password for 127.0.0.1, which is another machine here.
func TestPasswordsOfThisComputer(t *testing.T) {
	useStandInSSH(t)
	got := make(chan string, 1)
	server, port := listen(t, func(conn net.Conn) {
		header := make([]byte, 5)
		if _, err := io.ReadFull(conn, header[:4]); err != nil {
			return
		}
		io.CopyN(io.Discard, conn, int64(binary.BigEndian.Uint32(header))-4)
		conn.Write([]byte("R\x00\x00\x00\x08\x00\x00\x00\x03"))
		if _, err := io.ReadFull(conn, header); err != nil {
			return
		}
		password := make([]byte, binary.BigEndian.Uint32(header[1:])-4)
		io.ReadFull(conn, password)
		got <- strings.TrimSuffix(string(password), "\x00")
	})
	t.Setenv("SSH_TEST_SERVER", server)
	file := filepath.Join(t.TempDir(), "pgpass")
	if err := os.WriteFile(file, []byte("127.0.0.1:*:*:*:of this computer\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	// The driver prefers PGPASSWORD to the file, also when it comes from the developer's shell.
	t.Setenv("PGPASSWORD", "")
	for _, source := range []struct{ name, value string }{{"PGPASSFILE", file}, {"PGPASSWORD", "of this computer"}} {
		t.Run(source.name, func(t *testing.T) {
			t.Setenv(source.name, source.value)
			for _, c := range []struct{ machine, secret, want string }{
				{"", "", "of this computer"},
				{"server-1", "", ""},
				{"server-1", "ddev", "db"},
			} {
				ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
				answer(ctx, Request{Action: "tables", Host: there, Conn: Connection{Engine: "postgres", Database: "books", User: "alice", Port: port, Machine: c.machine, Secret: c.secret}})
				cancel()
				select {
				case password := <-got:
					if password != c.want {
						t.Errorf("machine %q, entry %q: the server got %q", c.machine, c.secret, password)
					}
				default:
					t.Errorf("machine %q, entry %q: the server got no password", c.machine, c.secret)
				}
			}
		})
	}
}
