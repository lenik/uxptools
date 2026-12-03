PORTNAME := split-proxy
include ../lib.mk
SRC := $(REPO_ROOT)/subprojects/split-proxy

.PHONY: fetch extract stage install
fetch extract:
	@true
stage: | $(LIBDIR)
	@test -f "$(SRC)/split_proxy.py"
	$(MKDIR_P) "$(LIBDIR)/split-proxy"
	install -m 0755 "$(SRC)/split_proxy.py" "$(LIBDIR)/split-proxy/split_proxy.py"
install: stage
	@echo "installed $(LIBDIR)/split-proxy/"
