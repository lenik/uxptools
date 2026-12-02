# port/win32/xray — Xray-core Windows amd64
PORTNAME := xray
XRAY_VERSION ?= v25.9.11
DISTFILE := Xray-windows-64.zip
DISTURL := https://github.com/XTLS/Xray-core/releases/download/$(XRAY_VERSION)/$(DISTFILE)

include ../lib.mk

DISTFILES := $(DISTDIR)/$(DISTFILE)

.PHONY: fetch extract stage install distclean

fetch: $(DISTFILES)

$(DISTDIR)/$(DISTFILE): | $(DISTDIR)
	$(call download,$(DISTURL),$@)

extract: fetch | $(WRKDIR)
	rm -rf "$(WRKDIR)/out"
	$(MKDIR_P) "$(WRKDIR)/out"
	unzip -oq "$(DISTDIR)/$(DISTFILE)" -d "$(WRKDIR)/out"

stage: extract | $(BINDIR)
	install -m 0755 "$(WRKDIR)/out/xray.exe" "$(BINDIR)/xray.exe"

install: stage
	@test -f "$(BINDIR)/xray.exe"
	@echo "installed $(BINDIR)/xray.exe ($(XRAY_VERSION))"

distclean: clean
	rm -f "$(DISTDIR)/$(DISTFILE)"
