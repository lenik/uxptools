# port/win32/split-data — GFW domain + CN CIDR lists for 分流
PORTNAME := split-data

include ../lib.mk

SRC := $(REPO_ROOT)/subprojects/split-data

.PHONY: fetch extract stage install

fetch extract:
	@true

stage: | $(LIBDIR)
	@test -f "$(SRC)/gfw-domains.txt" || (echo "missing $(SRC)/gfw-domains.txt"; exit 1)
	@test -f "$(SRC)/cn-ipv4.txt" || (echo "missing $(SRC)/cn-ipv4.txt"; exit 1)
	$(MKDIR_P) "$(LIBDIR)/split-data"
	install -m 0644 "$(SRC)/gfw-domains.txt" "$(LIBDIR)/split-data/gfw-domains.txt"
	install -m 0644 "$(SRC)/cn-ipv4.txt" "$(LIBDIR)/split-data/cn-ipv4.txt"

install: stage
	@test -f "$(LIBDIR)/split-data/gfw-domains.txt"
	@echo "installed $(LIBDIR)/split-data/"
