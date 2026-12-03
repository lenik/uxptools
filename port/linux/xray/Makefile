# port/linux/xray — Xray CLI zip + libxray.so (c-shared)
PORTNAME := xray
XRAY_VERSION ?= v25.9.11
ARCH ?= 64
DISTFILE := Xray-linux-$(ARCH).zip
DISTURL := https://github.com/XTLS/Xray-core/releases/download/$(XRAY_VERSION)/$(DISTFILE)

include ../lib.mk

XRAY_CORE := $(REPO_ROOT)/port/xray-core
DISTFILES := $(DISTDIR)/$(DISTFILE)

.PHONY: fetch extract stage install distclean

fetch: $(DISTFILES)
	$(MAKE) -C "$(XRAY_CORE)" fetch

$(DISTDIR)/$(DISTFILE): | $(DISTDIR)
	$(call download,$(DISTURL),$@)

extract: fetch | $(WRKDIR)
	rm -rf "$(WRKDIR)/out"
	$(MKDIR_P) "$(WRKDIR)/out"
	unzip -oq "$(DISTDIR)/$(DISTFILE)" -d "$(WRKDIR)/out"

stage: extract | $(BINDIR) $(LIBDIR) $(INCDIR)
	install -m 0755 "$(WRKDIR)/out/xray" "$(BINDIR)/xray"
	# libxray (in-process API for native hosts)
	$(MAKE) -C "$(XRAY_CORE)" sync-go
	cd "$(XRAY_CORE)/mobile" && CGO_ENABLED=1 go build -buildmode=c-shared \
	  -o "$(LIBDIR)/libxray.so" ./
	install -m 0644 "$(XRAY_CORE)/mobile/xray.h" "$(INCDIR)/xray.h"
	@# cgo also emits libxray.h next to .so — keep both
	@if [[ -f "$(LIBDIR)/libxray.h" ]]; then true; \
	 elif [[ -f "$(XRAY_CORE)/mobile/libxray.h" ]]; then \
	   cp -f "$(XRAY_CORE)/mobile/libxray.h" "$(LIBDIR)/libxray.h"; fi

install: stage
	@test -x "$(BINDIR)/xray"
	@test -f "$(LIBDIR)/libxray.so"
	@test -f "$(INCDIR)/xray.h"
	@echo "installed $(BINDIR)/xray + $(LIBDIR)/libxray.so ($(XRAY_VERSION))"

distclean: clean
	rm -f "$(DISTDIR)/$(DISTFILE)"
