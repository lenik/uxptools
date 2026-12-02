# port/win32/shadowsocks-rust — sslocal.exe (SS client for uxplocal tiers 1–4)
PORTNAME := shadowsocks-rust
SSR_VERSION ?= v1.25.0
# gnu build needs fewer VC runtime deps on clean Windows hosts
DISTFILE := shadowsocks-$(SSR_VERSION).x86_64-pc-windows-gnu.zip
DISTURL := https://github.com/shadowsocks/shadowsocks-rust/releases/download/$(SSR_VERSION)/$(DISTFILE)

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
	@sslocal=$$(find "$(WRKDIR)/out" -type f -name 'sslocal.exe' | head -1); \
	  test -n "$$sslocal" || (echo "sslocal.exe missing in $(DISTFILE)"; ls -laR "$(WRKDIR)/out"; exit 1); \
	  install -m 0755 "$$sslocal" "$(BINDIR)/sslocal.exe"; \
	  cp -f "$(BINDIR)/sslocal.exe" "$(BINDIR)/ss-local.exe"; \
	  chmod 755 "$(BINDIR)/ss-local.exe"; \
	  for extra in sslocal-service.exe ssurl.exe; do \
	    f=$$(find "$(WRKDIR)/out" -type f -name "$$extra" | head -1); \
	    if [[ -n "$$f" ]]; then install -m 0755 "$$f" "$(BINDIR)/$$extra"; fi; \
	  done

install: stage
	@test -f "$(BINDIR)/sslocal.exe"
	@echo "installed $(BINDIR)/sslocal.exe (+ ss-local.exe) ($(SSR_VERSION))"

distclean: clean
	rm -f "$(DISTDIR)/$(DISTFILE)"
