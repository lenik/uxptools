# port/xray-core — pin + build redistributable libxray (static/shared) for native apps
SHELL := /bin/bash
PORTSDIR := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
REPO_ROOT := $(abspath $(PORTSDIR)/../..)

XRAY_VERSION ?= v25.9.11
MOBILE := $(PORTSDIR)/mobile
WRKDIR ?= $(PORTSDIR)/work
SRC := $(WRKDIR)/Xray-core

ifeq ($(origin http_proxy),undefined)
  export http_proxy := http://localhost:8118
endif
ifeq ($(origin https_proxy),undefined)
  export https_proxy := $(http_proxy)
endif
export HTTP_PROXY ?= $(http_proxy)
export HTTPS_PROXY ?= $(https_proxy)
export GOPROXY ?= https://proxy.golang.org,direct

MKDIR_P ?= mkdir -p

.PHONY: help fetch sync-go android ios macos linux linux-test \
	install-android install-ios install-macos install-linux clean distclean

help:
	@echo "port/xray-core — libxray for native apps (Xray $(XRAY_VERSION))"
	@echo "  make -C port/xray-core fetch          # clone Xray-core → work/"
	@echo "  make -C port/xray-core linux          # → runtime/linux/lib/libxray.so"
	@echo "  make -C port/xray-core android        # → runtime/android/"
	@echo "  make -C port/xray-core ios            # → runtime/ios/"
	@echo "  make -C port/xray-core macos          # → runtime/macos/"
	@echo "  make -C port/xray-core linux-test     # smoke build under work/linux/"
	@echo "Android prefers .so (JNI); Apple prefers .a (c-archive)."

fetch: $(SRC)/go.mod

$(SRC)/go.mod:
	$(MKDIR_P) "$(WRKDIR)"
	@if [[ -d "$(SRC)/.git" ]]; then \
	  git -C "$(SRC)" fetch --depth 1 origin tag $(XRAY_VERSION) && \
	  git -C "$(SRC)" checkout $(XRAY_VERSION); \
	else \
	  git clone --depth 1 --branch $(XRAY_VERSION) \
	    https://github.com/XTLS/Xray-core.git "$(SRC)"; \
	fi

sync-go: fetch
	cd "$(MOBILE)" && go mod tidy
	@echo "pinned Xray-core $(XRAY_VERSION) via replace → work/Xray-core"

linux-test: sync-go
	$(MKDIR_P) "$(WRKDIR)/linux"
	cd "$(MOBILE)" && CGO_ENABLED=1 go build -buildmode=c-shared \
	  -o "$(WRKDIR)/linux/libxray.so" ./
	@test -f "$(WRKDIR)/linux/libxray.so"
	@echo "built $(WRKDIR)/linux/libxray.so"

linux: sync-go
	$(MKDIR_P) "$(REPO_ROOT)/runtime/linux/lib" "$(REPO_ROOT)/runtime/linux/include"
	cd "$(MOBILE)" && CGO_ENABLED=1 go build -buildmode=c-shared \
	  -o "$(REPO_ROOT)/runtime/linux/lib/libxray.so" ./
	install -m 0644 "$(MOBILE)/xray.h" "$(REPO_ROOT)/runtime/linux/include/xray.h"
	@echo "installed $(REPO_ROOT)/runtime/linux/lib/libxray.so"

android: sync-go
	@$(PORTSDIR)/scripts/build-android.sh "$(REPO_ROOT)/runtime/android" "$(XRAY_VERSION)"

ios: sync-go
	@$(PORTSDIR)/scripts/build-apple.sh ios "$(REPO_ROOT)/runtime/ios" "$(XRAY_VERSION)"

macos: sync-go
	@$(PORTSDIR)/scripts/build-apple.sh macos "$(REPO_ROOT)/runtime/macos" "$(XRAY_VERSION)"

install-android: android
install-ios: ios
install-macos: macos
install-linux: linux

clean:
	rm -rf "$(WRKDIR)/linux"

distclean: clean
	rm -rf "$(WRKDIR)"
