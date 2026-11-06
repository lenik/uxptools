SHELL := /bin/bash

# Target router (ssh Host or user@host). Override: make install OPENWRT_HOST=ban2
OPENWRT_HOST ?= ban2
OPENWRT_SSH  ?= ssh -o BatchMode=yes $(OPENWRT_HOST)

ROOT := $(abspath $(dir $(lastword $(MAKEFILE_LIST))))

.PHONY: help install push test hosts-merge luci-hosts fetch-plugin

help:
	@echo "OPENWRT_HOST=$(OPENWRT_HOST)"
	@echo "make install       - tar|ssh openwrt/ to router and run scripts/install.sh"
	@echo "make test          - run SOCKS checks 5271–5275 on router"
	@echo "make fetch-plugin  - download v2ray-plugin linux-arm64 into files/usr/bin/"
	@echo "make luci-hosts    - push only luci-app-hosts"
	@echo "Hosts editor: LuCI → Network → Hosts (validates IP + multi-name lines)"

fetch-plugin:
	@mkdir -p files/usr/bin
	@tmp=$$(mktemp -d); \
	curl -fsSL -o $$tmp/vp.tgz \
	  'https://github.com/shadowsocks/v2ray-plugin/releases/download/v1.3.2/v2ray-plugin-linux-arm64-v1.3.2.tar.gz'; \
	tar -xzf $$tmp/vp.tgz -C $$tmp; \
	cp $$tmp/v2ray-plugin_linux_arm64 files/usr/bin/v2ray-plugin; \
	chmod 755 files/usr/bin/v2ray-plugin; \
	rm -rf $$tmp; \
	echo "wrote files/usr/bin/v2ray-plugin"

# OpenWrt often lacks rsync — scp a tar (exclude bulky plugin; copy separately)
push:
	@tmp=$$(mktemp -t ssfail-owrt.XXXXXX.tar); \
	tar -C "$(ROOT)" --exclude='.git' --exclude='luci-app-hosts/Makefile' \
		--exclude='files/usr/bin/v2ray-plugin' -cf $$tmp .; \
	$(OPENWRT_SSH) 'rm -rf /tmp/ssfail-openwrt && mkdir -p /tmp/ssfail-openwrt/files/usr/bin'; \
	scp -O -q $$tmp $(OPENWRT_HOST):/tmp/ssfail-openwrt.tar; \
	$(OPENWRT_SSH) 'tar -xf /tmp/ssfail-openwrt.tar -C /tmp/ssfail-openwrt && rm -f /tmp/ssfail-openwrt.tar'; \
	if [[ -x "$(ROOT)/files/usr/bin/v2ray-plugin" ]]; then \
		scp -O -q "$(ROOT)/files/usr/bin/v2ray-plugin" $(OPENWRT_HOST):/tmp/ssfail-openwrt/files/usr/bin/v2ray-plugin; \
	fi; \
	rm -f $$tmp

install: push
	$(OPENWRT_SSH) 'sh /tmp/ssfail-openwrt/scripts/install.sh'
	@echo "installed on $(OPENWRT_HOST)"

luci-hosts: push
	$(OPENWRT_SSH) 'ROOT=/tmp/ssfail-openwrt; \
		mkdir -p /www/luci-static/resources/view; \
		cp -a $$ROOT/luci-app-hosts/htdocs/luci-static/resources/view/hosts /www/luci-static/resources/view/; \
		cp -a $$ROOT/luci-app-hosts/root/usr/share/luci/menu.d/. /usr/share/luci/menu.d/; \
		cp -a $$ROOT/luci-app-hosts/root/usr/share/rpcd/acl.d/. /usr/share/rpcd/acl.d/; \
		rm -f /tmp/luci-indexcache; \
		/etc/init.d/rpcd restart; /etc/init.d/uhttpd restart; \
		echo luci-app-hosts refreshed'

hosts-merge: push
	$(OPENWRT_SSH) 'sh /tmp/ssfail-openwrt/scripts/merge-hosts.sh /tmp/ssfail-openwrt/files/etc/hosts.ssfail && grep kr1 /etc/hosts'

test:
	$(OPENWRT_SSH) 'sh /tmp/ssfail-openwrt/scripts/test-sss.sh'
