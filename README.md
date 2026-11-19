# uxptools

配置 / 部署 / 监控 / 诊断工具集。**不实现** proxy 协议本身；生成并管理 `/home/instance/{uxplocal,uxpserv}.*`。

| 命令 | 作用 |
|------|------|
| `uxpsetup` | GUI 安装/卸载（`-b` 批处理=uxpinstall；`-u` 卸载模式） |
| `uxpinstall` | CLI：create / deploy / **uninstall** / nft / … |
| `uxpmon [CODE]` | 盯 **local** → `uxplocal.CODE` |
| `uxpdiag [CODE]` | 盯 **serv** → `uxpserv.CODE` |
| `web/` | Web 控制台（monitor + diagnose；:4499 + backend :2499） |

内部库：[`uxp/`](uxp/)。模板：[`template/`](template/)。

## Bare ≈ Docker

`MODE=bare` 与 [`docker/uxpserv/Dockerfile`](docker/uxpserv/Dockerfile) **同一套运行时**（ss-server / v2ray-plugin / xray + 同一 `conf/`），只是跑在宿主机 systemd 上。裸机需要更多环境检查与冲突处理，见 [docs/bare-vs-docker.md](docs/bare-vs-docker.md)。

## 快速开始

```bash
export PYTHONPATH=$PWD
./bin/uxpinstall deploy serv --host jp1 --user lenik2017 --mode bare --suffix 1
./bin/uxpinstall -u --host jp1 --user lenik2017 --mode bare --suffix 1   # 卸载 serv
./bin/uxpsetup -b list local                                            # batch → uxpinstall
./bin/uxpsetup -u --host jp1 --mode bare                                # GUI 卸载模式

./bin/uxpinstall create local --suffix 4 --remote jp1 --port-base 5048
make -C /home/instance/uxplocal.4 up
./bin/uxpmon 4 --json
```

Web：

```bash
cd web && pnpm install && pnpm dev
# web http://127.0.0.1:4499  backend http://127.0.0.1:2499
```

## 布局

```text
uxp/           Python 共享库
bin/           开发用入口
template/      生成实例的骨架
web/           Node/React 前端 + Express backend
debian/        uxptools 打包
docker/        uxpserv / uxplocal 镜像
docs/          architecture + bare-vs-docker
```
