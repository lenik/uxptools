# port/macos — libxray + geo + split-data for native macOS host
SHELL := /bin/bash
PORTSDIR := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
REPO_ROOT := $(abspath $(PORTSDIR)/../..)
PREFIX ?= $(REPO_ROOT)/runtime/macos

PORTS := xray geo split-data

.PHONY: all fetch install clean distclean $(PORTS) help

help:
	@echo "port/macos — native runtime → \$$PREFIX (default: runtime/macos)"
	@echo "  make -C port/macos install"
	@echo "  components: $(PORTS)"

all: install

fetch install clean distclean:
	@for p in $(PORTS); do \
	  $(MAKE) -C "$(PORTSDIR)/$$p" $@ PREFIX="$(PREFIX)" || exit $$?; \
	done

$(PORTS):
	$(MAKE) -C "$(PORTSDIR)/$@" install PREFIX="$(PREFIX)"
