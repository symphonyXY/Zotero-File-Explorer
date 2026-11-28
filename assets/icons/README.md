# 应用与托盘图标

2026-11-28 用户正式选定 **B v2：通透琉璃蓝文献卡，放大镜缩小约两成**。
图形由内置 `image_gen` 生成和定向编辑，无文字、字母 Z、箭头或 Zotero 官方红色标识。
按项目 MIT 许可证提供，不表示 Zotero 官方合作或背书。

![选定图标与托盘](../../docs/validation/icon-preview.png)

## 正式资产

| 文件                                   | 用途                                                                       |
| -------------------------------------- | -------------------------------------------------------------------------- |
| `app-source.png`                       | 用户选定的 1024×1024 透明 RGBA 源图，字节与选定候选一致                    |
| `app.png`                              | 从源图裁去外层留白导出的 512×512 PNG，供界面、拖放预览及展示使用           |
| `app.ico`                              | 16/24/32/48/64/128/256px，供窗口、任务栏、EXE 和 NSIS 使用                 |
| `tray.svg`                             | 原生 16×16 网格、1.5px 圆头圆拐角的纸卡与镂空透镜，`currentColor` 控制颜色 |
| `tray-light.png` / `tray-light@2x.png` | 浅色任务栏用深炭 `#1D1D1F`，分别 16px / 32px                               |
| `tray-dark.png` / `tray-dark@2x.png`   | 深色任务栏用柔白 `#F5F5F7`，分别 16px / 32px                               |
| `tray-light.ico` / `tray-dark.ico`     | 分别包含原生 16px / 32px 托盘帧                                            |

托盘两种尺寸分别从矢量源绘制，未缩小主图标或托盘位图。两套 ICO 的每帧与原始 PNG 逐像素一致。
Electron 从 PNG 及同目录 `@2x` 资产加载对应比例，运行与离线安装器均提供全部托盘资源。
加载规则参照 [Electron nativeImage 文档](https://www.electronjs.org/docs/latest/api/native-image)。

托盘通过 Electron `shouldUseDarkColorsForSystemIntegratedUI` 跟随 Windows 任务栏颜色，
与应用自身的界面主题分开，系统设置变更时更新，不改写用户系统设置。
系统/应用主题区别见 [Electron nativeTheme 文档](https://www.electronjs.org/docs/latest/api/native-theme)。

## Windows 尺寸（1.0.0）

正式源图保持不变，使用 `npm.cmd run icons:build` 从源图的 `(77,78,869,869)` 区域等比导出 PNG 和多帧 ICO；仅压缩透明留白，不重新绘制图案。脚本使用已有 Electron nativeImage，无 Python 或新依赖。原源图主体约占 83%，现导出约占 98%，保留约 1% 安全边距。

在本机 Windows 使用 ExtractAssociatedIcon 提取的 32px 图标中，以 alpha ≥ 128 计算，Edge、Chrome 与当前应用的主体外接框均为 `[0,0,32,32]`；旧应用为 `[3,3,29,29]`。原生 16/24/32/48/64/128/256px 帧和哈希见[尺寸记录](../../docs/validation/icon-sizing.json)。托盘继续使用独立的 16/32px 剪影。系统图标缓存刷新和其他 DPI 仍需实机检查。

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
