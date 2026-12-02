# Build win32/packages payload + thin setup.exe / setup.msi.
# packages/ is NOT packed into the installer — distribute setup + packages/ together.
SHELL := /bin/bash
WIN32_DIR := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
REPO_ROOT := $(abspath $(WIN32_DIR)/../../..)
RUNTIME ?= $(REPO_ROOT)/runtime/win32
PKG := $(WIN32_DIR)/packages
ISCC ?= $(shell command -v ISCC 2>/dev/null || command -v iscc 2>/dev/null || true)
WIXL ?= $(shell command -v wixl 2>/dev/null || true)
WINE ?= wine
MKDIR_P ?= mkdir -p

.PHONY: help packages package setup setup-msi clean

help:
	@echo "template/uxplocal/win32"
	@echo "  make packages   - stage flat bins into packages/"
	@echo "  make setup      - Inno → out/setup.exe (needs ISCC)"
	@echo "  make setup-msi  - WiX  → out/setup.msi (needs wixl or candle/light on Windows)"
	@echo "Install on Windows: run setup.msi (or setup.exe) with packages/ beside it"
	@echo "  → C:\\Program Files\\uxptools\\{runtime,win32,uxp-web.exe} + System32\\make.exe"

package: packages

packages:
	@test -d "$(RUNTIME)/bin" || $(MAKE) -C "$(REPO_ROOT)/port/win32" install PREFIX="$(RUNTIME)"
	@test -f "$(RUNTIME)/make/make.exe" || $(MAKE) -C "$(REPO_ROOT)/port/win32/make" install PREFIX="$(RUNTIME)"
	$(MKDIR_P) "$(PKG)"
	find "$(PKG)" -maxdepth 1 -type f \( -iname '*.exe' -o -iname '*.dll' \) -delete
	rm -rf "$(PKG)/proxy-router" "$(PKG)/split-proxy" "$(PKG)/split-dns" "$(PKG)/split-data"
	cp -a "$(RUNTIME)/bin/"*.exe "$(PKG)/"
	cp -a "$(RUNTIME)/make/make.exe" "$(PKG)/"
	@# Service wrapper (per-tier Windows Services)
	@if [[ ! -f "$(WIN32_DIR)/uxp-svc.exe" ]]; then \
	  $(MAKE) -C "$(WIN32_DIR)/svcwrap" exe; \
	fi
	cp -f "$(WIN32_DIR)/uxp-svc.exe" "$(PKG)/uxp-svc.exe"
	cp -f "$(WIN32_DIR)/install-service.ps1" "$(PKG)/install-service.ps1"
	cp -f "$(WIN32_DIR)/remove-service.ps1" "$(PKG)/remove-service.ps1"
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
	@$(MKDIR_P) "$(WIN32_DIR)/out"
	@if [[ -n "$(ISCC)" ]]; then \
	  "$(ISCC)" /DMyAppVersion=1.1.3 "$(WIN32_DIR)/setup.iss"; \
	elif command -v wine >/dev/null 2>&1 && [[ -n "$$INNOSETUP_DIR" ]]; then \
	  $(WINE) "$$INNOSETUP_DIR/ISCC.exe" /DMyAppVersion=1.1.3 "$(WIN32_DIR)/setup.iss"; \
	else \
	  echo "ISCC not found — packages/ ready; build setup.iss on Windows with Inno Setup"; \
	  exit 0; \
	fi
	@if [[ -f "$(WIN32_DIR)/out/setup.exe" ]]; then \
	  cp -f "$(WIN32_DIR)/out/setup.exe" "$(WIN32_DIR)/setup.exe"; \
	  echo "built $(WIN32_DIR)/setup.exe"; \
	fi

setup-msi: packages
	@$(MKDIR_P) "$(WIN32_DIR)/out"
	@if [[ -n "$(WIXL)" ]]; then \
	  (cd "$(WIN32_DIR)" && $(WIXL) -o out/setup.msi setup.wxs) && \
	  cp -f "$(WIN32_DIR)/out/setup.msi" "$(WIN32_DIR)/setup.msi" && \
	  echo "built $(WIN32_DIR)/setup.msi"; \
	elif command -v candle >/dev/null 2>&1 && command -v light >/dev/null 2>&1; then \
	  (cd "$(WIN32_DIR)" && candle setup.wxs -o out/setup.wixobj && light -o out/setup.msi out/setup.wixobj) && \
	  cp -f "$(WIN32_DIR)/out/setup.msi" "$(WIN32_DIR)/setup.msi" && \
	  echo "built $(WIN32_DIR)/setup.msi"; \
	else \
	  echo "wixl/candle not found — on Windows install WiX Toolset and: wix build -o out/setup.msi setup.wxs"; \
	  exit 0; \
	fi

clean:
	find "$(PKG)" -maxdepth 1 -type f \( -iname '*.exe' -o -iname '*.dll' \) -delete
	rm -rf "$(PKG)/proxy-router" "$(PKG)/split-proxy" "$(PKG)/split-dns" "$(PKG)/split-data" \
	  "$(WIN32_DIR)/out" "$(WIN32_DIR)/setup.exe" "$(WIN32_DIR)/setup.msi"
