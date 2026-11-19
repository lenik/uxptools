# youshape / uxp — uxpserv.1 instance (remote 5 proxies)
SHELL := /bin/bash
.PHONY: help prepare build up down restart logs status shell

ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
-include $(ROOT)/.env
# In-tree default: instance/uxpserv.1 → repo root. On s1 set REPO=/home/instance/uxp and IMAGE=127.0.0.1:2828/uxpserv:1.0
REPO ?= $(abspath $(ROOT)/../..)
REPO := $(abspath $(REPO))

IMAGE ?= uxpserv:1.0
REGISTRY ?= 115.230.127.131:2828
BASE_IMAGE ?= b4f-debian:bookworm
NETWORK_MODE ?= host
export UXP_INSTANCE := $(ROOT)

ifeq ($(NETWORK_MODE),host)
  COMPOSE_OVERLAY := $(ROOT)/docker-compose.host.yml
else
  COMPOSE_OVERLAY := $(ROOT)/docker-compose.host.yml
endif

COMPOSE = UXP_INSTANCE=$(ROOT) IMAGE=$(IMAGE) UXP_SITE=$(UXP_SITE) \
	docker compose --project-directory $(ROOT) \
	  -f $(ROOT)/docker-compose.yml -f $(COMPOSE_OVERLAY)

help:
	@echo "uxpserv.1 — IMAGE=$(IMAGE) NETWORK_MODE=$(NETWORK_MODE)"
	@echo "  REPO=$(REPO)"
	@echo "  make prepare  - render conf JSON from conf/tiers"
	@echo "  make build    - docker build uxpserv (context=\$$REPO)"
	@echo "  make up|down|restart|logs|status|shell"

prepare:
	@mkdir -p $(ROOT)/log $(ROOT)/conf
	@$(REPO)/scripts/render-uxpserv-conf.sh $(ROOT) $(ROOT)/conf

# s1 often has bridge/iptables disabled — host network for apt during build
DOCKER_BUILD_NETWORK ?= host

build:
	docker build -t $(IMAGE) \
	  --network=$(DOCKER_BUILD_NETWORK) \
	  --build-arg BASE=$(BASE_IMAGE) \
	  -f $(REPO)/docker/uxpserv/Dockerfile $(REPO)

up: prepare
	@if echo "$(IMAGE)" | grep -q /; then docker pull "$(IMAGE)"; fi
	$(COMPOSE) up -d
	@$(MAKE) status

down:
	$(COMPOSE) down

restart: down up

logs:
	$(COMPOSE) logs -f --tail=200

status:
	@$(COMPOSE) ps
	@echo "---"; ls -la $(ROOT)/log 2>/dev/null | head

shell:
	docker exec -it uxpserv bash || docker exec -it uxpserv sh
