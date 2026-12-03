# Shared helpers for port/ios/<component> (iPhone + iPad)
SHELL := /bin/bash
REPO_ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST)))/../..)
PORTSDIR := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))

PREFIX ?= $(REPO_ROOT)/runtime/ios
BINDIR := $(PREFIX)/bin
LIBDIR := $(PREFIX)/lib
INCDIR := $(PREFIX)/include
ASSETDIR := $(PREFIX)/assets

DISTDIR ?= $(PORTSDIR)/.dist
WRKDIR ?= $(CURDIR)/work

ifeq ($(origin http_proxy),undefined)
  export http_proxy := http://localhost:8118
endif
ifeq ($(origin https_proxy),undefined)
  export https_proxy := $(http_proxy)
endif
export HTTP_PROXY ?= $(http_proxy)
export HTTPS_PROXY ?= $(https_proxy)

CURL ?= curl -fL --retry 3 --retry-delay 2
MKDIR_P ?= mkdir -p

.PHONY: all fetch extract stage install clean distclean

all: install

$(DISTDIR) $(WRKDIR) $(BINDIR) $(LIBDIR) $(INCDIR) $(ASSETDIR):
	$(MKDIR_P) $@

define download
	$(MKDIR_P) "$(dir $(2))"
	$(CURL) -o "$(2).partial" "$(1)"
	mv "$(2).partial" "$(2)"
endef

clean:
	rm -rf "$(WRKDIR)"

distclean: clean
