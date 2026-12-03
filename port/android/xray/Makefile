# port/android/xray — libxray.so per ABI via port/xray-core (+ headers)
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
	"$(XRAY_CORE)/scripts/build-android.sh" "$(PREFIX)" "$(XRAY_VERSION)"
	@test -f "$(INCDIR)/xray.h"

install: stage
	@echo "installed android libxray under $(PREFIX)/lib (Xray $(XRAY_VERSION))"
	@ls -la "$(PREFIX)/lib" 2>/dev/null || true
