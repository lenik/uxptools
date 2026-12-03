PORTNAME := proxy-router
include ../lib.mk
SRC := $(REPO_ROOT)/subprojects/proxy-router

.PHONY: fetch extract stage install
fetch extract:
	@true
stage: | $(LIBDIR)
	@test -f "$(SRC)/proxy_router.py"
	$(MKDIR_P) "$(LIBDIR)/proxy-router"
	install -m 0755 "$(SRC)/proxy_router.py" "$(LIBDIR)/proxy-router/proxy_router.py"
	@[[ -f "$(SRC)/README.md" ]] && install -m 0644 "$(SRC)/README.md" "$(LIBDIR)/proxy-router/README.md" || true
install: stage
	@echo "installed $(LIBDIR)/proxy-router/"
