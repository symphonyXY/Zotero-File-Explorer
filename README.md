<div align="center">
  <img src="assets/icons/app.png" width="96" height="96" alt="Zotero File Explorer 图标">
  <h1>Zotero File Explorer</h1>
  <p>快速找到 Zotero 原件，让文献检索、文件分享和阅读笔记连起来。</p>
  <p>1.0.0 · Windows x64 · Electron / React / TypeScript · MIT</p>
</div>

## 能做什么

- **找到原件**：按标题、作者、年份、DOI、标签搜索，结合库、分类和附件状态筛选；多词同时匹配，双引号搜索短语。
- **直接使用文件**：展开文献选择附件，Ctrl/Shift 多选，Ctrl+C 复制真实文件；支持打开、定位与拖出附件。
- **离线继续工作**：首次同步后可离线检索元数据，本地星标和手动分类独立保存。
- **记录阅读笔记**：Markdown 速览卡支持多文献工作室、分屏预览、闪卡和本地草稿恢复。保存到 Zotero 需要 Zotero 10+ 的个人库本机授权。
- **快捷搜索**：Ctrl+Alt+Z 打开独立快捷窗，上下键选择、Enter 打开、Esc 隐藏。
- **按习惯调整**：中英文、四种主题、动画、快捷键、托盘与分类规则。通透度位于「设置 → 外观」，可即时预览并取消恢复。
- **统一桌面图标**：窗口、任务栏和托盘使用同一彩色图标，系统主题切换时保持一致。

![主窗口（合成文献库）](docs/validation/workspace-light.png)

## 安装与首次使用

从 [GitHub 最新版本](https://github.com/symphonyXY/Zotero-File-Explorer/releases/latest)下载 `ZoteroFileExplorer-Setup.exe` 与 `SHA256SUMS.txt`。校验方法见[安装包校验](docs/development/installer.md#分发文件与校验)，开发验收值见[安装包记录](docs/validation/installer.json)。完整运行时、字体、图标和第三方许可随包提供，使用时无需另装 Node.js 或 Python。Release 同时提供不带旧 Git 历史的当前源码包。

1. 跟随安装向导选择安装范围和目录，完成后从桌面或开始菜单启动应用；再启动 Zotero，在其设置中允许本机应用通信。
2. 点击「立即同步」。默认连接 `http://127.0.0.1:23119/api/`，可在设置中测试连接和选择附件目录。
3. 搜索并选择文献，用 Ctrl+C 复制原件，或进入「速览卡片」记录笔记。

安装包未签名，Windows 可能显示来源提示；安装前请核对来源和 SHA-256。默认关闭主窗会隐藏到托盘，托盘「退出」可彻底退出。

安装向导提供中英文宽版布局，品牌图片按原始比例显示。

![Windows 安装向导](docs/validation/installer-ui/wide-welcome-zh.jpg)

Windows 11 22H2 及以上支持桌面毛玻璃，其他系统使用界面内材质。通透度 0% 为实底，100% 最通透；正文保持可读。系统禁用透明效果或启用高对比度时遵循系统设置。

## 数据与权限

本项目为独立工具，与 Zotero 官方无隶属或背书关系。通过本机 HTTP API 读取元数据，原始附件留在原位置；不打开 Zotero 数据库，不移动、删除或改写原始附件。仅专用速览卡服务在用户主动保存时请求 Zotero 本机写入授权。

索引、设置、星标和草稿存放在 `%APPDATA%/ZoteroFileExplorer-Electron`。旧 Python 版本的缓存不会迁移。Markdown 禁止执行 HTML 或加载远程资源。详细权限见[安全说明](SECURITY.md)。

## 从源码运行

开发环境：Windows x64、Node.js 26、npm、Git。PowerShell 使用 `npm.cmd` / `npx.cmd`。依赖版本由锁文件固定。

```powershell
npm.cmd ci
npm.cmd run dev
```

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run smoke
npm.cmd run benchmark
npm.cmd run check:docs
npm.cmd run build:exe
```

`build:exe` 执行类型检查、测试、生产构建、离线 NSIS 打包和封装 EXE 冒烟；通过后更新本地安装包。首次安装开发依赖及打包工具需要联网，最终安装器可离线运行。原生剪贴板冒烟需要可交互的 Windows 桌面。

```text
src/shared/     纯领域模型、分类与查询
src/main/       窗口、系统能力；worker 负责连接、索引和卡片
src/preload/    白名单 IPC 桥接
src/renderer/   React 视图、主题与双语文案
tests/electron/ 合成数据与业务/安全回归
scripts/        构建、验证与安全清理
assets/icons/   正式离线图标
docs/           使用、开发、验证与本地交付记录
```

## 参与和反馈

问题报告和建议请使用仓库的 Issue 模板；贡献前阅读[贡献指南](CONTRIBUTING.md)及[行为准则](CODE_OF_CONDUCT.md)。安全问题请按[安全报告说明](SECURITY.md)私下报告，勿提交真实文献库、授权密钥或私人路径。

原生接收端拖放、真实 Zotero 写入、全新断网电脑安装和多 DPI 等仍需实机验收，详见[验证记录](docs/validation/README.md)。本仓库包含源码及离线素材，安装包、依赖、缓存和个人数据不进入 Git。

[使用说明](docs/user/user-guide.md) · [开发手册](docs/development/README.md) · [开源准备](docs/development/open-source.md) · [架构](docs/ARCHITECTURE.md) · [更新日志](CHANGELOG.md) · [MIT 许可证](LICENSE) · [第三方许可](THIRD_PARTY_NOTICES.md)
