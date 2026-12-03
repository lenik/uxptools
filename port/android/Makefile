# port/android — libxray + geo + split-data for native Android app
SHELL := /bin/bash
PORTSDIR := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))
REPO_ROOT := $(abspath $(PORTSDIR)/../..)
PREFIX ?= $(REPO_ROOT)/runtime/android

PORTS := xray geo split-data jni

.PHONY: all fetch install clean distclean $(PORTS) help

help:
	@echo "port/android — native runtime → \$$PREFIX (default: runtime/android)"
	@echo "  make -C port/android install"
	@echo "  components: $(PORTS)"
	@echo "  App: app/android (WebView + VpnService + JNI libxray)"
	@echo "  Needs ANDROID_NDK_HOME for lib/<abi>/libxray.so (headers always staged)"

all: install

fetch install clean distclean:
	@for p in $(PORTS); do \
	  $(MAKE) -C "$(PORTSDIR)/$$p" $@ PREFIX="$(PREFIX)" || exit $$?; \
	done

$(PORTS):
	$(MAKE) -C "$(PORTSDIR)/$@" install PREFIX="$(PREFIX)"
