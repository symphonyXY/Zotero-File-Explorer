# 验证记录

## 1.0.0 首个正式版本 · 2026-12-09

本目录保存当前 `1.0.0` 版本的最新自动化验收原始报告与封装冒烟截图：

- [安装器与指纹](installer.json)
- [安装包载荷与版本核验](installer-payload.json)
- [开发态冒烟报告](smoke.json)
- [封装 EXE 冒烟报告](smoke-packaged.json)
- 封装冒烟实测截图：[浅色工作区](workspace-light.png) · [深色设置中心](settings-dark.png) · [速览卡工作室](studio.png)

### 已通过的自动化与构建验证

- **类型、单元与代码规范**：`npm.cmd run typecheck`、`npm.cmd test`（14 个测试文件、145 项测试全部通过）、`npm.cmd run build`、`npm.cmd run check:docs`、`npm.cmd run check:repo`。
- **安装包载荷与完整性**：`npm.cmd run build:exe` 自动解包验证 `app-64.7z` CRC、PE/ASAR 版本号（`1.0.0`）、运行时与语言包、Inter 离线字体（6 份 `.woff`/`.woff2`）、`app.ico`/`app.png` 图标与开源许可；`npm.cmd run release:verify` 核对 `release/v1.0.0/SHA256.txt` 一致。
- **真实 Electron 桌面冒烟（开发版与封装 EXE）**：验证 500 篇虚拟列表、精简三列紧凑表格与 1:1 列宽拖拽、原始附件置顶排序、真实 Windows `CF_HDROP` 单/多文件剪贴板复制、分栏 Spotlight 快捷搜索、外观通透度实时像素变化与系统回退、主题图案卡片与强调色切换、速览卡工作室实时拖拽换序、模板与防丢草稿持久保存，以及原始附件 SHA-256 零修改。
- **高分屏安装向导**：安装器原生清单启用 `<dpiAware>true</dpiAware>`，搭配 3 倍品牌位图与 Win32 GDI `HALFTONE` 抗锯齿重采样。

### 仍需真实目标环境人工复验

- 真实 Zotero 10 跨重启 DPAPI 授权写入与移入回收站联调。
- 真实鼠标将原件拖放到 Windows 资源管理器、微信等外部接收端，以及 Shift/Alt 修饰键与取消拖放行为。
- 125% / 150% / 200% 多档 Windows 显示缩放与全新断网电脑的首次离线安装与卸载复验。

[1.0.0 版本说明](../releases/v1.0.0.md) · [返回开发手册](../development/README.md) · [返回文档导航](../README.md) · [返回项目首页](../../README.md)
