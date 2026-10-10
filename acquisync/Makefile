# /home/instance/acquisync.1 — static site on :4511
ROOT := $(dir $(abspath $(lastword $(MAKEFILE_LIST))))
PORT ?= 4511
export SUDO_PASS ?= nono;onon

.PHONY: up down restart status install-unit

up:
	@$(ROOT)scripts/up.sh $(PORT)

down:
	@$(ROOT)scripts/down.sh

restart: down up

status:
	@ss -tlnp | grep -E ':$(PORT)\b' || echo "not listening :$(PORT)"
	@systemctl --user --no-pager -l status acquisync.1.service 2>/dev/null || true

install-unit:
	@install -d $(HOME)/.config/systemd/user
	@sed "s/@PORT@/$(PORT)/g; s|@ROOT@|$(abspath $(ROOT))|g" \
		$(ROOT)acquisync.1.service.in > $(HOME)/.config/systemd/user/acquisync.1.service
	@systemctl --user daemon-reload
	@systemctl --user enable --now acquisync.1.service
	@echo "enabled acquisync.1.service (:$(PORT))"
