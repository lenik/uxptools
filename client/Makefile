SHELL := /bin/bash

SS_HOME := $(HOME)/.ss
CHANS := $(patsubst $(SS_HOME)/channels/%.env,%,$(wildcard $(SS_HOME)/channels/*.env))
UNITS := $(addprefix ss-local@,$(CHANS))
WATCH := ss-local-watch.service

.PHONY: up down restart log status help watch-up watch-down watch-log

help:
	@echo "up / down / restart / status"
	@echo "CH=kr1-5275 make log"
	@echo "watch-up | watch-down | watch-log"

up: watch-up
	systemctl --user enable --now $(UNITS)

down:
	systemctl --user stop $(UNITS) $(WATCH)

restart:
	systemctl --user restart $(UNITS)

watch-up:
	systemctl --user enable --now $(WATCH)

watch-down:
	systemctl --user stop $(WATCH)

watch-log:
	journalctl --user -u $(WATCH) -f

status:
	@printf '%-14s %-8s %-8s %s\n' CH LOCAL REMOTE STATE
	@for ch in $(CHANS); do \
	  . "$(SS_HOME)/channels/$$ch.env"; \
	  st=DOWN; systemctl --user is-active --quiet "ss-local@$$ch" && st=active; \
	  printf '%-14s %-8s %-8s %s\n' "$$ch" ":$${LOCAL_PORT:--}" ":$${REMOTE_PORT:--}" "$$st"; \
	done
	@echo -n "watch: "; systemctl --user is-active $(WATCH) 2>/dev/null || echo down

log:
	@if [[ -z "$(CH)" ]]; then echo 'usage: CH=kr1-5275 make log' >&2; exit 1; fi
	journalctl --user -u "ss-local@$(CH)" -f
