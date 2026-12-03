PORTNAME := split-data
include ../lib.mk
SRC := $(REPO_ROOT)/subprojects/split-data

.PHONY: fetch extract stage install
fetch extract:
	@true
stage: | $(LIBDIR)
	$(MKDIR_P) "$(LIBDIR)/split-data"
	install -m 0644 "$(SRC)/gfw-domains.txt" "$(LIBDIR)/split-data/gfw-domains.txt"
	install -m 0644 "$(SRC)/cn-ipv4.txt" "$(LIBDIR)/split-data/cn-ipv4.txt"
install: stage
	@echo "installed $(LIBDIR)/split-data/"
