# port/win32/split-proxy — stage 分流 HTTP/SOCKS into runtime/win32/lib/
PORTNAME := split-proxy

include ../lib.mk

SRC := $(REPO_ROOT)/subprojects/split-proxy

.PHONY: fetch extract stage install

fetch extract:
	@true

stage: | $(LIBDIR)
	@test -f "$(SRC)/split_proxy.py" || (echo "missing $(SRC)/split_proxy.py"; exit 1)
	$(MKDIR_P) "$(LIBDIR)/split-proxy"
	install -m 0755 "$(SRC)/split_proxy.py" "$(LIBDIR)/split-proxy/split_proxy.py"

install: stage
	@test -f "$(LIBDIR)/split-proxy/split_proxy.py"
	@echo "installed $(LIBDIR)/split-proxy/split_proxy.py"
