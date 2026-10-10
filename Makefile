SHELL := /bin/bash

include mk/env.mk

PREFIX  ?= /usr
DESTDIR ?=
SS_HOME ?= $(HOME)/.ss
# Prefer passwordless sudo; else SUDO_ASKPASS + SUDO_PASS (see askpass_helper)
SUDO    ?= $(shell test -w "$(PREFIX)/bin" 2>/dev/null && echo || echo sudo)
export SUDO_ASKPASS ?= $(HOME)/bin/askpass_helper
# Example: SUDO_PASS='…' make install-bins
ifneq ($(strip $(SUDO_PASS)),)
override SUDO := $(SUDO) -A
endif

.PHONY: help vendor install install-bins install-client \
	up down restart status log watch-up watch-down watch-log \
	server-install-user dns-install cert-issue deploy-site

help:
	@echo "REMOTE=$(REMOTE) PORT_BASE=$(PORT_BASE)  (from env > .env > defaults)"
	@echo "REMOTE=kr1 make install-client   # example override"
	@echo "vendor              - download xray (+ copy ss-v2ray-plugin) into vendor/"
	@echo "install             - install bins → \$$PREFIX/bin and client → \$$SS_HOME"
	@echo "install-bins        - xray, ss-v2ray-plugin → \$$(DESTDIR)\$$(PREFIX)/bin"
	@echo "install-client      - render \$$REMOTE channels + units → \$$SS_HOME"
	@echo "up|down|restart|status|log  - manage ss-local@\$$REMOTE-* + watch"
	@echo "server-install-user - push server/ to \$$REMOTE and enable units"
	@echo "dns-install         - load acquisync.com zone on \$$REMOTE PowerDNS"
	@echo "cert-issue          - certbot DNS-01 for acquisync.com on \$$REMOTE"
	@echo "deploy-site         - rsync acquisync web to \$$REMOTE"

vendor:
	./scripts/fetch-bins.sh

install-bins: vendor
	$(SUDO) install -d -m 0755 "$(DESTDIR)$(PREFIX)/bin"
	$(SUDO) install -m 0755 vendor/xray "$(DESTDIR)$(PREFIX)/bin/xray"
	@if [[ -x vendor/ss-v2ray-plugin ]]; then \
	  $(SUDO) install -m 0755 vendor/ss-v2ray-plugin "$(DESTDIR)$(PREFIX)/bin/ss-v2ray-plugin"; \
	fi
	@echo "installed bins → $(DESTDIR)$(PREFIX)/bin"

install-client:
	install -d -m 0755 "$(SS_HOME)/bin" "$(SS_HOME)/channels" "$(SS_HOME)/systemd" "$(SS_HOME)/xray"
	install -m 0755 client/bin/ss-local-run "$(SS_HOME)/bin/ss-local-run"
	install -m 0755 client/bin/ss-local-watch "$(SS_HOME)/bin/ss-local-watch"
	install -m 0644 client/systemd/ss-local@.service "$(SS_HOME)/systemd/ss-local@.service"
	install -m 0644 client/systemd/ss-local-watch.service "$(SS_HOME)/systemd/ss-local-watch.service"
	install -m 0644 client/Makefile "$(SS_HOME)/Makefile"
	install -m 0644 client/README "$(SS_HOME)/README"
	REMOTE="$(REMOTE)" PORT_BASE="$(PORT_BASE)" SS_HOME="$(SS_HOME)" \
		./scripts/render-client.sh "$(SS_HOME)"
	install -d -m 0755 "$(HOME)/.config/systemd/user"
	install -m 0644 client/systemd/ss-local@.service "$(HOME)/.config/systemd/user/ss-local@.service"
	install -m 0644 client/systemd/ss-local-watch.service "$(HOME)/.config/systemd/user/ss-local-watch.service"
	systemctl --user daemon-reload
	@echo "installed client → $(SS_HOME) (REMOTE=$(REMOTE) PORT_BASE=$(PORT_BASE))"

install: install-bins install-client

up down restart status watch-up watch-down watch-log:
	$(MAKE) -C "$(SS_HOME)" $@ REMOTE="$(REMOTE)" PORT_BASE="$(PORT_BASE)"

log:
	$(MAKE) -C "$(SS_HOME)" log CH="$(CH)" TIER="$(TIER)" REMOTE="$(REMOTE)" PORT_BASE="$(PORT_BASE)"

server-install-user:
	rsync -a --delete server/ $(REMOTE):ssfail-server/
	ssh $(REMOTE) 'bash ssfail-server/install-user.sh'

dns-install:
	rsync -a dns/ $(REMOTE):ssfail-dns/
	ssh $(REMOTE) 'bash ssfail-dns/install-zone.sh'

cert-issue:
	ssh $(REMOTE) 'cd /home/instance/cert.1 && make issue ARGS=acquisync.com'
	ssh $(REMOTE) 'set -e; \
	  live=/etc/letsencrypt/live/acquisync.com; \
	  dst=/home/instance/nginx.1/vhost/acquisync/ssl; \
	  echo "$$SUDO_PASS" | sudo -S -p "" cp -L $$live/fullchain.pem $$dst/cert.pem; \
	  echo "$$SUDO_PASS" | sudo -S -p "" cp -L $$live/privkey.pem $$dst/privkey.pem; \
	  echo "$$SUDO_PASS" | sudo -S -p "" chown lenik:dev $$dst/cert.pem $$dst/privkey.pem; \
	  cd /home/instance/nginx.1 && make reload'

deploy-site:
	rsync -a --delete acquisync/web/ $(REMOTE):/home/instance/acquisync.1/web/
	rsync -a acquisync/Makefile acquisync/acquisync.1.service.in $(REMOTE):/home/instance/acquisync.1/
	rsync -a acquisync/scripts/ $(REMOTE):/home/instance/acquisync.1/scripts/
	rsync -a acquisync/nginx-proxy-extra.conf $(REMOTE):/home/instance/nginx.1/vhost/acquisync/proxy-extra.conf
	ssh $(REMOTE) 'cd /home/instance/acquisync.1 && make install-unit; cd /home/instance/nginx.1 && make reload'
