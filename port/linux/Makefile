# port/linux — stage Linux client runtime (libxray + CLI + geo + split data)
SHELL := /bin/bash
PORTSDIR := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
REPO_ROOT := $(abspath $(PORTSDIR)/../..)
PREFIX ?= $(REPO_ROOT)/runtime/linux

PORTS := xray geo proxy-router split-data split-proxy split-dns

.PHONY: all fetch install clean distclean $(PORTS) help

help:
	@echo "port/linux — Linux deps → \$$PREFIX (default: runtime/linux)"
	@echo "  make -C port/linux install PREFIX=$(PREFIX)"
	@echo "  components: $(PORTS)"
	@echo "  libxray.so + xray CLI + geosite/geoip + split-* / proxy-router"

all: install

fetch install clean distclean:
	@for p in $(PORTS); do \
	  $(MAKE) -C "$(PORTSDIR)/$$p" $@ PREFIX="$(PREFIX)" || exit $$?; \
	done

$(PORTS):
	$(MAKE) -C "$(PORTSDIR)/$@" install PREFIX="$(PREFIX)"
