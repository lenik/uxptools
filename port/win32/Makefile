# port/win32 — Windows deps → runtime/win32 + packages/ + setup.msi
SHELL := /bin/bash
PORTSDIR := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
REPO_ROOT := $(abspath $(PORTSDIR)/../..)
PREFIX ?= $(REPO_ROOT)/runtime/win32
RUNTIME ?= $(PREFIX)
PKG := $(PORTSDIR)/packages
ISCC ?= $(shell command -v ISCC 2>/dev/null || command -v iscc 2>/dev/null || true)
WIXL ?= $(shell command -v wixl 2>/dev/null || true)
WINE ?= wine
MKDIR_P ?= mkdir -p

PORTS := xray ss-v2ray-plugin shadowsocks-rust proxy-router split-proxy split-dns split-data make

.PHONY: all fetch install clean distclean $(PORTS) help \
	packages package setup setup-msi packaging-clean

help:
	@echo "port/win32 — Windows deps + installer"
	@echo "  make -C port/win32 install          → \$$PREFIX (default: runtime/win32)"
	@echo "  make -C port/win32 packages         → packages/ (flat bins + scripts)"
	@echo "  make -C port/win32 setup-msi        → setup.msi (needs wixl)"
	@echo "  make -C port/win32 setup            → setup.exe (needs ISCC)"
	@echo "  components: $(PORTS)"
	@echo "Install: run setup.msi with packages/ (+ optional uxp-web/) beside it"
	@echo "  → C:\\Program Files\\uxptools\\{runtime,win32,uxp-web\\} + System32\\make.exe"

all: install

fetch install:
	@for p in $(PORTS); do \
	  $(MAKE) -C "$(PORTSDIR)/$$p" $@ PREFIX="$(PREFIX)" || exit $$?; \
	done

distclean: packaging-clean
	@for p in $(PORTS); do \
	  $(MAKE) -C "$(PORTSDIR)/$$p" distclean PREFIX="$(PREFIX)" || exit $$?; \
	done

clean: packaging-clean
	@for p in $(PORTS); do \
	  $(MAKE) -C "$(PORTSDIR)/$$p" clean PREFIX="$(PREFIX)" || exit $$?; \
	done

$(PORTS):
	$(MAKE) -C "$(PORTSDIR)/$@" install PREFIX="$(PREFIX)"

# --- packaging (former template/uxplocal/win32) ---

package: packages

packages:
	@test -d "$(RUNTIME)/bin" || $(MAKE) -C "$(PORTSDIR)" install PREFIX="$(RUNTIME)"
	@test -f "$(RUNTIME)/make/make.exe" || $(MAKE) -C "$(PORTSDIR)/make" install PREFIX="$(RUNTIME)"
	$(MKDIR_P) "$(PKG)"
	find "$(PKG)" -maxdepth 1 -type f \( -iname '*.exe' -o -iname '*.dll' \) -delete
	rm -rf "$(PKG)/proxy-router" "$(PKG)/split-proxy" "$(PKG)/split-dns" "$(PKG)/split-data"
	cp -a "$(RUNTIME)/bin/"*.exe "$(PKG)/"
	cp -a "$(RUNTIME)/make/make.exe" "$(PKG)/"
	@if [[ ! -f "$(PORTSDIR)/uxp-svc.exe" ]]; then \
	  $(MAKE) -C "$(PORTSDIR)/svcwrap" exe; \
	fi
	cp -f "$(PORTSDIR)/uxp-svc.exe" "$(PKG)/uxp-svc.exe"
	cp -f "$(PORTSDIR)/install-service.ps1" "$(PKG)/install-service.ps1"
	cp -f "$(PORTSDIR)/remove-service.ps1" "$(PKG)/remove-service.ps1"
	cp -f "$(PORTSDIR)/supervisor.ps1" "$(PKG)/supervisor.ps1"
	@shopt -s nullglob; dlls=("$(RUNTIME)/make/"*.dll); \
	  (($${#dlls[@]})) && cp -a "$${dlls[@]}" "$(PKG)/" || true
	cp -a "$(RUNTIME)/lib/proxy-router" "$(PKG)/"
	@for d in split-proxy split-dns split-data; do \
	  if [[ -d "$(RUNTIME)/lib/$$d" ]]; then cp -a "$(RUNTIME)/lib/$$d" "$(PKG)/"; fi; \
	done
	@test -f "$(PKG)/install-payload.ps1"
	@test -f "$(PKG)/make.exe"
	@test -f "$(PKG)/sslocal.exe" -o -f "$(PKG)/ss-local.exe"
	@echo "packages staged → $(PKG) (flat)"

setup: packages
	@$(MKDIR_P) "$(PORTSDIR)/out"
	@if [[ -n "$(ISCC)" ]]; then \
	  "$(ISCC)" /DMyAppVersion=1.1.4 "$(PORTSDIR)/setup.iss"; \
	elif command -v wine >/dev/null 2>&1 && [[ -n "$$INNOSETUP_DIR" ]]; then \
	  $(WINE) "$$INNOSETUP_DIR/ISCC.exe" /DMyAppVersion=1.1.4 "$(PORTSDIR)/setup.iss"; \
	else \
	  echo "ISCC not found — packages/ ready; build setup.iss on Windows with Inno Setup"; \
	  exit 0; \
	fi
	@if [[ -f "$(PORTSDIR)/out/setup.exe" ]]; then \
	  cp -f "$(PORTSDIR)/out/setup.exe" "$(PORTSDIR)/setup.exe"; \
	  echo "built $(PORTSDIR)/setup.exe"; \
	fi

setup-msi: packages
	@$(MKDIR_P) "$(PORTSDIR)/out"
	@if [[ -n "$(WIXL)" ]]; then \
	  (cd "$(PORTSDIR)" && $(WIXL) -o out/setup.msi setup.wxs) && \
	  cp -f "$(PORTSDIR)/out/setup.msi" "$(PORTSDIR)/setup.msi" && \
	  echo "built $(PORTSDIR)/setup.msi"; \
	elif command -v candle >/dev/null 2>&1 && command -v light >/dev/null 2>&1; then \
	  (cd "$(PORTSDIR)" && candle setup.wxs -o out/setup.wixobj && light -o out/setup.msi out/setup.wixobj) && \
	  cp -f "$(PORTSDIR)/out/setup.msi" "$(PORTSDIR)/setup.msi" && \
	  echo "built $(PORTSDIR)/setup.msi"; \
	else \
	  echo "wixl/candle not found — on Windows install WiX Toolset and: wix build -o out/setup.msi setup.wxs"; \
	  exit 0; \
	fi

packaging-clean:
	find "$(PKG)" -maxdepth 1 -type f \( -iname '*.exe' -o -iname '*.dll' \) -delete
	rm -rf "$(PKG)/proxy-router" "$(PKG)/split-proxy" "$(PKG)/split-dns" "$(PKG)/split-data" \
	  "$(PORTSDIR)/out" "$(PORTSDIR)/setup.exe" "$(PORTSDIR)/setup.msi"
