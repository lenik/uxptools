SHELL := /bin/bash

SS_HOME := $(HOME)/.ss

# Prefer values already in the environment / cmdline; else ~/.ss/.env; else defaults
_REMOTE_PRESERVE    := $(if $(filter environment command line,$(origin REMOTE)),$(REMOTE),)
_PORT_BASE_PRESERVE := $(if $(filter environment command line,$(origin PORT_BASE)),$(PORT_BASE),)
-include $(SS_HOME)/.env
ifneq ($(_REMOTE_PRESERVE),)
  override REMOTE := $(_REMOTE_PRESERVE)
endif
ifneq ($(_PORT_BASE_PRESERVE),)
  override PORT_BASE := $(_PORT_BASE_PRESERVE)
endif
REMOTE    ?= kr1
PORT_BASE ?= 527
export REMOTE PORT_BASE

# Only manage channels for this REMOTE + PORT_BASE
CHANS := $(patsubst $(SS_HOME)/channels/%.env,%,$(wildcard $(SS_HOME)/channels/$(REMOTE)-$(PORT_BASE)[1-9].env))
UNITS := $(addprefix ss-local@,$(CHANS))
WATCH := ss-local-watch.service

# CH=… or TIER=5 → channel name
ifdef TIER
  CH ?= $(REMOTE)-$(PORT_BASE)$(TIER)
endif

.PHONY: up down restart log status help watch-up watch-down watch-log

help:
	@echo "REMOTE=$(REMOTE) PORT_BASE=$(PORT_BASE)"
	@echo "channels: $(CHANS)"
	@echo "up / down / restart / status"
	@echo "TIER=5 make log   or   CH=$(REMOTE)-$(PORT_BASE)5 make log"
	@echo "watch-up | watch-down | watch-log"

up: watch-up
	@if [[ -z "$(CHANS)" ]]; then echo "no channels for REMOTE=$(REMOTE) PORT_BASE=$(PORT_BASE); run make install-client" >&2; exit 1; fi
	systemctl --user enable --now $(UNITS)

down:
	-systemctl --user stop $(UNITS) $(WATCH)

restart:
	@if [[ -z "$(CHANS)" ]]; then echo "no channels for REMOTE=$(REMOTE)" >&2; exit 1; fi
	systemctl --user restart $(UNITS)

watch-up:
	systemctl --user enable --now $(WATCH)

watch-down:
	systemctl --user stop $(WATCH)

watch-log:
	journalctl --user -u $(WATCH) -f

status:
	@echo "REMOTE=$(REMOTE) PORT_BASE=$(PORT_BASE)"
	@printf '%-16s %-8s %-8s %-8s %s\n' CH LOCAL UPSTREAM STATE CHECK
	@CHECK="$(SS_HOME)/bin/ss-check"; \
	for ch in $(CHANS); do \
	  . "$(SS_HOME)/channels/$$ch.env"; \
	  st=DOWN; systemctl --user is-active --quiet "ss-local@$$ch" && st=active; \
	  if [[ "$$st" == active ]]; then chk=$$("$$CHECK" "$$LOCAL_PORT" 2>/dev/null) || chk=fail; \
	  else chk=-; fi; \
	  printf '%-16s %-8s %-8s %-8s %s\n' "$$ch" ":$${LOCAL_PORT:--}" ":$${REMOTE_PORT:--}" "$$st" "$$chk"; \
	done
	@echo -n "watch: "; systemctl --user is-active $(WATCH) 2>/dev/null || echo down

log:
	@if [[ -z "$(CH)" ]]; then echo 'usage: TIER=5 make log   or   CH=$(REMOTE)-$(PORT_BASE)5 make log' >&2; exit 1; fi
	journalctl --user -u "ss-local@$(CH)" -f
