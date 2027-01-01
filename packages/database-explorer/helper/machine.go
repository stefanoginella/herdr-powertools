package main

import (
	"bufio"
	"bytes"
	"context"
	"database/sql/driver"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/lib/pq"
)

// A connection to a port on another machine's own 127.0.0.1, through the ssh of the
// person's configuration. The password and the SQL stay out of process arguments there.
// The driver has one end of a net.Pipe: unlike an os.Pipe it has deadlines on Windows too.
type tunnel struct {
	net.Conn
	ssh     *os.Process
	reader  *bufio.Reader
	machine string
	said    bytes.Buffer
	ended   chan struct{}
}

// Every tunnel of the request that this process answers.
var tunnels struct {
	sync.Mutex
	opened []*tunnel
}

// No ssh may outlive the request. It ends by itself once the server closes the connection, but
// a server that hangs, or goes on with a cancelled statement, does not close it.
func endTunnels() {
	tunnels.Lock()
	defer tunnels.Unlock()
	limit, stop := context.WithTimeout(context.Background(), time.Second)
	defer stop()
	for _, t := range tunnels.opened {
		select {
		case <-t.ended:
		case <-limit.Done():
			t.ssh.Kill()
		}
	}
	tunnels.opened = nil
}

// A driver waits without end for a server that says nothing more. Herdr stops the helper 5
// seconds after its timeout, and its ssh would stay. The first 2 are for the driver, which
// cancels the statement through one more ssh.
func watchTunnels(ctx context.Context) (end func()) {
	done := make(chan struct{})
	context.AfterFunc(ctx, func() {
		select {
		case <-done:
		case <-time.After(2 * time.Second):
			endTunnels()
		}
	})
	return func() {
		close(done)
		endTunnels()
	}
}

// The name that ssh looks up in the file of known(), and uses when it refuses a host key.
const hostAlias = "herdr-db-machine"

// The type and the key in a public key file. A line that starts with a marker, such as
// @cert-authority, or with a pattern of hosts would make ssh trust more than that key.
var hostKey = regexp.MustCompile(`(?m)^((?:ssh|ecdsa|sk)-[a-z0-9@.-]+) ([A-Za-z0-9+/]+=*)(?:\s|$)`)

// Writes the machine's host keys to a file of their own in the form of known_hosts. The caller
// removes it.
func (h Host) known() (string, error) {
	keys := hostKey.FindAllStringSubmatch(h.Keys, -1)
	if h.Target == "" || len(keys) == 0 {
		return "", errors.New("Herdr gave no address or no SSH host key for this machine")
	}
	var lines strings.Builder
	for _, key := range keys {
		fmt.Fprintln(&lines, hostAlias, key[1], key[2])
	}
	file, err := os.CreateTemp("", "herdr-db-hosts-")
	if err != nil {
		return "", err
	}
	_, err = file.WriteString(lines.String())
	if err = errors.Join(err, file.Close()); err != nil {
		os.Remove(file.Name())
		return "", err
	}
	return file.Name(), nil
}

func dialMachine(c Connection) (*tunnel, error) {
	known := `KnownHostsFile="` + filepath.ToSlash(c.hostKeys) + `"`
	args := []string{}
	for _, option := range []string{
		"BatchMode=yes", "ConnectTimeout=8",
		// A quiet configuration would hide why ssh refused.
		"LogLevel=INFO",
		// ssh checks no host key when it reuses a connection that is already open.
		"ControlPath=none",
		"StrictHostKeyChecking=yes", "HostKeyAlias=" + hostAlias, "User" + known, "Global" + known,
		// Each of these can accept or learn a key that is not in the file.
		"KnownHostsCommand=none", "VerifyHostKeyDNS=no", "NoHostAuthenticationForLocalhost=no", "UpdateHostKeys=no",
	} {
		args = append(args, "-o", option)
	}
	cmd := exec.Command("ssh", append(args, "-W", fmt.Sprintf("127.0.0.1:%d", c.Port), "--", c.target)...)
	near, far := net.Pipe()
	t := &tunnel{Conn: near, reader: bufio.NewReader(near), machine: c.Machine, ended: make(chan struct{})}
	in, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	out, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	cmd.Stderr = &t.said
	cmd.WaitDelay = time.Second
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	t.ssh = cmd.Process
	tunnels.Lock()
	tunnels.opened = append(tunnels.opened, t)
	tunnels.Unlock()
	go func() {
		io.Copy(in, far)
		in.Close()
	}()
	go func() {
		io.Copy(far, out)
		// ssh can wait for the end of its input after the server has closed the connection.
		in.Close()
		cmd.Wait()
		close(t.ended)
		far.Close()
	}()
	return t, nil
}

// What ssh said, in place of the closed pipe that a refused login or port leaves.
func (t *tunnel) reason(err error) error {
	if err != io.EOF && err != io.ErrClosedPipe {
		return err
	}
	select {
	case <-t.ended:
	default:
		return err
	}
	said := t.said.String()
	// Not for a jump host on the way, whose key ssh refuses under its own name.
	if strings.Contains(said, hostAlias) {
		return fmt.Errorf("another machine answered in place of “%s”: its SSH host key is none of those that Herdr read there, so no password or SQL was sent", t.machine)
	}
	lines := strings.FieldsFunc(said, func(r rune) bool { return r == '\r' || r == '\n' })
	if len(lines) == 0 {
		return err
	}
	return fmt.Errorf("%s: %s", t.machine, strings.Join(lines, ", "))
}

func (t *tunnel) Read(p []byte) (int, error) {
	n, err := t.reader.Read(p)
	return n, t.reason(err)
}

func (t *tunnel) Write(p []byte) (int, error) {
	n, err := t.Conn.Write(p)
	return n, t.reason(err)
}

type dialer func() (net.Conn, error)

func (d dialer) Dial(_, _ string) (net.Conn, error)                         { return d() }
func (d dialer) DialTimeout(_, _ string, _ time.Duration) (net.Conn, error) { return d() }

// PostgreSQL on another machine. Its driver looks at the context only while it dials, so a
// login to a server that hangs would go on after Cancel.
type postgres struct {
	Connection
	dsn, password string
}

func (p postgres) Driver() driver.Driver { return &pq.Driver{} }

func (p postgres) Connect(ctx context.Context) (driver.Conn, error) {
	cfg, err := pq.NewConfig(p.dsn)
	if err != nil {
		return nil, err
	}
	// Without a password the driver takes the one that PGPASSWORD or the password file has for
	// 127.0.0.1, and that is this computer's. An empty Passfile means ~/.pgpass, and no file
	// can have this name.
	cfg.Password, cfg.Passfile = p.password, "\x00"
	connector, err := pq.NewConnectorConfig(cfg)
	if err != nil {
		return nil, err
	}
	login, stop := ctx, func() bool { return true }
	connector.Dialer(dialer(func() (net.Conn, error) {
		t, err := dialMachine(p.Connection)
		if err != nil {
			return nil, err
		}
		if login != nil {
			stop = context.AfterFunc(login, func() { t.Close() })
		}
		return t, nil
	}))
	conn, err := connector.Connect(ctx)
	if !stop() {
		if err == nil {
			conn.Close()
		}
		return nil, ctx.Err()
	}
	// The driver dials again to cancel, when the request is already cancelled. It does so for a
	// statement and its transaction at the same time.
	login = nil
	return conn, err
}

// MySQL's driver hides why a connection ended behind "bad connection". Its server speaks
// first, so a failure of ssh shows here, before the driver takes over.
func (c Connection) dialMySQL(ctx context.Context, _, _ string) (net.Conn, error) {
	t, err := dialMachine(c)
	if err != nil {
		return nil, err
	}
	stop := context.AfterFunc(ctx, func() { t.Close() })
	_, err = t.reader.Peek(1)
	if !stop() {
		return nil, ctx.Err()
	}
	if err != nil {
		err = t.reason(err)
		t.Close()
		return nil, err
	}
	return t, nil
}
