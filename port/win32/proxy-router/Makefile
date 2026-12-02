# port/win32/proxy-router — copy Python SOCKS router into runtime/win32/lib/
PORTNAME := proxy-router

include ../lib.mk

SRC := $(REPO_ROOT)/subprojects/proxy-router

.PHONY: fetch extract stage install

fetch extract:
	@true

stage: | $(LIBDIR)
	@test -f "$(SRC)/proxy_router.py" || (echo "missing $(SRC)/proxy_router.py"; exit 1)
	$(MKDIR_P) "$(LIBDIR)/proxy-router"
	install -m 0755 "$(SRC)/proxy_router.py" "$(LIBDIR)/proxy-router/proxy_router.py"
	@if [[ -f "$(SRC)/README.md" ]]; then install -m 0644 "$(SRC)/README.md" "$(LIBDIR)/proxy-router/README.md"; fi

install: stage
	@test -f "$(LIBDIR)/proxy-router/proxy_router.py"
	@echo "installed $(LIBDIR)/proxy-router/proxy_router.py"
