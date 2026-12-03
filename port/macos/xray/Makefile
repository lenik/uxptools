PORTNAME := xray
XRAY_VERSION ?= v25.9.11
include ../lib.mk
XRAY_CORE := $(REPO_ROOT)/port/xray-core

.PHONY: fetch extract stage install
fetch:
	$(MAKE) -C "$(XRAY_CORE)" fetch
extract:
	@true
stage: fetch | $(LIBDIR) $(INCDIR)
	"$(XRAY_CORE)/scripts/build-apple.sh" macos "$(PREFIX)" "$(XRAY_VERSION)"
	@test -f "$(INCDIR)/xray.h"
install: stage
	@echo "installed macos libxray under $(PREFIX)/lib"
