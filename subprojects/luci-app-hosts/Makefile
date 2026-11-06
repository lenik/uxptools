# SPDX-License-Identifier: GPL-2.0-or-later
# Standalone LuCI app — also installed via openwrt/Makefile (rsync), no SDK required.

include $(TOPDIR)/rules.mk

LUCI_TITLE:=Hosts file editor (/etc/hosts)
LUCI_PKGARCH:=all
PKG_LICENSE:=GPL-2.0-or-later

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot only
# When copying via ssfail openwrt/Makefile, the root/ and htdocs/ trees are used directly.
