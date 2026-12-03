PORTNAME := geo
XRAY_VERSION ?= v25.9.11
DISTFILE := Xray-linux-64.zip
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

stage: extract | $(LIBDIR) $(ASSETDIR)
	$(MKDIR_P) "$(LIBDIR)/geo" "$(ASSETDIR)/geo"
	@for f in geoip.dat geosite.dat; do \
	  if [[ -f "$(WRKDIR)/out/$$f" ]]; then \
	    install -m 0644 "$(WRKDIR)/out/$$f" "$(LIBDIR)/geo/$$f"; \
	    install -m 0644 "$(WRKDIR)/out/$$f" "$(ASSETDIR)/geo/$$f"; \
	  else \
	    echo "WARN: $$f missing in release zip" >&2; \
	  fi; \
	done

install: stage
	@echo "installed ios geo → $(LIBDIR)/geo/"

distclean: clean
	rm -f "$(DISTDIR)/$(DISTFILE)"
