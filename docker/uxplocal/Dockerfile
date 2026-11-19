# youshape / uxp — local SOCKS clients (10 tiers) + proxy-router
# note: tag "trixie" on this registry is actually ubuntu-focal (glibc 2.31) —
# v2ray-plugin needs >=2.32/2.34, so use real Debian bookworm.
ARG BASE=b4f-debian:bookworm
FROM ${BASE}

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    TZ=Asia/Shanghai \
    UXP_LOG_DIR=/var/log/uxp \
    UXP_CONF_DIR=/etc/uxp \
    UXP_PORT_BASE=

# base image already uses aliyun (CN). Only rewrite upstream debian hosts;
# keep aliyun — some builders break on tuna InRelease signatures.
RUN set -eux; \
    rm -f /etc/apt/sources.list.d/bodz.sources; \
    sed -i \
      -e 's|http://deb.debian.org|https://mirrors.tuna.tsinghua.edu.cn|g' \
      -e 's|https://deb.debian.org|https://mirrors.tuna.tsinghua.edu.cn|g' \
      -e 's|http://security.debian.org/debian-security|https://mirrors.tuna.tsinghua.edu.cn/debian-security|g' \
      -e 's|https://security.debian.org/debian-security|https://mirrors.tuna.tsinghua.edu.cn/debian-security|g' \
      -e 's|http://security.debian.org|https://mirrors.tuna.tsinghua.edu.cn/debian-security|g' \
      -e 's|https://security.debian.org|https://mirrors.tuna.tsinghua.edu.cn/debian-security|g' \
      /etc/apt/sources.list.d/*.sources /etc/apt/sources.list 2>/dev/null || true; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
      shadowsocks-libev \
      python3 \
      ca-certificates \
      curl \
      jq \
      tini; \
    rm -rf /var/lib/apt/lists/*

COPY vendor/xray /usr/local/bin/xray
COPY vendor/ss-v2ray-plugin /usr/local/bin/ss-v2ray-plugin
RUN chmod 755 /usr/local/bin/xray /usr/local/bin/ss-v2ray-plugin \
 && ln -sf ss-v2ray-plugin /usr/local/bin/v2ray-plugin

COPY subprojects/proxy-router /opt/proxy-router
COPY docker/uxplocal/entrypoint.sh /usr/local/bin/uxplocal-entrypoint
RUN chmod 755 /usr/local/bin/uxplocal-entrypoint /opt/proxy-router/proxy_router.py \
 && mkdir -p /etc/uxp /var/log/uxp /var/run/uxp

VOLUME ["/var/log/uxp", "/etc/uxp"]
# listen ports come from instance .env (PORT_BASE / UXP_ROUTER_PORT) + rendered conf

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/uxplocal-entrypoint"]
