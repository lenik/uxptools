// uxp-svc: tiny Windows SCM host that runs one child process (sslocal/xray/python).
//
// ImagePath example:
//
//	"C:\Program Files\uxptools\win32\uxp-svc.exe" -name uxptools-uxplocal-1-t01 -config C:\...\t01.json
//
// Config JSON:
//
//	{"exe":"...","args":["-c","..."],"workdir":"...","stdout":"...","stderr":"...","path_prepend":"..."}
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"golang.org/x/sys/windows/svc"
	"golang.org/x/sys/windows/svc/debug"
	"golang.org/x/sys/windows/svc/eventlog"
)

type config struct {
	Exe         string   `json:"exe"`
	Args        []string `json:"args"`
	WorkDir     string   `json:"workdir"`
	Stdout      string   `json:"stdout"`
	Stderr      string   `json:"stderr"`
	PathPrepend string   `json:"path_prepend"`
}

func loadConfig(path string) (*config, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	// PowerShell Set-Content -Encoding utf8 writes a BOM; strip it.
	if len(b) >= 3 && b[0] == 0xef && b[1] == 0xbb && b[2] == 0xbf {
		b = b[3:]
	}
	var c config
	if err := json.Unmarshal(b, &c); err != nil {
		return nil, err
	}
	if c.Exe == "" {
		return nil, fmt.Errorf("config %s: missing exe", path)
	}
	return &c, nil
}

type runner struct {
	name string
	cfg  *config
	log  debug.Log

	mu   sync.Mutex
	cmd  *exec.Cmd
	done chan struct{}
}

func buildEnv(pathPrepend string) []string {
	path := os.Getenv("PATH")
	if pathPrepend != "" {
		path = pathPrepend + ";" + path
	}
	out := make([]string, 0, 32)
	for _, e := range os.Environ() {
		u := strings.ToUpper(e)
		if strings.HasPrefix(u, "PATH=") {
			continue
		}
		out = append(out, e)
	}
	return append(out, "PATH="+path)
}

func (r *runner) startChild() error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.cmd != nil && r.cmd.Process != nil {
		return nil
	}
	cmd := exec.Command(r.cfg.Exe, r.cfg.Args...)
	if r.cfg.WorkDir != "" {
		cmd.Dir = r.cfg.WorkDir
	}
	cmd.Env = buildEnv(r.cfg.PathPrepend)

	var stdoutFile, stderrFile *os.File
	if r.cfg.Stdout != "" {
		_ = os.MkdirAll(filepath.Dir(r.cfg.Stdout), 0o755)
		f, err := os.OpenFile(r.cfg.Stdout, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
		if err != nil {
			return err
		}
		stdoutFile = f
		cmd.Stdout = f
	}
	if r.cfg.Stderr != "" {
		_ = os.MkdirAll(filepath.Dir(r.cfg.Stderr), 0o755)
		f, err := os.OpenFile(r.cfg.Stderr, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o644)
		if err != nil {
			if stdoutFile != nil {
				_ = stdoutFile.Close()
			}
			return err
		}
		stderrFile = f
		cmd.Stderr = f
	} else if cmd.Stdout != nil {
		cmd.Stderr = cmd.Stdout
	}

	if err := cmd.Start(); err != nil {
		if stdoutFile != nil {
			_ = stdoutFile.Close()
		}
		if stderrFile != nil {
			_ = stderrFile.Close()
		}
		return err
	}
	r.cmd = cmd
	r.done = make(chan struct{})
	go func() {
		_ = cmd.Wait()
		if stdoutFile != nil {
			_ = stdoutFile.Close()
		}
		if stderrFile != nil && stderrFile != stdoutFile {
			_ = stderrFile.Close()
		}
		close(r.done)
	}()
	_ = r.log.Info(1, fmt.Sprintf("%s started pid=%d exe=%s", r.name, cmd.Process.Pid, r.cfg.Exe))
	return nil
}

func (r *runner) stopChild() {
	r.mu.Lock()
	cmd := r.cmd
	done := r.done
	r.cmd = nil
	r.mu.Unlock()
	if cmd == nil || cmd.Process == nil {
		return
	}
	_ = r.log.Info(1, fmt.Sprintf("%s stopping pid=%d", r.name, cmd.Process.Pid))
	_ = cmd.Process.Kill()
	if done != nil {
		select {
		case <-done:
		case <-time.After(8 * time.Second):
		}
	}
}

func (r *runner) Execute(args []string, req <-chan svc.ChangeRequest, changes chan<- svc.Status) (ssec bool, errno uint32) {
	const accepts = svc.AcceptStop | svc.AcceptShutdown
	changes <- svc.Status{State: svc.StartPending}
	if err := r.startChild(); err != nil {
		_ = r.log.Error(1, err.Error())
		return false, 1
	}
	changes <- svc.Status{State: svc.Running, Accepts: accepts}

	for {
		select {
		case <-r.done:
			changes <- svc.Status{State: svc.StopPending}
			r.stopChild()
			changes <- svc.Status{State: svc.Stopped}
			return false, 0
		case c := <-req:
			switch c.Cmd {
			case svc.Interrogate:
				changes <- c.CurrentStatus
			case svc.Stop, svc.Shutdown:
				changes <- svc.Status{State: svc.StopPending}
				r.stopChild()
				changes <- svc.Status{State: svc.Stopped}
				return false, 0
			default:
				_ = r.log.Error(1, fmt.Sprintf("unexpected control %d", c.Cmd))
			}
		}
	}
}

func main() {
	name := flag.String("name", "", "Windows service name (required under SCM)")
	cfgPath := flag.String("config", "", "path to JSON config")
	debugFlag := flag.Bool("debug", false, "run child in console (not as service)")
	flag.Parse()
	if *cfgPath == "" {
		fmt.Fprintln(os.Stderr, "usage: uxp-svc -name NAME -config path.json [-debug]")
		os.Exit(2)
	}
	cfg, err := loadConfig(*cfgPath)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	svcName := *name
	if svcName == "" {
		svcName = "uxp-svc"
	}

	r := &runner{name: svcName, cfg: cfg}

	if *debugFlag {
		elog := debug.New(svcName)
		defer elog.Close()
		r.log = elog
		if err := r.startChild(); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		<-r.done
		return
	}

	isService, err := svc.IsWindowsService()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if !isService {
		fmt.Fprintln(os.Stderr, "not running as a Windows service; use -debug to run in console")
		os.Exit(2)
	}

	var elog debug.Log
	el, err := eventlog.Open(svcName)
	if err != nil {
		elog = debug.New(svcName)
	} else {
		elog = el
	}
	defer elog.Close()
	r.log = elog
	if err := svc.Run(svcName, r); err != nil {
		_ = elog.Error(1, err.Error())
		os.Exit(1)
	}
}
