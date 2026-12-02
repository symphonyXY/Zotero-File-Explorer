# Windows 安装向导

项目使用 electron-builder 的 NSIS 离线向导。安装、升级和卸载沿用标准模板，界面与文案由自定义宏提供。

## 页面与视觉

- 欢迎页：蓝白品牌侧栏、正式应用图标、离线安装说明与当前版本。
- 安装范围：保留当前用户/所有用户选项，建议个人使用选择当前用户；仍由标准模板处理管理员权限。
- 安装目录：保留目录选择、空间提示和浏览按钮，说明应用与 Zotero 文献分别存放。
- 安装进度：保留原生进度条和细节入口，使用清晰的安装状态标题。
- 完成页：说明如何启动、连接 Zotero、同步及使用快捷搜索；不自动启动应用。

中文使用系统 Microsoft YaHei UI 9pt，英文使用 Segoe UI 9pt。向导从默认 331u 加宽到 415u（约 25%），高度和底部按钮尺寸保持原样；目录输入框、页眉、分隔线与进度区同步加宽。页眉为 300×114、侧栏为 328×628 的双倍分辨率 24-bit BMP，使用 NSIS `AspectFitHeight` 保持原始宽高比，避免默认 `FitControl` 在不同字体度量下横向挤压图案。欢迎/完成页正文从侧栏右侧重新排版，页眉图片留足右对齐容器。所有素材离线提供，产品图形沿用正式 app.png。

## 维护与复现

配置在根 package.json 的 build.nsis；品牌文案和宏在 assets/installer/wizard.nsh。素材源为 scripts/build-installer-assets.mjs，使用已有 Electron 的隔离沙箱 canvas 绘制，再写标准 BMP。scripts/installer-dialogs.mjs 使用精确锁定的构建依赖 resedit 1.7.2，从 electron-builder 锁定的 NSIS 模板生成加宽对话框到 out/installer-ui；仅修改水平位置/宽度并回读校验，保留控件 ID、字体、垂直布局与原生安装逻辑。不修改依赖缓存，不进行本机编译，不将生成的模板 EXE 纳入源码。build:exe 会自动重建模板和品牌位图。

图像缩放设置和 GUI 回调采用 [NSIS Modern UI 2 官方接口](https://nsis.sourceforge.io/Docs/Modern%20UI%202/Readme.html)。

```powershell
npm.cmd run installer:assets
npm.cmd run installer:preview
npm.cmd run build:exe
```

preview 命令复用锁定的 electron-builder NSIS 编译器，编译 scripts/installer-preview.nsi，产出 out/qa/installer-preview-zh.exe 与 installer-preview-en.exe。这两个夹具复用正式欢迎页/完成页和文案，但不会安装文件、创建快捷方式、修改注册表或启动产品。范围页是无权限操作的模拟控件，不能替代真实提权和安装验收；夹具窗口标题明确标记 UI Preview。

结束时先关闭向导和所有构建/测试进程，再按[维护说明](maintenance.md)执行 clean.ps1 预览和 Apply，清除已列入名单的预览 EXE 与 QA 文件。未知文件保留。

## 分发文件与校验

从 1.0.2 起，每个版本的本地成品都有自己的目录。例如 `release/v1.0.2/` 包含以下文件。

| 文件 | 用途 |
|---|---|
| `ZoteroFileExplorer-v1.0.2-Setup.exe` | Windows x64 离线安装向导，内置 Electron 运行时、字体、图标和许可。 |
| `SHA256.txt` | 一行安装包指纹，含 64 位十六进制 SHA-256、两个空格及完整文件名。 |
| `RELEASE_NOTES.md` | 该版中文说明，包括变化、安装方法与已知限制。版本库中的原文位于 `docs/releases/v1.0.2.md`。 |

构建时使用独立临时目录。脚本先检查安装包内的运行文件，再启动封装程序做冒烟测试，最后核对整套交付物并放入新的版本目录。如果同版本目录已经存在，命令会报告已有目录，并给出新候选包的位置 `out/package-…/vX.Y.Z/`，方便比对两份成品。1.0.1 的安装器和校验文件沿用原名。[旧版交付记录](../releases/v1.0.1.md)

```powershell
# 在项目根目录为当前版本的安装包生成校验文件
npm.cmd run release:checksums
# 对当前版本只读核验
npm.cmd run release:verify
```

安装前，在含有 EXE 和 `SHA256.txt` 的目录打开 PowerShell，运行下面三行。

```powershell
$expectedHash = ((Get-Content -LiteralPath .\SHA256.txt -Raw).Trim() -split '\s+')[0]
$actualHash = (Get-FileHash -LiteralPath .\ZoteroFileExplorer-v1.0.2-Setup.exe -Algorithm SHA256).Hash
$actualHash -eq $expectedHash
```

结果应为 `True`。也可在支持 sha256sum 的终端执行 `sha256sum -c SHA256.txt`。校验可以确认文件完整性。此安装包未签名，Windows SmartScreen 可能显示“已保护你的电脑”。遇到提示时，先确认文件来自这次本地交付或项目的正式发行页，并核对指纹。来源不明或结果为 `False` 时停止安装。

## 本地验证（2026-11-28）

同日加宽修复已逐页查看中英文 UI 夹具。欢迎/完成页图案保持比例，正文无截断，目录输入框紧邻浏览按钮，进度页细节按钮保持左对齐。首轮预览发现页眉越过右边缘和目录输入框未利用新增宽度，均已调整后复验。当前安装器实测与检查、清理凭证见[加宽修复记录](../validation/installer-ui/width-fix.json)；本页保留初次交付的旧截图和 80/83 项测试历史记录。

正式安装器已检查欢迎、安装范围与目录页，点击安装前取消退出。类型检查、86 项测试、开发/封装冒烟、完整 NSIS、文档/仓库检查及当前 SHA-256 校验均通过。两次打包合计按清单删除 217 个生成文件，维护预览和 Apply 剩余 0 个已知 QA 文件。多 DPI、实际覆盖安装、卸载和新电脑离线安装未执行。

![加宽后的正式中文安装器](../validation/installer-ui/wide-welcome-zh.jpg)

![加宽中文欢迎页（无安装行为的夹具）](../validation/installer-ui/wide-welcome-zh-preview.jpg)

![加宽英文目录页（无安装行为的夹具）](../validation/installer-ui/wide-directory-en-preview.jpg)

中文和英文夹具的欢迎、范围、目录、进度、完成页已逐页查看，未发现截断或控件重叠。正式 1.0.0 安装器也已实际打开并检查欢迎、安装范围与目录页，在点击安装前取消退出。保存的完成页与英文欢迎页明确保留 UI Preview 标题，不能视为已完成真实安装。

![正式安装器欢迎页](../validation/installer-ui/welcome-zh.png)

![中文完成页（无安装行为的 UI 夹具）](../validation/installer-ui/finish-zh-preview.png)

![英文欢迎页（无安装行为的 UI 夹具）](../validation/installer-ui/welcome-en-preview.png)

类型检查、80 项测试、构建、开发/封装冒烟、离线 NSIS、合成库 benchmark 与文档检查已通过。第一次封装冒烟曾超时，立即单独复测通过；随后消除了依赖 firstWindow 加载顺序的假设，按 URL 选择主窗，完整重新构建通过。初次失败凭证保留在外部检查点。

已按清单清理 109 个构建与预览临时文件，保留源码、品牌素材、截图、开发依赖和唯一正式安装包。实际安装包的界面、构建结果与清理清单路径见[机器记录](../validation/installer-ui/report.json)。未执行全新断网电脑安装、管理员提权、真实卸载/覆盖升级和多 DPI 组合，不能从 UI 预览推断已通过。

[返回开发手册](README.md) · [返回文档导航](../README.md) · [返回项目首页](../../README.md)
