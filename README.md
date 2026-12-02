[English](README_EN.md)

<div align="center">
  <img src="assets/icons/app.png" width="88" height="88" alt="Zotero File Explorer 图标">
  <h1>Zotero File Explorer</h1>
  <p>秒找 Zotero 原件，把文献检索、文件分享和阅读笔记连起来。</p>
  <p>Windows x64 · 1.0.2 · MIT</p>
</div>

## 让文献随手可用

- **秒找原件**：搜索标题、作者、年份、DOI、标签与文件名，结合文献库、分类和附件状态快速缩小范围。
- **直接复制或拖出文件**：展开附件，Ctrl / Shift 多选，Ctrl+C 复制真实文件，也可打开、定位或拖到其他应用。
- **离线浏览与星标**：同步一次后，离线也能搜索文献；本地星标帮助你随时回到重点文章。
- **更清楚的左侧栏**：统一的 14px 导航字号、更宽的默认布局和多级分类树，让文献库更好找。

![浅色文献工作区与右侧速览卡预览](docs/screenshots/workspace-light.png)

## 速览卡，按你的思路写

用「极简速记」「深度精读」「综述整理」或「空白自由」开始，也可以把常用笔记结构存为自定义模板，设为新建卡片的默认模板。已有内容时，应用模板可选择替换或追加。

**分块卡片**让每个小节独立编辑、折叠与排序；**分屏编辑**提供 Markdown 工具栏和实时预览。研究问题、核心方法、局限性等模块随时追加，文献标题、作者、年份和 DOI 可以一键插入。切换到**纯净阅读**，专心回顾全文。

本地草稿自动保护，支持同时打开多篇文献。主动保存后，速览卡作为 Markdown 附件留在 Zotero 中。

![速览卡工作室的分块编辑与模板入口](docs/screenshots/studio-blocks.png)

## 桌面上的快捷入口

按 **Ctrl+Alt+Z** 呼出独立搜索窗，输入关键词，上下键选择、Enter 打开、Ctrl+C 复制、Esc 隐藏。写作和交流时也能快速找到需要的文件。

![独立快捷搜索窗](docs/screenshots/quick-search.png)

提供跟随系统、浅色、深色和护眼主题，以及中英文界面。毛玻璃通透度可以即时预览；Windows 11 22H2 及以上支持桌面毛玻璃，并遵循系统透明效果与动画偏好。

![深色主题下的外观与附件规则设置](docs/screenshots/settings-dark.png)

## 三步上手

1. **安装应用**。本机交付的 1.0.2 在 `release/v1.0.2/`。核对同目录的 `SHA256.txt` 后，双击 `ZoteroFileExplorer-v1.0.2-Setup.exe`，按向导安装。安装包内置运行环境、字体和图标。公开发行的 1.0.1 仍可在 GitHub 获取。[安装包校验方法](docs/development/installer.md#分发文件与校验) · [GitHub v1.0.1](https://github.com/symphonyXY/Zotero-File-Explorer/releases/tag/v1.0.1)
2. **连接 Zotero**：启动 Zotero，在设置中开启本机应用通信，然后点击「立即同步」。默认地址为 `http://127.0.0.1:23119/api/`；连接和附件目录可在本软件设置中调整。
3. **找文件、写笔记**：检索并选择文献，复制或拖出原件；点击「速览卡片」，选模板开始记录。

关闭主窗默认隐藏到托盘；选择托盘「退出」可彻底退出。更多操作见[使用说明](docs/user/user-guide.md)。

## 隐私与数据安全

元数据通过只读本机 API 获取，不打开或修改 Zotero 数据库，不移动、删除或改写原始 PDF。仅在你主动保存速览卡时，专用卡片服务才会请求 **Zotero 10+ 个人库**的本机写入授权。

索引、设置、星标和草稿保存在本机 `%APPDATA%/ZoteroFileExplorer-Electron`，不镜像附件库。Markdown 预览不执行 HTML，不加载远端图片，也不打开可执行链接。详见[安全说明](SECURITY.md)。本项目是独立工具，与 Zotero 官方无隶属关系。

## 从源码运行与贡献

使用 Windows x64、Node.js 26、npm 与 Git。PowerShell 中运行：

```powershell
npm.cmd ci
npm.cmd run dev
```

常用检查为 `typecheck`、`test`、`build`、`smoke`、`check:docs` 和 `check:repo`。`benchmark` 测量合成库的检索性能。在项目目录运行 `npm.cmd run build:exe` 可重新打包，运行 `npm.cmd run release:verify` 可核对安装包。展示配图可在构建后运行 `node scripts/capture-readme-screenshots.mjs` 重现。

项目分为 `src/shared/` 领域逻辑、`src/main/` 系统集成与后台服务、`src/preload/` 白名单桥接和 `src/renderer/` React 界面。详细流程见[开发手册](docs/development/README.md)与[架构](docs/ARCHITECTURE.md)。反馈请提 Issue，贡献前阅读[贡献指南](CONTRIBUTING.md)和[行为准则](CODE_OF_CONDUCT.md)。

## 零基础 Vibe Coding 协作约定

维护者可以用日常语言描述要解决的问题、选择方案，并亲手验收。接手开发时先读本页。需要用户选择时，讲清推荐哪种做法以及原因。新项目先给中文方案，获准后动手。已有项目直接执行已确认的方案，大改前先检查旧改动并留好可以找回的版本。遇到错误先排查，说明影响和处理办法。交付时写清从哪里打开、点哪里能看到变化，以及哪些体验还需要实机验证。

[更新日志](CHANGELOG.md) · [MIT 许可证](LICENSE) · [第三方许可](THIRD_PARTY_NOTICES.md)
