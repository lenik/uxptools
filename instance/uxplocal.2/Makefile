# youshape / uxp — uxplocal.2; ports from .env PORT_BASE (→ :${PORT_BASE}1..5, router :${PORT_BASE}0)
SHELL := /bin/bash
.PHONY: help prepare build up down restart logs status shell

ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
-include $(ROOT)/.env
REPO ?= $(abspath $(ROOT)/../..)

IMAGE ?= uxplocal:1.0
REGISTRY ?= 115.230.127.2:1244
BASE_IMAGE ?= b4f-debian:bookworm
REMOTE ?= 115.230.127.131
PORT_BASE ?= 5028
UXP_ROUTER_PORT ?= $(PORT_BASE)0
CONTAINER_NAME ?= uxplocal.2
export UXP_INSTANCE := $(ROOT)

COMPOSE = UXP_INSTANCE=$(ROOT) IMAGE=$(IMAGE) REMOTE=$(REMOTE) \
	PORT_BASE=$(PORT_BASE) UXP_ROUTER_PORT=$(UXP_ROUTER_PORT) \
	UXP_ROUTER_ENABLE=$(UXP_ROUTER_ENABLE) CONTAINER_NAME=$(CONTAINER_NAME) \
	docker compose --project-directory $(ROOT) -f $(ROOT)/docker-compose.yml

help:
	@echo "uxplocal.2 — REMOTE=$(REMOTE) SOCKS :$(PORT_BASE)1..5 router :$(UXP_ROUTER_PORT)"
	@echo "  make prepare / build / up / down / restart / logs / status / shell"

prepare:
	@mkdir -p $(ROOT)/log/proxy-router $(ROOT)/conf
	@REMOTE=$(REMOTE) PORT_BASE=$(PORT_BASE) $(REPO)/scripts/render-uxplocal-conf.sh $(ROOT) $(ROOT)/conf

DOCKER_BUILD_NETWORK ?= host

build:
	docker build -t $(IMAGE) \
	  --network=$(DOCKER_BUILD_NETWORK) \
	  --build-arg BASE=$(BASE_IMAGE) \
	  -f $(REPO)/docker/uxplocal/Dockerfile $(REPO)

up: prepare
	$(COMPOSE) up -d
	@$(MAKE) status

down:
	$(COMPOSE) down

restart: down up

logs:
	$(COMPOSE) logs -f --tail=200

status:
	@$(COMPOSE) ps
	@echo "--- host ports ---"
	@ss -lnt 2>/dev/null | grep -E ':$(PORT_BASE)[1-5]\b|:$(UXP_ROUTER_PORT)\b' \
	  || netstat -lnt 2>/dev/null | grep -E ':$(PORT_BASE)[1-5]\b|:$(UXP_ROUTER_PORT)\b' || true

shell:
	docker exec -it $(CONTAINER_NAME) bash || docker exec -it $(CONTAINER_NAME) sh
