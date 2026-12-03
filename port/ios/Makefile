# port/ios — libxray.a + geo + split-data for iPhone/iPad native app
SHELL := /bin/bash
PORTSDIR := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
REPO_ROOT := $(abspath $(PORTSDIR)/../..)
PREFIX ?= $(REPO_ROOT)/runtime/ios

PORTS := xray geo split-data bridge

.PHONY: all fetch install clean distclean $(PORTS) help

help:
	@echo "port/ios — native runtime → \$$PREFIX (default: runtime/ios)"
	@echo "  make -C port/ios install"
	@echo "  components: $(PORTS)"
	@echo "  App: app/ios (WKWebView + Packet Tunnel)"
	@echo "  Needs Xcode for lib/libxray.a (headers always staged)"

all: install

fetch install clean distclean:
	@for p in $(PORTS); do \
	  $(MAKE) -C "$(PORTSDIR)/$$p" $@ PREFIX="$(PREFIX)" || exit $$?; \
	done

$(PORTS):
	$(MAKE) -C "$(PORTSDIR)/$@" install PREFIX="$(PREFIX)"
