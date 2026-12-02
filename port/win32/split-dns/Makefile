# port/win32/split-dns — stage 分流 DNS into runtime/win32/lib/
PORTNAME := split-dns

include ../lib.mk

SRC := $(REPO_ROOT)/subprojects/split-dns

.PHONY: fetch extract stage install

fetch extract:
	@true

stage: | $(LIBDIR)
	@test -f "$(SRC)/split_dns.py" || (echo "missing $(SRC)/split_dns.py"; exit 1)
	$(MKDIR_P) "$(LIBDIR)/split-dns"
	install -m 0755 "$(SRC)/split_dns.py" "$(LIBDIR)/split-dns/split_dns.py"

install: stage
	@test -f "$(LIBDIR)/split-dns/split_dns.py"
	@echo "installed $(LIBDIR)/split-dns/split_dns.py"
