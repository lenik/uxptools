// Package main builds libxray as c-shared / c-archive for native uxp apps.
//
// C ABI (see xray.h):
//   xray_version / xray_last_error / xray_start / xray_stop / xray_running
package main

/*
#include <stdlib.h>
*/
import "C"

import (
	"fmt"
	"os"
	"sync"

	"github.com/xtls/xray-core/core"
	_ "github.com/xtls/xray-core/main/distro/all"
)

var (
	mu      sync.Mutex
	inst    *core.Instance
	lastErr string
)

//export xray_version
func xray_version() *C.char {
	return C.CString(core.Version())
}

//export xray_last_error
func xray_last_error() *C.char {
	mu.Lock()
	defer mu.Unlock()
	if lastErr == "" {
		return C.CString("")
	}
	return C.CString(lastErr)
}

//export xray_start
func xray_start(path *C.char) C.int {
	mu.Lock()
	defer mu.Unlock()
	lastErr = ""
	if inst != nil {
		lastErr = "already running"
		return 1
	}
	p := C.GoString(path)
	if _, err := os.Stat(p); err != nil {
		lastErr = err.Error()
		return 2
	}
	cfg, err := core.LoadConfig("json", p)
	if err != nil {
		lastErr = fmt.Sprintf("LoadConfig: %v", err)
		return 3
	}
	server, err := core.New(cfg)
	if err != nil {
		lastErr = fmt.Sprintf("New: %v", err)
		return 4
	}
	if err := server.Start(); err != nil {
		lastErr = fmt.Sprintf("Start: %v", err)
		return 5
	}
	inst = server
	return 0
}

//export xray_stop
func xray_stop() {
	mu.Lock()
	defer mu.Unlock()
	if inst != nil {
		_ = inst.Close()
		inst = nil
	}
	lastErr = ""
}

//export xray_running
func xray_running() C.int {
	mu.Lock()
	defer mu.Unlock()
	if inst != nil {
		return 1
	}
	return 0
}

func main() {}
