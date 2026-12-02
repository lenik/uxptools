# uxptools — uxplocal instance (MODE=docker|bare|win32)
# On Windows (after setup.msi → Program Files\uxptools): System32\make.exe + shared win32/:
#   make MODE=win32 up
#   make install / remove   — OS service (systemd or Windows task)
ifeq ($(OS),Windows_NT)
  # Native Windows — helpers live in Program Files\uxptools\win32 (not per-instance)
  .PHONY: help prepare up down restart status logs install remove
  ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
  -include $(ROOT)/.env
  MODE ?= win32
  ifeq ($(origin UXP_TOOLS),undefined)
    UXP_TOOLS := C:/Program Files/uxptools
  endif
  ifeq ($(origin UXP_RUNTIME),undefined)
    UXP_RUNTIME := $(UXP_TOOLS)/runtime/win32
  endif
  WIN32PORTS ?= $(UXP_RUNTIME)
  WIN32_DIR ?= $(UXP_TOOLS)/win32
  POWERSHELL ?= powershell.exe
  # Do NOT use -WindowStyle Hidden here: it hides the shared console (make's own window).
  # Child processes are started hidden inside supervisor.ps1 via WMI Create.
  PSFLAGS := -NoProfile -ExecutionPolicy Bypass

  help:
	@$(POWERSHELL) -NoProfile -Command "Write-Output '$(notdir $(ROOT)) MODE=$(MODE) make prepare|up|down|status|install|remove'"

  prepare:
	@$(POWERSHELL) $(PSFLAGS) -Command "New-Item -ItemType Directory -Force -Path '$(ROOT)/log/proxy-router' | Out-Null"
	@$(POWERSHELL) $(PSFLAGS) -Command "try { python -m uxp.lifecycle.win32 prepare '$(ROOT)' } catch { }"

  up:
	@$(POWERSHELL) $(PSFLAGS) -File "$(WIN32_DIR)/supervisor.ps1" -Action up -Root "$(ROOT)"

  down:
	@$(POWERSHELL) $(PSFLAGS) -File "$(WIN32_DIR)/supervisor.ps1" -Action down -Root "$(ROOT)"

  status:
	@$(POWERSHELL) $(PSFLAGS) -File "$(WIN32_DIR)/supervisor.ps1" -Action status -Root "$(ROOT)"

  restart: down up

  logs:
	@$(POWERSHELL) $(PSFLAGS) -Command "Get-ChildItem '$(ROOT)/log/*.log' | ForEach-Object { Write-Output ('===== ' + $$_.Name); Get-Content $$_ -Tail 40 }"

  # Install: 10 per-tier Windows Services (+ router) in services.msc — one UAC for the batch.
  install:
	@$(POWERSHELL) $(PSFLAGS) -File "$(WIN32_DIR)/install-service.ps1" -Root "$(ROOT)"

  remove:
	@$(POWERSHELL) $(PSFLAGS) -File "$(WIN32_DIR)/remove-service.ps1" -Root "$(ROOT)"
else
SHELL := /bin/bash
.PHONY: help prepare build up down restart logs status shell nft install remove

ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
-include $(ROOT)/.env
MODE ?= docker
REPO ?= $(abspath $(ROOT)/../..)
IMAGE ?= uxplocal:1.0
REGISTRY ?= 115.230.127.131:2828
BASE_IMAGE ?= b4f-debian:bookworm
NETWORK_MODE ?= host
REMOTE ?= kr1
PORT_BASE ?= 5018
UXP_ROUTER_PORT ?= $(PORT_BASE)0
CONTAINER_NAME ?= $(notdir $(ROOT))
UXP_RUNTIME ?= $(REPO)/runtime/win32
WIN32PORTS ?= $(UXP_RUNTIME)
export UXP_INSTANCE := $(ROOT)

ifeq ($(NETWORK_MODE),bridge)
  COMPOSE_FILE := $(ROOT)/docker-compose.bridge.yml
else
  COMPOSE_FILE := $(ROOT)/docker-compose.yml
endif

COMPOSE = UXP_INSTANCE=$(ROOT) IMAGE=$(IMAGE) REMOTE=$(REMOTE) REMOTE_IP=$(REMOTE_IP) \
	PORT_BASE=$(PORT_BASE) UXP_ROUTER_PORT=$(UXP_ROUTER_PORT) \
	UXP_ROUTER_ENABLE=$(UXP_ROUTER_ENABLE) CONTAINER_NAME=$(CONTAINER_NAME) \
	HOST_PORT_BASE=$(HOST_PORT_BASE) HOST_ROUTER_PORT=$(HOST_ROUTER_PORT) \
	docker compose --project-directory $(ROOT) -f $(COMPOSE_FILE)

UNIT_PREFIX ?= uxplocal-$(subst .,-,$(notdir $(ROOT)))
PYTHON ?= python3

help:
	@echo "$(notdir $(ROOT)) MODE=$(MODE) REMOTE=$(REMOTE) SOCKS :$(PORT_BASE)1..10 router :$(UXP_ROUTER_PORT)"
	@echo "  make prepare / up / down / restart / logs / status"
	@echo "  make install / remove  — persistent OS service (systemd)"

prepare:
	@mkdir -p $(ROOT)/log/proxy-router $(ROOT)/conf
	@if [[ "$(MODE)" = "win32" ]]; then \
	  UXP_RUNTIME=$(UXP_RUNTIME) WIN32PORTS=$(WIN32PORTS) $(PYTHON) -m uxp.lifecycle.win32 prepare $(ROOT); \
	elif [[ -x "$(REPO)/scripts/render-uxplocal-conf.sh" ]]; then \
	  REMOTE=$(REMOTE) PORT_BASE=$(PORT_BASE) $(REPO)/scripts/render-uxplocal-conf.sh $(ROOT) $(ROOT)/conf; \
	elif command -v uxpinstall >/dev/null 2>&1; then \
	  uxpinstall prepare $(notdir $(ROOT)); \
	else \
	  $(PYTHON) -m uxp.lifecycle prepare $(ROOT); \
	fi

build:
ifeq ($(MODE),docker)
	docker build -t $(IMAGE) --network=host --build-arg BASE=$(BASE_IMAGE) \
	  -f $(REPO)/docker/uxplocal/Dockerfile $(REPO)
else
	@echo "$(MODE) mode: no docker build"
endif

up: prepare
ifeq ($(MODE),docker)
	@if echo "$(IMAGE)" | grep -q /; then docker pull "$(IMAGE)" || true; fi
	$(COMPOSE) up -d
else ifeq ($(MODE),win32)
	@if [[ -f "$(ROOT)/win32/supervisor.ps1" ]] && command -v powershell.exe >/dev/null 2>&1; then \
	  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(ROOT)/win32/supervisor.ps1" -Action up -Root "$(ROOT)"; \
	else \
	  UXP_RUNTIME=$(UXP_RUNTIME) WIN32PORTS=$(WIN32PORTS) $(PYTHON) -m uxp.lifecycle.win32 up $(ROOT); \
	fi
else
	@$(ROOT)/systemd/bare-up.sh $(ROOT)
endif
	@$(MAKE) status

down:
ifeq ($(MODE),docker)
	$(COMPOSE) down
else ifeq ($(MODE),win32)
	@if [[ -f "$(ROOT)/win32/supervisor.ps1" ]] && command -v powershell.exe >/dev/null 2>&1; then \
	  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(ROOT)/win32/supervisor.ps1" -Action down -Root "$(ROOT)"; \
	else \
	  $(PYTHON) -m uxp.lifecycle.win32 down $(ROOT); \
	fi
else
	@$(ROOT)/systemd/bare-down.sh $(ROOT)
endif

restart: down up

logs:
ifeq ($(MODE),docker)
	$(COMPOSE) logs -f --tail=200
else ifeq ($(MODE),win32)
	$(PYTHON) -m uxp.lifecycle.win32 logs $(ROOT)
else
	@journalctl -u '$(UNIT_PREFIX)*' -f --no-pager -n 200
endif

status:
ifeq ($(MODE),docker)
	@$(COMPOSE) ps || true
else ifeq ($(MODE),win32)
	@if [[ -f "$(ROOT)/win32/supervisor.ps1" ]] && command -v powershell.exe >/dev/null 2>&1; then \
	  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(ROOT)/win32/supervisor.ps1" -Action status -Root "$(ROOT)"; \
	else \
	  $(PYTHON) -m uxp.lifecycle.win32 status $(ROOT); \
	fi
else
	@systemctl --no-pager --legend=false status '$(UNIT_PREFIX)*' 2>/dev/null || true
endif
	@echo "--- host ports ---"
	@ss -lnt 2>/dev/null | grep -E ':$(PORT_BASE)([0-9]|10)\b|:$(UXP_ROUTER_PORT)\b' \
	  || netstat -lnt 2>/dev/null | grep -E ':$(PORT_BASE)([0-9]|10)\b|:$(UXP_ROUTER_PORT)\b' || true

shell:
ifeq ($(MODE),docker)
	docker exec -it $(CONTAINER_NAME) bash || docker exec -it $(CONTAINER_NAME) sh
else
	@echo "$(MODE) mode: no container shell"
endif

install:
	@chmod +x "$(ROOT)/systemd/install.sh" "$(ROOT)/systemd/remove.sh" 2>/dev/null || true
ifeq ($(MODE),win32)
	@if command -v powershell.exe >/dev/null 2>&1; then \
	  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(ROOT)/win32/install-service.ps1" -Root "$(ROOT)"; \
	else \
	  echo "MODE=win32 install needs Windows / powershell.exe" >&2; exit 1; \
	fi
else
	@"$(ROOT)/systemd/install.sh"
endif

remove:
	@chmod +x "$(ROOT)/systemd/install.sh" "$(ROOT)/systemd/remove.sh" 2>/dev/null || true
ifeq ($(MODE),win32)
	@if command -v powershell.exe >/dev/null 2>&1; then \
	  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "$(ROOT)/win32/remove-service.ps1" -Root "$(ROOT)"; \
	else \
	  echo "MODE=win32 remove needs Windows / powershell.exe" >&2; exit 1; \
	fi
else
	@"$(ROOT)/systemd/remove.sh"
endif
endif
