# uxptools

配置 / 部署 / 监控 / 诊断工具集。**不实现** proxy 协议本身；生成并管理 `/home/instance/{uxplocal,uxpserv}.*`。

| 命令 | 作用 |
|------|------|
| `uxpsetup` | GUI 安装/卸载（`-b` 批处理=uxpinstall；`-u` 卸载模式） |
| `uxpinstall` | CLI：create / deploy / **uninstall** / nft / … |
| `uxpmon [CODE]` | 盯 **local** → `uxplocal.CODE` |
| `uxpdiag [CODE]` | 盯 **serv** → `uxpserv.CODE` |
| `web/` | Web 控制台（monitor + diagnose；:4499 + backend :2499；Electron → `uxp-web.exe`） |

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

make runtime-win32
make -C port/win32 packages setup-msi   # → port/win32/setup.msi + packages/
# On Windows: run setup.msi → C:\Program Files\uxptools + System32\make.exe
./bin/uxpinstall deploy local --host lenik-p73 --mode win32   # dev refresh of same tree
```

Windows 本地是 **裸机 PE**（非 Docker）：`setup.msi` 安装到 `Program Files\uxptools`；实例只用共享 `win32\supervisor.ps1`。见 [docs/win32-uxplocal.md](docs/win32-uxplocal.md)。

Web / Electron：

```bash
cd web && pnpm dist:win
./bin/uxpinstall deploy web --host lenik-p73   # → Program Files\uxptools\uxp-web\
```

Native apps（uxp-web 替代：WebView + VPN + libxray）：见 [docs/native-apps.md](docs/native-apps.md)。

```bash
make -C port/xray-core linux-test
make -C port/android install    # libxray.so（需 NDK）
# app/android · app/ios
```

## 布局

```text
uxp/           Python 共享库
bin/           开发用入口
template/      生成实例的骨架
web/           Node/React 前端 + Express backend
app/           原生 Android / iOS / macOS 宿主
port/          win32 PE + linux + xray-core libxray + android/ios/macos
debian/        uxptools 打包
docker/        uxpserv / uxplocal 镜像
docs/          architecture + native-apps + bare-vs-docker
```
