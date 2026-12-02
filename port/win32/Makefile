# port/win32 — stage Windows dependency bins into PREFIX (default: repo/runtime/win32)
SHELL := /bin/bash
PORTSDIR := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
REPO_ROOT := $(abspath $(PORTSDIR)/../..)
PREFIX ?= $(REPO_ROOT)/runtime/win32

PORTS := xray ss-v2ray-plugin shadowsocks-rust proxy-router split-proxy split-dns split-data make

.PHONY: all fetch install clean distclean $(PORTS) help

help:
	@echo "port/win32 — fetch Windows deps → \$$PREFIX (default: repo/runtime/win32)"
	@echo "  make -C port/win32 install PREFIX=$(PREFIX)"
	@echo "  components: $(PORTS)"

all: install

fetch install clean distclean:
	@for p in $(PORTS); do \
	  $(MAKE) -C "$(PORTSDIR)/$$p" $@ PREFIX="$(PREFIX)" || exit $$?; \
	done

$(PORTS):
	$(MAKE) -C "$(PORTSDIR)/$@" install PREFIX="$(PREFIX)"
