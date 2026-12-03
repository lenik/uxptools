# port/android/split-data — GFW/CN lists for smart routing (app assets)
PORTNAME := split-data
include ../lib.mk
SRC := $(REPO_ROOT)/subprojects/split-data

.PHONY: fetch extract stage install
fetch extract:
	@true
stage: | $(LIBDIR) $(ASSETDIR)
	$(MKDIR_P) "$(LIBDIR)/split-data" "$(ASSETDIR)/split-data"
	install -m 0644 "$(SRC)/gfw-domains.txt" "$(LIBDIR)/split-data/gfw-domains.txt"
	install -m 0644 "$(SRC)/cn-ipv4.txt" "$(LIBDIR)/split-data/cn-ipv4.txt"
	install -m 0644 "$(SRC)/gfw-domains.txt" "$(ASSETDIR)/split-data/gfw-domains.txt"
	install -m 0644 "$(SRC)/cn-ipv4.txt" "$(ASSETDIR)/split-data/cn-ipv4.txt"
install: stage
	@echo "installed android split-data → $(LIBDIR)/split-data/"
