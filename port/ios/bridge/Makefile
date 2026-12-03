# port/ios/bridge — stage Swift XrayBridge + module map for libxray.a
PORTNAME := bridge
include ../lib.mk

SWIFT := $(REPO_ROOT)/app/ios/Shared/XrayBridge.swift
HDR := $(REPO_ROOT)/port/xray-core/mobile/xray.h

.PHONY: fetch extract stage install
fetch extract:
	@true
stage: | $(INCDIR) $(LIBDIR)
	$(MKDIR_P) "$(LIBDIR)/bridge"
	install -m 0644 "$(HDR)" "$(INCDIR)/xray.h"
	install -m 0644 "$(SWIFT)" "$(LIBDIR)/bridge/XrayBridge.swift"
	@printf '%s\n' \
	  'module LibXray {' \
	  '  header "xray.h"' \
	  '  link "xray"' \
	  '  export *' \
	  '}' \
	  > "$(INCDIR)/module.modulemap"
	@printf '%s\n' \
	  '# iOS linking' \
	  '# - Link runtime/ios/lib/libxray.a into UxpTunnel + host' \
	  '# - Bridging header / module map: include/xray.h' \
	  '# - Enable real C calls in XrayBridge.swift (#if false → true)' \
	  > "$(LIBDIR)/bridge/README.md"
install: stage
	@test -f "$(INCDIR)/xray.h"
	@test -f "$(LIBDIR)/bridge/XrayBridge.swift"
	@echo "installed $(LIBDIR)/bridge/ + $(INCDIR)/module.modulemap"
