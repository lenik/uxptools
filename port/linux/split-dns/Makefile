PORTNAME := split-dns
include ../lib.mk
SRC := $(REPO_ROOT)/subprojects/split-dns

.PHONY: fetch extract stage install
fetch extract:
	@true
stage: | $(LIBDIR)
	@test -f "$(SRC)/split_dns.py"
	$(MKDIR_P) "$(LIBDIR)/split-dns"
	install -m 0755 "$(SRC)/split_dns.py" "$(LIBDIR)/split-dns/split_dns.py"
install: stage
	@echo "installed $(LIBDIR)/split-dns/"
