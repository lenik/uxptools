# port/win32/make — GNU make for Windows (ezwinports, no Guile)
PORTNAME := make
MAKE_VERSION ?= 4.4.1
DISTFILE := make-$(MAKE_VERSION)-without-guile-w32-bin.zip
# SourceForge redirect-friendly URL
DISTURL := https://downloads.sourceforge.net/project/ezwinports/$(DISTFILE)

include ../lib.mk

# Install under runtime/win32/make/ so PATH can prefer system make first
MAKEDIR := $(PREFIX)/make

DISTFILES := $(DISTDIR)/$(DISTFILE)

.PHONY: fetch extract stage install distclean

fetch: $(DISTFILES)

$(DISTDIR)/$(DISTFILE): | $(DISTDIR)
	$(call download,$(DISTURL),$@)

extract: fetch | $(WRKDIR)
	rm -rf "$(WRKDIR)/out"
	$(MKDIR_P) "$(WRKDIR)/out"
	unzip -oq "$(DISTDIR)/$(DISTFILE)" -d "$(WRKDIR)/out"

stage: extract
	@exe=$$(find "$(WRKDIR)/out" -type f -iname 'make.exe' | head -1); \
	  test -n "$$exe" || (echo "make.exe missing"; ls -laR "$(WRKDIR)/out"; exit 1); \
	  rm -rf "$(MAKEDIR)"; \
	  $(MKDIR_P) "$(MAKEDIR)"; \
	  srcdir=$$(dirname "$$exe"); \
	  cp -a "$$srcdir"/. "$(MAKEDIR)/"; \
	  chmod 755 "$(MAKEDIR)/make.exe" 2>/dev/null || true

install: stage
	@test -f "$(MAKEDIR)/make.exe"
	@echo "installed $(MAKEDIR)/make.exe ($(MAKE_VERSION))"

distclean: clean
	rm -f "$(DISTDIR)/$(DISTFILE)"
