# youshape / uxp — remote proxy server (10 tiers)
# note: tag "trixie" on this registry is actually ubuntu-focal (glibc 2.31) —
# v2ray-plugin needs >=2.32/2.34, so use real Debian bookworm.
ARG BASE=b4f-debian:bookworm
FROM ${BASE}

ENV DEBIAN_FRONTEND=noninteractive \
    LANG=C.UTF-8 \
    TZ=Asia/Shanghai \
    UXP_LOG_DIR=/var/log/uxp \
    UXP_CONF_DIR=/etc/uxp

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
      ca-certificates \
      curl \
      jq \
      tini; \
    rm -rf /var/lib/apt/lists/*

# vendor bins (xray + v2ray-plugin) copied at build
COPY vendor/xray /usr/local/bin/xray
COPY vendor/ss-v2ray-plugin /usr/local/bin/ss-v2ray-plugin
RUN chmod 755 /usr/local/bin/xray /usr/local/bin/ss-v2ray-plugin \
 && ln -sf ss-v2ray-plugin /usr/local/bin/v2ray-plugin

COPY docker/uxpserv/entrypoint.sh /usr/local/bin/uxpserv-entrypoint
RUN chmod 755 /usr/local/bin/uxpserv-entrypoint \
 && mkdir -p /etc/uxp /var/log/uxp /var/run/uxp

VOLUME ["/var/log/uxp", "/etc/uxp"]
EXPOSE 10527 11054 11581 12108 12635 13162 13689 14216 14743 15270

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/uxpserv-entrypoint"]
