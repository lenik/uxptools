# Shared helpers for port/win32/<component>
SHELL := /bin/bash
REPO_ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST)))/../..)
PORTSDIR := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))

# Staged Windows runtime prefix (was win32ports/)
PREFIX ?= $(REPO_ROOT)/runtime/win32
BINDIR := $(PREFIX)/bin
LIBDIR := $(PREFIX)/lib

DISTDIR ?= $(PORTSDIR)/.dist
WRKDIR ?= $(CURDIR)/work

# Prefer local proxy when unset (China / blocked GitHub).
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

$(DISTDIR) $(WRKDIR) $(BINDIR) $(LIBDIR):
	$(MKDIR_P) $@

# Usage: $(call download,url,dest)
define download
	$(MKDIR_P) "$(dir $(2))"
	$(CURL) -o "$(2).partial" "$(1)"
	mv "$(2).partial" "$(2)"
endef

clean:
	rm -rf "$(WRKDIR)"

distclean: clean
