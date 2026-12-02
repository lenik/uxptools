# port/win32/ss-v2ray-plugin — shadowsocks v2ray-plugin Windows amd64
PORTNAME := ss-v2ray-plugin
PLUGIN_VERSION ?= v1.5.0
DISTFILE := v2ray-plugin-windows-amd64-$(PLUGIN_VERSION).tar.gz
DISTURL := https://github.com/shadowsocks/v2ray-plugin/releases/download/$(PLUGIN_VERSION)/$(DISTFILE)

include ../lib.mk

DISTFILES := $(DISTDIR)/$(DISTFILE)

.PHONY: fetch extract stage install distclean

fetch: $(DISTFILES)

$(DISTDIR)/$(DISTFILE): | $(DISTDIR)
	$(call download,$(DISTURL),$@)

extract: fetch | $(WRKDIR)
	rm -rf "$(WRKDIR)/out"
	$(MKDIR_P) "$(WRKDIR)/out"
	tar -xzf "$(DISTDIR)/$(DISTFILE)" -C "$(WRKDIR)/out"

stage: extract | $(BINDIR)
	@exe=$$(find "$(WRKDIR)/out" -type f \( -name '*.exe' -o -name 'v2ray-plugin*' \) \
	    ! -name '._*' ! -name '*.tar.gz' ! -name '*.md' | sort | head -1); \
	  test -n "$$exe" || (echo "no plugin binary in $(DISTFILE)"; ls -laR "$(WRKDIR)/out"; exit 1); \
	  test "$$(stat -c%s "$$exe")" -gt 100000 || (echo "plugin too small: $$exe"; file "$$exe"; exit 1); \
	  install -m 0755 "$$exe" "$(BINDIR)/ss-v2ray-plugin.exe"; \
	  cp -f "$(BINDIR)/ss-v2ray-plugin.exe" "$(BINDIR)/v2ray-plugin.exe"; \
	  chmod 755 "$(BINDIR)/v2ray-plugin.exe"

install: stage
	@test -f "$(BINDIR)/v2ray-plugin.exe"
	@echo "installed $(BINDIR)/{ss-v2ray-plugin,v2ray-plugin}.exe ($(PLUGIN_VERSION))"

distclean: clean
	rm -f "$(DISTDIR)/$(DISTFILE)"
