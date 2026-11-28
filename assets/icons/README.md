# 应用与托盘图标

2026-11-28 用户正式选定 **B v2：通透琉璃蓝文献卡，放大镜缩小约两成**。
图形由内置 `image_gen` 生成和定向编辑，无文字、字母 Z、箭头或 Zotero 官方红色标识。
按项目 MIT 许可证提供，不表示 Zotero 官方合作或背书。

![初次采用时的主图与旧版托盘预览](../../docs/validation/icon-preview.png)

## 正式资产

| 文件                                   | 用途                                                             |
| -------------------------------------- | ---------------------------------------------------------------- |
| `app-source.png`                       | 用户选定的 1024×1024 透明 RGBA 源图，字节与选定候选一致          |
| `app.png`                              | 从源图裁去外层留白导出的 512×512 PNG，供界面、拖放预览及展示使用 |
| `app.ico`                              | 16/24/32/48/64/128/256px，供窗口、任务栏、托盘、EXE 和 NSIS 使用 |
| `tray.svg`                             | 旧版线条托盘源图，保留供历史追溯，当前不加载                     |
| `tray-light.png` / `tray-light@2x.png` | 旧版深炭线条 16px / 32px，当前不加载                             |
| `tray-dark.png` / `tray-dark@2x.png`   | 旧版柔白线条 16px / 32px，当前不加载                             |
| `tray-light.ico` / `tray-dark.ico`     | 旧版线条托盘 ICO，当前不加载                                     |

2026-11-28 按用户要求，托盘与窗口/任务栏统一复用 `app.ico`：开发环境读取此目录，
安装版读取随包提供的同名资源。Windows 直接接收多帧 ICO 路径；系统或应用主题切换时保持彩色图案。
旧版线条资源继续保留，初次采用时的生成和验证事实见[历史图标验收](../../docs/validation/icons.md)。

## Windows 尺寸（1.0.0）

正式源图保持不变，使用 `npm.cmd run icons:build` 从源图的 `(77,78,869,869)` 区域等比导出 PNG 和多帧 ICO；仅压缩透明留白，不重新绘制图案。脚本使用已有 Electron nativeImage，无 Python 或新依赖。原源图主体约占 83%，现导出约占 98%，保留约 1% 安全边距。

在本机 Windows 使用 ExtractAssociatedIcon 提取的 32px 图标中，以 alpha ≥ 128 计算，Edge、Chrome 与当前应用的主体外接框均为 `[0,0,32,32]`；旧应用为 `[3,3,29,29]`。原生 16/24/32/48/64/128/256px 帧和哈希见[尺寸记录](../../docs/validation/icon-sizing.json)。托盘复用这些彩色帧。系统图标缓存刷新和其他 DPI 仍需实机检查。

## 来源、验证与维护

源图哈希、完整生成/编辑提示词和正式资产清单见[来源记录](../../docs/validation/icons.json)，
本轮加载与打包验收见[图标验收](../../docs/validation/icons.md)。该来源记录保留初次采用时的事实；当前导出尺寸和哈希见[尺寸记录](../../docs/validation/icon-sizing.json)。
当前主图 ICO 从正式源图裁去外层留白后生成各帧。没有为当前 Electron 运行引入 Python、Qt 或新依赖。

用户已授权清理 `candidates/`：选定源图、SVG、各尺寸正式资源与提示词已保留，
删除前先保存绝对路径、大小及 SHA-256 清单，核验边界、链接和硬链接。
初始 A/B/C、原 B 与候选导出脚本仍可从原开发仓库或项目外历史备份的检查点 `2ab1bdb` 恢复；公开仓库的新根历史不包含该检查点。
开源整理时，旧 Qt 候选导出脚本和两批未采用的 `concepts/` 提案已在项目外按哈希备份后移除；
正式导出入口为 `npm.cmd run icons:build`，整理凭证见[开源准备](../../docs/development/open-source.md)。

[返回图标验收](../../docs/validation/icons.md) · [返回架构](../../docs/ARCHITECTURE.md) · [返回开发手册](../../docs/development/README.md) · [返回项目首页](../../README.md)
