# youshape (uxp) — Docker-based proxy stack
SHELL := /bin/bash

REGISTRY ?= 115.230.127.2:1244
BASE_IMAGE ?= $(REGISTRY)/b4f-debian:trixie

.PHONY: help vendor build build-uxpserv build-uxplocal \
	up-local down-local up-serv \
	sync-s1 pull-s1 \
	openwrt-install openwrt-test docs

help:
	@echo "youshape / uxp"
	@echo "  make vendor           - fetch xray (+ plugin) into vendor/"
	@echo "  make build            - build uxpserv:1.0 + uxplocal:1.0"
	@echo "  make sync-s1          - rsync sources → s1:/home/instance/youshape + uxpserv.1"
	@echo "  make pull-s1          - rsync s1 uxpserv.1 → instance/ (+ /home/instance/)"
	@echo "  make up-local         - instance/uxplocal.1 up"
	@echo "  make up-serv          - instance/uxpserv.1 up"
	@echo "  make openwrt-install  - scripts/openwrt/ban2 → ban2"
	@echo "Layout: instance/  subprojects/  docker/  scripts/  docs/  vendor/"

sync-s1:
	./scripts/sync-uxpserv-to-s1.sh

pull-s1:
	./scripts/sync-uxpserv-from-s1.sh

vendor:
	./scripts/fetch-bins.sh

build: build-uxpserv build-uxplocal

DOCKER_BUILD_NETWORK ?= host

build-uxpserv: vendor
	docker build -t uxpserv:1.0 --network=$(DOCKER_BUILD_NETWORK) \
	  --build-arg BASE=$(BASE_IMAGE) \
	  -f docker/uxpserv/Dockerfile .

build-uxplocal: vendor
	docker build -t uxplocal:1.0 --network=$(DOCKER_BUILD_NETWORK) \
	  --build-arg BASE=$(BASE_IMAGE) \
	  -f docker/uxplocal/Dockerfile .

up-local:
	$(MAKE) -C instance/uxplocal.1 up

down-local:
	$(MAKE) -C instance/uxplocal.1 down

up-serv:
	$(MAKE) -C instance/uxpserv.1 up

openwrt-install:
	$(MAKE) -C scripts/openwrt/ban2 install

openwrt-test:
	$(MAKE) -C scripts/openwrt/ban2 test

docs:
	@ls docs subprojects/*/README.md 2>/dev/null | head
