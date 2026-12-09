[English](README_EN.md)

<div align="center">
  <img src="assets/icons/app.png" width="88" height="88" alt="Zotero File Explorer 图标">
  <h1>Zotero File Explorer</h1>
  <p>秒找 Zotero 原件，把文献检索、文件分享和速览记忆卡连起来。</p>
  <p>Windows x64 · 1.0.0 · MIT</p>
</div>

## 让文献随手可用

- **秒找原件**：搜索标题、作者、年份、DOI、标签、摘要与文件名，结合文献库、分类、阅读状态和附件状态快速缩小范围。
- **紧凑三列与原件置顶**：默认展示题目与作者、状态、速览卡片三列，支持 1:1 自由拖拽列宽；展开附件时，原始附件始终排在翻译与待确认文件最上方。
- **直接复制或拖出文件**：Ctrl / Shift 多选，Ctrl+C 复制真实文件，也可双击打开、定位或拖到其他应用；同时支持离线检索与本地星标。
- **Apple OS 27 液态玻璃质感**：通边液态玻璃侧栏搭配高对比纯净实底正文画布，提供四款 Apple 系统强调色（经典蓝 / 靛青灵感 / 清透青碧 / 钛金石墨）与浅色、深色、护眼主题。

![浅色文献工作区与右侧速览记忆卡](docs/screenshots/workspace-light.png)

## 速览卡，3 秒记起读过的文章

- **右侧置顶速览**：选中论文即可在右侧速览面板顶部编辑「一句话总结」、阅读状态、重要度星级与记忆关键词，展开查看 Zotero 原有摘要与 PDF 高亮批注线索；鼠标悬停在列表「速览卡片」徽章上可直接浮窗预览内容，按空格键可呼出 Quick Look 大卡。
- **Zotero 直连存储**：正式保存的 `PaperCard.md` 直接存于 Zotero 附件目录（仅此一份，不再重复本地存储），支持一键移入 Zotero 回收站、单篇或全库导出 Markdown，以及 100% 离线 AI 提炼提示词复制与粘贴回填。
- **实时拖拽多卡工作室**：内置「极简速记」「深度精读」「综述整理」「空白自由」四套双语模板及自定义模板；分块卡片支持实时拖拽换序（FLIP 弹簧动效）、折叠与快速追加常用模块，同时提供分屏 Markdown 编辑与纯净阅读模式，并保留意外中断防丢草稿。

![速览卡工作室的分块编辑与模板入口](docs/screenshots/studio-blocks.png)

## 桌面上的快捷入口

按 **Ctrl+Alt+Z** 呼出分栏 Spotlight 搜索窗：左侧输入关键词秒搜文献，右侧实时预览速览记忆卡内容；上下键选择、Enter 打开、Ctrl+C 复制、Ctrl+Enter 直达工作室、Esc 隐藏。

![独立快捷搜索窗](docs/screenshots/quick-search.png)

打开分栏设置中心可实时预览界面语言、图案按键主题卡片、四款系统强调色与毛玻璃通透度；Windows 11 22H2 及以上支持桌面毛玻璃，并自动遵循系统透明与动画偏好。

![深色主题下的外观与设置中心](docs/screenshots/settings-dark.png)

## 三步上手

1. **安装应用**：打开 `release/v1.0.0/`，核对同目录 `SHA256.txt` 后双击 `ZoteroFileExplorer-v1.0.0-Setup.exe`，按高分屏清晰向导完成安装。安装包完整内置运行环境、离线字体与图标，无需联网。[安装包校验方法](docs/development/installer.md#分发文件与校验)
2. **连接 Zotero**：启动 Zotero，在设置中开启本机应用通信，然后点击「立即同步」。默认地址为 `http://127.0.0.1:23119/api/`；连接与附件目录可在设置中心调整。
3. **找文件、写卡片**：检索并选择文献，复制或拖出原件；悬停或点击「速览卡片」即可快速回顾与编辑。在 Zotero 10 授权弹窗勾选记住后，密钥会通过 Windows 系统 DPAPI 加密保存，重启无需重复授权，也可在设置中随时一键撤销。

关闭主窗默认隐藏到托盘；选择托盘「退出」可彻底退出。更多操作见[使用说明](docs/user/user-guide.md)。

## 隐私与数据安全

元数据通过本机回环只读 API 获取，不打开或修改 Zotero 数据库，不移动、删除或改写原始 PDF；文件核验解析真实路径后强制复查白名单文档后缀并阻断 UNC/设备路径。仅在你主动保存或移入回收站时，专用卡片服务才会请求 **Zotero 10+ 个人库**的本机写入授权。

索引、设置、星标、未保存防丢草稿与加密授权密文保存在本机 `%APPDATA%/ZoteroFileExplorer-Electron`，不镜像附件库。Markdown 预览不执行 HTML，不加载远端图片，也不打开可执行链接。详见[安全说明](SECURITY.md)。本项目是独立工具，与 Zotero 官方无隶属关系。

## 从源码运行与贡献

使用 Windows x64、Node.js 26、npm 与 Git。PowerShell 中运行：

```powershell
npm.cmd ci
npm.cmd run dev
```

常用检查为 `typecheck`、`test`、`build`、`smoke`、`check:docs` 和 `check:repo`。`benchmark` 测量合成库的检索性能。运行 `npm.cmd run build:exe` 可重新打包并完成封装冒烟，运行 `npm.cmd run release:verify` 可核对安装包指纹。展示配图可在构建后运行 `node scripts/capture-readme-screenshots.mjs` 重现。

项目分为 `src/shared/` 领域逻辑、`src/main/` 系统集成与后台服务、`src/preload/` 白名单桥接和 `src/renderer/` React 界面。详细流程见[开发手册](docs/development/README.md)与[架构](docs/ARCHITECTURE.md)。反馈请提 Issue，贡献前阅读[贡献指南](CONTRIBUTING.md)和[行为准则](CODE_OF_CONDUCT.md)。

## 零基础 Vibe Coding 协作约定

维护者没有软件开发基础，全程通过 Vibe Coding 实现这个项目。请用大白话沟通，给出能直接选的方案，并说明最推荐哪个、为什么。动手前先说清准备做什么，新项目先给中文规划方案，获准后再写代码；已有项目直接按已确认方案推进，大改前先检查旧改动并留好可找回的本地版本。正式打包发版前，先本地留底再做一次只读上线体检（重点排查密钥/隐私泄露、字体版权与瘦身、废弃测试后门、开源协议冲突与高危漏洞，绝不擅自大改已测通的旧代码），交出通俗中文《发版体检单》确认后再决定是否修改或出包。出错时先排查，用人话说明原因、影响与处理办法。每次交付说明从哪里打开、点哪里能看到变化，以及哪些体验仍需实机验证。

[更新日志](CHANGELOG.md) · [MIT 许可证](LICENSE) · [第三方许可](THIRD_PARTY_NOTICES.md)
