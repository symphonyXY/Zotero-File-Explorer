# Windows 安装向导

项目使用 `electron-builder` 的 NSIS 离线向导。安装、升级和卸载沿用标准模板，界面与文案由自定义宏提供。

## 页面与视觉

- 欢迎页：蓝白品牌侧栏、正式应用图标、离线安装说明与当前版本。
- 安装范围：保留当前用户/所有用户选项，建议个人使用选择当前用户；仍由标准模板处理管理员权限。
- 安装目录：保留目录选择、空间提示和浏览按钮，说明应用与 Zotero 文献分别存放。
- 安装进度：保留原生进度条和细节入口，使用清晰的安装状态标题。
- 完成页：说明如何启动、连接 Zotero、同步及使用快捷搜索；不自动启动应用。

中文使用系统 Microsoft YaHei UI 9pt，英文使用 Segoe UI 9pt。向导从默认 331u 加宽到 415u（约 25%），高度和底部按钮尺寸保持原样；目录输入框、页眉、分隔线与进度区同步加宽。

安装程序清单启用原生高分屏 DPI 感知（`ManifestDPIAware true`），搭配 3 倍超高分辨率 24-bit 品牌位图（侧栏 `492×942`、页眉 `450×171`），并在页眉与欢迎/完成页显示前通过 Win32 GDI `HALFTONE` 抗锯齿重采样按真实物理像素 1:1 绘制，确保在 100% / 125% / 150% / 200% 等缩放比例下文字、按钮与品牌图案均清晰锐利。Windows「设置 → 应用 → 安装的应用」通过 `uninstallDisplayName: "${productName}"` 纯净显示 `Zotero File Explorer`，版本号仅显示在次行。所有素材离线提供，产品图形沿用正式 `assets/icons/app.png`。

## 维护与复现

配置在根目录 `package.json` 的 `build.nsis`；品牌文案、高分屏 DPI 声明与 GDI 重采样宏在 `assets/installer/wizard.nsh`。素材源为 `scripts/build-installer-assets.mjs`，使用已有 Electron 的隔离沙箱 canvas 绘制并写出标准 24-bit BMP。`scripts/installer-dialogs.mjs` 使用精确锁定的构建依赖 `resedit 1.7.2`，从 `electron-builder` 锁定的 NSIS 模板生成加宽对话框到 `out/installer-ui`；仅修改水平位置/宽度并回读校验，保留控件 ID、字体、垂直布局与原生安装逻辑。不修改依赖缓存，不进行本机编译，不将生成的模板 EXE 纳入源码。`build:exe` 会自动重建模板和品牌位图。

图像缩放设置和 GUI 回调采用 [NSIS Modern UI 2 官方接口](https://nsis.sourceforge.io/Docs/Modern%20UI%202/Readme.html)。

```powershell
npm.cmd run installer:assets
npm.cmd run installer:preview
npm.cmd run build:exe
```

`installer:preview` 复用锁定的 `electron-builder` NSIS 编译器，编译 `scripts/installer-preview.nsi`，产出 `out/qa/installer-preview-zh.exe` 与 `installer-preview-en.exe`。这两个夹具复用正式欢迎页/完成页和文案，但不会安装文件、创建快捷方式、修改注册表或启动产品；窗口标题明确标记 `UI Preview`。

结束时先关闭向导和所有构建/测试进程，再按[维护说明](maintenance.md)执行清理预览和应用，清除已列入名单的预览 EXE 与 QA 文件。未知文件保留。

## 分发文件与校验

每个版本的本地成品存放在独立的 `release/vX.Y.Z/` 目录。例如 `release/v1.0.0/` 包含以下文件：

| 文件 | 用途 |
|---|---|
| `ZoteroFileExplorer-v1.0.0-Setup.exe` | Windows x64 离线安装向导，内置 Electron 运行时、离线字体、图标和许可。 |
| `SHA256.txt` | 一行安装包指纹，含 64 位十六进制 SHA-256、两个空格及完整文件名。 |
| `RELEASE_NOTES.md` | 该版中文说明，包括功能、安装方法与验证范围。版本库中的原文位于 `docs/releases/v1.0.0.md`。 |

构建时使用独立临时目录。脚本先检查安装包内的运行文件与归档完整性，再启动封装程序做冒烟测试，最后核对整套交付物并放入新的版本目录。如果同版本目录已经存在，命令会保留已有目录，并给出新候选包位置 `out/package-…/vX.Y.Z/` 供比对。

```powershell
# 在项目根目录为当前版本的安装包生成校验文件
npm.cmd run release:checksums
# 对当前版本只读核验
npm.cmd run release:verify
```

安装前，在含有 EXE 和 `SHA256.txt` 的目录打开 PowerShell，运行下面三行：

```powershell
$expectedHash = ((Get-Content -LiteralPath .\SHA256.txt -Raw).Trim() -split '\s+')[0]
$actualHash = (Get-FileHash -LiteralPath .\ZoteroFileExplorer-v1.0.0-Setup.exe -Algorithm SHA256).Hash
$actualHash -eq $expectedHash
```

结果应为 `True`。也可在支持 `sha256sum` 的终端执行 `sha256sum -c SHA256.txt`。此安装包未签名，Windows SmartScreen 可能显示「Windows 已保护你的电脑」；遇到提示时，先确认文件来源可靠且指纹一致后再继续安装，结果为 `False` 时立即停止安装。

[验证记录](../validation/README.md) · [返回开发手册](README.md) · [返回文档导航](../README.md) · [返回项目首页](../../README.md)
