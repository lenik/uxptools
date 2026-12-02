# Cross-compile uxp-svc.exe (Windows service host for per-tier children).
SHELL := /bin/bash
HERE := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
OUT ?= $(HERE)/../uxp-svc.exe

.PHONY: exe clean

exe:
	cd "$(HERE)" && GOOS=windows GOARCH=amd64 go build -ldflags="-s -w" -o "$(OUT)" .

clean:
	rm -f "$(OUT)"
