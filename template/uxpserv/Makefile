# uxptools — uxpserv instance (MODE=docker|bare)
SHELL := /bin/bash
.PHONY: help prepare build up down restart logs status shell nft

ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
-include $(ROOT)/.env
MODE ?= docker
REPO ?= $(abspath $(ROOT)/../..)
REPO := $(abspath $(REPO))
IMAGE ?= uxpserv:1.0
BASE_IMAGE ?= b4f-debian:bookworm
NETWORK_MODE ?= host
UXP_SITE ?= acquisync.com
CONTAINER_NAME ?= $(notdir $(ROOT))
export UXP_INSTANCE := $(ROOT)

COMPOSE_OVERLAY := $(ROOT)/docker-compose.host.yml
COMPOSE = UXP_INSTANCE=$(ROOT) IMAGE=$(IMAGE) UXP_SITE=$(UXP_SITE) CONTAINER_NAME=$(CONTAINER_NAME) \
	docker compose --project-directory $(ROOT) \
	  -f $(ROOT)/docker-compose.yml -f $(COMPOSE_OVERLAY)

UNIT_PREFIX ?= uxpserv-$(subst .,-,$(notdir $(ROOT)))

help:
	@echo "$(notdir $(ROOT)) MODE=$(MODE) IMAGE=$(IMAGE) SITE=$(UXP_SITE)"
	@echo "  make prepare / up / down / restart / logs / status / nft"

prepare:
	@mkdir -p $(ROOT)/log $(ROOT)/conf
	@if [[ -n "$(REPO)" && -x "$(REPO)/scripts/render-uxpserv-conf.sh" ]]; then \
	  $(REPO)/scripts/render-uxpserv-conf.sh $(ROOT) $(ROOT)/conf; \
	elif python3 -c 'import uxp.lifecycle.render' 2>/dev/null; then \
	  python3 -m uxp.lifecycle prepare $(ROOT); \
	elif compgen -G "$(ROOT)/conf/ss-*.json" >/dev/null; then \
	  echo "prepare: using existing rendered conf in $(ROOT)/conf"; \
	else \
	  echo "prepare: no renderer and no ss-*.json — render locally before deploy" >&2; exit 1; \
	fi

build:
ifeq ($(MODE),docker)
	docker build -t $(IMAGE) --network=host --build-arg BASE=$(BASE_IMAGE) \
	  -f $(REPO)/docker/uxpserv/Dockerfile $(REPO)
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
	@$(MAKE) nft || true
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
	@echo "---"; ls -la $(ROOT)/log 2>/dev/null | head
	@ss -lnt 2>/dev/null | grep -E ':(10527|11054|11581|12108|12635|13162|13689|14216|14743|15270)\b' || true

nft:
	@if [[ -f $(ROOT)/conf/nftconf.conf ]] && command -v nftconf >/dev/null 2>&1; then \
	  sudo nftconf load $(ROOT)/conf/nftconf.conf $(if $(filter 1,$(NFTCONF_FORCE)),-f,); \
	else \
	  echo "skip nftconf (missing binary or conf/nftconf.conf)"; \
	fi

shell:
ifeq ($(MODE),docker)
	docker exec -it $(CONTAINER_NAME) bash || docker exec -it $(CONTAINER_NAME) sh
else
	@echo "bare mode: no container shell"
endif
