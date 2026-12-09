# 应用与托盘图标

正式应用图标为通透琉璃蓝文献卡造型，无文字、字母 Z、箭头或 Zotero 官方红色标识。按项目 MIT 许可证提供，不表示 Zotero 官方合作或背书。

## 正式资产

| 文件 | 用途 |
|---|---|
| `app-source.png` | 1024×1024 透明 RGBA 正式源图 |
| `app.png` | 从源图裁去外层留白导出的 512×512 PNG，供界面、安装向导素材与展示使用 |
| `app.ico` | 16/24/32/48/64/128/256px 多帧彩色 ICO，供窗口、任务栏、系统托盘、EXE 和 NSIS 使用 |

托盘、任务栏与主窗口统一复用 `app.ico`：开发环境读取此目录，安装版读取随包提供的同名资源。

## 导出方式

运行 `npm.cmd run icons:build`（`scripts/export-icons.mjs`）即可从 `app-source.png` 自动裁剪透明留白并重新导出 `app.png` 和多帧 `app.ico`，直接复用 Electron `nativeImage`，无需额外原生依赖。

[返回架构](../../docs/ARCHITECTURE.md) · [返回开发手册](../../docs/development/README.md) · [返回项目首页](../../README.md)
