//go:build !windows

package main

import (
	"errors"
	"fmt"
	"os"
	"syscall"
)

// A file's identity, its device and inode: the same while its contents change,
// another once a different file takes its path.
func fileID(path string) (string, error) {
	fi, err := os.Stat(path)
	if err != nil {
		return "", err
	}
	st, ok := fi.Sys().(*syscall.Stat_t)
	if !ok {
		return "", errors.New("cannot tell which file this is")
	}
	return fmt.Sprintf("%d:%d", st.Dev, st.Ino), nil
}
