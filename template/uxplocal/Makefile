# uxptools — uxplocal instance (MODE=docker|bare)
SHELL := /bin/bash
.PHONY: help prepare build up down restart logs status shell nft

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

help:
	@echo "$(notdir $(ROOT)) MODE=$(MODE) REMOTE=$(REMOTE) SOCKS :$(PORT_BASE)1..10 router :$(UXP_ROUTER_PORT)"
	@echo "  make prepare / up / down / restart / logs / status"

prepare:
	@mkdir -p $(ROOT)/log/proxy-router $(ROOT)/conf
	@if [[ -x "$(REPO)/scripts/render-uxplocal-conf.sh" ]]; then \
	  REMOTE=$(REMOTE) PORT_BASE=$(PORT_BASE) $(REPO)/scripts/render-uxplocal-conf.sh $(ROOT) $(ROOT)/conf; \
	elif command -v uxpinstall >/dev/null 2>&1; then \
	  uxpinstall prepare $(notdir $(ROOT)); \
	else \
	  python3 -m uxp.lifecycle prepare $(ROOT); \
	fi

build:
ifeq ($(MODE),docker)
	docker build -t $(IMAGE) --network=host --build-arg BASE=$(BASE_IMAGE) \
	  -f $(REPO)/docker/uxplocal/Dockerfile $(REPO)
else
	@echo "bare mode: no docker build"
endif

up: prepare
ifeq ($(MODE),docker)
	@if echo "$(IMAGE)" | grep -q /; then docker pull "$(IMAGE)" || true; fi
	$(COMPOSE) up -d
else
	@$(ROOT)/systemd/bare-up.sh $(ROOT)
endif
	@$(MAKE) status

down:
ifeq ($(MODE),docker)
	$(COMPOSE) down
else
	@$(ROOT)/systemd/bare-down.sh $(ROOT)
endif

restart: down up

logs:
ifeq ($(MODE),docker)
	$(COMPOSE) logs -f --tail=200
else
	@journalctl -u '$(UNIT_PREFIX)*' -f --no-pager -n 200
endif

status:
ifeq ($(MODE),docker)
	@$(COMPOSE) ps || true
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
	@echo "bare mode: no container shell"
endif
