# youshape (uxp) — Docker-based proxy stack
SHELL := /bin/bash

# Build-time base image registry (separate from publish zot).
REGISTRY ?= 115.230.127.2:1244
BASE_IMAGE ?= $(REGISTRY)/b4f-debian:bookworm
# Publish target: s1 zot OCI registry
ZOT ?= 115.230.127.131:2828
INSTANCE_ROOT ?= /home/instance

.PHONY: help vendor build build-uxpserv build-uxplocal push \
	up-local down-local up-serv \
	sync-s1 sync-a10 pull-s1 \
	runtime-win32 runtime-win32-install \
	runtime-android runtime-ios runtime-macos runtime-linux \
	runtime-linux-install \
	openwrt-install openwrt-test docs

help:
	@echo "youshape / uxp"
	@echo "  make vendor           - fetch xray (+ plugin) into vendor/"
	@echo "  make runtime-win32    - fetch Windows deps → runtime/win32/ (port/win32)"
	@echo "  make runtime-android  - libxray → runtime/android/ (native app)"
	@echo "  make runtime-ios      - libxray → runtime/ios/ (native app)"
	@echo "  make runtime-macos    - libxray → runtime/macos/ (native app)"
	@echo "  make runtime-linux    - libxray + CLI + geo → runtime/linux/"
	@echo "  make build            - build uxpserv:1.0 + uxplocal:1.0"
	@echo "  make push             - push images → \$$ZOT (s1 zot :2828)"
	@echo "  make sync-s1          - rsync scripts+instances → s1:/home/instance/"
	@echo "  make sync-a10         - rsync scripts+uxpserv.1 → a10:/home/instance/"
	@echo "  make pull-s1          - rsync s1 uxpserv.1 → \$$INSTANCE_ROOT"
	@echo "  make up-local         - \$$INSTANCE_ROOT/uxplocal.1 up"
	@echo "  make up-serv          - \$$INSTANCE_ROOT/uxpserv.1 up"
	@echo "Layout: \$$INSTANCE_ROOT/{uxplocal.*,uxpserv.1}  template/  docker/  uxp/  web/"
	@echo "Ports:  .1→kr1 :5018x  .2→s1 :5028x  .3→a10 :5038x  .4→jp1 :5048x"
	@echo "Win32:  port/win32 → runtime/win32/ + setup.msi/packages/ (helpers in port/win32)"


sync-s1:
	./scripts/sync-uxpserv-to-s1.sh

sync-a10:
	./scripts/sync-uxpserv-to-a10.sh

pull-s1:
	./scripts/sync-uxpserv-from-s1.sh

push:
	./scripts/push-images-to-zot.sh

vendor:
	./scripts/fetch-bins.sh

RUNTIME_WIN32_PREFIX ?= $(abspath ./runtime/win32)
RUNTIME_ANDROID_PREFIX ?= $(abspath ./runtime/android)
RUNTIME_IOS_PREFIX ?= $(abspath ./runtime/ios)
RUNTIME_MACOS_PREFIX ?= $(abspath ./runtime/macos)
RUNTIME_LINUX_PREFIX ?= $(abspath ./runtime/linux)

runtime-win32 runtime-win32-install win32ports win32ports-install:
	$(MAKE) -C port/win32 install PREFIX="$(RUNTIME_WIN32_PREFIX)"

runtime-android:
	$(MAKE) -C port/android install PREFIX="$(RUNTIME_ANDROID_PREFIX)"

runtime-ios:
	$(MAKE) -C port/ios install PREFIX="$(RUNTIME_IOS_PREFIX)"

runtime-macos:
	$(MAKE) -C port/macos install PREFIX="$(RUNTIME_MACOS_PREFIX)"

runtime-linux runtime-linux-install:
	$(MAKE) -C port/linux install PREFIX="$(RUNTIME_LINUX_PREFIX)"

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
	$(MAKE) -C $(INSTANCE_ROOT)/uxplocal.1 up

down-local:
	$(MAKE) -C $(INSTANCE_ROOT)/uxplocal.1 down

up-serv:
	$(MAKE) -C $(INSTANCE_ROOT)/uxpserv.1 up

openwrt-install:
	$(MAKE) -C scripts/openwrt/ban2 install

openwrt-test:
	$(MAKE) -C scripts/openwrt/ban2 test

docs:
	@ls docs subprojects/*/README.md 2>/dev/null | head
