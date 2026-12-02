# 总开发手册

项目采用 Electron、React 和 TypeScript。版本以根目录 `package.json` 为准。旧 Python 恢复点 `bcfca9c` 可从原开发仓库或项目外历史备份取回。

## 文件放在哪里

| 位置 | 用途 |
|---|---|
| `src/` | 产品代码。共享类型、后台、窗口桥接和界面的职责见[架构说明](../ARCHITECTURE.md)。 |
| `assets/icons/`、`assets/installer/`、`licenses/` | 正式图标、NSIS 向导素材及许可。界面字体由锁定的 `@fontsource/inter` 依赖打包。 |
| `tests/electron/`、`scripts/` | 合成夹具和回归用例放在测试目录。开发、构建、测量与维护入口放在脚本目录。 |
| `docs/` | `user/` 放使用说明，`development/` 放开发规则，`releases/` 记录各版交付。`screenshots/` 放展示图，`validation/` 放经复核的验收证据。 |
| `out/`、`node_modules/` | 本机构建中间文件与依赖。验证过程的临时日志、截图和合成库写入 `out/qa/` 或隔离的临时目录。 |
| `release/vX.Y.Z/` | 已验收的本地成品。每版单独存放。文件名与校验方式见[安装包说明](installer.md#分发文件与校验)。 |
| `%APPDATA%/ZoteroFileExplorer-Electron` | 用户的索引、设置、星标及草稿。开发和打包用独立测试目录。 |

根目录用于项目入口、配置、锁文件、许可和协作说明。临时调试记录放在本轮验证目录。用 Git 或项目外维护备份保存恢复点，避免在源码旁堆放 `_old`、`_bak` 副本。[维护说明](maintenance.md)

## 开发与验证

Node.js 26，PowerShell 使用 npm.cmd / npx.cmd，禁止引入需 node-gyp、Rust 或本机 C++ 编译的模块。npm.cmd ci 安装锁定依赖，npm.cmd run dev 打开开发窗口。

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run smoke
npm.cmd run benchmark
npm.cmd run check:docs
npm.cmd run check:repo
npm.cmd run build:exe
npm.cmd run release:verify
```

自动验证使用独立合成数据。`build:exe` 完成类型检查、测试、生产构建和离线 NSIS 打包，并启动封装程序做冒烟测试。另行记录真实 Zotero 授权、外部鼠标拖放、多 DPI 与全新断网电脑安装的实测状态。[测试边界](testing.md)

## 唯一专题入口

[架构与扩展](../ARCHITECTURE.md) · [编码规范](coding-standards.md) · [测试边界](testing.md) · [安全维护](maintenance.md) · [版本演进](versioning.md) · [安装向导](installer.md)

[GitHub 开源准备](open-source.md)：公开文件范围、过时文件整理和提交前检查。

[使用说明](../user/user-guide.md) · [验证证据](../validation/README.md) · [版本记录](../releases/README.md)

[返回文档导航](../README.md) · [返回项目首页](../../README.md)
